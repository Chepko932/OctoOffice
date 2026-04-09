# Global Error Handling — Design Spec

**Date:** 2026-04-04
**Scope:** Process-level handlers, Express error middleware, error class hierarchy
**Approach:** Option B — close critical gaps + error class foundation, no migration of existing routes

---

## Problem

OctoOffice has no global error handling infrastructure:

1. **No `uncaughtException`/`unhandledRejection` handlers** — unhandled errors crash the server silently
2. **No global Express error middleware** — no 4-parameter error handler registered
3. **No error class hierarchy** — only 3 internal custom errors exist (`IdempotencyConflictError`, `StorageBusyError`, `SecurityAuditLogWriteError`), none HTTP-aware
4. **Inconsistent error responses** — 506 error responses across 45 route files with varying shapes

## Non-Goals

- Migrating existing 45 route files to the new error classes
- Adding an `asyncHandler()` wrapper to existing routes
- Circuit breakers or retry queues (separate initiative)
- Error metrics/alerting (separate initiative)

---

## 1. Error Class Hierarchy

**File:** `server/errors.ts`

```
AppError extends Error
├── statusCode: number       — HTTP status (default 500)
├── code: string             — machine-readable code (e.g. "validation_failed")
├── isOperational: boolean   — true = expected error, false = bug
│
├── ValidationError          — 400, isOperational: true
├── AuthenticationError      — 401, isOperational: true
├── ForbiddenError           — 403, isOperational: true
├── NotFoundError            — 404, isOperational: true
└── ConflictError            — 409, isOperational: true
```

### Design Decisions

- **Single file** — no folder structure, all classes in `server/errors.ts`
- **Existing custom errors untouched** — `IdempotencyConflictError`, `StorageBusyError`, `SecurityAuditLogWriteError` stay where they are (internal, not HTTP-aware)
- **`isOperational` flag** — distinguishes expected errors (user input, auth) from unexpected bugs. Only operational errors expose their message to clients.
- **`code` field** — machine-readable string for API consumers (e.g. `"agent_not_found"`, `"validation_failed"`)
- **Backward compatible** — existing routes that throw plain `Error` are caught by the global handler and treated as 500s

### Usage (new routes only)

```typescript
import { NotFoundError } from "../../errors.ts";
throw new NotFoundError("agent_not_found");
```

Existing routes remain unchanged. The global error handler catches both `AppError` and plain `Error`.

---

## 2. Global Express Error Handler

**File:** `server/middleware/error-handler.ts`

### Behavior Matrix

| Error Type | HTTP Status | Response Body | Logging |
|------------|-------------|--------------|---------|
| `AppError` (operational) | `err.statusCode` | `{ ok: false, error: err.code, message: err.message }` | `log.warn` |
| `AppError` (non-operational) | 500 | `{ ok: false, error: "internal_error" }` | `log.error` + stack |
| Plain `Error` | 500 | `{ ok: false, error: "internal_error" }` | `log.error` + stack |
| Unknown throw | 500 | `{ ok: false, error: "internal_error" }` | `log.error` |

### Security Rules

- In production, 500 responses never leak error messages or stack traces to clients
- Only operational `AppError`s expose their `message` field
- Stack traces are logged server-side only

### Registration

In `server/server-main.ts`, after `registerApiRoutes()` (after line 236):

```typescript
import { globalErrorHandler } from "./middleware/error-handler.ts";
// ... after registerApiRoutes() ...
app.use(globalErrorHandler);
```

The error handler must be registered **after** all routes and **before** the static file serving / 404 fallback.

---

## 3. Process-Level Error Handlers

**File:** `server/modules/lifecycle/register-graceful-shutdown.ts` (existing file, add after line 95)

### `uncaughtException`

- Log with `log.fatal({ err }, "uncaught exception — initiating shutdown")`
- Call existing `gracefulShutdown("uncaughtException")` — reuses all cleanup logic (kill processes, DB rollback, close WS, 5s timeout)
- Server exits — uncaught exceptions leave potentially corrupted synchronous state

### `unhandledRejection`

- Log with `log.error({ err: reason }, "unhandled promise rejection")`
- Server continues running — rejected promises are isolated async operations
- No shutdown triggered

### Rationale for Different Behavior

An uncaught exception interrupts synchronous execution mid-flow, potentially leaving half-written state. An unhandled rejection is an isolated async failure — server state remains consistent. This follows Node.js best practices and the existing project pattern where background tasks already use try/catch for isolation.

---

## Files Changed

| File | Change |
|------|--------|
| `server/errors.ts` | **NEW** — AppError hierarchy (6 classes) |
| `server/middleware/error-handler.ts` | **NEW** — Global Express error middleware |
| `server/modules/lifecycle/register-graceful-shutdown.ts` | **MODIFIED** — Add uncaughtException + unhandledRejection handlers after line 95 |
| `server/server-main.ts` | **MODIFIED** — Import + register globalErrorHandler after routes |

## Testing Strategy

- **Unit tests for error classes** — verify statusCode, code, isOperational defaults
- **Unit test for error handler middleware** — mock req/res, verify responses for each error type matrix row
- **Unit test for process handlers** — verify logger calls on uncaughtException/unhandledRejection
