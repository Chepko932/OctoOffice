# RuntimeContext any-Type Elimination (Phase 1 + Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate all `any` types from the RuntimeContext type system (~230 properties) and regroup into 8 domain-specific interfaces, giving full autocomplete and refactoring safety across 71 consumer files.

**Architecture:** Phase 1 replaces all `(...args: any[]) => any` and bare `any` types with real signatures derived from source files. Phase 2 reorganizes properties from the current 6 interfaces into 8 domain interfaces. Both phases are pure type-level changes — zero runtime effect.

**Tech Stack:** TypeScript 5.9 strict mode

**Spec:** `docs/superpowers/specs/2026-04-09-runtime-context-any-type-elimination-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `server/types/runtime-context.ts` | MODIFY | Replace `any` signatures in 5 Export interfaces with real types |
| `server/types/runtime-context-auto-augmented.ts` | MODIFY → REPLACE | Replace 153 `any` properties with real types, then regroup into 8 domain interfaces |
| `server/types/workflow-types.ts` | CREATE | Shared types referenced by multiple interfaces (AgentRow, OneShotRunResult, etc.) |

---

## Shared Types

Many function signatures reference types that are currently unexported or defined locally. Before fixing signatures, we need a shared types file that both the interfaces and consumers can import.

### Task 1: Create Shared Workflow Types

**Files:**
- Create: `server/types/workflow-types.ts`

- [ ] **Step 1: Read source files and extract types**

Read these files to find the type definitions:
- `server/modules/workflow/core/conversation-context-tools.ts` — `AgentRow` type (or interface)
- `server/modules/workflow/core/one-shot-runner.ts` — `OneShotRunResult`, `OneShotRunOptions`
- `server/modules/workflow/core/meeting-prompt-tools.ts` — `MeetingPromptOptions`, `MeetingTranscriptEntry`
- `server/modules/workflow/core/reply-core-tools.ts` — `ReplyKind`, `MeetingReviewDecision`
- `server/types/lang.ts` — `Lang` (should already be exported)
- `server/modules/workflow/agents/providers/oauth-tools.ts` — `DecryptedOAuthToken`
- `server/modules/workflow/agents/providers/types.ts` — `CliUsageEntry`, `CliToolStatus`
- `server/modules/routes/collab/language-policy.ts` — `L10n`
- `server/modules/routes/collab/coordination.ts` — `DirectivePolicy`

- [ ] **Step 2: Create the shared types file**

Create `server/types/workflow-types.ts` that re-exports all types needed by the runtime context interfaces. For types that are already exported from their source modules, use re-exports. For types that are defined inline or unexported, extract and export them.

```typescript
// server/types/workflow-types.ts
//
// Shared types used across RuntimeContext interfaces.
// Re-exports from source modules where possible.

export type { Lang } from "./lang.ts";

// Re-export from workflow modules — if the type is already exported from its source
// If not exported, define the type here based on the source file's definition.
// Read each source file to determine which approach to use.
```

The exact content depends on what's already exported. The subagent implementing this task must:
1. Check each source file to see if the type is already exported
2. If yes: add a re-export line
3. If no: copy the type definition into this file and export it
4. Do NOT modify the source files to add exports — that risks breaking things

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 4: Commit**

```bash
git add server/types/workflow-types.ts
git commit -m "feat: add shared workflow types file for RuntimeContext signatures"
```

---

### Task 2: Fix any Types in WorkflowCoreExports

**Files:**
- Modify: `server/types/runtime-context.ts`

- [ ] **Step 1: Read the source files for real signatures**

Read `server/modules/workflow/core.ts` (the barrel that assembles WorkflowCoreExports) and trace each function to its definition file. The key source files are:
- `server/modules/workflow/core/worktree/lifecycle.ts` — createWorktree, cleanupWorktree
- `server/modules/workflow/core/worktree/merge.ts` — mergeWorktree, mergeToDevAndCreatePR
- `server/modules/workflow/core/worktree/shared.ts` — rollbackTaskWorktree, getWorktreeDiffSummary
- `server/modules/workflow/core/project-context-tools.ts` — generateProjectContext, getRecentChanges, ensureClaudeMd, buildTaskExecutionPrompt, hasExplicitWarningFixRequest
- `server/modules/workflow/core/prompt-skills.ts` — buildAvailableSkillsPromptBlock
- `server/modules/workflow/core/cli-tools.ts` — buildAgentArgs, shouldSkipDuplicateCliOutput, clearCliOutputDedup, normalizeStreamChunk, hasStructuredJsonLines
- `server/modules/workflow/core/reply-core-tools.ts` — chooseSafeReply, summarizeForMeetingBubble, hasVisibleDiffSummary, isDeferrableReviewHold, classifyMeetingReviewDecision, wantsReviewRevision, findLatestTranscriptContentByAgent, formatMeetingTranscript
- `server/modules/workflow/core/conversation-context-tools.ts` — getRecentConversationContext, getTaskContinuationContext, extractLatestProjectMemoBlock
- `server/modules/workflow/core/meeting-prompt-tools.ts` — buildMeetingPrompt, buildDirectReplyPrompt, buildCliFailureMessage
- `server/modules/workflow/core/one-shot-runner.ts` — runAgentOneShot

- [ ] **Step 2: Replace all `(...args: any[]) => any` in WorkflowCoreExports**

In `server/types/runtime-context.ts`, find the `WorkflowCoreExports` interface and replace every `(...args: any[]) => any` signature with the real signature from the source file.

Example — change:
```typescript
createWorktree: (...args: any[]) => any;
```
to:
```typescript
createWorktree: (projectPath: string, taskId: string, agentName: string, baseBranch?: string) => string | null;
```

Do this for ALL properties in WorkflowCoreExports that have `any`. Import needed types from `./workflow-types.ts`.

Also fix the `any` types in data structures:
- `cachedCliStatus: { data: any; loadedAt: number } | null` — replace `any` with the actual structure
- `CLI_TOOLS: any[]` — replace with `CliToolInfo[]` or the actual type

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: May have errors in consumer files that were relying on `any` flexibility. Fix only if the errors are in the type file itself. Consumer file errors are expected and will be resolved naturally as they now get proper type checking.

NOTE: If `tsc` shows errors in consumer files (e.g. "Argument of type X is not assignable to parameter of type Y"), this means the signatures were **already wrong at the call sites** but hidden by `any`. Do NOT revert the type fix — these are bugs that need fixing in the consumers. For now, add `// @ts-expect-error` comments at the call sites if needed to keep the build green, with a TODO to fix them.

- [ ] **Step 4: Commit**

```bash
git add server/types/runtime-context.ts
git commit -m "feat: replace any types in WorkflowCoreExports with real signatures"
```

---

### Task 3: Fix any Types in WorkflowAgentExports

**Files:**
- Modify: `server/types/runtime-context.ts`

- [ ] **Step 1: Read the source files for real signatures**

Key source files:
- `server/modules/workflow/agents/subtask-routing.ts` — analyzeSubtaskDepartment, findExplicitDepartmentByMention, normalizeDeptAliasToken, normalizePlannerTargetDeptId, parsePlannerSubtaskAssignments, rerouteSubtasksByPlanningLeader
- `server/modules/workflow/agents/subtask-seeding.ts` — seedApprovedPlanSubtasks, seedReviewRevisionSubtasks, completeSubtaskFromCli, createSubtaskFromCli
- `server/modules/workflow/agents/cli-runtime.ts` — spawnCliAgent, parseAndCreateSubtasks
- `server/modules/workflow/agents/providers/oauth-tools.ts` — normalizeOAuthProvider, getNextOAuthLabel, getOAuthAccounts, getPreferredOAuthAccounts, getDecryptedOAuthToken, refreshGoogleToken, exchangeCopilotToken, getOAuthAccountDisplayName, getOAuthAutoSwapEnabled, markOAuthAccountFailure, markOAuthAccountSuccess, oauthProviderPrefix, prioritizeOAuthAccount, rotateOAuthAccounts, loadCodeAssistProject
- `server/modules/workflow/agents/providers/http-agent-tools.ts` — executeCopilotAgent, executeAntigravityAgent, launchHttpAgent, resolveAntigravityModel, resolveCopilotModel
- `server/modules/workflow/agents/providers/api-provider-tools.ts` — executeApiProviderAgent, launchApiProviderAgent
- `server/modules/workflow/agents/providers/process-tools.ts` — killPidTree, isPidAlive, interruptPidTree
- `server/modules/workflow/agents/providers/usage-cli-tools.ts` — fetchClaudeUsage, fetchCodexUsage, fetchGeminiUsage, execWithTimeout, detectAllCli, detectCliTool, appendTaskLog
- `server/modules/workflow/agents/providers/credential-tools.ts` — freshGeminiToken, getGeminiProjectId, fileExistsNonEmpty, jsonHasKey, readClaudeToken, readCodexTokens, readGeminiCreds, readGeminiCredsFromFile, readGeminiCredsFromKeychain
- `server/modules/workflow/agents/providers/stream-tools.ts` — parseGeminiSSEStream, parseHttpAgentSubtasks, parseSSEStream

- [ ] **Step 2: Replace all `(...args: any[]) => any` in WorkflowAgentExports**

Same approach as Task 2. Read source file, transcribe real signature, import needed types.

Also fix data structure `any` types:
- `cachedModels: { data: Record<string, string[]>; loadedAt: number } | null` — already typed, verify
- `cachedCliStatus: { data: any; loadedAt: number } | null` — replace `any`
- `CLI_TOOLS: any[]` — replace with real type
- `taskExecutionSessions: Map<string, any>` — replace with `Map<string, TaskExecutionSessionState>`

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Handle errors same as Task 2.

- [ ] **Step 4: Commit**

```bash
git add server/types/runtime-context.ts
git commit -m "feat: replace any types in WorkflowAgentExports with real signatures"
```

---

### Task 4: Fix any Types in WorkflowOrchestrationExports, RouteCollabExports, RouteOpsExports

**Files:**
- Modify: `server/types/runtime-context.ts`

- [ ] **Step 1: Read source files for WorkflowOrchestrationExports**

Key source files:
- `server/modules/workflow/orchestration/session-review-tools.ts`
- `server/modules/workflow/orchestration/progress-notify-tools.ts`
- `server/modules/workflow/orchestration/planning-archive-tools.ts`
- `server/modules/workflow/orchestration/execution-start-task.ts`
- `server/modules/workflow/orchestration/planned-approval.ts`
- `server/modules/workflow/orchestration/meetings/presence.ts`
- `server/modules/workflow/orchestration/run-complete-handler.ts`
- `server/modules/workflow/orchestration/review-finalize-tools.ts`

- [ ] **Step 2: Replace all `(...args: any[]) => any` in WorkflowOrchestrationExports**

~15 properties to fix.

- [ ] **Step 3: Read source files for RouteCollabExports**

Key source files:
- `server/modules/routes/collab.ts` (barrel file)
- `server/modules/routes/collab/language-policy.ts`
- `server/modules/routes/collab/announcement-response.ts`
- `server/modules/routes/collab/coordination.ts`
- `server/modules/routes/collab/subtask-delegation.ts`
- `server/modules/routes/collab/subtask-summary.ts`
- `server/modules/routes/collab/direct-chat-handlers.ts`

- [ ] **Step 4: Replace all `(...args: any[]) => any` in RouteCollabExports**

~25 properties to fix.

- [ ] **Step 5: Read source files for RouteOpsExports**

- `server/modules/routes/ops/terminal/pretty-stream-json.ts`
- `server/modules/routes/ops/worktrees-and-usage.ts`

- [ ] **Step 6: Replace all `(...args: any[]) => any` in RouteOpsExports**

2 properties to fix.

- [ ] **Step 7: Run type check**

Run: `pnpm exec tsc --noEmit`
Handle errors same as Task 2.

- [ ] **Step 8: Commit**

```bash
git add server/types/runtime-context.ts
git commit -m "feat: replace any types in Orchestration, Collab, Ops exports"
```

---

### Task 5: Fix any Types in RuntimeContextAutoAugmented

**Files:**
- Modify: `server/types/runtime-context-auto-augmented.ts`

This is the largest single task — 153 properties all typed as `any`.

- [ ] **Step 1: Remove dead properties**

Remove these 2 properties that are not defined anywhere in the codebase:
- `ROLE_PRIORITY`
- `handleSubtaskDelegationBatchComplete`

- [ ] **Step 2: Type the constants**

For each constant property, read the source file and determine the type. Constants are straightforward:
- `ANSI_ESCAPE_REGEX: RegExp`
- `ANTIGRAVITY_DEFAULT_PROJECT: string`
- `ANTIGRAVITY_ENDPOINTS: Record<string, string>` (verify)
- `CLI_SPINNER_LINE_REGEX: RegExp`
- `COLLABORATION_SUBTASK_PREFIXES: string[]` (verify)
- `CONTEXT_IGNORE_DIRS: Set<string>` (verify)
- `CONTEXT_IGNORE_FILES: Set<string>` (verify)
- `EXECUTION_CONTINUITY_POLICY_LINES: string[]` (verify)
- `GEMINI_OAUTH_CLIENT_ID: string`
- `GEMINI_OAUTH_CLIENT_SECRET: string`
- `GEMINI_PROJECT_TTL: number`
- `MVP_CODE_REVIEW_POLICY_BASE_LINES: string[]` (verify)
- `REMEDIATION_SUBTASK_PREFIXES: string[]` (verify)
- `ROLE_LABEL: Record<string, string>` (verify)
- `ROLE_LABEL_L10N: Record<string, Record<string, string>>` (verify)
- `SKILLS_CACHE_TTL: number`
- `SUPPORTED_LANGS: readonly string[]` (verify)
- `WARNING_FIX_OVERRIDE_LINE: string`
- `localeInstruction: string` (verify)

Read each source file to confirm the exact type. The annotations above are educated guesses — verify each one.

- [ ] **Step 3: Type the cache/map properties**

- `antigravityProjectCache: Map<string, ...>` (read source)
- `cachedCliModels: { data: Record<string, string[]>; loadedAt: number } | null` (read source)
- `cachedSkills: { data: ...; loadedAt: number } | null` (read source)
- `cliOutputDedupCache: Map<string, ...>` (read source)
- `copilotTokenCache: Map<string, ...>` (read source)
- `geminiProjectCache: Map<string, ...>` (read source)
- `oauthDispatchCursor: Map<string, number>` (read source)
- `plannerSubtaskRoutingInFlight: Set<string>` (read source)
- `progressTimers: Map<string, ...>` (read source)
- `reviewInFlight: Map<string, ...>` (read source)
- `reviewRoundState: Map<string, ...>` (read source)

- [ ] **Step 4: Type the function properties**

For each function property (~100), read the source file and transcribe the real signature. Use the property-to-source mapping from the spec:

Key source files for auto-augmented functions (grouped by domain):
- `server/modules/workflow/orchestration/meetings/minutes.ts` — appendMeetingMinuteEntry, appendTaskProjectMemo, appendTaskReviewFinalMemo, beginMeetingMinutes, collectPlannedActionItems, collectRevisionMemoItems, finishMeetingMinutes, loadRecentReviewRevisionMemoItems, normalizeRevisionMemoNote, reserveReviewRevisionMemoItems
- `server/modules/workflow/orchestration/meetings/presence.ts` — callLeadersToCeoOffice, dismissLeadersFromCeoOffice, emitMeetingSpeech, markAgentInMeeting
- `server/modules/workflow/orchestration/meetings/leader-selection.ts` — getAllActiveTeamLeaders, getLeadersByDepartmentIds, getTaskRelatedDepartmentIds, getTaskReviewLeaders
- `server/modules/workflow/orchestration/meetings/review-consensus.ts` — startReviewConsensusMeeting
- `server/modules/workflow/orchestration/session-review-tools.ts` — getReviewRoundMode, getTaskStatusById, scheduleNextReviewRound
- `server/modules/routes/collab/language-policy.ts` — classifyIntent, getFlairs, pickRandom
- `server/modules/routes/collab/chat-response.ts` — generateChatReply
- `server/modules/routes/collab/announcement-response.ts` — generateAnnouncementReply
- `server/modules/routes/collab/direct-chat-task-flow.ts` — createDirectAgentTaskAndRun
- `server/modules/routes/collab/direct-chat-intent-utils.ts` — shouldTreatDirectChatAsTask
- `server/modules/routes/collab/subtask-delegation-prompt.ts` — buildSubtaskDelegationPrompt
- `server/modules/routes/collab/subtask-delegation-batch.ts` — delegateSubtaskBatch
- `server/modules/routes/collab/subtask-delegation.ts` — finalizeDelegatedSubtasks, hasOpenForeignSubtasks, maybeNotifyAllSubtasksComplete
- `server/modules/routes/collab/subtask-summary.ts` — getSubtaskDeptExecutionPriority, getTaskSubtaskProgressSummary, groupSubtasksByTargetDepartment, hasAnyPrefix, orderSubtaskQueuesByDepartment
- `server/modules/routes/collab/coordination.ts` — detectProjectPath, getDefaultProjectRoot, getLatestKnownProjectPath, resolveDirectiveProjectPath, handleSubtaskDelegationComplete
- `server/modules/routes/collab/coordination/cross-dept-subtasks.ts` — deriveSubtaskStateFromDelegatedTask, linkCrossDeptTaskToParentSubtask, pickUnlinkedTargetSubtask, syncSubtaskWithDelegatedTask
- `server/modules/routes/collab/coordination/cross-dept-cooperation.ts` — startCrossDeptCooperation
- `server/modules/routes/collab/coordination/report-routing.ts` — detectReportOutputFormat, pickPlanningReportAssignee, stripReportRequestPrefix
- `server/modules/routes/ops/oauth/helpers.ts` — consumeOAuthState, handleGitHubCallback, handleGoogleAntigravityCallback, startGitHubOAuth, startGoogleAntigravityOAuth, upsertOAuthCredential
- `server/modules/routes/ops/oauth/status.ts` — buildOAuthStatus
- `server/modules/routes/ops/models-routes.ts` — fetchGeminiModels, fetchOpenCodeModels, readCodexModelsCache, toModelInfo
- `server/modules/routes/ops/skills/catalog-routes.ts` — fetchSkillsFromSite
- `server/modules/routes/ops/worktrees-and-usage.ts` — readCliUsageFromDb
- `server/modules/routes/core/projects/context-routes.ts` — detectTechStack, getKeyFiles
- `server/modules/routes/core/update-auto/register.ts` — buildHealthPayload
- `server/modules/workflow/core/reply-core-tools.ts` — fallbackTurnReply, hasApprovalAgreementSignal, isHardBlockSignal, isInternalWorkNarration, isMvpDeferralSignal, formatMeetingTranscript
- `server/modules/workflow/core/conversation-context-tools.ts` — extractLatestProjectMemoBlock
- `server/modules/workflow/core/project-context-tools.ts` — buildFileTree, buildMvpCodeReviewPolicyBlock, buildProjectContextContent
- `server/modules/workflow/agents/subtask-routing.ts` — findExplicitDepartmentByMention, normalizeDeptAliasToken, normalizePlannerTargetDeptId, parsePlannerSubtaskAssignments, rerouteSubtasksByPlanningLeader
- `server/modules/workflow/agents/providers/credential-tools.ts` — freshGeminiToken, getGeminiProjectId, fileExistsNonEmpty, jsonHasKey, readClaudeToken, readCodexTokens, readGeminiCreds, readGeminiCredsFromFile, readGeminiCredsFromKeychain
- `server/modules/workflow/agents/providers/oauth-tools.ts` — getOAuthAccountDisplayName, getOAuthAutoSwapEnabled, loadCodeAssistProject, markOAuthAccountFailure, markOAuthAccountSuccess, oauthProviderPrefix, prioritizeOAuthAccount, rotateOAuthAccounts, exchangeCopilotToken
- `server/modules/workflow/agents/providers/http-agent-tools.ts` — resolveAntigravityModel, resolveCopilotModel
- `server/modules/workflow/agents/providers/stream-tools.ts` — parseGeminiSSEStream, parseHttpAgentSubtasks, parseSSEStream
- `server/modules/workflow/agents/providers/usage-cli-tools.ts` — detectCliTool
- `server/types/lang.ts` — isLang
- `server/server-main.ts` — readSettingString

For each function: open the source file, find the function declaration, and transcribe the parameter names + types + return type.

- [ ] **Step 5: Type the reference/local-var properties**

These are values that are assigned at runtime but should have known types:
- `deptCount: number`
- `isGitRepo: (path: string) => boolean` (verify — listed as local-var but used as function)
- `executeApiProviderAgent: (...)` (reference to function in another module)
- `launchApiProviderAgent: (...)` (reference)
- `normalizeConversationReply: (...)` (reference)
- `reviewInFlight: Map<string, boolean>` (verify)
- `reviewRoundState: Map<string, ReviewRoundState>` (verify)

- [ ] **Step 6: Run type check**

Run: `pnpm exec tsc --noEmit`
This will likely surface real type errors in consumer files. Handle as in Task 2.

- [ ] **Step 7: Commit**

```bash
git add server/types/runtime-context-auto-augmented.ts
git commit -m "feat: replace 153 any types in RuntimeContextAutoAugmented with real signatures"
```

---

### Task 6: Phase 2 — Regroup Into Domain Interfaces

**Files:**
- Modify: `server/types/runtime-context-auto-augmented.ts` → rename to `server/types/runtime-context-domains.ts`
- Modify: `server/types/runtime-context.ts`

- [ ] **Step 1: Create domain interfaces**

Replace the single `RuntimeContextAutoAugmented` interface with 8 domain interfaces. Move properties from the old interface and from the 5 Export interfaces into the appropriate domain:

```typescript
// server/types/runtime-context-domains.ts

export interface OAuthContext { /* ~30 properties from oauth-tools, credential-tools, oauth helpers */ }
export interface MessagingContext { /* ~15 properties from language-policy, chat/announcement response */ }
export interface TaskExecutionContext { /* ~25 properties from project-context-tools, cli-tools */ }
export interface DelegationContext { /* ~30 properties from subtask-delegation, coordination */ }
export interface MeetingContext { /* ~18 properties from meetings/minutes, presence, leader-selection */ }
export interface ReviewContext { /* ~12 properties from session-review-tools, reply-core-tools */ }
export interface ProjectContext { /* ~12 properties from coordination, context-routes */ }
export interface UtilContext { /* ~28 properties from language-policy, models-routes, misc */ }
```

Use the property-to-module mapping from the spec to assign each property to the correct domain interface.

Data structures from the old Export interfaces (wsClients, activeProcesses, stopRequestedTasks, etc.) stay in `BaseRuntimeContext` or a new `WorkflowStateContext`.

- [ ] **Step 2: Update RuntimeContext union type**

In `server/types/runtime-context.ts`, replace:
```typescript
export type RuntimeContext = BaseRuntimeContext &
  WorkflowCoreExports &
  WorkflowAgentExports &
  WorkflowOrchestrationExports &
  RouteCollabExports &
  RouteOpsExports &
  RuntimeContextAutoAugmented;
```

With:
```typescript
export type RuntimeContext = BaseRuntimeContext &
  OAuthContext &
  MessagingContext &
  TaskExecutionContext &
  DelegationContext &
  MeetingContext &
  ReviewContext &
  ProjectContext &
  UtilContext;
```

The old Export interfaces can remain as intermediate types that map to the new domains, or be removed if all properties are redistributed.

- [ ] **Step 3: Update import in runtime-context.ts**

Change the import from `runtime-context-auto-augmented` to `runtime-context-domains`.

- [ ] **Step 4: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No new errors — the union type still contains all the same properties.

- [ ] **Step 5: Run full test suite**

Run: `pnpm test`
Expected: All tests pass (pure type-level change, zero runtime effect).

- [ ] **Step 6: Commit**

```bash
git add server/types/
git commit -m "feat: regroup RuntimeContext into 8 domain interfaces"
```

---

### Task 7: Full Verification

- [ ] **Step 1: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors (or only pre-existing ones)

- [ ] **Step 2: Run full test suite**

Run: `pnpm test`
Expected: All tests pass

- [ ] **Step 3: Run linter**

Run: `pnpm lint`
Expected: No new errors

- [ ] **Step 4: Verify any count**

Run: `grep -c ": any" server/types/runtime-context.ts server/types/runtime-context-auto-augmented.ts server/types/runtime-context-domains.ts 2>/dev/null`
Expected: Zero or near-zero `any` types remaining

- [ ] **Step 5: Format and commit if needed**

```bash
pnpm format -- server/types/
git add server/types/
git commit -m "style: format runtime context type files"
```
