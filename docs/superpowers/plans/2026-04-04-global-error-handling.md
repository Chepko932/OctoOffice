# Global Error Handling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add process-level error handlers, a global Express error middleware, and an AppError class hierarchy to prevent silent crashes and standardize error responses.

**Architecture:** Three layers — (1) `AppError` class hierarchy in `server/errors.ts` for typed HTTP errors, (2) Express error middleware in `server/middleware/error-handler.ts` catching all route errors, (3) `uncaughtException`/`unhandledRejection` handlers in the existing graceful-shutdown module.

**Tech Stack:** TypeScript, Express 5, Pino logger, Vitest

**Spec:** `docs/superpowers/specs/2026-04-04-global-error-handling-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `server/errors.ts` | CREATE | AppError base class + 5 HTTP error subclasses |
| `server/middleware/error-handler.ts` | CREATE | Global Express error middleware |
| `server/modules/lifecycle/register-graceful-shutdown.ts` | MODIFY (after line 95) | Add uncaughtException + unhandledRejection handlers |
| `server/server-main.ts` | MODIFY (after line 236) | Import + register global error handler |
| `server/test/errors.test.ts` | CREATE | Unit tests for error classes |
| `server/test/middleware/error-handler.test.ts` | CREATE | Unit tests for error middleware |
| `server/test/lifecycle/process-error-handlers.test.ts` | CREATE | Unit tests for process-level handlers |

---

### Task 1: AppError Class Hierarchy

**Files:**
- Create: `server/errors.ts`
- Test: `server/test/errors.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// server/test/errors.test.ts
import { describe, it, expect } from "vitest";
import {
  AppError,
  ValidationError,
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} from "../errors.ts";

describe("AppError", () => {
  it("has correct defaults", () => {
    const err = new AppError("something broke", "internal_error");
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.message).toBe("something broke");
    expect(err.code).toBe("internal_error");
    expect(err.statusCode).toBe(500);
    expect(err.isOperational).toBe(true);
    expect(err.name).toBe("AppError");
  });

  it("accepts custom statusCode and isOperational", () => {
    const err = new AppError("bug", "bug", 503, false);
    expect(err.statusCode).toBe(503);
    expect(err.isOperational).toBe(false);
  });
});

describe("ValidationError", () => {
  it("has statusCode 400", () => {
    const err = new ValidationError("bad input");
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe("validation_failed");
    expect(err.isOperational).toBe(true);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe("ValidationError");
  });

  it("accepts custom code", () => {
    const err = new ValidationError("bad field", "invalid_email");
    expect(err.code).toBe("invalid_email");
  });
});

describe("AuthenticationError", () => {
  it("has statusCode 401", () => {
    const err = new AuthenticationError();
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe("authentication_required");
    expect(err.message).toBe("Authentication required");
  });
});

describe("ForbiddenError", () => {
  it("has statusCode 403", () => {
    const err = new ForbiddenError();
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe("forbidden");
  });
});

describe("NotFoundError", () => {
  it("has statusCode 404", () => {
    const err = new NotFoundError("agent_not_found");
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe("agent_not_found");
  });
});

describe("ConflictError", () => {
  it("has statusCode 409", () => {
    const err = new ConflictError("already_exists");
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe("already_exists");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/errors.test.ts`
Expected: FAIL — cannot resolve `../errors.ts`

- [ ] **Step 3: Implement AppError hierarchy**

```typescript
// server/errors.ts
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;

  constructor(message: string, code: string, statusCode = 500, isOperational = true) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, code = "validation_failed") {
    super(message, code, 400);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required", code = "authentication_required") {
    super(message, code, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden", code = "forbidden") {
    super(message, code, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(code = "not_found", message = "Resource not found") {
    super(message, code, 404);
  }
}

export class ConflictError extends AppError {
  constructor(code = "conflict", message = "Resource conflict") {
    super(message, code, 409);
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/errors.test.ts`
Expected: All 8 tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/errors.ts server/test/errors.test.ts
git commit -m "feat: add AppError class hierarchy for typed HTTP errors"
```

---

### Task 2: Global Express Error Handler Middleware

**Files:**
- Create: `server/middleware/error-handler.ts`
- Test: `server/test/middleware/error-handler.test.ts`

- [ ] **Step 1: Create middleware directory**

Run: `mkdir -p server/middleware`

- [ ] **Step 2: Write the failing tests**

```typescript
// server/test/middleware/error-handler.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { globalErrorHandler } from "../../middleware/error-handler.ts";
import { AppError, NotFoundError, ValidationError } from "../../errors.ts";

// Mock the logger
vi.mock("../../observability/logger.ts", () => ({
  logger: {
    child: () => ({
      warn: vi.fn(),
      error: vi.fn(),
    }),
  },
}));

function createMockRes(): Response {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    headersSent: false,
  } as unknown as Response;
  return res;
}

const mockReq = { method: "GET", originalUrl: "/api/test" } as Request;
const mockNext = vi.fn() as NextFunction;

describe("globalErrorHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles operational AppError with correct status and body", () => {
    const err = new NotFoundError("agent_not_found");

    globalErrorHandler(err, mockReq, createMockRes(), mockNext);

    const res = createMockRes();
    globalErrorHandler(err, mockReq, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "agent_not_found",
      message: "Resource not found",
    });
  });

  it("handles ValidationError with 400", () => {
    const err = new ValidationError("name is required", "invalid_name");
    const res = createMockRes();

    globalErrorHandler(err, mockReq, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "invalid_name",
      message: "name is required",
    });
  });

  it("handles non-operational AppError as 500 without message leak", () => {
    const err = new AppError("db corrupted", "internal_error", 500, false);
    const res = createMockRes();

    globalErrorHandler(err, mockReq, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "internal_error",
    });
  });

  it("handles plain Error as 500 without message leak", () => {
    const err = new Error("unexpected failure");
    const res = createMockRes();

    globalErrorHandler(err, mockReq, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "internal_error",
    });
  });

  it("handles non-Error throw as 500", () => {
    const err = "string error";
    const res = createMockRes();

    globalErrorHandler(err as unknown as Error, mockReq, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      ok: false,
      error: "internal_error",
    });
  });

  it("delegates to next() if headers already sent", () => {
    const err = new Error("too late");
    const res = createMockRes();
    (res as any).headersSent = true;
    const next = vi.fn();

    globalErrorHandler(err, mockReq, res, next);

    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/middleware/error-handler.test.ts`
Expected: FAIL — cannot resolve `../../middleware/error-handler.ts`

- [ ] **Step 4: Implement the error handler middleware**

```typescript
// server/middleware/error-handler.ts
import type { Request, Response, NextFunction } from "express";
import { AppError } from "../errors.ts";
import { logger } from "../observability/logger.ts";

const log = logger.child({ module: "error-handler" });

export function globalErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    if (err.isOperational) {
      log.warn({ err, method: req.method, url: req.originalUrl }, err.message);
      res.status(err.statusCode).json({
        ok: false,
        error: err.code,
        message: err.message,
      });
    } else {
      log.error({ err, method: req.method, url: req.originalUrl }, "non-operational error");
      res.status(500).json({
        ok: false,
        error: "internal_error",
      });
    }
    return;
  }

  if (err instanceof Error) {
    log.error({ err, method: req.method, url: req.originalUrl }, "unhandled route error");
  } else {
    log.error({ err: String(err), method: req.method, url: req.originalUrl }, "unhandled non-error throw");
  }

  res.status(500).json({
    ok: false,
    error: "internal_error",
  });
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/middleware/error-handler.test.ts`
Expected: All 6 tests PASS

- [ ] **Step 6: Commit**

```bash
git add server/middleware/error-handler.ts server/test/middleware/error-handler.test.ts
git commit -m "feat: add global Express error handler middleware"
```

---

### Task 3: Process-Level Error Handlers

**Files:**
- Modify: `server/modules/lifecycle/register-graceful-shutdown.ts` (after line 95)
- Test: `server/test/lifecycle/process-error-handlers.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// server/test/lifecycle/process-error-handlers.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock logger before importing module
const mockFatal = vi.fn();
const mockError = vi.fn();
vi.mock("../../../server/observability/logger.ts", () => ({
  logger: {
    child: () => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: mockError,
      fatal: mockFatal,
    }),
  },
}));

describe("process-level error handlers", () => {
  const originalListeners = {
    uncaughtException: [] as NodeJS.UncaughtExceptionListener[],
    unhandledRejection: [] as NodeJS.UnhandledRejectionListener[],
  };

  beforeEach(() => {
    // Save existing listeners
    originalListeners.uncaughtException = process.listeners("uncaughtException") as NodeJS.UncaughtExceptionListener[];
    originalListeners.unhandledRejection = process.listeners(
      "unhandledRejection",
    ) as NodeJS.UnhandledRejectionListener[];
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Restore original listeners
    process.removeAllListeners("uncaughtException");
    process.removeAllListeners("unhandledRejection");
    for (const fn of originalListeners.uncaughtException) {
      process.on("uncaughtException", fn);
    }
    for (const fn of originalListeners.unhandledRejection) {
      process.on("unhandledRejection", fn);
    }
  });

  it("registers uncaughtException handler", async () => {
    const { registerGracefulShutdownHandlers } = await import(
      "../../modules/lifecycle/register-graceful-shutdown.ts"
    );

    const gracefulShutdownSpy = vi.fn();
    const mockOpts = createMockOptions(gracefulShutdownSpy);

    registerGracefulShutdownHandlers(mockOpts);

    const listeners = process.listeners("uncaughtException");
    expect(listeners.length).toBeGreaterThan(0);
  });

  it("registers unhandledRejection handler", async () => {
    const { registerGracefulShutdownHandlers } = await import(
      "../../modules/lifecycle/register-graceful-shutdown.ts"
    );

    const mockOpts = createMockOptions();
    registerGracefulShutdownHandlers(mockOpts);

    const listeners = process.listeners("unhandledRejection");
    expect(listeners.length).toBeGreaterThan(0);
  });
});

function createMockOptions(onShutdown?: () => void) {
  return {
    activeProcesses: new Map(),
    stopRequestedTasks: new Set<string>(),
    killPidTree: vi.fn(),
    rollbackTaskWorktree: vi.fn(),
    db: {
      prepare: vi.fn().mockReturnValue({ get: vi.fn(), run: vi.fn() }),
      close: vi.fn(),
    } as any,
    nowMs: () => Date.now(),
    endTaskExecutionSession: vi.fn(),
    wsClients: new Set() as any,
    wss: { close: vi.fn((cb: () => void) => cb()) } as any,
    server: { close: vi.fn((cb: () => void) => cb()) } as any,
    onBeforeClose: onShutdown,
  };
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/lifecycle/process-error-handlers.test.ts`
Expected: FAIL — no uncaughtException/unhandledRejection listeners registered yet

- [ ] **Step 3: Add process-level handlers to register-graceful-shutdown.ts**

Add the following after line 95 (`process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));`):

```typescript
  process.on("uncaughtException", (err) => {
    log.fatal({ err }, "uncaught exception — initiating shutdown");
    gracefulShutdown("uncaughtException");
  });

  process.on("unhandledRejection", (reason) => {
    log.error({ err: reason }, "unhandled promise rejection");
  });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/lifecycle/process-error-handlers.test.ts`
Expected: All 2 tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/lifecycle/register-graceful-shutdown.ts server/test/lifecycle/process-error-handlers.test.ts
git commit -m "feat: add uncaughtException and unhandledRejection handlers"
```

---

### Task 4: Wire Error Handler into Server

**Files:**
- Modify: `server/server-main.ts` (import at top, register after line 236)

- [ ] **Step 1: Add import to server-main.ts**

Add after line 35 (after the `registerApiRoutes` import):

```typescript
import { globalErrorHandler } from "./middleware/error-handler.ts";
```

- [ ] **Step 2: Register middleware after routes**

Add after line 236 (`Object.assign(runtimeContext, registerApiRoutes(runtimeContext as RuntimeContext));`):

```typescript
app.use(globalErrorHandler);
```

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 4: Run all existing tests to verify no regressions**

Run: `pnpm test`
Expected: All existing tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/server-main.ts
git commit -m "feat: wire global error handler into Express middleware chain"
```

---

### Task 5: Full Verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm test`
Expected: All tests pass (existing + 16 new)

- [ ] **Step 2: Run linter and formatter**

Run: `pnpm lint && pnpm format:check`
Expected: No errors. If formatting issues, run `pnpm format` and re-commit.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 4: Run build**

Run: `pnpm build`
Expected: Clean build with no errors

- [ ] **Step 5: Final commit if any formatting fixes needed**

```bash
git add -A
git commit -m "style: format new error handling files"
```
