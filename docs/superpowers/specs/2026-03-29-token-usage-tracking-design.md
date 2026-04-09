# Token Usage Tracking

**Date:** 2026-03-29
**Status:** Draft

## Goals

1. **Cost transparency** — track input/output token consumption per task, per agent, per provider/model
2. **Budget enforcement** — stop agents that exceed configured token limits (stepped: 80% warning, 100% hard stop)
3. **Reporting** — API endpoints for querying usage data by task, agent, or provider
4. **All-provider coverage** — unified tracking interface across all CLI providers, with graceful degradation for providers that don't expose token data

## Approach

**Adapter-level parsing.** Each CLI adapter extracts token data from its provider's stream output via the existing `parseStreamChunk()` mechanism, emitting a new `"token_usage"` event type. `cli-runtime.ts` aggregates these events, persists them, and enforces budgets.

Providers that don't expose token data in their stream simply never emit `token_usage` events. A static `supportsTokenTracking` flag on each adapter makes this explicit.

## Data Model

New table `token_usage`:

```sql
CREATE TABLE token_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL REFERENCES tasks(id),
  subtask_id TEXT REFERENCES subtasks(id),
  agent_id TEXT REFERENCES agents(id),
  provider TEXT NOT NULL,
  model TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER DEFAULT 0,
  cache_write_tokens INTEGER DEFAULT 0,
  recorded_at INTEGER DEFAULT (unixepoch()*1000)
);

CREATE INDEX idx_token_usage_task ON token_usage(task_id);
CREATE INDEX idx_token_usage_provider ON token_usage(provider);
```

Each `token_usage` stream event from an adapter produces one row. Aggregation happens at query time via the API endpoints.

## Adapter Interface Changes

### New event type

`AdapterStreamEvent.type` gains `"token_usage"`. When emitted, `metadata` contains:

```typescript
{
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  model?: string;
}
```

### Capability flag

`ProviderAdapter` gains a static field:

```typescript
supportsTokenTracking: boolean;
```

No new methods. Token parsing happens inside the existing `parseStreamChunk()` — the adapter recognizes token data in the raw stream and emits the appropriate event.

## Provider Parsing Matrix

| Provider | `supportsTokenTracking` | Strategy |
|----------|------------------------|----------|
| Claude | `true` | Parse `{"type":"result","input_tokens":...,"output_tokens":...}` from JSON stream |
| OpenClaw | `true` | Same parsing logic as Claude (fork) |
| Codex | `false` (initial) | Output format to be tested, extend later |
| Gemini | `false` (initial) | Output format to be tested, extend later |
| OpenCode | `false` (initial) | Unknown output format |
| Copilot | `false` (initial) | Unknown output format |
| Antigravity | `false` (initial) | Unknown output format |

Adapters with `supportsTokenTracking: false` are extended iteratively as output formats are tested and documented.

## Budget Enforcement

### Configuration

Budgets derive from the existing `cost_profile_json` in workflow pack definitions:

- `max_input_tokens` — max input tokens per task run (optional)
- `max_output_tokens` — max output tokens per task run (optional)

Budget scope is **per task run**. No time-based or agent-level budgets.

### Runtime flow

An in-memory `TokenAccumulator` per task run tracks cumulative usage:

```typescript
interface TokenAccumulator {
  taskId: string;
  provider: string;
  totalInput: number;
  totalOutput: number;
  budget: { warningAt: number; stopAt: number } | null;
}
```

1. **Before spawn:** Load budget from pack's `cost_profile_json`. `stopAt` = configured max, `warningAt` = 80% of max.
2. **On each `token_usage` event:**
   - Update accumulator totals
   - Write row to `token_usage` table
   - Check totals against budget thresholds
3. **At 80%:** `appendTaskLog(taskId, "token_budget_warning", ...)` + WebSocket broadcast `token_budget_warning`
4. **At 100%:** `appendTaskLog(taskId, "token_budget_exceeded", ...)` + kill child process + set task status to `paused`
5. **On process close:** Write summary `task_log` entry with final totals

Task goes to `paused` (not `failed`) on budget exceeded — user can raise the limit and resume.

Budget enforcement only works for providers with `supportsTokenTracking: true`. For others, the budget check is skipped and a single `task_log` entry `kind: "token_tracking_unavailable"` is written per task run.

## API Endpoints

Three read-only endpoints under `/api/ops/token-usage`:

### `GET /api/ops/token-usage/by-task/:taskId`

Returns all token usage entries for a task plus aggregated totals.

```json
{
  "entries": [
    {
      "id": 1,
      "task_id": "...",
      "subtask_id": "...",
      "agent_id": "...",
      "provider": "claude",
      "model": "opus-4",
      "input_tokens": 1500,
      "output_tokens": 800,
      "cache_read_tokens": 200,
      "cache_write_tokens": 0,
      "recorded_at": 1711670400000
    }
  ],
  "totals": {
    "input_tokens": 15000,
    "output_tokens": 8000,
    "cache_read_tokens": 2000,
    "cache_write_tokens": 500
  }
}
```

### `GET /api/ops/token-usage/by-provider`

Aggregated usage per provider/model. Optional query params `?from=<epoch_ms>&to=<epoch_ms>` for time filtering.

```json
{
  "providers": [
    {
      "provider": "claude",
      "model": "opus-4",
      "tracking_supported": true,
      "total_input": 150000,
      "total_output": 80000,
      "task_count": 12
    }
  ]
}
```

### `GET /api/ops/token-usage/by-agent/:agentId`

All tasks for an agent with token consumption.

```json
{
  "tasks": [
    {
      "task_id": "...",
      "provider": "claude",
      "model": "opus-4",
      "input_tokens": 15000,
      "output_tokens": 8000,
      "recorded_at": 1711670400000
    }
  ],
  "totals": {
    "input_tokens": 150000,
    "output_tokens": 80000
  }
}
```

All endpoints include `tracking_supported` per provider so consumers know which numbers are real.

## What This Design Does NOT Include

- **UI/Dashboard** — data is API-only; UI can be added later
- **Time-based budgets** — no rolling windows or periodic resets
- **Per-agent budgets** — budgets are per task run only
- **Cost calculation** — no USD pricing; raw token counts only
- **Retroactive parsing** — existing log files are not re-processed
- **HTTP API provider tracking** — only CLI providers; HTTP adapter token tracking is out of scope

## Files to Modify

| File | Change |
|------|--------|
| `server/modules/bootstrap/schema/` | New migration: `token_usage` table |
| `server/adapters/adapter-interface.ts` | Add `"token_usage"` event type, `supportsTokenTracking` field |
| `server/adapters/claude.ts` | Parse token data from stream, set `supportsTokenTracking: true` |
| `server/adapters/openclaw.ts` | Same as Claude adapter |
| `server/adapters/codex.ts`, `gemini.ts`, `opencode.ts`, `copilot.ts`, `antigravity.ts` | Set `supportsTokenTracking: false` |
| `server/modules/workflow/agents/cli-runtime.ts` | TokenAccumulator, budget check logic, DB writes |
| `server/modules/routes/ops/` | New route file for `/api/ops/token-usage` endpoints |
