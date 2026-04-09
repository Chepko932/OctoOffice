# Observability Stack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all ad-hoc console.log calls with structured Pino logging, add workflow tracing with spans, collect metrics, build an in-app observability dashboard, and provide optional OTLP export for cloud backends.

**Architecture:** Bottom-up approach — Pino logger first, then workflow tracing (SQLite-backed spans), request tracing (AsyncLocalStorage), metrics collection (batched writes), built-in Settings tab dashboard, and finally OTLP export. Each phase delivers standalone value. SQLite is the single local store; OTel is export-only.

**Tech Stack:** Pino (logging), SQLite via `node:sqlite` DatabaseSync (storage), AsyncLocalStorage (request context), recharts (dashboard charts), `@opentelemetry/otlp-transformer` (OTLP serialization), Express 5 middleware, React 19 + TailwindCSS 4 (dashboard UI).

**Spec:** `docs/superpowers/specs/2026-03-24-observability-stack-design.md`

---

## File Structure

### New Files

```
server/observability/
├── logger.ts                        # Pino instance, multistream, switchable SQLite stream
├── request-context.ts               # AsyncLocalStorage<{ requestId: string }>
├── request-trace-middleware.ts       # Express middleware: requestId, duration, metrics
├── tracer.ts                        # startTrace/startSpan/endSpan/addEvent, in-memory buffer → SQLite
├── metrics.ts                       # incCounter/recordHistogram/setGauge, batched writes
├── retention.ts                     # Hourly cleanup job: aggregate, purge, vacuum
├── otlp-exporter.ts                 # Background worker: SQLite → OTLP HTTP
├── index.ts                         # Re-exports
├── __tests__/
│   ├── logger.test.ts
│   ├── tracer.test.ts
│   ├── metrics.test.ts
│   ├── retention.test.ts
│   ├── request-trace-middleware.test.ts
│   └── otlp-exporter.test.ts

server/modules/bootstrap/schema/
└── observability-schema-migrations.ts  # logs, workflow_spans, metrics, metrics_hourly tables

server/modules/routes/ops/
└── observability.ts                 # Dashboard API endpoints

src/components/settings/
└── ObservabilitySettingsTab.tsx      # Frontend: Logs, Traces, Metrics, Config segments

src/api/
└── observability.ts                 # Frontend API client
```

### Modified Files

```
server/db/runtime.ts                 # Add auto_vacuum=INCREMENTAL for new DBs
server/server-main.ts                # Wire logger, attach destinations, register middleware
server/modules/lifecycle.ts          # Register retention job interval, migrate console.* calls
server/modules/lifecycle/register-graceful-shutdown.ts  # Migrate console.* calls
server/modules/workflow/orchestration/graph-runner.ts    # Add span instrumentation
server/modules/workflow/agents/cli-runtime.ts           # Add agent spawn spans
server/modules/workflow/orchestration/run-complete-handler.ts  # Add span events
server/modules/routes/core/tasks/crud.ts                # Copy task_logs before DELETE
server/ws/hub.ts                     # Add subscription model for log_stream
server/modules/bootstrap/schema/task-schema-migrations.ts  # Add span_id to task_logs
package.json                         # Add pino, pino-pretty, recharts, @opentelemetry/otlp-transformer
src/components/Settings.tsx           # Add Observability tab
(+ 43 server files for console.* migration — Phase 1b, separate PR)
```

---

## Task 1: Install Dependencies & Schema Foundation

**Files:**
- Modify: `package.json`
- Create: `server/modules/bootstrap/schema/observability-schema-migrations.ts`
- Modify: `server/db/runtime.ts:74-77` (auto_vacuum pragma)
- Modify: `server/server-main.ts` (call schema migration)
- Modify: `server/modules/bootstrap/schema/task-schema-migrations.ts` (add span_id to task_logs)
- Test: `server/observability/__tests__/logger.test.ts` (placeholder for now)

- [ ] **Step 1: Install npm packages**

```bash
pnpm add pino
pnpm add -D pino-pretty
```

Note: `recharts` and `@opentelemetry/otlp-transformer` are installed in later phases when needed.

- [ ] **Step 2: Run install verification**

Run: `pnpm exec tsc --noEmit`
Expected: PASS (no type errors from new deps)

- [ ] **Step 3: Create observability schema migration file**

Create `server/modules/bootstrap/schema/observability-schema-migrations.ts`:

```typescript
import type { DatabaseSync } from "node:sqlite";

export function applyObservabilitySchemaMigrations(db: DatabaseSync): void {
  // Logs table (Pino persistence)
  db.exec(`
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level INTEGER NOT NULL,
      module TEXT,
      message TEXT NOT NULL,
      data TEXT,
      logged_at INTEGER NOT NULL,
      exported_at INTEGER
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_logs_time ON logs(logged_at)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_logs_module_level ON logs(module, level)`);
  // Partial index for OTLP exporter queries (WHERE exported_at IS NULL)
  try { db.exec(`CREATE INDEX IF NOT EXISTS idx_logs_unexported ON logs(exported_at) WHERE exported_at IS NULL`); } catch { /* SQLite < 3.15 fallback */ }

  // Workflow spans table
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflow_spans (
      id TEXT PRIMARY KEY,
      trace_id TEXT NOT NULL,
      task_id TEXT,
      parent_span_id TEXT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT DEFAULT 'ok',
      start_time INTEGER NOT NULL,
      end_time INTEGER,
      attributes TEXT,
      events TEXT,
      exported_at INTEGER
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_spans_trace ON workflow_spans(trace_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_spans_task ON workflow_spans(task_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_spans_parent ON workflow_spans(parent_span_id)`);
  try { db.exec(`CREATE INDEX IF NOT EXISTS idx_spans_unexported ON workflow_spans(exported_at) WHERE exported_at IS NULL`); } catch { /* partial index fallback */ }

  // Metrics table
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      value REAL NOT NULL,
      labels TEXT,
      recorded_at INTEGER NOT NULL,
      exported_at INTEGER
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_metrics_name_time ON metrics(name, recorded_at)`);
  try { db.exec(`CREATE INDEX IF NOT EXISTS idx_metrics_unexported ON metrics(exported_at) WHERE exported_at IS NULL`); } catch { /* partial index fallback */ }

  // Hourly aggregates
  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics_hourly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      labels TEXT,
      hour INTEGER NOT NULL,
      count INTEGER NOT NULL,
      sum REAL,
      min REAL,
      max REAL,
      avg REAL
    )
  `);
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_metrics_hourly_key
    ON metrics_hourly(name, labels, hour)
  `);

  // Add span_id column to task_logs for waterfall correlation
  try {
    db.exec(`ALTER TABLE task_logs ADD COLUMN span_id TEXT`);
  } catch {
    // Column already exists
  }
}
```

- [ ] **Step 4: Add auto_vacuum pragma for new databases**

In `server/db/runtime.ts`, after line 74 (`const db = new DatabaseSync(dbPath)`), before the existing PRAGMAs at lines 75-77, add:

```typescript
// Enable incremental vacuum for observability table cleanup.
// This is a no-op on existing databases (must be set before first table creation).
// The observability retention job uses PRAGMA incremental_vacuum to reclaim space.
const autoVacuum = db.prepare("PRAGMA auto_vacuum").get() as { auto_vacuum: number } | undefined;
if (autoVacuum && autoVacuum.auto_vacuum === 0) {
  // Only works on brand-new databases. For existing DBs, retention falls back to periodic VACUUM.
  try {
    db.exec("PRAGMA auto_vacuum = INCREMENTAL");
  } catch {
    // Database already has tables — auto_vacuum cannot be changed.
    // Retention job will fall back to periodic VACUUM instead of incremental_vacuum.
    console.warn("[db] auto_vacuum=INCREMENTAL not set (existing DB). Retention will use periodic VACUUM.");
  }
}
```

- [ ] **Step 5: Wire schema migration into server startup**

In `server/server-main.ts`, after the existing schema migrations (find where `applyTaskSchemaMigrations(db)` is called), add:

```typescript
import { applyObservabilitySchemaMigrations } from "./modules/bootstrap/schema/observability-schema-migrations.js";

// After existing migrations:
applyObservabilitySchemaMigrations(db);
```

- [ ] **Step 6: Verify schema creation works**

Run: `pnpm test:api`
Expected: All existing tests pass (schema migration is additive, no breaking changes).

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-lock.yaml server/modules/bootstrap/schema/observability-schema-migrations.ts server/db/runtime.ts server/server-main.ts server/modules/bootstrap/schema/task-schema-migrations.ts
git commit -m "feat(observability): add schema foundation and pino dependency

Add logs, workflow_spans, metrics, metrics_hourly tables.
Add span_id column to task_logs for waterfall correlation.
Set auto_vacuum=INCREMENTAL for new databases.
Install pino for structured logging."
```

---

## Task 2: Pino Logger with Switchable Multi-Destination

**Files:**
- Create: `server/observability/logger.ts`
- Create: `server/observability/request-context.ts`
- Create: `server/observability/index.ts`
- Create: `server/observability/__tests__/logger.test.ts`

- [ ] **Step 1: Write the failing test for logger**

Create `server/observability/__tests__/logger.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("logger", () => {
  beforeEach(() => {
    vi.resetModules();
    // Ensure test uses json output, not pino-pretty
    process.env.NODE_ENV = "production";
  });

  afterEach(() => {
    delete process.env.NODE_ENV;
    delete process.env.LOG_LEVEL;
    vi.restoreAllMocks();
  });

  it("exports a pino logger instance", async () => {
    const { logger } = await import("../logger.js");
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe("function");
    expect(typeof logger.error).toBe("function");
    expect(typeof logger.child).toBe("function");
  });

  it("creates child loggers with module context", async () => {
    const { logger } = await import("../logger.js");
    const child = logger.child({ module: "test-module" });
    expect(child).toBeDefined();
    expect(typeof child.info).toBe("function");
  });

  it("respects LOG_LEVEL env var", async () => {
    process.env.LOG_LEVEL = "warn";
    const { logger } = await import("../logger.js");
    expect(logger.level).toBe("warn");
  });

  it("buffers log entries before DB attachment and flushes after", async () => {
    const { logger, attachSqliteDestination, getSqliteBuffer } = await import("../logger.js");

    // Log before DB attached — should buffer
    logger.info({ module: "test" }, "buffered message");

    const buffer = getSqliteBuffer();
    expect(buffer.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run server/observability/__tests__/logger.test.ts`
Expected: FAIL — module `../logger.js` does not exist

- [ ] **Step 3: Create request-context.ts**

Create `server/observability/request-context.ts`:

```typescript
import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  requestId: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();
```

- [ ] **Step 4: Create logger.ts with switchable SQLite stream**

Create `server/observability/logger.ts`:

```typescript
import pino, { type DestinationStream, type Logger } from "pino";
import { requestContext } from "./request-context.js";

const isDev = process.env.NODE_ENV !== "production";

interface LogEntry {
  level: number;
  module?: string;
  msg: string;
  data: string; // JSON-serialized full log object
  logged_at: number;
}

// In-memory buffer for pre-DB log entries
const sqliteBuffer: LogEntry[] = [];
let dbWriter: ((entries: LogEntry[]) => void) | null = null;
let flushInterval: ReturnType<typeof setInterval> | null = null;

function parseLogEntry(chunk: string): LogEntry | null {
  try {
    const obj = JSON.parse(chunk);
    return {
      level: obj.level ?? 30,
      module: obj.module ?? undefined,
      msg: obj.msg ?? "",
      data: chunk,
      logged_at: obj.time ?? Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * Switchable SQLite destination stream.
 * Pre-DB: buffers entries in memory.
 * Post-DB: writes buffered + new entries to SQLite via batched inserts.
 */
const sqliteStream: DestinationStream = {
  write(chunk: string): boolean {
    const entry = parseLogEntry(chunk);
    if (!entry) return true;

    if (dbWriter) {
      sqliteBuffer.push(entry);
      if (sqliteBuffer.length >= 100) {
        flushSqliteBuffer();
      }
    } else {
      sqliteBuffer.push(entry);
    }
    return true;
  },
};

function flushSqliteBuffer(): void {
  if (!dbWriter || sqliteBuffer.length === 0) return;
  const entries = sqliteBuffer.splice(0);
  dbWriter(entries);
}

/**
 * Call after DB init to start persisting logs.
 * @param db - DatabaseSync instance
 */
export function attachSqliteDestination(db: {
  prepare: (sql: string) => { run: (...params: unknown[]) => void };
}): void {
  const stmt = db.prepare(
    "INSERT INTO logs (level, module, message, data, logged_at) VALUES (?, ?, ?, ?, ?)",
  );

  dbWriter = (entries: LogEntry[]) => {
    for (const e of entries) {
      stmt.run(e.level, e.module ?? null, e.msg, e.data, e.logged_at);
    }
  };

  // Flush any buffered entries from before DB was ready
  flushSqliteBuffer();

  // Periodic flush every 5 seconds
  flushInterval = setInterval(flushSqliteBuffer, 5_000);
}

/** Flush pending logs and stop the flush interval. Called during graceful shutdown. */
export function shutdownLogger(): void {
  flushSqliteBuffer();
  if (flushInterval) {
    clearInterval(flushInterval);
    flushInterval = null;
  }
}

/** Expose buffer for testing. */
export function getSqliteBuffer(): readonly LogEntry[] {
  return sqliteBuffer;
}

// Build the logger with multistream (stdout always, SQLite switchable)
const stdoutDest = isDev
  ? undefined // pino-pretty via transport (below)
  : pino.destination({ dest: 1, sync: false });

const logLevel = process.env.LOG_LEVEL || (isDev ? "debug" : "info");

export const logger: Logger = isDev
  ? pino({
      level: logLevel,
      transport: { target: "pino-pretty", options: { colorize: true } },
      mixin() {
        const ctx = requestContext.getStore();
        return ctx ? { requestId: ctx.requestId } : {};
      },
    })
  : pino(
      {
        level: logLevel,
        mixin() {
          const ctx = requestContext.getStore();
          return ctx ? { requestId: ctx.requestId } : {};
        },
      },
      pino.multistream([
        { stream: stdoutDest!, level: logLevel as pino.Level },
        { stream: sqliteStream, level: "info" },
      ]),
    );
```

- [ ] **Step 5: Create index.ts re-exports**

Create `server/observability/index.ts`:

```typescript
export { logger, attachSqliteDestination, shutdownLogger } from "./logger.js";
export { requestContext, type RequestContext } from "./request-context.js";
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm vitest run server/observability/__tests__/logger.test.ts`
Expected: All 4 tests PASS

- [ ] **Step 7: Wire logger into server-main.ts**

In `server/server-main.ts`, after the DB initialization and schema migrations:

```typescript
import { attachSqliteDestination } from "./observability/index.js";

// After: applyObservabilitySchemaMigrations(db);
attachSqliteDestination(db);
```

- [ ] **Step 8: Run full API test suite**

Run: `pnpm test:api`
Expected: All existing tests pass

- [ ] **Step 9: Commit**

```bash
git add server/observability/ server/server-main.ts
git commit -m "feat(observability): add Pino logger with switchable SQLite destination

Two-phase init: stdout-only at module load, SQLite attached after DB init.
In-memory buffer handles pre-DB log entries.
AsyncLocalStorage for request context propagation.
Child logger pattern: logger.child({ module: 'name' })."
```

---

## Task 3: Migrate console.* Calls (Separate PR)

**Files:**
- Modify: ~43 server files (mechanical replacement)
- Reference: `server/observability/logger.ts` (import)

This is a large mechanical diff. It should be its own PR for clean review.

- [ ] **Step 1: Create migration script inventory**

Run grep to get exact list of files and their console.* calls. Group by module name based on existing prefix patterns:

| Module Name | Files | Prefix Pattern |
|-------------|-------|----------------|
| `server` | `lifecycle.ts`, `server-main.ts` | `[OctoOffice]` |
| `db` | `db/runtime.ts` | (no prefix, boot logs) |
| `oauth` | `oauth/*.ts` | `[oauth]` |
| `ceo-orchestrator` | `lifecycle/ceo-orchestrator.ts` | `[CEO Orchestrator]` |
| `run-complete` | `orchestration/run-complete-handler.ts` | `[handleTaskRunComplete]` |
| `graceful-shutdown` | `lifecycle/register-graceful-shutdown.ts` | `[OctoOffice]` |
| `graph-runner` | `orchestration/graph-runner.ts` | (various) |
| `cli-runtime` | `agents/cli-runtime.ts` | (various) |
| `direct-chat` | `routes/collab/direct-chat-runtime-reply.ts` | (various) |
| `departments` | `routes/core/departments.ts` | `[departments]` |
| ... | (remaining ~33 files) | (map from grep output) |

- [ ] **Step 2: Migrate each file mechanically**

For each file:
1. Add import: `import { logger } from "<relative-path>/observability/logger.js";`
2. Add child logger: `const log = logger.child({ module: "<module-name>" });`
3. Replace `console.log(...)` → `log.info(...)` with structured context
4. Replace `console.warn(...)` → `log.warn(...)` with structured context
5. Replace `console.error(...)` → `log.error(...)` with structured context

**Boot-order exception:** In `server/db/runtime.ts` lines 78-97, keep these as `console.*` calls with `// pre-logger boot: runs before Pino SQLite destination is attached` comment. These fire during `initializeDatabaseRuntime()` before the logger's SQLite stream is active. The stdout destination handles them fine.

**Do NOT touch:** `appendTaskLog()` calls. These write to the `task_logs` table for user-facing output and are a different system.

- [ ] **Step 3: Run lint and type check**

Run: `pnpm lint && pnpm exec tsc --noEmit`
Expected: PASS

- [ ] **Step 4: Run full test suite**

Run: `pnpm test`
Expected: All tests pass (some tests may mock console — update those to account for no more console calls in the tested modules)

- [ ] **Step 5: Commit as separate PR**

```bash
# Stage only the modified server files (not unrelated changes)
git add server/
git commit -m "refactor(observability): migrate 144 console.* calls to Pino structured logging

Mechanical replacement across 43 server files.
Each module gets a child logger with fixed context.
Boot-time logs in db/runtime.ts remain as console.* (pre-logger).
appendTaskLog() calls are unchanged (different system)."
```

---

## Task 4: Workflow Tracer (In-Memory Buffer → SQLite)

**Files:**
- Create: `server/observability/tracer.ts`
- Create: `server/observability/__tests__/tracer.test.ts`
- Modify: `server/observability/index.ts` (add re-exports)

- [ ] **Step 1: Write the failing test**

Create `server/observability/__tests__/tracer.test.ts`:

```typescript
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTracer, type Tracer } from "../tracer.js";

describe("tracer", () => {
  let db: DatabaseSync;
  let tracer: Tracer;

  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE workflow_spans (
        id TEXT PRIMARY KEY,
        trace_id TEXT NOT NULL,
        task_id TEXT,
        parent_span_id TEXT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT DEFAULT 'ok',
        start_time INTEGER NOT NULL,
        end_time INTEGER,
        attributes TEXT,
        events TEXT,
        exported_at INTEGER
      )
    `);
    tracer = createTracer(db);
  });

  afterEach(() => {
    tracer.shutdown();
    db.close();
  });

  it("startTrace returns a unique traceId", () => {
    const traceId1 = tracer.startTrace("task-1", "video_preprod");
    const traceId2 = tracer.startTrace("task-1", "video_preprod");
    expect(traceId1).not.toBe(traceId2);
  });

  it("startSpan + endSpan writes a span to SQLite", () => {
    const traceId = tracer.startTrace("task-1", "test-pack");
    const spanId = tracer.startSpan(traceId, "phase:concept", "phase", undefined, { phaseId: "concept" });
    tracer.endSpan(spanId, "ok");

    const rows = db.prepare("SELECT * FROM workflow_spans WHERE id = ?").all(spanId) as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].trace_id).toBe(traceId);
    expect(rows[0].task_id).toBe("task-1");
    expect(rows[0].name).toBe("phase:concept");
    expect(rows[0].kind).toBe("phase");
    expect(rows[0].status).toBe("ok");
    expect(rows[0].end_time).toBeGreaterThan(0);

    const attrs = JSON.parse(rows[0].attributes);
    expect(attrs.phaseId).toBe("concept");
  });

  it("addEvent accumulates events and flushes on endSpan", () => {
    const traceId = tracer.startTrace("task-1", "test-pack");
    const spanId = tracer.startSpan(traceId, "connector:text2img", "connector");
    tracer.addEvent(spanId, "workflow_submitted", { promptId: "abc" });
    tracer.addEvent(spanId, "poll_attempt", { attempt: 1 });
    tracer.addEvent(spanId, "poll_attempt", { attempt: 2 });
    tracer.endSpan(spanId, "ok");

    const row = db.prepare("SELECT events FROM workflow_spans WHERE id = ?").get(spanId) as any;
    const events = JSON.parse(row.events);
    expect(events).toHaveLength(3);
    expect(events[0].name).toBe("workflow_submitted");
    expect(events[1].name).toBe("poll_attempt");
    expect(events[2].attributes.attempt).toBe(2);
  });

  it("does not write to SQLite until endSpan is called", () => {
    const traceId = tracer.startTrace("task-1", "test-pack");
    tracer.startSpan(traceId, "agent:Vision", "agent");

    const rows = db.prepare("SELECT * FROM workflow_spans").all();
    expect(rows).toHaveLength(0); // Still in memory
  });

  it("supports parent-child span hierarchy", () => {
    const traceId = tracer.startTrace("task-1", "test-pack");
    const rootSpan = tracer.startSpan(traceId, "workflow:test", "system");
    const childSpan = tracer.startSpan(traceId, "phase:concept", "phase", rootSpan);
    tracer.endSpan(childSpan, "ok");
    tracer.endSpan(rootSpan, "ok");

    const child = db.prepare("SELECT parent_span_id FROM workflow_spans WHERE id = ?").get(childSpan) as any;
    expect(child.parent_span_id).toBe(rootSpan);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run server/observability/__tests__/tracer.test.ts`
Expected: FAIL — module `../tracer.js` does not exist

- [ ] **Step 3: Implement tracer.ts**

Create `server/observability/tracer.ts`:

```typescript
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type SpanKind = "phase" | "agent" | "connector" | "system";
export type SpanStatus = "ok" | "error" | "timeout" | "abandoned";

interface SpanEvent {
  time: number;
  name: string;
  attributes?: Record<string, unknown>;
}

interface InFlightSpan {
  id: string;
  traceId: string;
  taskId: string | null;
  parentSpanId: string | null;
  name: string;
  kind: SpanKind;
  startTime: number;
  attributes: Record<string, unknown>;
  events: SpanEvent[];
}

export interface Tracer {
  startTrace(taskId: string, packKey: string): string;
  startSpan(
    traceId: string,
    name: string,
    kind: SpanKind,
    parentSpanId?: string,
    attributes?: Record<string, unknown>,
  ): string;
  endSpan(spanId: string, status?: SpanStatus): void;
  addEvent(spanId: string, name: string, attributes?: Record<string, unknown>): void;
  /** Flush incomplete spans and stop safety-net interval. */
  shutdown(): void;
}

export function createTracer(db: DatabaseSync): Tracer {
  const inFlight = new Map<string, InFlightSpan>();
  const traceTaskMap = new Map<string, string>(); // traceId → taskId

  const insertStmt = db.prepare(`
    INSERT INTO workflow_spans (id, trace_id, task_id, parent_span_id, name, kind, status, start_time, end_time, attributes, events)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Safety-net: flush incomplete spans every 30s
  const safetyInterval = setInterval(() => {
    const cutoff = Date.now() - 30_000;
    for (const [id, span] of inFlight) {
      if (span.startTime < cutoff) {
        flushSpan(id, "ok", null);
      }
    }
  }, 30_000);

  function flushSpan(spanId: string, status: SpanStatus, endTime: number | null): void {
    const span = inFlight.get(spanId);
    if (!span) return;
    inFlight.delete(spanId);

    insertStmt.run(
      span.id,
      span.traceId,
      span.taskId,
      span.parentSpanId,
      span.name,
      span.kind,
      status,
      span.startTime,
      endTime,
      JSON.stringify(span.attributes),
      JSON.stringify(span.events),
    );
  }

  return {
    startTrace(taskId: string, packKey: string): string {
      const traceId = randomUUID();
      traceTaskMap.set(traceId, taskId);
      return traceId;
    },

    startSpan(
      traceId: string,
      name: string,
      kind: SpanKind,
      parentSpanId?: string,
      attributes?: Record<string, unknown>,
    ): string {
      const id = randomUUID();
      inFlight.set(id, {
        id,
        traceId,
        taskId: traceTaskMap.get(traceId) ?? null,
        parentSpanId: parentSpanId ?? null,
        name,
        kind,
        startTime: Date.now(),
        attributes: attributes ?? {},
        events: [],
      });
      return id;
    },

    endSpan(spanId: string, status: SpanStatus = "ok"): void {
      flushSpan(spanId, status, Date.now());
    },

    addEvent(spanId: string, name: string, attributes?: Record<string, unknown>): void {
      const span = inFlight.get(spanId);
      if (!span) return;
      span.events.push({ time: Date.now(), name, attributes });
    },

    shutdown(): void {
      clearInterval(safetyInterval);
      // Flush all remaining in-flight spans
      for (const id of [...inFlight.keys()]) {
        flushSpan(id, "abandoned", Date.now());
      }
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run server/observability/__tests__/tracer.test.ts`
Expected: All 5 tests PASS

- [ ] **Step 5: Add tracer exports to index.ts**

Update `server/observability/index.ts`:

```typescript
export { logger, attachSqliteDestination, shutdownLogger } from "./logger.js";
export { requestContext, type RequestContext } from "./request-context.js";
export { createTracer, type Tracer, type SpanKind, type SpanStatus } from "./tracer.js";
```

- [ ] **Step 6: Commit**

```bash
git add server/observability/tracer.ts server/observability/__tests__/tracer.test.ts server/observability/index.ts
git commit -m "feat(observability): add workflow tracer with in-memory buffering

startTrace/startSpan/endSpan/addEvent API.
Spans buffered in memory, flushed to SQLite on endSpan().
30-second safety-net flush for orphaned spans.
trace_id is per-execution-run, task_id stored as attribute."
```

---

## Task 5: Instrument Graph-Runner & CLI Runtime

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts`
- Modify: `server/modules/workflow/agents/cli-runtime.ts`
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts`
- Modify: `server/server-main.ts` (create and pass tracer instance)

- [ ] **Step 1: Create tracer instance in server-main.ts and add to RuntimeContext**

In `server/server-main.ts`, after `attachSqliteDestination(db)`:

```typescript
import { createTracer } from "./observability/index.js";

const tracer = createTracer(db);
```

Add `tracer` to the RuntimeContext object that is passed throughout the app. Find the RuntimeContext type definition and add `tracer: Tracer` to it.

- [ ] **Step 2: Instrument graph-runner seedSubtasks**

In `server/modules/workflow/orchestration/graph-runner.ts`, in the `seedSubtasks()` method (around line 78):

At the start of `seedSubtasks()`:
```typescript
const traceId = this.tracer.startTrace(taskId, pack.key);
const rootSpanId = this.tracer.startSpan(traceId, `workflow:${pack.key}`, "system", undefined, {
  taskId,
  packKey: pack.key,
});
// Store traceId and rootSpanId on the task (e.g., in task metadata or a local map)
```

The graph-runner needs a way to store the `traceId` and `rootSpanId` for later use by `onPhaseComplete`. Use either:
- A `Map<string, { traceId: string; rootSpanId: string }>` on the GraphRunner class, or
- Store in the task's `workflow_meta_json` DB column

- [ ] **Step 3: Instrument graph-runner onPhaseComplete**

In the `onPhaseComplete()` method (around line 133):

When a phase starts execution:
```typescript
const phaseSpanId = this.tracer.startSpan(traceId, `phase:${completedPhaseId}`, "phase", rootSpanId, {
  phaseId: completedPhaseId,
  packKey: pack.key,
});
```

When the phase completes (success or error):
```typescript
this.tracer.endSpan(phaseSpanId, subtaskStatus === "done" ? "ok" : "error");
```

When all phases complete and the workflow is done:
```typescript
this.tracer.endSpan(rootSpanId, "ok");
```

- [ ] **Step 4: Instrument cli-runtime spawnCliAgent**

In `server/modules/workflow/agents/cli-runtime.ts`, in the `spawnCliAgent()` function (around line 191):

At agent spawn:
```typescript
// The span should be created by the caller (graph-runner) and passed via context
// spawnCliAgent receives the spanId for the agent span
const agentSpanId = tracer.startSpan(traceId, `agent:${agentName}`, "agent", phaseSpanId, {
  provider,
  model,
  taskId,
});
```

On process exit (in the `close` event handler):
```typescript
tracer.endSpan(agentSpanId, exitCode === 0 ? "ok" : "error");
```

- [ ] **Step 5: Add span events in run-complete-handler**

In `server/modules/workflow/orchestration/run-complete-handler.ts`, in `handleTaskRunComplete()`:

```typescript
tracer.addEvent(agentSpanId, "run_complete", { exitCode, taskId });
```

- [ ] **Step 5b: Populate span_id on task_logs entries**

When `appendTaskLog()` is called within a span context, pass the current `spanId` to populate the `span_id` column added in Task 1. This enables the dashboard's waterfall view to show user-facing logs inline under their corresponding span.

In `server/modules/workflow/agents/providers/process-tools.ts`, modify `appendTaskLog` to accept an optional `spanId` parameter:

```typescript
function appendTaskLog(taskId: string, kind: string, message: string, spanId?: string): void {
  const t = nowMs();
  db.prepare("INSERT INTO task_logs (task_id, kind, message, created_at, span_id) VALUES (?, ?, ?, ?, ?)").run(
    taskId, kind, message, t, spanId ?? null,
  );
}
```

Pass `spanId` from the instrumented call sites (graph-runner, cli-runtime) where a span is active.

- [ ] **Step 6: Run full test suite**

Run: `pnpm test:api`
Expected: All tests pass. Some tests may need the tracer mocked — use a no-op tracer in test setup.

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/modules/workflow/agents/cli-runtime.ts server/modules/workflow/orchestration/run-complete-handler.ts server/server-main.ts
git commit -m "feat(observability): instrument graph-runner and cli-runtime with workflow spans

Workflow root span created at seedSubtasks().
Phase spans created at onPhaseComplete().
Agent spans created at spawnCliAgent(), ended on process exit.
Span events for run_complete in run-complete-handler."
```

---

## Task 6: Metrics Collection (Batched Writes)

**Files:**
- Create: `server/observability/metrics.ts`
- Create: `server/observability/__tests__/metrics.test.ts`
- Modify: `server/observability/index.ts` (add re-exports)

- [ ] **Step 1: Write the failing test**

Create `server/observability/__tests__/metrics.test.ts`:

```typescript
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMetricsCollector, type MetricsCollector } from "../metrics.js";

describe("metrics", () => {
  let db: DatabaseSync;
  let metrics: MetricsCollector;

  beforeEach(() => {
    vi.useFakeTimers();
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        value REAL NOT NULL,
        labels TEXT,
        recorded_at INTEGER NOT NULL,
        exported_at INTEGER
      )
    `);
    metrics = createMetricsCollector(db);
  });

  afterEach(() => {
    metrics.shutdown();
    db.close();
    vi.useRealTimers();
  });

  it("buffers counter increments and flushes on interval", async () => {
    metrics.incCounter("workflow.started", { pack: "video_preprod" });
    metrics.incCounter("workflow.started", { pack: "video_preprod" });

    // Not flushed yet
    const before = db.prepare("SELECT COUNT(*) as c FROM metrics").get() as any;
    expect(before.c).toBe(0);

    // Advance past flush interval (5s)
    await vi.advanceTimersByTimeAsync(5_100);

    const after = db.prepare("SELECT COUNT(*) as c FROM metrics").get() as any;
    expect(after.c).toBe(2);
  });

  it("flushes when buffer reaches 100 entries", () => {
    for (let i = 0; i < 100; i++) {
      metrics.incCounter("test.counter");
    }

    const count = db.prepare("SELECT COUNT(*) as c FROM metrics").get() as any;
    expect(count.c).toBe(100);
  });

  it("records histogram values with labels", async () => {
    metrics.recordHistogram("phase.duration_ms", 1500, { pack: "web_research", phase: "crawl" });
    await vi.advanceTimersByTimeAsync(5_100);

    const row = db.prepare("SELECT * FROM metrics WHERE name = ?").get("phase.duration_ms") as any;
    expect(row.type).toBe("histogram");
    expect(row.value).toBe(1500);
    const labels = JSON.parse(row.labels);
    expect(labels.pack).toBe("web_research");
  });

  it("shutdown flushes remaining buffer", () => {
    metrics.incCounter("test.final");
    metrics.shutdown();

    const count = db.prepare("SELECT COUNT(*) as c FROM metrics").get() as any;
    expect(count.c).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run server/observability/__tests__/metrics.test.ts`
Expected: FAIL — module does not exist

- [ ] **Step 3: Implement metrics.ts**

Create `server/observability/metrics.ts`:

```typescript
import type { DatabaseSync } from "node:sqlite";

interface MetricEntry {
  name: string;
  type: "counter" | "histogram" | "gauge";
  value: number;
  labels: string | null; // JSON
  recorded_at: number;
}

export interface MetricsCollector {
  incCounter(name: string, labels?: Record<string, string>): void;
  recordHistogram(name: string, value: number, labels?: Record<string, string>): void;
  setGauge(name: string, value: number, labels?: Record<string, string>): void;
  shutdown(): void;
}

const FLUSH_INTERVAL_MS = 5_000;
const FLUSH_THRESHOLD = 100;

export function createMetricsCollector(db: DatabaseSync): MetricsCollector {
  const buffer: MetricEntry[] = [];

  const insertStmt = db.prepare(
    "INSERT INTO metrics (name, type, value, labels, recorded_at) VALUES (?, ?, ?, ?, ?)",
  );

  function flush(): void {
    if (buffer.length === 0) return;
    const entries = buffer.splice(0);
    for (const e of entries) {
      insertStmt.run(e.name, e.type, e.value, e.labels, e.recorded_at);
    }
  }

  function maybeFlush(): void {
    if (buffer.length >= FLUSH_THRESHOLD) {
      flush();
    }
  }

  const interval = setInterval(flush, FLUSH_INTERVAL_MS);

  function serializeLabels(labels?: Record<string, string>): string | null {
    return labels && Object.keys(labels).length > 0 ? JSON.stringify(labels) : null;
  }

  return {
    incCounter(name: string, labels?: Record<string, string>): void {
      buffer.push({
        name,
        type: "counter",
        value: 1,
        labels: serializeLabels(labels),
        recorded_at: Date.now(),
      });
      maybeFlush();
    },

    recordHistogram(name: string, value: number, labels?: Record<string, string>): void {
      buffer.push({
        name,
        type: "histogram",
        value,
        labels: serializeLabels(labels),
        recorded_at: Date.now(),
      });
      maybeFlush();
    },

    setGauge(name: string, value: number, labels?: Record<string, string>): void {
      buffer.push({
        name,
        type: "gauge",
        value,
        labels: serializeLabels(labels),
        recorded_at: Date.now(),
      });
      maybeFlush();
    },

    shutdown(): void {
      clearInterval(interval);
      flush();
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run server/observability/__tests__/metrics.test.ts`
Expected: All 4 tests PASS

- [ ] **Step 5: Add exports to index.ts**

Update `server/observability/index.ts` to add:

```typescript
export { createMetricsCollector, type MetricsCollector } from "./metrics.js";
```

- [ ] **Step 6: Commit**

```bash
git add server/observability/metrics.ts server/observability/__tests__/metrics.test.ts server/observability/index.ts
git commit -m "feat(observability): add metrics collector with batched SQLite writes

incCounter/recordHistogram/setGauge API.
In-memory buffer flushes every 5s or at 100 entries.
Serialized labels as JSON for flexible querying."
```

---

## Task 7: Request Tracing Middleware

**Files:**
- Create: `server/observability/request-trace-middleware.ts`
- Create: `server/observability/__tests__/request-trace-middleware.test.ts`
- Modify: `server/server-main.ts` (register middleware)

- [ ] **Step 1: Write the failing test**

Create `server/observability/__tests__/request-trace-middleware.test.ts`:

```typescript
import { describe, expect, it, vi } from "vitest";
import { createRequestTraceMiddleware } from "../request-trace-middleware.js";
import { requestContext } from "../request-context.js";

describe("request-trace-middleware", () => {
  it("sets requestId on req and propagates via AsyncLocalStorage", () => {
    const middleware = createRequestTraceMiddleware({
      recordHistogram: vi.fn(),
      incCounter: vi.fn(),
    });

    let capturedRequestId: string | undefined;
    const req = { headers: {}, method: "GET", path: "/api/test" } as any;
    const res = {
      statusCode: 200,
      on: vi.fn((event: string, cb: () => void) => {
        if (event === "finish") cb();
      }),
    } as any;

    middleware(req, res, () => {
      capturedRequestId = requestContext.getStore()?.requestId;
    });

    expect(req.requestId).toBeDefined();
    expect(capturedRequestId).toBe(req.requestId);
  });

  it("respects x-request-id header", () => {
    const middleware = createRequestTraceMiddleware({
      recordHistogram: vi.fn(),
      incCounter: vi.fn(),
    });

    const req = { headers: { "x-request-id": "custom-id-123" }, method: "GET", path: "/test" } as any;
    const res = {
      statusCode: 200,
      on: vi.fn((event: string, cb: () => void) => {
        if (event === "finish") cb();
      }),
    } as any;

    middleware(req, res, () => {});

    expect(req.requestId).toBe("custom-id-123");
  });

  it("records http.request.duration_ms metric with route template", () => {
    const recordHistogram = vi.fn();
    const middleware = createRequestTraceMiddleware({ recordHistogram, incCounter: vi.fn() });

    const req = {
      headers: {},
      method: "POST",
      path: "/api/core/tasks/abc123",
      route: { path: "/api/core/tasks/:taskId" },
    } as any;
    const res = {
      statusCode: 201,
      on: vi.fn((event: string, cb: () => void) => {
        if (event === "finish") cb();
      }),
    } as any;

    middleware(req, res, () => {});

    expect(recordHistogram).toHaveBeenCalledWith(
      "http.request.duration_ms",
      expect.any(Number),
      { method: "POST", route: "/api/core/tasks/:taskId", status: "201" },
    );
  });

  it("uses 'unmatched' when no route is defined", () => {
    const recordHistogram = vi.fn();
    const middleware = createRequestTraceMiddleware({ recordHistogram, incCounter: vi.fn() });

    const req = { headers: {}, method: "GET", path: "/unknown" } as any;
    const res = {
      statusCode: 404,
      on: vi.fn((event: string, cb: () => void) => {
        if (event === "finish") cb();
      }),
    } as any;

    middleware(req, res, () => {});

    expect(recordHistogram).toHaveBeenCalledWith(
      "http.request.duration_ms",
      expect.any(Number),
      expect.objectContaining({ route: "unmatched" }),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run server/observability/__tests__/request-trace-middleware.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement request-trace-middleware.ts**

Create `server/observability/request-trace-middleware.ts`:

```typescript
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Request, Response, NextFunction } from "express";
import { requestContext } from "./request-context.js";
import { logger } from "./logger.js";

const log = logger.child({ module: "http" });

interface MetricsSink {
  recordHistogram(name: string, value: number, labels?: Record<string, string>): void;
  incCounter(name: string, labels?: Record<string, string>): void;
}

export function createRequestTraceMiddleware(metrics: MetricsSink) {
  return function requestTraceMiddleware(req: Request, res: Response, next: NextFunction): void {
    const requestId = (req.headers["x-request-id"] as string) || randomUUID();
    (req as any).requestId = requestId;
    const start = performance.now();

    res.on("finish", () => {
      const duration = performance.now() - start;
      const route = (req as any).route?.path || "unmatched";
      const status = String(res.statusCode);

      log.info(
        { requestId, method: req.method, path: req.path, status: res.statusCode, duration_ms: Math.round(duration) },
        "request completed",
      );

      metrics.recordHistogram("http.request.duration_ms", duration, {
        method: req.method,
        route,
        status,
      });
      metrics.incCounter("http.request.count", { method: req.method, route, status });
    });

    requestContext.run({ requestId }, () => next());
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run server/observability/__tests__/request-trace-middleware.test.ts`
Expected: All 4 tests PASS

- [ ] **Step 5: Add exports and wire into server-main.ts**

Update `server/observability/index.ts`:
```typescript
export { createRequestTraceMiddleware } from "./request-trace-middleware.js";
```

In `server/server-main.ts`, register middleware early (before route handlers):
```typescript
import { createRequestTraceMiddleware } from "./observability/index.js";

// After metrics collector creation:
app.use(createRequestTraceMiddleware(metricsCollector));
```

- [ ] **Step 6: Run full test suite**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 7: Commit**

```bash
git add server/observability/request-trace-middleware.ts server/observability/__tests__/request-trace-middleware.test.ts server/observability/index.ts server/server-main.ts
git commit -m "feat(observability): add request tracing middleware with AsyncLocalStorage

Generates requestId per request (or accepts x-request-id header).
Propagates via AsyncLocalStorage for automatic Pino mixin injection.
Records http.request.duration_ms and http.request.count metrics.
Uses route template for labels (never raw path)."
```

---

## Task 8: Instrument Metrics in Workflow & Connectors

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts` (workflow/phase metrics)
- Modify: `server/modules/workflow/agents/cli-runtime.ts` (agent metrics)
- Modify: `server/connectors/registry.ts` (connector metrics)

- [ ] **Step 1: Add workflow metrics to graph-runner**

In `seedSubtasks()`:
```typescript
metrics.incCounter("workflow.started", { pack: pack.key });
```

In `onPhaseComplete()` when phase finishes:
```typescript
metrics.incCounter("phase.status", { pack: pack.key, phase: phaseId, status: subtaskStatus });
metrics.recordHistogram("phase.duration_ms", durationMs, { pack: pack.key, phase: phaseId, kind: phase.capability_mode || "agent" });
```

When all phases complete:
```typescript
metrics.incCounter("workflow.completed", { pack: pack.key, status: "ok" });
metrics.recordHistogram("workflow.duration_ms", totalDurationMs, { pack: pack.key });
```

- [ ] **Step 2: Add agent metrics to cli-runtime**

In `spawnCliAgent()`:
```typescript
metrics.incCounter("agent.spawn", { provider, agent: agentName || "unknown" });
const agentStartTime = Date.now();
```

On process exit:
```typescript
metrics.recordHistogram("agent.duration_ms", Date.now() - agentStartTime, { provider });
metrics.incCounter("agent.exit_code", { provider, code: String(exitCode) });
```

- [ ] **Step 3: Add connector metrics to connector registry**

In `server/connectors/registry.ts`, wrap the execute method (or in the graph-runner's `executeConnectorPhase`):
```typescript
metrics.incCounter("connector.call", { connector: connectorName, capability });
const connStart = Date.now();
try {
  const result = await connector.execute(params);
  metrics.recordHistogram("connector.duration_ms", Date.now() - connStart, { connector: connectorName, capability });
  return result;
} catch (err) {
  metrics.incCounter("connector.error", { connector: connectorName, error_type: err.constructor.name });
  throw err;
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/modules/workflow/agents/cli-runtime.ts server/connectors/registry.ts
git commit -m "feat(observability): instrument workflow, agent, and connector metrics

workflow.started/completed/duration_ms in graph-runner.
phase.duration_ms and phase.status per phase transition.
agent.spawn/duration_ms/exit_code in cli-runtime.
connector.call/duration_ms/error in connector registry."
```

---

## Task 9: Retention & Cleanup Job

**Files:**
- Create: `server/observability/retention.ts`
- Create: `server/observability/__tests__/retention.test.ts`
- Modify: `server/modules/lifecycle.ts` (register interval)

- [ ] **Step 1: Write the failing test**

Create `server/observability/__tests__/retention.test.ts`:

```typescript
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runRetention } from "../retention.js";

describe("retention", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    // Create all required tables
    db.exec(`CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, level INTEGER, module TEXT, message TEXT, data TEXT, logged_at INTEGER, exported_at INTEGER)`);
    db.exec(`CREATE TABLE workflow_spans (id TEXT PRIMARY KEY, trace_id TEXT, task_id TEXT, parent_span_id TEXT, name TEXT, kind TEXT, status TEXT DEFAULT 'ok', start_time INTEGER, end_time INTEGER, attributes TEXT, events TEXT, exported_at INTEGER)`);
    db.exec(`CREATE TABLE metrics (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT, value REAL, labels TEXT, recorded_at INTEGER, exported_at INTEGER)`);
    db.exec(`CREATE TABLE metrics_hourly (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT, labels TEXT, hour INTEGER, count INTEGER, sum REAL, min REAL, max REAL, avg REAL)`);
    db.exec(`CREATE UNIQUE INDEX idx_metrics_hourly_key ON metrics_hourly(name, labels, hour)`);
  });

  afterEach(() => {
    db.close();
  });

  it("purges exported logs older than retention threshold", () => {
    const oldTime = Date.now() - 8 * 24 * 60 * 60 * 1000; // 8 days ago
    db.prepare("INSERT INTO logs (level, message, logged_at, exported_at) VALUES (30, 'old', ?, ?)").run(oldTime, oldTime + 1000);
    db.prepare("INSERT INTO logs (level, message, logged_at) VALUES (30, 'old-unexported', ?)").run(oldTime);
    db.prepare("INSERT INTO logs (level, message, logged_at) VALUES (30, 'recent', ?)").run(Date.now());

    runRetention(db, { metricsRetentionDays: 7, aggregateRetentionDays: 90, spanRetentionDays: 30, logRetentionDays: 7, maxLogRows: 500_000 });

    const rows = db.prepare("SELECT message FROM logs").all() as any[];
    expect(rows.map((r: any) => r.message)).toContain("recent");
    expect(rows.map((r: any) => r.message)).toContain("old-unexported"); // kept: not exported
    expect(rows.map((r: any) => r.message)).not.toContain("old"); // purged: exported + old
  });

  it("marks orphaned spans as abandoned after 24h", () => {
    const old = Date.now() - 25 * 60 * 60 * 1000; // 25 hours ago
    db.prepare("INSERT INTO workflow_spans (id, trace_id, name, kind, start_time) VALUES ('s1', 't1', 'test', 'agent', ?)").run(old);

    runRetention(db, { metricsRetentionDays: 7, aggregateRetentionDays: 90, spanRetentionDays: 30, logRetentionDays: 7, maxLogRows: 500_000 });

    const span = db.prepare("SELECT status, end_time FROM workflow_spans WHERE id = 's1'").get() as any;
    expect(span.status).toBe("abandoned");
    expect(span.end_time).toBeGreaterThan(0);
  });

  it("aggregates old metrics into metrics_hourly", () => {
    const oldTime = Date.now() - 8 * 24 * 60 * 60 * 1000;
    const hour = Math.floor(oldTime / 1000 / 3600) * 3600;
    db.prepare("INSERT INTO metrics (name, type, value, labels, recorded_at, exported_at) VALUES (?, ?, ?, ?, ?, ?)").run("test.counter", "counter", 1, '{"a":"b"}', oldTime, oldTime);
    db.prepare("INSERT INTO metrics (name, type, value, labels, recorded_at, exported_at) VALUES (?, ?, ?, ?, ?, ?)").run("test.counter", "counter", 1, '{"a":"b"}', oldTime + 1000, oldTime + 1000);

    runRetention(db, { metricsRetentionDays: 7, aggregateRetentionDays: 90, spanRetentionDays: 30, logRetentionDays: 7, maxLogRows: 500_000 });

    const agg = db.prepare("SELECT * FROM metrics_hourly WHERE name = 'test.counter'").get() as any;
    expect(agg.count).toBe(2);
    expect(agg.sum).toBe(2);
    expect(agg.hour).toBe(hour);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run server/observability/__tests__/retention.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement retention.ts**

Create `server/observability/retention.ts`:

```typescript
import type { DatabaseSync } from "node:sqlite";
import { logger } from "./logger.js";

const log = logger.child({ module: "retention" });

export interface RetentionConfig {
  metricsRetentionDays: number;
  aggregateRetentionDays: number;
  spanRetentionDays: number;
  logRetentionDays: number;
  maxLogRows: number;
}

const DEFAULT_CONFIG: RetentionConfig = {
  metricsRetentionDays: 7,
  aggregateRetentionDays: 90,
  spanRetentionDays: 30,
  logRetentionDays: 7,
  maxLogRows: 500_000,
};

export function runRetention(db: DatabaseSync, config: RetentionConfig = DEFAULT_CONFIG): void {
  const now = Date.now();

  // 1. Aggregate old metrics into hourly buckets
  const metricsThreshold = now - config.metricsRetentionDays * 24 * 60 * 60 * 1000;
  const oldMetrics = db.prepare(
    "SELECT name, type, labels, value, recorded_at FROM metrics WHERE recorded_at < ? AND exported_at IS NOT NULL",
  ).all(metricsThreshold) as any[];

  // Group by name+labels+hour
  const buckets = new Map<string, { name: string; type: string; labels: string | null; hour: number; values: number[] }>();
  for (const m of oldMetrics) {
    const hour = Math.floor(m.recorded_at / 1000 / 3600) * 3600;
    const key = `${m.name}|${m.labels ?? ""}|${hour}`;
    if (!buckets.has(key)) {
      buckets.set(key, { name: m.name, type: m.type, labels: m.labels, hour, values: [] });
    }
    buckets.get(key)!.values.push(m.value);
  }

  const upsertAgg = db.prepare(`
    INSERT INTO metrics_hourly (name, type, labels, hour, count, sum, min, max, avg)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(name, labels, hour) DO UPDATE SET
      count = count + excluded.count,
      sum = sum + excluded.sum,
      min = MIN(min, excluded.min),
      max = MAX(max, excluded.max),
      avg = (sum + excluded.sum) / (count + excluded.count)
  `);

  for (const b of buckets.values()) {
    const sum = b.values.reduce((a, v) => a + v, 0);
    const min = Math.min(...b.values);
    const max = Math.max(...b.values);
    const avg = sum / b.values.length;
    upsertAgg.run(b.name, b.type, b.labels, b.hour, b.values.length, sum, min, max, avg);
  }

  // 2. Purge raw metrics
  const deletedMetrics = db.prepare(
    "DELETE FROM metrics WHERE recorded_at < ? AND exported_at IS NOT NULL",
  ).run(metricsThreshold);
  log.debug({ deleted: (deletedMetrics as any).changes }, "purged raw metrics");

  // 3. Purge old aggregates
  const aggThreshold = Math.floor((now - config.aggregateRetentionDays * 24 * 60 * 60 * 1000) / 1000 / 3600) * 3600;
  db.prepare("DELETE FROM metrics_hourly WHERE hour < ?").run(aggThreshold);

  // 4. Purge old spans
  const spanThreshold = now - config.spanRetentionDays * 24 * 60 * 60 * 1000;
  db.prepare("DELETE FROM workflow_spans WHERE end_time IS NOT NULL AND end_time < ? AND exported_at IS NOT NULL").run(spanThreshold);

  // 5. Abandon orphaned spans (no endSpan after 24h)
  const orphanThreshold = now - 24 * 60 * 60 * 1000;
  db.prepare(
    "UPDATE workflow_spans SET status = 'abandoned', end_time = ? WHERE end_time IS NULL AND start_time < ?",
  ).run(now, orphanThreshold);

  // 6. Purge old logs
  const logThreshold = now - config.logRetentionDays * 24 * 60 * 60 * 1000;
  db.prepare("DELETE FROM logs WHERE logged_at < ? AND exported_at IS NOT NULL").run(logThreshold);

  // Emergency log purge if over max rows
  const logCount = db.prepare("SELECT COUNT(*) as c FROM logs").get() as any;
  if (logCount.c > config.maxLogRows) {
    const purgeCount = Math.floor(config.maxLogRows * 0.1);
    db.prepare("DELETE FROM logs WHERE id IN (SELECT id FROM logs ORDER BY logged_at ASC LIMIT ?)").run(purgeCount);
    log.warn({ purged: purgeCount, total: logCount.c }, "emergency log purge triggered");
  }

  // 7. Try incremental vacuum
  try {
    db.exec("PRAGMA incremental_vacuum(1000)");
  } catch {
    // auto_vacuum not set to INCREMENTAL — skip
  }
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run server/observability/__tests__/retention.test.ts`
Expected: All 3 tests PASS

- [ ] **Step 5: Register retention job in lifecycle.ts**

In `server/modules/lifecycle.ts`, in the `startLifecycle()` function, near the existing timer registrations (around line 453-462), add:

```typescript
import { runRetention } from "../observability/retention.js";

// Observability retention — run every hour
setInterval(() => {
  try {
    runRetention(db);
  } catch (err) {
    log.error({ err }, "retention job failed");
  }
}, 60 * 60 * 1000);
```

- [ ] **Step 6: Add exports, run full tests, commit**

```bash
git add server/observability/retention.ts server/observability/__tests__/retention.test.ts server/observability/index.ts server/modules/lifecycle.ts
git commit -m "feat(observability): add retention job with aggregation and cleanup

Hourly job: aggregate metrics into metrics_hourly, purge old data.
Abandon orphaned spans after 24h.
Emergency log purge at MAX_LOG_ROWS.
Incremental vacuum for disk space reclaim."
```

---

## Task 10: Task Deletion Log Preservation

**Files:**
- Modify: `server/modules/routes/core/tasks/crud.ts:590-635`
- Test: Add a test case for log preservation

- [ ] **Step 1: Modify the DELETE handler**

In `server/modules/routes/core/tasks/crud.ts`, before line 620 (`DELETE FROM task_logs WHERE task_id = ?`), add:

```typescript
// Preserve task_logs in observability logs table before cascade-delete
db.prepare(`
  INSERT INTO logs (level, module, message, data, logged_at)
  SELECT 30, 'task_log', message, json_object('taskId', task_id, 'kind', kind, 'originalId', id), created_at
  FROM task_logs WHERE task_id = ?
`).run(id);
```

This copies all `task_logs` rows into the `logs` table with `module: "task_log"` before they are deleted by the CASCADE, preserving the correlation with workflow_spans.

- [ ] **Step 2: Run tests**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add server/modules/routes/core/tasks/crud.ts
git commit -m "fix(observability): preserve task_logs in observability logs before task deletion

Copy task_logs rows to logs table before DELETE cascade.
Ensures workflow span correlation survives task deletion."
```

---

## Task 11: Observability API Endpoints

**Files:**
- Create: `server/modules/routes/ops/observability.ts`
- Modify: `server/server-main.ts` (register routes)

- [ ] **Step 1: Create API route handler**

Create `server/modules/routes/ops/observability.ts`:

```typescript
import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";

export function registerObservabilityRoutes(router: Router, db: DatabaseSync): void {
  // GET /api/ops/observability/logs — paginated log query
  router.get("/api/ops/observability/logs", (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const offset = Number(req.query.offset) || 0;
    const level = req.query.level ? Number(req.query.level) : undefined;
    const module = req.query.module as string | undefined;
    const search = req.query.search as string | undefined;
    const since = req.query.since ? Number(req.query.since) : undefined;
    const until = req.query.until ? Number(req.query.until) : undefined;

    let where = "WHERE 1=1";
    const params: unknown[] = [];

    if (level !== undefined) { where += " AND level >= ?"; params.push(level); }
    if (module) { where += " AND module = ?"; params.push(module); }
    if (search) { where += " AND message LIKE ?"; params.push(`%${search.replace(/%/g, "\\%")}%`); }
    if (since) { where += " AND logged_at >= ?"; params.push(since); }
    if (until) { where += " AND logged_at <= ?"; params.push(until); }

    const rows = db.prepare(`SELECT * FROM logs ${where} ORDER BY logged_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    const total = db.prepare(`SELECT COUNT(*) as c FROM logs ${where}`).get(...params) as any;

    res.json({ logs: rows, total: total.c, limit, offset });
  });

  // GET /api/ops/observability/traces — trace list
  router.get("/api/ops/observability/traces", (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const offset = Number(req.query.offset) || 0;

    // NOTE: Register this route BEFORE /api/ops/observability/metrics/:name
    // to prevent "summary" from matching as a :name param.
    const rows = db.prepare(`
      SELECT ws.trace_id, ws.task_id, ws.name, ws.status,
             ws.start_time, ws.end_time,
             (SELECT COUNT(*) FROM workflow_spans c WHERE c.trace_id = ws.trace_id) as span_count
      FROM workflow_spans ws
      WHERE ws.kind = 'system' AND ws.parent_span_id IS NULL
      ORDER BY ws.start_time DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);

    res.json({ traces: rows, limit, offset });
  });

  // GET /api/ops/observability/traces/:traceId — full span tree
  router.get("/api/ops/observability/traces/:traceId", (req, res) => {
    const spans = db.prepare(
      "SELECT * FROM workflow_spans WHERE trace_id = ? ORDER BY start_time ASC",
    ).all(req.params.traceId);

    if (spans.length === 0) {
      res.status(404).json({ error: "Trace not found" });
      return;
    }

    res.json({ spans });
  });

  // GET /api/ops/observability/traces/:traceId/logs — correlated logs
  router.get("/api/ops/observability/traces/:traceId/logs", (req, res) => {
    // Get task_id from the trace's root span
    const root = db.prepare(
      "SELECT task_id FROM workflow_spans WHERE trace_id = ? AND kind = 'system' LIMIT 1",
    ).get(req.params.traceId) as any;

    if (!root) {
      res.status(404).json({ error: "Trace not found" });
      return;
    }

    // Get time bounds of the trace
    const bounds = db.prepare(
      "SELECT MIN(start_time) as start_time, MAX(COALESCE(end_time, ?)) as end_time FROM workflow_spans WHERE trace_id = ?",
    ).get(Date.now(), req.params.traceId) as any;

    // Query logs that match by taskId within the trace's time window
    // Use json_extract for safe parameterized query (NOT LIKE on JSON strings)
    const logs = db.prepare(`
      SELECT * FROM logs
      WHERE logged_at BETWEEN ? AND ?
        AND (json_extract(data, '$.taskId') = ? OR module = 'task_log')
      ORDER BY logged_at ASC
    `).all(bounds.start_time, bounds.end_time, root.task_id);

    res.json({ logs });
  });

  // GET /api/ops/observability/metrics/:name — time series
  router.get("/api/ops/observability/metrics/:name", (req, res) => {
    const since = Number(req.query.since) || Date.now() - 24 * 60 * 60 * 1000;
    const until = Number(req.query.until) || Date.now();

    // Use raw data for < 7 days, hourly aggregates for longer
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (since >= sevenDaysAgo) {
      const rows = db.prepare(
        "SELECT value, labels, recorded_at FROM metrics WHERE name = ? AND recorded_at BETWEEN ? AND ? ORDER BY recorded_at ASC",
      ).all(req.params.name, since, until);
      res.json({ data: rows, source: "raw" });
    } else {
      const sinceHour = Math.floor(since / 1000 / 3600) * 3600;
      const untilHour = Math.floor(until / 1000 / 3600) * 3600;
      const rows = db.prepare(
        "SELECT * FROM metrics_hourly WHERE name = ? AND hour BETWEEN ? AND ? ORDER BY hour ASC",
      ).all(req.params.name, sinceHour, untilHour);
      res.json({ data: rows, source: "hourly" });
    }
  });

  // GET /api/ops/observability/metrics/summary — dashboard overview
  router.get("/api/ops/observability/metrics/summary", (req, res) => {
    const since = Number(req.query.since) || Date.now() - 24 * 60 * 60 * 1000;

    const workflowsStarted = db.prepare("SELECT COUNT(*) as c FROM metrics WHERE name = 'workflow.started' AND recorded_at >= ?").get(since) as any;
    const workflowsCompleted = db.prepare("SELECT COUNT(*) as c FROM metrics WHERE name = 'workflow.completed' AND recorded_at >= ?").get(since) as any;
    const avgDuration = db.prepare("SELECT AVG(value) as avg FROM metrics WHERE name = 'workflow.duration_ms' AND recorded_at >= ?").get(since) as any;
    const agentSpawns = db.prepare("SELECT COUNT(*) as c FROM metrics WHERE name = 'agent.spawn' AND recorded_at >= ?").get(since) as any;

    res.json({
      workflows: { started: workflowsStarted.c, completed: workflowsCompleted.c, avgDurationMs: avgDuration.avg },
      agents: { spawns: agentSpawns.c },
    });
  });
}
```

- [ ] **Step 2: Register routes in server-main.ts**

```typescript
import { registerObservabilityRoutes } from "./modules/routes/ops/observability.js";

// After other route registrations:
registerObservabilityRoutes(app, db);
```

- [ ] **Step 3: Sync OpenAPI spec**

Run: `pnpm run openapi:sync`

The CI pipeline validates the OpenAPI contract (`pnpm run openapi:check`). Adding 6 new endpoints without updating the spec will fail CI.

- [ ] **Step 4: Run tests and commit**

Run: `pnpm test:api`

```bash
git add server/modules/routes/ops/observability.ts server/server-main.ts
git commit -m "feat(observability): add dashboard API endpoints

GET /api/ops/observability/logs - paginated, filtered log queries
GET /api/ops/observability/traces - trace list with aggregates
GET /api/ops/observability/traces/:traceId - full span tree
GET /api/ops/observability/traces/:traceId/logs - correlated logs
GET /api/ops/observability/metrics/:name - time series (raw or hourly)
GET /api/ops/observability/metrics/summary - dashboard overview"
```

---

## Task 12: WS Hub Subscription Model

**Files:**
- Modify: `server/ws/hub.ts`
- Modify: `server/ws/hub.test.ts` (add subscription tests)

- [ ] **Step 1: Write tests for subscription model**

Add to `server/ws/hub.test.ts`:

```typescript
describe("log subscription", () => {
  it("only sends log_stream to subscribed clients", async () => {
    const { wsClients, broadcast, handleClientMessage } = createWsHub(() => Date.now());
    const subscribed = { readyState: 1, send: vi.fn() } as any;
    const unsubscribed = { readyState: 1, send: vi.fn() } as any;
    wsClients.add(subscribed);
    wsClients.add(unsubscribed);

    handleClientMessage(subscribed, JSON.stringify({ type: "subscribe_logs" }));
    broadcast("log_stream", { level: 30, msg: "test" });
    await vi.advanceTimersByTimeAsync(600);

    expect(subscribed.send).toHaveBeenCalled();
    expect(unsubscribed.send).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Implement subscription model in hub.ts**

Extend `createWsHub` to:
1. Return `handleClientMessage(ws, rawMessage)` function
2. Track subscriptions per client: `Map<WebSocket, Set<string>>`
3. For `log_stream` type, only send to subscribed clients
4. Add `BATCH_INTERVAL["log_stream"] = 500` to batching config

- [ ] **Step 3: Wire handleClientMessage into WS connection handler**

In `server/modules/lifecycle.ts` where WS connections are established (around line 537-568), add:

```typescript
ws.on("message", (data) => {
  handleClientMessage(ws, data.toString());
});
```

- [ ] **Step 4: Connect Pino to WS broadcast (log stream producer)**

The logger's `createWsLogStream()` (from Task 2's multistream) needs to feed log entries into the WS hub's `broadcast("log_stream", ...)`. In `server/observability/logger.ts`, the WS stream's `write()` method should call `broadcast("log_stream", parsedLogEntry)`. The broadcast function is passed in via a new `attachWsBroadcast(broadcastFn)` export, called from `server/modules/lifecycle.ts` after the WS hub is created. Without this step, the Logs segment's real-time streaming will not work.

```typescript
// In logger.ts:
let wsBroadcast: ((type: string, payload: unknown) => void) | null = null;

export function attachWsBroadcast(broadcast: (type: string, payload: unknown) => void): void {
  wsBroadcast = broadcast;
}

// In the wsStream destination:
const wsStream: DestinationStream = {
  write(chunk: string): boolean {
    if (!wsBroadcast) return true;
    const entry = parseLogEntry(chunk);
    if (entry) wsBroadcast("log_stream", entry);
    return true;
  },
};
```

In `server/modules/lifecycle.ts`, after WS hub creation:
```typescript
import { attachWsBroadcast } from "../observability/logger.js";
attachWsBroadcast(broadcast);
```

- [ ] **Step 5: Run tests and commit**

```bash
git add server/ws/hub.ts server/ws/hub.test.ts server/modules/lifecycle.ts server/observability/logger.ts
git commit -m "feat(observability): add WS subscription model for log_stream

Hub now handles inbound messages for subscribe/unsubscribe.
log_stream only sent to subscribed clients with server-side filtering.
500ms batch interval, max 60 entries per batch.
Pino WS stream producer feeds log entries to broadcast."
```

---

## Task 13: Frontend Observability Dashboard

**Files:**
- Create: `src/api/observability.ts` (API client)
- Create: `src/components/settings/ObservabilitySettingsTab.tsx`
- Modify: `src/components/SettingsPanel.tsx` (add tab rendering)
- Modify: `src/components/settings/SettingsTabNav.tsx` (add tab navigation entry)
- Install: `recharts`

- [ ] **Step 1: Install recharts**

```bash
pnpm add recharts
```

- [ ] **Step 2: Create API client**

Create `src/api/observability.ts`:

```typescript
const BASE = "/api/ops/observability";

export async function fetchLogs(params: { limit?: number; offset?: number; level?: number; module?: string; search?: string; since?: number; until?: number }) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) qs.set(k, String(v));
  }
  const res = await fetch(`${BASE}/logs?${qs}`);
  return res.json();
}

export async function fetchTraces(params: { limit?: number; offset?: number }) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) qs.set(k, String(v));
  }
  const res = await fetch(`${BASE}/traces?${qs}`);
  return res.json();
}

export async function fetchTraceDetail(traceId: string) {
  const res = await fetch(`${BASE}/traces/${traceId}`);
  return res.json();
}

export async function fetchTraceCorrelatedLogs(traceId: string) {
  const res = await fetch(`${BASE}/traces/${traceId}/logs`);
  return res.json();
}

export async function fetchMetricTimeSeries(name: string, since?: number, until?: number) {
  const qs = new URLSearchParams();
  if (since) qs.set("since", String(since));
  if (until) qs.set("until", String(until));
  const res = await fetch(`${BASE}/metrics/${name}?${qs}`);
  return res.json();
}

export async function fetchMetricsSummary(since?: number) {
  const qs = since ? `?since=${since}` : "";
  const res = await fetch(`${BASE}/metrics/summary${qs}`);
  return res.json();
}
```

- [ ] **Step 3: Create ObservabilitySettingsTab**

Create `src/components/settings/ObservabilitySettingsTab.tsx` with four segments (Logs, Traces, Metrics, Config) using the segmented control pattern from the Pack Editor. This is a large component — implement each segment:

- **Logs segment:** Table with columns (time, level, module, message), filters, auto-refresh
- **Traces segment:** Trace list → clickable → waterfall view with horizontal bars
- **Metrics segment:** Predefined panels with recharts (BarChart, LineChart)
- **Config segment:** Form for OTLP settings, log level, retention

Follow the existing settings tab pattern (`McpSettingsTab.tsx`): props include `t: TFunction`, use `useState` for local state, `useEffect` for data loading, `useCallback` for event handlers.

- [ ] **Step 4: Add tab to SettingsPanel and SettingsTabNav**

In `src/components/settings/SettingsTabNav.tsx`, add "observability" to the tab list. In `src/components/SettingsPanel.tsx`, import and render `<ObservabilitySettingsTab />` when the "observability" tab is selected. Follow the existing pattern used by McpSettingsTab.

- [ ] **Step 5: Run lint, type check, frontend tests**

```bash
pnpm lint && pnpm exec tsc --noEmit && pnpm test:web
```

- [ ] **Step 6: Commit**

```bash
git add src/api/observability.ts src/components/settings/ObservabilitySettingsTab.tsx src/components/Settings.tsx package.json pnpm-lock.yaml
git commit -m "feat(observability): add in-app observability dashboard

Settings > Observability with 4 segments: Logs, Traces, Metrics, Config.
Log viewer with level/module/search filters.
Trace waterfall view with span hierarchy.
Metrics panels with recharts (workflow health, phase perf, agent stats).
Config segment for OTLP and retention settings."
```

---

## Task 14: OTLP Export Layer

**Files:**
- Create: `server/observability/otlp-exporter.ts`
- Create: `server/observability/__tests__/otlp-exporter.test.ts`
- Install: `@opentelemetry/otlp-transformer`
- Modify: `server/server-main.ts` (start exporter if enabled)

- [ ] **Step 1: Install dependency**

```bash
pnpm add @opentelemetry/otlp-transformer
```

- [ ] **Step 2: Write the failing test**

Create `server/observability/__tests__/otlp-exporter.test.ts`:

```typescript
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOtlpExporter } from "../otlp-exporter.js";

describe("otlp-exporter", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, level INTEGER, module TEXT, message TEXT, data TEXT, logged_at INTEGER, exported_at INTEGER)`);
    db.exec(`CREATE TABLE workflow_spans (id TEXT PRIMARY KEY, trace_id TEXT, task_id TEXT, parent_span_id TEXT, name TEXT, kind TEXT, status TEXT DEFAULT 'ok', start_time INTEGER, end_time INTEGER, attributes TEXT, events TEXT, exported_at INTEGER)`);
    db.exec(`CREATE TABLE metrics (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT, value REAL, labels TEXT, recorded_at INTEGER, exported_at INTEGER)`);
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it("marks spans as exported after successful POST", async () => {
    db.prepare("INSERT INTO workflow_spans (id, trace_id, name, kind, start_time, end_time, attributes, events) VALUES (?, ?, ?, ?, ?, ?, '{}', '[]')").run("s1", "t1", "test", "system", 1000, 2000);

    global.fetch = vi.fn().mockResolvedValue({ ok: true });

    const exporter = createOtlpExporter(db, { endpoint: "http://localhost:4318", intervalMs: 100 });
    await exporter.exportOnce();
    exporter.shutdown();

    const span = db.prepare("SELECT exported_at FROM workflow_spans WHERE id = 's1'").get() as any;
    expect(span.exported_at).toBeGreaterThan(0);
  });

  it("does not mark as exported on HTTP failure", async () => {
    db.prepare("INSERT INTO workflow_spans (id, trace_id, name, kind, start_time, end_time, attributes, events) VALUES (?, ?, ?, ?, ?, ?, '{}', '[]')").run("s1", "t1", "test", "system", 1000, 2000);

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    const exporter = createOtlpExporter(db, { endpoint: "http://localhost:4318", intervalMs: 100 });
    await exporter.exportOnce();
    exporter.shutdown();

    const span = db.prepare("SELECT exported_at FROM workflow_spans WHERE id = 's1'").get() as any;
    expect(span.exported_at).toBeNull();
  });
});
```

- [ ] **Step 3: Implement otlp-exporter.ts**

Create `server/observability/otlp-exporter.ts`:

The exporter reads unexported rows from `logs`, `workflow_spans`, and `metrics` tables, converts them to OTLP protobuf format using `@opentelemetry/otlp-transformer`, POSTs to the configured endpoint, and marks rows as exported on success.

Key functions:
- `createOtlpExporter(db, config)` — factory, returns `{ start(), exportOnce(), shutdown() }`
- `exportTraces()` — reads unexported spans, converts to OTLP, POST `/v1/traces`
- `exportMetrics()` — reads unexported metrics, POST `/v1/metrics`
- `exportLogs()` — reads unexported logs, POST `/v1/logs`

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run server/observability/__tests__/otlp-exporter.test.ts`
Expected: PASS

- [ ] **Step 5: Wire into server-main.ts**

```typescript
if (process.env.OTLP_ENABLED === "true") {
  const exporter = createOtlpExporter(db, {
    endpoint: process.env.OTLP_ENDPOINT || "http://localhost:4318",
    intervalMs: Number(process.env.OTLP_EXPORT_INTERVAL_MS) || 30_000,
  });
  exporter.start();
}
```

- [ ] **Step 6: Commit**

```bash
git add server/observability/otlp-exporter.ts server/observability/__tests__/otlp-exporter.test.ts server/server-main.ts package.json pnpm-lock.yaml
git commit -m "feat(observability): add OTLP export layer

Background worker reads SQLite, converts to OTel protobuf, POSTs to OTLP endpoint.
Single export path for all three signals (logs, traces, metrics).
Marks rows as exported; graceful degradation on endpoint failure.
Activated via OTLP_ENABLED=true env var."
```

---

## Task 15: Final Integration & Verification

- [ ] **Step 1: Run full test suite**

```bash
pnpm test
```
Expected: All unit tests pass (web + API)

- [ ] **Step 2: Run lint and type check**

```bash
pnpm lint && pnpm exec tsc --noEmit
```
Expected: PASS

- [ ] **Step 3: Run build**

```bash
pnpm build
```
Expected: Build succeeds

- [ ] **Step 4: Manual smoke test**

```bash
pnpm dev
```

Verify:
1. Server starts with Pino JSON output (no more bare console.log except boot messages)
2. Navigate to Settings > Observability tab
3. Logs segment shows live log entries
4. Create a task, verify trace appears in Traces segment
5. Metrics segment shows workflow health panel

- [ ] **Step 5: Run E2E tests**

```bash
pnpm test:e2e
```
Expected: All Playwright tests pass

- [ ] **Step 6: Final commit if any loose ends**

```bash
git status
# Only commit if there are actual changes — stage specific files, not git add -A
```
