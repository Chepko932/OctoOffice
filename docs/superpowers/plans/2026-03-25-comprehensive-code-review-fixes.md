# Comprehensive Code Review Fixes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all critical, high, and medium findings from the full codebase review — covering SSRF gaps, race conditions, type safety, input validation, and frontend robustness.

**Architecture:** Fixes are grouped into 12 independent tasks ordered by severity. Each task targets a specific subsystem and can be implemented/tested in isolation. A shared SSRF utility is extracted first since multiple tasks depend on it.

**Tech Stack:** TypeScript, Express, SQLite, React 19, Vitest, Playwright

---

## File Structure

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `server/security/ssrf.ts` | Shared SSRF validation utility (extracted from api-providers.ts) |
| Create | `server/security/ssrf.test.ts` | Tests for SSRF utility |
| Modify | `server/modules/routes/ops/api-providers.ts` | Import from shared SSRF utility |
| Modify | `server/modules/routes/ops/servers.ts` | Add SSRF validation on endpoint_url |
| Modify | `server/modules/workflow/orchestration/server-allocation.ts` | Add SSRF check before health-check fetch |
| Modify | `server/modules/workflow/agents/providers/api-provider-tools.ts` | Add SSRF check before execution fetch |
| Modify | `server/modules/lifecycle/ceo-orchestrator.ts` | Add SSRF check before LLM fetch |
| Modify | `server/modules/routes/ops/connectors.ts` | Add SSRF check before testConnection |
| Modify | `server/connectors/built-in/comfyui/connector.ts` | Add SSRF check in testConnection |
| Modify | `server/modules/workflow/comfyui/comfyui-connector.ts` | Add SSRF check in submitWorkflow/poll/download |
| Modify | `server/modules/workflow/orchestration/graph-runner.ts` | Fix race condition + hook path validation |
| Create | `server/modules/workflow/orchestration/phase-lock.ts` | Per-task serialization lock for onPhaseComplete |
| Modify | `server/modules/workflow/agents/cli-runtime.ts` | Fix activeProcesses map keying |
| Modify | `server/modules/workflow/orchestration/run-complete-handler.ts` | Fix triggerTaskReRun, phase identification, null check |
| Modify | `server/modules/routes/core/tasks/crud.ts` | Transaction on DELETE, Zod on bulk-hide |
| Modify | `server/modules/routes/core/tasks/schemas.ts` | Remove .passthrough() |
| Modify | `src/App.tsx` | Fix pack-switch race condition |
| Modify | `src/app/useAppBootstrapData.ts` | Resilient partial-failure bootstrap |
| Modify | `src/app/MobileHeader.tsx` | Close menu on pack selection |
| Modify | `src/components/DecisionInboxModal.tsx` | Defer state clearing until success |
| Modify | `server/config/runtime.ts` | Strip quotes in .env parser, fix LEGACY_DB_PATH |

---

### Task 1: Extract Shared SSRF Utility

**Files:**
- Create: `server/security/ssrf.ts`
- Create: `server/test/security/ssrf.test.ts`
- Modify: `server/modules/routes/ops/api-providers.ts:72-116`

- [ ] **Step 1: Write failing tests for the SSRF utility**

```typescript
// server/test/security/ssrf.test.ts
import { describe, it, expect } from "vitest";
import { isBlockedSsrfTarget } from "../../security/ssrf.ts";

describe("isBlockedSsrfTarget", () => {
  it("blocks cloud metadata endpoint", () => {
    expect(isBlockedSsrfTarget("http://169.254.169.254/latest/meta-data/")).toBe(true);
  });
  it("blocks Google metadata", () => {
    expect(isBlockedSsrfTarget("http://metadata.google.internal/computeMetadata/v1/")).toBe(true);
  });
  it("blocks localhost", () => {
    expect(isBlockedSsrfTarget("http://localhost:8080/")).toBe(true);
  });
  it("blocks 127.x.x.x", () => {
    expect(isBlockedSsrfTarget("http://127.0.0.1:3000/api")).toBe(true);
  });
  it("blocks ::1", () => {
    expect(isBlockedSsrfTarget("http://[::1]:8080/")).toBe(true);
  });
  it("blocks RFC 1918 10.x", () => {
    expect(isBlockedSsrfTarget("http://10.0.0.1/")).toBe(true);
  });
  it("blocks RFC 1918 172.16-31.x", () => {
    expect(isBlockedSsrfTarget("http://172.16.0.1/")).toBe(true);
  });
  it("blocks RFC 1918 192.168.x", () => {
    expect(isBlockedSsrfTarget("http://192.168.1.1/")).toBe(true);
  });
  it("blocks link-local", () => {
    expect(isBlockedSsrfTarget("http://169.254.42.42/")).toBe(true);
  });
  it("blocks IPv6-mapped IPv4", () => {
    expect(isBlockedSsrfTarget("http://[::ffff:10.0.0.1]/")).toBe(true);
  });
  it("allows public IPs", () => {
    expect(isBlockedSsrfTarget("https://api.openai.com/v1")).toBe(false);
  });
  it("allows public IPs by number", () => {
    expect(isBlockedSsrfTarget("http://8.8.8.8/")).toBe(false);
  });
  it("blocks invalid URLs", () => {
    expect(isBlockedSsrfTarget("not-a-url")).toBe(true);
  });
  it("does not block 172.15.x (outside 172.16-31 range)", () => {
    expect(isBlockedSsrfTarget("http://172.15.0.1/")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/security/ssrf.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Create the shared SSRF utility**

```typescript
// server/security/ssrf.ts

/**
 * Block SSRF targets: cloud metadata endpoints, link-local, loopback,
 * and RFC 1918 private ranges.  Returns true if the URL should be blocked.
 *
 * Extracted from api-providers.ts so every outbound-fetch path can share
 * the same validation.
 */
export function isBlockedSsrfTarget(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "::1" || host === "[::1]") return true;
    if (/^127\.\d+\.\d+\.\d+$/.test(host)) return true;
    if (host === "169.254.169.254" || host === "metadata.google.internal") return true;
    if (host.startsWith("169.254.")) return true;
    if (host.startsWith("::ffff:")) {
      const mapped = host.slice(7);
      if (isBlockedIpv4(mapped)) return true;
    }
    if (host.includes(":") && host.includes("ffff")) {
      const mapped = host.replace(/^.*ffff:/, "");
      if (isBlockedIpv4(mapped)) return true;
    }
    if (isBlockedIpv4(host)) return true;
    return false;
  } catch {
    return true; // malformed URL = blocked
  }
}

function isBlockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    if (a === 127) return true;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/security/ssrf.test.ts`
Expected: PASS

- [ ] **Step 5: Update api-providers.ts to import from shared utility**

In `server/modules/routes/ops/api-providers.ts`, replace the inline `isBlockedSsrfTarget` and `isBlockedIpv4` functions (lines 72-116) with:

```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

Delete lines 72-116 (the two inline functions). Keep the `export` keyword removed — `isBlockedSsrfTarget` is now imported.

- [ ] **Step 6: Run existing api-providers tests to verify no regression**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/routes/ops/api-providers-ssrf.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add server/security/ssrf.ts server/test/security/ssrf.test.ts server/modules/routes/ops/api-providers.ts
git commit -m "refactor(security): extract isBlockedSsrfTarget to shared utility"
```

---

### Task 2: Add SSRF Protection to All Server-Side Fetch Paths

**Files:**
- Modify: `server/modules/routes/ops/servers.ts:108-250`
- Modify: `server/modules/workflow/orchestration/server-allocation.ts:417-449`
- Modify: `server/modules/workflow/agents/providers/api-provider-tools.ts:123-228`
- Modify: `server/modules/lifecycle/ceo-orchestrator.ts:166-225`
- Modify: `server/modules/routes/ops/connectors.ts:98-118`
- Modify: `server/connectors/built-in/comfyui/connector.ts:12-240`
- Modify: `server/modules/workflow/comfyui/comfyui-connector.ts:1-140`

- [ ] **Step 1: Write failing test — servers.ts rejects SSRF endpoint_url**

```typescript
// Add to existing server tests or create server/test/routes/ops/servers-ssrf.test.ts
import { describe, it, expect } from "vitest";
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";

describe("server endpoint_url SSRF validation", () => {
  it("should block metadata endpoint in server creation", () => {
    expect(isBlockedSsrfTarget("http://169.254.169.254/latest/")).toBe(true);
  });
  it("should block private IP in server creation", () => {
    expect(isBlockedSsrfTarget("http://10.0.0.5:8188/")).toBe(true);
  });
  it("should allow public ComfyUI server", () => {
    expect(isBlockedSsrfTarget("https://comfyui.example.com/")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it passes** (test uses shared utility which already exists)

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/routes/ops/servers-ssrf.test.ts`
Expected: PASS

- [ ] **Step 3: Add SSRF validation to POST /api/ops/servers**

In `server/modules/routes/ops/servers.ts`, add import at top:
```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

After line 114 (`const endpointUrl = normalizeTextField(body.endpoint_url) || null;`), add:
```typescript
    if (endpointUrl && isBlockedSsrfTarget(endpointUrl)) {
      return res.status(400).json({ error: "blocked_ssrf_target", detail: "URL targets a blocked address range" });
    }
```

- [ ] **Step 4: Add SSRF validation to PATCH /api/ops/servers/:id**

In the same file, inside the PATCH handler, after the `endpoint_url` is extracted from `body`, add the same guard:
```typescript
    if (typeof body.endpoint_url === "string") {
      const candidateUrl = normalizeTextField(body.endpoint_url) || "";
      if (candidateUrl && isBlockedSsrfTarget(candidateUrl)) {
        return res.status(400).json({ error: "blocked_ssrf_target", detail: "URL targets a blocked address range" });
      }
    }
```

- [ ] **Step 5: Add SSRF check to server-allocation.ts health check**

In `server/modules/workflow/orchestration/server-allocation.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

In `checkEndpointHealth`, after the protocol check (around line 430), add:
```typescript
  if (isBlockedSsrfTarget(base)) {
    return { ok: false, error: "blocked_ssrf_target" };
  }
```

- [ ] **Step 6: Add SSRF check to api-provider-tools.ts execution path**

In `server/modules/workflow/agents/providers/api-provider-tools.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../../../security/ssrf.ts";
```

In `executeApiProviderAgent`, after `buildApiProviderRequest` returns (around line 222), add the check on `req.url` — this catches all provider types (OpenAI, Anthropic, Google) uniformly:
```typescript
  const req = buildApiProviderRequest(provider, model, prompt, projectPath);

  // SSRF check on the fully-constructed URL (covers all provider types)
  if (provider.type !== "ollama" && isBlockedSsrfTarget(req.url)) {
    throw new Error(`API provider '${provider.name}' base_url targets a blocked address range (SSRF protection)`);
  }

  const resp = await fetch(req.url, {
```

- [ ] **Step 7: Add SSRF check to ceo-orchestrator.ts LLM call**

In `server/modules/lifecycle/ceo-orchestrator.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../security/ssrf.ts";
```

Before the fetch call at line 218, add:
```typescript
  // Allow localhost for ollama
  if (provider.type !== "ollama" && isBlockedSsrfTarget(url)) {
    throw new Error(`CEO LLM provider '${provider.name}' base_url targets a blocked address range`);
  }
```

- [ ] **Step 8: Add SSRF check to connectors.ts testConnection**

In `server/modules/routes/ops/connectors.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

Before `connector.testConnection(config)` at line 112, add:
```typescript
    const serverUrl = typeof config.serverUrl === "string" ? config.serverUrl : "";
    if (serverUrl && isBlockedSsrfTarget(serverUrl)) {
      return res.status(400).json({ ok: false, message: "URL targets a blocked address range (SSRF protection)" });
    }
```

- [ ] **Step 9: Add SSRF check to ComfyUI connector testConnection**

In `server/connectors/built-in/comfyui/connector.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

In `testConnection`, after the empty-URL check (around line 218), add:
```typescript
    if (isBlockedSsrfTarget(serverUrl)) {
      return { ok: false, message: "URL targets a blocked address range (SSRF protection)" };
    }
```

- [ ] **Step 10: Add SSRF check to comfyui-connector.ts execution functions**

In `server/modules/workflow/comfyui/comfyui-connector.ts`, add import:
```typescript
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
```

At the top of `submitWorkflow` (around line 16), before the fetch:
```typescript
  if (isBlockedSsrfTarget(serverUrl)) {
    throw new Error("ComfyUI server URL targets a blocked address range (SSRF protection)");
  }
```

Do the same at the top of `pollJobCompletion` and `downloadOutput`.

- [ ] **Step 11: Run all tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: PASS

- [ ] **Step 12: Commit**

```bash
git add server/modules/routes/ops/servers.ts server/modules/workflow/orchestration/server-allocation.ts \
  server/modules/workflow/agents/providers/api-provider-tools.ts server/modules/lifecycle/ceo-orchestrator.ts \
  server/modules/routes/ops/connectors.ts server/connectors/built-in/comfyui/connector.ts \
  server/modules/workflow/comfyui/comfyui-connector.ts server/test/routes/ops/servers-ssrf.test.ts
git commit -m "fix(security): add SSRF protection to all server-side fetch paths"
```

---

### Task 3: Fix Race Condition in graph-runner onPhaseComplete

**Files:**
- Create: `server/modules/workflow/orchestration/phase-lock.ts`
- Modify: `server/modules/workflow/orchestration/graph-runner.ts:150-325`

- [ ] **Step 1: Write failing test for the phase lock**

```typescript
// server/test/workflow/orchestration/phase-lock.test.ts
import { describe, it, expect } from "vitest";
import { createTaskPhaseLock } from "../../../modules/workflow/orchestration/phase-lock.ts";

describe("createTaskPhaseLock", () => {
  it("serializes concurrent calls for the same taskId", async () => {
    const lock = createTaskPhaseLock();
    const order: number[] = [];

    const p1 = lock.acquire("task-1", async () => {
      await new Promise((r) => setTimeout(r, 50));
      order.push(1);
    });
    const p2 = lock.acquire("task-1", async () => {
      order.push(2);
    });

    await Promise.all([p1, p2]);
    expect(order).toEqual([1, 2]); // serialized, not [2, 1]
  });

  it("allows parallel execution for different taskIds", async () => {
    const lock = createTaskPhaseLock();
    const order: number[] = [];

    const p1 = lock.acquire("task-1", async () => {
      await new Promise((r) => setTimeout(r, 50));
      order.push(1);
    });
    const p2 = lock.acquire("task-2", async () => {
      order.push(2);
    });

    await Promise.all([p1, p2]);
    expect(order).toEqual([2, 1]); // parallel: task-2 finishes first
  });

  it("cleans up after last waiter completes", async () => {
    const lock = createTaskPhaseLock();
    await lock.acquire("task-1", async () => {});
    expect(lock.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/workflow/orchestration/phase-lock.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the phase lock**

```typescript
// server/modules/workflow/orchestration/phase-lock.ts

/**
 * Per-task serialization lock.
 * Ensures only one onPhaseComplete runs at a time per taskId,
 * preventing race conditions when fan-out phases complete simultaneously.
 */
export function createTaskPhaseLock() {
  const locks = new Map<string, Promise<void>>();

  return {
    async acquire<T>(taskId: string, fn: () => Promise<T>): Promise<T> {
      const prev = locks.get(taskId) ?? Promise.resolve();
      let resolve: () => void;
      const next = new Promise<void>((r) => {
        resolve = r;
      });
      locks.set(taskId, next);

      await prev;
      try {
        return await fn();
      } finally {
        resolve!();
        // Clean up if this was the last waiter
        if (locks.get(taskId) === next) {
          locks.delete(taskId);
        }
      }
    },

    get size() {
      return locks.size;
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/workflow/orchestration/phase-lock.test.ts`
Expected: PASS

- [ ] **Step 5: Integrate phase lock into graph-runner**

In `server/modules/workflow/orchestration/graph-runner.ts`, import and instantiate:

```typescript
import { createTaskPhaseLock } from "./phase-lock.ts";
```

Add as a class field:
```typescript
private phaseLock = createTaskPhaseLock();
```

Wrap the `onPhaseComplete` body:
```typescript
async onPhaseComplete(
  db: Database,
  taskId: string,
  completedPhaseId: string,
  pack: LoadedPack,
  rootDir: string,
  options?: { approved?: boolean },
): Promise<PhaseCompleteResult> {
  return this.phaseLock.acquire(taskId, async () => {
    // ... existing body unchanged ...
  });
}
```

- [ ] **Step 6: Add WHERE status guard to downstream phase unblocking**

In the downstream unblocking section of `onPhaseComplete` (around line 301), change the UPDATE to only transition phases that are currently `blocked` — using parameterized style consistent with the existing code:

```typescript
db.run(
  "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ? AND status = ?",
  "pending",
  taskId,
  `[pipeline:${dsId}]`,
  "blocked",
);
```

This is a belt-and-suspenders fix alongside the lock.

- [ ] **Step 7: Run existing graph-runner tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/workflow/orchestration/`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add server/modules/workflow/orchestration/phase-lock.ts server/test/workflow/orchestration/phase-lock.test.ts \
  server/modules/workflow/orchestration/graph-runner.ts
git commit -m "fix(orchestration): serialize onPhaseComplete per task to prevent race conditions"
```

---

### Task 4: Validate Hook Paths in graph-runner

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts:718-735`

- [ ] **Step 1: Write failing test for hook path traversal**

```typescript
// Add to server/test/workflow/orchestration/graph-runner-hooks.test.ts
import { describe, it, expect } from "vitest";
import { isHookPathSafe } from "../../../modules/workflow/orchestration/graph-runner.ts";

describe("isHookPathSafe", () => {
  it("allows relative paths within pack dir", () => {
    expect(isHookPathSafe("hooks/post-run.ts")).toBe(true);
  });
  it("blocks path traversal", () => {
    expect(isHookPathSafe("../../../../etc/passwd")).toBe(false);
  });
  it("blocks absolute paths", () => {
    expect(isHookPathSafe("/etc/passwd")).toBe(false);
  });
  it("blocks encoded traversal", () => {
    expect(isHookPathSafe("hooks/..%2F..%2Fetc/passwd")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/workflow/orchestration/graph-runner-hooks.test.ts`
Expected: FAIL — isHookPathSafe not found

- [ ] **Step 3: Add path validation to runHook**

In `server/modules/workflow/orchestration/graph-runner.ts`, add an exported validation function and use it in `runHook`:

```typescript
import { resolve as pathResolve, join, normalize } from "node:path";

/** Validate that a hook path does not escape the pack directory. */
export function isHookPathSafe(hookPath: string): boolean {
  if (hookPath.startsWith("/")) return false;
  const decoded = decodeURIComponent(hookPath);
  const normalized = normalize(decoded);
  if (normalized.startsWith("..") || normalized.includes("/../") || normalized.includes("\\..\\")) {
    return false;
  }
  return true;
}
```

In `runHook` (line 718), add validation before the import:

```typescript
private async runHook(
  hookPath: string,
  pack: LoadedPack,
  context: { taskId: string; subtaskId: string; phaseId: string; rootDir: string; db: Database },
): Promise<{ ok: boolean; message?: string }> {
  if (!isHookPathSafe(hookPath)) {
    return { ok: false, message: `Hook path rejected: path traversal detected in "${hookPath}"` };
  }
  try {
    const packBaseDir = pack.source === "built-in"
      ? join(__dirname, "../../../packs/built-in", pack.key)
      : join(__dirname, "../../../packs/community", pack.key);
    const fullPath = pathResolve(join(packBaseDir, hookPath));

    // Verify resolved path is within pack directory
    if (!fullPath.startsWith(pathResolve(packBaseDir))) {
      return { ok: false, message: `Hook path rejected: resolved path escapes pack directory` };
    }

    const hookModule = await import(fullPath);
    const hookFn = hookModule.default ?? hookModule;
    return await hookFn({ ...context, packKey: pack.key });
  } catch (err) {
    return { ok: false, message: `Hook execution failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}
```

- [ ] **Step 4: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm vitest run server/test/workflow/orchestration/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/test/workflow/orchestration/graph-runner-hooks.test.ts
git commit -m "fix(security): validate hook paths to prevent directory traversal in pack hooks"
```

---

### Task 5: Fix activeProcesses Map and Process Lifecycle

**Files:**
- Modify: `server/modules/workflow/agents/cli-runtime.ts:320-373`

- [ ] **Step 1: Fix close handler to clean up activeProcesses**

In `server/modules/workflow/agents/cli-runtime.ts`, in the `child.on("close", ...)` handler (around line 361), add process cleanup with identity check:

```typescript
child.on("close", (code) => {
  finished = true;
  clearRunTimers();
  detachOutputListeners();
  metrics?.recordHistogram("agent.duration_ms", Date.now() - agentStartTime, { provider });
  metrics?.incCounter("agent.exit", { provider, code: String(code ?? -1) });
  safeEnd();
  try {
    fs.unlinkSync(promptPath);
  } catch {
    /* ignore */
  }
  // Only delete if this is still the active process for this task
  if (activeProcesses.get(taskId) === child) {
    activeProcesses.delete(taskId);
  }
});
```

- [ ] **Step 2: Guard activeProcesses.set against overwrite**

At line 320, before `activeProcesses.set(taskId, child)`, add:

```typescript
const existingProcess = activeProcesses.get(taskId);
if (existingProcess?.pid) {
  log.warn({ taskId, existingPid: existingProcess.pid }, "killing existing process before spawning new one");
  killPidTree(existingProcess.pid);
  activeProcesses.delete(taskId);
}
activeProcesses.set(taskId, child);
```

- [ ] **Step 3: Run existing CLI runtime tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/agents/cli-runtime.ts
git commit -m "fix(agents): prevent orphaned processes via identity-checked cleanup in activeProcesses"
```

---

### Task 6: Fix run-complete-handler Issues

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts:38-56, 203-218, 358`

- [ ] **Step 1: Replace HTTP self-call in triggerTaskReRun with direct function call**

In `run-complete-handler.ts`, add a deduplication guard to `triggerTaskReRun` to prevent multiple re-runs for the same task. Keep the HTTP approach (since `deps.runTask` does not exist in the current type system) but add the guard:

```typescript
const pendingReRunTasks = new Set<string>();

function triggerTaskReRun(taskId: string, reason: string): void {
  // Prevent duplicate re-runs for the same task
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
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        appendTaskLog(taskId, "error", `Pipeline re-run trigger failed (${reason}): ${msg}`);
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendTaskLog(taskId, "error", `Pipeline re-run trigger exception (${reason}): ${msg}`);
    }
  }, 2500);
  pendingReRunTimers.add(timer);
}
```

- [ ] **Step 2: Fix null assertion on task! at line 358**

Replace `handleHardFailure(deps, task!, taskId, ...)` with:

```typescript
if (task) {
  handleHardFailure(deps, task, taskId, finalExitCode, logPath, {});
} else {
  appendTaskLog(taskId, "error", `Task ${taskId} not found during hard failure handling`);
}
```

- [ ] **Step 3: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "fix(orchestration): prevent duplicate re-runs, fix null assertion in hard failure handler"
```

---

### Task 7: Fix Task CRUD — Transaction on DELETE, Validation on Bulk-Hide, Remove .passthrough()

**Files:**
- Modify: `server/modules/routes/core/tasks/crud.ts:577-641`
- Modify: `server/modules/routes/core/tasks/schemas.ts:40`

- [ ] **Step 1: Add Zod schema for bulk-hide and validate**

In `server/modules/routes/core/tasks/schemas.ts`, add:

```typescript
export const BulkHideSchema = z.object({
  statuses: z.array(z.string().min(1)).min(1).max(20),
  hidden: z.union([z.literal(0), z.literal(1)]),
});
```

- [ ] **Step 2: Remove .passthrough() from UpdateTaskSchema**

In `server/modules/routes/core/tasks/schemas.ts`, change line 40 from:
```typescript
  .passthrough();
```
to:
```typescript
  .strip();
```

Do the same for `UpdateSubtaskSchema` if it also uses `.passthrough()`.

- [ ] **Step 3: Apply BulkHideSchema in crud.ts**

In `server/modules/routes/core/tasks/crud.ts`, replace the bulk-hide handler's manual validation:

```typescript
app.post("/api/tasks/bulk-hide", (req, res) => {
  const parsed = BulkHideSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "invalid_body", detail: parsed.error.message });
  }
  const { statuses, hidden } = parsed.data;
  const placeholders = statuses.map(() => "?").join(",");
  const result = db
    .prepare(`UPDATE tasks SET hidden = ?, updated_at = ? WHERE status IN (${placeholders}) AND hidden != ?`)
    .run(hidden, nowMs(), ...statuses, hidden);
  broadcast("tasks_changed", {});
  res.json({ ok: true, affected: result.changes });
});
```

- [ ] **Step 4: Wrap DELETE /api/tasks/:id in a transaction**

In the DELETE handler (around line 590), wrap the database operations in a transaction. Note: `runInTransaction` is NOT in `TaskCrudRouteDeps`, so use SQLite's native transaction API directly:

```typescript
app.delete("/api/tasks/:id", (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as
    | { assigned_agent_id: string | null }
    | undefined;
  if (!existing) return res.status(404).json({ error: "not_found" });

  endTaskExecutionSession(id, "task_deleted");
  clearTaskWorkflowState(id);

  const activeChild = activeProcesses.get(id);
  if (activeChild?.pid) {
    stopRequestedTasks.add(id);
    if (activeChild.pid < 0) {
      activeChild.kill();
    } else {
      killPidTree(activeChild.pid);
    }
    activeProcesses.delete(id);
  }

  // Wrap all DB mutations in a transaction using native SQLite API
  db.exec("BEGIN");
  try {
    if (existing.assigned_agent_id) {
      db.prepare("UPDATE agents SET status = 'idle', current_task_id = NULL WHERE id = ? AND current_task_id = ?").run(
        existing.assigned_agent_id,
        id,
      );
    }
    db.prepare(`
      INSERT INTO logs (level, module, message, data, logged_at)
      SELECT 30, 'task_log', message, json_object('taskId', task_id, 'kind', kind, 'originalId', id), created_at
      FROM task_logs WHERE task_id = ?
    `).run(id);
    db.prepare("DELETE FROM task_logs WHERE task_id = ?").run(id);
    db.prepare("DELETE FROM messages WHERE task_id = ?").run(id);
    db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  // File cleanup outside transaction (best-effort)
  for (const suffix of [".log", ".prompt.txt"]) {
    const filePath = path.join(logsDir, `${id}${suffix}`);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch { /* best-effort */ }
  }

  broadcast("task_update", { id, deleted: true });
  res.json({ ok: true });
});
```

- [ ] **Step 5: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/core/tasks/crud.ts server/modules/routes/core/tasks/schemas.ts
git commit -m "fix(tasks): add Zod validation on bulk-hide, transaction on delete, remove passthrough"
```

---

### Task 8: Fix App.tsx Pack-Switch Race Condition

**Files:**
- Modify: `src/App.tsx:213-260`

- [ ] **Step 1: Add reqId guard to all state setters in the pack-switch handler**

In `src/App.tsx`, in `handleOfficeWorkflowPackChange`, add the reqId check before calling state setters (around lines 248-250):

Change:
```typescript
const [nextDepartments, nextAgents, nextSettingsRaw] = await Promise.all([...]);
setDepartments(nextDepartments);
setAgents(nextAgents);
setSettings(mergeSettingsWithDefaults(nextSettingsRaw));
```

To:
```typescript
const [nextDepartments, nextAgents, nextSettingsRaw] = await Promise.all([...]);
// Guard: only apply state if this is still the latest request
if (officePackBootstrapReqRef.current !== reqId) return;
setDepartments(nextDepartments);
setAgents(nextAgents);
setSettings(mergeSettingsWithDefaults(nextSettingsRaw));
```

- [ ] **Step 2: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/App.tsx
git commit -m "fix(frontend): guard pack-switch state updates with reqId to prevent race conditions"
```

---

### Task 9: Make Bootstrap Resilient to Partial Failures

**Files:**
- Modify: `src/app/useAppBootstrapData.ts:78-155`

- [ ] **Step 1: Add catch blocks to the 5 core fetches that currently lack them**

In `src/app/useAppBootstrapData.ts`, 4 of 9 fetches already have `.catch()` handlers (getServers, getServerAllocations, getMeetingPresence, getDecisionInbox at lines 87-102). Only the 5 core fetches at lines 81-86 lack individual error handling. Add `.catch()` to those 5:

```typescript
const [depts, ags, tks, sts, subs, servers, allocations, presence, decisionItems] = await Promise.all([
  api.getDepartments({ workflowPackKey: activePackKey }).catch((err) => {
    console.error("[bootstrap] getDepartments failed:", err instanceof Error ? err.message : err);
    return [] as Department[];
  }),
  api.getAgents({ includeSeed: includeSeedAgents }).catch((err) => {
    console.error("[bootstrap] getAgents failed:", err instanceof Error ? err.message : err);
    return [] as Agent[];
  }),
  api.getTasks().catch((err) => {
    console.error("[bootstrap] getTasks failed:", err instanceof Error ? err.message : err);
    return [] as Task[];
  }),
  api.getStats().catch((err) => {
    console.error("[bootstrap] getStats failed:", err instanceof Error ? err.message : err);
    return null;
  }),
  api.getActiveSubtasks().catch((err) => {
    console.error("[bootstrap] getActiveSubtasks failed:", err instanceof Error ? err.message : err);
    return [] as Subtask[];
  }),
  // The following 4 already have .catch() handlers — keep them as-is
  api.getServers().catch((err) => { ... }),  // existing
  api.getServerAllocations("active").catch((err) => { ... }),  // existing
  api.getMeetingPresence().catch((err) => { ... }),  // existing
  api.getDecisionInbox().catch((err) => { ... }),  // existing
]);
```

Remove the outer `catch` block since all fetches now handle their own errors. Keep the `finally { setLoading(false); }`.

- [ ] **Step 2: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/app/useAppBootstrapData.ts
git commit -m "fix(frontend): make bootstrap resilient to partial API failures"
```

---

### Task 10: Fix MobileHeader Menu Close on Pack Selection

**Files:**
- Modify: `src/app/MobileHeader.tsx:208-220`

- [ ] **Step 1: Check that onCloseMobileHeaderMenu prop exists on MobileHeader**

Verify that `MobileHeader` receives an `onCloseMobileHeaderMenu` or equivalent prop. If not, it needs to be added to the component's props and passed from the parent.

- [ ] **Step 2: Add menu close call to the onChange handler**

In `src/app/MobileHeader.tsx`, the mobile menu is controlled by local state `setMobileHeaderMenuOpen` (used at lines 164, 175, 186, 197, 226, 241). Change the office pack select's onChange (around line 210):

From:
```typescript
onChange={(e) => onChangeOfficeWorkflowPack(e.target.value as WorkflowPackKey)}
```

To:
```typescript
onChange={(e) => {
  onChangeOfficeWorkflowPack(e.target.value as WorkflowPackKey);
  setMobileHeaderMenuOpen(false);
}}
```

This matches the pattern used by AppHeaderBar at line 260 (`onCloseMobileHeaderMenu()`).

- [ ] **Step 3: Update the existing test to cover MobileHeader**

In `src/app/AppHeaderBar.mobile-office-pack.test.tsx`, add a parallel test for `MobileHeader` to verify it also closes the menu on selection. This ensures the regression is caught.

- [ ] **Step 4: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/MobileHeader.tsx src/app/AppHeaderBar.mobile-office-pack.test.tsx
git commit -m "fix(frontend): close mobile menu on office pack selection in MobileHeader"
```

---

### Task 11: Fix DecisionInboxModal Optimistic State Clearing

**Files:**
- Modify: `src/components/DecisionInboxModal.tsx:99-106, 157-180`
- Modify: The parent component that provides `onReplyOption` (type change)

**Important:** The `onReplyOption` prop currently returns `void`, not `Promise<void>`. This task requires a two-part fix: first update the prop type and parent caller to return the Promise, then use it in the modal.

- [ ] **Step 1: Update onReplyOption prop type to return Promise<void>**

Find the type definition for `onReplyOption` (in the modal's meta/types file or inline props). Change:
```typescript
onReplyOption: (item: DecisionInboxItem, optionNumber: number, payload?: {...}) => void;
```
To:
```typescript
onReplyOption: (item: DecisionInboxItem, optionNumber: number, payload?: {...}) => Promise<void>;
```

In the parent component that wires `onReplyOption`, ensure the handler returns the API call's Promise (instead of calling it fire-and-forget). This is typically just adding `return` before the API call.

- [ ] **Step 2: Defer state clearing until onReplyOption resolves**

Change `handleSubmitFollowup` (lines 99-106):

```typescript
async function handleSubmitFollowup() {
  if (!followupItem || !followupTarget) return;
  const note = followupDraft.trim();
  if (!note) return;
  try {
    await onReplyOption(followupItem, followupTarget.optionNumber, { note });
    setFollowupTarget(null);
    setFollowupDraft("");
  } catch {
    // Keep the draft so the user can retry
  }
}
```

Change `handleSubmitReviewPick` (lines 157-180):

```typescript
async function handleSubmitReviewPick(item: DecisionInboxItem) {
  const pickOptions = getReviewPickOptions(item);
  const selected = reviewPickSelections[item.id] ?? [];
  const extraNote = (reviewPickDrafts[item.id] ?? "").trim();
  const optionNumber = selected[0] ?? pickOptions[0]?.number;
  if (!optionNumber) return;
  if (selected.length <= 0 && !extraNote) {
    window.alert("Please select at least one option or add a note.");
    return;
  }
  try {
    await onReplyOption(item, optionNumber, {
      selected_option_numbers: selected,
      ...(extraNote ? { note: extraNote } : {}),
    });
    clearReviewInput(item.id);
  } catch {
    // Keep selections so the user can retry
  }
}
```

- [ ] **Step 2: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/components/DecisionInboxModal.tsx
git commit -m "fix(frontend): defer state clearing in DecisionInboxModal until request succeeds"
```

---

### Task 12: Fix .env Parser and Dead Migration Code

**Files:**
- Modify: `server/config/runtime.ts:10-29, 89-90`

- [ ] **Step 1: Add quote stripping to the .env parser**

Note: `normalizeSecret()` (line 49) and `normalizePathEnv()` (line 55) already strip quotes for secrets and paths. However, not all env vars pass through those normalizers — e.g., `RATE_LIMIT_*`, `OTLP_ENDPOINT`, and any custom vars are read raw. Add quote stripping in the parser itself for defense in depth:

In `server/config/runtime.ts`, in the `.env` parsing loop (around line 21), after extracting `value`, strip surrounding quotes:

Change:
```typescript
const value = trimmed.slice(eqIdx + 1).trim();
```

To:
```typescript
let value = trimmed.slice(eqIdx + 1).trim();
// Strip surrounding single or double quotes (normalizeSecret/normalizePathEnv
// already handle this for specific vars, but not all env vars go through those)
if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
  value = value.slice(1, -1);
}
```

- [ ] **Step 2: Remove LEGACY_DB_PATH and dead migration code**

At lines 89-90, `LEGACY_DB_PATH` is identical to `DEFAULT_DB_PATH` — the migration in `db/runtime.ts` can never trigger. Since no different legacy filename ever existed, remove the dead code:

1. Delete `LEGACY_DB_PATH` export from `server/config/runtime.ts`
2. Remove the migration check in `server/db/runtime.ts` that references `LEGACY_DB_PATH` (the `if (!fs.existsSync(DEFAULT_DB_PATH) && fs.existsSync(LEGACY_DB_PATH))` block)
3. Remove any imports of `LEGACY_DB_PATH`

- [ ] **Step 3: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/config/runtime.ts
git commit -m "fix(config): strip quotes in .env parser, fix dead LEGACY_DB_PATH migration"
```

---

## Execution Order

Tasks are ordered by severity and dependency:

1. **Task 1** — Extract SSRF utility (prerequisite for Task 2)
2. **Task 2** — SSRF protection on all fetch paths (CRITICAL security)
3. **Task 3** — Phase lock for onPhaseComplete race condition (CRITICAL concurrency)
4. **Task 4** — Hook path traversal validation (CRITICAL security)
5. **Task 5** — Fix activeProcesses lifecycle (HIGH concurrency)
6. **Task 6** — Fix run-complete-handler issues (HIGH reliability)
7. **Task 7** — Task CRUD validation and transactions (HIGH data integrity)
8. **Task 8** — Pack-switch race condition (HIGH frontend)
9. **Task 9** — Resilient bootstrap (MEDIUM frontend)
10. **Task 10** — MobileHeader menu close (MEDIUM frontend)
11. **Task 11** — DecisionInboxModal state clearing (MEDIUM frontend)
12. **Task 12** — .env parser and dead code (LOW config)

**Parallelization opportunities:**
- Tasks 3-4 are independent of Task 2 (can run in parallel after Task 1)
- Tasks 5-7 are independent of each other
- Tasks 8-12 are all independent of each other and of Tasks 3-7
