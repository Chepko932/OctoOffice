# Large Frontend File Inventory & Split Candidates

**Date:** 2026-03-28
**Status:** Analysis only — no code changes

## Summary

13 frontend files exceed 500 lines. This document analyzes the top 8 (>700 lines) with specific extraction targets, line ranges, and recommended destination paths. Files are prioritized by size and split benefit.

---

## File 1: `ObservabilitySettingsTab.tsx` — 1,272 lines

**Path:** `src/components/settings/ObservabilitySettingsTab.tsx`

This file is already well-structured internally: it contains one root component plus four independent segment components (`LogsSegment`, `TracesSegment`, `MetricsSegment`, `ConfigSegment`), each with its own state and data-fetching logic, plus utility/helper functions at the top and chart sub-components at the bottom.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **Utility functions** | `levelLabel`, `levelColor`, `statusColor`, `formatDuration`, `formatTime`, `formatDateTime`, `aggregateToHourlyBuckets`, `mergeWorkflowBuckets` | `src/components/settings/observability/utils.ts` | 53–98, 966–1023 | Trivial |
| **Level/time constants** | `LEVEL_LABELS`, `LEVEL_COLORS`, `TIME_RANGES` | `src/components/settings/observability/constants.ts` | 36–106 | Trivial |
| **LogsSegment** | Full logs view with pagination, filters, and auto-refresh | `src/components/settings/observability/LogsSegment.tsx` | 180–377 | Trivial |
| **TracesSegment + SpanWaterfall** | Trace list, span detail waterfall | `src/components/settings/observability/TracesSegment.tsx` | 382–747 | Moderate |
| **MetricsSegment + SummaryCard** | Metrics charts, summary cards, recharts rendering | `src/components/settings/observability/MetricsSegment.tsx` | 752–964 | Trivial |
| **ConfigSegment** | OTLP settings + retention config form | `src/components/settings/observability/ConfigSegment.tsx` | 1029–1272 | Trivial |

**Root file after split:** ~50 lines (imports, type defs, segmented control shell).

**Custom hook opportunity:** `useLogsState` (lines 181–208) — fetching, pagination, and auto-refresh logic could be extracted to `src/components/settings/observability/useLogsState.ts`.

---

## File 2: `office-workflow-pack.ts` — 1,186 lines

**Path:** `src/app/office-workflow-pack.ts`

A large pure-TypeScript module with three clearly separable concerns: (1) static data declarations (pack presets + name pools), (2) registry integration utilities, and (3) agent/department generation functions.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **Pack preset data** | `PACK_PRESETS`, `DEV_THEMES`, `PACK_SEED_PROFILE` | `src/app/office-pack-presets.ts` | 64–717 | Trivial |
| **Name pool data** | `DEPARTMENT_PERSON_NAME_POOL`, `VIDEO_PREPROD_NAME_POOL`, `WEB_RESEARCH_NAME_POOL`, `NEFESH_GTM_NAME_POOL`, `PACK_NAME_POOL_OVERRIDES` | `src/app/office-pack-name-pools.ts` | 77–120, 122–171 | Trivial |
| **Registry bridge functions** | `buildPresetFromRegistryEntry`, `buildNamePoolFromRegistry`, `mergeRegistryIntoPresets`, `mergeNamePoolOverrides` | `src/app/office-pack-registry.ts` | 719–785 | Trivial |
| **Localization helpers** | `pickText`, `localizedNumberedName`, `localizedStaffDisplayName`, `buildSeedPersonality`, `buildPackDepartmentDescription`, `buildPackDepartmentPrompt` | `src/app/office-pack-localization.ts` | 793–968 | Moderate |
| **Agent seed functions** | `resolveOfficePackSeedProvider`, `buildOfficePackStarterAgents`, `resolveSeedSpriteNumber`, `resolveAvatar` | `src/app/office-pack-seed.ts` | 846–870, 1056–1186 | Moderate |

**Note:** `PACK_NAME_POOL_OVERRIDES` is referenced by `localizedStaffDisplayName`, so name pools and localization helpers must share access via an import. The TODO comment at line 1 ("Read staff pools and room themes from pack registry API") suggests the static preset data block (lines 64–717) is a prime candidate for eventual removal; isolating it makes that migration easier.

---

## File 3: `TerminalPanel.tsx` — 964 lines

**Path:** `src/components/TerminalPanel.tsx`

The file mixes: interrupt/intervention state management, polling data fetching, scroll behavior, and a complex two-tab JSX tree (terminal view and meeting minutes view).

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **useTerminalData hook** | `fetchTerminal`, `fetchMeetingMinutes`, polling effect with visibility API, state for `text`, `taskLogs`, `progressHints`, `meetingMinutes`, `logPath` | `src/components/terminal-panel/useTerminalData.ts` | 74–148 | Moderate |
| **useInterventionState hook** | All intervention state (`interventionOpen`, `interventionPrompt`, `interventionBusy`, etc.), `handlePauseOnly`, `handleInjectAndResume`, `handleResumeOnly`, `fetchInterruptProofNow`, `fetchInterruptProofWithRetry` | `src/components/terminal-panel/useInterventionState.ts` | 195–382 | Complex |
| **InterventionPanel sub-component** | The interrupt panel JSX (textarea, buttons, warning text) | `src/components/terminal-panel/InterventionPanel.tsx` | 576–697 | Moderate |
| **ProgressHintsStrip sub-component** | The bottom progress hints strip | `src/components/terminal-panel/ProgressHintsStrip.tsx` | 888–936 | Trivial |
| **MeetingMinutesTab sub-component** | Meeting minutes rendering (the full minutes tab content) | `src/components/terminal-panel/MeetingMinutesTab.tsx` | 700–886 | Trivial |
| **TerminalTab sub-component** | The terminal output panel (pre tag, scroll logic display) | `src/components/terminal-panel/TerminalTab.tsx` | 699–812 | Trivial |

**Custom hook opportunity:** `useScrollFollow` — the `follow`, `scrollToBottom`, `handleScroll` logic (lines 159–178) is reusable.

---

## File 4: `GatewaySettingsTab.tsx` — 940 lines

**Path:** `src/components/settings/GatewaySettingsTab.tsx`

A messenger channel management UI with editor modal, runtime sessions, receiver status, and Discord channel lookup — all in one component. The state is wide (14+ `useState` calls) but logically grouped.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **useGatewayData hook** | `agents`, `workflowPacks`, `registryPacks` loading effects; `runtimeSessions` and `receiverStatus` loaders | `src/components/settings/gateway-settings/useGatewayData.ts` | 50–54, 421–507 | Moderate |
| **useDiscordChannelLookup hook** | Debounced Discord channel lookup with `discordLookupSeq` cancellation ref | `src/components/settings/gateway-settings/useDiscordChannelLookup.ts` | 450–490 | Moderate |
| **useChatEditor hook** | Editor open/close/save logic, `openCreateModal`, `openEditModal`, `closeEditorModal`, `handleSaveEditor` | `src/components/settings/gateway-settings/useChatEditor.ts` | 232–373 | Complex |
| **ChatSessionList sub-component** | The chat row list rendering with token status, agent assignment display | `src/components/settings/gateway-settings/ChatSessionList.tsx` | 560–750 (est.) | Moderate |
| **RuntimeSessionsPanel sub-component** | Runtime sessions display section | `src/components/settings/gateway-settings/RuntimeSessionsPanel.tsx` | 750–850 (est.) | Trivial |
| **ReceiverStatusPanel sub-component** | Telegram/Discord receiver status indicators | `src/components/settings/gateway-settings/ReceiverStatusPanel.tsx` | 850–940 (est.) | Trivial |

**Note:** `gateway-settings/` subdirectory already exists with `state.ts`, `constants.ts`, and `ChatEditorModal.tsx`. New files should be placed there.

---

## File 5: `ComfyUiSettingsTab.tsx` — 868 lines

**Path:** `src/components/settings/ComfyUiSettingsTab.tsx`

Contains workflow CRUD, drag-and-drop JSON loading, a node parser, a role-assignment mapper, and a workflow list display — all in one component.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **Workflow node parsing utilities** | `parseWorkflowNodes`, `autoDetectRoles`, `buildNodeInputOptions`, types `ParsedNode`, `RoleAssignment` | `src/components/settings/comfyui/workflowNodeParser.ts` | 33–192 | Trivial |
| **useComfyUiWorkflowForm hook** | Form state, file loading (drop + select), role assignment handlers, JSON validation | `src/components/settings/comfyui/useComfyUiWorkflowForm.ts` | 194–400 (est.) | Moderate |
| **WorkflowForm sub-component** | The create/edit form JSX (JSON drop zone, role pickers, name/type fields) | `src/components/settings/comfyui/WorkflowForm.tsx` | 400–790 (est.) | Moderate |
| **WorkflowList sub-component** | Workflow cards with test button and delete confirm | `src/components/settings/comfyui/WorkflowList.tsx` | 790–868 | Trivial |

**Note:** `ROLE_OPTIONS` and `EMPTY_FORM` constants (lines 49–55, 24–30) should move to `src/components/settings/comfyui/constants.ts`.

---

## File 6: `RetroOfficeView.tsx` — 851 lines

**Path:** `src/components/RetroOfficeView.tsx`

A single monolithic Pixi.js scene manager. Conceptually has three concerns: (1) Pixi app setup/teardown, (2) agent sprite management and animation loop, and (3) server node rendering.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **Sprite/animation utilities** | `loadCharWalkFrames`, `pickByHash`, `WalkDir`, `WalkFrames`, `AgentAnimState` types, `CHAR_FRAME_W/H/COLS` constants | `src/components/office-view/agentSprites.ts` | 32–100 | Trivial |
| **useAgentPositions hook** | `getObjects`, `getDeptTeamIndex`, `getAgentTarget`, `resolveAgentSeat` — seat resolution and dept-to-area mapping | `src/components/office-view/useAgentPositions.ts` | 145–214 | Moderate |
| **usePixiApp hook** | Pixi `Application` init, canvas setup, viewport layout, resize handler, teardown | `src/components/office-view/usePixiApp.ts` | 215–290 | Complex |
| **useAgentLayer hook** | Agent sprite creation, animation loop logic, wander + pathfinding per-tick — the `useEffect` that drives `agentSpritesRef` | `src/components/office-view/useAgentLayer.ts` | 430–680 (est.) | Complex |
| **useServerLayer hook** | Server slot rendering, status indicators, bind text updates | `src/components/office-view/useServerLayer.ts` | 680–812 | Moderate |

**Note:** The animation loop (lines 433–680) is the most complex section. The wander state machine and pathfinding calls are tightly coupled to the Pixi ticker; extracting to a custom hook requires passing refs as arguments rather than closing over them.

---

## File 7: `AgentManager.tsx` — 705 lines

**Path:** `src/components/AgentManager.tsx`

Manages agents and departments in two sub-tabs. Already delegates rendering to `AgentsTab`, `DepartmentsTab`, `AgentFormModal`, `DepartmentFormModal`. The remaining bulk is CRUD handler logic and drag-and-drop department reordering state.

### Split Candidates

| Extract | What | Destination | Lines | Complexity |
|---------|------|-------------|-------|------------|
| **useAgentCrud hook** | `openCreate`, `openEdit`, `closeModal`, `handleSave`, `handleDelete`, `handleQuickAssignTask`, `handleQuickMessageAgent`, modal state | `src/components/agent-manager/useAgentCrud.ts` | 115–380 (est.) | Moderate |
| **useDeptReorder hook** | `deptOrder`, `deptOrderDirty`, `draggingDeptId`, `dragOverDeptId`, `dragOverPosition`, `handleDeptDragStart/Over/Drop/End`, `moveDept`, `saveDeptOrder`, `resetDeptOrder` | `src/components/agent-manager/useDeptReorder.ts` | 44–51, dept handler blocks ~380–530 | Moderate |
| **useIsolatedPackPersist hook** | `persistIsolatedProfile`, isolated pack CRUD path for agents and departments | `src/components/agent-manager/useIsolatedPackPersist.ts` | 53–63, 168–223 | Complex |
| **useAssignRoom handler** | `handleAssignRoom`, `handleIsolatedDepartmentSave`, `handleIsolatedDepartmentDelete` | Can fold into `useDeptReorder` or be a small separate file | 530–600 (est.) | Trivial |

**Already extracted well:** `AgentsTab`, `DepartmentsTab`, `AgentFormModal`, `DepartmentFormModal`, `EmojiPicker`, `utils.ts`, `constants.ts`. The remaining ~700 lines are almost entirely hookable business logic.

---

## Priority Recommendation

| Priority | File | Benefit | Risk |
|----------|------|---------|------|
| 1 | `ObservabilitySettingsTab.tsx` | Highest LOC reduction (~1,200→50 lines in root), zero interdependencies | Trivial |
| 2 | `office-workflow-pack.ts` | Pure TS, no JSX — safest refactor | Low |
| 3 | `ComfyUiSettingsTab.tsx` | Parser utilities are fully self-contained | Low |
| 4 | `AgentManager.tsx` | Already partially decomposed, hooks are well-bounded | Moderate |
| 5 | `TerminalPanel.tsx` | `useInterventionState` extraction reduces the most cognitive load | Moderate |
| 6 | `GatewaySettingsTab.tsx` | `gateway-settings/` directory already exists — low friction | Moderate |
| 7 | `RetroOfficeView.tsx` | Pixi.js refs require care; hooks must forward refs, not capture closures | Complex |

---

## General Patterns to Apply

1. **Segment components that are already scoped** (LogsSegment, TracesSegment, etc.) should each become their own file — no logic changes needed.
2. **Large `useState` clusters** with co-located `useEffect` and `useCallback` blocks are the clearest custom hook extraction targets.
3. **Pure utility/helper functions** with no React deps should go to a `utils.ts` or domain-specific utility file, not remain inside component files.
4. **Static data objects** (presets, name pools, constants) that are not derived at runtime should be isolated in `constants.ts` or data files to reduce noise in business logic files.
