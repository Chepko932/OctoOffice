# Frontend State Management Assessment

**Date:** 2026-03-28
**Scope:** `src/App.tsx` and its immediate rendering tree
**Status:** Read-only analysis — no code changes

---

## 1. All useState and useRef Calls in App.tsx

### useState (29 total)

| # | State Variable | Type | What It Manages |
|---|---------------|------|-----------------|
| 1 | `view` | `View` | Current active view/route (`"office"`, `"tasks"`, `"agents"`, etc.) |
| 2 | `departments` | `Department[]` | All company departments from the DB |
| 3 | `agents` | `Agent[]` | All agents (global + optional seed agents) |
| 4 | `tasks` | `Task[]` | All tasks from the DB |
| 5 | `messages` | `Message[]` | Chat messages loaded for the active conversation |
| 6 | `stats` | `CompanyStats \| null` | Aggregated company stats (task counts, agent counts) |
| 7 | `settings` | `CompanySettings` | Full company settings object from the DB |
| 8 | `cliStatus` | `CliStatusMap \| null` | CLI provider status map (detected providers and versions) |
| 9 | `subAgents` | `SubAgent[]` | Sub-agents spawned by primary agents during task execution |
| 10 | `subtasks` | `SubTask[]` | Pipeline subtasks (phases within a task) |
| 11 | `servers` | `ServerNode[]` | SSH/compute server nodes |
| 12 | `serverAllocations` | `ServerAllocation[]` | Active allocations of tasks to servers |
| 13 | `selectedAgent` | `Agent \| null` | Agent whose detail panel is open |
| 14 | `selectedDepartment` | `Department \| null` | Department whose detail overlay is open |
| 15 | `selectedServer` | `ServerNode \| null` | Server whose config panel is open |
| 16 | `chatAgent` | `Agent \| null` | The agent the chat panel is currently open for |
| 17 | `showChat` | `boolean` | Whether the chat panel overlay is visible |
| 18 | `taskPanel` | `{ taskId: string; tab: TaskPanelTab } \| null` | Which task and tab the terminal/minutes panel shows |
| 19 | `loading` | `boolean` | Initial bootstrap loading gate |
| 20 | `unreadAgentIds` | `Set<string>` | Agent IDs with unread chat messages (drives badge indicators) |
| 21 | `crossDeptDeliveries` | `CrossDeptDelivery[]` | Pending cross-department deliveries (WS-driven) |
| 22 | `ceoOfficeCalls` | `CeoOfficeCall[]` | Pending CEO office call events |
| 23 | `meetingPresence` | `MeetingPresence[]` | Who is currently in a meeting (for active meeting task detection) |
| 24 | `oauthResult` | `OAuthCallbackResult \| null` | OAuth redirect callback data (transient, URL-driven) |
| 25 | `taskReport` | `TaskReportDetail \| null` | Task report data for the report popup overlay |
| 26 | `autonomousActions` | `AutonomousActionEvent[]` | Autonomous agent action events for the activity feed |
| 27 | `showReportHistory` | `boolean` | Controls report history modal visibility |
| 28 | `showAgentStatus` | `boolean` | Controls agent status panel visibility |
| 29 | `showRoomManager` | `boolean` | Controls office room manager overlay visibility |
| 30 | `showDecisionInbox` | `boolean` | Controls decision inbox modal visibility |
| 31 | `decisionInboxLoading` | `boolean` | Loading state for decision inbox fetch |
| 32 | `decisionInboxItems` | `DecisionInboxItem[]` | Current decision inbox items |
| 33 | `decisionReplyBusyKey` | `string \| null` | Key of the decision item currently being replied to |
| 34 | `activeRoomThemeTargetId` | `string \| null` | Department ID highlighted in room manager |
| 35 | `customRoomThemes` | `RoomThemeMap` | Map of department ID → custom room theme (persisted to localStorage + DB) |
| 36 | `agentSidebarOpen` | `boolean` | Whether the right agent sidebar is expanded |
| 37 | `mobileNavOpen` | `boolean` | Whether the mobile navigation drawer is open |
| 38 | `mobileHeaderMenuOpen` | `boolean` | Whether the mobile header dropdown is open |
| 39 | `officePackBootstrappingLabel` | `string \| null` | Transient label shown during office pack switch animation |
| 40 | `runtimeOs` | `RuntimeOs` | Detected host OS (constant after mount, initializer only) |
| 41 | `forceUpdateBanner` | `boolean` | Whether to force the update banner (constant, env-driven) |
| 42 | `updateStatus` | `api.UpdateStatus \| null` | Latest version check result |
| 43 | `dismissedUpdateVersion` | `string` | Version string the user last dismissed the update banner for |
| 44 | `streamingMessage` | `{ message_id, agent_id, agent_name, agent_avatar, content } \| null` | In-progress streamed message from WebSocket |

> Note: The task description states 25+; the actual count is 44 distinct `useState` declarations (several cover two variables each conceptually).

### useRef (9 total)

| Ref | Type | Purpose |
|-----|------|---------|
| `hasLocalRoomThemesRef` | `boolean` | Tracks whether localStorage has room themes; avoids unnecessary overwrites on bootstrap |
| `viewRef` | `View` | Mirror of `view` for use in WS event handlers (avoids stale closure) |
| `agentsRef` | `Agent[]` | Mirror of `agents` for use in WS event handlers |
| `tasksRef` | `Task[]` | Mirror of `tasks` for use in WS event handlers |
| `subAgentsRef` | `SubAgent[]` | Mirror of `subAgents` for use in WS event handlers |
| `codexThreadToSubAgentIdRef` | `Map<string, string>` | Maps Codex thread IDs to sub-agent IDs; mutation-only, no re-render needed |
| `codexThreadBindingTsRef` | `Map<string, number>` | Timestamp of Codex thread binding; mutation-only |
| `subAgentStreamTailRef` | `Map<string, string>` | Tail of streaming content per sub-agent; mutation-only |
| `activeChatRef` | `{ showChat: boolean; agentId: string \| null }` | Mirror of chat state for WS event handlers (avoids stale closure) |
| `officePackBootstrapReqRef` | `number` | Request counter to guard against out-of-order pack-switch async responses |
| `settingsThemeRef` | `string \| undefined` | Tracks last DB-synced theme value to avoid feedback loops on theme toggle |

---

## 2. State Categorized by Concern

### Domain Models
State that represents persistent business entities fetched from the server:

- `departments` — company org structure
- `agents` — employee roster (merged global + pack seeds)
- `tasks` — work item queue
- `messages` — conversation history
- `stats` — aggregated metrics
- `settings` — company configuration
- `subAgents` — runtime-spawned sub-agents
- `subtasks` — task pipeline phases
- `servers` + `serverAllocations` — compute infrastructure

### Selection State
State that tracks which entity the user has focused/drilled into:

- `selectedAgent` — drives `AgentDetail` overlay
- `selectedDepartment` — drives `DepartmentDetail` overlay
- `selectedServer` — drives `ServerConfigPanel` overlay
- `chatAgent` — which agent the chat panel targets
- `taskPanel` — which task + tab the terminal/minutes panel shows
- `view` — current navigation view

### UI State (modals, panels, overlays)

- `showChat`
- `showDecisionInbox`
- `showReportHistory`
- `showAgentStatus`
- `showRoomManager`
- `loading` (bootstrap gate)
- `agentSidebarOpen`
- `mobileNavOpen`
- `mobileHeaderMenuOpen`
- `officePackBootstrappingLabel` (transient animation label)

### Notification / Real-time Events

- `unreadAgentIds` — chat unread badges
- `crossDeptDeliveries` — WS-pushed delivery events
- `ceoOfficeCalls` — WS-pushed office call events
- `meetingPresence` — WS-pushed meeting presence
- `autonomousActions` — WS-pushed agent autonomy events
- `streamingMessage` — in-flight streamed chat message
- `decisionInboxItems` + `decisionInboxLoading` + `decisionReplyBusyKey` — decision inbox runtime

### Preferences / Configuration

- `customRoomThemes` — persisted to localStorage + DB
- `activeRoomThemeTargetId` — which department is highlighted in room manager
- `updateStatus` + `dismissedUpdateVersion` — app update banner
- `runtimeOs` + `forceUpdateBanner` — constants set at mount (effectively frozen state)
- `oauthResult` — transient OAuth redirect result (URL-driven, cleared on use)
- `cliStatus` — CLI provider detection result
- `taskReport` — report popup data (populated by WS event, cleared on close)

---

## 3. Prop Drilling Chains

### Chain depth notation
`App.tsx → ComponentA → ComponentB` indicates state flows through prop interfaces at each arrow.

### Chain 1: Domain data through AppMainLayout → views
`agents`, `tasks`, `departments`, `subtasks`, `subAgents`, `settings`, `stats`, `servers`, `serverAllocations` flow:

```
App.tsx
  → AppMainLayout (41 props total)
      → Dashboard          (agents, tasks, servers, stats, settings.companyName, settings.autonomousMode)
      → TaskBoard          (tasks, agents, departments, subtasks, + 10 action callbacks)
      → AgentManager       (agents, departments, settings)
      → SettingsPanel      (settings, cliStatus, agents, oauthResult)
      → AgentSidebar       (agents, departments)
      → RetroOfficeView    (agents, departments, servers, serverAllocations)
      → ProjectsView       (agents, departments)
```

**AppMainLayout** itself receives 41 props. The `pack.*` resolution hook (`useOfficePackResolution`) inside AppMainLayout re-shapes many of these before passing them down, which is a positive pattern but does not eliminate the drilling.

### Chain 2: Overlay state through AppOverlays
`AppOverlays` receives 40+ props (the full overlay surface):

```
App.tsx
  → AppOverlays (40+ props)
      → ChatPanel          (messages, agents, streamingMessage, 5 action callbacks)
      → DecisionInboxModal (decisionInboxItems, agents, decisionReplyBusyKey, uiLanguage)
      → AgentDetail        (agent, agents, departments, tasks, subAgents, subtasks, activeOfficeWorkflowPack)
      → DepartmentDetail   (department, agents, tasks)
      → TerminalPanel      (tasks, agents — looked up by taskId)
      → TaskReportPopup    (agents, departments, uiLanguage)
      → ReportHistory      (agents, departments, uiLanguage)
      → AgentStatusPanel   (agents, uiLanguage)
      → ServerConfigPanel  (servers, agents, serverAllocations)
      → OfficeRoomManager  (customRoomThemes, roomManagerDepartments)
```

`AppOverlays` is primarily a pure routing/conditional-render component — it adds no logic but serves as a mandatory intermediate for all overlay state.

### Chain 3: Settings and CLI status
```
App.tsx [settings, cliStatus]
  → AppMainLayout
      → SettingsPanel [settings, cliStatus, agents, oauthResult]
          → GeneralSettingsTab, CliSettingsTab, ApiSettingsTab, … (settings fields)
```

`settings` is passed as a complete object to SettingsPanel, which re-derives form state from it — reasonable, but every settings change at the App level triggers potential re-renders throughout the tree.

### Chain 4: Decision inbox
```
App.tsx [showDecisionInbox, decisionInboxLoading, decisionInboxItems, decisionReplyBusyKey]
  → AppOverlays
      → DecisionInboxModal
```
Three levels of indirection for what is essentially a standalone modal's internal state. `decisionInboxLoading` and `decisionReplyBusyKey` could be local to a dedicated modal wrapper.

### Chain 5: uiLanguage / labels
The `labels` object is computed in App.tsx via `useAppLabels` and passed as a single structured prop to AppMainLayout, which destructures it for RetroHeader, MobileHeader, and the room manager label list. This is already reasonably consolidated, though `uiLanguage` is separately threaded through AppOverlays as a flat string.

### Top 5 heaviest components by prop count (from App.tsx root)

| Component | Props Received | Key Pain Points |
|-----------|---------------|-----------------|
| `AppMainLayout` | 41 | Acts as a mega-prop-relay; 15+ props are passed straight through to children without use |
| `AppOverlays` | ~40 | Pure conditional-render relay; no internal logic, all state flows through it |
| `TaskBoard` | 17 | All task CRUD callbacks pass through; no local access to agent/dept data |
| `AgentDetail` | 14 | Receives full `tasks`, `subAgents`, `subtasks` arrays to filter locally |
| `SettingsPanel` | 7 | Receives full `settings` object and re-derives form state from it |

---

## 4. Architecture Recommendations

### 4.1 What Should Become React Context Providers

**Priority 1 — Domain Data Context**

Create a single `OfficeDataContext` (or split into `AgentsContext`, `TasksContext`):

```
Candidates: agents, departments, tasks, subtasks, subAgents, stats, settings
```

These are read by almost every view. A context with a stable reference (updated via `useReducer` or immutable updates) would eliminate the need to thread them through AppMainLayout → each view. In React 19, the compiler's memoization makes context consumption cheaper than in prior versions.

Suggested shape:
```ts
interface OfficeDataContextValue {
  agents: Agent[];
  departments: Department[];
  tasks: Task[];
  subtasks: SubTask[];
  subAgents: SubAgent[];
  stats: CompanyStats | null;
  settings: CompanySettings;
}
```

**Priority 2 — Infrastructure Context**

Create an `InfraContext` for `servers` and `serverAllocations`. These are read by Dashboard, RetroOfficeView, and ServerConfigPanel — currently drilled through AppMainLayout and AppOverlays.

**Priority 3 — Notification Context**

Create a `NotificationsContext` for:
- `unreadAgentIds`
- `crossDeptDeliveries`
- `ceoOfficeCalls`
- `autonomousActions`
- `streamingMessage`
- `meetingPresence`

These are WS-driven reactive values consumed by RetroHeader, AgentSidebar, and chat components. Centralizing them removes 8 props from AppMainLayout's interface.

**Priority 4 — Decision Inbox Context (or co-locate)**

`showDecisionInbox`, `decisionInboxLoading`, `decisionInboxItems`, `decisionReplyBusyKey` are tightly coupled to a single modal. Extract them into a `DecisionInboxProvider` that wraps the modal and exposes `openDecisionInbox()` via context. The modal can then be self-contained.

### 4.2 What Should Stay as Local State

- `view` — owned by App.tsx as the routing controller; changing this is a top-level concern
- `selectedAgent`, `selectedDepartment`, `selectedServer` — selection state is transient and only meaningful when the overlay is open; co-location with AppOverlays would be better than Context
- `showChat`, `showReportHistory`, `showAgentStatus`, `showRoomManager` — UI-only boolean flags; these can be co-located with their respective overlay components once those are refactored to self-mount
- `mobileNavOpen`, `mobileHeaderMenuOpen` — owned by MobileHeader internally; should move there
- `loading` — bootstrap gate; stays in App.tsx
- `agentSidebarOpen` — could move into AgentSidebar as self-managed local state
- `oauthResult` — transient URL-driven result; stays near the top for redirect handling
- `officePackBootstrappingLabel` — transient animation state; stays where the pack-switch logic lives
- `runtimeOs`, `forceUpdateBanner` — constants; convert to `useMemo(() => detectRuntimeOs(), [])` or module-level singletons rather than `useState`

### 4.3 State Library Assessment

**Verdict: Context API is sufficient. A state library is not warranted yet.**

Reasoning:
- The domain model state is server-synchronized, not complex client-side derived state. A library like Zustand or Jotai shines for fine-grained atom subscriptions or middleware (persistence, devtools), but the existing `useRealtimeSync` + `useLiveSyncScheduler` pattern already handles the reactive layer.
- React 19's compiler (enabled in this project via Vite 7 + React 19) provides automatic memoization that reduces the historical cost of Context consumers re-rendering.
- The codebase already shows good instincts: hooks like `useAppActions`, `useAppBootstrapData`, `useRealtimeSync`, and `useLiveSyncScheduler` already extract logic correctly; the remaining problem is state *location* and *distribution*, not complexity.
- If async derived state becomes necessary (e.g., computed cross-department metrics, filtered agent lists with complex cache invalidation), **Jotai** would be the preferred addition — its atomic model composes well with the existing hook architecture.

### 4.4 Proposed Migration Order

**Phase 1 — Low-risk, high-leverage (no behavior change)**

1. Move `mobileNavOpen` and `mobileHeaderMenuOpen` into `MobileHeader` as local state. Remove 2 props from App → AppMainLayout.
2. Move `agentSidebarOpen` into `AgentSidebar` as local state with an optional `defaultOpen` prop. Remove 2 props from App → AppMainLayout.
3. Convert `runtimeOs` and `forceUpdateBanner` to module-level constants (they never change after mount). Remove 2 `useState` calls.

**Phase 2 — Domain Data Context**

4. Create `src/app/OfficeDataContext.tsx` with `OfficeDataContext` and `useOfficeData()` hook.
5. Move `agents`, `departments`, `tasks`, `subtasks`, `subAgents`, `stats` into the context. The setter functions remain in App.tsx (passed down only to hooks that need them: `useRealtimeSync`, `useLiveSyncScheduler`, `useAppActions`).
6. Update TaskBoard, AgentDetail, AgentSidebar, Dashboard, ProjectsView, DepartmentDetail, TerminalPanel, ReportHistory, AgentStatusPanel to consume `useOfficeData()` directly. Remove ~60 prop-thread entries across AppMainLayout + AppOverlays.

**Phase 3 — Settings Context**

7. Create `src/app/SettingsContext.tsx`. Move `settings` and `setSettings` into context.
8. `useAppActions`, `handleOfficeWorkflowPackChange`, and SettingsPanel consume it directly.
9. Remove `settings` threading through AppMainLayout → SettingsPanel, AgentManager, RetroOfficeView-pack-resolution.

**Phase 4 — Notifications Context**

10. Create `src/app/NotificationsContext.tsx`. Move `unreadAgentIds`, `crossDeptDeliveries`, `ceoOfficeCalls`, `autonomousActions`, `streamingMessage`, `meetingPresence` into context.
11. RetroHeader and AgentSidebar consume notification counts directly. Remove ~8 props from AppMainLayout.

**Phase 5 — Overlay co-location (optional, higher risk)**

12. Refactor overlay components (DecisionInboxModal, ReportHistory, AgentStatusPanel) to self-manage their open/close state via a trigger pattern (context-based `openModal()` calls) rather than receiving `show*` booleans from App.tsx.
13. This eliminates the `AppOverlays` relay component as a large prop-passing surface.

---

## 5. Summary

| Concern | Current | Recommended |
|---------|---------|-------------|
| Domain models (agents, tasks, etc.) | 9 useState in App.tsx, drilled 3 levels | Extract to `OfficeDataContext` |
| Settings | 1 useState in App.tsx, drilled 3 levels | Extract to `SettingsContext` |
| Notifications (WS events) | 6 useState in App.tsx, drilled through AppMainLayout | Extract to `NotificationsContext` |
| Selection state | 3 useState in App.tsx, passed to AppOverlays | Keep near App.tsx; co-locate with AppOverlays |
| UI toggles (modals) | 5 boolean useState, passed through AppOverlays | Co-locate with modal trigger sites or use a modal context |
| Mobile nav state | 2 useState in App.tsx | Move into MobileHeader |
| Decision inbox | 4 useState in App.tsx | Extract to DecisionInboxProvider |
| Constants masquerading as state | `runtimeOs`, `forceUpdateBanner` | Convert to module-level constants |
| State library | Not used | Not needed; Context + React 19 compiler is sufficient |

The single highest-leverage change is **Phase 2** (OfficeDataContext): it eliminates the most prop-passing surface area and unblocks all downstream components from needing AppMainLayout or AppOverlays as intermediaries for read access to core business data.
