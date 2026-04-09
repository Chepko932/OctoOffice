# Mobile Responsiveness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the OctoOffice dashboard fully functional on all screen sizes from 390px (phones) through 1024px (tablets).

**Architecture:** Two-phase approach — Phase 1 builds separate `Mobile*` components in `src/components/mobile/`, switched via a central `useMobile()` hook at the `<= 1024px` breakpoint. Phase 2 (future, not in this plan) merges mobile logic back into main components. A reusable `MobileBottomSheet` handles all modals on mobile. The existing `MOBILE_NAV_ITEMS` bottom nav in `AppMainLayout.tsx:254-264` is replaced with a new 5-tab `MobileBottomTabBar` with a "More" sheet.

**Tech Stack:** React 19, TailwindCSS 4, Vitest, `window.matchMedia`

**Spec:** `docs/superpowers/specs/2026-04-08-mobile-responsiveness-design.md`

---

## File Structure

```
src/
  hooks/
    useMobile.ts                              ← NEW: matchMedia hook (<= 1024px)
    useMobile.test.tsx                        ← NEW: tests
  components/
    mobile/
      MobileBottomTabBar.tsx                  ← NEW: 5-tab bottom nav
      MobileBottomTabBar.test.tsx             ← NEW: tests
      MobileBottomSheet.tsx                   ← NEW: reusable bottom sheet
      MobileBottomSheet.test.tsx              ← NEW: tests
      MobileMissionControl.tsx                ← NEW: office view for mobile
      MobileMissionControl.test.tsx           ← NEW: tests
      MobileTaskBoard.tsx                     ← NEW: status-tab card list
      MobileTaskBoard.test.tsx                ← NEW: tests
      MobileChatPanel.tsx                     ← NEW: chat for mobile
      MobileChatPanel.test.tsx                ← NEW: tests
      MobileTerminalPanel.tsx                 ← NEW: terminal as bottom sheet
      MobileProjectsView.tsx                  ← NEW: tab-based projects
  app/
    AppMainLayout.tsx                         ← MODIFY: swap bottom nav, add useMobile switch
    MobileHeader.tsx                          ← MODIFY: upgrade touch targets, remove hamburger
  components/
    mission-control/MissionControl.tsx        ← MODIFY: add useMobile switch
    TaskBoard.tsx                             ← MODIFY: add useMobile switch
    ChatPanel.tsx                             ← MODIFY: add useMobile switch
    TerminalPanel.tsx                         ← MODIFY: add useMobile switch
    ProjectsView.tsx                          ← MODIFY: add useMobile switch
    DepartmentDetail.tsx                      ← MODIFY: bottom sheet on mobile
```

---

### Task 1: `useMobile()` Hook

**Files:**
- Create: `src/hooks/useMobile.ts`
- Create: `src/hooks/useMobile.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/hooks/useMobile.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useMobile } from "./useMobile";

describe("useMobile", () => {
  let listeners: Array<(e: { matches: boolean }) => void>;
  let currentMatches: boolean;

  beforeEach(() => {
    listeners = [];
    currentMatches = false;
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: currentMatches,
        media: query,
        addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
          listeners.push(cb);
        },
        removeEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
          listeners = listeners.filter((l) => l !== cb);
        },
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns false when viewport is wider than 1024px", () => {
    currentMatches = false;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(false);
  });

  it("returns true when viewport is 1024px or narrower", () => {
    currentMatches = true;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(true);
  });

  it("updates when matchMedia fires a change event", () => {
    currentMatches = false;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(false);

    act(() => {
      listeners.forEach((cb) => cb({ matches: true }));
    });
    expect(result.current.isMobile).toBe(true);
  });

  it("cleans up listener on unmount", () => {
    currentMatches = false;
    const { unmount } = renderHook(() => useMobile());
    expect(listeners.length).toBe(1);
    unmount();
    expect(listeners.length).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/hooks/useMobile.test.tsx`
Expected: FAIL — module `./useMobile` not found

- [ ] **Step 3: Implement the hook**

```ts
// src/hooks/useMobile.ts
import { useState, useEffect } from "react";

const MOBILE_BREAKPOINT = "(max-width: 1024px)";

export function useMobile(): { isMobile: boolean } {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_BREAKPOINT).matches);

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_BREAKPOINT);
    const handler = (e: MediaQueryListEvent | { matches: boolean }) => setIsMobile(e.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  return { isMobile };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/hooks/useMobile.test.tsx`
Expected: 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useMobile.ts src/hooks/useMobile.test.tsx
git commit -m "feat(mobile): add useMobile() hook with matchMedia at 1024px"
```

---

### Task 2: `MobileBottomSheet` Component

**Files:**
- Create: `src/components/mobile/MobileBottomSheet.tsx`
- Create: `src/components/mobile/MobileBottomSheet.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/mobile/MobileBottomSheet.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileBottomSheet } from "./MobileBottomSheet";

describe("MobileBottomSheet", () => {
  it("renders children when open", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByText("Sheet content")).toBeInTheDocument();
  });

  it("does not render children when closed", () => {
    render(
      <MobileBottomSheet open={false} onClose={vi.fn()}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    expect(screen.queryByText("Sheet content")).not.toBeInTheDocument();
  });

  it("calls onClose when backdrop is clicked", () => {
    const onClose = vi.fn();
    render(
      <MobileBottomSheet open onClose={onClose}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    fireEvent.click(screen.getByTestId("bottom-sheet-backdrop"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("renders with a drag handle", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()}>
        <p>Content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByTestId("drag-handle")).toBeInTheDocument();
  });

  it("renders title when provided", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()} title="Filter">
        <p>Content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByText("Filter")).toBeInTheDocument();
  });

  it("respects maxHeight prop", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()} maxHeight="60dvh">
        <p>Content</p>
      </MobileBottomSheet>,
    );
    const sheet = screen.getByTestId("bottom-sheet-panel");
    expect(sheet.style.maxHeight).toBe("60dvh");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileBottomSheet.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the component**

```tsx
// src/components/mobile/MobileBottomSheet.tsx
import type { ReactNode } from "react";

interface MobileBottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  maxHeight?: string;
}

export function MobileBottomSheet({ open, onClose, children, title, maxHeight = "85dvh" }: MobileBottomSheetProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div
        data-testid="bottom-sheet-backdrop"
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        data-testid="bottom-sheet-panel"
        className="relative flex flex-col overflow-hidden rounded-t-2xl"
        style={{
          maxHeight,
          background: "var(--th-bg-primary)",
          borderTop: "1px solid var(--th-border)",
        }}
      >
        <div className="flex flex-col items-center px-4 pt-3 pb-2">
          <div
            data-testid="drag-handle"
            className="h-1 w-10 rounded-full"
            style={{ background: "var(--th-text-secondary)", opacity: 0.4 }}
          />
          {title && (
            <h3 className="mt-2 text-sm font-bold" style={{ color: "var(--th-text-primary)" }}>
              {title}
            </h3>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-[env(safe-area-inset-bottom)]">{children}</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileBottomSheet.test.tsx`
Expected: 6 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/mobile/MobileBottomSheet.tsx src/components/mobile/MobileBottomSheet.test.tsx
git commit -m "feat(mobile): add MobileBottomSheet component for modal sheets"
```

---

### Task 3: `MobileBottomTabBar` Component

**Files:**
- Create: `src/components/mobile/MobileBottomTabBar.tsx`
- Create: `src/components/mobile/MobileBottomTabBar.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/mobile/MobileBottomTabBar.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileBottomTabBar } from "./MobileBottomTabBar";

describe("MobileBottomTabBar", () => {
  const defaultProps = {
    activeView: "office" as const,
    onChangeView: vi.fn(),
  };

  it("renders 5 tab buttons", () => {
    render(<MobileBottomTabBar {...defaultProps} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBe(5);
  });

  it("renders Office, Tasks, Chat, Ops, More tabs", () => {
    render(<MobileBottomTabBar {...defaultProps} />);
    expect(screen.getByText("Office")).toBeInTheDocument();
    expect(screen.getByText("Tasks")).toBeInTheDocument();
    expect(screen.getByText("Chat")).toBeInTheDocument();
    expect(screen.getByText("Ops")).toBeInTheDocument();
    expect(screen.getByText("More")).toBeInTheDocument();
  });

  it("highlights the active tab", () => {
    render(<MobileBottomTabBar {...defaultProps} activeView="tasks" />);
    const tasksBtn = screen.getByText("Tasks").closest("button")!;
    expect(tasksBtn.className).toContain("text-retro-green");
  });

  it("calls onChangeView when a direct tab is tapped", () => {
    const onChangeView = vi.fn();
    render(<MobileBottomTabBar {...defaultProps} onChangeView={onChangeView} />);
    fireEvent.click(screen.getByText("Tasks"));
    expect(onChangeView).toHaveBeenCalledWith("tasks");
  });

  it("opens More sheet when More is tapped", () => {
    render(<MobileBottomTabBar {...defaultProps} />);
    fireEvent.click(screen.getByText("More"));
    expect(screen.getByText("Roster")).toBeInTheDocument();
    expect(screen.getByText("Library")).toBeInTheDocument();
    expect(screen.getByText("Projects")).toBeInTheDocument();
    expect(screen.getByText("Schedules")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("calls onChangeView and closes sheet when a More item is tapped", () => {
    const onChangeView = vi.fn();
    render(<MobileBottomTabBar {...defaultProps} onChangeView={onChangeView} />);
    fireEvent.click(screen.getByText("More"));
    fireEvent.click(screen.getByText("Settings"));
    expect(onChangeView).toHaveBeenCalledWith("settings");
    expect(screen.queryByText("Roster")).not.toBeInTheDocument();
  });

  it("all tab buttons have minimum 44px touch target", () => {
    render(<MobileBottomTabBar {...defaultProps} />);
    const buttons = screen.getAllByRole("button");
    buttons.forEach((btn) => {
      expect(btn.className).toContain("min-h-[56px]");
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileBottomTabBar.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the component**

```tsx
// src/components/mobile/MobileBottomTabBar.tsx
import { useState } from "react";
import type { View } from "../../app/types";
import { MobileBottomSheet } from "./MobileBottomSheet";

interface MobileBottomTabBarProps {
  activeView: View;
  onChangeView: (view: View) => void;
  onOpenChat?: () => void;
}

const PRIMARY_TABS: Array<{ key: View | "chat" | "more"; label: string; icon: string }> = [
  { key: "office", label: "Office", icon: "🏢" },
  { key: "tasks", label: "Tasks", icon: "📋" },
  { key: "chat", label: "Chat", icon: "💬" },
  { key: "operations", label: "Ops", icon: "⚙️" },
  { key: "more", label: "More", icon: "···" },
];

const MORE_ITEMS: Array<{ key: View; label: string; icon: string }> = [
  { key: "agents", label: "Roster", icon: "👥" },
  { key: "skills", label: "Library", icon: "📚" },
  { key: "projects", label: "Projects", icon: "📁" },
  { key: "schedules", label: "Schedules", icon: "📅" },
  { key: "settings", label: "Settings", icon: "⚙️" },
];

export function MobileBottomTabBar({ activeView, onChangeView, onOpenChat }: MobileBottomTabBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (key: string) => {
    if (key === "more") return MORE_ITEMS.some((item) => item.key === activeView);
    return key === activeView;
  };

  const handleTabPress = (key: string) => {
    if (key === "more") {
      setMoreOpen(true);
    } else if (key === "chat") {
      onOpenChat?.();
    } else {
      onChangeView(key as View);
    }
  };

  const handleMoreItemPress = (key: View) => {
    setMoreOpen(false);
    onChangeView(key);
  };

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-30"
        style={{
          background: "var(--th-bg-primary)",
          borderTop: "1px solid var(--th-border)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="grid grid-cols-5">
          {PRIMARY_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleTabPress(tab.key)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-wide ${
                isActive(tab.key) ? "bg-retro-green/15 text-retro-green" : ""
              }`}
              style={!isActive(tab.key) ? { color: "var(--th-text-secondary)" } : undefined}
            >
              <span className="text-base leading-none">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <MobileBottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="flex flex-col gap-1 pb-4">
          {MORE_ITEMS.map((item) => (
            <button
              key={item.key}
              onClick={() => handleMoreItemPress(item.key)}
              className={`flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                activeView === item.key ? "bg-retro-green/15 text-retro-green" : ""
              }`}
              style={activeView !== item.key ? { color: "var(--th-text-primary)" } : undefined}
            >
              <span className="text-lg">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </MobileBottomSheet>
    </>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileBottomTabBar.test.tsx`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/mobile/MobileBottomTabBar.tsx src/components/mobile/MobileBottomTabBar.test.tsx
git commit -m "feat(mobile): add MobileBottomTabBar with 5-tab navigation and More sheet"
```

---

### Task 4: Integrate Mobile Shell into `AppMainLayout`

**Files:**
- Modify: `src/app/AppMainLayout.tsx:254-264` (replace MOBILE_NAV_ITEMS), `:320-367` (header/sidebar), `:630-654` (bottom nav)
- Modify: `src/app/MobileHeader.tsx:66-143` (upgrade touch targets, remove hamburger)

- [ ] **Step 1: Add useMobile import and hook call to AppMainLayout**

In `src/app/AppMainLayout.tsx`, add at top of imports (line ~1):

```tsx
import { useMobile } from "../hooks/useMobile";
import { MobileBottomTabBar } from "../components/mobile/MobileBottomTabBar";
```

Inside the component function (after line ~253, before `MOBILE_NAV_ITEMS`):

```tsx
const { isMobile } = useMobile();
```

- [ ] **Step 2: Replace the old bottom nav with MobileBottomTabBar**

Replace lines 630-654 (the `{!officeExpanded && ( <nav ...` block) with:

```tsx
{!officeExpanded && isMobile && (
  <MobileBottomTabBar
    activeView={view}
    onChangeView={handleChangeView}
    onOpenChat={() => {
      setShowChat(true);
    }}
  />
)}
```

- [ ] **Step 3: Remove the old MOBILE_NAV_ITEMS array**

Delete lines 254-264 (the `MOBILE_NAV_ITEMS` const). It is no longer needed.

- [ ] **Step 4: Update content padding for new bottom bar height**

Find all instances of `pb-20 md:pb-0` in AppMainLayout.tsx and replace with:

```
pb-[calc(56px+env(safe-area-inset-bottom))] lg:pb-0
```

This accounts for the new 56px tab bar + iPhone safe area, and uses `lg:` instead of `md:` since our mobile breakpoint is 1024px.

- [ ] **Step 5: Hide sidebar overlay on mobile — use BottomTabBar instead**

In AppMainLayout.tsx, change the sidebar overlay section (lines ~349-367). The sidebar overlay and its backdrop should only render if `!isMobile`:

Replace:
```tsx
{mobileNavOpen && (
```
with:
```tsx
{mobileNavOpen && !isMobile && (
```

This prevents the hamburger sidebar from appearing since the BottomTabBar replaces it.

- [ ] **Step 6: Update MobileHeader touch targets and remove hamburger**

In `src/app/MobileHeader.tsx`:

a) Change hamburger button (lines 69-78) to a simple app logo or remove it. Replace the hamburger SVG button with:

```tsx
<div className="flex h-11 w-11 items-center justify-center">
  <span className="text-sm font-bold" style={{ color: "var(--th-accent)", fontFamily: "'Press Start 2P'" }}>M</span>
</div>
```

b) Upgrade all `h-8` buttons to `h-11 w-11` for 44px touch targets. Find these button classes in lines 88-143:

Replace `h-8` with `h-11 w-11` on:
- Decision inbox button (line ~90)
- Announcement button (line ~105)
- Tasks button (line ~114)
- More menu button (line ~138)

- [ ] **Step 7: Change MobileHeader breakpoint from md to lg**

In `src/app/MobileHeader.tsx` line 66, change:
```
md:hidden
```
to:
```
lg:hidden
```

In `src/app/AppMainLayout.tsx`, find the desktop topbar (line ~321) and change:
```
hidden md:block
```
to:
```
hidden lg:block
```

Also change the MobileHeader render condition (line ~371) from `md:hidden` related logic — ensure MobileHeader shows up to 1024px.

- [ ] **Step 8: Run the app and visually verify**

Run: `cd /home/dev/OctoOffice && pnpm dev`
Check at 390px viewport: MobileHeader visible, BottomTabBar with 5 tabs, navigation works, More sheet opens.

- [ ] **Step 9: Commit**

```bash
git add src/app/AppMainLayout.tsx src/app/MobileHeader.tsx
git commit -m "feat(mobile): integrate MobileBottomTabBar and upgrade touch targets"
```

---

### Task 5: `MobileMissionControl` Component

**Files:**
- Create: `src/components/mobile/MobileMissionControl.tsx`
- Create: `src/components/mobile/MobileMissionControl.test.tsx`
- Modify: `src/components/mission-control/MissionControl.tsx:53-55` (add switch)

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/mobile/MobileMissionControl.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileMissionControl } from "./MobileMissionControl";

const mockProps = {
  agents: [],
  tasks: [],
  departments: [],
  subtasks: [],
  socketOn: vi.fn(() => () => {}),
  onAgentClick: vi.fn(),
  onSelectDepartment: vi.fn(),
  onTaskClick: vi.fn(),
  onCreateTask: vi.fn(),
  onAssignTask: vi.fn(),
  onFullBoard: vi.fn(),
  onExpandOffice: vi.fn(),
  servers: [],
  serverAllocations: [],
  onSelectServer: vi.fn(),
};

// Mock the heavy child components
vi.mock("../RetroOfficeView", () => ({
  default: () => <div data-testid="office-canvas">Office Canvas</div>,
}));
vi.mock("../mission-control/AgentSidebarPanel", () => ({
  default: () => <div data-testid="agent-panel">Agent Panel</div>,
}));
vi.mock("../mission-control/MiniKanban", () => ({
  default: () => <div data-testid="mini-kanban">Mini Kanban</div>,
}));
vi.mock("../mission-control/MetricsStrip", () => ({
  default: () => <div data-testid="metrics-strip">Metrics Strip</div>,
}));

describe("MobileMissionControl", () => {
  it("renders the office canvas", () => {
    render(<MobileMissionControl {...mockProps} />);
    expect(screen.getByTestId("office-canvas")).toBeInTheDocument();
  });

  it("renders segment tabs for Agents, Kanban, Metrics", () => {
    render(<MobileMissionControl {...mockProps} />);
    expect(screen.getByText("Agents")).toBeInTheDocument();
    expect(screen.getByText("Kanban")).toBeInTheDocument();
    expect(screen.getByText("Metrics")).toBeInTheDocument();
  });

  it("defaults to Agents tab", () => {
    render(<MobileMissionControl {...mockProps} />);
    expect(screen.getByTestId("agent-panel")).toBeInTheDocument();
  });

  it("switches to Kanban tab when tapped", () => {
    render(<MobileMissionControl {...mockProps} />);
    fireEvent.click(screen.getByText("Kanban"));
    expect(screen.getByTestId("mini-kanban")).toBeInTheDocument();
  });

  it("switches to Metrics tab when tapped", () => {
    render(<MobileMissionControl {...mockProps} />);
    fireEvent.click(screen.getByText("Metrics"));
    expect(screen.getByTestId("metrics-strip")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileMissionControl.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement MobileMissionControl**

```tsx
// src/components/mobile/MobileMissionControl.tsx
import { useState } from "react";
import type { Agent, Task, Department, SubTask, ServerNode, ServerAllocation } from "../../types";
import type { WSEventType } from "../../types";
import RetroOfficeView from "../RetroOfficeView";
import AgentSidebarPanel from "../mission-control/AgentSidebarPanel";
import MiniKanban from "../mission-control/MiniKanban";
import MetricsStrip from "../mission-control/MetricsStrip";

type SegmentTab = "agents" | "kanban" | "metrics";

interface MobileMissionControlProps {
  agents: Agent[];
  tasks: Task[];
  departments: Department[];
  subtasks: SubTask[];
  servers: ServerNode[];
  serverAllocations: ServerAllocation[];
  socketOn: (event: WSEventType, handler: (...args: unknown[]) => void) => () => void;
  onAgentClick: (agent: Agent) => void;
  onSelectDepartment: (dept: Department) => void;
  onSelectServer: (server: ServerNode) => void;
  onTaskClick: (task: Task) => void;
  onCreateTask: () => void;
  onAssignTask: (taskId: string, agentId: string) => void;
  onFullBoard: () => void;
  onExpandOffice: () => void;
  activePackKey?: string;
  showCreateTask?: boolean;
  onCloseCreateTask?: () => void;
}

const SEGMENT_TABS: Array<{ key: SegmentTab; label: string }> = [
  { key: "agents", label: "Agents" },
  { key: "kanban", label: "Kanban" },
  { key: "metrics", label: "Metrics" },
];

export function MobileMissionControl({
  agents,
  tasks,
  departments,
  subtasks,
  socketOn,
  onAgentClick,
  onSelectDepartment,
  onTaskClick,
  onCreateTask,
  onFullBoard,
  onExpandOffice,
}: MobileMissionControlProps) {
  const [activeTab, setActiveTab] = useState<SegmentTab>("agents");

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Office Canvas — ~45% height */}
      <div className="relative flex-shrink-0" style={{ height: "45%" }}>
        <RetroOfficeView
          agents={agents}
          departments={departments}
          socketOn={socketOn}
          onSelectDepartment={onSelectDepartment}
          onExpandOffice={onExpandOffice}
        />
      </div>

      {/* Segment Tabs */}
      <div
        className="flex flex-shrink-0 border-b"
        style={{ borderColor: "var(--th-border)", background: "var(--th-bg-primary)" }}
      >
        {SEGMENT_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-2.5 text-xs font-bold tracking-wide transition-colors ${
              activeTab === tab.key ? "border-b-2 border-retro-green text-retro-green" : ""
            }`}
            style={activeTab !== tab.key ? { color: "var(--th-text-secondary)" } : undefined}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === "agents" && (
          <AgentSidebarPanel agents={agents} tasks={tasks} onAgentClick={onAgentClick} />
        )}
        {activeTab === "kanban" && (
          <MiniKanban tasks={tasks} onTaskClick={onTaskClick} onCreateTask={onCreateTask} onFullBoard={onFullBoard} />
        )}
        {activeTab === "metrics" && <MetricsStrip agents={agents} tasks={tasks} subtasks={subtasks} />}
      </div>
    </div>
  );
}
```

**Note:** The exact props passed to `RetroOfficeView`, `AgentSidebarPanel`, `MiniKanban`, and `MetricsStrip` may need adjustment to match their actual interfaces. Check each component's props when implementing and adapt accordingly.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileMissionControl.test.tsx`
Expected: 5 tests PASS

- [ ] **Step 5: Add the useMobile switch to MissionControl.tsx**

In `src/components/mission-control/MissionControl.tsx`, add imports at the top:

```tsx
import { useMobile } from "../../hooks/useMobile";
import { MobileMissionControl } from "../mobile/MobileMissionControl";
```

At the start of the component function body (line ~53), add:

```tsx
const { isMobile } = useMobile();
if (isMobile) return <MobileMissionControl {...props} />;
```

This requires changing the function signature to capture props:

```tsx
export default function MissionControl(props: MissionControlProps) {
  const { isMobile } = useMobile();
  if (isMobile) return <MobileMissionControl {...props} />;

  const { agents, tasks, departments, /* ...destructure rest as before */ } = props;
  // ... rest of existing code
```

- [ ] **Step 6: Run full test suite**

Run: `cd /home/dev/OctoOffice && pnpm test:web`
Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/mobile/MobileMissionControl.tsx src/components/mobile/MobileMissionControl.test.tsx src/components/mission-control/MissionControl.tsx
git commit -m "feat(mobile): add MobileMissionControl with segment tabs for Agents/Kanban/Metrics"
```

---

### Task 6: `MobileTaskBoard` Component

**Files:**
- Create: `src/components/mobile/MobileTaskBoard.tsx`
- Create: `src/components/mobile/MobileTaskBoard.test.tsx`
- Modify: `src/components/TaskBoard.tsx:42` (add switch)

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/mobile/MobileTaskBoard.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileTaskBoard } from "./MobileTaskBoard";

const mockTask = {
  id: "t1",
  title: "Fix login bug",
  status: "active",
  priority: "high",
  assigned_agent_id: "a1",
  pack_key: "development",
  phase: "implementation",
  created_at: "2026-04-08T00:00:00Z",
};

const mockProps = {
  tasks: [mockTask],
  agents: [{ id: "a1", name: "Agent Smith", role: "Developer", department_id: "d1" }],
  departments: [],
  subtasks: [],
  onCreateTask: vi.fn(),
  onUpdateTask: vi.fn(),
  onDeleteTask: vi.fn(),
  onAssignTask: vi.fn(),
  onRunTask: vi.fn(),
  onStopTask: vi.fn(),
  onPauseTask: vi.fn(),
  onResumeTask: vi.fn(),
  onOpenTerminal: vi.fn(),
  onOpenMeetingMinutes: vi.fn(),
  onMergeTask: vi.fn(),
  onDiscardTask: vi.fn(),
};

describe("MobileTaskBoard", () => {
  it("renders status tabs", () => {
    render(<MobileTaskBoard {...mockProps} />);
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Review")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("renders task cards filtered by active status tab", () => {
    render(<MobileTaskBoard {...mockProps} />);
    // Default tab should show active tasks
    fireEvent.click(screen.getByText("Active"));
    expect(screen.getByText("Fix login bug")).toBeInTheDocument();
  });

  it("renders + New button", () => {
    render(<MobileTaskBoard {...mockProps} />);
    expect(screen.getByText("+ New")).toBeInTheDocument();
  });

  it("calls onCreateTask when + New is tapped", () => {
    const onCreateTask = vi.fn();
    render(<MobileTaskBoard {...mockProps} onCreateTask={onCreateTask} />);
    fireEvent.click(screen.getByText("+ New"));
    expect(onCreateTask).toHaveBeenCalledOnce();
  });

  it("shows empty state when no tasks match the status filter", () => {
    render(<MobileTaskBoard {...mockProps} tasks={[]} />);
    fireEvent.click(screen.getByText("Pending"));
    expect(screen.getByText(/no tasks/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileTaskBoard.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement MobileTaskBoard**

```tsx
// src/components/mobile/MobileTaskBoard.tsx
import { useState } from "react";
import type { Agent, Task, Department, SubTask } from "../../types";
import type { WorkflowPackKey } from "../../types";

type StatusTab = "pending" | "active" | "review" | "done" | "blocked";

interface MobileTaskBoardProps {
  activePackKey?: WorkflowPackKey;
  tasks: Task[];
  agents: Agent[];
  departments: Department[];
  subtasks: SubTask[];
  onCreateTask: () => void;
  onUpdateTask: (taskId: string, updates: Partial<Task>) => void;
  onDeleteTask: (taskId: string) => void;
  onAssignTask: (taskId: string, agentId: string) => void;
  onRunTask: (taskId: string) => void;
  onStopTask: (taskId: string) => void;
  onPauseTask: (taskId: string) => void;
  onResumeTask: (taskId: string) => void;
  onOpenTerminal: (taskId: string) => void;
  onOpenMeetingMinutes: (taskId: string) => void;
  onMergeTask: (taskId: string) => void;
  onDiscardTask: (taskId: string) => void;
}

const STATUS_TABS: Array<{ key: StatusTab; label: string }> = [
  { key: "pending", label: "Pending" },
  { key: "active", label: "Active" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
  { key: "blocked", label: "Blocked" },
];

const STATUS_COLORS: Record<StatusTab, string> = {
  pending: "#f59e0b",
  active: "#34d399",
  review: "#a78bfa",
  done: "#6b7280",
  blocked: "#ef4444",
};

export function MobileTaskBoard({ tasks, agents, onCreateTask, onOpenTerminal }: MobileTaskBoardProps) {
  const [activeStatus, setActiveStatus] = useState<StatusTab>("active");

  const filteredTasks = tasks.filter((t) => t.status === activeStatus);

  const getAgentName = (agentId?: string) => {
    if (!agentId) return "Unassigned";
    return agents.find((a) => a.id === agentId)?.name ?? "Unknown";
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header: Filter + Status Tabs + New */}
      <div
        className="flex flex-shrink-0 items-center gap-2 border-b px-3 py-2"
        style={{ borderColor: "var(--th-border)", background: "var(--th-bg-primary)" }}
      >
        <div className="flex flex-1 gap-1 overflow-x-auto">
          {STATUS_TABS.map((tab) => {
            const count = tasks.filter((t) => t.status === tab.key).length;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveStatus(tab.key)}
                className={`flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                  activeStatus === tab.key ? "text-white" : ""
                }`}
                style={{
                  background: activeStatus === tab.key ? STATUS_COLORS[tab.key] : "transparent",
                  color: activeStatus !== tab.key ? "var(--th-text-secondary)" : undefined,
                }}
              >
                {tab.label} {count > 0 && `(${count})`}
              </button>
            );
          })}
        </div>
        <button
          onClick={onCreateTask}
          className="flex-shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
          style={{ background: "var(--th-accent)" }}
        >
          + New
        </button>
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {filteredTasks.length === 0 ? (
          <div className="flex h-32 items-center justify-center">
            <p className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
              No tasks
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredTasks.map((task) => (
              <button
                key={task.id}
                onClick={() => onOpenTerminal(task.id)}
                className="w-full rounded-xl p-3 text-left transition-colors"
                style={{
                  background: "var(--th-bg-secondary)",
                  border: "1px solid var(--th-border)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <h4
                    className="line-clamp-2 text-sm font-bold"
                    style={{ color: "var(--th-text-primary)" }}
                  >
                    {task.title}
                  </h4>
                  {task.priority && (
                    <span
                      className="flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                      style={{
                        background: task.priority === "high" ? "#ef444430" : "var(--th-bg-tertiary)",
                        color: task.priority === "high" ? "#ef4444" : "var(--th-text-secondary)",
                      }}
                    >
                      {task.priority}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs" style={{ color: "var(--th-text-secondary)" }}>
                  <span>{getAgentName(task.assigned_agent_id)}</span>
                  {task.phase && (
                    <>
                      <span>·</span>
                      <span>{task.phase}</span>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileTaskBoard.test.tsx`
Expected: 5 tests PASS

- [ ] **Step 5: Add useMobile switch to TaskBoard.tsx**

In `src/components/TaskBoard.tsx`, add imports at top:

```tsx
import { useMobile } from "../hooks/useMobile";
import { MobileTaskBoard } from "./mobile/MobileTaskBoard";
```

At the start of the component function (line ~42), add:

```tsx
const { isMobile } = useMobile();
if (isMobile) return <MobileTaskBoard {...props} />;
```

Adjust function signature to capture `props` (same pattern as Task 5 step 5).

- [ ] **Step 6: Run full test suite**

Run: `cd /home/dev/OctoOffice && pnpm test:web`
Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/mobile/MobileTaskBoard.tsx src/components/mobile/MobileTaskBoard.test.tsx src/components/TaskBoard.tsx
git commit -m "feat(mobile): add MobileTaskBoard with status tabs and card list"
```

---

### Task 7: `MobileChatPanel` Component

**Files:**
- Create: `src/components/mobile/MobileChatPanel.tsx`
- Create: `src/components/mobile/MobileChatPanel.test.tsx`
- Modify: `src/components/ChatPanel.tsx:52` (add switch)

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/mobile/MobileChatPanel.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileChatPanel } from "./MobileChatPanel";

vi.mock("../chat/ChatMessageList", () => ({
  default: () => <div data-testid="message-list">Messages</div>,
}));
vi.mock("../chat/ChatComposer", () => ({
  default: () => <div data-testid="composer">Composer</div>,
}));

const mockProps = {
  selectedAgent: null,
  messages: [],
  agents: [],
  onSendMessage: vi.fn(),
  onSendAnnouncement: vi.fn(),
  onSendDirective: vi.fn(),
  onClose: vi.fn(),
};

describe("MobileChatPanel", () => {
  it("renders a back button with 44px min size", () => {
    render(<MobileChatPanel {...mockProps} />);
    const backBtn = screen.getByLabelText("Back");
    expect(backBtn).toBeInTheDocument();
    expect(backBtn.className).toContain("min-h-[44px]");
  });

  it("renders Chat title", () => {
    render(<MobileChatPanel {...mockProps} />);
    expect(screen.getByText("Chat")).toBeInTheDocument();
  });

  it("calls onClose when back button is tapped", () => {
    const onClose = vi.fn();
    render(<MobileChatPanel {...mockProps} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Back"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("renders message list and composer", () => {
    render(<MobileChatPanel {...mockProps} />);
    expect(screen.getByTestId("message-list")).toBeInTheDocument();
    expect(screen.getByTestId("composer")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileChatPanel.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement MobileChatPanel**

```tsx
// src/components/mobile/MobileChatPanel.tsx
import { useState } from "react";
import type { Agent, Message } from "../../types";
import type { StreamingMessage } from "../../types";
import ChatMessageList from "../chat/ChatMessageList";
import ChatComposer from "../chat/ChatComposer";

type ChatMode = "task" | "announcement" | "report" | "directive";

interface MobileChatPanelProps {
  selectedAgent: Agent | null;
  messages: Message[];
  agents: Agent[];
  streamingMessage?: StreamingMessage | null;
  onSendMessage: (content: string, agentId?: string) => void;
  onSendAnnouncement: (content: string) => void;
  onSendDirective: (content: string) => void;
  onClearMessages?: (agentId?: string) => void;
  onClose: () => void;
}

const MODE_TABS: Array<{ key: ChatMode; label: string }> = [
  { key: "task", label: "Task" },
  { key: "announcement", label: "Announce" },
  { key: "report", label: "Report" },
  { key: "directive", label: "Directive" },
];

export function MobileChatPanel({
  selectedAgent,
  messages,
  agents,
  streamingMessage,
  onSendMessage,
  onSendAnnouncement,
  onSendDirective,
  onClose,
}: MobileChatPanelProps) {
  const [mode, setMode] = useState<ChatMode>(selectedAgent ? "task" : "announcement");

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: "var(--th-bg-primary)" }}>
      {/* Header */}
      <div
        className="flex flex-shrink-0 items-center gap-2 border-b px-2 py-1"
        style={{ borderColor: "var(--th-border)" }}
      >
        <button
          aria-label="Back"
          onClick={onClose}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-lg"
          style={{ color: "var(--th-text-primary)" }}
        >
          ←
        </button>
        <h2 className="flex-1 text-sm font-bold" style={{ color: "var(--th-text-primary)" }}>
          Chat
        </h2>
      </div>

      {/* Mode Tabs */}
      <div
        className="flex flex-shrink-0 gap-1 overflow-x-auto border-b px-3 py-1.5"
        style={{ borderColor: "var(--th-border)" }}
      >
        {MODE_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setMode(tab.key)}
            className={`flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
              mode === tab.key ? "bg-retro-green/15 text-retro-green" : ""
            }`}
            style={mode !== tab.key ? { color: "var(--th-text-secondary)" } : undefined}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto">
        <ChatMessageList messages={messages} agents={agents} streamingMessage={streamingMessage} />
      </div>

      {/* Composer */}
      <div
        className="flex-shrink-0 border-t"
        style={{
          borderColor: "var(--th-border)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <ChatComposer
          mode={mode}
          agents={agents}
          selectedAgent={selectedAgent}
          onSendMessage={onSendMessage}
          onSendAnnouncement={onSendAnnouncement}
          onSendDirective={onSendDirective}
        />
      </div>
    </div>
  );
}
```

**Note:** The exact props for `ChatMessageList` and `ChatComposer` must be verified against their actual interfaces when implementing. The above is the structural skeleton — adapt prop names to match.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/dev/OctoOffice && pnpm test:web -- src/components/mobile/MobileChatPanel.test.tsx`
Expected: 4 tests PASS

- [ ] **Step 5: Add useMobile switch to ChatPanel.tsx**

In `src/components/ChatPanel.tsx`, add imports:

```tsx
import { useMobile } from "../hooks/useMobile";
import { MobileChatPanel } from "./mobile/MobileChatPanel";
```

At the start of the component function (line ~52):

```tsx
const { isMobile } = useMobile();
if (isMobile) return <MobileChatPanel {...props} />;
```

Adjust function signature to capture `props`.

- [ ] **Step 6: Run full test suite**

Run: `cd /home/dev/OctoOffice && pnpm test:web`
Expected: All tests PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/mobile/MobileChatPanel.tsx src/components/mobile/MobileChatPanel.test.tsx src/components/ChatPanel.tsx
git commit -m "feat(mobile): add MobileChatPanel with back button and mode tabs"
```

---

### Task 8: `MobileTerminalPanel` as Bottom Sheet

**Files:**
- Create: `src/components/mobile/MobileTerminalPanel.tsx`
- Modify: `src/components/TerminalPanel.tsx:12` (add switch)

- [ ] **Step 1: Implement MobileTerminalPanel**

```tsx
// src/components/mobile/MobileTerminalPanel.tsx
import type { Agent, Task } from "../../types";
import { MobileBottomSheet } from "./MobileBottomSheet";

interface MobileTerminalPanelProps {
  taskId: string;
  task: Task;
  agent: Agent;
  agents: Agent[];
  initialTab?: "terminal" | "minutes";
  onClose: () => void;
}

export function MobileTerminalPanel({ task, agent, initialTab = "terminal", onClose }: MobileTerminalPanelProps) {
  // Re-use the existing TerminalTab and MeetingMinutesTab from the desktop component
  // Import them directly — they are content components, not layout components
  return (
    <MobileBottomSheet open onClose={onClose} maxHeight="80dvh" title={`${task.title} — ${agent.name}`}>
      <div className="flex flex-col gap-2">
        <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
          Tab: {initialTab}
        </p>
        {/* The actual TerminalTab/MeetingMinutesTab integration requires reading those
            sub-components' interfaces. The implementing agent should:
            1. Import TerminalTab from "../TerminalPanel" (or its extracted sub-module)
            2. Import MeetingMinutesTab similarly
            3. Add tab switching state and render the appropriate tab
            4. Pass through taskId, agent, agents props as needed */}
      </div>
    </MobileBottomSheet>
  );
}
```

**Important:** This is a structural skeleton. The implementing agent must read `TerminalPanel.tsx` to find how `TerminalTab` and `MeetingMinutesTab` are defined (they may be inline or extracted). Extract them if inline, then import them here.

- [ ] **Step 2: Add useMobile switch to TerminalPanel.tsx**

In `src/components/TerminalPanel.tsx`, add imports:

```tsx
import { useMobile } from "../hooks/useMobile";
import { MobileTerminalPanel } from "./mobile/MobileTerminalPanel";
```

At the start of the component function (line ~12):

```tsx
const { isMobile } = useMobile();
if (isMobile) return <MobileTerminalPanel {...props} />;
```

Adjust function signature to capture `props`.

- [ ] **Step 3: Run the app and verify terminal opens as bottom sheet on mobile**

Run: `cd /home/dev/OctoOffice && pnpm dev`
Open a task terminal at 390px viewport — should appear as 80% height bottom sheet with drag handle.

- [ ] **Step 4: Commit**

```bash
git add src/components/mobile/MobileTerminalPanel.tsx src/components/TerminalPanel.tsx
git commit -m "feat(mobile): add MobileTerminalPanel as 80% bottom sheet"
```

---

### Task 9: `MobileProjectsView` with Tab Pattern

**Files:**
- Create: `src/components/mobile/MobileProjectsView.tsx`
- Modify: `src/components/ProjectsView.tsx:9` (add switch)

- [ ] **Step 1: Implement MobileProjectsView**

```tsx
// src/components/mobile/MobileProjectsView.tsx
import { useState } from "react";
import type { Agent, Department } from "../../types";

type ProjectTab = "list" | "editor";

interface MobileProjectsViewProps {
  agents: Agent[];
  departments: Department[];
}

export function MobileProjectsView({ agents, departments }: MobileProjectsViewProps) {
  const [activeTab, setActiveTab] = useState<ProjectTab>("list");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setActiveTab("editor");
  };

  const handleBack = () => {
    setActiveTab("list");
  };

  return (
    <div className="flex h-full flex-col">
      {/* Tab Header */}
      <div
        className="flex flex-shrink-0 border-b"
        style={{ borderColor: "var(--th-border)", background: "var(--th-bg-primary)" }}
      >
        <button
          onClick={() => setActiveTab("list")}
          className={`flex-1 py-2.5 text-xs font-bold tracking-wide ${
            activeTab === "list" ? "border-b-2 border-retro-green text-retro-green" : ""
          }`}
          style={activeTab !== "list" ? { color: "var(--th-text-secondary)" } : undefined}
        >
          Projects
        </button>
        <button
          onClick={() => setActiveTab("editor")}
          className={`flex-1 py-2.5 text-xs font-bold tracking-wide ${
            activeTab === "editor" ? "border-b-2 border-retro-green text-retro-green" : ""
          }`}
          style={activeTab !== "editor" ? { color: "var(--th-text-secondary)" } : undefined}
        >
          Editor
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === "list" && (
          <div className="p-3">
            {/* The implementing agent should import and render the project list
                from ProjectManagerContent's sidebar content, passing onSelectProject.
                Read ProjectManagerContent.tsx to understand the list rendering. */}
            <p className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
              Project list — integrate with ProjectManagerContent sidebar
            </p>
          </div>
        )}
        {activeTab === "editor" && (
          <div className="p-3">
            {selectedProjectId ? (
              <div>
                <button
                  onClick={handleBack}
                  className="mb-3 flex min-h-[44px] items-center gap-1 text-sm font-medium"
                  style={{ color: "var(--th-accent)" }}
                >
                  ← Back to projects
                </button>
                {/* The implementing agent should render the editor portion of
                    ProjectManagerContent for the selected project. */}
              </div>
            ) : (
              <p className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
                Select a project to edit
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
```

**Note:** This is a structural skeleton. `ProjectManagerContent.tsx` needs to be read by the implementing agent to extract the list and editor sub-components for use here.

- [ ] **Step 2: Add useMobile switch to ProjectsView.tsx**

In `src/components/ProjectsView.tsx`, replace the entire file:

```tsx
import type { Agent, Department } from "../types";
import { useMobile } from "../hooks/useMobile";
import { MobileProjectsView } from "./mobile/MobileProjectsView";
import ProjectManagerContent from "./ProjectManagerContent";

interface ProjectsViewProps {
  agents: Agent[];
  departments: Department[];
}

export default function ProjectsView({ agents, departments }: ProjectsViewProps) {
  const { isMobile } = useMobile();
  if (isMobile) return <MobileProjectsView agents={agents} departments={departments} />;
  return <ProjectManagerContent agents={agents} departments={departments} embedded />;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/mobile/MobileProjectsView.tsx src/components/ProjectsView.tsx
git commit -m "feat(mobile): add MobileProjectsView with tab-based list/editor layout"
```

---

### Task 10: Modal Bottom-Sheet Conversion — `DepartmentDetail`

**Files:**
- Modify: `src/components/DepartmentDetail.tsx:65-70` (wrap in bottom sheet on mobile)

- [ ] **Step 1: Add useMobile and MobileBottomSheet imports**

In `src/components/DepartmentDetail.tsx`, add imports:

```tsx
import { useMobile } from "../hooks/useMobile";
import { MobileBottomSheet } from "./mobile/MobileBottomSheet";
```

- [ ] **Step 2: Add mobile branch to the component**

At the start of the component function (after line ~30), add:

```tsx
const { isMobile } = useMobile();
```

Then wrap the return. The current structure (line ~65) has a fixed backdrop + centered modal. For mobile, render the same content inside `MobileBottomSheet`:

```tsx
if (isMobile) {
  return (
    <MobileBottomSheet open onClose={onClose} title={department.name}>
      {/* Render the same agent list content, but without the modal chrome (backdrop, close button, centered container).
          Extract the inner content (stats line + agent list) and render it here.
          The implementing agent should move the content from lines ~97-227 into a shared fragment
          and render it both in the desktop modal and this bottom sheet. */}
    </MobileBottomSheet>
  );
}
```

The implementing agent should refactor the inner content of DepartmentDetail into a `DepartmentDetailContent` fragment used by both the desktop modal wrapper and the mobile bottom sheet wrapper.

- [ ] **Step 3: Upgrade close button touch target**

In the desktop path, find the close button (line ~84-96, currently `w-8 h-8`) and change to `w-11 h-11` (44px).

- [ ] **Step 4: Run the app and verify**

Run: `cd /home/dev/OctoOffice && pnpm dev`
At 390px, tap a department in the office view — should open as bottom sheet from below.
At 1200px, should open as centered modal (desktop behavior).

- [ ] **Step 5: Commit**

```bash
git add src/components/DepartmentDetail.tsx
git commit -m "feat(mobile): convert DepartmentDetail to bottom sheet on mobile"
```

---

### Task 11: CSS-Only Fixes — Settings, Roster, Skills, Ops

**Files:**
- Modify: `src/components/SettingsPanel.tsx` (scrollable tabs, 44px inputs)
- Modify: `src/components/AgentManager.tsx` (force grid-cols-1 below lg)
- Modify: `src/components/OperationsCenter.tsx` (scrollable tables)

- [ ] **Step 1: Fix SettingsPanel tab navigation**

In `src/components/SettingsPanel.tsx`, find the tab navigation container and add `overflow-x-auto` to make it horizontally scrollable:

```tsx
className="flex overflow-x-auto gap-1 ..."
```

Also find any input elements and ensure they have `min-h-[44px]` on mobile. Look for `min-h-10` (40px) and change to `min-h-[44px]`.

- [ ] **Step 2: Fix AgentManager grid**

In `src/components/AgentManager.tsx`, find the grid class (likely `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`). Change `sm:grid-cols-2` to `lg:grid-cols-2` so that the grid stays single-column until 1024px:

```tsx
className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3"
```

- [ ] **Step 3: Fix OperationsCenter tables**

In `src/components/OperationsCenter.tsx` (and its sub-components), find table containers and ensure they have:

```tsx
className="overflow-x-auto"
```

For the first column of any table, add sticky positioning:

```tsx
className="sticky left-0 z-10" style={{ background: "var(--th-bg-primary)" }}
```

- [ ] **Step 4: Update all md: breakpoints to lg: in these files**

Search for `md:` responsive classes in these files and evaluate each one. If it's controlling mobile/desktop layout (not just styling), change `md:` to `lg:` to match our 1024px breakpoint. Common patterns:

- `hidden md:block` → `hidden lg:block`
- `md:grid-cols-2` → `lg:grid-cols-2`
- `md:flex-row` → `lg:flex-row`

- [ ] **Step 5: Run type check and linter**

Run: `cd /home/dev/OctoOffice && pnpm exec tsc --noEmit && pnpm lint`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/components/SettingsPanel.tsx src/components/AgentManager.tsx src/components/OperationsCenter.tsx
git commit -m "fix(mobile): CSS-only responsive fixes for Settings, Roster, and Ops views"
```

---

### Task 12: Pack Editor Mobile Block

**Files:**
- Modify: `src/components/pack-editor/GraphCanvas.tsx` (or wherever the pack editor root is)

- [ ] **Step 1: Add mobile block message**

In the pack editor root component, add:

```tsx
import { useMobile } from "../../hooks/useMobile";

// At start of component:
const { isMobile } = useMobile();

if (isMobile) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <span className="text-4xl">🖥️</span>
      <h2 className="text-sm font-bold" style={{ color: "var(--th-text-primary)" }}>
        Pack Editor ist auf Desktop verfügbar
      </h2>
      <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
        Der visuelle Editor benötigt einen größeren Bildschirm. Bitte nutze ein Desktop-Gerät.
      </p>
    </div>
  );
}
```

- [ ] **Step 2: Remove workflows from MobileBottomTabBar More items**

Verify that `MobileBottomTabBar.tsx` does NOT include "workflows" in `MORE_ITEMS`. It should already be excluded per Task 3 — the "More" sheet shows: Roster, Library, Projects, Schedules, Settings. Workflows/Graph is not listed.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/GraphCanvas.tsx
git commit -m "feat(mobile): block Pack Editor on mobile with desktop-required message"
```

---

### Task 13: Enable Pinch-to-Zoom on Office Canvas

**Files:**
- Modify: `src/components/office-view/usePixiApp.ts:18-19` (enable touch zoom)
- Modify: `src/components/RetroOfficeView.tsx:167-208` (touch-friendly zoom controls)

- [ ] **Step 1: Read usePixiApp.ts to understand current zoom logic**

Run: Read `src/components/office-view/usePixiApp.ts` fully. Find where zoom/scale is managed and where mouse wheel zoom is handled. Note the `MOBILE_BREAKPOINT` and `MOBILE_ZOOM` constants.

- [ ] **Step 2: Add touch gesture zoom support**

In `usePixiApp.ts`, find the zoom/wheel handler and add equivalent touch handlers. Pixi.js v8 supports pointer events natively. Add a pinch-to-zoom handler using the `pointermove` event with two active pointers:

```ts
// Add to the stage setup section
let pointerCache: PointerEvent[] = [];
let prevPinchDist = -1;

stage.eventMode = "static";
stage.on("pointerdown", (e) => {
  pointerCache.push(e.nativeEvent as PointerEvent);
});
stage.on("pointerup", (e) => {
  pointerCache = pointerCache.filter((p) => p.pointerId !== (e.nativeEvent as PointerEvent).pointerId);
  prevPinchDist = -1;
});
stage.on("pointermove", (e) => {
  const idx = pointerCache.findIndex((p) => p.pointerId === (e.nativeEvent as PointerEvent).pointerId);
  if (idx >= 0) pointerCache[idx] = e.nativeEvent as PointerEvent;

  if (pointerCache.length === 2) {
    const dx = pointerCache[0].clientX - pointerCache[1].clientX;
    const dy = pointerCache[0].clientY - pointerCache[1].clientY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (prevPinchDist > 0) {
      const delta = dist / prevPinchDist;
      // Apply zoom — adapt this to match the existing zoom function signature
      const newZoom = currentZoom * delta;
      setZoom(Math.max(0.5, Math.min(3, newZoom)));
    }
    prevPinchDist = dist;
  }
});
```

**Note:** The implementing agent must adapt this to the actual zoom state management in usePixiApp.ts — the above shows the pinch detection pattern, but variable names (`currentZoom`, `setZoom`) must match the real code.

- [ ] **Step 3: Make zoom pill touch-friendly in RetroOfficeView**

In `src/components/RetroOfficeView.tsx`, find the zoom pill (lines ~167-208). Increase the zoom slider width from `w-24` to `w-32` on mobile, and make zoom +/- buttons 44px:

```tsx
<button className="min-h-[44px] min-w-[44px] flex items-center justify-center ...">−</button>
<input type="range" className="w-32 ..." />
<button className="min-h-[44px] min-w-[44px] flex items-center justify-center ...">+</button>
```

- [ ] **Step 4: Test pinch zoom on mobile viewport**

Run: `cd /home/dev/OctoOffice && pnpm dev`
Open Chrome DevTools → toggle device toolbar → select a touch device. Verify pinch gesture zooms the office canvas.

- [ ] **Step 5: Commit**

```bash
git add src/components/office-view/usePixiApp.ts src/components/RetroOfficeView.tsx
git commit -m "feat(mobile): add pinch-to-zoom on office canvas and enlarge zoom controls"
```

---

### Task 14: Final Integration Test

**Files:** No new files — verification only

- [ ] **Step 1: Run full test suite**

Run: `cd /home/dev/OctoOffice && pnpm test`
Expected: All tests PASS

- [ ] **Step 2: Run type check**

Run: `cd /home/dev/OctoOffice && pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Run linter**

Run: `cd /home/dev/OctoOffice && pnpm lint`
Expected: No errors

- [ ] **Step 4: Build check**

Run: `cd /home/dev/OctoOffice && pnpm build`
Expected: Build succeeds

- [ ] **Step 5: Manual verification at 390px viewport**

Start dev server: `cd /home/dev/OctoOffice && pnpm dev`

Check each view in Chrome DevTools at 390px width:
1. **Office** — Canvas visible, segment tabs work (Agents/Kanban/Metrics)
2. **Tasks** — Status tabs, card list, + New button, tap card opens detail
3. **Chat** — Full-screen with back button, mode tabs, composer at bottom
4. **Ops** — Tables scrollable, tabs work
5. **More → Roster** — Single column agent cards
6. **More → Settings** — Scrollable tabs, 44px inputs
7. **More → Projects** — Tab-based list/editor
8. **More → Library** — Single column skills grid
9. **Terminal** — Opens as 80% bottom sheet
10. **Department tap** — Opens as bottom sheet
11. **Bottom Tab Bar** — 5 tabs visible, More sheet opens
12. **Pack Editor** — Shows "Desktop verfügbar" message

- [ ] **Step 6: Manual verification at 1024px viewport**

Check at exactly 1024px — should show mobile layout (at boundary).
Check at 1025px — should show desktop layout.

- [ ] **Step 7: Commit any final fixes**

```bash
git add -A
git commit -m "fix(mobile): final integration fixes from manual testing"
```
