# Error-Handling Standardization Design

**Date:** 2026-04-09
**Status:** Approved
**Scope:** AppError hierarchy, Express error middleware, process handlers, silent-catch audit of orchestration layer
**Predecessor:** `docs/superpowers/plans/2026-04-04-global-error-handling.md` (Phase 1 adopted from this plan)

## Problem

The server has 172 files with catch blocks but only 18% logging coverage. The orchestration layer (graph-runner, execution-run) — the most critical code path — has near-zero `logger.error()` calls. Silent catches swallow disk errors, network failures, and corruption alongside expected conditions. The logging infrastructure (Pino, OpenTelemetry) is mature but underutilized.

## Design

### Phase 1: Foundation

Adopted from the existing `2026-04-04-global-error-handling` plan. Four components:

#### 1a. AppError Class Hierarchy (`server/errors.ts`)

```ts
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isOperational: boolean;

  constructor(message: string, code: string, statusCode = 500, isOperational = true);
}

export class ValidationError extends AppError {}      // 400
export class AuthenticationError extends AppError {}   // 401
export class ForbiddenError extends AppError {}        // 403
export class NotFoundError extends AppError {}         // 404
export class ConflictError extends AppError {}         // 409
```

- `isOperational = true`: expected errors (bad input, auth failure) — logged as `warn`
- `isOperational = false`: unexpected errors (DB corruption) — logged as `error`, message not leaked to client

#### 1b. Global Express Error Middleware (`server/middleware/error-handler.ts`)

| Error Type | Status | Response Body | Log Level |
|------------|--------|---------------|-----------|
| Operational `AppError` | `err.statusCode` | `{ ok: false, error: code, message }` | `warn` |
| Non-operational `AppError` | 500 | `{ ok: false, error: "internal_error" }` | `error` |
| Plain `Error` | 500 | `{ ok: false, error: "internal_error" }` | `error` |
| Non-Error throw | 500 | `{ ok: false, error: "internal_error" }` | `error` |
| Headers already sent | — | delegates to `next(err)` | — |

All errors logged with `{ err, method, url }` context.

#### 1c. Process-Level Handlers (in `register-graceful-shutdown.ts`)

- `uncaughtException`: `log.fatal({ err })` → graceful shutdown
- `unhandledRejection`: `log.error({ err: reason })` → log only, no shutdown

#### 1d. Wiring (`server-main.ts`)

`app.use(globalErrorHandler)` registered after all route registration.

### Phase 2: Silent-Catch Audit

7 orchestration files, ~50 catch blocks. Each catch categorized and treated differently:

#### Catch Categories

| Category | Pattern | Treatment |
|----------|---------|-----------|
| **JSON-Parse Fallback** | `try { JSON.parse(x) } catch { return {} }` | `log.warn({ field, rawValue: x?.slice(0, 200) }, "malformed JSON, using fallback")` |
| **Best-Effort Operation** | Notifications, file reads, WS broadcast, DB best-effort | `log.warn({ err, taskId, phaseId, operation }, "best-effort operation failed")` |
| **State Check** | pidIsAlive, file exists, column exists | `log.debug()` or no log + explicit comment explaining why |

#### Log Context Convention

Every non-silent catch block must include structured context:

```ts
catch (err) {
  log.warn({ err, taskId, phaseId, operation: "advance_phase" }, "best-effort notification failed");
}
```

Required fields (when available in scope): `err`, `taskId`, `phaseId`, `operation` (short string describing the operation).

#### Target Files

| File | Catches | Current Quality | Target Quality |
|------|---------|-----------------|----------------|
| `server/modules/workflow/orchestration/graph-runner.ts` | 13 | 31% | ~85% |
| `server/modules/routes/core/tasks/execution-run.ts` | 12 | 17% | ~85% |
| `server/modules/workflow/orchestration/run-complete-handler.ts` | 8+ | 70% | ~90% |
| `server/modules/workflow/orchestration/run-complete-failure.ts` | ~4 | unknown | ~90% |
| `server/modules/workflow/orchestration/planned-approval.ts` | ~4 | unknown | ~90% |
| `server/modules/workflow/orchestration/ceo-followup-router.ts` | ~4 | unknown | ~90% |
| `server/modules/workflow/orchestration/review-finalize-tools.ts` | 6+ | unknown | ~90% |

#### Per-File Audit Process

For each file:
1. Read the file, identify all catch blocks
2. Categorize each catch (JSON-Parse / Best-Effort / State-Check)
3. Apply the category treatment
4. Preserve existing `appendTaskLog()` calls — they complement structured logging
5. Do not change control flow logic — only add logging

### Out of Scope

- **Route handler error refactoring (Tier 3):** The Express middleware handles unhandled errors automatically. Route-level fixes are deferred.
- **Circuit breakers:** Separate spec needed for connector resilience (ComfyUI, MCP, web-search).
- **Control flow changes:** This spec adds logging to existing catch blocks. It does not restructure error handling patterns or change fallback behavior.
- **Retry/backoff improvements:** The auto-retry system in run-complete-failure.ts gets logging but no behavioral changes.

### File Map

| File | Action |
|------|--------|
| `server/errors.ts` | CREATE |
| `server/middleware/error-handler.ts` | CREATE |
| `server/modules/lifecycle/register-graceful-shutdown.ts` | MODIFY — add process handlers |
| `server/server-main.ts` | MODIFY — wire error middleware |
| `server/modules/workflow/orchestration/graph-runner.ts` | MODIFY — add logging to catches |
| `server/modules/routes/core/tasks/execution-run.ts` | MODIFY — add logging to catches |
| `server/modules/workflow/orchestration/run-complete-handler.ts` | MODIFY — add logging to catches |
| `server/modules/workflow/orchestration/run-complete-failure.ts` | MODIFY — add logging to catches |
| `server/modules/workflow/orchestration/planned-approval.ts` | MODIFY — add logging to catches |
| `server/modules/workflow/orchestration/ceo-followup-router.ts` | MODIFY — add logging to catches |
| `server/modules/workflow/orchestration/review-finalize-tools.ts` | MODIFY — add logging to catches |
| `server/test/errors.test.ts` | CREATE |
| `server/test/middleware/error-handler.test.ts` | CREATE |
| `server/test/lifecycle/process-error-handlers.test.ts` | CREATE |

### Testing Strategy

**Phase 1 (Foundation):**
- Unit tests for AppError classes (8 tests)
- Unit tests for Express error middleware (6 tests)
- Unit tests for process-level handlers (2 tests)
- Type check: `pnpm exec tsc --noEmit`
- Full test suite: `pnpm test`

**Phase 2 (Audit):**
- No new tests per catch block — existing tests cover the code paths
- Verification: `pnpm test` stays green
- Manual spot-check: trigger a known error path and verify log output appears
