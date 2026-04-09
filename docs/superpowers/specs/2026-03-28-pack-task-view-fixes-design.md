# Pack Task View Fixes — Design Spec

**Date:** 2026-03-28
**Status:** Approved

## Problem

Pack-based workflow tasks (Web Research, Video Preprod, Design Studio) have four interconnected issues in the task view:

1. **Team-Leader Report is CLI noise:** `handleSuccessPath` builds the report body from the last 500 chars of the CLI log file. For pack tasks, the meaningful output lives in artifact files (e.g. `research_output/final_report.md`), not CLI output. The Planning Agent in the Decision Inbox sees this and correctly writes "kein auswertbarer Bericht."

2. **Decision Inbox blind to artifacts:** `queueProjectReviewPlanningConsolidation()` sends only `latest_report` (from `messages` table) to the Planning Agent. Even when the report message exists, its content is the CLI tail — no artifact paths or previews are included.

3. **Worktree info lost after restart:** `taskWorktrees` is an in-memory `Map<string, WorktreeInfo>` initialized empty in `core.ts`. After server restart, the Diff button returns `hasWorktree: false` even though the `.octooffice-worktrees/<shortId>/` directory and git branch still exist on disk.

4. **Protocol tab always empty for pack tasks:** The "Protokoll/Minutes" tab in TerminalPanel shows only `meeting_minutes` records. Meeting minutes are only generated during multi-round review consensus meetings. Pack tasks that pass review on the first round (team leader auto-approves after 2.5s) never generate minutes, leaving the tab permanently empty despite task logs existing.

## Root Cause

The graph-runner's subtask model works correctly for phase orchestration but the downstream consumers (report generation, decision inbox, worktree tracking, protocol display) still assume the pre-platform-architecture "one task = one agent run" model.

## Design

### Fix 1: Pack Artifacts in Team-Leader Report

**File:** `server/modules/workflow/orchestration/run-complete-success.ts`

**Change:** Before the CLI log tail fallback (lines 232-242), check if the task has a `workflow_pack_key`. If so:

1. Load pack from `packRegistry` (already available in deps via `run-complete-handler.ts`)
2. Identify terminal phases from `pack.graph.terminals`
3. Resolve their `outputs[].path` relative to `task.project_path`
4. Read the first existing artifact file (max 1500 chars) as `reportBody`
5. Fall back to CLI log tail only if no artifacts found

**Deps change:** Destructure `packRegistry` from deps in `handleSuccessPath`. It's already passed through from `run-complete-handler.ts`.

**New helper:** `collectPackTerminalArtifacts(packRegistry, workflowPackKey, projectPath)` — returns `Array<{ name, path, content, sizeBytes }>`. Lives in a new file `server/modules/workflow/orchestration/pack-artifact-collector.ts` to keep `run-complete-success.ts` focused.

**Report format:**
```
CEO, reporting completion for 'Research iPhone-Remote'.

📋 Research Output (research_output/final_report.md):
<first 1500 chars of artifact content>

📝 Changes (branch: octooffice/abc12345):
 3 files changed, 142 insertions(+)
```

### Fix 2: Decision Inbox Artifact Context

**File:** `server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts`

**Change:** In `queueProjectReviewPlanningConsolidation()` after loading `taskRows` (line 237-265):

1. Extend the SQL query to include `t.workflow_pack_key` and `t.project_path`
2. For each task with a `workflow_pack_key`: use the same `collectPackTerminalArtifacts()` helper from Fix 1
3. Append artifact info to the `sourceLines` sent to the Planning Agent

**Updated prompt format per task:**
```
1) Research iPhone-Remote
- latest_report: CEO, reporting completion...
- artifacts: research_output/final_report.md (4.2 KB), research_output/search_strategy.json (1.1 KB)
- artifact_preview: # Final Report: UI-TARS Model Evaluation — The analysis shows...
```

The `artifact_preview` is the first 300 chars of the primary terminal artifact, giving the Planning Agent enough context to write a meaningful summary.

**Deps change:** Pass `packRegistry` into `createProjectReviewPlanningHelpers`. The registry is available on `RuntimeContext`.

### Fix 3: Worktree Rehydration on Startup

**File:** `server/modules/workflow/core/worktree/lifecycle.ts` (new export), called from `server/modules/workflow/core.ts`

**New function:** `rehydrateWorktrees(db, taskWorktrees)`

1. Query all tasks with status `review` or `in_progress` that have a non-empty `project_path`
2. For each task, check if `<project_path>/.octooffice-worktrees/<taskId.slice(0,8)>/` exists
3. If directory exists and is a valid git worktree (`git rev-parse --git-dir` succeeds):
   - Read branch name: `git rev-parse --abbrev-ref HEAD`
   - Set `taskWorktrees.set(taskId, { worktreePath, branchName, projectPath })`
   - Log info: "Rehydrated worktree for task <shortId>"
4. Skip and warn if directory exists but is not a valid git worktree
5. Also check candidate suffixed paths (`<shortId>-1`, `-2`, `-3`) matching the branch candidate logic in `createWorktree`

**Call site:** In `core.ts` right after `const taskWorktrees = new Map<>()` (line 52), synchronously during server startup.

**Robustness:**
- Invalid/missing directories silently skipped
- Non-git directories logged as warnings
- Only tasks with `project_path` are candidates
- execFileSync with 5s timeout per git command

### Fix 4: Protocol Tab Fallback to Task Logs

**File:** `src/components/TerminalPanel.tsx`

**Change:** When `meetingMinutes.length === 0` and `taskLogs.length > 0`, render task logs instead of the "Noch keine Protokolle" empty state.

**Layout:**
- Info banner at top: "Fortschrittsprotokolle (keine Meeting Minutes vorhanden)" / "Progress Logs (no meeting minutes available)"
- Each log entry as a card (same styling as meeting minute entries):
  - Timestamp (formatted like meeting timestamps)
  - Kind badge: `system` → cyan, `completed` → green, `error` → red, `warn` → amber
  - Message content (whitespace-pre-wrap)
- Filter: show only `system`, `completed`, `error`, `warn` kinds (skip `debug` etc.)
- Limit: last 30 entries to avoid overwhelming the view

**No API changes needed** — `taskLogs` are already loaded from the terminal endpoint.

## Files Changed

| File | Change |
|------|--------|
| `server/modules/workflow/orchestration/pack-artifact-collector.ts` | **New** — shared helper for collecting terminal pack artifacts |
| `server/modules/workflow/orchestration/run-complete-success.ts` | Use pack artifacts as report body for pack tasks |
| `server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts` | Add artifact context to consolidation prompt |
| `server/modules/workflow/core/worktree/lifecycle.ts` | Add `rehydrateWorktrees()` export |
| `server/modules/workflow/core.ts` | Call `rehydrateWorktrees()` on startup |
| `src/components/TerminalPanel.tsx` | Task log fallback in minutes tab |

## Testing

- **Fix 1:** Run a web research pack task to completion → verify report message contains artifact content instead of CLI tail
- **Fix 2:** Let the task reach Decision Inbox → verify Planning Agent summary references actual research findings
- **Fix 3:** Restart server while a task is in `review` with an existing worktree → verify Diff button works
- **Fix 4:** Open TerminalPanel for a pack task → verify Protokoll tab shows task logs when no meeting minutes exist
