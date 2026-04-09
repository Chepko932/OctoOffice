# Large Frontend File Splits — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split 7 oversized frontend files (700-1,272 lines each) into focused, single-responsibility modules — reducing the largest file from 1,272 lines to ~50 lines.

**Architecture:** Each task splits one file independently. Tasks are ordered by complexity (trivial first, complex last). Every split uses a barrel/re-export pattern to preserve the existing public import surface — no other files in the codebase need import path changes. Each task ends with `tsc --noEmit`, `lint`, and `test:web` verification.

**Tech Stack:** TypeScript 5.9, React 19, TailwindCSS 4, Pixi.js 8, pnpm 10

---

## Task Overview

| Task | File | Lines | Splits Into | Complexity |
|------|------|-------|-------------|------------|
| 1 | `ObservabilitySettingsTab.tsx` | 1,272 → ~52 | 6 files + root | Trivial |
| 2 | `office-workflow-pack.ts` | 1,186 → barrel | 5 files + barrel | Trivial |
| 3 | `ComfyUiSettingsTab.tsx` | 868 → ~95 | 5 files + root | Moderate |
| 4 | `AgentManager.tsx` | 705 → ~180 | 3 hooks + root | Moderate |
| 5 | `TerminalPanel.tsx` | 964 → ~140 | 6 files + root | Complex |
| 6 | `GatewaySettingsTab.tsx` | 940 → ~130 | 6 files + root | Moderate |
| 7 | `RetroOfficeView.tsx` | 851 → ~100 | 5 files + root | Complex |

All tasks are independent — they touch different files and can be executed in any order.

---

## Task 1: Split `ObservabilitySettingsTab.tsx` (1,272 → ~52 lines)

**Files:**
- Create: `src/components/settings/observability/constants.ts`
- Create: `src/components/settings/observability/utils.ts`
- Create: `src/components/settings/observability/LogsSegment.tsx`
- Create: `src/components/settings/observability/TracesSegment.tsx`
- Create: `src/components/settings/observability/MetricsSegment.tsx`
- Create: `src/components/settings/observability/ConfigSegment.tsx`
- Modify: `src/components/settings/ObservabilitySettingsTab.tsx`

**Context:** The file already has 4 well-separated segment components internally (LogsSegment, TracesSegment, MetricsSegment, ConfigSegment) plus utility functions and constants. Each segment has its own state and data-fetching — zero cross-segment dependencies. This is the easiest split because the boundaries are already clear.

**Dependency graph:**
```
ObservabilitySettingsTab.tsx (root ~52 lines)
  ├── observability/constants.ts (LEVEL_LABELS, LEVEL_COLORS, TIME_RANGES)
  ├── observability/utils.ts → constants.ts
  ├── observability/LogsSegment.tsx → utils.ts
  ├── observability/TracesSegment.tsx → utils.ts
  ├── observability/MetricsSegment.tsx → utils.ts, constants.ts
  └── observability/ConfigSegment.tsx (standalone)
```

- [ ] **Step 1: Create `constants.ts`** — Extract `LEVEL_LABELS`, `LEVEL_COLORS`, `TIME_RANGES` (lines 36–106). Pure data, no imports needed.

- [ ] **Step 2: Create `utils.ts`** — Extract 8 pure functions: `levelLabel`, `levelColor`, `statusColor`, `formatDuration`, `formatTime`, `formatDateTime` (lines 53–97), `aggregateToHourlyBuckets` (lines 968–988), `mergeWorkflowBuckets` (lines 990–1023). Imports `LEVEL_LABELS`/`LEVEL_COLORS` from `./constants` and `ObsMetricRow` from the API.

- [ ] **Step 3: Create `LogsSegment.tsx`** — Extract lines 180–377. Self-contained component with `{ t: TFunction }` props. Uses `fetchLogs` from API, `levelColor`/`levelLabel`/`formatTime` from utils.

- [ ] **Step 4: Create `TracesSegment.tsx`** — Extract lines 383–747. Includes internal `SpanWaterfall` sub-component. Props: `{ t: TFunction }`. Uses `fetchTraces`/`fetchTraceDetail` from API, `statusColor`/`formatDuration`/`formatDateTime` from utils.

- [ ] **Step 5: Create `MetricsSegment.tsx`** — Extract lines 753–964. Includes internal `SummaryCard` sub-component. Props: `{ t: TFunction }`. Uses Recharts, `fetchMetricsSummary`/`fetchMetricTimeSeries` from API, `TIME_RANGES` from constants, `aggregateToHourlyBuckets`/`mergeWorkflowBuckets` from utils.

- [ ] **Step 6: Create `ConfigSegment.tsx`** — Extract lines 1029–1272. Props: `{ t: TFunction }`. Uses `request`/`put` from `api/core`.

- [ ] **Step 7: Rewrite root file** — Replace entire content with ~52-line shell: imports, `Segment` type union, segmented control tabs, conditional rendering of 4 segments.

- [ ] **Step 8: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 9: Commit**

```bash
git add src/components/settings/ObservabilitySettingsTab.tsx src/components/settings/observability/
git commit -m "refactor: split ObservabilitySettingsTab into 6 focused modules

1,272-line monolith → 52-line root + 6 segment/utility files.
No behavioral changes. All segments are self-contained."
```

---

## Task 2: Split `office-workflow-pack.ts` (1,186 → barrel)

**Files:**
- Create: `src/app/office-pack-presets.ts`
- Create: `src/app/office-pack-name-pools.ts`
- Create: `src/app/office-pack-localization.ts`
- Create: `src/app/office-pack-registry.ts`
- Create: `src/app/office-pack-seed.ts`
- Modify: `src/app/office-workflow-pack.ts` (becomes barrel re-export)

**Context:** Pure TypeScript module (no React/JSX). Three clear concerns: static data (650+ lines of pack presets and name pools), registry bridge functions, and agent generation logic. The barrel preserves the existing import surface — no other file needs changes.

**Dependency graph:**
```
office-workflow-pack.ts (barrel — re-exports everything)
  ├── office-pack-presets.ts (types + PACK_PRESETS + DEV_THEMES + PACK_SEED_PROFILE + OFFICE_SEED_SPRITE_POOL)
  ├── office-pack-name-pools.ts → presets (Localized type)
  ├── office-pack-localization.ts → presets, name-pools
  ├── office-pack-registry.ts → presets, name-pools, localization
  └── office-pack-seed.ts → presets, localization
```

- [ ] **Step 1: Create `office-pack-presets.ts`** — Extract all type declarations (lines 12–61), `OFFICE_SEED_SPRITE_POOL` (line 64), `DEV_THEMES` (lines 66–75), `PACK_SEED_PROFILE` (lines 173–234), `PACK_PRESETS` (lines 236–717). All types get `export` keyword.

- [ ] **Step 2: Create `office-pack-name-pools.ts`** — Extract per-pack name pool constants and `PACK_NAME_POOL_OVERRIDES` (lines 77–120), `DEPARTMENT_PERSON_NAME_POOL` (lines 122–171). Imports `Localized` type from presets.

- [ ] **Step 3: Create `office-pack-localization.ts`** — Extract `pickText`, `localizedNumberedName`, `localizedStaffDisplayName`, `buildSeedPersonality`, `buildPackDepartmentDescription`, `buildPackDepartmentPrompt` (lines 793–968, excluding 846–868). All get `export` keyword.

- [ ] **Step 4: Create `office-pack-seed.ts`** — Extract `resolveSeedSpriteNumber` (private, lines 846–868), `resolveOfficePackSeedProvider` (lines 1056–1075), `buildOfficePackStarterAgents` (lines 1077–1186).

- [ ] **Step 5: Create `office-pack-registry.ts`** — Extract 5 registry bridge functions (lines 719–791) plus 4 presentation functions `getOfficePackMeta`/`getOfficePackRoomThemes`/`listOfficePackOptions`/`buildOfficePackPresentation` (lines 970–1054).

- [ ] **Step 6: Rewrite barrel** — Replace entire `office-workflow-pack.ts` with re-exports from all 5 new files. Every previously-exported symbol re-exported by name.

- [ ] **Step 7: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 8: Commit**

```bash
git add src/app/office-workflow-pack.ts src/app/office-pack-*.ts
git commit -m "refactor: split office-workflow-pack into 5 focused modules

1,186-line monolith → barrel re-export + 5 files (presets, name-pools,
localization, registry, seed). Import surface unchanged."
```

---

## Task 3: Split `ComfyUiSettingsTab.tsx` (868 → ~95 lines)

**Files:**
- Create: `src/components/settings/comfyui/constants.ts`
- Create: `src/components/settings/comfyui/workflowNodeParser.ts`
- Create: `src/components/settings/comfyui/useComfyUiWorkflowForm.ts`
- Create: `src/components/settings/comfyui/WorkflowForm.tsx`
- Create: `src/components/settings/comfyui/WorkflowList.tsx`
- Modify: `src/components/settings/ComfyUiSettingsTab.tsx`

**Context:** Contains workflow CRUD, drag-and-drop JSON loading, a node parser, role-assignment mapper, and workflow list — all in one component. The parser is pure utility, the form is a self-contained state machine, and the list is display-only.

- [ ] **Step 1: Create `constants.ts`** — Extract `FormState` type, `EMPTY_FORM`, `ROLE_OPTIONS` (lines 16–54).

- [ ] **Step 2: Create `workflowNodeParser.ts`** — Extract `ParsedNode`, `RoleAssignment` types and `parseWorkflowNodes`, `autoDetectRoles`, `buildNodeInputOptions` functions (lines 34–192). Pure utility, no React.

- [ ] **Step 3: Create `useComfyUiWorkflowForm.ts`** — Extract all state + handlers (lines 194–419): workflow list, server URL, form state, node mapping, test, error. Returns a typed object. Note: `handleDelete` takes `t: TFunction` as parameter since the hook doesn't own `t`.

- [ ] **Step 4: Create `WorkflowForm.tsx`** — Extract the form card JSX (lines 491–787). Props interface receives form state + handlers from hook.

- [ ] **Step 5: Create `WorkflowList.tsx`** — Extract the workflow list (lines 790–865). Props: workflows, loading, testing state, callbacks. `onDelete` receives only `id` — root wraps as `(id) => hf.handleDelete(id, t)`.

- [ ] **Step 6: Rewrite root** — ~95 lines: one hook call, server URL input, error banner, conditional WorkflowForm, WorkflowList.

- [ ] **Step 7: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 8: Commit**

```bash
git add src/components/settings/ComfyUiSettingsTab.tsx src/components/settings/comfyui/
git commit -m "refactor: split ComfyUiSettingsTab into 5 focused modules

868-line monolith → 95-line root + constants, parser, hook, form, list.
Node parser is now independently testable."
```

---

## Task 4: Split `AgentManager.tsx` (705 → ~180 lines)

**Files:**
- Create: `src/components/agent-manager/useIsolatedPackPersist.ts`
- Create: `src/components/agent-manager/useAgentCrud.ts`
- Create: `src/components/agent-manager/useDeptReorder.ts`
- Modify: `src/components/agent-manager/types.ts` (add hook param/return types)
- Modify: `src/components/AgentManager.tsx`

**Context:** Already partially decomposed (AgentsTab, DepartmentsTab, modals extracted). The remaining 705 lines are almost entirely hookable CRUD + drag-reorder logic. Three hooks with clear dependency: `useIsolatedPackPersist` is the leaf, both `useAgentCrud` and `useDeptReorder` consume its `persistIsolatedProfile`.

**Dependency graph:**
```
AgentManager.tsx (root ~180 lines)
  └── useIsolatedPackPersist (leaf, ~25 lines)
       ├── useAgentCrud (sibling, ~195 lines) — receives persistIsolatedProfile
       └── useDeptReorder (sibling, ~140 lines) — receives persistIsolatedProfile
```

- [ ] **Step 1: Add hook types to `types.ts`** — Add `UseIsolatedPackPersistParams`/`Return`, `UseAgentCrudParams`/`Return`, `UseDeptReorderParams`/`Return` interfaces. Add `ServerNode`, `WorkflowPackKey`, `OfficePackProfile` to imports.

- [ ] **Step 2: Create `useIsolatedPackPersist.ts`** — Extract `persistIsolatedProfile` callback (lines 53–63). ~25 lines.

- [ ] **Step 3: Create `useAgentCrud.ts`** — Extract agent modal state + all agent CRUD callbacks (lines 37–42, 73–81, 115–338). ~195 lines.

- [ ] **Step 4: Create `useDeptReorder.ts`** — Extract department order state + drag-drop callbacks (lines 46–51, 65–71, 356–471). ~140 lines.

- [ ] **Step 5: Rewrite root** — ~180 lines: hook calls, 3 inline callbacks (openCreateDept, handleIsolatedDepartmentSave/Delete, handleAssignRoom), memos, JSX.

- [ ] **Step 6: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 7: Commit**

```bash
git add src/components/AgentManager.tsx src/components/agent-manager/
git commit -m "refactor: extract 3 hooks from AgentManager

705 lines → 180-line root + useIsolatedPackPersist (25 lines),
useAgentCrud (195 lines), useDeptReorder (140 lines)."
```

---

## Task 5: Split `TerminalPanel.tsx` (964 → ~140 lines)

**Files:**
- Create: `src/components/terminal-panel/useTerminalData.ts`
- Create: `src/components/terminal-panel/useInterventionState.ts`
- Create: `src/components/terminal-panel/InterventionPanel.tsx`
- Create: `src/components/terminal-panel/ProgressHintsStrip.tsx`
- Create: `src/components/terminal-panel/MeetingMinutesTab.tsx`
- Create: `src/components/terminal-panel/TerminalTab.tsx`
- Modify: `src/components/TerminalPanel.tsx`

**Context:** Mixes interrupt/intervention state management, polling data fetching, scroll behavior, and complex two-tab JSX. The `useInterventionState` hook (~180 lines) is the highest-value extraction for reducing cognitive load.

**Critical wiring note:** `useTerminalData` calls `setInterruptProof` (owned by `useInterventionState`), and `useInterventionState` calls `fetchTerminal` (returned by `useTerminalData`). Resolution: use a `useRef` bridge — root creates `setInterruptProofRef`, passes a stable callback `(proof) => setInterruptProofRef.current?.(proof)` to `useTerminalData`, then wires `setInterruptProofRef.current = setInterruptProof` after both hooks run.

- [ ] **Step 1: Create `useTerminalData.ts`** — Extract terminal/minutes polling, scroll state, refs (lines 24–30, 74–178). Takes `onInterruptProofReceived` callback parameter. ~90 lines.

- [ ] **Step 2: Create `useInterventionState.ts`** — Extract all intervention state + async handlers: pause, inject+resume, resume (lines 31–43, 65–71, 180–382). ~180 lines. Takes `fetchTerminal` as callback parameter.

- [ ] **Step 3: Create `InterventionPanel.tsx`** — Extract intervention form JSX (lines 576–697). Display-only, all state via props. ~120 lines.

- [ ] **Step 4: Create `ProgressHintsStrip.tsx`** — Extract progress hints footer (lines 888–936) plus helper functions `compactHintText`, `shortPath`, `hintLineLabel` (lines 398–437). ~60 lines.

- [ ] **Step 5: Create `MeetingMinutesTab.tsx`** — Extract minutes tab content (lines 763–886) plus `meetingTypeLabel`/`meetingStatusLabel` helpers. ~125 lines.

- [ ] **Step 6: Create `TerminalTab.tsx`** — Extract terminal body + task-log strip (lines 700–762). ~75 lines.

- [ ] **Step 7: Rewrite root** — ~140 lines: header, footer, hook calls with ref bridge, conditional rendering.

- [ ] **Step 8: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 9: Commit**

```bash
git add src/components/TerminalPanel.tsx src/components/terminal-panel/
git commit -m "refactor: split TerminalPanel into 6 focused modules

964-line monolith → 140-line root + 2 hooks + 4 sub-components.
useInterventionState encapsulates the interrupt state machine."
```

---

## Task 6: Split `GatewaySettingsTab.tsx` (940 → ~130 lines)

**Files:**
- Create: `src/components/settings/gateway-settings/useGatewayData.ts`
- Create: `src/components/settings/gateway-settings/useDiscordChannelLookup.ts`
- Create: `src/components/settings/gateway-settings/useChatEditor.ts`
- Create: `src/components/settings/gateway-settings/ChatSessionList.tsx`
- Create: `src/components/settings/gateway-settings/RuntimeSessionsPanel.tsx`
- Create: `src/components/settings/gateway-settings/ReceiverStatusPanel.tsx`
- Modify: `src/components/settings/GatewaySettingsTab.tsx`

**Context:** The `gateway-settings/` subdirectory already exists with `state.ts`, `constants.ts`, and `ChatEditorModal.tsx`. New files slot into the existing structure.

- [ ] **Step 1: Create `useGatewayData.ts`** — Extract agents, workflow packs, runtime sessions, receiver status loading (lines 34–59, 421–507). Returns typed data + loaders.

- [ ] **Step 2: Create `useDiscordChannelLookup.ts`** — Extract debounced Discord channel lookup with abort sequencing (lines 63–66, 131–180, 450–490). Takes editor state as input.

- [ ] **Step 3: Create `useChatEditor.ts`** — Extract editor state + CRUD handlers: open/close modal, save, persistChannelsForm (lines 61–62, 183–373).

- [ ] **Step 4: Create `ChatSessionList.tsx`** — Extract chat row list rendering (lines 539–691). Display-only with edit/delete callbacks.

- [ ] **Step 5: Create `RuntimeSessionsPanel.tsx`** — Extract runtime sessions display (lines 894–917). Returns null if empty.

- [ ] **Step 6: Create `ReceiverStatusPanel.tsx`** — Extract Telegram/Discord receiver status (lines 725–799). Returns null if no data.

- [ ] **Step 7: Rewrite root** — ~130 lines: hook calls, derived state, test-send section, ChatEditorModal.

- [ ] **Step 8: Post-extraction cleanup** — Move `WorkflowPackOption` type from `ChatEditorModal.tsx` to `useGatewayData.ts` and re-import.

- [ ] **Step 9: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 10: Commit**

```bash
git add src/components/settings/GatewaySettingsTab.tsx src/components/settings/gateway-settings/
git commit -m "refactor: split GatewaySettingsTab into 6 focused modules

940-line monolith → 130-line root + 3 hooks + 3 sub-components.
Slots into existing gateway-settings/ directory structure."
```

---

## Task 7: Split `RetroOfficeView.tsx` (851 → ~100 lines)

**Files:**
- Create: `src/components/office-view/agentSprites.ts`
- Create: `src/components/office-view/useAgentPositions.ts`
- Create: `src/components/office-view/usePixiApp.ts`
- Create: `src/components/office-view/useAgentLayer.ts`
- Create: `src/components/office-view/useServerLayer.ts`
- Modify: `src/components/RetroOfficeView.tsx`

**Context:** This is the most complex split due to Pixi.js ref coupling. The animation loop and wander state machine are tightly coupled to the Pixi ticker. Hooks must receive refs as arguments (stable `MutableRefObject` identity) rather than closing over component variables.

**Ref ownership strategy (critical):**
- Root creates: `agentSpritesRef`, `agentAnimRef`, `serverSpritesRef`, `collisionGridRef`, `mapDimsRef`, `objectsRef`, `mapPixelRef`, `serverSlotsRef` (all with empty initial values)
- `usePixiApp` receives these refs and writes `.current` during async init — does NOT create them internally
- `useAgentPositions` receives the same refs and reads `.current` at call time (always after init)
- `useAgentLayer` and `useServerLayer` receive refs and read/write sprite maps
- This avoids the chicken-and-egg problem: all hooks share the same ref instances

- [ ] **Step 1: Create `agentSprites.ts`** — Extract types (`WalkDir`, `WalkFrames`, `AgentAnimState`), constants (`WALK_FRAME_MS`, `AGENT_SPEED`, `TILE_W/H`, `CHAR_FRAME_W/H/COLS`, `TEAM_AREA_NAMES`), and functions (`pickByHash`, `loadCharWalkFrames`) from lines 32–103. Pure utility, no React.

- [ ] **Step 2: Create `useAgentPositions.ts`** — Extract `getDeptTeamIndex`, `getObjects`, `getAgentTarget` callbacks (lines 148–213). Takes 5 refs as args. Returns 3 stable callbacks.

- [ ] **Step 3: Create `usePixiApp.ts`** — Extract the main Pixi init `useEffect` (lines 216–618). This is the largest extraction (~400 lines). Takes container ref, zoom state, all data refs, sprite refs, and `getAgentTarget` callback. Creates `appRef`/`worldRef`/`agentLayerRef` internally. Receives 5 shared refs as args (writes into them). Contains the ticker with animation loop.

- [ ] **Step 4: Create `useAgentLayer.ts`** — Extract agent sprite add/remove `useEffect` (lines 621–721). Takes agents, loading state, all relevant refs, `getAgentTarget`. ~100 lines.

- [ ] **Step 5: Create `useServerLayer.ts`** — Extract server sprite add/remove `useEffect` (lines 723–814). Takes servers, allocations, loading, refs. ~90 lines.

- [ ] **Step 6: Rewrite root** — ~100 lines: ref declarations, live-data ref syncing, hook calls in order (useAgentPositions → usePixiApp → useAgentLayer → useServerLayer), loading overlay, canvas div, zoom pill.

- [ ] **Step 7: Verify**

```bash
pnpm exec tsc --noEmit && pnpm lint && pnpm test:web
```

- [ ] **Step 8: Smoke test in browser**

```bash
pnpm dev
```
Verify: agents animate, servers render, zoom slider works, department click opens overlay.

- [ ] **Step 9: Commit**

```bash
git add src/components/RetroOfficeView.tsx src/components/office-view/
git commit -m "refactor: split RetroOfficeView into 5 focused modules

851-line Pixi.js monolith → 100-line root + agentSprites utility,
useAgentPositions, usePixiApp, useAgentLayer, useServerLayer.
Ref ownership model: root creates, hooks receive and read/write."
```

---

## Execution Order

Tasks are independent. Recommended order by complexity:

| Priority | Task | Risk |
|----------|------|------|
| First | Task 1 (ObservabilitySettingsTab) | Trivial — already well-separated internally |
| Second | Task 2 (office-workflow-pack) | Trivial — pure TS, no JSX |
| Third | Task 3 (ComfyUiSettingsTab) | Low — self-contained parser |
| Fourth | Task 4 (AgentManager) | Low — already partially decomposed |
| Fifth | Task 6 (GatewaySettingsTab) | Moderate — existing subdirectory helps |
| Sixth | Task 5 (TerminalPanel) | Moderate — circular ref bridge needed |
| Last | Task 7 (RetroOfficeView) | Complex — Pixi.js ref coupling |
