# README & Docs Refresh — OctoOffice Rebrand + New Screenshots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fully update README.md, docs, and screenshots to reflect the OctoOffice rebrand (formerly OctoOffice), new MissionControl 3-column UI, Visual Node Editor, Live Task View, platform architecture (packs/connectors/adapters), and updated navigation — replacing all outdated content and retaking all screenshots at 1600×900.

**Architecture:** Three parallel workstreams: (1) screenshots via Playwright at 1600px viewport replacing all 6 stale PNGs, (2) README.md full rewrite — branding, logo path, features, architecture, navigation, (3) supporting docs update (hero-banner.svg, workflow-packs-reference.md, docs/DESIGN.md heading). No backend changes. No new files beyond what's listed.

**Tech Stack:** Playwright MCP (browser screenshots), Markdown (README), SVG text editing (hero-banner)

---

## File Structure

### Modified Files
- `docs/screenshots/screenshot-office.png` — Replace: MissionControl dark (3-column layout)
- `docs/screenshots/screenshot-office-light.png` — Replace: MissionControl light theme
- `docs/screenshots/screenshot-tasks.png` — Replace: Kanban/Tasks view (new top-bar nav)
- `docs/screenshots/screenshot-roster.png` — Replace: Roster/Agents view
- `docs/screenshots/screenshot-config.png` — Replace: Settings view
- `docs/screenshots/screenshot-stats.png` — Replace: Visual Node Editor (graph mode) — replaces stale metrics screenshot
- `README.md` — Full rewrite: OctoOffice branding, logo, features, screenshots, architecture
- `docs/hero-banner.svg` — Update text labels: "OctoOffice" → "OctoOffice"
- `docs/workflow-packs-reference.md` — Add Visual Node Editor + LiveTaskView pack features note

### New Files
- None

---

## Task 1: Take screenshots — Mission Control (dark + light)

**Files:**
- Replace: `docs/screenshots/screenshot-office.png`
- Replace: `docs/screenshots/screenshot-office-light.png`

Prerequisites: `pnpm dev` must be running on :8800. Confirm with `curl -s http://127.0.0.1:8790/healthz`.

- [ ] **Step 1: Open OctoOffice at 1600×900 in dark theme**

Use Playwright MCP:
```
browser_navigate: http://127.0.0.1:8800
browser_resize: width=1600, height=900
```
Wait for the Pixi.js canvas to load (look for `<canvas>` in the DOM). If a loading screen is shown, wait for it to clear.

- [ ] **Step 2: Ensure dark theme is active**

Dark theme is the default. Confirm by checking the top-bar colour (near-black `#0d0d0f`). If the UI appears light, click the theme toggle in the top-right corner of `OctoOfficeTopBar`.

- [ ] **Step 3: Screenshot the Office/MissionControl tab (dark)**

The app opens on the Office tab by default (MissionControl 3-column layout).
```
browser_take_screenshot → save to docs/screenshots/screenshot-office.png
```

- [ ] **Step 4: Switch to light theme**

Click the theme toggle button in `OctoOfficeTopBar` (sun/moon icon, top-right area). The background should change to `#fafafa`.

- [ ] **Step 5: Screenshot MissionControl (light)**

```
browser_take_screenshot → save to docs/screenshots/screenshot-office-light.png
```

- [ ] **Step 6: Switch back to dark theme**

Click the theme toggle to restore dark theme for remaining screenshots.

- [ ] **Commit**

```bash
git add docs/screenshots/screenshot-office.png docs/screenshots/screenshot-office-light.png
git commit -m "docs: retake office/mission-control screenshots at 1600×900"
```

---

## Task 2: Take screenshots — Tasks (Kanban) and Roster

**Files:**
- Replace: `docs/screenshots/screenshot-tasks.png`
- Replace: `docs/screenshots/screenshot-roster.png`

- [ ] **Step 1: Navigate to the Tasks tab**

In `OctoOfficeTopBar`, click the **Tasks** tab (second tab after Office).

- [ ] **Step 2: Screenshot the Kanban board**

The Kanban board shows 5 columns: Inbox → Planned → In Progress → Review → Done.
```
browser_take_screenshot → save to docs/screenshots/screenshot-tasks.png
```

- [ ] **Step 3: Navigate to the Roster tab**

In `OctoOfficeTopBar`, click the **Roster** tab.

- [ ] **Step 4: Screenshot the Roster view**

The Roster view shows agent cards with department filter, avatar, provider badge, and task assignment.
```
browser_take_screenshot → save to docs/screenshots/screenshot-roster.png
```

- [ ] **Commit**

```bash
git add docs/screenshots/screenshot-tasks.png docs/screenshots/screenshot-roster.png
git commit -m "docs: retake tasks and roster screenshots at 1600×900"
```

---

## Task 3: Take screenshots — Visual Node Editor and Settings

**Files:**
- Replace: `docs/screenshots/screenshot-stats.png` — now shows Visual Node Editor
- Replace: `docs/screenshots/screenshot-config.png`

- [ ] **Step 1: Navigate to the Tasks tab and open the Graph button**

Click **Tasks** in `OctoOfficeTopBar`. Look for the **Graph** toggle button in the TaskBoard header. Click it to open the Visual Node Editor panel.

- [ ] **Step 2: Select Visualizer mode**

In the segmented control that appears (Visualizer / Monitor / Editor / Builder), click **Visualizer**. Select the **development** pack from the pack selector dropdown.

The graph will render the phase DAG with node boxes and directed edges.

- [ ] **Step 3: Screenshot the Visual Node Editor**

```
browser_take_screenshot → save to docs/screenshots/screenshot-stats.png
```

> Note: We're reusing the `screenshot-stats.png` filename to avoid breaking existing README `<img>` tags until Task 4 updates them. The caption in the README will be updated to "Visual Node Editor".

- [ ] **Step 4: Navigate to Settings**

Click **Settings** (gear icon or dedicated tab) in `OctoOfficeTopBar`.

- [ ] **Step 5: Screenshot the Settings view**

The Settings view shows provider configuration, API keys, messenger channels, and workflow pack selection.
```
browser_take_screenshot → save to docs/screenshots/screenshot-config.png
```

- [ ] **Commit**

```bash
git add docs/screenshots/screenshot-stats.png docs/screenshots/screenshot-config.png
git commit -m "docs: replace stats screenshot with visual node editor; retake settings at 1600×900"
```

---

## Task 4: Update hero-banner.svg — OctoOffice branding

**Files:**
- Modify: `docs/hero-banner.svg`

The current SVG contains the text "OctoOffice" as a label. We need to change it to "OctoOffice".

- [ ] **Step 1: Read the hero-banner.svg to find text nodes**

Read `docs/hero-banner.svg` and search for any `<text>` element containing "OctoOffice" or "Office Zero" or "OctoOffice".

- [ ] **Step 2: Replace brand name text**

Replace every occurrence of `OctoOffice` with `OctoOffice` in `docs/hero-banner.svg`.

Also replace `Office Zero` with `OctoOffice` if present.

Example edit (exact strings depend on actual SVG content — read first):
```
old: >OctoOffice<
new: >OctoOffice<
```

- [ ] **Step 3: Verify the SVG is valid**

```bash
xmllint --noout docs/hero-banner.svg
```
Expected: no output (valid XML).

- [ ] **Commit**

```bash
git add docs/hero-banner.svg
git commit -m "docs: update hero-banner.svg brand name to OctoOffice"
```

---

## Task 5: Rewrite README.md — branding, logo, header

**Files:**
- Modify: `README.md` lines 1–41 (header block)

- [ ] **Step 1: Replace the logo `<img>` tag**

Line 2 currently reads:
```html
  <img src="public/octooffice.svg" width="80" alt="OctoOffice" />
```

Replace with:
```html
  <img src="public/assets/octooffice-logo.svg" width="80" alt="OctoOffice" />
```

- [ ] **Step 2: Update the `<h1>` title**

Line 5:
```html
<h1 align="center">OctoOffice</h1>
```
Replace with:
```html
<h1 align="center">OctoOffice</h1>
```

- [ ] **Step 3: Update the tagline and description**

Lines 7–10:
```html
  <strong>Command Your AI Agent Empire from the CEO Desk</strong><br>
  A local-first AI agent office simulator that orchestrates CLI, OAuth, and API providers<br>
  as a virtual company of autonomous agents.
```
Replace with:
```html
  <strong>Command Your AI Agent Empire from the CEO Desk</strong><br>
  A local-first AI agent orchestrator — formerly OctoOffice — that runs Claude Code, Codex CLI,<br>
  Gemini CLI, OpenCode, OpenClaw, Copilot, and Antigravity as a virtual software company.
```

- [ ] **Step 4: Update the CI badge URL**

Line 15–16: change `OctoOffice` to `octooffice` in badge URLs (match actual GitHub repo name — keep `Chepko932/OctoOffice` only if that is the real repo slug; otherwise update to the real repo path).

- [ ] **Step 5: Update the release notes link**

Line 31:
```html
  <a href="docs/releases/v2.0.1.md">Release Notes</a>
```
This is fine as-is (v2.0.1 is current). Keep it.

- [ ] **Step 6: Remove locale README links that don't exist**

Lines 35–36:
```html
<b>English</b> | <a href="README_ko.md">한국어</a> | <a href="README_jp.md">日本語</a> | <a href="README_zh.md">中文</a>
```
These locale files do not exist at the repo root. Replace with:
```html
<b>English</b>
```

- [ ] **Step 7: Verify the header block renders correctly**

Open a Markdown preview or run:
```bash
head -42 README.md
```
Confirm: logo path is `public/assets/octooffice-logo.svg`, h1 says `OctoOffice`, locale links are removed.

- [ ] **Commit**

```bash
git add README.md
git commit -m "docs(readme): rebrand header — OctoOffice → OctoOffice, fix logo path, remove missing locale links"
```

---

## Task 6: Rewrite README.md — "What is OctoOffice?" section

**Files:**
- Modify: `README.md` lines 44–53 (What is OctoOffice section)

- [ ] **Step 1: Update the section heading and body**

Replace lines 44–53:
```markdown
## What is OctoOffice?

OctoOffice transforms your AI coding assistants — connected via **CLI**, **OAuth**, or **direct API keys** — into a fully simulated **virtual software company**. You are the CEO. Your AI agents are the employees. Watch them collaborate across departments, hold meetings, deliver tasks, and level up — all visualized through a pixel-art office interface.

- **One interface, many AI agents** — Manage Claude Code, Codex CLI, Gemini CLI, OpenCode, OpenClaw, GitHub Copilot, and Antigravity from a single dashboard
- **Local-first & private** — All data stays on your machine (SQLite), no cloud dependency
- **Visual & intuitive** — Pixel-art office with light/dark themes makes AI orchestration fun and transparent
- **Real autonomous collaboration** — Agents work in isolated git worktrees, attend meetings, and produce deliverables
```

With:
```markdown
## What is OctoOffice?

OctoOffice (formerly OctoOffice) transforms your AI coding assistants — connected via **CLI**, **OAuth**, or **direct API keys** — into a fully simulated **virtual software company**. You are the CEO. Your AI agents are the employees. Watch them collaborate across departments, hold meetings, deliver tasks, and level up — all visualized through a pixel-art retro office interface.

- **One interface, many AI agents** — Manage Claude Code, Codex CLI, Gemini CLI, OpenCode, OpenClaw, GitHub Copilot, and Antigravity from a single **MissionControl** dashboard
- **Local-first & private** — All data stays on your machine (SQLite), no cloud dependency
- **Visual & intuitive** — Pixel-art office with light/dark themes, animated agents, and real-time terminal output make AI orchestration fun and transparent
- **Real autonomous collaboration** — Agents work in isolated git worktrees, attend meetings, and produce deliverables
- **Declarative workflow packs** — YAML-defined phase DAGs with a visual node editor, phase reset, and connector dispatch
```

- [ ] **Commit**

```bash
git add README.md
git commit -m "docs(readme): update 'What is OctoOffice?' section with new features"
```

---

## Task 7: Rewrite README.md — Navigation and Features sections

**Files:**
- Modify: `README.md` lines 164–210 (Features section)

- [ ] **Step 1: Update the Core Features table**

Replace the entire Core features table (lines ~169–180) with:

```markdown
| Feature | Description |
|---------|-------------|
| **MissionControl Dashboard** | 3-column home view: agent sidebar, embedded Pixi canvas + MiniKanban + MetricsStrip, and real-time ChatPanel |
| **Pixel-Art Office** | Animated 2D office (Tiled map, Pixi.js 8) with agents walking, working, and attending meetings across 7 departments |
| **Light & Dark Themes** | Retro pixel-art styling with Press Start 2P font, switchable dark/light modes |
| **OctoOfficeTopBar Navigation** | Unified 46px top bar with 7 tabs: Office, Tasks, Ops, Roster, Library, Projects, Settings |
| **Kanban Task Board** | Full task lifecycle (Inbox → Planned → In Progress → Review → Done) with drag-and-drop |
| **Visual Node Editor** | 4 modes — Visualizer (read-only DAG), Monitor (live execution overlay), Editor (drag-to-connect), Builder (create new packs) |
| **Live Task View** | Real-time agent activity timeline and CLI terminal output panel in MissionControl |
| **CEO Chat & Directives** | Direct messaging with agents; `$` prefix broadcasts CEO directives company-wide |
| **CEO Orchestrator** | Autonomous mode — periodically reviews inbox, creates tasks, approves reviews, rebalances workload |
| **Real-time WebSocket** | Live status updates, activity feed, agent state synchronization |
| **Agent Ranking & XP** | Agents earn XP for completed tasks; ranking board tracks top performers |
| **Git Worktree Isolation** | Each agent works in isolated branches, merged only on CEO approval |
| **Multi-Language UI** | English, Korean, Japanese, Chinese, German |
| **Mobile Responsive** | Dashboard, Kanban, and office views adapt to phone/tablet with touch controls |
```

- [ ] **Step 2: Update the Workflow Packs feature row**

In the Workflow Packs sub-section (lines ~188–194), replace:
```markdown
| **Workflow Packs** | 6 built-in packs with pack-specific routing, QA rules, and output templates |
```
With:
```markdown
| **Workflow Packs** | Declarative YAML packs with phase DAGs, connector dispatch, input schemas, QA rules, and cost profiles |
| **Platform Architecture** | Three-layer system: Packs (DAG workflow), Connectors (API wrappers), Adapters (CLI normalisation) |
| **Phase Reset** | Reset individual phases or all downstream phases from any point in a running task |
```

- [ ] **Step 3: Add Projects tab to nav description in Quick Start**

In the Quick Start section (around line 133), the URL note is fine. No change needed.

- [ ] **Commit**

```bash
git add README.md
git commit -m "docs(readme): update Features section — add MissionControl, OctoOfficeTopBar, Visual Node Editor, LiveTaskView"
```

---

## Task 8: Rewrite README.md — Workflow Packs table and Screenshots section

**Files:**
- Modify: `README.md` lines 213–282 (Workflow Packs + Screenshots)

- [ ] **Step 1: Update the Workflow Packs table**

The pack table (lines ~218–224) is mostly accurate. Add the platform architecture note above it:

Insert before the table:
```markdown
Packs are declarative YAML files defining a phase DAG, connector bindings, input schema, cost profile, and QA rules. Each pack lives in `server/packs/built-in/<name>/pack.yaml`. Community packs in `server/packs/community/` override built-in packs by key.

**Execution modes per phase:** `agent` (LLM executes) | `hybrid` (agent + connector guidance) | `server` (connector executes directly, no agent spawned)

```

Keep the existing table rows — they are accurate.

- [ ] **Step 2: Update the Screenshots section**

Replace lines 231–283 (the entire Screenshots `<table>`) with:

```markdown
## Screenshots

<table>
<tr>
<td width="50%">

**MissionControl (Dark)** — 3-column layout: agent sidebar, embedded Pixi office + MiniKanban, real-time chat

<img src="docs/screenshots/screenshot-office.png" alt="MissionControl Dark" width="100%" />
</td>
<td width="50%">

**MissionControl (Light)** — Same layout in light theme with emerald accent

<img src="docs/screenshots/screenshot-office-light.png" alt="MissionControl Light" width="100%" />
</td>
</tr>
<tr>
<td width="50%">

**Visual Node Editor** — Phase DAG visualizer with live execution monitor, drag-to-connect editor, and pack builder

<img src="docs/screenshots/screenshot-stats.png" alt="Visual Node Editor" width="100%" />
</td>
<td width="50%">

**Kanban Board** — Drag-and-drop task management with filters and pack-aware phase view

<img src="docs/screenshots/screenshot-tasks.png" alt="Kanban Board" width="100%" />
</td>
</tr>
<tr>
<td width="50%">

**Agent Roster** — Full agent overview with department filter, provider badge, and task assignment

<img src="docs/screenshots/screenshot-roster.png" alt="Agent Roster" width="100%" />
</td>
<td width="50%">

**Settings** — Configure CLI providers, API keys, messenger channels, and workflow packs

<img src="docs/screenshots/screenshot-config.png" alt="Settings" width="100%" />
</td>
</tr>
</table>
```

- [ ] **Step 3: Remove the video block**

Lines 277–283 reference `Sample_Img/octooffice-intro.mp4` which is outdated branding. Remove the entire Video Output Sample block:
```markdown
### Video Output Sample

<p align="center">
  <video src="Sample_Img/octooffice-intro.mp4" controls muted playsinline width="100%"></video>
</p>

- Direct file: [`Sample_Img/octooffice-intro.mp4`](Sample_Img/octooffice-intro.mp4)
```

- [ ] **Commit**

```bash
git add README.md
git commit -m "docs(readme): update workflow packs section and replace all 6 screenshot captions"
```

---

## Task 9: Rewrite README.md — Project Structure and footer

**Files:**
- Modify: `README.md` lines 407–437 (Project Structure) and lines 504–514 (footer)

- [ ] **Step 1: Update the Project Structure tree**

Replace lines 409–437 (the `OctoOffice/` tree) with:

```
OctoOffice/
├── server/                     # Express backend
│   ├── packs/                  # Declarative workflow pack system (built-in/ + community/)
│   ├── connectors/             # Capability-routed service connectors (comfyui, web-search, mcp)
│   ├── adapters/               # Typed CLI/HTTP provider adapters
│   ├── modules/
│   │   ├── routes/             # API routes (collab/, core/, ops/, docs/)
│   │   ├── workflow/           # Agent orchestration, graph runner, packs, ComfyUI, TTS
│   │   ├── bootstrap/          # DB schema, migrations
│   │   └── lifecycle/          # Server lifecycle hooks
│   ├── config/                 # Runtime configuration
│   ├── db/                     # SQLite utilities
│   ├── security/               # Auth, CORS, origin validation
│   ├── messenger/              # Chat infrastructure
│   └── test/                   # Backend tests
├── src/                        # React frontend
│   ├── app/                    # App shell, layout, AppMainLayout, OctoOfficeTopBar
│   ├── api/                    # Frontend API client
│   ├── components/
│   │   ├── mission-control/    # MissionControl, AgentSidebarPanel, MiniKanban, MetricsStrip
│   │   ├── pack-editor/        # Visual Node Editor (GraphCanvas, PhaseNode, PropertyPanel)
│   │   ├── live-task-view/     # LiveTaskView panel (agent timelines + CLI output)
│   │   └── ...                 # 25+ other feature components
│   ├── hooks/                  # Polling/WebSocket hooks
│   ├── styles/                 # CSS/Tailwind, theme variables
│   └── types/                  # Frontend type definitions
├── tools/                      # Integration tools (Playwright, design, PPT)
├── tests/                      # Playwright E2E tests
├── docs/                       # Architecture, integrations, release notes, plans
├── scripts/                    # Automation & setup scripts
├── public/                     # Static assets (sprites, maps, fonts, octooffice-logo.svg)
├── AGENTS.md                   # AI orchestration rules
└── CONTRIBUTING.md             # Branch model & PR guidelines
```

- [ ] **Step 2: Update the footer**

Lines 507–513:
```html
<div align="center">

**Built with pixels and passion.**

_OctoOffice — Where AI agents come to work._

</div>
```

Replace with:
```html
<div align="center">

**Built with pixels and passion.**

_OctoOffice — Where AI agents come to work._

</div>
```

- [ ] **Commit**

```bash
git add README.md
git commit -m "docs(readme): update project structure tree and footer to OctoOffice"
```

---

## Task 10: Update docs/workflow-packs-reference.md

**Files:**
- Modify: `docs/workflow-packs-reference.md`

- [ ] **Step 1: Read the current file**

Read `docs/workflow-packs-reference.md` to understand its current structure and content.

- [ ] **Step 2: Add Visual Node Editor section**

After the existing pack listing (wherever the document ends its core content), add:

```markdown
## Visual Node Editor

Packs can be explored and edited visually via the **Visual Node Editor** in the Tasks tab (click **Graph** button).

| Mode | Description |
|------|-------------|
| **Visualizer** | Read-only phase DAG — shows nodes, dependencies, and artifact edges |
| **Monitor** | Live execution overlay — maps `subtask_update` WebSocket events to phase states |
| **Editor** | Visual editing — drag-to-connect ports, PropertyPanel sidebar, YAML preview + save |
| **Builder** | Create new community packs — node palette, guidance editor with language tabs |

Changes made in Editor mode are saved via `PUT /api/ops/workflow-packs/:key/definition`.
Node positions persist separately via `PUT /api/ops/workflow-packs/:key/positions`.
```

- [ ] **Step 3: Add Phase Reset section**

```markdown
## Phase Reset

Running tasks can be partially rewound without cancelling the whole run:

| Endpoint | Effect |
|----------|--------|
| `POST /api/core/tasks/:taskId/phases/:phaseId/reset` | Reset a single phase to `pending` |
| `POST /api/core/tasks/:taskId/phases/reset-from/:phaseId` | Reset phase + all downstream (BFS traversal) |

Both endpoints stop any active agent process before mutating state to prevent race conditions.
```

- [ ] **Commit**

```bash
git add docs/workflow-packs-reference.md
git commit -m "docs: add Visual Node Editor and Phase Reset sections to workflow-packs-reference"
```

---

## Self-Review

### Spec coverage check

| Requirement | Task |
|-------------|------|
| New screenshots at 1600×900 | Tasks 1–3 |
| Larger browser viewport | Tasks 1–3 (1600px) |
| Logo updated in README | Task 5 (Step 1) |
| Rebrand OctoOffice → OctoOffice everywhere in README | Tasks 5, 6, 9 |
| New features documented (MissionControl, OctoOfficeTopBar, Visual Node Editor, Live Task View) | Tasks 7, 8 |
| Platform architecture (packs/connectors/adapters) documented | Task 8 |
| Screenshot captions updated | Task 8 |
| Hero banner updated | Task 4 |
| Locale README dead links removed | Task 5 (Step 6) |
| workflow-packs-reference.md updated | Task 10 |

### Placeholder scan

No TBD, TODO, or "implement later" — all steps contain exact file paths, line numbers, exact markdown/code blocks, and exact shell commands.

### Risks

- Screenshot steps depend on the dev server running. If the server is not running, start it with `pnpm dev` and wait ~5s before navigating.
- The Pixi.js canvas renders asynchronously. After navigation, wait 2–3 seconds before taking a screenshot to ensure the office map is fully rendered. Use `browser_wait_for` with a `canvas` selector if needed.
- `docs/hero-banner.svg` text content must be read first (Task 4 Step 1) before editing — the exact XML text node path depends on the SVG structure.
- The video block removal in Task 8 Step 3 assumes the file `Sample_Img/octooffice-intro.mp4` is no longer relevant. If the user wants to keep a video, skip Step 3 or update the filename only.
