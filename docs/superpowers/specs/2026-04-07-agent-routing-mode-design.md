# Agent Routing Mode — Design Spec

> **Date:** 2026-04-07
> **Status:** Draft
> **Scope:** Pack-based pipeline agent routing per phase

---

## Problem

When the graph-runner advances a task through pipeline phases (e.g., `analysis → planning → implementation → review`), **the agent is never reassigned** even though each phase declares a target department. This causes:

1. A Planning agent runs the `implementation` phase with a department constraint that says "Do NOT write production code"
2. The agent produces documentation instead of actual source code
3. The QA/review phase is also run by the wrong department agent

The older department-pipeline system (`run-complete-dept-pipeline.ts`) correctly calls `selectAgentForDepartment()` and updates `assigned_agent_id` between steps. The graph-runner path (`run-complete-handler.ts` lines 377-389) only sets `status = 'planned'` and triggers a re-run — it never changes the agent or department.

## Solution

Introduce a per-task **agent routing mode** that controls whether the graph-runner reassigns agents between phases.

### Routing Modes

| Mode | Behavior |
|------|----------|
| `department` | Each phase runs with an agent from the phase's declared department. Agent is reassigned on phase transition. Department constraints of the **target department** are applied. |
| `single` | The initially assigned agent runs all phases. No department constraints are injected — only phase guidance controls behavior. |

### Defaults

Every pack declares a default routing mode in `pack.yaml`. All built-in packs default to `department`. Users can override per task at creation time.

---

## Changes

### 1. Pack Schema (`server/packs/pack-schema.ts`)

Add `agent_routing` to the `pack` section schema:

```yaml
pack:
  key: development
  agent_routing: department   # "department" | "single"
```

- Valid values: `"department"`, `"single"`
- Default: `"department"`

### 2. Database: `tasks` table

Add column `agent_routing TEXT` (nullable).

- `NULL` → use pack default (resolved at runtime)
- `"single"` → single-agent mode
- `"department"` → department-routing mode

Migration: `ALTER TABLE tasks ADD COLUMN agent_routing TEXT;`

### 3. All built-in `pack.yaml` files

Add `agent_routing: department` to all 4 packs:
- `development`
- `web_research_report`
- `design_studio`
- `video_preprod`

### 4. Task creation API (`POST /api/tasks`)

Accept optional `agent_routing` field in the request body. Validate against `"single" | "department"`. Store in `tasks.agent_routing`.

### 5. Task creation UI (Frontend)

Add a toggle in the task creation dialog:
- Label: "Team Routing" (on) / "Single Agent" (off)
- Default state: derived from the selected pack's `agent_routing` value
- Maps to `agent_routing: "department"` or `"single"`
- Only shown when a workflow pack is selected

### 6. Graph-Runner phase transition (`run-complete-handler.ts`)

**Current code** (lines 377-389):
```typescript
// More phases to run — release agent, set task to planned, trigger re-run
releaseAgent();
db.prepare("UPDATE tasks SET status = 'planned', updated_at = ? WHERE id = ?").run(nowMs(), taskId);
triggerTaskReRun(taskId, `graph_phase_${result.nextPhases[0]}`);
```

**New behavior** — after `releaseAgent()`, before `triggerTaskReRun()`:

```
resolve effective routing mode:
  task.agent_routing ?? pack.agent_routing ?? "department"

if mode === "department":
  nextPhaseId = result.nextPhases[0]
  nextPhase = pack.graph.phases.find(p => p.id === nextPhaseId)
  targetDept = nextPhase.department

  if targetDept && targetDept !== currentAgent.department_id:
    newAgent = selectAgentForDepartment(db, task, targetDept)
    if newAgent:
      UPDATE tasks SET assigned_agent_id = newAgent.id,
                       department_id = targetDept
      log: "Phase routing: ${completedPhase} → ${nextPhaseId}, agent ${oldAgent} → ${newAgent} (${targetDept})"

// single mode: no reassignment, no department change
```

### 7. Prompt construction (`execution-run.ts`)

**Current:** Department constraints (`getDeptRoleConstraint()`) and department shared prompt (`departmentPromptBlock`) are always injected.

**New:** Resolve effective routing mode. If `single`:
- Skip `getDeptRoleConstraint()` (set `deptConstraint = ""`)
- Skip `departmentPromptBlock` (set `departmentPromptBlock = ""`)
- Phase guidance from the pack remains the sole behavioral instruction

If `department`:
- Existing behavior unchanged — constraints come from the agent's actual department (which now matches the phase's target department after reassignment)

### 8. Implementation guidance fix (already done)

The `guidance/implementation.en.md` was updated to explicitly instruct agents to write real source code, not just documentation. This fix is independent of the routing mode but addresses the secondary cause.

---

## Resolution Helper

Add a utility function used by both the run-complete-handler and execution-run:

```typescript
function resolveAgentRouting(
  task: { agent_routing: string | null; workflow_pack_key: string | null },
  packRegistry: PackRegistry | null,
): "single" | "department" {
  if (task.agent_routing === "single" || task.agent_routing === "department") {
    return task.agent_routing;
  }
  // Fall back to pack default
  if (task.workflow_pack_key && packRegistry) {
    try {
      const pack = packRegistry.get(task.workflow_pack_key);
      return pack.definition.pack.agent_routing ?? "department";
    } catch { /* pack not found */ }
  }
  return "department";
}
```

---

## What Does NOT Change

- Pack guidance files — unchanged (they already describe per-phase behavior)
- Output definitions in pack.yaml — unchanged
- Artifact bridging between phases — unchanged
- Approval gates (`user_approval`) — unchanged
- Review meetings — unchanged
- The older department-pipeline system (`run-complete-dept-pipeline.ts`) — unchanged, already works correctly
- Fan-out/fan-in logic in graph-runner — unchanged

---

## Test Plan

1. **Department mode (default):** Create a development task → verify agent changes between phases (planning agent for analysis/planning, dev agent for implementation, qa agent for review)
2. **Single mode:** Create a development task with `agent_routing: single` → verify same agent runs all phases, no department constraints in prompt
3. **Pack default:** Verify that when `agent_routing` is NULL on the task, the pack's default is used
4. **UI toggle:** Verify toggle appears in task creation dialog and sends correct value
5. **Existing tasks:** Verify existing tasks (NULL routing) continue to work with pack default
