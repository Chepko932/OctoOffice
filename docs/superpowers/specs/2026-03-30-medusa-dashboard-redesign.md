# OctoOffice Dashboard Redesign — Design Spec

**Date:** 2026-03-30
**Status:** Approved
**Mockup:** `.superpowers/brainstorm/369681-1774879050/content/10-new-palette.html`

## Overview

Full visual redesign of the entire app, rebranding from "Office Zero" to **OctoOffice**. New color palette, new layout structure for the Mission tab, updated styling across all views. **Zero features lost** — every existing button, overlay, modal, and interactive element must be preserved.

## Branding

- **Name:** OctoOffice (replaces "Office Zero" everywhere — sidebar, headers, office view label, etc.)
- **Logo:** Pixel-art OctoOffice head (frontal view), rendered at `image-rendering: pixelated`
- **Logo placement:** Top-left in sidebar/topbar, replacing current "OFFICE ZERO" text
- **Typography:**
  - Section headers: `Press Start 2P` / `Upheaval TT BRK` (pixel font)
  - Body/data: `JetBrains Mono` (monospace)
  - UI text: System font stack or `JetBrains Mono`

## Color Palette

### Dark Theme (Primary)

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#0d0d0f` | Page background |
| `--bg-surface` | `#0f0f11` | Sidebar backgrounds |
| `--bg-surface-alt` | `#111113` | Topbar, elevated surfaces |
| `--bg-card` | `rgba(255,255,255,0.02)` | Cards, panels |
| `--bg-card-hover` | `rgba(255,255,255,0.04)` | Card hover state |
| `--text-primary` | `#e4e4e7` | Primary text, headings, values |
| `--text-secondary` | `#a1a1aa` | Secondary text, labels, meta |
| `--text-muted` | `#71717a` | Muted text, timestamps, placeholders |
| `--border` | `rgba(255,255,255,0.06)` | Panel borders, dividers |
| `--border-hover` | `rgba(255,255,255,0.1)` | Hover borders |
| `--accent-success` | `#34D399` | Working status, active agents, success |
| `--accent-warning` | `#FBBF24` | In Progress, break status, caution |
| `--accent-alert` | `#F97316` | Budget warnings (80%), token alerts |
| `--accent-critical` | `#EF4444` | Errors, budget exceeded, critical |
| `--accent-info` | `#60a5fa` | Planned status, links, info badges |
| `--accent-review` | `#a855f7` | Review status |
| `--btn-neutral` | `rgba(255,255,255,0.1)` | Action buttons (New Task, Send, etc.) |
| `--btn-neutral-border` | `rgba(255,255,255,0.15)` | Button borders |

### Light Theme

Must be updated to complement the dark theme. Base approach:
- Background: `#fafafa` / `#ffffff`
- Text: `#18181b` / `#3f3f46` / `#71717a`
- Accents: Same hues, slightly darker for contrast on light backgrounds
- Borders: `rgba(0,0,0,0.08)`

### Status Color Mapping

| Status | Color | Token |
|--------|-------|-------|
| Working / Done | `#34D399` | `--accent-success` |
| In Progress | `#FBBF24` | `--accent-warning` |
| Break | `#FBBF24` | `--accent-warning` |
| Planned | `#60a5fa` | `--accent-info` |
| Review | `#a855f7` | `--accent-review` |
| Inbox | `#71717a` | `--text-muted` |
| Cancelled / Error | `#EF4444` | `--accent-critical` |
| Idle / Offline | `#71717a` | `--text-muted` |
| Budget Warning (80%) | `#F97316` | `--accent-alert` |
| Budget Exceeded (100%) | `#EF4444` | `--accent-critical` |

## Layout — Mission Tab (Home)

Three-column layout with scrollable center:

```
┌─────────────────────────────────────────────────────────────────┐
│  TOPBAR: Logo │ Tabs │ ──── │ +New Task │ 📢 🧭³ 📦 │ 🌙 EN │ 14:32 │
├──────────┬──────────────────────────────────┬───────────────────┤
│          │                                  │                   │
│  AGENTS  │  OFFICE VIEW (260px height)      │   TEAM CHAT       │
│  (270px) │  [Pixi.js canvas + Expand btn]   │   (290px)         │
│          │                                  │                   │
│  Scroll  ├──────────────────────────────────┤   Global│Luna│Sion│
│  Agent   │                                  │                   │
│  Cards   │  KANBAN BOARD (5 columns)        │   Chat messages   │
│  with    │  Inbox│Planned│Progress│Review│Done│   (scrollable)   │
│  Token   │  [+ New Task] [↗ Full Board]     │                   │
│  Bars    ├──────────────────────────────────┤                   │
│          │                                  │   [input] [→]     │
│          │  METRICS STRIP                   │                   │
│          │  Token Usage│Today│Success│Depts  │                   │
└──────────┴──────────────────────────────────┴───────────────────┘
```

### Left Column — Agent Sidebar (270px, full height, scrollable)
- **Header:** "AGENTS" (pixel font) + count badge (e.g. "7/12")
- **Agent Cards** (stacked, scrollable):
  - Pixel-art avatar (32×32, from existing `AgentAvatar` component)
  - Name (13px, bold) + Role (10px, secondary)
  - Provider badge (e.g. "Claude")
  - Status row: dot + label (WORKING/IDLE/BREAK) + current task name
  - Token bars: IN + OUT with gradient fills and numeric values
  - Budget warning at 80% (orange), exceeded at 100% (red)
  - Working cards: green-tinted border + background
  - Click → opens existing AgentDetail overlay

### Center Column (flex, scrollable vertically)

**Office View (260px fixed height):**
- Pixi.js canvas embed (existing `RetroOfficeView`)
- "OFFICE ZERO" label → "MEDUSA" (pixel font) + live pulse dot
- "↗ Expand" button → switches to full-screen Office view
- Click department areas → existing DepartmentDetail overlay

**Kanban Board:**
- Header: "TASK BOARD" (pixel font) + "↗ Full Board" link + "+ New Task" button
- 5 columns: Inbox, Planned, In Progress, Review, Done
- Column headers with status color + count
- Task cards: title + agent avatar + agent name + token usage
- Cards clickable → opens existing TerminalPanel
- Compact view — "↗ Full Board" navigates to Tasks tab for full kanban + graph editor

**Metrics Strip:**
- Token Usage card (wide): Donut chart (green=input, amber=output, gray=cache) + provider breakdown bars
- Today card: completed count + weekly sub
- Success card: rate percentage
- Departments card: horizontal bars with palette colors

### Right Column — Team Chat (290px, full height)
- **Header:** "TEAM CHAT" (pixel font) + tabs (Global, per-agent)
- **Messages:** Scrollable, agent messages left-aligned (neutral bg), user messages right-aligned (neutral bg)
- **Agent names:** Muted gray (not accent-colored — too dominant)
- **Input:** Text field + neutral send button
- Neutral styling throughout — chat is a utility, not a focal point

## Navigation — Top Bar

Sticky top bar (46px), dark background `#111113`:

| Element | Position | Notes |
|---------|----------|-------|
| OctoOffice pixel logo + "MEDUSA" | Far left | Pixel font, green dot |
| Tab: Mission | After logo | Active state: white bg 8% |
| Tab: Tasks | | Full TaskBoard with graph editor |
| Tab: Roster | | AgentManager (agents + departments) |
| Tab: Projects | | ProjectsView |
| Tab: Settings | | SettingsPanel (all 11+ tabs) |
| Spacer | | |
| "+ New Task" button | Right cluster | Neutral style (white/10 bg) |
| 📢 Announcements | | Existing broadcast modal |
| 🧭 Decision Inbox | | Badge with count, existing modal |
| 📦 Pack Selector | | Existing Office Pack dropdown |
| Divider | | |
| 🌙 Theme Toggle | | Light/dark switch |
| EN Language | | Dropdown: KO/EN/JA/ZH/DE |
| Clock | Far right | HH:MM format |

### Missing from mockup but must be preserved:
- **More Actions menu** (⋯) — Agent Status, Report History, Room Manager, etc.
- **OPS view** (OperationsCenter) — needs a tab or access point
- **LIBRARY view** (SkillsLibrary) — needs a tab or access point
- **Mobile navigation** — hamburger menu, bottom nav bar (responsive)

**Resolution:** Add OPS and LIBRARY as tabs (total 7 tabs: Mission, Tasks, Ops, Roster, Library, Projects, Settings). On smaller screens, tabs overflow into a "More" dropdown. Mobile retains hamburger + bottom nav pattern.

## Views That Need Restyling (not layout changes)

These views keep their current layout but get the new color palette + typography:

### Tasks Tab
- Full Kanban board (existing layout)
- Graph editor with 4 modes (Visualizer, Monitor, Editor, Builder)
- Node palette, property panel, preview panel, guidance editor
- Filter bar (department, agent, task type, search)
- All modals: CreateTaskModal, BulkHideModal, ProjectManagerModal
- **New:** Token usage shown per task card in kanban

### Roster Tab
- AgentManager with Agents/Departments sub-tabs
- Agent CRUD with multi-language name fields
- Department management with drag-to-reorder
- All modals: AgentFormModal, DepartmentFormModal

### Ops Tab
- OperationsCenter (existing layout, new colors)

### Library Tab
- SkillsLibrary (existing layout, new colors)

### Projects Tab
- ProjectsView (existing layout, new colors)

### Settings Tab
- SettingsPanel with all 11+ sub-tabs
- All forms, toggles, connection buttons

## Overlays & Modals (Restyle, Don't Restructure)

All existing overlays get new palette + typography but keep their structure:

1. Chat Panel
2. Decision Inbox Modal
3. Agent Detail Panel
4. Department Detail Panel (triggered from Office View clicks)
5. Server Config Panel
6. Terminal Panel (task execution output)
7. Task Report Popup
8. Report History Modal
9. Agent Status Panel
10. Office Room Manager Modal

## Token Usage Integration

### Per-Agent (Agent Sidebar)
- IN bar: gradient fill showing input tokens vs budget
- OUT bar: gradient fill showing output tokens vs budget
- Numeric value: e.g. "8.2K"
- Budget warning: orange banner at 80%, red at 100%
- Idle agents show "—" for both bars

### Per-Task (Kanban Cards)
- Token count displayed in card meta (e.g. "840 tok" or "12.4K tok")
- High usage highlighted in orange/red

### Global (Metrics Strip)
- Donut chart: input (green), output (amber), cache (gray)
- Percentage of total budget
- Provider breakdown: horizontal bars per provider

### Data Source
- API: `GET /api/ops/token-usage/by-task/:taskId`
- API: `GET /api/ops/token-usage/by-agent/:agentId`
- API: `GET /api/ops/token-usage/by-provider`
- WebSocket: `token_budget_warning` events for real-time alerts

## CSS Architecture

### Approach
- Update existing CSS variables in `src/styles/index.part01.css` (dark theme) and `index.part02.css` (light theme)
- Replace `--accent` (`#8b6cff`) with `--accent-success` (`#34D399`) as primary accent
- Add new tokens: `--accent-warning`, `--accent-alert`, `--accent-critical`
- Update all component-level color references to use CSS variables
- Keep existing class structure (`.ao-card`, `.ao-panel`, `.ao-badge`, etc.) but update their colors

### What Changes
- `--bg-base`: `#181830` → `#0d0d0f`
- `--bg-surface-solid`: `#212145` → `#0f0f11`
- `--accent`: `#8b6cff` → `#34D399`
- `--accent-glow`: updated to match new accent
- Status colors: updated per mapping above
- Remove purple/indigo references throughout

### What Stays
- Tailwind utility classes
- Component class names
- Animation keyframes (pulse, xp-shine, etc.)
- Hard shadow system
- Glass morphism patterns (updated colors)

## Responsive Behavior

- **Desktop (1280px+):** Full 3-column Mission layout, all tabs visible
- **Desktop (1024px+):** 3-column, some tabs may overflow to "More"
- **Tablet (768px+):** Collapsible left sidebar, right chat may collapse
- **Mobile (<768px):** Hamburger nav, bottom nav bar, stacked layout

## What Gets Removed

- XP system, leaderboard, rank tiers (BRONZE/SILVER/GOLD/etc.)
- `DashboardHero` component
- `DashboardStatsStrip` component (replaced by metrics strip)
- `DashboardLeaderboard` component
- Old purple/indigo color palette (`#8b6cff`, `#7c5cfc`, `#181830`)
- "Office Zero" branding text (replaced by "OctoOffice")
- `AutonomousActivityFeed` (can be removed or moved to Ops tab)

## What Gets Added

- OctoOffice pixel-art logo asset
- Token Usage donut chart component
- Token bars in agent cards
- Per-task token display in kanban cards
- Provider breakdown bars component
- New Mission tab layout (3-column with embedded Office View)
- Budget warning/exceeded UI states

## File Impact Summary

| Area | Files Affected | Change Type |
|------|---------------|-------------|
| Branding | RetroSidebar, RetroHeader, MobileHeader, AppHeaderBar | Text + logo swap |
| Colors | `index.part01.css`, `index.part02.css` | CSS variable updates |
| Mission Tab | New component (replaces Dashboard.tsx) | New layout |
| Dashboard | `Dashboard.tsx`, `dashboard/` folder | Rewrite/replace |
| Token UI | New components | New feature UI |
| All views | Every component using color tokens | Automatic via CSS vars |
| Overlays | AppOverlays + all overlay components | Automatic via CSS vars |
| Assets | `public/` | New OctoOffice logo sprite |
