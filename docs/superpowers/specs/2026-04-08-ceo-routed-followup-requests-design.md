# CEO-Routed Follow-Up Requests

**Date:** 2026-04-08
**Status:** Approved

## Problem

Follow-Up Requests from the Decision Inbox and Review Round supplement rounds always restart the same assigned agent, regardless of whether the follow-up content matches that agent's department or capabilities. The existing keyword-based routing (`analyzeSubtaskDepartment()`) is unreliable and only applies in the Review Round path — not in the Decision Inbox follow-up path.

**Example failure:** A user submits a follow-up requesting a Demo Video feature (implementation work). The system routes it to the QA agent (Dieter) who was assigned to the review task. Dieter produces another QA review report instead of implementing the feature. 1299 tokens spent, zero useful work done.

## Solution

Replace direct agent dispatch in `openSupplementRound()` with a lightweight CEO LLM call (`routeFollowUpViaCeo()`) that analyzes the follow-up text and makes one of three routing decisions:

| Decision | When | What happens |
|---|---|---|
| `supplement` | Small fix, stays within scope | Agent starts supplement round (may be re-routed to different agent/department) |
| `pipeline_reset` | New implementation needed | All phases from a specified phase onward are reset to `pending`, pipeline re-executes |
| `new_task` | Completely different scope | New task is created with its own pipeline; original task stays in review |

## Architecture

```
Follow-Up Request (Decision Inbox or Review Round)
  │
  ▼
openSupplementRound()
  │
  ▼
routeFollowUpViaCeo()                          ← NEW
  │
  ├─ Collects context:
  │    - Follow-up note text
  │    - Task title, description, current phase
  │    - Assigned agent + department
  │    - Available agents with departments and status
  │    - Pipeline phase list (from pack definition)
  │    - Review history summary
  │
  ├─ LLM call to first enabled API provider
  │
  ├─ Parses response JSON:
  │    {
  │      decision: "supplement" | "pipeline_reset" | "new_task",
  │      target_agent_id?: string,
  │      target_department_id?: string,
  │      reset_from_phase?: string,
  │      new_task_title?: string,
  │      new_task_description?: string,
  │      reasoning: string
  │    }
  │
  ├─ Decision: "supplement"
  │    → Reassign task to target agent if different from current
  │    → startTaskExecutionForAgent(taskId, targetAgent, deptId, deptName)
  │
  ├─ Decision: "pipeline_reset"
  │    → POST /api/core/tasks/:taskId/phases/reset-from/:phaseId
  │    → Graph-runner picks up reset phases automatically
  │    → Task re-enters pipeline from the specified phase
  │
  └─ Decision: "new_task"
       → Create new task via internal task creation logic
       → Assign to target department/agent
       → Original task remains in review status unchanged
       → Link new task to original via source_task_id
```

## CEO Prompt

```
You are the CEO. A follow-up request has been submitted for a task currently in review.

## Current Task
- Title: "{title}"
- Description: "{description}" (truncated to 500 chars)
- Department: {department_name}
- Assigned Agent: {agent_name} ({agent_role})
- Current Phase: {current_phase}
- Pack: {pack_key}

## Follow-Up Request
"{note}"

## Review History
{review_summary} (last 3 entries, truncated)

## Available Agents
{agent_list_with_departments_and_status}

## Pipeline Phases
{phase_list_with_ids_and_departments}

## Your Decision

Decide how to handle this follow-up:

1. **"supplement"** — The follow-up is a small fix or clarification that an agent can handle in a single supplement round. Choose the most appropriate agent (may differ from the currently assigned one).

2. **"pipeline_reset"** — The follow-up requires significant rework. The task should re-enter the pipeline from a specific phase (e.g., "planning" for re-planning, "implementation" for re-implementation). Choose which phase to reset from.

3. **"new_task"** — The follow-up describes work that is out of scope for the current task. A new, separate task should be created.

Respond with a single JSON object:
{
  "decision": "supplement" | "pipeline_reset" | "new_task",
  "target_agent_id": "<agent UUID for supplement/new_task>",
  "target_department_id": "<department ID>",
  "reset_from_phase": "<phase ID, only for pipeline_reset>",
  "new_task_title": "<title, only for new_task>",
  "new_task_description": "<description, only for new_task>",
  "reasoning": "<one sentence explaining the decision>"
}
```

## Affected Files

### New File

| File | Purpose |
|---|---|
| `server/modules/workflow/orchestration/ceo-followup-router.ts` | `routeFollowUpViaCeo()` — context collection, LLM call, response parsing, decision execution, fallback logic |

### Modified Files

| File | Change |
|---|---|
| `server/modules/routes/ops/messages/decision-inbox-routes.ts` | `openSupplementRound()` calls `routeFollowUpViaCeo()` instead of directly starting the agent. If CEO routes to `pipeline_reset` or `new_task`, skip the current supplement round flow. |
| `server/modules/routes/ops/messages/decision-inbox/project-review-reply.ts` | Follow-up request path (`add_followup_request`) flows through updated `openSupplementRound()` — no direct changes needed beyond what `openSupplementRound()` handles |
| `server/modules/routes/ops/messages/decision-inbox/review-round-reply.ts` | Remove keyword-based `analyzeSubtaskDepartment()` call for supplement routing; use CEO routing via `openSupplementRound()` instead |
| `server/modules/workflow/agents/subtask-routing.ts` | `analyzeSubtaskDepartment()` remains available for other call sites but is no longer used for supplement round routing |

### Documentation Updates

| File | Change |
|---|---|
| `CLAUDE.md` | Add section under Architecture Notes describing CEO follow-up routing |
| `docs/workflow-packs-reference.md` | Document the three routing decisions and how follow-ups interact with the pipeline |
| `AGENTS.md` | Update orchestration rules to reflect CEO-routed follow-ups |

## Fallback Behavior

If no API provider is configured or the LLM call fails:
- Fall back to current behavior (same agent, supplement round)
- Log warning: `"CEO follow-up routing unavailable (reason: {error}), falling back to direct supplement"`
- Task log entry records the fallback

If LLM response is malformed or unparseable:
- Same fallback as above
- Log the raw response for debugging

## Edge Cases

### Agent Busy
If the CEO-selected target agent is currently busy:
- `openSupplementRound()` already handles this (returns `{ started: false, reason: "agent_busy" }`)
- Task stays in `pending` until agent becomes available
- No change needed

### Agent Offline
Same as above — existing logic handles this gracefully.

### Pipeline Reset with Running Agent
If a `pipeline_reset` is triggered while an agent process is active on the task:
- Stop the active process first (existing `stopAgentProcess()` logic)
- Then reset phases
- The phase-reset API already handles this: "Both endpoints stop any active agent process before mutating state to prevent race conditions"

### new_task with No Project Path
New tasks inherit `project_path` and `project_id` from the original task. The follow-up is always in the context of the same project.

### Pack-less Tasks (simple tasks without workflow pack)
If the original task has no pack (no pipeline phases):
- `pipeline_reset` is not available — CEO prompt omits this option
- Only `supplement` and `new_task` are offered

## No New Toggle

CEO follow-up routing is always active when an API provider is available. Without a provider, the system falls back to current behavior transparently. This avoids adding another setting to manage.

## Token Budget

The CEO routing call is lightweight:
- Input: ~500-800 tokens (task context + agent list + follow-up text)
- Output: ~50-100 tokens (single JSON object)
- Total: well under 1K tokens per follow-up request
- Compare: a misdirected supplement round wastes 1K-30K+ tokens on the wrong agent
