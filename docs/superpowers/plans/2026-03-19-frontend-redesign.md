# Frontend Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the OctoOffice frontend layout from horizontal-tabs + left-agent-sidebar to vertical-left-nav + collapsible-right-agent-sidebar, with a new warm monochrome color system, pixel building logo, and pixel-block nav icons.

**Architecture:** Schrittweiser Umbau — modify existing components in place. CSS variables updated first (with backward-compatible aliases), then layout restructured, then components updated. Mobile layout untouched.

**Tech Stack:** React 19, TailwindCSS 4, CSS custom properties, inline SVG icons

**Spec:** `docs/superpowers/specs/2026-03-19-frontend-redesign-design.md`
**Mockups:** `.superpowers/brainstorm/1094155-1773911642/full-layout-v4-color-glow.html` (dark), `light-mode-final.html` (light)

---

## File Structure

| File | Role |
|------|------|
| `src/styles/index.part01.css` | **Modify:** Replace dark mode CSS variables, add new tokens, keep `--th-*` aliases |
| `src/styles/index.part02.css` | **Modify:** Replace light mode overrides with new beige/brown palette |
| `src/components/RetroSidebar.tsx` | **Rewrite:** Becomes vertical left nav with logo, pixel-block icons, nav items, connection status |
| `src/components/RetroHeader.tsx` | **Modify:** Remove connection status, keep actions + overflow + clock + pack + language + theme |
| `src/components/AgentSidebar.tsx` | **Create:** Right sidebar with agent cards, avatars, collapse toggle |
| `src/app/AppMainLayout.tsx` | **Modify:** New layout structure — left nav full height, header + content + optional right sidebar |
| `src/App.tsx` | **Modify:** Add `agentSidebarOpen` state, pass to AppMainLayout |

---

### Task 1: Update Dark Mode CSS Variables

**Files:**
- Modify: `src/styles/index.part01.css`

- [ ] **Step 1: Replace `:root` / `[data-theme="dark"]` variables**

In `src/styles/index.part01.css`, find the `:root, [data-theme="dark"]` block (starts around line 28). Replace the background, text, border, card, input, accent, and shadow variables with the new design tokens. Keep the old `--th-*` names as aliases pointing to the new values so existing components don't break.

```css
:root,
[data-theme="dark"] {
  /* ── New design tokens ── */
  --bg-base: #1e1e1e;
  --bg-surface: rgba(255, 255, 255, 0.04);
  --bg-surface-solid: #242424;
  --bg-surface-hover: rgba(255, 255, 255, 0.07);
  --bg-active: rgba(255, 255, 255, 0.09);
  --bg-glow: rgba(255, 255, 255, 0.12);
  --border: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.13);
  --text-primary: #f0f0f0;
  --text-secondary: rgba(255, 255, 255, 0.6);
  --text-muted: rgba(255, 255, 255, 0.35);
  --text-dim: rgba(255, 255, 255, 0.2);
  --accent: #8b9cf7;
  --accent-dim: rgba(139, 156, 247, 0.15);
  --accent-glow: rgba(139, 156, 247, 0.25);
  --accent-subtle: rgba(139, 156, 247, 0.08);
  --status-working: #7dd3a8;
  --status-working-glow: rgba(125, 211, 168, 0.3);
  --status-working-bg: rgba(125, 211, 168, 0.1);
  --status-idle: rgba(255, 255, 255, 0.2);

  /* ── Backward-compatible aliases (--th-* → new tokens) ── */
  --th-bg-primary: var(--bg-base);
  --th-bg-secondary: var(--bg-base);
  --th-bg-surface: var(--bg-surface-solid);
  --th-bg-surface-hover: var(--bg-surface-hover);
  --th-bg-header: var(--bg-surface-solid);
  --th-bg-sidebar: var(--bg-surface-solid);
  --th-border: var(--border);
  --th-border-strong: var(--border-strong);
  --th-text-primary: var(--text-primary);
  --th-text-secondary: var(--text-secondary);
  --th-text-muted: var(--text-muted);
  --th-text-heading: var(--text-primary);
  --th-card-bg: var(--bg-surface-solid);
  --th-card-bg-hover: var(--bg-surface-hover);
  --th-card-border: var(--border);
  --th-panel-bg: var(--bg-surface-solid);
  --th-input-bg: var(--bg-base);
  --th-input-border: var(--border);
  --th-input-focus-border: var(--accent);
  --th-label-color: var(--text-secondary);
  --th-accent-glow: var(--accent-subtle);
  --th-focus-ring: var(--accent);
  --th-scrollbar-thumb: var(--border-strong);
  --th-scrollbar-thumb-hover: rgba(255, 255, 255, 0.2);
  --th-danger-bg: #ef4444;
  --th-danger-text: #ffffff;

  /* ── Fonts (unchanged) ── */
  --th-font-display: "Press Start 2P", system-ui;
  --th-font-body: "Inter", system-ui, sans-serif;
  --th-font-mono: "JetBrains Mono", monospace;

  /* ── Radius (unchanged) ── */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-full: 9999px;

  /* ── Shadows (adjusted for darker base) ── */
  --shadow-card: 0 1px 3px rgba(0, 0, 0, 0.3), 0 1px 2px rgba(0, 0, 0, 0.2);
  --shadow-card-hover: 0 4px 12px rgba(0, 0, 0, 0.35);
  --shadow-panel: 0 2px 8px rgba(0, 0, 0, 0.25);
  --shadow-modal: 0 8px 32px rgba(0, 0, 0, 0.5);
  --shadow-retro: 3px 3px 0px rgba(0, 0, 0, 0.5);

  image-rendering: pixelated;
}
```

- [ ] **Step 2: Add pulse-glow animation**

Add this after the `:root` block, before the `[data-theme="light"]` block:

```css
@keyframes pulse-glow {
  0%, 100% { box-shadow: 0 0 8px var(--status-working-glow); }
  50% { box-shadow: 0 0 14px var(--status-working-glow), 0 0 20px rgba(125, 211, 168, 0.1); }
}
```

- [ ] **Step 3: Verify dark mode renders correctly**

Run: `pnpm dev`
Open http://localhost:8800 in browser. The app should render with the new darker background (#1e1e1e instead of #1a1c2c) and the existing layout should still work because of the `--th-*` aliases.

- [ ] **Step 4: Commit**

```bash
git add src/styles/index.part01.css
git commit -m "style: update dark mode CSS variables to new warm monochrome palette"
```

---

### Task 2: Update Light Mode CSS Variables

**Files:**
- Modify: `src/styles/index.part01.css` (the `[data-theme="light"]` block)

- [ ] **Step 1: Replace light mode variables**

Find the `[data-theme="light"]` block in `index.part01.css` (around line 74). Replace with:

```css
[data-theme="light"] {
  /* ── New design tokens ── */
  --bg-base: #d5cfc4;
  --bg-surface: rgba(0, 0, 0, 0.03);
  --bg-surface-solid: #cec8bc;
  --bg-surface-hover: rgba(0, 0, 0, 0.055);
  --bg-active: rgba(0, 0, 0, 0.07);
  --bg-glow: rgba(0, 0, 0, 0.09);
  --border: rgba(0, 0, 0, 0.09);
  --border-strong: rgba(0, 0, 0, 0.14);
  --text-primary: #1a1a1a;
  --text-secondary: rgba(0, 0, 0, 0.55);
  --text-muted: rgba(0, 0, 0, 0.32);
  --text-dim: rgba(0, 0, 0, 0.16);
  --accent: #8b6e4e;
  --accent-dim: rgba(139, 110, 78, 0.12);
  --accent-glow: rgba(139, 110, 78, 0.25);
  --accent-subtle: rgba(139, 110, 78, 0.07);
  --status-working: #6b5438;
  --status-working-glow: rgba(107, 84, 56, 0.25);
  --status-working-bg: rgba(139, 110, 78, 0.1);
  --status-idle: rgba(0, 0, 0, 0.15);

  /* ── Aliases auto-resolve via var() inheritance ── */
  --th-bg-primary: var(--bg-base);
  --th-bg-secondary: var(--bg-base);
  --th-bg-surface: var(--bg-surface-solid);
  --th-bg-surface-hover: var(--bg-surface-hover);
  --th-bg-header: var(--bg-surface-solid);
  --th-bg-sidebar: var(--bg-surface-solid);
  --th-border: var(--border);
  --th-border-strong: var(--border-strong);
  --th-text-primary: var(--text-primary);
  --th-text-secondary: var(--text-secondary);
  --th-text-muted: var(--text-muted);
  --th-text-heading: var(--text-primary);
  --th-card-bg: rgba(255, 255, 255, 0.35);
  --th-card-bg-hover: rgba(255, 255, 255, 0.5);
  --th-card-border: var(--border);
  --th-panel-bg: var(--bg-surface-solid);
  --th-input-bg: rgba(255, 255, 255, 0.4);
  --th-input-border: var(--border);
  --th-input-focus-border: var(--accent);
  --th-label-color: var(--text-secondary);
  --th-accent-glow: var(--accent-subtle);
  --th-focus-ring: var(--accent);
  --th-scrollbar-thumb: var(--border-strong);
  --th-scrollbar-thumb-hover: rgba(0, 0, 0, 0.2);
  --th-danger-bg: #dc2626;
  --th-danger-text: #ffffff;

  --shadow-card: 0 1px 3px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-card-hover: 0 4px 12px rgba(0, 0, 0, 0.1);
  --shadow-panel: 0 2px 8px rgba(0, 0, 0, 0.06);
  --shadow-modal: 0 8px 32px rgba(0, 0, 0, 0.15);
  --shadow-retro: 3px 3px 0px rgba(0, 0, 0, 0.1);
}
```

- [ ] **Step 2: Verify light mode**

Toggle theme in the running app. The app should show warm beige (#d5cfc4) background with brown accent colors. All existing components should still render correctly via aliases.

- [ ] **Step 3: Commit**

```bash
git add src/styles/index.part01.css
git commit -m "style: update light mode CSS variables to warm beige/brown palette"
```

---

### Task 3: Rewrite RetroSidebar as Vertical Left Nav

**Files:**
- Rewrite: `src/components/RetroSidebar.tsx`

- [ ] **Step 1: Rewrite RetroSidebar.tsx**

Replace the entire file content. The new component renders a vertical nav with: pixel building logo, 8 nav items with pixel-block SVG icons, and connection status at the bottom.

```tsx
import type { View } from "../app/types";

interface LeftNavProps {
  view: View;
  onChangeView: (view: View) => void;
  connected: boolean;
}

const NAV_ITEMS: { key: View; label: string; icon: React.ReactNode }[] = [
  {
    key: "office",
    label: "OFFICE",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="1" y="5" width="12" height="8" rx="1" />
        <rect x="3" y="3" width="8" height="2" opacity="0.5" />
        <rect x="4" y="8" width="2" height="3" fill="var(--bg-surface-solid)" />
        <rect x="8" y="8" width="2" height="3" fill="var(--bg-surface-solid)" />
      </svg>
    ),
  },
  {
    key: "operations",
    label: "OPS",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="2" y="2" width="4" height="4" rx="0.5" />
        <rect x="8" y="2" width="4" height="4" opacity="0.5" rx="0.5" />
        <rect x="2" y="8" width="4" height="4" opacity="0.5" rx="0.5" />
        <rect x="8" y="8" width="4" height="4" rx="0.5" />
      </svg>
    ),
  },
  {
    key: "dashboard",
    label: "STATS",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="2" y="8" width="2" height="4" />
        <rect x="5" y="5" width="2" height="7" opacity="0.7" />
        <rect x="8" y="3" width="2" height="9" />
        <rect x="11" y="6" width="2" height="6" opacity="0.5" />
      </svg>
    ),
  },
  {
    key: "tasks",
    label: "TASKS",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="1" y="2" width="12" height="2" rx="0.5" />
        <rect x="1" y="6" width="8" height="2" opacity="0.6" rx="0.5" />
        <rect x="1" y="10" width="10" height="2" opacity="0.3" rx="0.5" />
      </svg>
    ),
  },
  {
    key: "agents",
    label: "ROSTER",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <circle cx="7" cy="5" r="3" />
        <rect x="3" y="9" width="8" height="4" opacity="0.5" rx="2" />
      </svg>
    ),
  },
  {
    key: "skills",
    label: "LIBRARY",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="2" y="1" width="8" height="12" opacity="0.3" rx="1" />
        <rect x="4" y="3" width="8" height="10" rx="1" />
        <rect x="6" y="6" width="4" height="1" fill="var(--bg-surface-solid)" />
        <rect x="6" y="8" width="3" height="1" fill="var(--bg-surface-solid)" />
      </svg>
    ),
  },
  {
    key: "projects",
    label: "PROJECTS",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <rect x="1" y="3" width="5" height="8" rx="1" />
        <rect x="8" y="3" width="5" height="5" opacity="0.5" rx="1" />
        <rect x="8" y="10" width="5" height="3" opacity="0.3" rx="0.5" />
      </svg>
    ),
  },
  {
    key: "settings",
    label: "CONFIG",
    icon: (
      <svg width="16" height="16" viewBox="0 0 14 14" fill="currentColor">
        <circle cx="7" cy="7" r="5" opacity="0.15" />
        <circle cx="7" cy="7" r="2.5" />
        <rect x="6.25" y="1" width="1.5" height="2" rx="0.5" opacity="0.5" />
        <rect x="6.25" y="11" width="1.5" height="2" rx="0.5" opacity="0.5" />
        <rect x="1" y="6.25" width="2" height="1.5" rx="0.5" opacity="0.5" />
        <rect x="11" y="6.25" width="2" height="1.5" rx="0.5" opacity="0.5" />
      </svg>
    ),
  },
];

function PixelBuildingLogo() {
  return (
    <svg width="26" height="28" viewBox="0 0 24 28" fill="none">
      <rect x="2" y="8" width="20" height="20" fill="var(--accent-subtle)" rx="1" />
      <rect x="2" y="8" width="20" height="4" fill="var(--accent-dim)" rx="1" />
      <rect x="5" y="15" width="4" height="4" fill="var(--accent)" rx="0.5" opacity="0.8" />
      <rect x="15" y="15" width="4" height="4" fill="var(--accent)" rx="0.5" opacity="0.3" />
      <rect x="5" y="22" width="4" height="4" fill="var(--accent)" rx="0.5" opacity="0.3" />
      <rect x="15" y="22" width="4" height="4" fill="var(--accent)" rx="0.5" opacity="0.8" />
      <rect x="10" y="22" width="4" height="6" fill="var(--accent-dim)" rx="0.5" />
      <rect x="11" y="4" width="2" height="4" fill="var(--accent)" opacity="0.3" />
      <rect x="10" y="4" width="4" height="2" fill="var(--accent)" opacity="0.2" />
    </svg>
  );
}

export default function RetroSidebar({ view, onChangeView, connected }: LeftNavProps) {
  return (
    <nav
      className="flex flex-col shrink-0 h-full"
      style={{
        width: 210,
        background: "var(--bg-surface-solid)",
        borderRight: "1px solid var(--border)",
        padding: "14px 0",
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center gap-2.5 px-3.5 pb-4 mb-3"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <PixelBuildingLogo />
        <div>
          <h1
            className="font-retro leading-none"
            style={{ fontSize: 12, letterSpacing: "1px", color: "var(--text-primary)" }}
          >
            AGENTS
          </h1>
          <span
            className="font-retro block mt-1"
            style={{ fontSize: 9, color: "var(--accent)", opacity: 0.7 }}
          >
            OFFICE
          </span>
        </div>
      </div>

      {/* Nav items */}
      <div className="flex flex-col gap-px px-2 flex-1">
        {NAV_ITEMS.map((item) => {
          const isActive = view === item.key;
          return (
            <button
              key={item.key}
              onClick={() => onChangeView(item.key)}
              className="flex items-center gap-2.5 font-retro rounded-[var(--radius-md)] transition-all duration-200 text-left w-full"
              style={{
                fontSize: 10,
                padding: "9px 10px",
                letterSpacing: "0.5px",
                color: isActive ? "var(--text-primary)" : "var(--text-muted)",
                background: isActive ? "var(--accent-subtle)" : "transparent",
                borderLeft: isActive ? "2px solid var(--accent)" : "2px solid transparent",
                boxShadow: isActive ? "0 0 16px rgba(139,156,247,0.06)" : "none",
              }}
            >
              <span
                style={{
                  width: 16,
                  height: 16,
                  flexShrink: 0,
                  opacity: isActive ? 0.85 : 0.35,
                  color: isActive ? "var(--accent)" : "inherit",
                }}
              >
                {item.icon}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Connection status */}
      <div className="px-4 pt-3 mt-2" style={{ borderTop: "1px solid var(--border)" }}>
        <div
          className="flex items-center gap-1.5 font-mono"
          style={{ fontSize: 11, color: "var(--text-muted)" }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: connected ? "var(--status-working)" : "#ef4444",
              boxShadow: connected
                ? "0 0 8px var(--status-working-glow)"
                : "0 0 8px rgba(239,68,68,0.3)",
              animation: connected ? "pulse-glow 3s ease-in-out infinite" : "none",
            }}
          />
          {connected ? "ONLINE" : "OFFLINE"}
        </div>
      </div>
    </nav>
  );
}
```

- [ ] **Step 2: Verify the file compiles in isolation**

Run: `pnpm exec tsc --noEmit -- src/components/RetroSidebar.tsx 2>&1 || true`

> **Note:** The full `tsc --noEmit` will fail at this point because `AppMainLayout.tsx` still passes the old props to `RetroSidebar`. This is expected. Tasks 3-6 are an atomic unit — the app will only fully compile again after Task 6 is complete.

- [ ] **Step 3: Commit**

```bash
git add src/components/RetroSidebar.tsx src/app/AppMainLayout.tsx
git commit -m "feat: rewrite RetroSidebar as vertical left nav with pixel-block icons and logo"
```

---

### Task 4: Create AgentSidebar Component

**Files:**
- Create: `src/components/AgentSidebar.tsx`

- [ ] **Step 1: Create AgentSidebar.tsx**

This is the right sidebar with agent cards, avatars, status dots, and collapse toggle. Only rendered on Office view.

```tsx
import type { Agent, Department } from "../types";

const CHAR_COUNT = 40;

function stableHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) | 0;
  return Math.abs(h);
}

function charAvatarPath(agent: Agent): string {
  const idx =
    agent.sprite_number != null && agent.sprite_number >= 0 && agent.sprite_number < CHAR_COUNT
      ? agent.sprite_number
      : stableHash(agent.id) % CHAR_COUNT;
  return `/assets/characters/${String(idx).padStart(3, "0")}.png`;
}

interface AgentSidebarProps {
  agents: Agent[];
  departments: Department[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectAgent: (agent: Agent) => void;
}

export default function AgentSidebar({
  agents,
  departments,
  collapsed,
  onToggleCollapse,
  onSelectAgent,
}: AgentSidebarProps) {
  const deptIds = new Set(departments.map((d) => d.id));
  const visibleAgents = agents.filter((a) => a.department_id && deptIds.has(a.department_id));

  return (
    <aside
      className="flex flex-col shrink-0 overflow-hidden"
      style={{
        width: collapsed ? 32 : 220,
        background: "var(--bg-surface-solid)",
        borderLeft: "1px solid var(--border)",
        padding: collapsed ? "14px 6px" : "14px 10px",
        transition: "width 200ms ease, padding 200ms ease",
      }}
    >
      {/* Header — always visible, acts as collapse toggle when collapsed */}
      <div
        className="flex justify-between items-center mb-3.5 pb-2.5 shrink-0"
        style={{ borderBottom: collapsed ? "none" : "1px solid var(--border)" }}
      >
        {!collapsed && (
          <span
            className="font-retro"
            style={{ fontSize: 9, color: "var(--text-muted)", letterSpacing: "1.5px", whiteSpace: "nowrap" }}
          >
            TEAM STATUS
          </span>
        )}
        <button
          onClick={onToggleCollapse}
          className="flex items-center justify-center cursor-pointer shrink-0"
          style={{
            width: 20,
            height: 20,
            background: "var(--bg-surface-hover)",
            border: "1px solid var(--border)",
            borderRadius: 4,
            color: "var(--text-muted)",
            fontSize: 10,
            transition: "all 200ms",
          }}
        >
          {collapsed ? "‹" : "›"}
      </div>

      {/* Agent cards — hidden when collapsed */}
      {!collapsed && visibleAgents.length === 0 && (
        <p className="text-xs text-center py-8" style={{ color: "var(--text-muted)" }}>
          No agents assigned
        </p>
      )}
      {!collapsed && visibleAgents.map((agent) => {
        const isWorking = agent.status === "working";
        return (
          <div
            key={agent.id}
            onClick={() => onSelectAgent(agent)}
            className="cursor-pointer mb-1.5 transition-all duration-200"
            style={{
              background: "var(--bg-surface)",
              border: `1px solid ${isWorking ? "rgba(125,211,168,0.12)" : "var(--border)"}`,
              borderRadius: "var(--radius-md)",
              padding: 10,
            }}
          >
            <div className="flex items-center gap-2.5">
              <img
                src={charAvatarPath(agent)}
                alt={agent.name}
                className="shrink-0"
                style={{
                  width: 32,
                  height: 32,
                  imageRendering: "pixelated",
                  borderRadius: 4,
                  background: "var(--bg-surface-hover)",
                  border: "1px solid var(--border)",
                }}
                onError={(e) => {
                  (e.target as HTMLImageElement).src = "/assets/characters/003.png";
                }}
              />
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-center mb-0.5">
                  <span
                    className="font-retro truncate"
                    style={{ fontSize: 9, color: "var(--text-secondary)" }}
                  >
                    {agent.name.toUpperCase()}
                  </span>
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      flexShrink: 0,
                      background: isWorking ? "var(--status-working)" : "var(--status-idle)",
                      boxShadow: isWorking ? "0 0 10px var(--status-working-glow)" : "none",
                      animation: isWorking ? "pulse-glow 2.5s ease-in-out infinite" : "none",
                    }}
                  />
                </div>
                <div
                  className="font-mono truncate"
                  style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6 }}
                >
                  {agent.role ? agent.role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Agent"}
                </div>
                <div
                  style={{
                    height: 3,
                    background: "var(--border)",
                    borderRadius: 2,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      borderRadius: 2,
                      width: `${Math.min(100, (agent.stats_xp / 1000) * 100)}%`,
                      background: isWorking
                        ? "linear-gradient(90deg, rgba(125,211,168,0.5), rgba(125,211,168,0.7))"
                        : "rgba(255,255,255,0.12)",
                      boxShadow: isWorking ? "0 0 6px rgba(125,211,168,0.15)" : "none",
                      transition: "width 500ms ease",
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </aside>
  );
}
```

- [ ] **Step 2: Verify the file compiles**

Run: `pnpm exec tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/components/AgentSidebar.tsx
git commit -m "feat: create AgentSidebar component for right-side agent panel"
```

---

### Task 5: Simplify RetroHeader

**Files:**
- Modify: `src/components/RetroHeader.tsx`

- [ ] **Step 1: Remove connection status from RetroHeader**

In `src/components/RetroHeader.tsx`, find the left section that renders the connection status indicator (the green/red dot + "ONLINE"/"OFFLINE" text). Remove it entirely. The connection status now lives in the left nav (RetroSidebar). Keep everything else: tasks button, decision inbox, announcement, overflow menu, office pack, language, theme toggle, clock.

Remove the `connected` prop from `RetroHeaderProps` interface (it's no longer needed here).

- [ ] **Step 2: Update button styling to use new tokens**

Replace the `btnBase` class string. Change references from `var(--th-*)` to the new token names. For example:
- `var(--th-border)` → `var(--border)`
- `var(--th-bg-surface)` → `var(--bg-surface-solid)`
- `var(--th-bg-surface-hover)` → `var(--bg-surface-hover)`
- `var(--th-text-secondary)` → `var(--text-secondary)`
- `var(--th-text-primary)` → `var(--text-primary)`

Also update the header background: `var(--th-bg-header)` → `var(--bg-surface-solid)`.

- [ ] **Step 3: Update font to use Press Start 2P at 10px for buttons**

Add `font-retro` class and adjust font size to 10px on the header buttons per the typography spec. The clock display should use `font-mono` at 11px.

- [ ] **Step 4: Verify header renders correctly**

Run: `pnpm dev`
Check that the header shows all buttons, overflow menu works, clock ticks, language selector works, theme toggle works. Connection dot should NOT appear in the header anymore.

- [ ] **Step 5: Commit**

```bash
git add src/components/RetroHeader.tsx
git commit -m "refactor: simplify RetroHeader, remove connection status, update to new tokens"
```

---

### Task 6: Restructure AppMainLayout

**Files:**
- Modify: `src/app/AppMainLayout.tsx`
- Modify: `src/App.tsx`

This is the most complex task — it changes the entire layout structure.

- [ ] **Step 1: Add agentSidebarOpen state to App.tsx**

In `src/App.tsx`, add state near the other UI state declarations:

```tsx
const [agentSidebarOpen, setAgentSidebarOpen] = useState(true);
```

Pass it as props to `AppMainLayout`:

```tsx
agentSidebarOpen={agentSidebarOpen}
onToggleAgentSidebar={() => setAgentSidebarOpen((prev) => !prev)}
```

- [ ] **Step 2: Add new props to AppMainLayoutProps**

In `src/app/AppMainLayout.tsx`, add to the props interface:

```tsx
agentSidebarOpen: boolean;
onToggleAgentSidebar: () => void;
```

- [ ] **Step 3: Import AgentSidebar**

Add import at the top of `AppMainLayout.tsx`:

```tsx
import AgentSidebar from "../components/AgentSidebar";
```

- [ ] **Step 4: Restructure the layout JSX**

Replace the layout JSX in the return statement of `AppMainLayout`. The new structure:

```
<div class="app-shell flex h-dvh">
  <!-- Desktop: Left Nav (always visible) -->
  <div hidden md:block>
    <RetroSidebar view={view} onChangeView={handleChangeView} connected={connected} />
  </div>

  <!-- Mobile: Sidebar overlay (unchanged) -->
  {mobileNavOpen && <aside>...</aside>}

  <!-- Main area: header + content + optional right sidebar -->
  <div class="flex-1 flex flex-col min-w-0">
    <!-- Desktop header -->
    <div hidden md:block>
      <RetroHeader ... />
    </div>

    <!-- Mobile header (unchanged) -->
    <MobileHeader ... />

    <!-- Content + right sidebar -->
    <div class="flex flex-1 overflow-hidden">
      <!-- Main content (scrollable) -->
      <main class="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6">
        {view === "office" && <RetroOfficeView ... />}
        {view === "operations" && <OperationsCenter ... />}
        ...etc...
      </main>

      <!-- Right sidebar: only on office view, desktop only -->
      {view === "office" && (
        <div hidden md:block>
          <AgentSidebar
            agents={agents}
            departments={departments}
            collapsed={!agentSidebarOpen}
            onToggleCollapse={onToggleAgentSidebar}
            onSelectAgent={onSelectAgent}
          />
        </div>
      )}
    </div>

    <!-- Mobile bottom nav (unchanged) -->
    <nav fixed bottom md:hidden>...</nav>
  </div>

  {children}
</div>
```

Key changes:
- Remove the horizontal view-switcher bar (the sticky `PRIMARY_NAV_ITEMS.map()` tabs at top)
- Remove `<RetroSidebar>` from its current position and replace with the new left-nav version
- Remove `connected` prop from `<RetroHeader>` (no longer needed)
- Pass `view` and `onChangeView` to `<RetroSidebar>` instead
- Add `<AgentSidebar>` inside the content area flex container, only when `view === "office"`
- The mobile bottom nav stays exactly as-is

- [ ] **Step 5: Update RetroSidebar props in the mobile overlay too**

The mobile sidebar overlay currently renders `<RetroSidebar>` with the old agent-list props. Update it to pass the new props (`view`, `onChangeView`, `connected`). When user taps a nav item on mobile, close the overlay.

- [ ] **Step 6: Verify the full layout**

Run: `pnpm dev`
Check:
- Left nav shows on desktop with logo, 8 nav items, connection status
- Clicking nav items switches views
- Header shows all actions (no connection dot)
- Office view shows the right agent sidebar
- Switching to any other view hides the right sidebar
- Collapse button on right sidebar works
- Mobile layout still works (hamburger → overlay nav, bottom tabs)
- Both themes work

- [ ] **Step 7: Commit**

```bash
git add src/app/AppMainLayout.tsx src/App.tsx
git commit -m "feat: restructure layout to vertical left nav + right agent sidebar"
```

---

### Task 7: Polish — Typography, Glow Effects, and Cleanup

**Files:**
- Modify: `src/styles/index.part01.css`
- Modify: `src/styles/index.part04.css`
- Modify: `src/components/RetroHeader.tsx`

- [ ] **Step 1: Update retro-badge and retro-progress classes**

In `src/styles/index.part01.css`, update the `.retro-badge-working` class to use the new status-working color instead of `retro-green`:

```css
.retro-badge-working {
  @apply px-2 py-1 text-[10px] font-bold uppercase tracking-wider;
  background: var(--status-working-bg);
  color: var(--status-working);
  border: 1px solid rgba(125, 211, 168, 0.2);
  border-radius: var(--radius-full);
}
```

Update `.retro-progress-fill` to use new working color:

```css
.retro-progress-fill {
  @apply h-full transition-all duration-500;
  border-radius: var(--radius-sm);
}
```

- [ ] **Step 2: Update header button styles in index.part04.css**

Update `.header-action-btn-primary` to use accent instead of blue:

```css
.header-action-btn-primary {
  border: 1px solid var(--accent-dim);
  background: var(--accent-subtle);
  color: var(--text-primary);
}
```

- [ ] **Step 3: Verify both themes thoroughly**

Run: `pnpm dev`
Check all 8 views in both dark and light mode. Verify:
- No remnants of green accent (#4ade80) except where intentionally kept
- Badges, progress bars, buttons all use new colors
- Glow effects animate on working agents
- No broken layouts or missing elements

- [ ] **Step 4: Run linting and type check**

Run: `pnpm lint:fix && pnpm exec tsc --noEmit`
Fix any errors.

- [ ] **Step 5: Run tests**

Run: `pnpm test`
Fix any failures.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "style: polish typography, glow effects, and migrate badge/progress colors"
```

---

### Task 8: Final Verification

- [ ] **Step 1: Full visual check**

Open the app and check every view (OFFICE, OPS, STATS, TASKS, ROSTER, LIBRARY, PROJECTS, CONFIG) in both dark and light mode. Verify:
- Layout structure correct (left nav, header, content, right sidebar on office only)
- Logo renders with correct accent colors per theme
- Nav icons show correctly, active state highlights with accent
- Header has all actions (Aufgaben, Inbox w/ badge, News, overflow menu, pack, language, theme, clock)
- Agent sidebar shows avatars, status dots with glow, progress bars
- Collapse/expand works on right sidebar
- Mobile layout unchanged (bottom tabs, hamburger menu)

- [ ] **Step 2: Run full CI check locally**

```bash
pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm build
```

- [ ] **Step 3: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: address final verification issues from frontend redesign"
```
