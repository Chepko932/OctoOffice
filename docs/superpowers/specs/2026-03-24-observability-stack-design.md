# Observability Stack Design

> Structured logging, workflow tracing, metrics collection, and built-in dashboard for OctoOffice.

**Date:** 2026-03-24
**Status:** Draft
**Approach:** Bottom-Up (Pino → Workflow Tracing → Request Tracing → Metrics → Dashboard → OTLP Export)

---

## Problem

OctoOffice has zero structured observability. 144 `console.*` calls across 43 server files with ad-hoc prefixes (`[OctoOffice]`, `[oauth]`, `[CEO Orchestrator]`). No metrics, no tracing, no log levels. When a multi-phase workflow fails for a user, there is no way to diagnose it. The existing `task_logs` DB table (`appendTaskLog`) provides basic per-task logging but is not structured or queryable.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Deployment model | Local-first + Cloud-ready | SQLite as local source of truth, OTLP export for cloud |
| Tracing priority | Both request + workflow | Equally important for production diagnostics |
| Logging framework | Pino | Fastest JSON logger for Node.js, excellent OTel integration, minimal overhead |
| Local UI | Built-in Settings tab | Zero external dependencies, covers 90% of users |
| Cloud export | OTLP (optional) | Standard protocol, pluggable into Grafana/Datadog/etc. |

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────┐
│                     Application Code                         │
│  (graph-runner, cli-runtime, Express routes, connectors)     │
│                                                              │
│  logger.child()    tracer.startSpan()    metrics.inc()       │
│       │                   │                    │             │
└───────┼───────────────────┼────────────────────┼─────────────┘
        │                   │                    │
        ▼                   ▼                    ▼
┌──────────────┐  ┌─────────────────┐  ┌─────────────────┐
│  Pino Logger │  │  Tracer          │  │ Metrics          │
│  → stdout    │  │  in-mem buffer   │  │  in-mem buffer   │
│  → logs tbl  │  │  → workflow_spans│  │  → metrics tbl   │
│  → WS stream │  │     table        │  │  → metrics_hourly│
└──────┬───────┘  └────────┬────────┘  └────────┬─────────┘
       │                   │                     │
       ├───────────────────┼─────────────────────┘
       │                   │              All in SQLite
       ▼                   ▼
┌─────────────────────────────────────┐
│  Observability Dashboard (Frontend) │
│  Settings > Observability           │
│  [Logs] [Traces] [Metrics] [Config] │
└──────────────┬──────────────────────┘
               │
               ▼
┌─────────────────────────────────────┐   (optional, OTLP_ENABLED=true)
│  OTLP Export Worker                 │
│  Reads SQLite → POST /v1/{signal}   │
│  Single path for logs+traces+metrics│
└─────────────────────────────────────┘
```

## New Files

```
server/observability/
├── logger.ts                    # Pino instance, child-logger factory
├── request-context.ts           # AsyncLocalStorage for requestId propagation
├── request-trace-middleware.ts   # Express middleware: requestId, duration, metrics
├── tracer.ts                    # startSpan/endSpan/addEvent → workflow_spans table
├── metrics.ts                   # incCounter/recordHistogram/setGauge → metrics table
├── otlp-exporter.ts             # Background worker: SQLite → OTLP HTTP
└── index.ts                     # Re-exports

server/modules/bootstrap/schema/
└── observability-schema-migrations.ts  # logs + workflow_spans + metrics + metrics_hourly tables

server/modules/routes/ops/
└── observability.ts             # API endpoints for dashboard

src/components/settings/
└── ObservabilitySettingsTab.tsx  # Frontend: Logs, Traces, Metrics, Config segments
```

---

## 1. Structured Logging Layer (Pino)

### Central Logger

`server/observability/logger.ts` exports a configured Pino instance with environment-based configuration:

| Env Var | Default | Description |
|---------|---------|-------------|
| `LOG_LEVEL` | `info` (prod), `debug` (dev) | Pino log level |
| `LOG_FORMAT` | `pretty` (dev), `json` (prod) | Human-readable vs. structured |
| `LOG_FILE` | `undefined` | Optional file output in addition to stdout |

### Child Loggers

Each subsystem gets a child logger with fixed context:

### Multi-Destination Architecture

Pino needs to write to multiple destinations: stdout (always), SQLite `logs` table (after DB init), and optionally a WS broadcast (for real-time dashboard). This requires a **two-phase initialization**:

**Phase A (pre-DB, immediate):** Logger starts with stdout-only destination. This handles the ~5 `console.*` calls in `server/db/runtime.ts` that fire during database initialization.

**Phase B (post-DB):** After `initializeDatabaseRuntime()` completes, the logger is upgraded to a multi-destination using `pino.multistream()`:

```typescript
// server/observability/logger.ts
import pino from "pino";
import { multistream } from "pino";

// Phase A: stdout-only (created at module load, before DB)
const stdoutStream = isDev
  ? pino.transport({ target: "pino-pretty", options: { colorize: true } })
  : pino.destination({ dest: 1, sync: false }); // fd 1 = stdout, async

export let logger = pino({
  level: process.env.LOG_LEVEL || (isDev ? "debug" : "info"),
  mixin() {
    const ctx = requestContext.getStore();
    return ctx ? { requestId: ctx.requestId } : {};
  },
}, stdoutStream);

// Phase B: called from server-main.ts after DB init
export function attachPersistentDestinations(db: DatabaseSync): void {
  const sqliteStream = createSqliteLogStream(db); // batched writer to logs table
  const wsStream = createWsLogStream();            // feeds WS log_stream buffer

  logger = pino({
    level: logger.level,
    mixin() {
      const ctx = requestContext.getStore();
      return ctx ? { requestId: ctx.requestId } : {};
    },
  }, multistream([
    { stream: stdoutStream },
    { stream: sqliteStream, level: "info" },  // don't persist debug to DB
    { stream: wsStream, level: "info" },
  ]));
}

// Usage in modules (unchanged — import is a live binding via `let`):
import { logger } from "../../../observability/logger.js";
const log = logger.child({ module: "graph-runner" });

log.info({ taskId, phaseId }, "phase transition started");
log.error({ taskId, err }, "connector execution failed");
```

**Important:** The `logger` export is a `let` binding, not `const`. Module-level `const log = logger.child(...)` statements capture the logger at import time. After `attachPersistentDestinations()`, existing child loggers will still reference the old Pino instance. Two solutions:
1. **Lazy child pattern:** `const log = { get info() { return logger.child({ module: "x" }).info; } }` — too verbose.
2. **Preferred: Use `pino.multistream` from the start** with an initially-empty SQLite stream that gets activated after DB init. The stream's `write()` method buffers to memory pre-DB, then flushes and switches to SQLite post-DB. This avoids reassigning the logger entirely.

The implementation should use approach (2) — a single Pino instance created once, with a switchable SQLite stream.

### Module Name Mapping

Existing ad-hoc prefixes map to child-logger module names (~15 distinct modules):

| Current Pattern | Module Name |
|-----------------|-------------|
| `[OctoOffice]` | `server` |
| `[oauth]` | `oauth` |
| `[CEO Orchestrator]` | `ceo-orchestrator` |
| `[handleTaskRunComplete]` | `run-complete` |
| `[http-agent]` | `http-agent` |
| `[api-provider]` | `api-provider` |
| `[departments]` | `departments` |
| `[active-agents]` | `active-agents` |
| `[cli-processes]` | `cli-processes` |

### Structured Context

Every log entry automatically includes: `timestamp`, `level`, `module`, `pid`. Workflow-relevant logs additionally get `taskId`, `phaseId`, `agentId` as structured fields for filtering and correlation.

### Log Persistence

For the dashboard's historical log queries, Pino gets a secondary destination that writes to a `logs` SQLite table:

```sql
CREATE TABLE logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level INTEGER NOT NULL,
  module TEXT,
  message TEXT NOT NULL,
  data TEXT,                       -- JSON: structured fields (taskId, requestId, etc.)
  logged_at INTEGER NOT NULL,
  exported_at INTEGER
);
CREATE INDEX idx_logs_time ON logs(logged_at);
CREATE INDEX idx_logs_module_level ON logs(module, level);
CREATE INDEX idx_logs_unexported ON logs(exported_at) WHERE exported_at IS NULL;
```

Writes are batched (same pattern as metrics: in-memory buffer, flush every 5s or at 100 entries). The `LOG_PERSIST` env var (default: `true`) controls whether DB persistence is active — can be disabled for minimal overhead.

**Retention:** 7 days of raw logs, purged by the same hourly cleanup job. Additionally, a `MAX_LOG_ROWS` safety net (default: 500,000) triggers emergency purge of oldest 10% when exceeded — prevents runaway DB growth if retention job fails or log volume spikes. Purge condition: `DELETE FROM logs WHERE exported_at IS NOT NULL AND logged_at < ?`. Rows with `exported_at IS NULL` are kept until OTLP export succeeds (consistent with metrics/spans behavior).

**Note:** This is the first use of `AsyncLocalStorage` in the codebase (for the Pino mixin's `requestId` injection). The existing `createDeferredRuntimeProxy` pattern is unrelated (it solves circular dependency resolution, not request-scoped context).

### Migration

All 144 `console.*` calls are migrated to their module's child logger. No functional change — only structured format. This is a mechanical replacement.

**Important:** `appendTaskLog()` (used across the codebase for user-facing task output) is NOT replaced by the new logger. It writes to `task_logs` for a different purpose. The two systems are complementary, not competing.

**Boot-order consideration:** A handful of `console.*` calls in `server/db/runtime.ts` fire during database initialization — before Pino or any middleware is ready. These remain as `console.*` calls with a `// pre-logger boot` comment, and are migrated to Pino once DB init completes (via a deferred swap). Alternatively, Pino can be initialized with stdout-only before DB is ready, then add the SQLite destination after DB init.

---

## 2. Workflow Tracing Layer

### Database Schema

New table `workflow_spans`:

```sql
CREATE TABLE workflow_spans (
  id TEXT PRIMARY KEY,
  trace_id TEXT NOT NULL,            -- unique per execution run (NOT task_id)
  task_id TEXT,                      -- reference to originating task (attribute, not FK)
  parent_span_id TEXT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT DEFAULT 'ok',
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  attributes TEXT,
  events TEXT,
  exported_at INTEGER
);
CREATE INDEX idx_spans_trace ON workflow_spans(trace_id);
CREATE INDEX idx_spans_task ON workflow_spans(task_id);
CREATE INDEX idx_spans_parent ON workflow_spans(parent_span_id);
CREATE INDEX idx_spans_unexported ON workflow_spans(exported_at) WHERE exported_at IS NULL;
```

- `trace_id` = `crypto.randomUUID()`, generated fresh per execution run. **Not** the `task_id`. Tasks can be reset (`session-review-tools.ts`), restarted (`execution-control.ts`), and re-run — each run gets its own trace. Using `task_id` as trace_id would collapse multiple runs into one trace, making waterfall views unreadable.
- `task_id` = reference to the originating task, stored as a plain column (no FK). Multiple traces can point to the same task. This is the correlation key for "show me all runs of this task".
- `kind`: `"phase"` | `"agent"` | `"connector"` | `"system"`
- `status`: `"ok"` | `"error"` | `"timeout"`
- `attributes`: JSON object with span-specific data (phaseId, agentId, connectorName, exitCode, etc.)
- `events`: JSON array of `[{ time, name, attributes }]` for intermediate events
- `exported_at`: Set by OTLP exporter after successful export (NULL = not yet exported)

**Trace lifecycle:** The graph-runner generates a new `trace_id` when a task execution begins (not when the task is created). Phase resets via `phase-approval.ts` end the current trace and start a new one. The root span's attributes include `{ taskId, packKey, runIndex }` where `runIndex` is an incrementing counter per task.

### Span Hierarchy

```
trace: run_7f3a2b (task: task_abc123, runIndex: 2)
├── span: "workflow:video_preprod"          (kind: system)
│   ├── span: "phase:concept"              (kind: phase)
│   │   └── span: "agent:Vision"           (kind: agent)
│   │       ├── event: "prompt_sent"
│   │       ├── event: "first_output"
│   │       └── event: "run_complete"
│   ├── span: "phase:image_generation"     (kind: phase)
│   │   └── span: "connector:text2img"     (kind: connector)
│   │       ├── event: "workflow_submitted"
│   │       ├── event: "poll_attempt" (xN)
│   │       └── event: "output_downloaded"
│   └── span: "phase:assembly"             (kind: phase)
│       └── span: "agent:Clip"             (kind: agent)
```

### Instrumentation Points

| File | Span | Start Trigger | End Trigger |
|------|------|---------------|-------------|
| `graph-runner.ts` | `workflow:{packKey}` | Task start | All phases complete |
| `graph-runner.ts` | `phase:{phaseId}` | Phase transition | Subtask complete/error |
| `cli-runtime.ts` | `agent:{agentName}` | `spawnCliAgent()` | Process exit |
| `graph-runner.ts` | `connector:{capability}` | `executeConnectorPhase()` | Response/error |
| `run-complete-handler.ts` | Events on agent span | Intermediate status updates | — |

### Tracer API

`server/observability/tracer.ts` exports:

```typescript
// Start a new trace (one per task execution run)
startTrace(taskId: string, packKey: string): string  // returns traceId (crypto.randomUUID())

// Span lifecycle
startSpan(traceId: string, name: string, kind: SpanKind, parentSpanId?: string, attributes?: Record<string, unknown>): string  // returns spanId
endSpan(spanId: string, status?: "ok" | "error" | "timeout"): void
addEvent(spanId: string, name: string, attributes?: Record<string, unknown>): void
```

### Write Buffering

Span writes are **buffered in memory** (same pattern as metrics). `startSpan()` and `addEvent()` write to an in-memory Map. `endSpan()` flushes the completed span (with all accumulated events) to SQLite in a single INSERT. This avoids per-event disk writes — critical for high-frequency events like `poll_attempt` which can fire dozens of times per connector poll. Incomplete spans are flushed on a 30-second interval as a safety net (e.g., if a process crashes before `endSpan`).

No OTel SDK in the hot path.

### Relationship to task_logs

`task_logs` remains as the user-facing log (agent output, system messages). `workflow_spans` is the machine-readable tracing counterpart. Both are correlated via `task_id`. Additionally, a nullable `span_id TEXT` column is added to `task_logs` — this allows the dashboard to show user-facing logs inline within the span waterfall view (e.g., agent output displayed under its agent span).

### Task Deletion & Log Preservation

The existing task CRUD (`crud.ts`) cascade-deletes `task_logs` when a task is deleted. This destroys the user-facing log context exactly when it's needed for post-mortem diagnosis. To fix this:

**On task deletion**, before the DELETE cascade runs, copy relevant `task_logs` rows into the `logs` table with `module: "task_log"` and `data: { taskId, kind, originalId }`. This preserves the correlation: workflow_spans still exist (no FK), and the copied logs remain queryable in the observability dashboard. The copy is a lightweight INSERT-SELECT within the same transaction as the DELETE.

This means the observability system is self-contained after task deletion — both spans and their correlated user-facing logs survive in the observability tables.

---

## 3. Metrics Collection

### Database Schema

New table `metrics`:

```sql
CREATE TABLE metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  value REAL NOT NULL,
  labels TEXT,
  recorded_at INTEGER NOT NULL,
  exported_at INTEGER
);
CREATE INDEX idx_metrics_name_time ON metrics(name, recorded_at);
CREATE INDEX idx_metrics_unexported ON metrics(exported_at) WHERE exported_at IS NULL;

-- Hourly aggregates (populated by retention job)
CREATE TABLE metrics_hourly (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  labels TEXT,
  hour INTEGER NOT NULL,          -- epoch SECONDS, truncated to hour (e.g., 1711324800)
  count INTEGER NOT NULL,         -- number of raw data points
  sum REAL,                       -- sum of values (counters, histograms)
  min REAL,                       -- min value (histograms)
  max REAL,                       -- max value (histograms)
  avg REAL                        -- average value (histograms)
);
CREATE UNIQUE INDEX idx_metrics_hourly_key ON metrics_hourly(name, labels, hour);
```

### Collected Metrics

| Metric | Type | Labels | Source |
|--------|------|--------|--------|
| `workflow.started` | counter | `pack` | graph-runner.ts |
| `workflow.completed` | counter | `pack`, `status` | graph-runner.ts |
| `workflow.duration_ms` | histogram | `pack` | graph-runner.ts |
| `phase.duration_ms` | histogram | `pack`, `phase`, `kind` | graph-runner.ts |
| `phase.status` | counter | `pack`, `phase`, `status` | graph-runner.ts |
| `agent.spawn` | counter | `provider`, `agent` | cli-runtime.ts |
| `agent.duration_ms` | histogram | `provider` | cli-runtime.ts |
| `agent.exit_code` | counter | `provider`, `code` | cli-runtime.ts |
| `connector.call` | counter | `connector`, `capability` | connector registry |
| `connector.duration_ms` | histogram | `connector`, `capability` | connector registry |
| `connector.error` | counter | `connector`, `error_type` | connector registry |
| `http.request.duration_ms` | histogram | `method`, `route`, `status` | Express middleware |
| `http.request.count` | counter | `method`, `route`, `status` | Express middleware |
| `db.query.slow` | histogram | `operation` | db/runtime.ts (opt-in, >50ms only) |

### Metrics API

`server/observability/metrics.ts` exports:

```typescript
incCounter(name: string, labels?: Record<string, string>): void
recordHistogram(name: string, value: number, labels?: Record<string, string>): void
setGauge(name: string, value: number, labels?: Record<string, string>): void
```

### Write Batching

Metrics are not written individually. An in-memory buffer flushes every 5 seconds (or at 100 entries) in a single SQLite transaction. Minimal impact on app performance.

### Retention & Aggregation

A periodic cleanup job runs every hour (via `setInterval` in server lifecycle):

1. **Aggregate:** For each metric with raw data older than 7 days, compute hourly aggregates and INSERT INTO `metrics_hourly` (counters: SUM; histograms: count/sum/min/max/avg per hour).
2. **Purge raw:** `DELETE FROM metrics WHERE recorded_at < ? AND exported_at IS NOT NULL` (7-day threshold). Unexported rows are kept until OTLP export succeeds.
3. **Purge aggregates:** `DELETE FROM metrics_hourly WHERE hour < ?` (90-day threshold).
4. **Purge spans:** `DELETE FROM workflow_spans WHERE end_time < ? AND exported_at IS NOT NULL` (30-day threshold).
5. **Abandon orphaned spans:** `UPDATE workflow_spans SET status = 'abandoned', end_time = ? WHERE end_time IS NULL AND start_time < ?` (24-hour threshold). This catches spans from crashed processes that never called `endSpan()`. After marking as abandoned, they follow normal retention rules.
6. **Purge logs:** `DELETE FROM logs WHERE logged_at < ? AND exported_at IS NOT NULL` (7-day threshold). Emergency purge at `MAX_LOG_ROWS` (see Section 1).
7. **VACUUM:** Requires `auto_vacuum=INCREMENTAL` pragma, which must be set on the database **before any tables are created** (it's a no-op on existing databases). The observability schema migration must check `PRAGMA auto_vacuum` and warn if it's 0 (NONE) — in that case, fall back to periodic `VACUUM` (e.g., weekly, during low activity) instead of `incremental_vacuum`. For new installations, set `PRAGMA auto_vacuum=INCREMENTAL` in the DB initialization code (`server/db/runtime.ts`).

The dashboard queries raw data for short time ranges (< 7d) and `metrics_hourly` for longer ranges, switching automatically based on the selected time range.

Configurable via `METRICS_RETENTION_DAYS` (default: 7) and `METRICS_AGGREGATE_RETENTION_DAYS` (default: 90).

---

## 4. Request Tracing (Express Middleware)

### Request ID Middleware

`server/observability/request-trace-middleware.ts`:

```typescript
app.use((req, res, next) => {
  const requestId = req.headers["x-request-id"] || crypto.randomUUID();
  req.requestId = requestId;
  const start = performance.now();

  res.on("finish", () => {
    const duration = performance.now() - start;
    log.info({ requestId, method: req.method, path: req.path, status: res.statusCode, duration_ms: duration }, "request completed");
    // IMPORTANT: Never use req.path as metric label — unbounded cardinality.
    // req.route?.path gives the template ("/api/core/tasks/:taskId"), not the instance.
    // In Express 5 global middleware, req.route is often undefined. Solution:
    // Register this as a late middleware (after routes) or use a res.on("finish")
    // hook that reads req.route AFTER route matching has occurred.
    // Fallback is always "unmatched" — never the raw path.
    const route = req.route?.path || "unmatched";
    recordHistogram("http.request.duration_ms", duration, { method: req.method, route, status: String(res.statusCode) });
  });

  next();
});
```

### AsyncLocalStorage Context Propagation

`server/observability/request-context.ts`:

```typescript
import { AsyncLocalStorage } from "node:async_hooks";

export const requestContext = new AsyncLocalStorage<{ requestId: string }>();
```

The middleware wraps `next()` in `requestContext.run({ requestId }, () => next())`. All child loggers within a request automatically include `requestId` via the Pino mixin.

### Request → Workflow Correlation

When an API call triggers a workflow (e.g., `POST /api/core/tasks`), the `requestId` is stored as an attribute on the workflow's root span. This allows tracing a failed workflow back to the originating HTTP request.

### WebSocket

WS messages get a `messageId` using the same pattern. The WS handler in `server/ws/` wraps each message processing in a `requestContext.run()`.

---

## 5. OTLP Export Layer

### Configuration

| Env Var | Default | Description |
|---------|---------|-------------|
| `OTLP_ENABLED` | `false` | Enable export |
| `OTLP_ENDPOINT` | `http://localhost:4318` | OTLP HTTP endpoint |
| `OTLP_HEADERS` | `""` | Auth headers (e.g., `Authorization=Bearer xxx`) |
| `OTLP_EXPORT_INTERVAL_MS` | `30000` | Batch export interval |
| `OTLP_EXPORT_LOGS` | `true` | Export logs |
| `OTLP_EXPORT_TRACES` | `true` | Export traces |
| `OTLP_EXPORT_METRICS` | `true` | Export metrics |

### Architecture

```
SQLite (workflow_spans, metrics, pino logs)
         │
         ▼
  OTLP Export Worker (setInterval)
    ├── Reads new/unexported entries
    ├── Converts to OTel protobuf format
    ├── POST /v1/traces, /v1/metrics, /v1/logs
    └── Marks exported entries (exported_at column)
```

No OTel SDK in app code. The exporter is a standalone background worker that reads from SQLite (the `logs`, `workflow_spans`, and `metrics` tables) and speaks OTLP HTTP. Dependencies: only `@opentelemetry/otlp-transformer` for protobuf serialization.

### Internal → OTel Mapping

| Internal | OTel |
|----------|------|
| `workflow_spans.trace_id` | OTel `traceId` (unique per execution run) |
| `workflow_spans.task_id` | OTel resource attribute `octooffice.task.id` |
| `workflow_spans.id` | OTel `spanId` |
| `workflow_spans.kind: "phase"` | `SpanKind.INTERNAL` + `octooffice.phase` attribute |
| `workflow_spans.events` | OTel Span Events |
| `metrics.*` | OTel Metrics (Counter → Sum, Histogram → Histogram) |
| `logs.*` | OTel LogRecord |

### Single Export Path

All three signals (logs, traces, metrics) flow through the same SQLite → OTLP export worker. No separate Pino transport for logs — this avoids a dual-path architecture and keeps the export logic in one place. The `logs` table (see Section 1) serves as the buffer; the exporter reads unexported rows, converts to OTel LogRecords, and POSTs to `/v1/logs`. This means `pino-opentelemetry-transport` is **not needed** as a dependency.

### Graceful Degradation

If the OTLP endpoint is unreachable, the exporter logs a warning and retries with exponential backoff. The app functions unchanged — SQLite remains the source of truth.

---

## 6. Observability Dashboard (Frontend)

### Location

New tab in Settings: "Observability" — alongside ComfyUI, MCP, Knowledge, etc.

### Layout

Segmented control within the tab (same pattern as Pack Editor modes):

```
Settings > Observability
┌─────────────────────────────────────────────────────┐
│  [Logs]  [Traces]  [Metrics]  [Config]              │
│─────────────────────────────────────────────────────│
│                                                     │
│  (Content switches per segment)                     │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### Segment: Logs

- Real-time log stream via WebSocket (`log_stream` event)
- Filters: level (debug/info/warn/error), module (dropdown of ~15 child loggers), free-text search
- Time range selector (15m, 1h, 24h, custom)
- Optional `taskId` filter for workflow correlation
- JSON expand for structured log fields (clickable)
- Color-coded by level, monospace font, auto-scroll with pause-on-hover

### Segment: Traces

- Trace list (execution runs, grouped by task) with status, duration, pack name, run index
- Click opens **waterfall/Gantt view** of the span hierarchy:
  - Horizontal bars show duration per span
  - Color coding: green (ok), red (error), yellow (timeout), gray (running)
  - Nesting shows parent-child relationships
  - Click on a span shows: attributes, events timeline, correlated logs
- Filters: pack, status, time range, minimum duration ("show only traces > 60s")
- Direct link from TaskBoard: "View Trace" button on each task

### Segment: Metrics

Predefined panels (no custom dashboard builder):
- **Workflow Health:** Success rate, average duration per pack (bar chart)
- **Phase Performance:** Heatmap of phase durations over time
- **Agent Stats:** Spawns per provider, error rate, average runtime
- **HTTP Overview:** Request rate, latency percentiles (p50, p95, p99), error rate
- **System:** Active workflows, DB query duration

Time range selector (1h, 6h, 24h, 7d). Chart library: **recharts**.

### Segment: Config

- OTLP export settings (endpoint, interval, enable/disable per signal)
- Runtime log level change (no restart required)
- Retention settings

**Configuration precedence (highest wins):**

| Priority | Source | Persistence | When Applied |
|----------|--------|-------------|-------------|
| 1 (highest) | Environment variables | Per-process | Startup only, immutable at runtime |
| 2 | Settings DB (`settings` table) | Persistent | Applied on save, survives restart |
| 3 | Defaults (hardcoded) | — | Fallback |

Env vars always win — if `LOG_LEVEL=error` is set, the UI cannot override it (the Config UI shows it as "locked by env var"). This prevents confusion when someone sets an env var and the UI seems to have no effect.

**Reload mechanism:** When a setting is changed via the Config UI:
1. Write to `settings` table (key: `observability_config`, value: JSON)
2. Emit an internal event (`observability:config-changed`) via the existing EventEmitter pattern
3. Listeners in `logger.ts`, `metrics.ts`, `otlp-exporter.ts` pick up changes:
   - Logger: `logger.level = newLevel` (Pino supports runtime level change)
   - Metrics flush interval: clear and re-create the `setInterval`
   - OTLP exporter: restart export worker with new endpoint/interval
   - Retention job: update thresholds (applied on next hourly run)

### API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/ops/observability/logs` | Paginated logs, filters via query params |
| `GET /api/ops/observability/traces` | Trace list with aggregate info |
| `GET /api/ops/observability/traces/:traceId` | Full span tree of a trace |
| `GET /api/ops/observability/traces/:traceId/logs` | Correlated logs for a trace |
| `GET /api/ops/observability/metrics/:name` | Time series of a metric |
| `GET /api/ops/observability/metrics/summary` | Aggregated key metrics for dashboard |
| `WS /ws` (new event: `log_stream`) | Real-time log push (see WS Subscription below) |

### WS Log Streaming Architecture

The current WS hub (`server/ws/hub.ts`) is broadcast-only with no inbound message handling. Adding `log_stream` requires a **subscription model** — this is a non-trivial change to the hub:

**Required hub changes:**
1. Add inbound message parsing to the WS connection handler (currently only outbound)
2. Add a `subscriptions` Map per client tracking active subscriptions
3. Add `subscribe_logs` / `unsubscribe_logs` message types with optional filter params (`{ level?, module?, taskId? }`)
4. Only broadcast `log_stream` events to subscribed clients (not all connected clients)

**Backpressure:**
- Batch interval: 500ms (consistent with existing hub patterns: `cli_output` at 250ms, `subtask_update` at 150ms)
- Max batch size: 60 entries (matches existing `MAX_BATCH_QUEUE`)
- If buffer exceeds max, oldest entries are dropped with a `log_stream_overflow` event sent to the client
- Server-side filtering: apply the client's subscription filters before buffering (don't buffer logs the client doesn't want)

**Scope consideration:** This hub upgrade is a prerequisite for Phase 5 (Dashboard). It should be implemented as a standalone sub-task within Phase 5, not underestimated as a "small add-on". Estimated: ~200 LoC for the subscription model, ~100 LoC for the log stream producer.

### Styling

Consistent with existing OctoOffice design: `empire` palette, glass morphism, `backdrop-blur`. Trace waterfall uses the same color language as the Pack Editor phase status colors.

---

## Dependencies

### New npm packages

| Package | Purpose | Size |
|---------|---------|------|
| `pino` | Structured JSON logger | ~150KB |
| `pino-pretty` | Dev-mode human-readable output (devDependency) | ~100KB |
| `@opentelemetry/otlp-transformer` | Protobuf serialization for OTLP export | ~200KB |
| `recharts` | Chart library for metrics dashboard | ~300KB |

### No new infrastructure required

Everything runs locally. SQLite is the only storage backend. OTLP export is opt-in.

---

## Implementation Phases

| Phase | Scope | Standalone Value |
|-------|-------|-----------------|
| 1a | Pino logger + child loggers + multi-destination setup | Logger infrastructure ready |
| 1b | Migrate 144 console.* calls (separate PR, mechanical diff across 43 files) | Structured logs, filterable, JSON format |
| 2 | Workflow tracing (workflow_spans table + instrumentation) | Diagnose failed workflows with span trees |
| 3 | Request tracing middleware + AsyncLocalStorage | Request correlation, HTTP metrics |
| 4 | Metrics collection (metrics table + instrumentation) | Performance visibility, trend detection |
| 5 | Observability dashboard (Settings tab, all 4 segments) | Visual diagnostics without external tools |
| 6 | OTLP export layer | Cloud-ready, Grafana/Datadog integration |

Each phase delivers independent value. No phase depends on a later phase.
