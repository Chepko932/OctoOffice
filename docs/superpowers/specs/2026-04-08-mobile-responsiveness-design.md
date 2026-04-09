# Mobile Responsiveness Design Spec

**Date:** 2026-04-08
**Status:** Implemented (Phase 1)
**Scope:** Full mobile responsiveness for all views, phones through tablets

---

## Overview

Make the OctoOffice dashboard fully functional on all screen sizes from 390px (phones) through 1024px (tablets) to desktop. Uses a two-phase approach: Phase 1 builds separate `Mobile*` components switched via `useMobile()`, Phase 2 integrates mobile logic into existing components and removes duplication.

## Breakpoint Strategy

- **Mobile:** `< 1024px` (everything below Tailwind `lg`)
- **Desktop:** `>= 1024px`
- Single breakpoint, no intermediate tablet breakpoint — mobile layout is fluid from 390px to 1023px
- Detection via `useMobile()` hook using `window.matchMedia('(max-width: 1023px)')` — aligns exactly with Tailwind `lg:` (min-width: 1024px)

## Global Rules

- **Touch targets:** All interactive elements minimum 44x44px on mobile
- **Viewport height:** Use `100dvh` instead of `100vh` (accounts for mobile browser URL bar)
- **Safe area:** Bottom elements respect `env(safe-area-inset-bottom)` for iPhone home indicator
- **Pack Editor:** Hidden on mobile with toast hint "Pack Editor ist auf Desktop verfügbar"

## Phase 1: Separate Mobile Components

### File Structure

```
src/
  hooks/useMobile.ts                          ← NEW: central mobile detection hook
  components/
    mobile/
      MobileBottomTabBar.tsx                  ← NEW: bottom navigation
      MobileBottomSheet.tsx                   ← NEW: reusable bottom sheet
      MobileMissionControl.tsx                ← NEW: office view mobile layout
      MobileTaskBoard.tsx                     ← NEW: task list mobile layout
      MobileChatPanel.tsx                     ← NEW: chat mobile layout
      MobileTerminalPanel.tsx                 ← NEW: terminal as bottom sheet
      MobileProjectsView.tsx                  ← NEW: tab-based projects layout
```

### Switch Pattern

Existing components get a simple switch at the top level:

```tsx
// Example: MissionControl.tsx
import { useMobile } from "@/hooks/useMobile";
import { MobileMissionControl } from "@/components/mobile/MobileMissionControl";

export function MissionControl(props) {
  const { isMobile } = useMobile();
  if (isMobile) return <MobileMissionControl {...props} />;
  // ... existing desktop code unchanged
}
```

Desktop code stays untouched during Phase 1. No refactoring, no regressions.

### Phase 2: Integration

After mobile components are validated, merge mobile and desktop logic into unified responsive components using Tailwind breakpoints and conditional rendering. Remove `Mobile*` files and the switch pattern. `useMobile()` hook remains for cases where CSS alone isn't sufficient (e.g., different component trees).

---

## 1. Navigation & Shell

### Mobile Header (existing, improved)

- All buttons upgraded to 44x44px touch targets (currently 32px)
- Hamburger menu removed — replaced by Bottom Tab Bar
- Retains: App title, Decision Inbox badge, Connection Status

### Bottom Tab Bar (new)

```
┌───────┬───────┬───────┬───────┬───────┐
│ Office│ Tasks │ Chat  │  Ops  │ More  │
│  🏢   │  📋   │  💬   │  ⚙️   │  ···  │
└───────┴───────┴───────┴───────┴───────┘
```

- Fixed at bottom of viewport
- Height: `56px + env(safe-area-inset-bottom)`
- 5 tabs: Office, Tasks, Chat, Ops, More
- "More" opens a bottom sheet with: Roster, Library, Projects, Schedules, Settings
- Active tab highlighted with accent color
- Content area gets `pb-[calc(56px+env(safe-area-inset-bottom))]` padding
- Hidden when Chat is active (input field replaces it)

### RetroSidebar

- Not rendered on mobile (Bottom Tab Bar replaces it)
- No hamburger overlay needed

---

## 2. MissionControl (Office View)

### Layout

```
┌─────────────────────┐
│ MobileHeader        │
├─────────────────────┤
│ RetroOfficeView     │  ← Full width, ~45% height
│ (Pixi Canvas)       │
├─────────────────────┤
│ [Agents] [Kanban] [Metrics] │  ← Segment tabs
├─────────────────────┤
│                     │
│ Tab Content         │  ← Remaining height, scrollable
│                     │
├─────────────────────┤
│ BottomTabBar        │
└─────────────────────┘
```

### Behavior

- **Office Canvas** always visible at top, ~45% of available height
- **Pinch-to-zoom** enabled on Pixi canvas (activate Pixi.js touch events)
- **Segment tabs** below canvas switch between:
  - **Agents:** Vertical card list (replaces 270px sidebar)
  - **Kanban:** MiniKanban at full width, horizontal scroll
  - **Metrics:** MetricsStrip at full width
- **DepartmentDetail:** Opens as bottom sheet (slides up) instead of centered modal

---

## 3. TaskBoard

### Layout

```
┌─────────────────────┐
│ MobileHeader        │
├─────────────────────┤
│ [🔍] [Pending|Active|Review|Done|Blocked] [+ New] │
├─────────────────────┤
│                     │
│  Task Card (full w) │  ← Vertical scrollable list
│  Task Card (full w) │
│  Task Card (full w) │
│                     │
├─────────────────────┤
│ BottomTabBar        │
└─────────────────────┘
```

### Behavior

- **No Kanban grid** on mobile — status as horizontal scrollable tabs, content as vertical card list filtered by active status tab
- **Filter** behind filter icon — opens bottom sheet with Pack/Agent/Priority filters
- **"+ New Task"** prominent button, top right
- **Task Cards:** Full width, compact layout showing title, agent, priority, phase
- **Swipe right** on card for quick actions (Approve, Reset)
- **Tap on card** → full-screen bottom sheet with task detail
- **Pull-to-refresh** for task updates

---

## 4. Chat

### Layout

```
┌─────────────────────┐
│ ← Back   Chat   ··· │  ← 44px back button
├─────────────────────┤
│ [Task] [Announce] [Report] [Directive] │
├─────────────────────┤
│                     │
│  Messages           │  ← Full width, scrollable
│                     │
├─────────────────────┤
│ [📎] [Message input...    ] [➤] │  ← 48px height
└─────────────────────┘
```

### Behavior

- Chat accessible via **Bottom Tab Bar** — own tab, not an overlay
- **Back button** (44px) top left, returns to previous view
- **No Bottom Tab Bar** while chat is active — composer input occupies the bottom area. Navigating away from chat (via Back button) restores the Bottom Tab Bar
- Mode tabs (Task/Announce/Report/Directive) horizontally scrollable
- Composer buttons minimum 44px
- Messages use full width with larger avatars than desktop

---

## 5. Terminal Panel

### Behavior

- Opens as **bottom sheet** at 80% viewport height
- **Drag handle** at top for swipe-to-dismiss
- Terminal/Minutes as tabs in sheet header
- Not full-screen — context behind remains partially visible
- Intervention input fields use full width

---

## 6. Modals — Global Pattern

All modals on mobile become **bottom sheets**:

- Slide up from bottom
- Max height: `85dvh`
- Drag handle at top for dismiss
- No centered dialog, no `items-center` on mobile
- Backdrop tap to close

Applies to:
- DepartmentDetail
- TaskCreationDialog
- DecisionInbox
- Skill modals (Learning, Custom)
- AgentStatus panel

---

## 7. Settings

- Already mostly functional (responsive grids, `max-w-5xl`)
- **Fix:** Tab navigation becomes horizontally scrollable instead of wrapping
- **Fix:** All inputs/buttons upgraded to 44px min-height
- No separate mobile component needed — CSS fixes only

---

## 8. Roster / AgentManager

- Grid becomes `grid-cols-1` on mobile (partially exists)
- Agent cards at full width, more compact than desktop
- No separate mobile component needed — Tailwind adjustments

---

## 9. Projects

### Layout

- Sidebar/Editor split becomes **tab pattern**: [Projects] [Editor]
- Project list at full width
- Tap on project switches to Editor tab
- Back button in editor returns to project list

---

## 10. Skills Library

- Grid becomes `grid-cols-1` on mobile
- All modals follow bottom sheet pattern
- No separate mobile component needed — Tailwind adjustments

---

## 11. Ops / Operations Center

- Tabs (Alerts, Nodes, Sessions) remain, full width
- Tables become horizontally scrollable with sticky first column
- No separate mobile component needed — CSS adjustments

---

## 12. Pack Editor

- **Hidden on mobile entirely**
- If user navigates to it (via URL or "More" menu), show message: "Pack Editor ist auf Desktop verfügbar"
- The Workflows/Graph tab is not shown in Bottom Tab Bar or "More" sheet

---

## Component Inventory

### New Components (Phase 1)

| Component | Purpose |
|-----------|---------|
| `useMobile()` | Central hook, `matchMedia <= 1024px` |
| `MobileBottomTabBar` | 5-tab bottom navigation |
| `MobileBottomSheet` | Reusable sheet (modals, filters, details) |
| `MobileMissionControl` | Office view with segment tabs |
| `MobileTaskBoard` | Status-tab filtered card list |
| `MobileChatPanel` | Full-screen chat with back button |
| `MobileTerminalPanel` | 80% bottom sheet terminal |
| `MobileProjectsView` | Tab-based projects/editor |

### Modified Components (Phase 1 — switch logic only)

| Component | Change |
|-----------|--------|
| `MissionControl.tsx` | Add `useMobile()` switch |
| `TaskBoard.tsx` | Add `useMobile()` switch |
| `ChatPanel.tsx` | Add `useMobile()` switch |
| `TerminalPanel.tsx` | Add `useMobile()` switch |
| `ProjectsView.tsx` | Add `useMobile()` switch |
| `AppMainLayout.tsx` | Render `MobileBottomTabBar`, hide sidebar on mobile |
| `MobileHeader.tsx` | Upgrade touch targets to 44px, remove hamburger |

### CSS-Only Fixes (no new component needed)

| Component | Fix |
|-----------|-----|
| `SettingsPanel.tsx` | Scrollable tabs, 44px inputs |
| `AgentManager.tsx` | Force `grid-cols-1` below 1024px |
| `SkillsLibrary` | `grid-cols-1`, bottom sheet modals |
| `OperationsCenter` | Scrollable tables, sticky columns |
| All modals | Bottom sheet pattern on mobile |

---

## Implementation Priority

1. `useMobile()` hook + `MobileBottomSheet` + `MobileBottomTabBar` (foundation)
2. `AppMainLayout` mobile shell (header fixes, bottom bar, sidebar removal)
3. `MobileMissionControl` (most-used view)
4. `MobileTaskBoard` (second most-used)
5. `MobileChatPanel` (core interaction)
6. Modal bottom-sheet conversion (global improvement)
7. `MobileTerminalPanel`
8. `MobileProjectsView`
9. CSS-only fixes (Settings, Roster, Skills, Ops)
10. Pack Editor mobile block message
