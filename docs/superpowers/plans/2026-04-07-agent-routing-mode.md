# Agent Routing Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow per-task control over whether pipeline phases are executed by a single agent or routed to department-specific agents.

**Architecture:** A new `agent_routing` field on tasks (backed by a pack-level default) controls graph-runner behavior at phase transitions. In `department` mode, the run-complete-handler calls `selectAgentForDepartment()` before triggering the next phase. In `single` mode, department constraints are suppressed from the prompt.

**Tech Stack:** TypeScript, Zod 4, SQLite (ALTER TABLE migration), React 19

---

### File Map

| Action | File | Responsibility |
|--------|------|---------------|
| Modify | `server/packs/pack-schema.ts:141-153` | Add `agent_routing` to pack Zod schema |
| Modify | `server/packs/built-in/development/pack.yaml` | Add `agent_routing: department` |
| Modify | `server/packs/built-in/web-research/pack.yaml` | Add `agent_routing: department` |
| Modify | `server/packs/built-in/design-studio/pack.yaml` | Add `agent_routing: department` |
| Modify | `server/packs/built-in/video-preprod/pack.yaml` | Add `agent_routing: department` |
| Modify | `server/modules/bootstrap/schema/task-schema-migrations.ts` | Add `agent_routing` column to tasks |
| Create | `server/modules/workflow/orchestration/agent-routing.ts` | `resolveAgentRouting()` utility |
| Create | `server/test/workflow/orchestration/agent-routing.test.ts` | Tests for routing resolution |
| Modify | `server/modules/routes/core/tasks/schemas.ts:4-21` | Add `agent_routing` to CreateTaskSchema |
| Modify | `server/modules/routes/core/tasks/crud.ts:309-344` | Persist `agent_routing` in INSERT |
| Modify | `server/modules/workflow/orchestration/run-complete-handler.ts:377-389` | Department routing on phase transition |
| Create | `server/test/workflow/orchestration/run-complete-agent-routing.test.ts` | Tests for phase-transition routing |
| Modify | `server/modules/routes/core/tasks/execution-run.ts:463-467,774-775` | Suppress dept constraints in single mode |
| Modify | `src/components/taskboard/CreateTaskModal.tsx` | Add `agentRouting` state |
| Modify | `src/components/taskboard/create-modal/CreateTaskModalView.tsx` | Render toggle |
| Modify | `src/types/index.ts` | Add `agent_routing` to Task type |

---

### Task 1: Pack Schema — Add `agent_routing` field

**Files:**
- Modify: `server/packs/pack-schema.ts:141-153`

- [ ] **Step 1: Add `agent_routing` to the pack schema**

In `server/packs/pack-schema.ts`, inside the `PackDefinitionSchema.pack` object (line 141-153), add after `icon`:

```typescript
    icon: z.string().optional(),
    agent_routing: z.enum(["department", "single"]).default("department"),
```

- [ ] **Step 2: Verify pack loader still works**

Run: `pnpm test:api -- server/test/workflow/orchestration/graph-runner.test.ts --run 2>&1 | tail -5`
Expected: existing tests pass (the field is optional with a default)

- [ ] **Step 3: Add `agent_routing: department` to all 4 built-in packs**

In each of these files, add `agent_routing: department` under the `pack:` section after `icon:`:

- `server/packs/built-in/development/pack.yaml`
- `server/packs/built-in/web-research/pack.yaml` (file name may be `web_research_report`)
- `server/packs/built-in/design-studio/pack.yaml` (file name may be `design_studio`)
- `server/packs/built-in/video-preprod/pack.yaml` (file name may be `video_preprod`)

Example for development:
```yaml
pack:
  key: development
  schema_version: 1
  # ... existing fields ...
  icon: "💻"
  agent_routing: department
```

- [ ] **Step 4: Run OpenAPI/schema validation**

Run: `pnpm run openapi:check 2>&1 | tail -3`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/packs/pack-schema.ts server/packs/built-in/*/pack.yaml
git commit -m "feat(packs): add agent_routing field to pack schema and all built-in packs"
```

---

### Task 2: Database Migration — Add `agent_routing` column

**Files:**
- Modify: `server/modules/bootstrap/schema/task-schema-migrations.ts`

- [ ] **Step 1: Add the migration**

In `server/modules/bootstrap/schema/task-schema-migrations.ts`, add at the end of `applyTaskSchemaMigrations()` (before the closing brace):

```typescript
  // Agent routing mode: "single" | "department" | NULL (pack default)
  try {
    db.exec("ALTER TABLE tasks ADD COLUMN agent_routing TEXT");
  } catch {
    /* already exists */
  }
```

- [ ] **Step 2: Verify migration runs**

Run: `pnpm test:api -- server/test --run 2>&1 | tail -5`
Expected: existing tests pass

- [ ] **Step 3: Commit**

```bash
git add server/modules/bootstrap/schema/task-schema-migrations.ts
git commit -m "feat(db): add agent_routing column to tasks table"
```

---

### Task 3: Routing Resolution Utility

**Files:**
- Create: `server/modules/workflow/orchestration/agent-routing.ts`
- Create: `server/test/workflow/orchestration/agent-routing.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `server/test/workflow/orchestration/agent-routing.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { resolveAgentRouting } from "../../../modules/workflow/orchestration/agent-routing.ts";

describe("resolveAgentRouting", () => {
  const mockPackRegistry = {
    get(key: string) {
      if (key === "development") {
        return { definition: { pack: { agent_routing: "department" } } };
      }
      if (key === "custom_single") {
        return { definition: { pack: { agent_routing: "single" } } };
      }
      if (key === "no_routing") {
        return { definition: { pack: {} } };
      }
      throw new Error("pack not found");
    },
  };

  it("returns task-level routing when explicitly set to single", () => {
    expect(
      resolveAgentRouting({ agent_routing: "single", workflow_pack_key: "development" }, mockPackRegistry as any),
    ).toBe("single");
  });

  it("returns task-level routing when explicitly set to department", () => {
    expect(
      resolveAgentRouting({ agent_routing: "department", workflow_pack_key: null }, mockPackRegistry as any),
    ).toBe("department");
  });

  it("falls back to pack default when task routing is null", () => {
    expect(
      resolveAgentRouting({ agent_routing: null, workflow_pack_key: "development" }, mockPackRegistry as any),
    ).toBe("department");
  });

  it("falls back to pack default single", () => {
    expect(
      resolveAgentRouting({ agent_routing: null, workflow_pack_key: "custom_single" }, mockPackRegistry as any),
    ).toBe("single");
  });

  it("defaults to department when pack has no routing field", () => {
    expect(
      resolveAgentRouting({ agent_routing: null, workflow_pack_key: "no_routing" }, mockPackRegistry as any),
    ).toBe("department");
  });

  it("defaults to department when pack not found", () => {
    expect(
      resolveAgentRouting({ agent_routing: null, workflow_pack_key: "nonexistent" }, mockPackRegistry as any),
    ).toBe("department");
  });

  it("defaults to department when no pack key and no task routing", () => {
    expect(resolveAgentRouting({ agent_routing: null, workflow_pack_key: null }, null)).toBe("department");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/workflow/orchestration/agent-routing.test.ts --run 2>&1 | tail -5`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `server/modules/workflow/orchestration/agent-routing.ts`:

```typescript
import type { PackRegistry } from "../../../packs/pack-registry.ts";

export function resolveAgentRouting(
  task: { agent_routing: string | null; workflow_pack_key: string | null },
  packRegistry: PackRegistry | null,
): "single" | "department" {
  if (task.agent_routing === "single" || task.agent_routing === "department") {
    return task.agent_routing;
  }
  if (task.workflow_pack_key && packRegistry) {
    try {
      const pack = packRegistry.get(task.workflow_pack_key);
      const packDefault = pack.definition.pack.agent_routing;
      if (packDefault === "single" || packDefault === "department") {
        return packDefault;
      }
    } catch {
      /* pack not found */
    }
  }
  return "department";
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/workflow/orchestration/agent-routing.test.ts --run 2>&1 | tail -5`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/agent-routing.ts server/test/workflow/orchestration/agent-routing.test.ts
git commit -m "feat(routing): add resolveAgentRouting utility with tests"
```

---

### Task 4: Task Creation API — Accept and persist `agent_routing`

**Files:**
- Modify: `server/modules/routes/core/tasks/schemas.ts:4-21`
- Modify: `server/modules/routes/core/tasks/crud.ts:309-344`

- [ ] **Step 1: Add to CreateTaskSchema**

In `server/modules/routes/core/tasks/schemas.ts`, add inside `CreateTaskSchema` after `trigger_detail` (line 20):

```typescript
  agent_routing: z.enum(["single", "department"]).optional(),
```

- [ ] **Step 2: Add to INSERT statement in crud.ts**

In `server/modules/routes/core/tasks/crud.ts`, modify the INSERT at line 309-344.

Change the column list (line 311-314) from:
```sql
INSERT INTO tasks (
  id, title, description, department_id, assigned_agent_id, project_id,
  status, priority, task_type, workflow_pack_key, workflow_meta_json, output_format,
  project_path, base_branch, skipped_phases, created_at, updated_at
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

To:
```sql
INSERT INTO tasks (
  id, title, description, department_id, assigned_agent_id, project_id,
  status, priority, task_type, workflow_pack_key, workflow_meta_json, output_format,
  project_path, base_branch, skipped_phases, agent_routing, created_at, updated_at
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

And add `body.agent_routing ?? null,` as the 16th parameter in the `.run(...)` call, right after the `skipped_phases` value (line 341) and before the timestamp `t` values.

- [ ] **Step 3: Verify task creation still works**

Run: `pnpm test:api -- server/test --run 2>&1 | tail -5`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/core/tasks/schemas.ts server/modules/routes/core/tasks/crud.ts
git commit -m "feat(api): accept agent_routing in task creation endpoint"
```

---

### Task 5: Graph-Runner Phase Transition — Department Routing

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts:377-389`
- Create: `server/test/workflow/orchestration/run-complete-agent-routing.test.ts`

- [ ] **Step 1: Write the test**

Create `server/test/workflow/orchestration/run-complete-agent-routing.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { resolveAgentRouting } from "../../../modules/workflow/orchestration/agent-routing.ts";

describe("graph-runner phase transition routing", () => {
  it("resolves department mode for task with null routing and department-default pack", () => {
    const pack = { get: () => ({ definition: { pack: { agent_routing: "department" } } }) };
    const result = resolveAgentRouting({ agent_routing: null, workflow_pack_key: "development" }, pack as any);
    expect(result).toBe("department");
  });

  it("resolves single mode for task with explicit single routing", () => {
    const result = resolveAgentRouting({ agent_routing: "single", workflow_pack_key: "development" }, null);
    expect(result).toBe("single");
  });
});
```

- [ ] **Step 2: Run test to verify it passes** (uses already-implemented utility)

Run: `pnpm test:api -- server/test/workflow/orchestration/run-complete-agent-routing.test.ts --run 2>&1 | tail -5`
Expected: PASS

- [ ] **Step 3: Modify run-complete-handler.ts for department routing**

In `server/modules/workflow/orchestration/run-complete-handler.ts`, add the import at the top of the file (after existing imports):

```typescript
import { resolveAgentRouting } from "./agent-routing.ts";
```

Then modify the block at lines 377-389 (the `result.nextPhases.length > 0` branch). Currently:

```typescript
} else if (result.nextPhases.length > 0) {
  // More phases to run — release agent, set task to planned, trigger re-run
  appendTaskLog(
    taskId,
    "system",
    `Graph-runner: phase '${completedPhaseId}' complete, next phases: ${result.nextPhases.join(", ")}`,
  );
  releaseAgent();
  db.prepare("UPDATE tasks SET status = 'planned', updated_at = ? WHERE id = ?").run(nowMs(), taskId);
  const updatedTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
  broadcast("task_update", updatedTask);
  triggerTaskReRun(taskId, `graph_phase_${result.nextPhases[0]}`);
  return;
```

Replace with:

```typescript
} else if (result.nextPhases.length > 0) {
  // More phases to run — release agent, set task to planned, trigger re-run
  appendTaskLog(
    taskId,
    "system",
    `Graph-runner: phase '${completedPhaseId}' complete, next phases: ${result.nextPhases.join(", ")}`,
  );
  releaseAgent();

  // Department routing: reassign agent if routing mode is "department"
  const routingMode = resolveAgentRouting(
    { agent_routing: task.agent_routing ?? null, workflow_pack_key: task.workflow_pack_key ?? null },
    packRegistry ?? null,
  );
  if (routingMode === "department" && registryPackForComplete) {
    const nextPhaseId = result.nextPhases[0];
    // Strip fan-out index (e.g. "crawl:0" → "crawl")
    const baseNextPhaseId = nextPhaseId.includes(":") ? nextPhaseId.split(":")[0] : nextPhaseId;
    const nextPhase = registryPackForComplete.graph.phases.find((p) => p.id === baseNextPhaseId);
    const targetDept = nextPhase?.department;
    if (targetDept) {
      const currentAgent = db.prepare("SELECT department_id FROM agents WHERE id = ?").get(task.assigned_agent_id) as
        | { department_id: string | null }
        | undefined;
      if (currentAgent && currentAgent.department_id !== targetDept) {
        const nextAgentResult = selectAgentForDepartment(
          db as any,
          {
            workflow_pack_key: task.workflow_pack_key,
            department_id: targetDept,
            project_id: task.project_id,
          },
          targetDept,
        );
        if (nextAgentResult) {
          db.prepare("UPDATE tasks SET assigned_agent_id = ?, department_id = ?, updated_at = ? WHERE id = ?").run(
            nextAgentResult.agent.id,
            targetDept,
            nowMs(),
            taskId,
          );
          appendTaskLog(
            taskId,
            "system",
            `Phase routing: ${completedPhaseId} → ${nextPhaseId}, agent ${task.assigned_agent_id?.slice(0, 8)} → ${nextAgentResult.agent.name} (${targetDept})`,
          );
        }
      }
    }
  }

  db.prepare("UPDATE tasks SET status = 'planned', updated_at = ? WHERE id = ?").run(nowMs(), taskId);
  const updatedTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
  broadcast("task_update", updatedTask);
  triggerTaskReRun(taskId, `graph_phase_${result.nextPhases[0]}`);
  return;
```

Note: You need access to `packRegistry` and `selectAgentForDepartment` in this scope. Check the `handleTaskRunComplete` function's closure/deps — `packRegistry` is likely already available via `deps`. If `selectAgentForDepartment` is not imported, add:

```typescript
import { selectAgentForDepartment } from "../../routes/core/tasks/execution-run-auto-assign.ts";
```

Also verify that `task.agent_routing` and `task.workflow_pack_key` and `task.project_id` are available on the task object fetched from the database. The task snapshot is fetched at line ~198 — it should include all columns.

- [ ] **Step 4: Run existing run-complete tests**

Run: `pnpm test:api -- server/test/workflow/orchestration/run-complete-handler.test.ts --run 2>&1 | tail -10`
Expected: existing tests still pass

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-handler.ts server/test/workflow/orchestration/run-complete-agent-routing.test.ts
git commit -m "feat(routing): reassign agent by department on graph-runner phase transition"
```

---

### Task 6: Prompt Construction — Suppress Department Constraints in Single Mode

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts:463-467,774-775`

- [ ] **Step 1: Import resolveAgentRouting**

At the top of `server/modules/routes/core/tasks/execution-run.ts`, add:

```typescript
import { resolveAgentRouting } from "../../../workflow/orchestration/agent-routing.ts";
```

- [ ] **Step 2: Conditionally suppress department constraints**

Find lines 463-467:

```typescript
      const deptConstraint = agent.department_id
        ? getDeptRoleConstraint(agent.department_id, agent.department_name || agent.department_id)
        : "";
      const departmentPrompt = normalizeTextField(agent.department_prompt);
      const departmentPromptBlock = departmentPrompt ? `[Department Shared Prompt]\n${departmentPrompt}` : "";
```

Replace with:

```typescript
      const effectiveRouting = resolveAgentRouting(
        { agent_routing: task.agent_routing ?? null, workflow_pack_key: task.workflow_pack_key ?? null },
        packRegistry ?? null,
      );
      const deptConstraint =
        effectiveRouting === "single"
          ? ""
          : agent.department_id
            ? getDeptRoleConstraint(agent.department_id, agent.department_name || agent.department_id)
            : "";
      const departmentPrompt = effectiveRouting === "single" ? "" : normalizeTextField(agent.department_prompt);
      const departmentPromptBlock = departmentPrompt ? `[Department Shared Prompt]\n${departmentPrompt}` : "";
```

Note: `task.agent_routing` must be available on the task object. The task is fetched from DB earlier in the handler — verify the SELECT includes all columns (it likely uses `SELECT *`). If it uses named columns, add `agent_routing`.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/core/tasks/execution-run.ts
git commit -m "feat(routing): suppress department constraints in single-agent mode"
```

---

### Task 7: Frontend — Add Routing Toggle to Task Creation

**Files:**
- Modify: `src/types/index.ts` — add `agent_routing` to Task type
- Modify: `src/components/taskboard/CreateTaskModal.tsx` — add state
- Modify: `src/components/taskboard/create-modal/CreateTaskModalView.tsx` — render toggle

- [ ] **Step 1: Add to Task type**

In `src/types/index.ts`, find the `Task` type/interface and add:

```typescript
  agent_routing?: "single" | "department" | null;
```

- [ ] **Step 2: Add state to CreateTaskModal.tsx**

In `src/components/taskboard/CreateTaskModal.tsx`, add state after `skippedPhases` (line 50):

```typescript
  const [agentRouting, setAgentRouting] = useState<"single" | "department">("department");
```

Reset it when `activePackKey` changes (inside the existing useEffect at line 52-61), add:

```typescript
    setAgentRouting("department");
```

Add `agent_routing: agentRouting` to the `onCreate` call. In the `submitTask` function, the `onCreate` callback is invoked via `submitTaskWithProjectHandling`. The `onCreate` prop (line 17-29) needs `agent_routing` added to its type.

Update the `CreateModalProps.onCreate` type (line 17-29) to include:

```typescript
    agent_routing?: "single" | "department";
```

Then in `submitTaskWithProjectHandling` (or wherever `onCreate` is called), pass `agent_routing: agentRouting`.

Pass `agentRouting` and `onAgentRoutingChange` to `CreateTaskModalView`:

```typescript
      agentRouting={agentRouting}
      onAgentRoutingChange={setAgentRouting}
```

- [ ] **Step 3: Render toggle in CreateTaskModalView.tsx**

In `src/components/taskboard/create-modal/CreateTaskModalView.tsx`, add a toggle when a workflow pack is selected. Find a suitable location near the other pack-related controls (e.g., near the skipped-phases or pack-input section).

Add the toggle:

```tsx
{workflowPackKey && (
  <div className="flex items-center gap-3">
    <label className="text-xs font-medium" style={{ color: "var(--th-text-secondary)" }}>
      {t({ ko: "에이전트 라우팅", en: "Agent Routing", ja: "エージェントルーティング", zh: "Agent Routing", de: "Agent-Routing" })}
    </label>
    <button
      type="button"
      onClick={() => onAgentRoutingChange(agentRouting === "department" ? "single" : "department")}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
        agentRouting === "department" ? "bg-green-600" : "bg-gray-500"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          agentRouting === "department" ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
    <span className="text-xs" style={{ color: "var(--th-text-muted)" }}>
      {agentRouting === "department"
        ? t({ ko: "팀 라우팅", en: "Team Routing", ja: "チームルーティング", zh: "Team Routing", de: "Team-Routing" })
        : t({ ko: "단일 에이전트", en: "Single Agent", ja: "単一エージェント", zh: "Single Agent", de: "Einzelner Agent" })}
    </span>
  </div>
)}
```

- [ ] **Step 4: Wire through submit-task.ts**

In `src/components/taskboard/create-modal/submit-task.ts`, ensure `agent_routing` is passed to the `onCreate` callback. Find where `onCreate` is called and add:

```typescript
agent_routing: agentRouting,
```

Check the function signature of `submitTaskWithProjectHandling` — it receives the form state and `onCreate`. Add `agentRouting` to the form state type and pass it through to `onCreate`.

- [ ] **Step 5: Verify it compiles**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 6: Commit**

```bash
git add src/types/index.ts src/components/taskboard/CreateTaskModal.tsx src/components/taskboard/create-modal/CreateTaskModalView.tsx src/components/taskboard/create-modal/submit-task.ts
git commit -m "feat(ui): add agent routing toggle to task creation dialog"
```

---

### Task 8: Integration Verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm test 2>&1 | tail -20`
Expected: all tests pass

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 3: Run lint**

Run: `pnpm lint 2>&1 | tail -10`
Expected: no errors (or only pre-existing ones)

- [ ] **Step 4: Manual smoke test**

1. Start the dev server
2. Create a new task with "Development" pack — toggle should show "Team Routing" by default
3. Switch toggle to "Single Agent" — create and verify it starts with the same agent for all phases
4. Create another task with "Team Routing" on — verify agent changes between phases (planning → dev → qa)

- [ ] **Step 5: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: integration fixes for agent routing mode"
```
