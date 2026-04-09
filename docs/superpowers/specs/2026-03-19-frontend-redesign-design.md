# Frontend Redesign — Design Spec

## Summary

Major layout and visual redesign of the OctoOffice frontend. Shifts from horizontal tab navigation to a vertical left sidebar, moves the agent list to a collapsible right sidebar (Office view only), introduces a new color system (warm monochrome + accent colors), and updates the logo and nav icons to pixel-art style.

## Layout Architecture

### Structure: Hybrid C

```
┌─────────────────────────────────────────────────────────┐
│ LEFT NAV (full height)  │  HEADER (top bar)             │
│ 210px                   │  44px height                  │
│                         ├───────────────────┬───────────┤
│ - Logo (Pixel Building) │                   │ RIGHT     │
│ - 8 nav items w/ icons  │  CONTENT AREA     │ SIDEBAR   │
│ - Connection status     │  (flex: 1)        │ 220px     │
│                         │                   │ (Office   │
│                         │                   │  only,    │
│                         │                   │  collapse)│
└─────────────────────────┴───────────────────┴───────────┘
```

- **Left Nav:** Full viewport height, acts as the app "dock". Contains logo, vertical nav items with pixel-block SVG icons and Press Start 2P labels, connection status at bottom.
- **Header:** Spans across content + right sidebar (not over left nav). Contains: Aufgaben (primary), Inbox (with badge count), News, Office-Paket dropdown, language selector, theme toggle.
- **Content Area:** Flexible, scrollable main content. Renders the active view.
- **Right Sidebar:** Only visible on Office view. Collapsible via toggle button. Shows agent cards with pixel-art avatars, status dots, department, and XP progress bars.

### Left Nav Items (with pixel-block SVG icons)

| Item | Icon Description |
|------|-----------------|
| OFFICE | Building with windows |
| OPS | 2x2 grid squares |
| STATS | Bar chart columns |
| TASKS | Horizontal lines (decreasing width) |
| ROSTER | Person silhouette |
| LIBRARY | Stacked documents |
| PROJECTS | Layout panels |
| CONFIG | Gear/settings wheel |

### Header Items (all preserved from current design)

| Left side | Right side |
|-----------|------------|
| 📋 Aufgaben (primary button) | Office-Paket dropdown (DEV · Entwicklungsbüro) |
| 🧭 Inbox + badge count | Language selector (DE) |
| 📢 News | Theme toggle (☀/🌙) |
| ⋯ Overflow menu (Agent Status, Report History, Room Manager) | Live clock display |

**Overflow menu (⋯):** Preserves existing functionality from `RetroHeader.tsx`. Contains Agent Status panel toggle, Report History panel toggle, and Room Manager. These are low-frequency actions that don't need prominent placement.

**Connection status:** Moves from header to left nav bottom. Removed from header to reduce clutter. Single location only.

### Right Sidebar (Office view only)

- Header: "TEAM STATUS" + collapse button (›)
- Agent cards with: pixel-art avatar (32x32, `image-rendering: pixelated`), name (Press Start 2P), department (JetBrains Mono), status dot (with glow animation for working), XP progress bar
- Working agents: green/brown tinted border, pulsing status dot
- Idle agents: neutral border, dim status dot
- Collapse toggles sidebar visibility with 200ms ease transition
- On non-Office views: right sidebar is not rendered, content area fills full remaining width (no animation needed — it's a view switch, not a collapse)

### Company Name / CEO Display

The current sidebar shows company name + CEO name + lobster sprite. In the new design, the logo area in the left nav replaces this. The company name is represented by the "AGENTS OFFICE" wordmark. The CEO name is not displayed in the main layout (it remains accessible in CONFIG/Settings).

## Logo

**Pixel Building** — SVG icon showing a simplified pixel-art office building with:
- Building body with roof section
- 4 windows (2 lit, 2 dim — representing active/idle agents)
- Door at bottom
- Antenna on top
- Rendered in accent colors (blue-violet in dark mode, brown in light mode)

Accompanied by "AGENTS" (Press Start 2P, 12px) + "OFFICE" (Press Start 2P, 9px, accent color) wordmark.

## Color System

### Dark Mode

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#1e1e1e` | App background |
| `--bg-surface` | `rgba(255,255,255,0.04)` | Sidebar, header panels |
| `--bg-surface-hover` | `rgba(255,255,255,0.07)` | Hover states |
| `--bg-active` | `rgba(255,255,255,0.09)` | Active nav items |
| `--border` | `rgba(255,255,255,0.08)` | Default borders |
| `--border-strong` | `rgba(255,255,255,0.13)` | Hover borders |
| `--text-primary` | `#f0f0f0` | Main text |
| `--text-secondary` | `rgba(255,255,255,0.6)` | Secondary text |
| `--text-muted` | `rgba(255,255,255,0.35)` | Muted labels |
| `--accent` | `#8b9cf7` | Active states, logo accent, primary buttons |
| `--accent-dim` | `rgba(139,156,247,0.15)` | Accent backgrounds |
| `--accent-subtle` | `rgba(139,156,247,0.08)` | Subtle accent tints |
| `--status-working` | `#7dd3a8` | Working status dots, progress bars |
| `--status-working-glow` | `rgba(125,211,168,0.3)` | Glow effect on working dots |
| Surface (sidebar/header) | `#242424` | Solid surface color |

### Light Mode

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#d5cfc4` | App background (dark warm beige) |
| `--bg-surface` | `rgba(0,0,0,0.03)` | Surface tint |
| `--bg-surface-hover` | `rgba(0,0,0,0.055)` | Hover states |
| `--bg-active` | `rgba(0,0,0,0.07)` | Active nav items |
| `--border` | `rgba(0,0,0,0.09)` | Default borders |
| `--border-strong` | `rgba(0,0,0,0.14)` | Hover borders |
| `--text-primary` | `#1a1a1a` | Main text |
| `--text-secondary` | `rgba(0,0,0,0.55)` | Secondary text |
| `--text-muted` | `rgba(0,0,0,0.32)` | Muted labels |
| `--text-dim` | `rgba(0,0,0,0.16)` | Placeholder text |
| `--accent` | `#8b6e4e` | Warm brown accent |
| `--accent-dim` | `rgba(139,110,78,0.12)` | Accent backgrounds |
| `--accent-subtle` | `rgba(139,110,78,0.07)` | Subtle accent tints |
| `--accent-glow` | `rgba(139,110,78,0.25)` | Glow effect color |
| `--status-working` | `#6b5438` | Working status |
| `--status-working-glow` | `rgba(107,84,56,0.25)` | Glow on working dots |
| `--status-working-bg` | `rgba(139,110,78,0.1)` | Working status pill bg |
| `--status-idle` | `rgba(0,0,0,0.15)` | Idle status dots |
| Surface (sidebar/header) | `#cec8bc` | Solid sidebar/header |
| Surface (cards) | `#d0cab0` | Content area cards |
| Cards (agent) | `rgba(255,255,255,0.35)` | Agent card backgrounds |

### Glow Effects

- Working status dots: `box-shadow: 0 0 10px var(--status-working-glow)` with CSS `pulse-glow` animation (2.5s ease-in-out infinite)
- Active nav items: `box-shadow: 0 0 16px rgba(accent, 0.06)`
- Content area: Subtle radial gradients in corners (`rgba(accent, 0.04)`)
- Connection dot: Same pulse-glow animation (3s)

## Typography

| Role | Font | Size |
|------|------|------|
| Logo "AGENTS" | Press Start 2P | 12px |
| Logo "OFFICE" | Press Start 2P | 9px |
| Nav items | Press Start 2P | 10px |
| Header buttons | Press Start 2P | 10px |
| Content title | Press Start 2P | 12px |
| Sidebar title | Press Start 2P | 9px |
| Agent names | Press Start 2P | 9px |
| Agent department | JetBrains Mono | 11px |
| Status pills | JetBrains Mono | 12px |
| Office-Paket label | JetBrains Mono | 12px |
| Connection status | JetBrains Mono | 11px |
| Body text (views) | Inter | 14px (default) |
| Language selector | Press Start 2P | 10px |

## Implementation Approach

**Schrittweiser Umbau (Ansatz A)** — modify existing components in place:

### Phase 1: CSS Variables & Color System
- Update `src/styles/index.part01.css` with new dark mode variables
- Add new light mode variables in `src/styles/index.part02.css`
- **Token migration:** New tokens use `--bg-base`, `--accent`, etc. (no `--th-` prefix). Keep old `--th-*` tokens as aliases mapping to the new tokens during migration, so existing components don't break. Remove aliases once all components are updated.
- Remove old `empire-*` palette references where replaced
- Migrate `retro-green` (#4ade80) references to `--status-working` / `--accent` as appropriate

### Phase 2: Layout Restructure
- Modify `src/app/AppMainLayout.tsx`: swap from horizontal-tabs-on-top + left-sidebar to vertical-left-nav + optional-right-sidebar
- Move nav items from horizontal view-switcher into `RetroSidebar.tsx` (repurposed as left nav)
- Create right sidebar agent panel (extracted from current RetroSidebar agent list)

### Phase 3: Component Updates
- `RetroSidebar.tsx` → Becomes vertical left nav with logo, nav items (with SVG icons), connection status
- New `AgentSidebar.tsx` → Right sidebar with agent cards, avatars, collapse toggle (only rendered on Office view)
- `RetroHeader.tsx` → Simplified: action buttons + overflow menu (⋯) + pack dropdown + clock + language + theme toggle
- Remove horizontal view-switcher bar from `AppMainLayout.tsx`

### Phase 4: Logo & Icons
- Add pixel building SVG as logo component
- Add 8 pixel-block SVG nav icons (inline SVGs, not external files)

### Phase 5: Typography & Polish
- Verify Press Start 2P usage on correct elements
- Adjust font sizes to match spec
- Add glow animations and transitions
- Test both themes

## Responsive / Mobile

Mobile behavior is out of scope for this redesign iteration. The existing `MobileHeader.tsx` and bottom nav will continue to work. Future iteration can adapt the new layout for mobile.

## Files to Modify

| File | Changes |
|------|---------|
| `src/styles/index.part01.css` | New CSS variables for both themes |
| `src/styles/index.part02.css` | Updated light mode overrides |
| `src/app/AppMainLayout.tsx` | New layout structure (left nav + header + content + right sidebar) |
| `src/components/RetroSidebar.tsx` | Repurpose as vertical left nav |
| `src/components/RetroHeader.tsx` | Simplify (remove nav, keep actions) |
| `src/App.tsx` | Wire up right sidebar visibility (Office view only), collapse state |

## New Files

| File | Purpose |
|------|---------|
| `src/components/AgentSidebar.tsx` | Right sidebar agent panel with avatars and collapse |

## No Changes Required

- All view components (Dashboard, TaskBoard, AgentManager, etc.) — they receive props and render inside the content area as before
- `MobileHeader.tsx` / mobile bottom nav — unchanged for now
- Backend — no API changes needed
- Pixi.js office map — renders inside content area as before

## Mockups

Visual mockups available in `.superpowers/brainstorm/1094155-1773911642/`:
- `full-layout-v4-color-glow.html` — Dark mode final
- `light-mode-final.html` — Light mode final
- `logo-and-icons.html` — Logo concepts and nav icon styles
