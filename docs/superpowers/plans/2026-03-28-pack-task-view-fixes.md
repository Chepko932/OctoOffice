# Pack Task View Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix four issues with pack-based workflow task views: empty reports, blind decision inbox, lost worktree info after restart, and empty protocol tab.

**Architecture:** Four isolated fixes sharing one new helper module (`pack-artifact-collector.ts`). Each fix touches a single concern: report body generation, decision inbox prompt, worktree persistence, and protocol UI fallback.

**Tech Stack:** TypeScript, Node.js fs, SQLite, React, Vitest

**Spec:** `docs/superpowers/specs/2026-03-28-pack-task-view-fixes-design.md`

---

### Task 1: Create pack-artifact-collector helper

**Files:**
- Create: `server/modules/workflow/orchestration/pack-artifact-collector.ts`
- Create: `server/modules/workflow/orchestration/pack-artifact-collector.test.ts`

This shared helper is used by Tasks 2 and 3. It reads terminal phase output files from a pack definition.

- [ ] **Step 1: Write the test file**

```ts
// server/modules/workflow/orchestration/pack-artifact-collector.test.ts
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { collectPackTerminalArtifacts } from "./pack-artifact-collector.ts";

describe("collectPackTerminalArtifacts", () => {
  it("returns empty array when packRegistry has no matching pack", () => {
    const mockRegistry = { get: vi.fn().mockImplementation(() => { throw new Error("not found"); }) };
    const result = collectPackTerminalArtifacts(mockRegistry as any, "unknown_pack", "/tmp/project");
    expect(result).toEqual([]);
  });

  it("returns empty array when no terminal output files exist", () => {
    const mockRegistry = {
      get: vi.fn().mockReturnValue({
        graph: {
          terminals: ["final_report"],
          phases: [{ id: "final_report", outputs: [{ name: "report", path: "research_output/final_report.md" }] }],
        },
      }),
    };
    const result = collectPackTerminalArtifacts(mockRegistry as any, "web_research_report", "/tmp/nonexistent");
    expect(result).toEqual([]);
  });

  it("reads existing artifact file and truncates content", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pack-test-"));
    const outputDir = path.join(tmpDir, "research_output");
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, "final_report.md"), "# Report\nContent here");

    const mockRegistry = {
      get: vi.fn().mockReturnValue({
        graph: {
          terminals: ["final_report"],
          phases: [{ id: "final_report", outputs: [{ name: "report", path: "research_output/final_report.md" }] }],
        },
      }),
    };
    const result = collectPackTerminalArtifacts(mockRegistry as any, "web_research_report", tmpDir);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("report");
    expect(result[0].path).toBe("research_output/final_report.md");
    expect(result[0].content).toContain("# Report");
    expect(result[0].sizeBytes).toBeGreaterThan(0);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- pack-artifact-collector`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

```ts
// server/modules/workflow/orchestration/pack-artifact-collector.ts
import fs from "node:fs";
import path from "node:path";
import type { PackRegistry } from "../../../packs/pack-registry.ts";

export interface PackArtifact {
  name: string;
  path: string;
  content: string;
  sizeBytes: number;
}

const ARTIFACT_CONTENT_LIMIT = 1500;
const ARTIFACT_PREVIEW_LIMIT = 300;

/**
 * Collect output files from terminal phases of a workflow pack.
 * Returns artifacts sorted by size (largest first) with content truncated.
 */
export function collectPackTerminalArtifacts(
  packRegistry: PackRegistry,
  workflowPackKey: string,
  projectPath: string,
  contentLimit = ARTIFACT_CONTENT_LIMIT,
): PackArtifact[] {
  let pack;
  try {
    pack = packRegistry.get(workflowPackKey);
  } catch {
    return [];
  }

  const { terminals, phases } = pack.graph;
  const terminalSet = new Set(terminals);
  const artifacts: PackArtifact[] = [];

  for (const phase of phases) {
    if (!terminalSet.has(phase.id)) continue;
    for (const output of phase.outputs) {
      const absPath = path.isAbsolute(output.path)
        ? output.path
        : path.resolve(projectPath, output.path);
      try {
        if (!fs.existsSync(absPath)) continue;
        const stat = fs.statSync(absPath);
        if (!stat.isFile()) continue;
        const raw = fs.readFileSync(absPath, "utf8");
        const content = raw.length > contentLimit
          ? `${raw.slice(0, contentLimit).trimEnd()}\n\n...[truncated]`
          : raw;
        artifacts.push({
          name: output.name,
          path: output.path,
          content,
          sizeBytes: stat.size,
        });
      } catch {
        // skip unreadable files
      }
    }
  }

  return artifacts.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * Build a short artifact summary line for prompts (e.g. "final_report.md (4.2 KB)").
 */
export function formatArtifactSummaryLine(artifacts: PackArtifact[]): string {
  return artifacts
    .map((a) => `${a.path} (${(a.sizeBytes / 1024).toFixed(1)} KB)`)
    .join(", ");
}

/**
 * Build a preview of the primary artifact (first 300 chars, normalized whitespace).
 */
export function buildArtifactPreview(artifacts: PackArtifact[], maxChars = ARTIFACT_PREVIEW_LIMIT): string {
  if (artifacts.length === 0) return "";
  const primary = artifacts[0];
  const normalized = primary.content.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars).trimEnd()}...`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- pack-artifact-collector`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/pack-artifact-collector.ts server/modules/workflow/orchestration/pack-artifact-collector.test.ts
git commit -m "feat: add pack-artifact-collector helper for terminal phase outputs"
```

---

### Task 2: Pack artifacts in team-leader report

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-success.ts:24-57` (destructure packRegistry from deps)
- Modify: `server/modules/workflow/orchestration/run-complete-success.ts:231-242` (replace CLI log tail with pack artifacts)

- [ ] **Step 1: Add packRegistry to destructured deps**

In `server/modules/workflow/orchestration/run-complete-success.ts`, add `packRegistry` to the destructured deps block at line 24-57:

```ts
  const {
    db,
    appendTaskLog,
    broadcast,
    nowMs,
    taskWorktrees,
    logsDir,
    findTeamLeader,
    getAgentDisplayName,
    pickL,
    l,
    notifyCeo,
    sendAgentMessage,
    resolveLang,
    formatTaskSubtaskProgressSummary,
    crossDeptNextCallbacks,
    recoverCrossDeptQueueAfterMissingCallback,
    subtaskDelegationCallbacks,
    finishReview,
    reconcileDelegatedSubtasksAfterRun,
    completeTaskWithoutReview,
    isReportDesignCheckpointTask,
    extractReportDesignParentTaskId,
    resumeReportAfterDesignCheckpoint,
    isPresentationReportTask,
    readReportFlowValue,
    startReportDesignCheckpoint,
    upsertReportFlowValue,
    isReportRequestTask,
    notifyTaskStatus,
    prettyStreamJson,
    getWorktreeDiffSummary,
    hasVisibleDiffSummary,
    packRegistry,
  } = deps;
```

- [ ] **Step 2: Add import for pack-artifact-collector**

At the top of `run-complete-success.ts`, add:

```ts
import { collectPackTerminalArtifacts } from "./pack-artifact-collector.ts";
```

- [ ] **Step 3: Replace CLI log tail with pack artifact logic**

Replace the report body construction block (lines 231-242) with:

```ts
    // Read the task result for the report — prefer pack artifacts for pack-based tasks
    let reportBody = "";
    if (task.workflow_pack_key && packRegistry && task.project_path) {
      try {
        const artifacts = collectPackTerminalArtifacts(packRegistry, task.workflow_pack_key, task.project_path);
        if (artifacts.length > 0) {
          const primary = artifacts[0];
          reportBody = `📄 ${primary.path}:\n${primary.content}`;
        }
      } catch {
        // fall through to CLI log tail
      }
    }
    if (!reportBody) {
      try {
        const logFile = path.join(logsDir, `${taskId}.log`);
        if (fs.existsSync(logFile)) {
          const raw = fs.readFileSync(logFile, "utf8");
          const pretty = prettyStreamJson(raw);
          reportBody = pretty.length > 500 ? "..." + pretty.slice(-500) : pretty;
        }
      } catch {
        /* ignore */
      }
    }
```

- [ ] **Step 4: Verify no type errors**

Run: `pnpm exec tsc --noEmit`
Expected: No errors related to `run-complete-success.ts`

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-success.ts
git commit -m "feat: use pack terminal artifacts as report body for pack tasks"
```

---

### Task 3: Decision inbox artifact context

**Files:**
- Modify: `server/modules/routes/ops/messages/decision-inbox/types.ts:150-161` (add packRegistry to deps interface)
- Modify: `server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts:237-298` (enrich prompt with artifacts)
- Modify: `server/modules/routes/ops/messages/decision-inbox-routes.ts:68-79` (pass packRegistry)

- [ ] **Step 1: Add packRegistry to ProjectReviewPlanningDeps**

In `server/modules/routes/ops/messages/decision-inbox/types.ts`, add to `ProjectReviewPlanningDeps` interface (after line 160):

```ts
export interface ProjectReviewPlanningDeps {
  db: DatabaseSync;
  nowMs: () => number;
  l: LocalizedTextBuilder;
  pickL: PickLocalizedText;
  findTeamLeader: FindTeamLeader;
  runAgentOneShot: RunAgentOneShot;
  chooseSafeReply: ChooseSafeReply;
  getAgentDisplayName: GetAgentDisplayName;
  getProjectReviewDecisionState: (projectId: string) => ProjectReviewDecisionState | null;
  recordProjectReviewDecisionEvent: (input: ProjectReviewDecisionEventInput) => void;
  packRegistry?: { get: (key: string) => any } | null;
}
```

The type is kept loose (`{ get: (key: string) => any }`) to avoid importing PackRegistry directly into the types file. It's optional so existing callers don't break.

- [ ] **Step 2: Extend the SQL query to include pack key and project path**

In `server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts`, modify the task query inside `queueProjectReviewPlanningConsolidation()` (lines 237-265). Change the SELECT to also fetch `t.workflow_pack_key` and `t.project_path`:

```ts
        const taskRows = db
          .prepare(
            `
          SELECT
            t.id,
            t.title,
            t.updated_at,
            t.workflow_pack_key,
            t.project_path,
            COALESCE((
              SELECT m.content
              FROM messages m
              WHERE m.task_id = t.id
                AND m.message_type = 'report'
              ORDER BY m.created_at DESC
              LIMIT 1
            ), '') AS latest_report
          FROM tasks t
          WHERE t.project_id = ?
            AND t.status = 'review'
            AND t.source_task_id IS NULL
          ORDER BY t.updated_at ASC, t.created_at ASC
          LIMIT 20
        `,
          )
          .all(projectId) as Array<{
          id: string;
          title: string;
          updated_at: number;
          latest_report: string;
          workflow_pack_key: string | null;
          project_path: string | null;
        }>;
```

- [ ] **Step 3: Add artifact context to sourceLines**

In the same function, after the `clip` helper and before the `sourceLines` construction (around line 297), add artifact enrichment. Also add the import at the top of the file:

Add import at top:
```ts
import {
  collectPackTerminalArtifacts,
  formatArtifactSummaryLine,
  buildArtifactPreview,
} from "../../../../modules/workflow/orchestration/pack-artifact-collector.ts";
```

Replace the `sourceLines` construction:

```ts
        const { packRegistry } = deps;
        const sourceLines = taskRows
          .map((task, idx) => {
            const lines = [`${idx + 1}) ${task.title}`, `- latest_report: ${clip(task.latest_report)}`];
            if (task.workflow_pack_key && task.project_path && packRegistry) {
              try {
                const artifacts = collectPackTerminalArtifacts(
                  packRegistry as any,
                  task.workflow_pack_key,
                  task.project_path,
                  300,
                );
                if (artifacts.length > 0) {
                  lines.push(`- artifacts: ${formatArtifactSummaryLine(artifacts)}`);
                  const preview = buildArtifactPreview(artifacts);
                  if (preview) lines.push(`- artifact_preview: ${preview}`);
                }
              } catch {
                // skip artifact enrichment on error
              }
            }
            return lines.join("\n");
          })
          .join("\n");
```

- [ ] **Step 4: Pass packRegistry in decision-inbox-routes.ts**

In `server/modules/routes/ops/messages/decision-inbox-routes.ts`, add `packRegistry` to the deps passed to `createProjectReviewPlanningHelpers` (around line 68-79). The `packRegistry` is available on `__ctx`:

```ts
  const { formatPlannerSummaryForDisplay, resolvePlanningLeadMeta, queueProjectReviewPlanningConsolidation } =
    createProjectReviewPlanningHelpers({
      db,
      nowMs,
      l,
      pickL,
      findTeamLeader,
      runAgentOneShot,
      chooseSafeReply,
      getAgentDisplayName,
      getProjectReviewDecisionState,
      recordProjectReviewDecisionEvent,
      packRegistry: __ctx.packRegistry ?? null,
    });
```

- [ ] **Step 5: Verify packRegistry exists on RuntimeContext**

Check that `RuntimeContext` has `packRegistry`. If not, it needs to be added. Run:

Run: `pnpm exec tsc --noEmit`

If `packRegistry` is not on `RuntimeContext`, add it to `server/types/runtime-context.ts` as:
```ts
  packRegistry?: import("../packs/pack-registry.ts").PackRegistry;
```

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/messages/decision-inbox/types.ts server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts server/modules/routes/ops/messages/decision-inbox-routes.ts
git commit -m "feat: enrich decision inbox with pack artifact context"
```

---

### Task 4: Worktree rehydration on server startup

**Files:**
- Modify: `server/modules/workflow/core/worktree/lifecycle.ts` (add `rehydrateWorktrees` export)
- Modify: `server/modules/workflow/core/worktree/lifecycle.test.ts` (add rehydration test)
- Modify: `server/modules/workflow/core.ts:52-57` (call rehydration on startup)

- [ ] **Step 1: Write the test**

Add to `server/modules/workflow/core/worktree/lifecycle.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { rehydrateWorktrees } from "./lifecycle.ts";

describe("rehydrateWorktrees", () => {
  it("populates taskWorktrees from existing worktree directories", () => {
    const taskWorktrees = new Map();
    // Mock db that returns one review task
    const mockDb = {
      prepare: vi.fn().mockReturnValue({
        all: vi.fn().mockReturnValue([
          { id: "abcdef12-3456-7890-abcd-ef1234567890", project_path: "/tmp/test-project", status: "review" },
        ]),
      }),
    };
    // This test verifies the function signature and basic flow.
    // Full integration requires actual git worktree dirs — tested manually.
    rehydrateWorktrees(mockDb as any, taskWorktrees);
    // With no actual worktree dirs on disk, map should remain empty
    expect(taskWorktrees.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- lifecycle`
Expected: FAIL — `rehydrateWorktrees` is not exported

- [ ] **Step 3: Implement rehydrateWorktrees**

Add to the bottom of `server/modules/workflow/core/worktree/lifecycle.ts`, before the final `return` in `createWorktreeLifecycleTools`, add a standalone exported function (outside the factory, since it needs db access but not appendTaskLog):

```ts
/**
 * Rehydrate the in-memory taskWorktrees map from existing worktree directories on disk.
 * Called once at server startup to restore worktree info lost by restart.
 */
export function rehydrateWorktrees(
  db: { prepare: (sql: string) => { all: (...args: unknown[]) => unknown[] } },
  taskWorktrees: Map<string, WorktreeInfo>,
): void {
  const rows = db
    .prepare(
      "SELECT id, project_path FROM tasks WHERE status IN ('review', 'in_progress') AND project_path IS NOT NULL AND TRIM(project_path) != ''",
    )
    .all() as Array<{ id: string; project_path: string }>;

  for (const row of rows) {
    if (taskWorktrees.has(row.id)) continue;
    const shortId = row.id.slice(0, 8);
    const worktreeBase = path.join(row.project_path, ".octooffice-worktrees");

    // Check main path and suffixed candidates (-1, -2, -3)
    const candidates = [
      { dir: path.join(worktreeBase, shortId), branch: `octooffice/${shortId}` },
      { dir: path.join(worktreeBase, `${shortId}-1`), branch: `octooffice/${shortId}-1` },
      { dir: path.join(worktreeBase, `${shortId}-2`), branch: `octooffice/${shortId}-2` },
      { dir: path.join(worktreeBase, `${shortId}-3`), branch: `octooffice/${shortId}-3` },
    ];

    for (const candidate of candidates) {
      if (!fs.existsSync(candidate.dir)) continue;
      try {
        execFileSync("git", ["rev-parse", "--git-dir"], {
          cwd: candidate.dir,
          stdio: "pipe",
          timeout: 5000,
        });
        const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
          cwd: candidate.dir,
          stdio: "pipe",
          timeout: 5000,
        })
          .toString()
          .trim();
        taskWorktrees.set(row.id, {
          worktreePath: candidate.dir,
          branchName: branch || candidate.branch,
          projectPath: row.project_path,
        });
        log.info(
          { taskId: shortId, worktreePath: candidate.dir, branch },
          "rehydrated worktree from disk",
        );
        break;
      } catch {
        log.warn({ taskId: shortId, dir: candidate.dir }, "worktree dir exists but is not a valid git worktree");
      }
    }
  }
}
```

Note: This function uses the existing `fs`, `path`, `execFileSync`, and `log` imports already at the top of `lifecycle.ts`.

- [ ] **Step 4: Call rehydrateWorktrees in core.ts**

In `server/modules/workflow/core.ts`, after line 52 (`const taskWorktrees = new Map<string, WorktreeInfo>();`), add:

```ts
  // Rehydrate worktree info from disk for tasks that survived a server restart
  rehydrateWorktrees(db as any, taskWorktrees);
```

And add the import at the top of `core.ts`:

```ts
import { rehydrateWorktrees } from "./core/worktree/lifecycle.ts";
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm test:api -- lifecycle`
Expected: PASS

- [ ] **Step 6: Verify no type errors**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/core/worktree/lifecycle.ts server/modules/workflow/core/worktree/lifecycle.test.ts server/modules/workflow/core.ts
git commit -m "feat: rehydrate worktree map from disk on server startup"
```

---

### Task 5: Protocol tab fallback to task logs

**Files:**
- Modify: `src/components/TerminalPanel.tsx:111-132` (fetch task logs alongside minutes)
- Modify: `src/components/TerminalPanel.tsx:748-816` (render task logs fallback)

- [ ] **Step 1: Fetch task logs when minutes tab is active**

In `src/components/TerminalPanel.tsx`, the polling logic at lines 111-132 currently only calls `fetchMeetingMinutes` when `activeTab === "minutes"`. Task logs are only fetched during terminal tab polling. Change the minutes polling to also fetch task logs:

Replace the `fetchMeetingMinutes` callback (lines 102-109):

```ts
  const fetchMeetingMinutes = useCallback(async () => {
    try {
      const rows = await api.getTaskMeetingMinutes(taskId);
      setMeetingMinutes(rows);
    } catch {
      // ignore
    }
    // Also fetch task logs for fallback display when no minutes exist
    try {
      const res = await api.getTerminal(taskId, 0, true, 30);
      if (res.ok && res.task_logs) {
        setTaskLogs((prev) => {
          const next = res.task_logs ?? [];
          const prevLast = prev.length > 0 ? prev[prev.length - 1].id : null;
          const nextLast = next.length > 0 ? next[next.length - 1].id : null;
          if (prev.length === next.length && prevLast === nextLast) return prev;
          return next;
        });
      }
    } catch {
      // ignore
    }
  }, [taskId]);
```

The `getTerminal(taskId, 0, true, 30)` call with `tailLines=0` skips the CLI log text (we don't need it), `includeLogs=true` gets task logs, and `logLimit=30` caps the entries.

- [ ] **Step 2: Replace the empty state with task log fallback**

In `src/components/TerminalPanel.tsx`, replace the minutes empty state block (around lines 748-759). Currently:

```tsx
          {meetingMinutes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center" style={{ color: "var(--th-text-muted)" }}>
              <div className="text-3xl mb-3">📝</div>
              <div className="text-sm">
                {tr(
                  "회의록이 아직 없습니다",
                  "No meeting minutes yet",
                  "会議録はまだありません",
                  "暂无会议纪要",
                  "Noch keine Protokolle",
                )}
              </div>
            </div>
```

Replace with:

```tsx
          {meetingMinutes.length === 0 ? (
            taskLogs.length > 0 ? (
              <div className="space-y-2">
                <div
                  className="rounded-lg border px-3 py-2 text-[10px]"
                  style={{
                    borderColor: "var(--th-border)",
                    background: "var(--th-bg-surface)",
                    color: "var(--th-text-secondary)",
                  }}
                >
                  {tr(
                    "진행 로그 (회의록 없음)",
                    "Progress Logs (no meeting minutes)",
                    "進捗ログ（会議録なし）",
                    "进度日志（无会议纪要）",
                    "Fortschrittsprotokolle (keine Protokolle vorhanden)",
                  )}
                </div>
                {taskLogs
                  .filter((log) => ["system", "completed", "error", "warn"].includes(log.kind))
                  .slice(-30)
                  .map((log) => (
                    <div
                      key={log.id}
                      className="rounded-md border px-2 py-1.5"
                      style={{ borderColor: "var(--th-border)", background: "var(--th-panel-bg)" }}
                    >
                      <div
                        className="mb-0.5 flex items-center gap-2 text-[10px]"
                        style={{ color: "var(--th-text-secondary)" }}
                      >
                        <span>{new Date(log.created_at).toLocaleString(locale)}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                            log.kind === "error"
                              ? "bg-red-900/50 text-red-300"
                              : log.kind === "warn"
                                ? "bg-amber-900/50 text-amber-300"
                                : log.kind === "completed"
                                  ? "bg-green-900/50 text-green-300"
                                  : "bg-cyan-900/50 text-cyan-200"
                          }`}
                        >
                          {log.kind}
                        </span>
                      </div>
                      <div
                        className="text-xs leading-relaxed whitespace-pre-wrap break-words"
                        style={{ color: "var(--th-text-primary)" }}
                      >
                        {log.message}
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div
                className="flex h-full flex-col items-center justify-center"
                style={{ color: "var(--th-text-muted)" }}
              >
                <div className="text-3xl mb-3">📝</div>
                <div className="text-sm">
                  {tr(
                    "회의록이 아직 없습니다",
                    "No meeting minutes yet",
                    "会議録はまだありません",
                    "暂无会议纪要",
                    "Noch keine Protokolle",
                  )}
                </div>
              </div>
            )
```

- [ ] **Step 3: Verify locale variable is accessible**

The `locale` variable used in `toLocaleString(locale)` must be in scope. Check if it's already defined in TerminalPanel. If not, add after the `useI18n()` call:

```ts
const locale = uiLanguage === "ko" ? "ko-KR" : uiLanguage === "ja" ? "ja-JP" : uiLanguage === "zh" ? "zh-CN" : uiLanguage === "de" ? "de-DE" : "en-US";
```

Check if the component already has a `locale` or `tr` variable from `useI18n` — if `tr` is already used (it is, per the existing code), then `locale` may need to be derived from `uiLanguage` which comes from the `useI18n` hook.

- [ ] **Step 4: Verify frontend builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add src/components/TerminalPanel.tsx
git commit -m "feat: show task logs as fallback in protocol tab when no meeting minutes exist"
```

---

### Task 6: Final verification

- [ ] **Step 1: Run all backend tests**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 2: Run all frontend tests**

Run: `pnpm test:web`
Expected: All tests pass

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Run lint**

Run: `pnpm lint`
Expected: No errors (or only pre-existing ones)

- [ ] **Step 5: Final commit if any lint fixes needed**

```bash
git add -u
git commit -m "fix: lint fixes for pack task view changes"
```
