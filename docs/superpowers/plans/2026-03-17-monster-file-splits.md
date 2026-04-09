# Monster File Splits — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the three largest files in the codebase (`run-complete-handler.ts` 1483 lines, `AgentDetail.tsx` 878 lines, `AppMainLayout.tsx` 869 lines) into focused, single-responsibility modules without changing any external behavior.

**Architecture:** Pure structural refactoring — extract logical sections into new files, re-export from the original to preserve all existing import paths. Each split is independently testable and deployable. No feature changes, no API changes, no behavior changes.

**Tech Stack:** TypeScript 5.9 (strict), React 19, Vitest, ESLint 9

---

## Scope: Three Independent Subsystems

Each of the three file splits is independent. They share no code and can be worked on in parallel. The plan is organized as three tasks — one per file.

## File Structure

### Task 1: run-complete-handler.ts Split

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `server/modules/workflow/orchestration/run-complete-video.ts` | Video pipeline phase advancement + image regen + artifact probing |
| Create | `server/modules/workflow/orchestration/run-complete-research.ts` | Research pipeline phase advancement + artifact bridging |
| Create | `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts` | Department multi-step pipeline stepping, QA bounce-back |
| Create | `server/modules/workflow/orchestration/run-complete-success.ts` | Success path: review status, team leader report scheduling |
| Create | `server/modules/workflow/orchestration/run-complete-failure.ts` | Failure path: auto-retry, hard failure, team leader failure report |
| Create | `server/test/workflow/orchestration/run-complete-video.test.ts` | Unit tests for video pipeline extraction |
| Create | `server/test/workflow/orchestration/run-complete-research.test.ts` | Unit tests for research pipeline extraction |
| Create | `server/test/workflow/orchestration/run-complete-dept-pipeline.test.ts` | Unit tests for dept pipeline extraction |
| Modify | `server/modules/workflow/orchestration/run-complete-handler.ts` | Slim orchestrator that delegates to extracted modules |

### Task 2: AgentDetail.tsx Split

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/components/agent-detail/AgentDetailHeader.tsx` | Avatar, name, status badge, department, planning lead toggle, CLI editor, XP bar |
| Create | `src/components/agent-detail/CliEditorInline.tsx` | CLI provider selector, OAuth account picker, model override, reasoning level, profile, save/cancel |
| Create | `src/components/agent-detail/useAgentDetailState.ts` | All state: CLI editing (selectedCli, OAuth, model, etc.) + planning lead + effects + handlers |
| Modify | `src/components/AgentDetail.tsx` | Slim shell: composes header + tabs, delegates all state to hook |

### Task 3: AppMainLayout.tsx Split

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/app/useOfficePackResolution.ts` | All memoized office pack resolution: seeded agents, display departments, room assignments, office presentation |
| Create | `src/app/MobileHeader.tsx` | Mobile header bar + dropdown menu (lines 515-708) |
| Modify | `src/app/AppMainLayout.tsx` | Slim layout shell: uses hook for pack resolution, composes desktop header + mobile header + view switch + nav |

---

## Task 1: Split run-complete-handler.ts

The current file is a 1483-line factory function `createRunCompleteHandler` that receives a `deps` bag (typed `Record<string, any>`) and destructures 40+ closures. The inner `handleTaskRunComplete` function accesses these closures throughout its execution.

**Key architectural decision:** We preserve the factory-closure pattern. Each extracted module exports a function that receives the full `deps` bag — the same object destructured at line 50 of the original. This is the simplest approach: no new context type needed, extracted functions close over exactly the same dependencies they used before. The `deps` bag is already the interface boundary — typing it properly is a separate future task.

Each extracted function signature follows this pattern:
```typescript
export function handleXxx(
  deps: Record<string, any>,
  task: TaskRow,
  exitCode: number,
  logFilePath: string | null,
  meta: WorkflowMeta,
): Promise<SubHandlerResult>
```

Where `SubHandlerResult = { handled: boolean }` — if `handled` is true, the main handler returns early.

### Task 1.1: Define SubHandlerResult type

**Files:**
- Create: `server/modules/workflow/orchestration/run-complete-types.ts`

- [ ] **Step 1: Create the minimal shared types file**

```typescript
// server/modules/workflow/orchestration/run-complete-types.ts

/** Result from a sub-handler. `handled: true` means the main handler should return early. */
export interface SubHandlerResult {
  handled: boolean;
}
```

- [ ] **Step 2: Verify type file compiles**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No new errors

- [ ] **Step 3: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-types.ts
git commit -m "refactor: add SubHandlerResult type for run-complete-handler split"
```

### Task 1.2: Extract video pipeline handler

**Files:**
- Create: `server/modules/workflow/orchestration/run-complete-video.ts`
- Reference: `server/modules/workflow/orchestration/run-complete-handler.ts:189-578` (probeVideoArtifact + video pipeline advancement + video artifact gating at lines 711-800)

- [ ] **Step 1: Write the failing test**

Create `server/test/workflow/orchestration/run-complete-video.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
// We'll import the function once it exists
// import { handleVideoPhaseAdvancement } from "../../../../server/modules/workflow/orchestration/run-complete-video.ts";

describe("run-complete-video", () => {
  it("module exports handleVideoPhaseAdvancement", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-video.ts");
    expect(typeof mod.handleVideoPhaseAdvancement).toBe("function");
  });

  it("module exports probeVideoArtifact", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-video.ts");
    expect(typeof mod.probeVideoArtifact).toBe("function");
  });

  it("module exports handleVideoArtifactGating", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-video.ts");
    expect(typeof mod.handleVideoArtifactGating).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-video.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Extract video pipeline logic into new file**

Move the following sections from `run-complete-handler.ts` into `run-complete-video.ts`:
- `probeVideoArtifact` function (lines 189-293)
- Video pipeline phase advancement block (lines 382-578)
- Video artifact gating block (lines 711-800)

Export three functions that receive the full `deps` bag + task row + context:
- `probeVideoArtifact(deps, task, logFilePath)` — returns artifact path or null
- `handleVideoPhaseAdvancement(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`
- `handleVideoArtifactGating(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`

Each function destructures the specific deps it needs (e.g. `const { db, broadcast, appendTaskLog, taskWorktrees, ... } = deps`). Preserve all logging and i18n strings exactly.

- [ ] **Step 4: Update run-complete-handler.ts to import and call the new functions**

Replace the inline video logic blocks with calls to the extracted functions:
```typescript
import { handleVideoPhaseAdvancement, handleVideoArtifactGating } from "./run-complete-video.ts";

// Where video phase logic was:
const videoResult = await handleVideoPhaseAdvancement(deps, task, finalExitCode, logFilePath, workflowMeta);
if (videoResult.handled) return;

// Where video artifact gating was:
const gateResult = await handleVideoArtifactGating(deps, task, finalExitCode, logFilePath, workflowMeta);
if (gateResult.handled) return;
```

- [ ] **Step 5: Run tests to verify extraction works**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-video.test.ts`
Expected: PASS

- [ ] **Step 6: Run existing video tests to verify no regression**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/modules/workflow/orchestration/run-complete-handler.video-review.test.ts server/modules/workflow/orchestration/review-finalize-tools.video-gate.test.ts`
Expected: PASS — no behavioral change

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-video.ts server/test/workflow/orchestration/run-complete-video.test.ts server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "refactor: extract video pipeline logic from run-complete-handler"
```

### Task 1.3: Extract research pipeline handler

**Files:**
- Create: `server/modules/workflow/orchestration/run-complete-research.ts`
- Reference: `server/modules/workflow/orchestration/run-complete-handler.ts:580-640`

- [ ] **Step 1: Write the failing test**

Create `server/test/workflow/orchestration/run-complete-research.test.ts`:

```typescript
import { describe, it, expect } from "vitest";

describe("run-complete-research", () => {
  it("module exports handleResearchPhaseAdvancement", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-research.ts");
    expect(typeof mod.handleResearchPhaseAdvancement).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-research.test.ts`
Expected: FAIL

- [ ] **Step 3: Extract research pipeline logic**

Move lines 580-640 and the `isResearchFactCheckSkipped` helper (lines 1471-1476) from `run-complete-handler.ts` into `run-complete-research.ts`.

Export: `handleResearchPhaseAdvancement(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`
Each function destructures only the deps it needs from the bag.

- [ ] **Step 4: Update run-complete-handler.ts to call the new function**

```typescript
import { handleResearchPhaseAdvancement } from "./run-complete-research.ts";

const researchResult = await handleResearchPhaseAdvancement(context);
if (researchResult.handled) return;
```

- [ ] **Step 5: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-research.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-research.ts server/test/workflow/orchestration/run-complete-research.test.ts server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "refactor: extract research pipeline logic from run-complete-handler"
```

### Task 1.4: Extract department pipeline handler

**Files:**
- Create: `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts`
- Reference: `server/modules/workflow/orchestration/run-complete-handler.ts:893-988` (dept pipeline) + lines 1200-1270 (QA bounce-back)

- [ ] **Step 1: Write the failing test**

Create `server/test/workflow/orchestration/run-complete-dept-pipeline.test.ts`:

```typescript
import { describe, it, expect } from "vitest";

describe("run-complete-dept-pipeline", () => {
  it("module exports handleDeptPipelineAdvancement", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-dept-pipeline.ts");
    expect(typeof mod.handleDeptPipelineAdvancement).toBe("function");
  });

  it("module exports handleQaBounceBack", async () => {
    const mod = await import("../../../modules/workflow/orchestration/run-complete-dept-pipeline.ts");
    expect(typeof mod.handleQaBounceBack).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-dept-pipeline.test.ts`
Expected: FAIL

- [ ] **Step 3: Extract department pipeline and QA bounce logic**

Export:
- `handleDeptPipelineAdvancement(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`
- `handleQaBounceBack(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`

- [ ] **Step 4: Update run-complete-handler.ts**

- [ ] **Step 5: Run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-dept-pipeline.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-dept-pipeline.ts server/test/workflow/orchestration/run-complete-dept-pipeline.test.ts server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "refactor: extract dept pipeline + QA bounce from run-complete-handler"
```

### Task 1.5: Extract success and failure handlers

**Files:**
- Create: `server/modules/workflow/orchestration/run-complete-success.ts`
- Create: `server/modules/workflow/orchestration/run-complete-failure.ts`
- Reference: `server/modules/workflow/orchestration/run-complete-handler.ts:830-891` (report/design checkpoint), `991-1160` (success), `1166-1468` (failure)

**Note:** The report/design checkpoint block (lines ~830-891) sits between the dept pipeline and the success path. It uses `isReportDesignCheckpointTask`, `resumeReportAfterDesignCheckpoint`, `isPresentationReportTask`, `startReportDesignCheckpoint`, `readReportFlowValue`, `upsertReportFlowValue`, and `extractReportDesignParentTaskId` from deps. Include this in `run-complete-success.ts` since it's a success-path sub-flow.

- [ ] **Step 1: Write failing tests for both modules**

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Extract success path** (report/design checkpoint, review status, team leader report, CEO notification)

Export: `handleSuccessPath(deps, task, exitCode, logFilePath, meta)` → `Promise<void>`

This includes:
- Report/design checkpoint detection and handling (lines ~830-891)
- Setting status to 'review'
- Delegation child task completion
- CEO notification
- Team leader review scheduling with log tail + diff summary

- [ ] **Step 4: Extract failure path** (auto-retry selection, hard failure, team leader failure report)

Export:
- `handleAutoRetry(deps, task, exitCode, logFilePath, meta)` → `SubHandlerResult`
- `handleHardFailure(deps, task, exitCode, logFilePath, meta)` → `Promise<void>`

- [ ] **Step 5: Update run-complete-handler.ts to compose all extracted handlers**

After all extractions, `handleTaskRunComplete` should be ~300-350 lines:
1. Init + stop/delete race check (~70 lines)
2. Exit code recovery + Remotion gate (kept inline — ~50 lines, tightly coupled to main flow)
3. Docs sync + auto-complete subtasks (kept inline — ~40 lines, side effects)
4. `await handleVideoPhaseAdvancement(deps, task, ...)` — early return if handled
5. `await handleResearchPhaseAdvancement(deps, task, ...)` — early return if handled
6. Design asset sync (kept inline — ~30 lines)
7. `await handleVideoArtifactGating(deps, task, ...)` — early return if handled
8. `await handleDeptPipelineAdvancement(deps, task, ...)` — early return if handled
9. If success: `await handleSuccessPath(deps, task, ...)` (includes report checkpoint)
10. If failure: `await handleQaBounceBack(deps, task, ...)` → `await handleAutoRetry(deps, task, ...)` → `await handleHardFailure(deps, task, ...)`

- [ ] **Step 6: Run ALL orchestration tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/ server/modules/workflow/orchestration/*.test.ts`
Expected: ALL PASS

- [ ] **Step 7: Run full type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No new errors

- [ ] **Step 8: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-success.ts server/modules/workflow/orchestration/run-complete-failure.ts server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "refactor: extract success/failure paths from run-complete-handler — split complete"
```

---

## Task 2: Split AgentDetail.tsx

The 878-line component has clearly separable concerns: header chrome, CLI editor (340 lines of nested conditionals), and tab content (already extracted). We extract the CLI editor state into a hook and the CLI editor UI into its own component.

### Task 2.1: Extract useAgentDetailState hook

**Files:**
- Create: `src/components/agent-detail/useAgentDetailState.ts`

This hook contains ALL state management from `AgentDetail.tsx` — both CLI editing state and planning lead state. Renamed from `useCliEditorState` to reflect broader scope.

- [ ] **Step 1: Write the failing test**

Create `src/components/agent-detail/useAgentDetailState.test.ts`:

```typescript
import { describe, it, expect } from "vitest";

describe("useAgentDetailState", () => {
  it("module exports useAgentDetailState hook", async () => {
    const mod = await import("./useAgentDetailState.ts");
    expect(typeof mod.useAgentDetailState).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run src/components/agent-detail/useAgentDetailState.test.ts`
Expected: FAIL

- [ ] **Step 3: Extract all AgentDetail state into the hook**

Move from `AgentDetail.tsx` into `useAgentDetailState.ts`:

**CLI editing state (lines 60-75):**
- `editingCli`, `selectedCli`, `selectedOAuthAccountId`, `selectedApiProviderId`, `selectedApiModel`, `selectedCliModel`, `selectedCliReasoningLevel`, `selectedCliProfile`, `savingCli`, `oauthStatus`, `oauthLoading`, `cliModels`, `cliModelsLoading`

**Planning lead state (lines 74-75):**
- `savingPlanningLead`, `actsAsPlanningLead`

**All useEffect hooks (lines 148-224):** CLI state sync effects

**All useCallback handlers:**
- `handleSaveCli` (lines 226-258)
- `handleCancelCliEdit` (lines 260-277)
- `resolvePackLabel` (lines 279-302)
- `handlePlanningLeadToggle` (lines 304-374)
- `getReasoningDescription` (lines 112-143)

**All derived values:**
- `oauthProviderKey`, `activeOAuthAccounts`, `requiresOAuthAccount`, `requiresApiProvider`, `supportsCliModelOverride`, `selectedCliModelOptions`, `selectedCliModelMeta`, `codexReasoningOptions`, `canSaveCli`

The hook signature:

```typescript
export function useAgentDetailState(
  agent: Agent,
  activeOfficeWorkflowPack: WorkflowPackKey,
  onAgentUpdated?: () => void,
): {
  // CLI editing state
  editingCli: boolean;
  setEditingCli: (v: boolean) => void;
  selectedCli: Agent["cli_provider"];
  setSelectedCli: (v: Agent["cli_provider"]) => void;
  selectedOAuthAccountId: string;
  setSelectedOAuthAccountId: (v: string) => void;
  selectedApiProviderId: string;
  setSelectedApiProviderId: (v: string) => void;
  selectedApiModel: string;
  setSelectedApiModel: (v: string) => void;
  selectedCliModel: string;
  setSelectedCliModel: (v: string) => void;
  selectedCliReasoningLevel: string;
  setSelectedCliReasoningLevel: (v: string) => void;
  selectedCliProfile: string;
  setSelectedCliProfile: (v: string) => void;
  savingCli: boolean;
  oauthLoading: boolean;
  cliModelsLoading: boolean;
  // CLI derived
  requiresOAuthAccount: boolean;
  requiresApiProvider: boolean;
  supportsCliModelOverride: boolean;
  activeOAuthAccounts: Array<{ id: string; [key: string]: unknown }>;
  selectedCliModelOptions: CliModelInfo[];
  selectedCliModelMeta: CliModelInfo | undefined;
  codexReasoningOptions: ReasoningLevelOption[];
  canSaveCli: boolean;
  getReasoningDescription: (effort: string, fallback?: string) => string;
  // CLI handlers
  handleSaveCli: () => Promise<void>;
  handleCancelCliEdit: () => void;
  // Planning lead state
  actsAsPlanningLead: boolean;
  savingPlanningLead: boolean;
  handlePlanningLeadToggle: (checked: boolean) => Promise<void>;
  // Utility
  resolvePackLabel: (packKey: WorkflowPackKey) => string;
}
```

- [ ] **Step 4: Run test**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run src/components/agent-detail/useAgentDetailState.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/agent-detail/useAgentDetailState.ts src/components/agent-detail/useAgentDetailState.test.ts
git commit -m "refactor: extract useAgentDetailState hook from AgentDetail"
```

### Task 2.2: Extract CliEditorInline component

**Files:**
- Create: `src/components/agent-detail/CliEditorInline.tsx`
- Modify: `src/components/AgentDetail.tsx`

- [ ] **Step 1: Create the CliEditorInline component**

Extract the entire CLI editor JSX block (lines 472-811 of `AgentDetail.tsx`) into a new component. It receives the hook return values as props plus `t` for i18n.

```typescript
interface CliEditorInlineProps {
  agent: Agent;
  state: ReturnType<typeof useAgentDetailState>;
  t: TFunction;
}

export default function CliEditorInline({ agent, state, t }: CliEditorInlineProps) {
  // The existing JSX from lines 472-811
}
```

- [ ] **Step 2: Extract AgentDetailHeader component**

Create `src/components/agent-detail/AgentDetailHeader.tsx` containing the header section (lines 387-831 of `AgentDetail.tsx`):
- Avatar + status badge
- Name + department + role
- Planning lead checkbox
- CLI editor inline (delegates to CliEditorInline)
- XP bar

```typescript
interface AgentDetailHeaderProps {
  agent: Agent;
  agents: Agent[];
  department: Department | undefined;
  state: ReturnType<typeof useAgentDetailState>;
  activeOfficeWorkflowPack: WorkflowPackKey;
  onClose: () => void;
  onAgentUpdated?: () => void;
  t: TFunction;
  language: UiLanguage;
}
```

- [ ] **Step 3: Slim down AgentDetail.tsx**

Replace inline code with composed components:

```typescript
export default function AgentDetail({ ... }: AgentDetailProps) {
  const { t, language } = useI18n();
  const [tab, setTab] = useState<"info" | "tasks" | "alba">("info");
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const state = useAgentDetailState(agent, activeOfficeWorkflowPack, onAgentUpdated);

  const agentTasks = tasks.filter((task) => task.assigned_agent_id === agent.id);
  const subtasksByTask = useMemo(() => { ... }, [subtasks]);
  const agentSubAgents = subAgents.filter((sa) => sa.parentAgentId === agent.id);

  return (
    <div className="fixed inset-0 z-50 ...">
      <div className="w-[calc(100vw-1.5rem)] ...">
        <AgentDetailHeader
          agent={agent}
          agents={agents}
          department={department}
          state={state}
          activeOfficeWorkflowPack={activeOfficeWorkflowPack}
          onClose={onClose}
          onAgentUpdated={onAgentUpdated}
          t={t}
          language={language}
        />
        {/* Tab navigation */}
        {/* Tab content */}
      </div>
    </div>
  );
}
```

Target: AgentDetail.tsx should drop from 878 to ~120 lines.

- [ ] **Step 4: Run type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No new errors

- [ ] **Step 5: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: All existing tests pass

- [ ] **Step 6: Commit**

```bash
git add src/components/agent-detail/CliEditorInline.tsx src/components/agent-detail/AgentDetailHeader.tsx src/components/AgentDetail.tsx
git commit -m "refactor: split AgentDetail into header, CLI editor, and shell"
```

---

## Task 3: Split AppMainLayout.tsx

The 869-line layout has three clear sections: office pack resolution (~160 lines of useMemo chains), mobile header UI (~200 lines), and view routing (~100 lines). We extract the pack resolution into a hook and the mobile header into its own component.

### Task 3.1: Extract useOfficePackResolution hook

**Files:**
- Create: `src/app/useOfficePackResolution.ts`

- [ ] **Step 1: Write the failing test**

Create `src/app/useOfficePackResolution.test.ts`:

```typescript
import { describe, it, expect } from "vitest";

describe("useOfficePackResolution", () => {
  it("module exports useOfficePackResolution hook", async () => {
    const mod = await import("./useOfficePackResolution.ts");
    expect(typeof mod.useOfficePackResolution).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run src/app/useOfficePackResolution.test.ts`
Expected: FAIL

- [ ] **Step 3: Extract the hook**

Move from `AppMainLayout.tsx` into `useOfficePackResolution.ts`:
- `officePackKey` normalization (line 256)
- `officePackOptions` memo (line 257)
- `officePackLabel` + `languageLabel` derivations (lines 258-277)
- `generatedOfficePresentation` memo (lines 278-288)
- `activePackProfile` derivation (lines 290-291)
- `seededPackAgents` memo (lines 293-328)
- `packProfileDepartments` + `packProfileAgents` (lines 330-334)
- `isHydratedOfficePack` memo (lines 336-341)
- `displayDepartments` memo (lines 343-352)
- `activeRoomAssignments` memo (lines 353-356)
- `orderedDisplayDepartments` memo (lines 357-360)
- `officeScopedAgents` + `_displayAgents` memo (lines 362-370)
- `managerDepartments` + `orderedManagerDepartments` (lines 372-381)
- `managerAgents` (lines 383-388)
- `officePresentation` memo (lines 390-412)
- `tasksForActivePack` + `handleCreateTaskForActivePack` (lines 414-420)

Also move `sanitizeRoomAssignments` and `applyDepartmentRoomAssignments` helper functions (lines 45-70).

Hook signature:

```typescript
export function useOfficePackResolution(params: {
  activeOfficeWorkflowPack: WorkflowPackKey;
  departments: Department[];
  agents: Agent[];
  tasks: Task[];
  settings: CompanySettings;
  customRoomThemes: RoomThemeMap;
  uiLanguage: string;
  onCreateTask: (input: TaskCreateInput) => Promise<void>;
}): {
  officePackKey: WorkflowPackKey;
  officePackOptions: Array<{ key: WorkflowPackKey; label: string; summary: string; slug: string; accent: number }>;
  officePackLabel: string;
  languageLabel: string;
  officePresentation: { departments: Department[]; agents: Agent[]; roomThemes: Record<string, unknown> };
  orderedManagerDepartments: Department[];
  managerAgents: Agent[];
  activeRoomAssignments: Record<string, number>;
  isHydratedOfficePack: boolean;
  tasksForActivePack: Task[];
  handleCreateTaskForActivePack: (input: TaskCreateInput) => Promise<void>;
}
```

- [ ] **Step 4: Run test**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run src/app/useOfficePackResolution.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/app/useOfficePackResolution.ts src/app/useOfficePackResolution.test.ts
git commit -m "refactor: extract useOfficePackResolution hook from AppMainLayout"
```

### Task 3.2: Extract MobileHeader component

**Files:**
- Create: `src/app/MobileHeader.tsx`
- Modify: `src/app/AppMainLayout.tsx`

- [ ] **Step 1: Create MobileHeader component**

Extract lines 515-708 (the `<header>` element for mobile + dropdown menu) into `MobileHeader.tsx`:

```typescript
interface MobileHeaderProps {
  labels: AppMainLayoutLabels;
  connected: boolean;
  uiLanguage: string;
  officePackKey: WorkflowPackKey;
  officePackLabel: string;
  officePackOptions: Array<{ key: WorkflowPackKey; label: string; slug: string }>;
  languageLabel: string;
  theme: "light" | "dark";
  decisionInboxLoading: boolean;
  decisionInboxCount: number;
  mobileHeaderMenuOpen: boolean;
  setMobileHeaderMenuOpen: (open: boolean) => void;
  onChangeView: (view: View) => void;
  onChangeOfficeWorkflowPack: (key: WorkflowPackKey) => void;
  onLanguageChange: (lang: UiLanguage) => void;
  onOpenDecisionInbox: () => void;
  onOpenAnnouncement: () => void;
  onOpenAgentStatus: () => void;
  onOpenReportHistory: () => void;
  onOpenRoomManager: () => void;
  toggleTheme: () => void;
  setMobileNavOpen: (open: boolean) => void;
}
```

- [ ] **Step 2: Update AppMainLayout to use the new components and hook**

Replace inline code with:
```typescript
const pack = useOfficePackResolution({ ... });
// ...
<MobileHeader ... />
```

Target: AppMainLayout.tsx should drop from 869 to ~250 lines.

- [ ] **Step 3: Run type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No new errors

- [ ] **Step 4: Run frontend tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:web`
Expected: All existing tests pass

- [ ] **Step 5: Run full lint**

Run: `cd /home/adminis/Projects/claw-empire && pnpm lint`
Expected: No new lint errors

- [ ] **Step 6: Commit**

```bash
git add src/app/MobileHeader.tsx src/app/AppMainLayout.tsx
git commit -m "refactor: extract MobileHeader from AppMainLayout — split complete"
```

---

## Final Verification

- [ ] **Full type check:** `pnpm exec tsc --noEmit`
- [ ] **Full lint:** `pnpm lint`
- [ ] **All unit tests:** `pnpm test`
- [ ] **Build:** `pnpm build`

Expected line counts after refactoring:
| File | Before | After |
|------|--------|-------|
| `run-complete-handler.ts` | 1,483 | ~300-350 |
| `AgentDetail.tsx` | 878 | ~120 |
| `AppMainLayout.tsx` | 869 | ~300 |

New files created: ~10 source files + ~5 test files

**Note on existing tests:** The existing test files (`run-complete-handler.video-review.test.ts`, `review-finalize-tools.video-gate.test.ts`, `cross-agent-task-routing.test.ts`) serve as the primary regression safety net. The new tests in this plan are structural smoke tests (verify exports exist). Behavioral tests for the extracted modules can be added incrementally as a follow-up.
