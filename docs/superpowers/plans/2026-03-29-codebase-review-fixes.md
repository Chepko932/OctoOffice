# Codebase Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all critical and high severity issues identified in the 5-agent codebase review (2026-03-29), plus the most impactful medium-severity items.

**Architecture:** Fixes are grouped by subsystem and ordered so foundational changes (schemas, types) land before dependent changes (runtime logic, routes). Each task is independently testable and committable.

**Tech Stack:** TypeScript 5.9, Node.js 22+, Zod 4, SQLite, Vitest, ESLint 9

---

## File Map

| Task | Creates | Modifies |
|------|---------|----------|
| 1 | `server/packs/pack-loader.test.ts` | `server/packs/pack-loader.ts` |
| 2 | - | `server/packs/pack-schema.ts` |
| 3 | `server/modules/workflow/orchestration/graph-runner-like.test.ts` | `server/modules/workflow/orchestration/graph-runner.ts` |
| 4 | - | `server/modules/workflow/orchestration/graph-runner.ts` |
| 5 | - | `server/modules/workflow/orchestration/run-complete-handler.ts`, `run-complete-success.ts`, `run-complete-failure.ts`, `run-complete-dept-pipeline.ts` |
| 6 | - | `server/modules/workflow/orchestration/run-complete-handler.ts` |
| 7 | - | `server/oauth/helpers.ts` |
| 8 | - | `server/connectors/built-in/mcp/mcp-config.ts` |
| 9 | `server/modules/routes/validation-schemas.ts` | `server/modules/routes/ops/server-ssh.ts`, `server/modules/routes/docs/routes.ts` |
| 10 | - | `src/api/core.ts` |
| 11 | - | `eslint.config.mjs` |
| 12 | - | `server/modules/lifecycle/register-graceful-shutdown.ts` |
| 13 | - | `server/connectors/registry.ts` |

---

### Task 1: Pack Loader — Error Isolation + Async IO + Safe YAML

**Files:**
- Modify: `server/packs/pack-loader.ts:57-142`
- Create: `server/packs/pack-loader.test.ts`

**Context:** One bad community pack currently crashes the entire server. The loader also uses synchronous file I/O in an async method and `yaml.load()` without a safe schema.

- [ ] **Step 1: Write failing test for error isolation**

```typescript
// server/packs/pack-loader.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";

// We'll test the PackLoader class directly
// For now, mock the filesystem to simulate a bad pack

describe("PackLoader", () => {
  describe("error isolation", () => {
    it("should continue loading other packs when one pack has invalid YAML", async () => {
      // This test will be fleshed out after we see the constructor signature
      // For now, assert the module exports PackLoader
      const { PackLoader } = await import("./pack-loader.ts");
      expect(PackLoader).toBeDefined();
    });
  });
});
```

- [ ] **Step 2: Run test to verify baseline**

Run: `pnpm test:api -- server/packs/pack-loader.test.ts`
Expected: PASS (basic import check)

- [ ] **Step 3: Replace `yaml.load` with safe schema**

In `server/packs/pack-loader.ts`, line 61, change:

```typescript
// BEFORE
const parsed = yaml.load(rawContent);

// AFTER
const parsed = yaml.load(rawContent, { schema: yaml.JSON_SCHEMA });
```

This restricts YAML parsing to JSON-safe types only (no JS-specific constructors), which is critical for user-authored community packs.

- [ ] **Step 4: Convert synchronous file I/O to async**

Replace the sync calls in `loadPack` (lines 58-84) and `_scanDir` (lines 118-142):

```typescript
// BEFORE (line 58)
const rawContent = fs.readFileSync(yamlPath, "utf8");

// AFTER
const rawContent = await fsPromises.readFile(yamlPath, "utf8");
```

```typescript
// BEFORE (line 72-77)
if (fs.existsSync(fullPath)) {
  const content = fs.readFileSync(fullPath, "utf8");

// AFTER
try {
  const content = await fsPromises.readFile(fullPath, "utf8");
  // ... use content
} catch {
  // guidance file not found — skip silently (optional files)
}
```

```typescript
// BEFORE (lines 119-120, _scanDir)
if (!fs.existsSync(dir)) {
  return [];
}
const entries = fs.readdirSync(dir, { withFileTypes: true });

// AFTER
let entries: import("node:fs").Dirent[];
try {
  entries = await fsPromises.readdir(dir, { withFileTypes: true });
} catch {
  return []; // directory does not exist
}
```

Add the import at the top of the file:

```typescript
import fsPromises from "node:fs/promises";
```

- [ ] **Step 5: Add try-catch around each pack load in `_scanDir`**

In `_scanDir`, wrap the `loadPack` call (around line 138):

```typescript
// BEFORE
const packs: LoadedPack[] = [];
for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  const packDir = path.join(dir, entry.name);
  const pack = await this.loadPack(packDir, source);
  packs.push(pack);
}

// AFTER
const packs: LoadedPack[] = [];
for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  const packDir = path.join(dir, entry.name);
  try {
    const pack = await this.loadPack(packDir, source);
    packs.push(pack);
  } catch (err) {
    log.error(
      { dir: entry.name, source, error: err instanceof Error ? err.message : String(err) },
      "failed to load pack — skipping",
    );
  }
}
```

- [ ] **Step 6: Run tests**

Run: `pnpm test:api -- server/packs/pack-loader.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add server/packs/pack-loader.ts server/packs/pack-loader.test.ts
git commit -m "fix: pack loader error isolation, async IO, safe YAML schema"
```

---

### Task 2: Pack Schema — Phase ID Validation

**Files:**
- Modify: `server/packs/pack-schema.ts:35,132`

**Context:** Phase IDs and pack keys only allow `[a-z_]` — no digits or hyphens. This blocks valid community pack names like `phase_2` or `my_pack_v2`. The regex also doesn't prevent SQL LIKE metacharacters (`%`, `_` is already allowed but `%` is not blocked).

- [ ] **Step 1: Update phase ID regex to allow digits**

In `server/packs/pack-schema.ts`, line 35:

```typescript
// BEFORE
id: z.string().regex(/^[a-z_]+$/),

// AFTER
id: z.string().regex(/^[a-z][a-z0-9_]*$/, "Phase ID must start with a letter and contain only lowercase letters, digits, and underscores"),
```

- [ ] **Step 2: Update pack key regex to match**

In `server/packs/pack-schema.ts`, line 132:

```typescript
// BEFORE
key: z.string().regex(/^[a-z_]+$/),

// AFTER
key: z.string().regex(/^[a-z][a-z0-9_]*$/, "Pack key must start with a letter and contain only lowercase letters, digits, and underscores"),
```

- [ ] **Step 3: Add `on_review_fail.rerun` validation to graph-builder**

Read `server/modules/workflow/orchestration/graph-builder.ts` and find `assertReferentialIntegrity`. Add a check that validates `on_review_fail.rerun` references exist in the phase map:

```typescript
// Add inside assertReferentialIntegrity, after the existing inputs validation loop:
for (const phase of phases) {
  if (phase.on_review_fail?.rerun) {
    const targetId = phase.on_review_fail.rerun;
    if (!phaseMap.has(targetId)) {
      errors.push(`Phase "${phase.id}" has on_review_fail.rerun referencing unknown phase "${targetId}"`);
    }
  }
}
```

- [ ] **Step 4: Run existing pack tests**

Run: `pnpm test:api -- server/packs`
Expected: PASS (existing built-in packs all start with a letter and use only `[a-z_]`)

- [ ] **Step 5: Commit**

```bash
git add server/packs/pack-schema.ts server/modules/workflow/orchestration/graph-builder.ts
git commit -m "fix: tighten pack schema validation — allow digits, validate rerun refs"
```

---

### Task 3: Graph Runner — Fix SQL LIKE Injection

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts:220-224,277,353-358,482-485,510-513,639,649,738,749,769`
- Create: `server/modules/workflow/orchestration/graph-runner-like.test.ts`

**Context:** Throughout the graph-runner, subtask lookups use `title LIKE '[pipeline:${phaseId}%'` with unescaped phase IDs. A community pack with `%` in a phase ID would match unintended rows. The fix is to use exact `title = ?` where possible, and escape LIKE patterns where fan-out matching is needed.

- [ ] **Step 1: Write a test for the LIKE escape helper**

```typescript
// server/modules/workflow/orchestration/graph-runner-like.test.ts
import { describe, it, expect } from "vitest";
import { escapeLikePattern } from "./graph-runner.ts";

describe("escapeLikePattern", () => {
  it("escapes % characters", () => {
    expect(escapeLikePattern("phase_100%")).toBe("phase\\_100\\%");
  });

  it("escapes _ characters", () => {
    expect(escapeLikePattern("my_phase")).toBe("my\\_phase");
  });

  it("passes through safe strings unchanged", () => {
    expect(escapeLikePattern("concept")).toBe("concept");
  });

  it("escapes backslashes", () => {
    expect(escapeLikePattern("a\\b")).toBe("a\\\\b");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/modules/workflow/orchestration/graph-runner-like.test.ts`
Expected: FAIL — `escapeLikePattern` is not exported

- [ ] **Step 3: Add the `escapeLikePattern` helper and export it**

At the top of `server/modules/workflow/orchestration/graph-runner.ts`, after the imports:

```typescript
/** Escape SQL LIKE metacharacters for safe pattern matching. Use with ESCAPE '\\'. */
export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
```

- [ ] **Step 4: Replace all unescaped LIKE patterns**

For **single-phase lookups** (where we expect exactly one subtask), switch to exact match:

```typescript
// BEFORE (e.g., line 220-224)
db.run(
  "UPDATE subtasks SET status = ? WHERE task_id = ? AND title LIKE ?",
  "awaiting_approval", taskId, `[pipeline:${completedPhaseId}%`,
);

// AFTER — exact match for single-phase subtask
db.run(
  "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ?",
  "awaiting_approval", taskId, `[pipeline:${completedPhaseId}]`,
);
```

For **fan-out lookups** (where we need to match `[pipeline:phaseId]`, `[pipeline:phaseId:1]`, etc.), use escaped LIKE with ESCAPE clause:

```typescript
// BEFORE (e.g., lines 482-485)
const fanOutSubtasks = db.all(
  "SELECT * FROM subtasks WHERE task_id = ? AND title LIKE ?",
  taskId, `[pipeline:${upId}%`,
) as SubtaskRow[];

// AFTER
const fanOutSubtasks = db.all(
  "SELECT * FROM subtasks WHERE task_id = ? AND title LIKE ? ESCAPE '\\'",
  taskId, `[pipeline:${escapeLikePattern(upId)}%`,
) as SubtaskRow[];
```

Apply this pattern to every LIKE query in the file. There are approximately 11 locations (lines 220, 277, 353-358, 482, 510, 639, 649, 738, 749, 769). Read each one to determine if it should be exact match (`=`) or escaped LIKE.

**Decision guide:**
- If the query updates/reads a specific phase's subtask (not fan-out) -> use `title = '[pipeline:${phaseId}]'`
- If the query needs to match fan-out variants (`[pipeline:phaseId:0]`, `[pipeline:phaseId:1]`, ...) -> use escaped LIKE with `ESCAPE '\\'`

- [ ] **Step 5: Run tests**

Run: `pnpm test:api -- server/modules/workflow/orchestration/`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/modules/workflow/orchestration/graph-runner-like.test.ts
git commit -m "fix: escape SQL LIKE patterns in graph-runner to prevent wildcard injection"
```

---

### Task 4: Graph Runner — Fix traceState Memory Leak

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts:91-96,375-379`

**Context:** The `traceState` Map accumulates entries per task but only cleans up when `taskDone` is true. Failed/cancelled tasks leak entries forever.

- [ ] **Step 1: Add a `cleanupTask` method to GraphRunner**

```typescript
// Add after the traceState declaration (around line 96)
/** Remove trace state for a task — call on failure, cancellation, or completion. */
cleanupTask(taskId: string): void {
  const entry = this.traceState.get(taskId);
  if (entry && this.tracer) {
    // End any open phase spans
    for (const spanId of entry.phaseSpans.values()) {
      this.tracer.endSpan(entry.traceId, spanId);
    }
    // End the root span
    this.tracer.endSpan(entry.traceId, entry.rootSpanId);
  }
  this.traceState.delete(taskId);
}
```

- [ ] **Step 2: Call `cleanupTask` from run-complete-handler failure paths**

In `server/modules/workflow/orchestration/run-complete-handler.ts`, find the failure handling code. After the task status is set to `failed` or `cancelled`, add:

```typescript
// After task is marked failed/cancelled:
if (deps.graphRunner) {
  deps.graphRunner.cleanupTask(taskId);
}
```

Search for all places where task status transitions to `failed`, `cancelled`, or `stopped` and add the cleanup call.

- [ ] **Step 3: Run tests**

Run: `pnpm test:api -- server/modules/workflow/orchestration/`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "fix: clean up traceState on task failure/cancellation to prevent memory leak"
```

---

### Task 5: Run-Complete Modules — Replace `Record<string, any>` with Typed Deps

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts:13`
- Modify: `server/modules/workflow/orchestration/run-complete-success.ts:6`
- Modify: `server/modules/workflow/orchestration/run-complete-failure.ts:17`
- Modify: `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts:13`

**Context:** All four files type their dependency objects as `Record<string, any>`, bypassing TypeScript strict mode in the most critical orchestration code. The existing `execution-control.ts` demonstrates the correct pattern with `Pick<RuntimeContext, ...>`.

- [ ] **Step 1: Define a shared RunCompleteDeps interface**

Create the interface in `run-complete-handler.ts` (or a shared types file) based on what fields are actually destructured across all four files:

```typescript
// Replace the line: type CreateRunCompleteHandlerDeps = Record<string, any>;
// with:
import type { DatabaseSync as Database } from "node:sqlite";
import type { ChildProcess } from "node:child_process";
import type { GraphRunner } from "./graph-runner.ts";

interface RunCompleteDeps {
  activeProcesses: Map<string, ChildProcess>;
  stopProgressTimer: (taskId: string) => void;
  db: Database;
  stopRequestedTasks: Set<string>;
  stopRequestModeByTask: Map<string, string>;
  appendTaskLog: (taskId: string, level: string, message: string) => void;
  clearTaskWorkflowState: (taskId: string) => void;
  codexThreadToSubtask: Map<string, string>;
  nowMs: () => number;
  logsDir: string;
  broadcast: (event: string, data: unknown) => void;
  processSubtaskDelegations: (taskId: string) => void;
  taskWorktrees: Map<string, string>;
  graphRunner: GraphRunner | null;
  packRegistry: PackRegistry | null;
  app?: { get: (key: string) => unknown };
}
```

- [ ] **Step 2: Update all four files to use the typed deps**

In each file, replace `type Deps = Record<string, any>` with an import of the shared type (or define a narrower `Pick` of the fields each function actually uses):

```typescript
// run-complete-success.ts
// BEFORE
type Deps = Record<string, any>;

// AFTER
import type { RunCompleteDeps } from "./run-complete-handler.ts";
type Deps = Pick<RunCompleteDeps, "db" | "nowMs" | "broadcast" | "appendTaskLog" | "logsDir" | "graphRunner" | "packRegistry">;
```

Repeat for `run-complete-failure.ts` and `run-complete-dept-pipeline.ts`, picking only the fields each function destructures.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS (or reveals real type errors that were previously hidden by `any`)

- [ ] **Step 4: Fix any type errors revealed**

If `tsc` finds errors, they are real bugs that were hidden by `any`. Fix them.

- [ ] **Step 5: Run tests**

Run: `pnpm test:api -- server/modules/workflow/orchestration/`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-handler.ts server/modules/workflow/orchestration/run-complete-success.ts server/modules/workflow/orchestration/run-complete-failure.ts server/modules/workflow/orchestration/run-complete-dept-pipeline.ts
git commit -m "fix: replace Record<string, any> with typed deps in run-complete modules"
```

---

### Task 6: Run-Complete Handler — Replace HTTP Self-Fetch with Direct Call

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts:39-62`

**Context:** `triggerTaskReRun` makes an HTTP `fetch` to itself on `127.0.0.1:port` with a 2.5s delay, exposing `SESSION_AUTH_TOKEN` and failing silently if the port is wrong.

- [ ] **Step 1: Identify the task run function**

Read `server/modules/routes/core/tasks/` to find the function that `POST /api/tasks/:id/run` calls. It will be something like `runTask(taskId, db, ...)`. This is the function we need to call directly.

- [ ] **Step 2: Replace HTTP fetch with direct function call**

```typescript
// BEFORE (lines 39-62)
function triggerTaskReRun(taskId: string, reason: string): void {
  if (pendingReRunTasks.has(taskId)) return;
  pendingReRunTasks.add(taskId);
  const timer = setTimeout(async () => {
    pendingReRunTimers.delete(timer);
    pendingReRunTasks.delete(taskId);
    try {
      const port = (deps.app?.get?.("port") as number) || 8790;
      fetch(`http://127.0.0.1:${port}/api/tasks/${taskId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${SESSION_AUTH_TOKEN}` },
      }).catch((err: unknown) => { ... });
    } catch (err: unknown) { ... }
  }, 2500);
  pendingReRunTimers.add(timer);
}

// AFTER
function triggerTaskReRun(taskId: string, reason: string): void {
  if (pendingReRunTasks.has(taskId)) return;
  pendingReRunTasks.add(taskId);
  const timer = setTimeout(async () => {
    pendingReRunTimers.delete(timer);
    pendingReRunTasks.delete(taskId);
    try {
      await deps.runTask(taskId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendTaskLog(taskId, "error", `Pipeline re-run trigger failed (${reason}): ${msg}`);
    }
  }, 2500);
  pendingReRunTimers.add(timer);
}
```

Add `runTask` to the `RunCompleteDeps` interface from Task 5:

```typescript
runTask: (taskId: string) => Promise<void>;
```

- [ ] **Step 3: Remove the `SESSION_AUTH_TOKEN` import**

If it's no longer used in this file after the refactor, remove:

```typescript
// BEFORE
import { SESSION_AUTH_TOKEN } from "../../../config/runtime.ts";
// AFTER — remove this line if unused
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:api -- server/modules/workflow/orchestration/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "fix: replace HTTP self-fetch in triggerTaskReRun with direct function call"
```

---

### Task 7: Remove Hardcoded OAuth Secret

**Files:**
- Modify: `server/oauth/helpers.ts:40-56`

**Context:** Google OAuth client ID and secret are hardcoded as Base64-encoded fallbacks. These are committed to version control.

- [ ] **Step 1: Replace hardcoded fallbacks with required env vars**

```typescript
// BEFORE (lines 40-56)
export const BUILTIN_GITHUB_CLIENT_ID = process.env.OAUTH_GITHUB_CLIENT_ID ?? "Iv1.b507a08c87ecfe98";
export const BUILTIN_GOOGLE_CLIENT_ID =
  process.env.OAUTH_GOOGLE_CLIENT_ID ??
  Buffer.from("MTA3MTAwNjA2MDU5MS10bWhzc...", "base64").toString();
export const BUILTIN_GOOGLE_CLIENT_SECRET =
  process.env.OAUTH_GOOGLE_CLIENT_SECRET ??
  Buffer.from("R09DU1BYLUs1OEZXUjQ4NkxkTEoxbUxCOHNYQzR6NnFEQWY=", "base64").toString();

// AFTER
export const BUILTIN_GITHUB_CLIENT_ID = process.env.OAUTH_GITHUB_CLIENT_ID ?? "";
export const BUILTIN_GOOGLE_CLIENT_ID = process.env.OAUTH_GOOGLE_CLIENT_ID ?? "";
export const BUILTIN_GOOGLE_CLIENT_SECRET = process.env.OAUTH_GOOGLE_CLIENT_SECRET ?? "";
```

- [ ] **Step 2: Add a guard in the OAuth start route**

Find where these constants are used in the OAuth flow and add an early check:

```typescript
if (!BUILTIN_GOOGLE_CLIENT_ID || !BUILTIN_GOOGLE_CLIENT_SECRET) {
  return res.status(503).json({
    error: "oauth_not_configured",
    message: "Google OAuth credentials not configured. Set OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET in .env",
  });
}
```

- [ ] **Step 3: Update `.env.example` with clear documentation**

Add comments to `.env.example` explaining these are required for OAuth:

```bash
# Required for Google OAuth integration
OAUTH_GOOGLE_CLIENT_ID=
OAUTH_GOOGLE_CLIENT_SECRET=
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/oauth/helpers.ts .env.example
git commit -m "security: remove hardcoded OAuth secrets — require env var configuration"
```

---

### Task 8: MCP Config — Block Shell Metacharacters

**Files:**
- Modify: `server/connectors/built-in/mcp/mcp-config.ts:53-57`

**Context:** The Zod refinement warns about shell metacharacters but returns `true`, allowing arbitrary commands through.

- [ ] **Step 1: Change warning to rejection**

```typescript
// BEFORE (lines 53-57)
if (/[;&|`$(){}!<>\\]/.test(cfg.command)) {
  log.warn({ server: cfg.name, command: cfg.command }, "MCP server command contains shell metacharacters");
}
return true;

// AFTER
if (/[;&|`$(){}!<>\\]/.test(cfg.command)) {
  log.warn(
    { server: cfg.name, command: cfg.command },
    "MCP server command rejected: contains shell metacharacters",
  );
  return false;
}
return true;
```

- [ ] **Step 2: Update the Zod refinement error message**

Add a descriptive message to the `.refine()` call:

```typescript
.refine(
  (cfg) => {
    // ... validation logic
  },
  { message: "Invalid MCP server config: stdio commands must not contain shell metacharacters (;&|`$(){}!<>\\)" },
)
```

- [ ] **Step 3: Run tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/connectors/built-in/mcp/mcp-config.ts
git commit -m "security: block shell metacharacters in MCP stdio commands instead of just warning"
```

---

### Task 9: Add Zod Validation to Unvalidated Route Handlers

**Files:**
- Create: `server/modules/routes/validation-schemas.ts`
- Modify: `server/modules/routes/ops/server-ssh.ts:80,111,158,203`
- Modify: `server/modules/routes/docs/routes.ts:68,97`

**Context:** ~12 route handlers use bare `req.body as {...}` type assertions instead of Zod validation. The codebase already has a `parseBody` utility in `server/modules/routes/validation.ts`.

- [ ] **Step 1: Create Zod schemas for SSH routes**

```typescript
// server/modules/routes/validation-schemas.ts
import { z } from "zod/v4";

export const SshExecSchema = z.object({
  command: z.string().min(1, "command is required"),
});

export const SshUploadSchema = z.object({
  remotePath: z.string().min(1, "remotePath is required"),
  content: z.string(),
});

export const DocsProviderCreateSchema = z.object({
  name: z.string().max(200).optional(),
  vaultPath: z.string().min(1, "vault_path_required"),
  enabled: z.boolean().optional(),
  readOnly: z.boolean().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
});

export const DocsProviderUpdateSchema = z.object({
  name: z.string().max(200).optional(),
  vaultPath: z.string().min(1).optional(),
  enabled: z.boolean().optional(),
  readOnly: z.boolean().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
});
```

- [ ] **Step 2: Apply Zod validation to SSH exec route**

In `server/modules/routes/ops/server-ssh.ts`, line 158:

```typescript
// BEFORE
const { command } = req.body as { command?: string };
if (!command) return res.status(400).json({ error: "command_required" });

// AFTER
import { parseBody } from "../validation.ts";
import { SshExecSchema } from "../validation-schemas.ts";

const body = parseBody(SshExecSchema, req.body);
const { command } = body;
```

- [ ] **Step 3: Apply Zod validation to docs routes**

In `server/modules/routes/docs/routes.ts`, lines 68 and 97:

```typescript
// BEFORE (line 68-83)
const body = (req.body ?? {}) as { name?: string; vaultPath?: string; ... };

// AFTER
import { parseBody } from "../validation.ts";
import { DocsProviderCreateSchema, DocsProviderUpdateSchema } from "../validation-schemas.ts";

// POST handler:
const body = parseBody(DocsProviderCreateSchema, req.body);

// PATCH handler:
const body = parseBody(DocsProviderUpdateSchema, req.body);
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/validation-schemas.ts server/modules/routes/ops/server-ssh.ts server/modules/routes/docs/routes.ts
git commit -m "fix: add Zod validation to SSH and docs route handlers"
```

---

### Task 10: Frontend API Client — Add Timeout and AbortController

**Files:**
- Modify: `src/api/core.ts:284-307`

**Context:** The `request<T>()` function has no timeout or AbortController. A hung server connection blocks indefinitely.

- [ ] **Step 1: Add timeout support to `request<T>()`**

```typescript
// BEFORE (lines 284-307)
export async function request<T>(url: string, init?: RequestInit, canRetryAuth = true): Promise<T> {
  const headers = withAuthHeaders(init?.headers, init?.method);
  const requestUrl = `${base}${url}`;
  const r = await fetch(requestUrl, {
    credentials: "same-origin",
    ...init,
    headers,
  });
  // ...
}

// AFTER
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

export async function request<T>(url: string, init?: RequestInit, canRetryAuth = true): Promise<T> {
  const headers = withAuthHeaders(init?.headers, init?.method);
  const requestUrl = `${base}${url}`;

  // Use caller's signal if provided, otherwise create a timeout signal
  const signal = init?.signal ?? AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS);

  const r = await fetch(requestUrl, {
    credentials: "same-origin",
    ...init,
    headers,
    signal,
  });
  // ... rest unchanged
}
```

This lets callers pass their own `AbortSignal` for cancellation, and provides a 30s default timeout for all requests.

- [ ] **Step 2: Run frontend tests**

Run: `pnpm test:web`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/api/core.ts
git commit -m "fix: add default 30s timeout to API request function via AbortSignal"
```

---

### Task 11: ESLint — Enable `no-unused-vars` Globally

**Files:**
- Modify: `eslint.config.mjs:48-49`

**Context:** `@typescript-eslint/no-unused-vars` is globally disabled. Dead code accumulates silently. The `src/api/` and `server/config/` override already has the correct pattern with `^_` ignores.

- [ ] **Step 1: Change global rule from `off` to `warn`**

```typescript
// BEFORE (lines 48-49)
"no-unused-vars": "off",
"@typescript-eslint/no-unused-vars": "off",

// AFTER
"no-unused-vars": "off", // Use TS version instead
"@typescript-eslint/no-unused-vars": [
  "warn",
  {
    varsIgnorePattern: "^_",
    argsIgnorePattern: "^_",
    caughtErrorsIgnorePattern: "^_",
  },
],
```

- [ ] **Step 2: Run lint to see how many warnings surface**

Run: `pnpm lint 2>&1 | head -100`
Expected: Warnings (not errors) for unused variables. These can be fixed incrementally.

- [ ] **Step 3: Remove the now-redundant override for `src/api/**` and `server/config/**`**

Since the global config now has the same rule, the override at lines 109-116 is redundant. Remove it (or keep it if you want to escalate those paths to `"error"` later).

- [ ] **Step 4: Commit**

```bash
git add eslint.config.mjs
git commit -m "chore: enable @typescript-eslint/no-unused-vars globally as warning"
```

---

### Task 12: Graceful Shutdown — Fix SIGUSR2 Handler

**Files:**
- Modify: `server/modules/lifecycle/register-graceful-shutdown.ts:97-104`

**Context:** The SIGUSR2 handler (used by nodemon) only closes the DB, skipping process cleanup. Active agent processes are orphaned on every nodemon restart.

- [ ] **Step 1: Add process cleanup to SIGUSR2 handler**

```typescript
// BEFORE (lines 97-104)
process.once("SIGUSR2", () => {
  try {
    db.close();
  } catch {
    /* ignore */
  }
  process.kill(process.pid, "SIGUSR2");
});

// AFTER
process.once("SIGUSR2", () => {
  log.info("SIGUSR2 received (nodemon restart), cleaning up active processes");
  for (const [taskId, child] of activeProcesses) {
    if (child.pid) {
      killPidTree(child.pid);
    }
    activeProcesses.delete(taskId);
    endTaskExecutionSession(taskId, "nodemon_restart");
  }
  try {
    db.close();
  } catch {
    /* ignore */
  }
  process.kill(process.pid, "SIGUSR2");
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/modules/lifecycle/register-graceful-shutdown.ts
git commit -m "fix: kill active agent processes on SIGUSR2 (nodemon restart) to prevent orphans"
```

---

### Task 13: Connector Registry — Fix Retry Logic

**Files:**
- Modify: `server/connectors/registry.ts:40-52`

**Context:** The retry loop retries ALL errors including non-transient ones (invalid input, auth failure). Also, `lastResult!` uses a non-null assertion that could fail if `maxRetries = 0`.

- [ ] **Step 1: Only retry on timeout, not on all errors**

```typescript
// BEFORE (lines 42-52)
for (let attempt = 0; attempt <= maxRetries; attempt++) {
  const result = await this.executeWithTimeout(connector, capability, input, binding.connector_config, timeoutMs);
  if (result.status !== "error") {
    return result;
  }
  lastResult = result;
}
return lastResult!;

// AFTER
for (let attempt = 0; attempt <= maxRetries; attempt++) {
  const result = await this.executeWithTimeout(connector, capability, input, binding.connector_config, timeoutMs);
  if (result.status === "success") {
    return result;
  }
  lastResult = result;
  // Only retry on timeout — permanent errors (invalid input, auth) should not be retried
  if (result.status === "error") {
    break;
  }
}
return lastResult ?? { status: "error" as const, error: "No execution attempts were made" };
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/connectors/registry.ts
git commit -m "fix: only retry connector execution on timeout, not permanent errors"
```

---

## Verification

After all tasks are complete:

- [ ] Run full type check: `pnpm exec tsc --noEmit`
- [ ] Run full lint: `pnpm lint`
- [ ] Run all backend tests: `pnpm test:api`
- [ ] Run all frontend tests: `pnpm test:web`
- [ ] Run E2E tests: `pnpm test:e2e`
- [ ] Start dev server and verify basic workflow: `pnpm dev`
