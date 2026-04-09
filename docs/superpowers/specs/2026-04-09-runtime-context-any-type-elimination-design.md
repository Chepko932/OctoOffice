# RuntimeContext any-Type Elimination Design

**Date:** 2026-04-09
**Status:** Approved
**Scope:** Eliminate 153 `any`-typed properties, break up RuntimeContext god-object into domain modules, resolve circular dependencies

## Problem

`server/types/runtime-context-auto-augmented.ts` contains 153 properties all typed as `any`. An additional ~50 `any` signatures exist in the typed Export interfaces (`WorkflowCoreExports`, `WorkflowAgentExports`, `WorkflowOrchestrationExports`, `RouteCollabExports`). This defeats TypeScript strict mode, breaks autocomplete/IntelliSense, and makes refactoring dangerous across 71 consumer files.

The root cause is a god-object (`runtimeContext`) assembled in `server-main.ts` via `Object.assign()`, with a deferred proxy to work around circular dependencies between Routes and Workflow modules. Instead of fixing the dependency graph, types were loosened to `any`.

## Design

Four phases, each independently deployable and testable.

### Phase 1: Fix Types (No Architecture Change)

Replace all `any` signatures in `RuntimeContextAutoAugmented` and the 5 Export interfaces with real types derived from their source files.

**Approach:** For each property, read the function signature from its source file and transcribe it into the interface.

**Dead properties to remove (2):**
- `ROLE_PRIORITY` — not defined anywhere in codebase
- `handleSubtaskDelegationBatchComplete` — not defined anywhere in codebase

**Result:** Zero `any` in `runtime-context*.ts`. Autocomplete and refactoring safety immediately available. No runtime changes.

#### Property-to-Source Mapping

Complete mapping of all 153 properties to their source files, grouped by proposed domain module:

**OAuthContext (~20 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `ANTIGRAVITY_DEFAULT_PROJECT` | `workflow/agents/providers/oauth-tools.ts` | const |
| `ANTIGRAVITY_ENDPOINTS` | `workflow/agents/providers/oauth-tools.ts` | const |
| `GEMINI_OAUTH_CLIENT_ID` | `workflow/agents/providers/credential-tools.ts` | const |
| `GEMINI_OAUTH_CLIENT_SECRET` | `workflow/agents/providers/credential-tools.ts` | const |
| `GEMINI_PROJECT_TTL` | `workflow/agents/providers/credential-tools.ts` | const |
| `antigravityProjectCache` | `workflow/agents/providers/oauth-tools.ts` | cache |
| `copilotTokenCache` | `workflow/agents/providers/http-agent-tools.ts` | cache |
| `geminiProjectCache` | `workflow/agents/providers/credential-tools.ts` | cache |
| `oauthDispatchCursor` | `workflow/agents/providers/oauth-tools.ts` | cache |
| `exchangeCopilotToken` | `workflow/agents/providers/oauth-tools.ts` | function |
| `freshGeminiToken` | `workflow/agents/providers/credential-tools.ts` | function |
| `getGeminiProjectId` | `workflow/agents/providers/credential-tools.ts` | function |
| `getOAuthAccountDisplayName` | `workflow/agents/providers/oauth-tools.ts` | function |
| `getOAuthAutoSwapEnabled` | `workflow/agents/providers/oauth-tools.ts` | function |
| `loadCodeAssistProject` | `workflow/agents/providers/oauth-tools.ts` | function |
| `markOAuthAccountFailure` | `workflow/agents/providers/oauth-tools.ts` | function |
| `markOAuthAccountSuccess` | `workflow/agents/providers/oauth-tools.ts` | function |
| `oauthProviderPrefix` | `workflow/agents/providers/oauth-tools.ts` | function |
| `prioritizeOAuthAccount` | `workflow/agents/providers/oauth-tools.ts` | function |
| `rotateOAuthAccounts` | `workflow/agents/providers/oauth-tools.ts` | function |
| `fileExistsNonEmpty` | `workflow/agents/providers/credential-tools.ts` | function |
| `jsonHasKey` | `workflow/agents/providers/credential-tools.ts` | function |
| `readClaudeToken` | `workflow/agents/providers/credential-tools.ts` | function |
| `readCodexTokens` | `workflow/agents/providers/credential-tools.ts` | function |
| `readGeminiCreds` | `workflow/agents/providers/credential-tools.ts` | function |
| `readGeminiCredsFromFile` | `workflow/agents/providers/credential-tools.ts` | function |
| `readGeminiCredsFromKeychain` | `workflow/agents/providers/credential-tools.ts` | function |
| `buildOAuthStatus` | `routes/ops/oauth/status.ts` | function |
| `consumeOAuthState` | `routes/ops/oauth/helpers.ts` | function |
| `handleGitHubCallback` | `routes/ops/oauth/helpers.ts` | function |
| `handleGoogleAntigravityCallback` | `routes/ops/oauth/helpers.ts` | function |
| `startGitHubOAuth` | `routes/ops/oauth/helpers.ts` | function |
| `startGoogleAntigravityOAuth` | `routes/ops/oauth/helpers.ts` | function |
| `upsertOAuthCredential` | `routes/ops/oauth/helpers.ts` | function |

**MessagingContext (~15 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `ROLE_LABEL` | `routes/collab/language-policy.ts` | const |
| `ROLE_LABEL_L10N` | `routes/collab/language-policy.ts` | const |
| `localeInstruction` | `routes/collab/direct-chat-project-binding.ts` | const |
| `classifyIntent` | `routes/collab/language-policy.ts` | function |
| `generateAnnouncementReply` | `routes/collab/announcement-response.ts` | function |
| `generateChatReply` | `routes/collab/chat-response.ts` | function |
| `getFlairs` | `routes/collab/language-policy.ts` | function |
| `normalizeConversationReply` | `workflow/orchestration.ts` | reference |
| `pickRandom` | `routes/collab/language-policy.ts` | function |
| `shouldTreatDirectChatAsTask` | `routes/collab/direct-chat-intent-utils.ts` | function |
| `createDirectAgentTaskAndRun` | `routes/collab/direct-chat-task-flow.ts` | function |
| `fallbackTurnReply` | `workflow/core/reply-core-tools.ts` | function |
| `scheduleAgentReply` | `routes/collab.ts` | function |
| `resetDirectChatState` | `routes/collab.ts` | function |

**TaskExecutionContext (~25 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `ANSI_ESCAPE_REGEX` | `workflow/core/interrupt-injection-tools.ts` | const |
| `CLI_SPINNER_LINE_REGEX` | `workflow/core/cli-tools.ts` | const |
| `CONTEXT_IGNORE_DIRS` | `workflow/core/project-context-tools.ts` | const |
| `CONTEXT_IGNORE_FILES` | `workflow/core/project-context-tools.ts` | const |
| `EXECUTION_CONTINUITY_POLICY_LINES` | `workflow/core/project-context-tools.ts` | const |
| `MVP_CODE_REVIEW_POLICY_BASE_LINES` | `workflow/core/project-context-tools.ts` | const |
| `WARNING_FIX_OVERRIDE_LINE` | `workflow/core/project-context-tools.ts` | const |
| `cliOutputDedupCache` | `workflow/core/cli-tools.ts` | cache |
| `buildFileTree` | `workflow/core/project-context-tools.ts` | function |
| `buildMvpCodeReviewPolicyBlock` | `workflow/core/project-context-tools.ts` | function |
| `buildProjectContextContent` | `workflow/core/project-context-tools.ts` | function |
| `buildSubtaskDelegationPrompt` | `routes/collab/subtask-delegation-prompt.ts` | function |
| `completeSubtaskFromCli` | `workflow/agents/subtask-seeding.ts` | function |
| `createSubtaskFromCli` | `workflow/agents/subtask-seeding.ts` | function |
| `extractLatestProjectMemoBlock` | `workflow/core/conversation-context-tools.ts` | function |
| `parseAndCreateSubtasks` | `workflow/agents/cli-runtime.ts` | function |
| `resolveAntigravityModel` | `workflow/agents/providers/http-agent-tools.ts` | function |
| `resolveCopilotModel` | `workflow/agents/providers/http-agent-tools.ts` | function |
| `parseGeminiSSEStream` | `workflow/agents/providers/stream-tools.ts` | function |
| `parseHttpAgentSubtasks` | `workflow/agents/providers/stream-tools.ts` | function |
| `parseSSEStream` | `workflow/agents/providers/stream-tools.ts` | function |
| `executeApiProviderAgent` | `routes/collab.ts` | reference |
| `launchApiProviderAgent` | `routes/core.ts` | reference |
| `buildAvailableSkillsPromptBlock` | `routes/core.ts` | const |
| `buildHealthPayload` | `routes/core/update-auto/register.ts` | const |

**DelegationContext (~20 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `COLLABORATION_SUBTASK_PREFIXES` | `routes/collab/subtask-summary.ts` | const |
| `REMEDIATION_SUBTASK_PREFIXES` | `routes/collab/subtask-summary.ts` | const |
| `deptCount` | `routes/collab/subtask-delegation.ts` | local-var |
| `plannerSubtaskRoutingInFlight` | `workflow/agents/subtask-routing.ts` | cache |
| `delegateSubtaskBatch` | `routes/collab/subtask-delegation-batch.ts` | function |
| `deriveSubtaskStateFromDelegatedTask` | `routes/collab/coordination/cross-dept-subtasks.ts` | function |
| `detectTargetDepartments` | `routes/collab.ts` | function |
| `detectMentions` | `routes/collab.ts` | function |
| `finalizeDelegatedSubtasks` | `routes/collab/subtask-delegation.ts` | function |
| `findExplicitDepartmentByMention` | `workflow/agents/subtask-routing.ts` | function |
| `getSubtaskDeptExecutionPriority` | `routes/collab/subtask-summary.ts` | function |
| `getTaskSubtaskProgressSummary` | `routes/collab/subtask-summary.ts` | function |
| `groupSubtasksByTargetDepartment` | `routes/collab/subtask-summary.ts` | function |
| `handleMentionDelegation` | `routes/collab.ts` | function |
| `handleSubtaskDelegationComplete` | `routes/collab/coordination.ts` | reference |
| `hasAnyPrefix` | `routes/collab/subtask-summary.ts` | function |
| `hasOpenForeignSubtasks` | `routes/collab/subtask-delegation.ts` | function |
| `linkCrossDeptTaskToParentSubtask` | `routes/collab/coordination/cross-dept-subtasks.ts` | function |
| `maybeNotifyAllSubtasksComplete` | `routes/collab/subtask-delegation.ts` | function |
| `normalizeDeptAliasToken` | `workflow/agents/subtask-routing.ts` | function |
| `normalizePlannerTargetDeptId` | `workflow/agents/subtask-routing.ts` | function |
| `orderSubtaskQueuesByDepartment` | `routes/collab/subtask-summary.ts` | function |
| `parsePlannerSubtaskAssignments` | `workflow/agents/subtask-routing.ts` | function |
| `pickUnlinkedTargetSubtask` | `routes/collab/coordination/cross-dept-subtasks.ts` | function |
| `processSubtaskDelegations` | `routes/collab.ts` | function |
| `reconcileCrossDeptSubtasks` | `routes/collab.ts` | function |
| `recoverCrossDeptQueueAfterMissingCallback` | `routes/collab.ts` | function |
| `rerouteSubtasksByPlanningLeader` | `workflow/agents/subtask-routing.ts` | function |
| `startCrossDeptCooperation` | `routes/collab/coordination/cross-dept-cooperation.ts` | function |
| `syncSubtaskWithDelegatedTask` | `routes/collab/coordination/cross-dept-subtasks.ts` | function |
| `formatTaskSubtaskProgressSummary` | `routes/collab.ts` | function |

**MeetingContext (~15 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `appendMeetingMinuteEntry` | `workflow/orchestration/meetings/minutes.ts` | function |
| `appendTaskProjectMemo` | `workflow/orchestration/meetings/minutes.ts` | function |
| `appendTaskReviewFinalMemo` | `workflow/orchestration/meetings/minutes.ts` | function |
| `beginMeetingMinutes` | `workflow/orchestration/meetings/minutes.ts` | function |
| `callLeadersToCeoOffice` | `workflow/orchestration/meetings/presence.ts` | function |
| `collectPlannedActionItems` | `workflow/orchestration/meetings/minutes.ts` | function |
| `collectRevisionMemoItems` | `workflow/orchestration/meetings/minutes.ts` | function |
| `dismissLeadersFromCeoOffice` | `workflow/orchestration/meetings/presence.ts` | function |
| `emitMeetingSpeech` | `workflow/orchestration/meetings/presence.ts` | function |
| `finishMeetingMinutes` | `workflow/orchestration/meetings/minutes.ts` | function |
| `getAllActiveTeamLeaders` | `workflow/orchestration/meetings/leader-selection.ts` | function |
| `getLeadersByDepartmentIds` | `workflow/orchestration/meetings/leader-selection.ts` | function |
| `getTaskRelatedDepartmentIds` | `workflow/orchestration/meetings/leader-selection.ts` | function |
| `getTaskReviewLeaders` | `workflow/orchestration/meetings/leader-selection.ts` | function |
| `loadRecentReviewRevisionMemoItems` | `workflow/orchestration/meetings/minutes.ts` | function |
| `markAgentInMeeting` | `workflow/orchestration/meetings/presence.ts` | function |
| `normalizeRevisionMemoNote` | `workflow/orchestration/meetings/minutes.ts` | function |
| `reserveReviewRevisionMemoItems` | `workflow/orchestration/meetings/minutes.ts` | function |

**ReviewContext (~15 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `progressTimers` | `workflow/orchestration.ts` | cache |
| `reviewInFlight` | `workflow/orchestration/meetings.ts` | reference |
| `reviewRoundState` | `workflow/orchestration/meetings.ts` | reference |
| `getReviewRoundMode` | `workflow/orchestration/session-review-tools.ts` | function |
| `getTaskStatusById` | `workflow/orchestration/session-review-tools.ts` | function |
| `scheduleNextReviewRound` | `workflow/orchestration/session-review-tools.ts` | function |
| `startReviewConsensusMeeting` | `workflow/orchestration/meetings/review-consensus.ts` | function |
| `hasApprovalAgreementSignal` | `workflow/core/reply-core-tools.ts` | function |
| `isHardBlockSignal` | `workflow/core/reply-core-tools.ts` | function |
| `isInternalWorkNarration` | `workflow/core/reply-core-tools.ts` | function |
| `isMvpDeferralSignal` | `workflow/core/reply-core-tools.ts` | function |
| `formatMeetingTranscript` | `workflow/core/reply-core-tools.ts` | function |

**ProjectContext (~15 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `detectProjectPath` | `routes/collab/coordination.ts` | function |
| `detectTechStack` | `routes/core/projects/context-routes.ts` | function |
| `getDefaultProjectRoot` | `routes/collab/coordination.ts` | function |
| `getKeyFiles` | `routes/core/projects/context-routes.ts` | function |
| `getLatestKnownProjectPath` | `routes/collab/coordination.ts` | function |
| `resolveDirectiveProjectPath` | `routes/collab/coordination.ts` | function |
| `resolveProjectPath` | `routes/collab.ts` | function |
| `isGitRepo` | `routes/core/agents/spawn.ts` | local-var |
| `detectReportOutputFormat` | `routes/collab/coordination/report-routing.ts` | function |
| `handleReportRequest` | `routes/collab.ts` | function |
| `pickPlanningReportAssignee` | `routes/collab/coordination/report-routing.ts` | function |
| `stripReportRequestPrefix` | `routes/collab/coordination/report-routing.ts` | function |

**UtilContext (~28 properties)**

| Property | Source File | Type |
|----------|------------|------|
| `SKILLS_CACHE_TTL` | `routes/ops/skills/catalog-routes.ts` | const |
| `SUPPORTED_LANGS` | `types/lang.ts` | const |
| `cachedCliModels` | `routes/ops/models-routes.ts` | cache |
| `cachedSkills` | `routes/ops/skills/catalog-routes.ts` | cache |
| `isLang` | `types/lang.ts` | function |
| `readSettingString` | `server-main.ts` | const |
| `readTimeoutMsEnv` | `workflow/core.ts` | function |
| `readCliUsageFromDb` | `routes/ops/worktrees-and-usage.ts` | function |
| `readCodexModelsCache` | `routes/ops/models-routes.ts` | function |
| `fetchGeminiModels` | `routes/ops/models-routes.ts` | function |
| `fetchOpenCodeModels` | `routes/ops/models-routes.ts` | function |
| `fetchSkillsFromSite` | `routes/ops/skills/catalog-routes.ts` | function |
| `toModelInfo` | `routes/ops/models-routes.ts` | function |
| `detectCliTool` | `workflow/agents/providers/usage-cli-tools.ts` | function |
| `findBestSubordinate` | `routes/collab.ts` | function |
| `findTeamLeader` | `routes/collab.ts` | function |
| `getDeptName` | `routes/collab.ts` | function |
| `getDeptRoleConstraint` | `routes/collab.ts` | function |
| `getRoleLabel` | `routes/collab.ts` | function |
| `normalizeTextField` | `routes/collab.ts` | function |
| `analyzeDirectivePolicy` | `routes/collab.ts` | function |
| `shouldExecuteDirectiveDelegation` | `routes/collab.ts` | function |
| `handleTaskDelegation` | `routes/collab.ts` | function |
| `archivePlanningConsolidatedReport` | `workflow/orchestration/planning-archive-tools.ts` | function |
| `seedApprovedPlanSubtasks` | `workflow/agents/subtask-seeding.ts` | function |
| `seedReviewRevisionSubtasks` | `workflow/agents/subtask-seeding.ts` | function |
| `analyzeSubtaskDepartment` | `workflow/agents/subtask-seeding.ts` | function |
| `getPreferredLanguage` | `routes/collab.ts` | function |
| `resolveLang` | `routes/collab.ts` | function |
| `detectLang` | `routes/collab.ts` | function |
| `l` | `routes/collab.ts` | function |
| `pickL` | `routes/collab.ts` | function |

### Phase 2: Group Into Domain Interfaces

Reorganize properties from `RuntimeContextAutoAugmented` and the 5 existing Export interfaces into the 8 domain interfaces above. Pure type-level change — same runtime object, same behavior.

**Before:**
```ts
type RuntimeContext = BaseRuntimeContext
  & WorkflowCoreExports
  & WorkflowAgentExports
  & WorkflowOrchestrationExports
  & RouteCollabExports
  & RouteOpsExports
  & RuntimeContextAutoAugmented;
```

**After:**
```ts
type RuntimeContext = BaseRuntimeContext
  & OAuthContext
  & MessagingContext
  & TaskExecutionContext
  & DelegationContext
  & MeetingContext
  & ReviewContext
  & ProjectContext
  & UtilContext;
```

Old interfaces (`WorkflowCoreExports` etc.) are removed. Their properties redistribute into the 8 domain interfaces plus `BaseRuntimeContext` (which absorbs data structures like `wsClients`, `activeProcesses`, `stopRequestedTasks`).

**Result:** Same `RuntimeContext` union type, but semantically organized. `runtime-context-auto-augmented.ts` still exists but only re-exports from domain interfaces.

### Phase 3: Extract Modules

Each domain interface becomes a standalone module with a creation function:

```
server/contexts/
  oauth-context.ts
  messaging-context.ts
  task-execution-context.ts
  delegation-context.ts
  meeting-context.ts
  review-context.ts
  project-context.ts
  util-context.ts
  registry.ts
  index.ts
```

Each module exports:
```ts
export interface OAuthContext { /* typed properties */ }
export function createOAuthContext(deps: OAuthDeps): OAuthContext { ... }
```

**Dependency Hierarchy (Layered):**

```
BaseContext (db, app, config)
  └→ UtilContext (constants, helpers)
      └→ OAuthContext (token management)
      └→ ProjectContext (file/project tools)
          └→ MessagingContext (chat, announcements)
          └→ TaskExecutionContext (prompt building, CLI)
              └→ DelegationContext (subtask routing)
              └→ MeetingContext (minutes, presence)
                  └→ ReviewContext (review rounds, consensus)
```

**Typed Registry for Circular Cases:**

```ts
// server/contexts/registry.ts
interface ContextMap {
  oauth: OAuthContext;
  messaging: MessagingContext;
  taskExecution: TaskExecutionContext;
  delegation: DelegationContext;
  meeting: MeetingContext;
  review: ReviewContext;
  project: ProjectContext;
  util: UtilContext;
}

class ContextRegistry {
  private contexts = new Map<string, unknown>();

  register<K extends keyof ContextMap>(key: K, ctx: ContextMap[K]): void {
    this.contexts.set(key, ctx);
  }

  get<K extends keyof ContextMap>(key: K): ContextMap[K] {
    const ctx = this.contexts.get(key);
    if (!ctx) throw new Error(`Context "${key}" not registered yet`);
    return ctx as ContextMap[K];
  }
}
```

Used only for the Routes ↔ Workflow circular dependency. Most modules use direct parameter passing.

**Assembly in server-main.ts:**

```ts
const registry = new ContextRegistry();
const base = createBaseContext(db, app, config);
const util = createUtilContext(base);
registry.register("util", util);

const oauth = createOAuthContext({ base, util });
registry.register("oauth", oauth);

const project = createProjectContext({ base, util });
registry.register("project", project);

// ... continue layered initialization
// Routes receive only the contexts they need:
registerCollabRoutes(app, { messaging, delegation, taskExec, registry });
```

**Consumer Migration (71 files):**

```ts
// Before:
function doSomething(ctx: RuntimeContext) {
  ctx.freshGeminiToken(...);
  ctx.buildTaskExecutionPrompt(...);
}

// After:
function doSomething(oauth: OAuthContext, taskExec: TaskExecutionContext) {
  oauth.freshGeminiToken(...);
  taskExec.buildTaskExecutionPrompt(...);
}
```

Migration order follows the dependency hierarchy: Util → OAuth → Project → Messaging → TaskExecution → Delegation → Meeting → Review.

Each module migration is one PR — never all at once.

### Phase 4: Cleanup

Once all 71 consumers are migrated:

- Delete `server/types/runtime-context-auto-augmented.ts`
- Delete `RuntimeContextAutoAugmented` interface
- Remove `RuntimeContext` union type — consumers import only the contexts they need
- Remove `createDeferredRuntimeProxy()` from `server-main.ts` — registry replaces it
- Simplify `server-main.ts` from god-object assembly to sequential context creation

### Risk Mitigation

- **Phase 1 is independently deployable** — immediate value (autocomplete, refactoring safety) with zero architecture risk
- **Phase 2 is purely declarative** — only interface reorganization, no runtime effect
- **Phase 3 is done module by module** — one context per PR, never everything at once
- **Phase 4 only after all consumers migrated** — no premature deletion
- **Each phase gated by:** `pnpm exec tsc --noEmit` + `pnpm test` + `pnpm lint`

### File Map

| File | Phase | Action |
|------|-------|--------|
| `server/types/runtime-context-auto-augmented.ts` | 1, 2, 4 | MODIFY (types), MODIFY (regroup), DELETE |
| `server/types/runtime-context.ts` | 1, 2, 4 | MODIFY (types), MODIFY (regroup), MODIFY (simplify) |
| `server/contexts/oauth-context.ts` | 3 | CREATE |
| `server/contexts/messaging-context.ts` | 3 | CREATE |
| `server/contexts/task-execution-context.ts` | 3 | CREATE |
| `server/contexts/delegation-context.ts` | 3 | CREATE |
| `server/contexts/meeting-context.ts` | 3 | CREATE |
| `server/contexts/review-context.ts` | 3 | CREATE |
| `server/contexts/project-context.ts` | 3 | CREATE |
| `server/contexts/util-context.ts` | 3 | CREATE |
| `server/contexts/registry.ts` | 3 | CREATE |
| `server/contexts/index.ts` | 3 | CREATE |
| `server/server-main.ts` | 3, 4 | MODIFY (context creation), MODIFY (remove proxy) |
| 71 consumer files across `server/modules/` | 3 | MODIFY (import contexts instead of RuntimeContext) |

### Testing Strategy

**Phase 1:** `pnpm exec tsc --noEmit` — if it compiles with real types, the signatures are correct. `pnpm test` for regression.

**Phase 2:** `pnpm exec tsc --noEmit` + `pnpm test` — pure type reorganization, runtime identical.

**Phase 3 (per module):**
- Unit test for each `create*Context()` factory: returns object satisfying interface
- Type check: `pnpm exec tsc --noEmit`
- Full test suite: `pnpm test`
- Registry test: throws on unregistered context, returns typed context after registration

**Phase 4:** `pnpm exec tsc --noEmit` + `pnpm test` + `pnpm build` — final clean build verification.
