# Comprehensive Test Coverage Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close all critical test coverage gaps — connector phase execution, task lifecycle operations, untested API routes, frontend components, and concurrency safety.

**Architecture:** Six phases, ordered by risk. Phase 1 covers the graph-runner's untested connector execution path. Phase 2 adds E2E tests for task stop/resume/reset. Phase 3 covers untested API routes with unit tests. Phase 4 adds frontend component tests. Phase 5 validates concurrency/transaction safety. Phase 6 covers pack loader edge cases. Each phase produces independently runnable, committed tests.

**Tech Stack:** Vitest (unit), Playwright (E2E), TypeScript, Express, Supertest, SQLite (in-memory), vi.fn() mocks

---

## File Map

### Phase 1: Connector Phase Execution (Graph Runner)
- Create: `server/test/orchestration/graph-runner-connector.test.ts`
- Reference: `server/modules/workflow/orchestration/graph-runner.ts:922-998`

### Phase 2: Task Lifecycle E2E (Stop/Resume/Reset)
- Create: `tests/e2e/flows/13-task-operations.spec.ts`
- Reference: `server/modules/routes/core/tasks/execution-control.ts`
- Reference: `server/modules/routes/core/tasks/phase-approval.ts`

### Phase 3: Untested API Routes (Unit Tests)
- Create: `server/test/routes/core/tasks/execution-control.test.ts`
- Create: `server/test/routes/core/tasks/bulk-hide.test.ts`
- Create: `server/test/routes/core/projects/path-operations.test.ts`
- Create: `server/test/routes/ops/mcp-servers.test.ts`
- Create: `server/test/routes/docs/knowledge-providers.test.ts`
- Create: `server/test/routes/collab/messenger.test.ts`

### Phase 4: Frontend Component Tests
- Create: `src/components/mission-control/__tests__/MissionControl.test.tsx`
- Create: `src/components/task-board/__tests__/TaskBoard.test.tsx`
- Create: `src/components/settings/__tests__/SettingsPanel.test.tsx`
- Create: `src/components/agent-manager/__tests__/AgentManager.test.tsx`

### Phase 5: Concurrency & Transaction Safety
- Create: `server/test/orchestration/graph-runner-concurrency.test.ts`
- Create: `server/test/orchestration/graph-runner-transaction.test.ts`

### Phase 6: Pack Loader Robustness
- Create: `server/test/packs/pack-loader-edge-cases.test.ts`

---

## Phase 1: Connector Phase Execution Tests

### Task 1: Connector Phase — Happy Path

**Files:**
- Create: `server/test/orchestration/graph-runner-connector.test.ts`
- Reference: `server/modules/workflow/orchestration/graph-runner.ts:922-998`
- Reference: `server/test/orchestration/graph-runner-node-exec.test.ts` (mock pattern)

- [ ] **Step 1: Write the failing test for successful connector execution**

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildGraph } from "../../../server/modules/workflow/orchestration/graph-builder.ts";
import type { Phase, LoadedPack } from "../../../server/packs/pack-schema.ts";
import type { ConnectorRegistry } from "../../../server/connectors/connector-interface.ts";

function makePhase(
  id: string,
  inputs: { name: string; from: string }[] = [],
  outputs: { name: string; path?: string; type?: "json" | "markdown" }[] = [],
  overrides: Partial<Phase> = {},
): Phase {
  return {
    id,
    title: id,
    department: "development",
    inputs,
    outputs,
    ...overrides,
  } as Phase;
}

function makePack(phases: Phase[], key = "test_pack"): LoadedPack {
  const graph = buildGraph(key, phases);
  return {
    key,
    source: "built-in" as const,
    definition: { key, version: "1.0", title: key, phases },
    graph,
    guidanceCache: new Map(),
  } as LoadedPack;
}

function createMockDb() {
  const _subtasks: Record<string, unknown>[] = [];
  return {
    _subtasks,
    exec(sql: string) {
      // transaction support
    },
    run(sql: string, ...params: unknown[]) {
      if (sql.includes("INSERT INTO subtasks")) {
        _subtasks.push({ sql, params, status: "pending" });
      }
      if (sql.includes("UPDATE subtasks")) {
        const sub = _subtasks.find((s) => String(s.params).includes(String(params[params.length - 1])));
        if (sub) sub.status = params[0] ?? "done";
      }
      return { changes: 1 };
    },
    get(sql: string, ...params: unknown[]) {
      if (sql.includes("SELECT") && sql.includes("subtasks")) {
        const phaseId = params[params.length - 1];
        return { id: `sub-${phaseId}`, task_id: "task-1", title: `[pipeline:${phaseId}]`, status: "pending" };
      }
      return null;
    },
    all(sql: string) {
      if (sql.includes("subtasks")) return _subtasks;
      return [];
    },
  };
}

describe("graph-runner connector phase execution", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "gr-connector-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("executes connector phase with server capability_mode", async () => {
    const phases = [
      makePhase("prepare", [], [{ name: "prompt", path: "output/prepare/prompt.txt", type: "markdown" }]),
      makePhase(
        "generate",
        [{ name: "prompt", from: "prepare.prompt" }],
        [{ name: "image", path: "output/generate/image.png" }],
        { capability: "text2img", capability_mode: "server" },
      ),
    ];
    const pack = makePack(phases);

    // Write the input artifact that the connector phase reads
    mkdirSync(join(tmpDir, "output", "prepare"), { recursive: true });
    writeFileSync(join(tmpDir, "output", "prepare", "prompt.txt"), "a red fox in a forest");

    const mockConnectorRegistry: ConnectorRegistry = {
      getBinding: vi.fn().mockReturnValue({ connectorKey: "comfyui", config: {} }),
      executeCapability: vi.fn().mockResolvedValue({
        success: true,
        outputs: { image: Buffer.from("fake-png") },
      }),
    } as unknown as ConnectorRegistry;

    // Import GraphRunner dynamically to inject mock
    const { GraphRunner } = await import(
      "../../../server/modules/workflow/orchestration/graph-runner.ts"
    );
    const runner = new GraphRunner({ connectorRegistry: mockConnectorRegistry });
    const broadcast = vi.fn();
    runner.setBroadcast(broadcast);

    const db = createMockDb();

    // Seed subtasks first
    await runner.seedSubtasks(db, "task-1", pack, {});

    // Mark "prepare" as done to unblock "generate"
    db.get = vi.fn().mockImplementation((sql: string, ...params: unknown[]) => {
      const pid = params[params.length - 1];
      if (String(pid) === "generate") {
        return { id: "sub-generate", task_id: "task-1", title: "[pipeline:generate]", status: "pending" };
      }
      if (String(pid) === "prepare") {
        return { id: "sub-prepare", task_id: "task-1", title: "[pipeline:prepare]", status: "done" };
      }
      return null;
    });

    const result = await runner.onPhaseComplete(db, "task-1", "prepare", pack, tmpDir);

    expect(mockConnectorRegistry.executeCapability).toHaveBeenCalledWith(
      "text2img",
      expect.objectContaining({ prompt: expect.any(String) }),
    );
    expect(result).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: FAIL — GraphRunner constructor or executeConnectorPhase not matching mock setup

- [ ] **Step 3: Adjust mocks to match actual GraphRunner constructor signature**

Read `server/modules/workflow/orchestration/graph-runner.ts` lines 80-120 to see the actual constructor, then adjust the `new GraphRunner(...)` call and mock DB to match the real interface. The mock DB needs to handle the exact SQL queries the runner uses.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/test/orchestration/graph-runner-connector.test.ts
git commit -m "test: connector phase happy path in graph-runner"
```

---

### Task 2: Connector Phase — Error Handling

**Files:**
- Modify: `server/test/orchestration/graph-runner-connector.test.ts`

- [ ] **Step 1: Write failing test for connector failure**

```typescript
it("handles connector execution failure gracefully", async () => {
  const phases = [
    makePhase("prepare", [], [{ name: "prompt", path: "output/prepare/prompt.txt", type: "markdown" }]),
    makePhase(
      "generate",
      [{ name: "prompt", from: "prepare.prompt" }],
      [{ name: "image", path: "output/generate/image.png" }],
      { capability: "text2img", capability_mode: "server" },
    ),
  ];
  const pack = makePack(phases);

  mkdirSync(join(tmpDir, "output", "prepare"), { recursive: true });
  writeFileSync(join(tmpDir, "output", "prepare", "prompt.txt"), "a red fox");

  const mockConnectorRegistry: ConnectorRegistry = {
    getBinding: vi.fn().mockReturnValue({ connectorKey: "comfyui", config: {} }),
    executeCapability: vi.fn().mockResolvedValue({
      success: false,
      error: "ComfyUI server unreachable",
    }),
  } as unknown as ConnectorRegistry;

  const { GraphRunner } = await import(
    "../../../server/modules/workflow/orchestration/graph-runner.ts"
  );
  const runner = new GraphRunner({ connectorRegistry: mockConnectorRegistry });
  const db = createMockDb();

  await runner.seedSubtasks(db, "task-1", pack, {});

  // Simulate prepare complete
  db.get = vi.fn().mockImplementation((_sql: string, ...params: unknown[]) => {
    const pid = params[params.length - 1];
    if (String(pid) === "generate") {
      return { id: "sub-generate", task_id: "task-1", title: "[pipeline:generate]", status: "pending" };
    }
    return { id: `sub-${pid}`, task_id: "task-1", title: `[pipeline:${pid}]`, status: "done" };
  });

  const result = await runner.onPhaseComplete(db, "task-1", "prepare", pack, tmpDir);

  // Phase should NOT be marked done — should remain pending or error
  expect(mockConnectorRegistry.executeCapability).toHaveBeenCalled();
  // The subtask status should reflect failure
  expect(result).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: FAIL

- [ ] **Step 3: Adjust assertions to match actual error behavior**

Read `graph-runner.ts:960-998` to check what happens when `executeCapability` returns `{ success: false }`. Adjust assertions accordingly.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: PASS

- [ ] **Step 5: Write test for missing connector binding**

```typescript
it("skips execution when no connector binding exists for capability", async () => {
  const phases = [
    makePhase(
      "generate",
      [],
      [{ name: "image", path: "output/generate/image.png" }],
      { capability: "text2img", capability_mode: "server" },
    ),
  ];
  const pack = makePack(phases);

  const mockConnectorRegistry: ConnectorRegistry = {
    getBinding: vi.fn().mockReturnValue(null), // No binding configured
    executeCapability: vi.fn(),
  } as unknown as ConnectorRegistry;

  const { GraphRunner } = await import(
    "../../../server/modules/workflow/orchestration/graph-runner.ts"
  );
  const runner = new GraphRunner({ connectorRegistry: mockConnectorRegistry });
  const db = createMockDb();

  await runner.seedSubtasks(db, "task-1", pack, {});
  const result = await runner.onPhaseComplete(db, "task-1", "generate", pack, tmpDir);

  expect(mockConnectorRegistry.executeCapability).not.toHaveBeenCalled();
});
```

- [ ] **Step 6: Run test to verify it fails, then adjust**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Adjust mock setup and assertions to match actual behavior.

- [ ] **Step 7: Run all connector tests together**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: All 3 tests PASS

- [ ] **Step 8: Commit**

```bash
git add server/test/orchestration/graph-runner-connector.test.ts
git commit -m "test: connector phase error handling and missing binding"
```

---

### Task 3: Connector Phase — Input Artifact Resolution

**Files:**
- Modify: `server/test/orchestration/graph-runner-connector.test.ts`

- [ ] **Step 1: Write test for missing input artifact**

```typescript
it("fails gracefully when input artifact file is missing", async () => {
  const phases = [
    makePhase("prepare", [], [{ name: "prompt", path: "output/prepare/prompt.txt", type: "markdown" }]),
    makePhase(
      "generate",
      [{ name: "prompt", from: "prepare.prompt" }],
      [{ name: "image", path: "output/generate/image.png" }],
      { capability: "text2img", capability_mode: "server" },
    ),
  ];
  const pack = makePack(phases);

  // Intentionally do NOT create output/prepare/prompt.txt

  const mockConnectorRegistry: ConnectorRegistry = {
    getBinding: vi.fn().mockReturnValue({ connectorKey: "comfyui", config: {} }),
    executeCapability: vi.fn(),
  } as unknown as ConnectorRegistry;

  const { GraphRunner } = await import(
    "../../../server/modules/workflow/orchestration/graph-runner.ts"
  );
  const runner = new GraphRunner({ connectorRegistry: mockConnectorRegistry });
  const db = createMockDb();

  await runner.seedSubtasks(db, "task-1", pack, {});

  db.get = vi.fn().mockImplementation((_sql: string, ...params: unknown[]) => {
    const pid = params[params.length - 1];
    return { id: `sub-${pid}`, task_id: "task-1", title: `[pipeline:${pid}]`, status: pid === "prepare" ? "done" : "pending" };
  });

  const result = await runner.onPhaseComplete(db, "task-1", "prepare", pack, tmpDir);

  // Connector should not be called if artifacts can't be resolved
  expect(mockConnectorRegistry.executeCapability).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: FAIL

- [ ] **Step 3: Adjust to match actual error handling path**

Read `graph-runner.ts:930-945` for artifact resolution logic. Adjust test expectations.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-connector.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/test/orchestration/graph-runner-connector.test.ts
git commit -m "test: connector phase input artifact resolution failure"
```

---

## Phase 2: Task Lifecycle E2E Tests

### Task 4: Task Stop/Resume E2E

**Files:**
- Create: `tests/e2e/flows/13-task-operations.spec.ts`
- Reference: `tests/e2e/fixtures/company-setup.ts`
- Reference: `server/modules/routes/core/tasks/execution-control.ts:209,467`

- [ ] **Step 1: Write the E2E test file with task stop test**

```typescript
import { test, expect } from "../fixtures/company-setup";

test.describe("Task Operations — Stop / Resume / Bulk-Hide", () => {
  let taskId: string;

  test("stop a running task", async ({ request, csrfToken, teamLeader, project }) => {
    // Create a task
    const createRes = await request.post("/api/tasks", {
      headers: { "x-csrf-token": csrfToken },
      data: {
        title: "E2E stop test task",
        description: "Task to test stop functionality",
        assigned_to: teamLeader,
        project_id: project,
        status: "in_progress",
      },
    });
    expect(createRes.ok()).toBeTruthy();
    const createBody = await createRes.json();
    taskId = createBody.id ?? createBody.entity?.id;
    expect(taskId).toBeTruthy();

    // Stop the task
    const stopRes = await request.post(`/api/tasks/${taskId}/stop`, {
      headers: { "x-csrf-token": csrfToken },
      data: { mode: "cancel" },
    });
    expect(stopRes.ok()).toBeTruthy();
    const stopBody = await stopRes.json();
    expect(stopBody.ok).toBe(true);

    // Verify task status changed
    const getRes = await request.get(`/api/tasks/${taskId}`);
    expect(getRes.ok()).toBeTruthy();
    const task = await getRes.json();
    const status = task.status ?? task.entity?.status;
    expect(["cancelled", "pending", "planned"]).toContain(status);
  });

  test("resume a stopped task", async ({ request, csrfToken, teamLeader, project }) => {
    // Create and stop a task first
    const createRes = await request.post("/api/tasks", {
      headers: { "x-csrf-token": csrfToken },
      data: {
        title: "E2E resume test task",
        description: "Task to test resume",
        assigned_to: teamLeader,
        project_id: project,
        status: "in_progress",
      },
    });
    expect(createRes.ok()).toBeTruthy();
    const body = await createRes.json();
    const id = body.id ?? body.entity?.id;

    await request.post(`/api/tasks/${id}/stop`, {
      headers: { "x-csrf-token": csrfToken },
      data: { mode: "cancel" },
    });

    // Resume the task
    const resumeRes = await request.post(`/api/tasks/${id}/resume`, {
      headers: { "x-csrf-token": csrfToken },
      data: {},
    });
    expect(resumeRes.ok()).toBeTruthy();
    const resumeBody = await resumeRes.json();
    expect(resumeBody.ok).toBe(true);

    // Verify status is resumable
    const getRes = await request.get(`/api/tasks/${id}`);
    const task = await getRes.json();
    const status = task.status ?? task.entity?.status;
    expect(["planned", "inbox", "in_progress"]).toContain(status);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:e2e -- tests/e2e/flows/13-task-operations.spec.ts`
Expected: FAIL — need to check exact API response shape and adjust

- [ ] **Step 3: Adjust response assertions to match actual API**

Read `execution-control.ts:209-280` for exact response shape from `/stop` and adjust the `stopBody` assertions. Read `execution-control.ts:467-530` for `/resume` response.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:e2e -- tests/e2e/flows/13-task-operations.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/flows/13-task-operations.spec.ts
git commit -m "test(e2e): task stop and resume operations"
```

---

### Task 5: Bulk Hide & Phase Reset E2E

**Files:**
- Modify: `tests/e2e/flows/13-task-operations.spec.ts`
- Reference: `server/modules/routes/core/tasks/crud.ts:646`
- Reference: `server/modules/routes/core/tasks/phase-approval.ts:207,252`

- [ ] **Step 1: Add bulk-hide test**

```typescript
test("bulk-hide tasks by status", async ({ request, csrfToken, teamLeader, project }) => {
  // Create two tasks with status "done"
  for (const title of ["bulk-hide-1", "bulk-hide-2"]) {
    const res = await request.post("/api/tasks", {
      headers: { "x-csrf-token": csrfToken },
      data: {
        title,
        description: "For bulk hide test",
        assigned_to: teamLeader,
        project_id: project,
        status: "done",
      },
    });
    expect(res.ok()).toBeTruthy();
  }

  // Bulk hide all "done" tasks
  const hideRes = await request.post("/api/tasks/bulk-hide", {
    headers: { "x-csrf-token": csrfToken },
    data: { statuses: ["done"], hidden: 1 },
  });
  expect(hideRes.ok()).toBeTruthy();
  const hideBody = await hideRes.json();
  expect(hideBody.ok).toBe(true);
  expect(hideBody.affected).toBeGreaterThanOrEqual(2);

  // Unhide them
  const unhideRes = await request.post("/api/tasks/bulk-hide", {
    headers: { "x-csrf-token": csrfToken },
    data: { statuses: ["done"], hidden: 0 },
  });
  expect(unhideRes.ok()).toBeTruthy();
  const unhideBody = await unhideRes.json();
  expect(unhideBody.affected).toBeGreaterThanOrEqual(2);
});
```

- [ ] **Step 2: Add phase reset test**

```typescript
test("reset a single phase to pending", async ({ request, csrfToken, teamLeader, project }) => {
  // Create a task with a workflow pack that has phases
  const createRes = await request.post("/api/tasks", {
    headers: { "x-csrf-token": csrfToken },
    data: {
      title: "Phase reset test",
      description: "Test phase reset API",
      assigned_to: teamLeader,
      project_id: project,
      workflow_pack: "development",
    },
  });
  expect(createRes.ok()).toBeTruthy();
  const body = await createRes.json();
  const taskId = body.id ?? body.entity?.id;

  // Get subtasks to find a phase ID
  const subsRes = await request.get(`/api/tasks/${taskId}/subtasks`);
  expect(subsRes.ok()).toBeTruthy();
  const subs = await subsRes.json();
  const subtasks = Array.isArray(subs) ? subs : subs.entity ?? [];

  // Skip if no pipeline subtasks exist
  const pipelinePhase = subtasks.find((s: { title: string }) => s.title.startsWith("[pipeline:"));
  if (!pipelinePhase) {
    test.skip(true, "No pipeline phases found — skip phase reset test");
    return;
  }

  const phaseId = pipelinePhase.title.replace("[pipeline:", "").replace("]", "");

  // Reset the phase
  const resetRes = await request.post(`/api/core/tasks/${taskId}/phases/${phaseId}/reset`, {
    headers: { "x-csrf-token": csrfToken },
  });
  expect(resetRes.ok()).toBeTruthy();
  const resetBody = await resetRes.json();
  expect(resetBody.reset).toBe(true);
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm test:e2e -- tests/e2e/flows/13-task-operations.spec.ts`
Expected: FAIL — adjust response shapes

- [ ] **Step 4: Adjust assertions to match actual API response**

Read `crud.ts:646-680` for bulk-hide response. Read `phase-approval.ts:207-250` for phase reset response. Adjust field names.

- [ ] **Step 5: Run and verify all pass**

Run: `pnpm test:e2e -- tests/e2e/flows/13-task-operations.spec.ts`
Expected: All 4 tests PASS

- [ ] **Step 6: Commit**

```bash
git add tests/e2e/flows/13-task-operations.spec.ts
git commit -m "test(e2e): bulk-hide and phase reset operations"
```

---

## Phase 3: Untested API Route Unit Tests

### Task 6: Execution Control Route Tests (Stop/Resume/Inject)

**Files:**
- Create: `server/test/routes/core/tasks/execution-control.test.ts`
- Reference: `server/modules/routes/core/tasks/execution-control.ts`

- [ ] **Step 1: Write failing test for POST /api/tasks/:id/stop**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { DatabaseSync } from "node:sqlite";

describe("execution-control routes", () => {
  let app: express.Express;
  let db: DatabaseSync;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    db = new DatabaseSync(":memory:");

    // Create minimal schema
    db.exec(`
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        title TEXT,
        status TEXT DEFAULT 'planned',
        assigned_to TEXT,
        project_id TEXT,
        hidden INTEGER DEFAULT 0
      );
      CREATE TABLE subtasks (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        title TEXT,
        status TEXT DEFAULT 'pending'
      );
      CREATE TABLE agents (
        id TEXT PRIMARY KEY,
        name TEXT,
        role TEXT,
        department_id TEXT,
        cli_provider TEXT DEFAULT 'claude'
      );
    `);

    // Import and register routes — adjust path based on actual export
    // This step requires reading the actual route registration pattern
  });

  it("POST /api/tasks/:id/stop returns ok for existing task", async () => {
    db.exec(`INSERT INTO tasks (id, title, status) VALUES ('t1', 'Test', 'in_progress')`);

    const res = await request(app)
      .post("/api/tasks/t1/stop")
      .send({ mode: "cancel" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("POST /api/tasks/:id/stop returns 404 for missing task", async () => {
    const res = await request(app)
      .post("/api/tasks/nonexistent/stop")
      .send({ mode: "cancel" });

    expect(res.status).toBe(404);
  });

  it("POST /api/tasks/:id/resume returns ok for stopped task", async () => {
    db.exec(`INSERT INTO tasks (id, title, status) VALUES ('t2', 'Test', 'cancelled')`);

    const res = await request(app)
      .post("/api/tasks/t2/resume")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("POST /api/tasks/:id/inject validates required fields", async () => {
    db.exec(`INSERT INTO tasks (id, title, status) VALUES ('t3', 'Test', 'pending')`);

    const res = await request(app)
      .post("/api/tasks/t3/inject")
      .send({}); // Missing prompt, session_id, interrupt_token

    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/routes/core/tasks/execution-control.test.ts`
Expected: FAIL — route registration needs actual wiring

- [ ] **Step 3: Read the route registration pattern and wire up correctly**

Read `server/modules/routes/core/tasks/execution-control.ts` lines 1-30 to see how routes are exported and registered. Adjust the `beforeEach` to import and register them correctly (matching the pattern used in existing route tests like `server/test/routes/ops/workflow-packs-routes.test.ts`).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/routes/core/tasks/execution-control.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/test/routes/core/tasks/execution-control.test.ts
git commit -m "test: execution control routes (stop/resume/inject)"
```

---

### Task 7: Bulk-Hide Route Unit Test

**Files:**
- Create: `server/test/routes/core/tasks/bulk-hide.test.ts`
- Reference: `server/modules/routes/core/tasks/crud.ts:646`

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { DatabaseSync } from "node:sqlite";

describe("POST /api/tasks/bulk-hide", () => {
  let app: express.Express;
  let db: DatabaseSync;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY, title TEXT, status TEXT, hidden INTEGER DEFAULT 0
      );
      INSERT INTO tasks VALUES ('t1', 'Done task 1', 'done', 0);
      INSERT INTO tasks VALUES ('t2', 'Done task 2', 'done', 0);
      INSERT INTO tasks VALUES ('t3', 'Active task', 'in_progress', 0);
    `);
    // Wire up routes — adjust import based on actual export pattern
  });

  it("hides tasks matching given statuses", async () => {
    const res = await request(app)
      .post("/api/tasks/bulk-hide")
      .send({ statuses: ["done"], hidden: 1 });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.affected).toBe(2);

    // Verify in-progress task was not hidden
    const row = db.prepare("SELECT hidden FROM tasks WHERE id = 't3'").get() as { hidden: number };
    expect(row.hidden).toBe(0);
  });

  it("rejects empty statuses array", async () => {
    const res = await request(app)
      .post("/api/tasks/bulk-hide")
      .send({ statuses: [], hidden: 1 });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("rejects invalid hidden value", async () => {
    const res = await request(app)
      .post("/api/tasks/bulk-hide")
      .send({ statuses: ["done"], hidden: 5 });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
```

- [ ] **Step 2: Run test, adjust route wiring, verify pass**

Run: `pnpm test:api -- server/test/routes/core/tasks/bulk-hide.test.ts`

- [ ] **Step 3: Commit**

```bash
git add server/test/routes/core/tasks/bulk-hide.test.ts
git commit -m "test: bulk-hide route validation and execution"
```

---

### Task 8: Project Path Operations Route Tests

**Files:**
- Create: `server/test/routes/core/projects/path-operations.test.ts`
- Reference: `server/modules/routes/core/` (search for `path-check`, `path-browse`, `path-mkdir`)

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

describe("project path operations", () => {
  let app: express.Express;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Wire routes — read actual registration
  });

  it("GET /api/projects/path-check validates an existing path", async () => {
    const res = await request(app)
      .get("/api/projects/path-check")
      .query({ path: "/tmp" });

    expect(res.status).toBe(200);
    expect(res.body.exists).toBe(true);
  });

  it("GET /api/projects/path-check returns false for nonexistent path", async () => {
    const res = await request(app)
      .get("/api/projects/path-check")
      .query({ path: "/nonexistent/path/xyz" });

    expect(res.status).toBe(200);
    expect(res.body.exists).toBe(false);
  });

  it("GET /api/projects/path-browse lists directory contents", async () => {
    const res = await request(app)
      .get("/api/projects/path-browse")
      .query({ path: "/tmp" });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.entries ?? res.body)).toBe(true);
  });

  it("GET /api/projects/path-browse rejects path traversal", async () => {
    const res = await request(app)
      .get("/api/projects/path-browse")
      .query({ path: "/tmp/../../etc/passwd" });

    // Should either sanitize or reject
    expect(res.status).toBeLessThan(500);
  });
});
```

- [ ] **Step 2: Read actual route file, wire up, adjust assertions**

Search `server/modules/routes/core/` for the file containing path-check and path-browse routes. Read it to understand the handler signature and registration.

- [ ] **Step 3: Run and verify**

Run: `pnpm test:api -- server/test/routes/core/projects/path-operations.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/core/projects/path-operations.test.ts
git commit -m "test: project path-check and path-browse routes"
```

---

### Task 9: MCP Server Routes Tests

**Files:**
- Create: `server/test/routes/ops/mcp-servers.test.ts`
- Reference: `server/modules/routes/ops/` (search for `mcp-servers`)

- [ ] **Step 1: Write failing tests for MCP CRUD routes**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

describe("MCP server routes", () => {
  let app: express.Express;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Wire MCP routes with mock MCP manager
  });

  it("GET /api/ops/mcp-servers returns server list", async () => {
    const res = await request(app).get("/api/ops/mcp-servers");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body) || Array.isArray(res.body.servers)).toBe(true);
  });

  it("POST /api/ops/mcp-servers validates required fields", async () => {
    const res = await request(app)
      .post("/api/ops/mcp-servers")
      .send({}); // Missing name, transport, etc.

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("POST /api/ops/mcp-servers creates a server config", async () => {
    const res = await request(app)
      .post("/api/ops/mcp-servers")
      .send({
        name: "test-mcp",
        transport: "stdio",
        command: "echo",
        args: ["hello"],
      });

    expect(res.status).toBeLessThan(300);
  });

  it("DELETE /api/ops/mcp-servers/:id removes server", async () => {
    // Create first, then delete
    const createRes = await request(app)
      .post("/api/ops/mcp-servers")
      .send({ name: "to-delete", transport: "stdio", command: "echo", args: [] });

    const id = createRes.body.id ?? "to-delete";

    const deleteRes = await request(app).delete(`/api/ops/mcp-servers/${id}`);
    expect(deleteRes.status).toBeLessThan(300);
  });
});
```

- [ ] **Step 2: Read actual MCP route file, wire up with mock manager**

Search `server/modules/routes/ops/` for MCP server routes. Read the file to see how the MCP manager is injected and what fields the Zod schema requires.

- [ ] **Step 3: Run and verify**

Run: `pnpm test:api -- server/test/routes/ops/mcp-servers.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/ops/mcp-servers.test.ts
git commit -m "test: MCP server CRUD routes"
```

---

### Task 10: Knowledge Provider Routes Tests

**Files:**
- Create: `server/test/routes/docs/knowledge-providers.test.ts`
- Reference: `server/modules/routes/docs/`

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { DatabaseSync } from "node:sqlite";

describe("knowledge provider routes", () => {
  let app: express.Express;
  let db: DatabaseSync;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE docs_providers (
        id TEXT PRIMARY KEY,
        name TEXT,
        type TEXT,
        vault_path TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE docs_provider_bindings (
        id TEXT PRIMARY KEY,
        provider_id TEXT,
        agent_id TEXT
      );
    `);
    // Wire routes
  });

  it("GET /api/knowledge/docs/providers returns empty list initially", async () => {
    const res = await request(app).get("/api/knowledge/docs/providers");
    expect(res.status).toBe(200);
    const body = res.body;
    const list = Array.isArray(body) ? body : body.providers ?? [];
    expect(list).toHaveLength(0);
  });

  it("POST /api/knowledge/docs/providers creates a provider", async () => {
    const res = await request(app)
      .post("/api/knowledge/docs/providers")
      .send({ name: "Test Vault", type: "obsidian", vault_path: "/tmp/vault" });

    expect(res.status).toBeLessThan(300);
  });

  it("POST /api/knowledge/docs/providers rejects missing name", async () => {
    const res = await request(app)
      .post("/api/knowledge/docs/providers")
      .send({ type: "obsidian" });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("DELETE /api/knowledge/docs/providers/:id removes provider", async () => {
    db.exec(`INSERT INTO docs_providers (id, name, type) VALUES ('dp1', 'Vault', 'obsidian')`);

    const res = await request(app).delete("/api/knowledge/docs/providers/dp1");
    expect(res.status).toBeLessThan(300);
  });
});
```

- [ ] **Step 2: Read actual docs route file, wire up, adjust schema fields**

Read `server/modules/routes/docs/` to find the knowledge provider route file and its exact Zod schema.

- [ ] **Step 3: Run and verify**

Run: `pnpm test:api -- server/test/routes/docs/knowledge-providers.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/docs/knowledge-providers.test.ts
git commit -m "test: knowledge provider CRUD routes"
```

---

### Task 11: Messenger Routes Tests

**Files:**
- Create: `server/test/routes/collab/messenger.test.ts`
- Reference: `server/modules/routes/collab/` (search for `messenger`)

- [ ] **Step 1: Write failing tests**

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

describe("messenger routes", () => {
  let app: express.Express;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    // Wire messenger routes with mock dependencies
  });

  it("GET /api/messenger/sessions returns session list", async () => {
    const res = await request(app).get("/api/messenger/sessions");
    expect(res.status).toBe(200);
  });

  it("POST /api/messenger/send validates required fields", async () => {
    const res = await request(app)
      .post("/api/messenger/send")
      .send({}); // Missing message content

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("POST /api/messenger/send accepts valid message", async () => {
    const res = await request(app)
      .post("/api/messenger/send")
      .send({
        channel: "telegram",
        chat_id: "12345",
        text: "Hello from test",
      });

    // May fail if no telegram token configured — that's OK, we test the validation path
    expect(res.status).toBeLessThan(500);
  });
});
```

- [ ] **Step 2: Read actual messenger route file, wire up**

Search `server/modules/routes/collab/` for messenger routes. Wire with appropriate mocks.

- [ ] **Step 3: Run and verify**

Run: `pnpm test:api -- server/test/routes/collab/messenger.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/collab/messenger.test.ts
git commit -m "test: messenger route validation"
```

---

## Phase 4: Frontend Component Tests

### Task 12: MissionControl Component Test

**Files:**
- Create: `src/components/mission-control/__tests__/MissionControl.test.tsx`
- Reference: `src/components/mission-control/MissionControl.tsx`

- [ ] **Step 1: Write failing render test**

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Mock heavy child components to test MissionControl in isolation
vi.mock("../../office-view/RetroOfficeView", () => ({
  default: () => <div data-testid="mock-office-view">Office</div>,
}));
vi.mock("../../chat/ChatPanel", () => ({
  default: () => <div data-testid="mock-chat-panel">Chat</div>,
}));

import MissionControl from "../MissionControl";

describe("MissionControl", () => {
  it("renders the three-column layout", () => {
    render(<MissionControl />);

    // Left column: Agent sidebar
    expect(screen.getByTestId("mock-office-view")).toBeDefined();
    // Right column: Chat panel
    expect(screen.getByTestId("mock-chat-panel")).toBeDefined();
  });

  it("renders agent sidebar panel", () => {
    render(<MissionControl />);
    // Should show agent list area
    expect(document.querySelector("[class*=sidebar], [class*=agent]")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/mission-control/__tests__/MissionControl.test.tsx`
Expected: FAIL — need to check actual component props, context providers, imports

- [ ] **Step 3: Read MissionControl.tsx, add required providers/mocks**

Read `src/components/mission-control/MissionControl.tsx` to see what props, context providers (WebSocket, i18n, etc.) are needed. Wrap `render()` with the necessary providers.

- [ ] **Step 4: Run and verify**

Run: `pnpm test:web -- src/components/mission-control/__tests__/MissionControl.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/mission-control/__tests__/MissionControl.test.tsx
git commit -m "test: MissionControl component render test"
```

---

### Task 13: TaskBoard Component Test

**Files:**
- Create: `src/components/task-board/__tests__/TaskBoard.test.tsx`
- Reference: `src/components/task-board/TaskBoard.tsx`

- [ ] **Step 1: Write failing render test**

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Mock the graph editor and heavy children
vi.mock("../../pack-editor/GraphCanvas", () => ({
  default: () => <div data-testid="mock-graph">Graph</div>,
}));

import TaskBoard from "../TaskBoard";

describe("TaskBoard", () => {
  it("renders task list area", () => {
    render(<TaskBoard />);
    // TaskBoard should render its column layout
    expect(document.querySelector("[class*=board], [class*=task], [class*=kanban]")).toBeTruthy();
  });

  it("renders mode selector (kanban/list/graph)", () => {
    render(<TaskBoard />);
    // Look for view mode controls
    const controls = document.querySelectorAll("button, [role=tab], [class*=segment]");
    expect(controls.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test, read component, add required mocks/providers**

Run: `pnpm test:web -- src/components/task-board/__tests__/TaskBoard.test.tsx`
Read the component file to understand its dependencies and fix the test.

- [ ] **Step 3: Run and verify**

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/task-board/__tests__/TaskBoard.test.tsx
git commit -m "test: TaskBoard component render test"
```

---

### Task 14: SettingsPanel Component Test

**Files:**
- Create: `src/components/settings/__tests__/SettingsPanel.test.tsx`
- Reference: `src/components/settings/SettingsPanel.tsx`

- [ ] **Step 1: Write failing render test**

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";

// Mock all settings tab components
vi.mock("../GeneralSettingsTab", () => ({ default: () => <div data-testid="general-tab">General</div> }));
vi.mock("../ApiSettingsTab", () => ({ default: () => <div data-testid="api-tab">API</div> }));
vi.mock("../CliSettingsTab", () => ({ default: () => <div data-testid="cli-tab">CLI</div> }));

import SettingsPanel from "../SettingsPanel";

describe("SettingsPanel", () => {
  it("renders tab navigation", () => {
    render(<SettingsPanel />);
    // Should have clickable tabs
    const tabs = document.querySelectorAll("[role=tab], button, [class*=tab]");
    expect(tabs.length).toBeGreaterThanOrEqual(3); // General, API, CLI at minimum
  });

  it("shows general tab by default", () => {
    render(<SettingsPanel />);
    expect(screen.getByTestId("general-tab")).toBeDefined();
  });

  it("switches tabs on click", async () => {
    render(<SettingsPanel />);
    const user = userEvent.setup();

    // Find and click a non-default tab
    const apiTab = screen.getByText(/api/i);
    await user.click(apiTab);

    expect(screen.getByTestId("api-tab")).toBeDefined();
  });
});
```

- [ ] **Step 2: Run, read component, fix mocks/providers**

Run: `pnpm test:web -- src/components/settings/__tests__/SettingsPanel.test.tsx`

- [ ] **Step 3: Run and verify**

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/settings/__tests__/SettingsPanel.test.tsx
git commit -m "test: SettingsPanel tab navigation"
```

---

### Task 15: AgentManager Component Test

**Files:**
- Create: `src/components/agent-manager/__tests__/AgentManager.test.tsx`
- Reference: `src/components/agent-manager/AgentManager.tsx`

- [ ] **Step 1: Write failing render test**

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../../../api/api", () => ({
  fetchAgents: vi.fn().mockResolvedValue([]),
  fetchDepartments: vi.fn().mockResolvedValue([]),
}));

import AgentManager from "../AgentManager";

describe("AgentManager", () => {
  it("renders agent list area", () => {
    render(<AgentManager />);
    // Should render the roster/agent management view
    expect(document.querySelector("[class*=agent], [class*=roster], [class*=manager]")).toBeTruthy();
  });

  it("shows empty state when no agents", async () => {
    render(<AgentManager />);
    // Wait for async load
    await vi.waitFor(() => {
      const content = document.body.textContent;
      // Either shows "no agents" message or an empty table
      expect(content).toBeTruthy();
    });
  });
});
```

- [ ] **Step 2: Run, read component, fix**

Run: `pnpm test:web -- src/components/agent-manager/__tests__/AgentManager.test.tsx`

- [ ] **Step 3: Run and verify**

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/agent-manager/__tests__/AgentManager.test.tsx
git commit -m "test: AgentManager component render test"
```

---

## Phase 5: Concurrency & Transaction Safety

### Task 16: Phase Lock Concurrency Test

**Files:**
- Create: `server/test/orchestration/graph-runner-concurrency.test.ts`
- Reference: `server/modules/workflow/orchestration/graph-runner.ts:114-115,264-265`
- Reference: `server/modules/workflow/orchestration/phase-lock.ts`

- [ ] **Step 1: Read phase-lock.ts to understand the implementation**

Read `server/modules/workflow/orchestration/phase-lock.ts` to see the exact `createTaskPhaseLock` API and how it serializes.

- [ ] **Step 2: Write test for concurrent onPhaseComplete serialization**

```typescript
import { describe, it, expect, vi } from "vitest";
import { createTaskPhaseLock } from "../../../server/modules/workflow/orchestration/phase-lock.ts";

describe("phase lock concurrency", () => {
  it("serializes concurrent calls for the same taskId", async () => {
    const lock = createTaskPhaseLock();
    const order: number[] = [];

    const task1 = lock.acquire("task-1", async () => {
      await new Promise((r) => setTimeout(r, 50));
      order.push(1);
      return "first";
    });

    const task2 = lock.acquire("task-1", async () => {
      order.push(2);
      return "second";
    });

    const [r1, r2] = await Promise.all([task1, task2]);

    expect(r1).toBe("first");
    expect(r2).toBe("second");
    // Task 1 should complete before task 2 starts
    expect(order).toEqual([1, 2]);
  });

  it("allows parallel execution for different taskIds", async () => {
    const lock = createTaskPhaseLock();
    const order: string[] = [];

    const taskA = lock.acquire("task-a", async () => {
      await new Promise((r) => setTimeout(r, 30));
      order.push("a");
      return "a-done";
    });

    const taskB = lock.acquire("task-b", async () => {
      order.push("b");
      return "b-done";
    });

    await Promise.all([taskA, taskB]);

    // B should complete before A (no lock contention)
    expect(order[0]).toBe("b");
    expect(order[1]).toBe("a");
  });

  it("releases lock even when callback throws", async () => {
    const lock = createTaskPhaseLock();

    await expect(
      lock.acquire("task-1", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    // Lock should be released — next acquire should work
    const result = await lock.acquire("task-1", async () => "recovered");
    expect(result).toBe("recovered");
  });
});
```

- [ ] **Step 3: Run test**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-concurrency.test.ts`
Expected: PASS (or adjust based on actual phase-lock implementation)

- [ ] **Step 4: Commit**

```bash
git add server/test/orchestration/graph-runner-concurrency.test.ts
git commit -m "test: phase lock concurrency serialization"
```

---

### Task 17: Transaction Rollback Test

**Files:**
- Create: `server/test/orchestration/graph-runner-transaction.test.ts`
- Reference: `server/modules/workflow/orchestration/graph-runner.ts:429-565`

- [ ] **Step 1: Write test for transaction rollback on error**

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildGraph } from "../../../server/modules/workflow/orchestration/graph-builder.ts";
import type { Phase, LoadedPack } from "../../../server/packs/pack-schema.ts";

function makePhase(id: string, deps: string[] = [], overrides: Partial<Phase> = {}): Phase {
  return {
    id,
    title: id,
    department: "development",
    inputs: deps.map((d) => ({ name: d, from: `${d}.output` })),
    outputs: [{ name: "output", path: `output/${id}/result.txt`, type: "markdown" }],
    ...overrides,
  } as Phase;
}

function makePack(phases: Phase[], key = "test_pack"): LoadedPack {
  const graph = buildGraph(key, phases);
  return {
    key,
    source: "built-in" as const,
    definition: { key, version: "1.0", title: key, phases },
    graph,
    guidanceCache: new Map(),
  } as LoadedPack;
}

describe("graph-runner transaction safety", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "gr-tx-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("rolls back DB changes when downstream processing throws", async () => {
    const phases = [
      makePhase("a"),
      makePhase("b", ["a"]),
      makePhase("c", ["b"]),
    ];
    const pack = makePack(phases);

    const execLog: string[] = [];
    const db = {
      exec(sql: string) {
        execLog.push(sql.trim());
        if (sql.includes("ROLLBACK")) return; // Allow rollback
        if (sql.includes("COMMIT")) return;
        if (sql.includes("BEGIN")) return;
      },
      run: vi.fn().mockReturnValue({ changes: 1 }),
      get: vi.fn().mockImplementation((_sql: string, ...params: unknown[]) => {
        const pid = params[params.length - 1];
        return {
          id: `sub-${pid}`,
          task_id: "task-1",
          title: `[pipeline:${pid}]`,
          status: pid === "a" ? "done" : "pending",
        };
      }),
      all: vi.fn().mockReturnValue([]),
    };

    const { GraphRunner } = await import(
      "../../../server/modules/workflow/orchestration/graph-runner.ts"
    );
    const runner = new GraphRunner();

    // Force an error during downstream advancement by making db.run throw mid-transaction
    let callCount = 0;
    db.run = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount > 3) throw new Error("simulated DB error mid-transaction");
      return { changes: 1 };
    });

    try {
      await runner.onPhaseComplete(db, "task-1", "a", pack, tmpDir);
    } catch {
      // Expected to throw
    }

    // Verify ROLLBACK was called
    expect(execLog.some((sql) => sql.includes("ROLLBACK"))).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify behavior**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-transaction.test.ts`
Expected: May need adjustment based on actual transaction boundaries

- [ ] **Step 3: Adjust mock DB to match actual SQL patterns used in graph-runner**

Read `graph-runner.ts:426-565` for exact SQL statements. Adjust mock to handle them.

- [ ] **Step 4: Run and verify**

Run: `pnpm test:api -- server/test/orchestration/graph-runner-transaction.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/test/orchestration/graph-runner-transaction.test.ts
git commit -m "test: graph-runner transaction rollback safety"
```

---

## Phase 6: Pack Loader Robustness

### Task 18: Pack Loader Edge Cases

**Files:**
- Create: `server/test/packs/pack-loader-edge-cases.test.ts`
- Reference: `server/packs/pack-loader.ts`
- Reference: `server/test/packs/pack-loader.test.ts` (existing tests)

- [ ] **Step 1: Read existing pack-loader test to avoid duplication**

Read `server/test/packs/pack-loader.test.ts` to see what's already covered.

- [ ] **Step 2: Write tests for uncovered edge cases**

```typescript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("pack-loader edge cases", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "pack-loader-edge-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("handles pack.yaml with missing guidance files gracefully", async () => {
    const packDir = join(tmpDir, "test-pack");
    mkdirSync(packDir, { recursive: true });

    // Valid pack.yaml but no guidance/ directory
    writeFileSync(
      join(packDir, "pack.yaml"),
      `
key: test_pack
version: "1.0"
title: Test Pack
phases:
  - id: step1
    title: Step 1
    department: development
    guidance: guidance/step1.{lang}.md
    inputs: []
    outputs:
      - name: result
        path: output/step1/result.txt
        type: markdown
`,
    );

    // Import loader and attempt to load
    const { loadPackFromDirectory } = await import("../../../server/packs/pack-loader.ts");
    const result = await loadPackFromDirectory(packDir);

    // Should load the pack but have empty guidance cache for missing files
    expect(result).toBeDefined();
    expect(result.key).toBe("test_pack");
    expect(result.guidanceCache.get("step1.en")).toBeUndefined();
  });

  it("rejects pack.yaml with invalid YAML syntax", async () => {
    const packDir = join(tmpDir, "bad-yaml-pack");
    mkdirSync(packDir, { recursive: true });

    writeFileSync(join(packDir, "pack.yaml"), `
key: bad_pack
version: "1.0"
title: Bad Pack
phases:
  - id: step1
    title: [unclosed bracket
`);

    const { loadPackFromDirectory } = await import("../../../server/packs/pack-loader.ts");

    await expect(loadPackFromDirectory(packDir)).rejects.toThrow();
  });

  it("rejects pack.yaml with missing required fields", async () => {
    const packDir = join(tmpDir, "incomplete-pack");
    mkdirSync(packDir, { recursive: true });

    // Missing 'key' and 'phases'
    writeFileSync(join(packDir, "pack.yaml"), `
version: "1.0"
title: Incomplete Pack
`);

    const { loadPackFromDirectory } = await import("../../../server/packs/pack-loader.ts");

    await expect(loadPackFromDirectory(packDir)).rejects.toThrow();
  });

  it("loads guidance with language fallback (en when requested lang missing)", async () => {
    const packDir = join(tmpDir, "lang-fallback-pack");
    mkdirSync(join(packDir, "guidance"), { recursive: true });

    writeFileSync(
      join(packDir, "pack.yaml"),
      `
key: lang_fallback
version: "1.0"
title: Lang Fallback
phases:
  - id: step1
    title: Step 1
    department: development
    inputs: []
    outputs:
      - name: result
        path: output/step1/result.txt
        type: markdown
`,
    );

    // Only English guidance exists
    writeFileSync(join(packDir, "guidance", "step1.en.md"), "# English guidance");

    const { loadPackFromDirectory } = await import("../../../server/packs/pack-loader.ts");
    const result = await loadPackFromDirectory(packDir);

    expect(result.guidanceCache.get("step1.en")).toContain("English guidance");
    // German should fallback to undefined (no error)
    expect(result.guidanceCache.get("step1.de")).toBeUndefined();
  });
});
```

- [ ] **Step 3: Run test**

Run: `pnpm test:api -- server/test/packs/pack-loader-edge-cases.test.ts`
Expected: FAIL — adjust import path for `loadPackFromDirectory` based on actual export name

- [ ] **Step 4: Read pack-loader.ts exports, fix import and assertions**

Read `server/packs/pack-loader.ts` lines 1-30 for actual export names. Adjust.

- [ ] **Step 5: Run and verify**

Run: `pnpm test:api -- server/test/packs/pack-loader-edge-cases.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/test/packs/pack-loader-edge-cases.test.ts
git commit -m "test: pack loader edge cases (missing guidance, invalid YAML, lang fallback)"
```

---

## Summary

| Phase | Tasks | Tests Added | Coverage Area |
|-------|-------|-------------|---------------|
| 1 | 1–3 | ~5 | Connector phase execution (graph-runner) |
| 2 | 4–5 | ~6 | Task lifecycle E2E (stop/resume/reset/bulk-hide) |
| 3 | 6–11 | ~20 | Untested API routes (execution-control, bulk-hide, paths, MCP, knowledge, messenger) |
| 4 | 12–15 | ~10 | Frontend components (MissionControl, TaskBoard, Settings, AgentManager) |
| 5 | 16–17 | ~5 | Concurrency & transaction safety |
| 6 | 18 | ~4 | Pack loader robustness |
| **Total** | **18** | **~50** | |

### Execution Order

Phases are independent and can be parallelized (e.g., Phase 1 + Phase 4 in parallel). Within each phase, tasks are sequential.

### Not Covered (Deferred)

These areas are lower priority and can be addressed in a follow-up plan:
- GitHub integration routes (require OAuth mocking)
- Full messenger integration (requires Telegram/Discord API mocking)
- Office View Pixi.js interaction tests (Canvas testing is unreliable in headless)
- WebSocket reconnection E2E (requires network simulation)
- All 131 remaining frontend components without tests
- 80+ remaining untested backend routes
