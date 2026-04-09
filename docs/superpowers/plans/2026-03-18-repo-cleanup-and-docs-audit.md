# Repository Cleanup & Documentation Audit

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete stale files, update all outdated documentation to match current codebase state, fix .gitignore gaps, and update .env.example.

**Architecture:** Pure documentation/cleanup task — no runtime code changes. All edits target `.md`, `.gitignore`, `.env.example`, and removal of unused files. No tests needed (docs-only).

**Tech Stack:** Markdown, Git

---

## Task 1: Delete Stale Files

**Files:**
- Delete: `docs/integrations/browser-testing.md`
- Delete: `docs/architecture/README.md`
- Delete: `Officenew.json`
- Delete: `office_new..tmx`
- Delete: `slides/` (entire directory)

**Context:** Browser testing provider was removed in commit `93dfbb6`. `docs/architecture/README.md` is a v1-era auto-generated snapshot (2026-02-18) — references `server/index.ts`, `src/App.tsx`, `src/api.ts`, `OfficeView.tsx`, `Sidebar.tsx`, `src/game/`, `src/pages/`, and the removed browser provider in 3 locations. Completely superseded by the rewritten `CEO-STRUCTURE-MAP.md` (Task 5) and `source-tree.txt` (Task 6). `Officenew.json` and `office_new..tmx` are legacy map files superseded by `public/office_map.json` (loaded by `RetroOfficeView.tsx:238`). `slides/` contains 12 HTML files + 2 scripts with zero code references.

- [ ] **Step 1: Delete the 5 items**

```bash
git rm docs/integrations/browser-testing.md
git rm docs/architecture/README.md
git rm Officenew.json
git rm "office_new..tmx"
git rm -r slides/
```

- [ ] **Step 2: Fix dangling `Officenew.json` reference in CLAUDE.md**

In `CLAUDE.md` line 174, change `(current map: \`Officenew.json\`, 20×32 tiles, 32px/tile)` to `(map: 32×20 tiles, 32px/tile)` — the actual map file `public/office_map.json` is already referenced earlier on the same line.

- [ ] **Step 3: Verify no broken references**

```bash
grep -r "browser-testing" docs/ --include="*.md" | grep -v "node_modules"
grep -r "Officenew" src/ server/ docs/ --include="*.ts" --include="*.tsx" --include="*.md"
grep -r "office_new\.\." src/ server/ --include="*.ts" --include="*.tsx"
grep -r "slides/" src/ server/ scripts/ --include="*.ts" --include="*.mjs"
```

Expected: No matches (or only this plan file).

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: remove stale files (browser-testing doc, arch README, legacy maps, slides)"
```

---

## Task 2: Update `.gitignore`

**Files:**
- Modify: `.gitignore`

**Context:** Tiled editor `.tmx` source files and generated output directories should be ignored. Current .gitignore is 73 lines, well-organized. Add missing patterns.

- [ ] **Step 1: Add missing patterns to `.gitignore`**

After line 68 (`video_output/`), add:

```gitignore
# Research pipeline output
research_output/

# Design pipeline output
design_output/

# Tiled map editor source files
*.tmx

# PRODUCTION project output
PRODUCTION/
sss/
```

- [ ] **Step 2: Commit**

```bash
git add .gitignore
git commit -m "chore: update .gitignore with research/design output, tmx, and local dirs"
```

---

## Task 3: Update `.env.example`

**Files:**
- Modify: `.env.example`

**Context:** Missing env vars actually used in code: `FIGMA_ACCESS_TOKEN`, `FIGMA_API_TOKEN`, `FIGMA_PERSONAL_ACCESS_TOKEN` (design workflows), and `OPENCLAW_CONFIG` (runtime.ts). Gemini OAuth vars already present (lines 39-40). No other missing vars.

- [ ] **Step 1: Add missing optional env vars**

After line 44 (`# GOOGLE_CLOUD_PROJECT_ID=...`), add:

```env
# Optional Figma integration (design workflows)
# FIGMA_ACCESS_TOKEN="__CHANGE_ME__"

# Optional OpenClaw config path override
# OPENCLAW_CONFIG="/path/to/openclaw.json"
```

- [ ] **Step 2: Commit**

```bash
git add .env.example
git commit -m "docs: add missing FIGMA and OPENCLAW env vars to .env.example"
```

---

## Task 4: Update `docs/api.md` — Remove Browser Section, Add Missing Routes

**Files:**
- Modify: `docs/api.md`

**Context:** Lines 116-146 document a browser testing provider that was removed. Missing routes: `DELETE /api/departments/:id`, ComfyUI workflows CRUD (`/api/ops/comfyui-workflows`), agent process inspector, agent sprites. Also update baseline target version reference.

- [ ] **Step 1: Delete the "Browser Testing (Playwright Provider)" section**

Remove lines 116-146 (from `### Browser Testing (Playwright Provider)` through the `data_extraction` bullet). This entire section references a removed feature.

- [ ] **Step 2: Add missing routes**

After the "Runtime / Org" table (line 161), add `DELETE /api/departments/:id` row:

```markdown
| DELETE | `/api/departments/:id` | Delete department |
```

After the "Server Management" section (after line 231), add new section:

```markdown
### ComfyUI Workflows

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/ops/comfyui-workflows` | List saved workflows |
| GET | `/api/ops/comfyui-workflows/:id` | Workflow detail |
| POST | `/api/ops/comfyui-workflows` | Create workflow |
| PUT | `/api/ops/comfyui-workflows/:id` | Update workflow |
| DELETE | `/api/ops/comfyui-workflows/:id` | Delete workflow |

### Agent Inspection

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/agents/:id/process` | Agent process status (PID, uptime) |
| GET | `/api/agents/:id/sprite` | Agent sprite URL resolution |
```

- [ ] **Step 3: Commit**

```bash
git add docs/api.md
git commit -m "docs: update api.md — remove browser section, add ComfyUI and agent routes"
```

---

## Task 5: Rewrite `docs/architecture/CEO-STRUCTURE-MAP.md`

**Files:**
- Modify: `docs/architecture/CEO-STRUCTURE-MAP.md`

**Context:** Current file is severely outdated — references `src/App.tsx`, `src/api.ts`, `server/index.ts`, `components/OfficeView.tsx`, `components/Sidebar.tsx` — none of which exist in current form. Must reflect actual modular architecture.

- [ ] **Step 1: Replace entire file with updated content**

```markdown
# CEO Structure Map

Generated from parallel architecture analysis lanes:
1. Frontend module map (`src/`)
2. Backend module map (`server/`)
3. Tooling/docs map (`scripts/`, `docs/`)
4. Build/config map (`package.json`, `tsconfig*`, `vite.config.ts`, `.env*`)
5. End-to-end runtime sequence (UI → API → DB/CLI → WS → UI)
6. Repository inventory (tree and key files)

## High-Level System Map

```mermaid
flowchart LR
  subgraph FE[Frontend]
    FE0["src/main.tsx"]
    FE1["src/app/AppMainLayout.tsx"]
    FE2["src/components/*"]
    FE3["src/api/* (7 modules)"]
    FE4["src/hooks/useWebSocket.ts"]
    FE0 --> FE1
    FE1 --> FE2
    FE1 --> FE3
    FE1 --> FE4
  end

  subgraph BE[Backend]
    BE0["server/server-main.ts"]
    BE1["Express REST (/api/*)"]
    BE2["WebSocket broadcast"]
    BE3["SQLite (octooffice.sqlite)"]
    BE4["CLI/HTTP agents + logs + worktrees"]
    BE0 --> BE1
    BE0 --> BE2
    BE0 --> BE3
    BE0 --> BE4
  end

  FE3 <-->|HTTP| BE1
  FE4 <-->|ws://| BE2
  BE1 --> BE3
  BE1 --> BE4
```

## Frontend Composition

```mermaid
flowchart TD
  App["src/app/AppMainLayout.tsx"] --> Header["RetroHeader.tsx"]
  App --> Sidebar["RetroSidebar.tsx"]
  App --> Office["RetroOfficeView.tsx (Pixi.js)"]
  App --> Dashboard["Dashboard.tsx"]
  App --> TaskBoard["taskboard/TaskBoard.tsx"]
  App --> Settings["settings/SettingsPanel.tsx"]
  App --> Chat["ChatPanel.tsx"]
  App --> AgentDetail["AgentDetail.tsx"]
  App --> Terminal["TerminalPanel.tsx"]
  App --> Overlays["AppOverlays.tsx"]
  App --> API["src/api/* (core, comfyui, knowledge, messaging, org, providers, workflow)"]
  App --> Types["src/types/index.ts"]
  App --> WS["hooks/useWebSocket.ts"]
```

## Backend Module Structure

```mermaid
flowchart TD
  Entry["server/server-main.ts"] --> Routes
  Entry --> WS["ws/hub.ts"]
  Entry --> Boot["bootstrap/schema + seeds"]
  Entry --> Life["lifecycle/ (scheduler, ceo-orchestrator, shutdown)"]

  subgraph Routes["modules/routes/"]
    R1["collab/ — chat, delegation, coordination"]
    R2["core/ — agents, tasks, departments, projects"]
    R3["ops/ — settings, skills, oauth, comfyui, servers, messages, terminal"]
    R4["docs/ — knowledge providers, obsidian sync"]
  end

  subgraph Workflow["modules/workflow/"]
    W1["core/ — CLI tools, prompt building, project context"]
    W2["agents/ — cli-runtime, subtask routing/seeding, providers"]
    W3["orchestration/ — execution, run-complete, reviews, meetings"]
    W4["packs/ — definitions, pipeline phases, artifact bridges, execution-guidance"]
    W5["comfyui/ — connector, types"]
  end

  Routes --> Workflow
  Routes --> DB["db/runtime.ts (SQLite)"]
  Routes --> Security["security/auth.ts"]
  Workflow --> DB
```

## Core Runtime Sequence

```mermaid
sequenceDiagram
  participant UI
  participant API as src/api/*
  participant S as server/server-main.ts
  participant DB as SQLite
  participant AG as CLI/HTTP Agent
  participant WS as WebSocket

  UI->>API: initial load (departments/agents/tasks/stats/settings)
  API->>S: GET /api/*
  S->>DB: SELECT/aggregate
  DB-->>S: rows
  S-->>API: json
  API-->>UI: hydrate state

  UI->>API: POST /api/tasks/:id/run
  API->>S: run request
  S->>DB: update task/agent + append logs
  S->>AG: spawn CLI or call HTTP model
  AG-->>S: output stream
  S->>WS: broadcast task_update/cli_output/agent_status
  WS-->>UI: live updates
  UI->>API: GET /api/tasks/:id/terminal
  API->>S: read log + task_logs
  S-->>API: terminal payload
  API-->>UI: terminal refresh
```

## Key Files

- Runtime entry: `server/server-main.ts`, `src/main.tsx`, `src/app/AppMainLayout.tsx`
- API client modules: `src/api/core.ts`, `src/api/comfyui-workflows.ts`, `src/api/knowledge-docs.ts`, `src/api/messaging-runtime-oauth.ts`, `src/api/organization-projects.ts`, `src/api/providers-reports-github.ts`, `src/api/workflow-skills-subtasks.ts`
- Shared model types: `src/types/index.ts`
- Workflow packs: `server/modules/workflow/packs/definitions.ts`
- Pipeline orchestration: `server/modules/workflow/orchestration/run-complete-handler.ts`

## Refresh Commands

```bash
pnpm run arch:map
```
```

- [ ] **Step 2: Commit**

```bash
git add docs/architecture/CEO-STRUCTURE-MAP.md
git commit -m "docs: rewrite CEO-STRUCTURE-MAP.md to match current modular architecture"
```

---

## Task 6: Regenerate `docs/architecture/source-tree.txt`

**Files:**
- Modify: `docs/architecture/source-tree.txt`

**Context:** Current file shows `src/game/`, `src/pages/`, `server/index.ts` — none exist. Must reflect actual 30+ component structure, modular backend, and tools.

- [ ] **Step 1: Replace entire file with accurate source tree**

```
OctoOffice/
├── server/
│   ├── server-main.ts                  # Express app entry point
│   ├── index.ts                        # Module re-export
│   ├── config/runtime.ts               # Runtime configuration
│   ├── db/runtime.ts                   # SQLite utilities
│   ├── oauth/helpers.ts                # OAuth token crypto
│   ├── security/auth.ts                # Authentication middleware
│   ├── ws/hub.ts                       # WebSocket hub
│   ├── gateway/client.ts               # API gateway/proxy
│   ├── messenger/                      # Chat infrastructure
│   │   ├── channels.ts
│   │   ├── discord-receiver.ts
│   │   ├── telegram-receiver.ts
│   │   ├── session-agent-routing.ts
│   │   └── token-crypto.ts
│   ├── types/runtime-context.ts        # Backend type definitions
│   └── modules/
│       ├── bootstrap/schema/           # DB schema, migrations, seeds
│       ├── lifecycle/                   # Scheduler, CEO orchestrator, shutdown
│       ├── routes/
│       │   ├── collab/                 # Chat, delegation, coordination
│       │   ├── core/                   # Agents, tasks, departments, projects
│       │   │   ├── agents/             # CRUD, spawn, sprites, process-inspector
│       │   │   ├── tasks/              # CRUD, execution-run, subtasks
│       │   │   └── projects/
│       │   ├── ops/                    # Settings, skills, OAuth, ComfyUI, servers
│       │   │   ├── messages/           # Announcements, chat, directives, decision-inbox
│       │   │   ├── oauth/
│       │   │   ├── skills/
│       │   │   ├── task-reports/
│       │   │   └── terminal/
│       │   └── docs/                   # Knowledge providers, Obsidian sync
│       └── workflow/
│           ├── core/                   # CLI tools, prompt building, project context
│           ├── agents/                 # CLI runtime, subtask routing/seeding
│           ├── orchestration/          # Execution, run-complete, reviews, meetings
│           ├── packs/                  # Pack definitions, pipeline phases, prompts
│           └── comfyui/                # ComfyUI connector
│
├── src/
│   ├── main.tsx                        # React entry point
│   ├── app/
│   │   ├── AppMainLayout.tsx           # Shell layout
│   │   ├── AppHeaderBar.tsx            # Header bar
│   │   ├── AppOverlays.tsx             # Global overlays
│   │   ├── AppLoadingScreen.tsx
│   │   ├── office-workflow-pack.ts     # Pack definitions (agent pools, themes)
│   │   ├── useRealtimeSync.ts          # WebSocket sync
│   │   └── useAppBootstrapData.ts      # Initial data load
│   ├── api/
│   │   ├── core.ts                     # Agents, tasks, departments
│   │   ├── comfyui-workflows.ts
│   │   ├── knowledge-docs.ts
│   │   ├── messaging-runtime-oauth.ts
│   │   ├── organization-projects.ts
│   │   ├── providers-reports-github.ts
│   │   └── workflow-skills-subtasks.ts
│   ├── components/
│   │   ├── RetroOfficeView.tsx         # Pixi.js office (Tiled map)
│   │   ├── RetroHeader.tsx
│   │   ├── RetroSidebar.tsx
│   │   ├── Dashboard.tsx
│   │   ├── ChatPanel.tsx
│   │   ├── AgentDetail.tsx
│   │   ├── TerminalPanel.tsx
│   │   ├── SettingsPanel.tsx
│   │   ├── DepartmentDetail.tsx
│   │   ├── OperationsCenter.tsx
│   │   ├── agent-detail/               # Agent detail tabs
│   │   ├── agent-manager/              # Agent/department CRUD
│   │   ├── chat-panel/                 # Chat composer, messages
│   │   ├── dashboard/                  # Hero sections, ops
│   │   ├── github-import/              # GitHub OAuth flow
│   │   ├── office-view/                # TiledRenderer, pathfinding
│   │   ├── operations/                 # Alert feed, node grid
│   │   ├── project-manager/            # Project editor, sidebar
│   │   ├── settings/                   # Settings tabs (CLI, OAuth, API, ComfyUI, Knowledge)
│   │   ├── skills-library/             # Skill grid, learn modal
│   │   └── taskboard/                  # Task cards, filter, create modal
│   ├── hooks/useWebSocket.ts
│   ├── types/index.ts
│   └── styles/                         # TailwindCSS v4 split sheets
│
├── tools/
│   ├── playwright-mcp/                 # Browser automation MCP server
│   ├── design-workflow/                # Design skills (UI, review, a11y)
│   ├── ppt_team_agent/                 # PowerPoint generation
│   └── taste-skill/                    # Frontend skill framework
│
├── tests/                              # Playwright E2E tests
├── scripts/                            # Setup, migration, QA scripts
├── public/                             # Static assets (sprites, maps, SVG)
├── docs/                               # Documentation
├── templates/                          # AGENTS-empire.md template
├── comfy_workflows/                    # Example ComfyUI workflow JSONs
├── Sample_Img/                         # README/docs screenshot assets
├── CLAUDE.md                           # AI assistant reference
├── AGENTS.md                           # Agent orchestration rules
├── CONTRIBUTING.md                     # Branch model & PR rules
├── README.md                           # Project README
└── SECURITY.md                         # Security policy
```

- [ ] **Step 2: Commit**

```bash
git add docs/architecture/source-tree.txt
git commit -m "docs: regenerate source-tree.txt to match current codebase"
```

---

## Task 7: Update `docs/PITCHDECK.md`

**Files:**
- Modify: `docs/PITCHDECK.md`

**Context:** Two removed features still listed: Roleplay pack (removed in commit `670305e`) and Playwright Browser provider (removed in commit `93dfbb6`). Pack count should be 6 not 7.

- [ ] **Step 1: Remove Roleplay pack from Workflow Packs table**

Change line 104 from `7 vorkonfigurierten` to `6 vorkonfigurierten`.

Delete line 113 (the Roleplay row):
```
| **Roleplay** `RPG` | Immersive Rollenspielsessions | Character Planning, Dialogue, Stage Art |
```

- [ ] **Step 2: Remove Playwright Browser from Provider table**

Delete line 131:
```
| **Playwright Browser** | Headless-Browser für Scraping, E2E-Tests, Screenshot-Vergleiche |
```

- [ ] **Step 3: Update Agent Roster line**

Line 86 references "Browser" in CLI providers. Change:
```
- **CLI Provider** (Claude, Codex, Gemini, OpenCode, OpenClaw, Browser)
```
to:
```
- **CLI Provider** (Claude, Codex, Gemini, OpenCode, OpenClaw)
```

- [ ] **Step 4: Commit**

```bash
git add docs/PITCHDECK.md
git commit -m "docs: remove deleted Roleplay pack and Browser provider from pitchdeck"
```

---

## Task 8: Clean Browser References from `AGENTS.md`

**Files:**
- Modify: `AGENTS.md`

**Context:** Lines 269, 321, 325 still reference the removed "Browser Testing" department and `browser` provider. These must be cleaned up since the browser testing feature was removed in commit `93dfbb6`.

- [ ] **Step 1: Remove browser testing references**

Line 269: Remove `Browser Testing` from the list of specialized departments:
```
- Routing can chain across specialized departments (Design, Browser Testing, Knowledge) before final implementation
```
→
```
- Routing can chain across specialized departments (Design, Knowledge) before final implementation
```

Line 321: Remove the browser automation bullet:
```
   - **Browser automation**: Browser Testing department (`browser` provider / Playwright)
```
Delete this line entirely.

Line 325: Remove the browser test chain example:
```
   - browser test -> defect report -> development fix
```
Delete this line entirely.

- [ ] **Step 2: Commit**

```bash
git add AGENTS.md
git commit -m "docs: remove stale browser testing references from AGENTS.md"
```

---

## Task 9: Update `docs/DESIGN.md`

**Files:**
- Modify: `docs/DESIGN.md`

**Context:** Section 8 "Layout Structure" references `Sidebar.tsx` → should be `RetroSidebar.tsx`, and `App.tsx` → should be `AppHeaderBar.tsx` / `RetroHeader.tsx`. Missing: light/dark theme, Press Start 2P font for pixel UI, `AppMainLayout` shell.

- [ ] **Step 1: Update Layout Structure section (lines 117-135)**

Replace lines 121-135 with:

```markdown
### Sidebar (`RetroSidebar.tsx`)
-   **Fixed Left**: Navigation and status summary.
-   **Theme**: Darker contrast (`slate-950` or `slate-900`).
-   **Function**: Context switching (Office → Dashboard → Tasks → Operations).

### Header (`RetroHeader.tsx` + `AppHeaderBar.tsx`)
-   **Sticky Top**: Always visible context.
-   **Style**: Glassmorphism (`bg-slate-900/80 backdrop-blur-sm`) to let content scroll "underneath".
-   **Elements**: Page Title, Workflow Pack Selector, Global Actions, Connectivity Status.

### Shell (`AppMainLayout.tsx`)
-   **Orchestrator**: Composes Header + Sidebar + Content + Overlays.
-   **Overlays**: Managed via `AppOverlays.tsx` (modals, panels).

### Panels & Modals
-   **ChatPanel**: Slide-in from right. Dedicated communication channel.
-   **TerminalPanel**: Slide-in overlay for technical logs and output.
-   **AgentDetail**: Center modal for focused information.
-   **DepartmentDetail**: Overlay for department agents and status.
```

- [ ] **Step 2: Update Typography section (lines 76-84)**

After the existing monospace line, add:

```markdown
-   **Pixel UI**: `Press Start 2P` for retro-themed headings and office elements.
```

- [ ] **Step 3: Add Light/Dark theme note**

After section 2 (Color System, around line 50), add:

```markdown
### Theme Modes
The application supports **Light** and **Dark** themes. The `empire` palette adapts:
-   **Dark mode** (default): Deep slate backgrounds, light text.
-   **Light mode**: Inverted — light backgrounds, dark text, adjusted contrast for readability.

Toggle is available in Settings → General.
```

- [ ] **Step 4: Update sprite count**

Line 104: Change `12 unique agent sprites` to `14 unique agent sprites, 5 directions (Down, Left, Right, Up, Idle)`.

- [ ] **Step 5: Commit**

```bash
git add docs/DESIGN.md
git commit -m "docs: update DESIGN.md with current component names, themes, and sprite info"
```

---

## Task 10: Update `docs/releases/README.md`

**Files:**
- Modify: `docs/releases/README.md`

**Context:** Last entry is v2.0.1. Significant unreleased features: research pipeline model routing (#4), video pipeline hardening (#3), screenplay prompt structure, codebase-wide lint cleanup. These should be documented as a post-v2.0.1 unreleased section at the top.

- [ ] **Step 1: Add unreleased section at top of releases README**

After line 1 (`# Releases`), add:

```markdown
- **Unreleased (post-v2.0.1)** — Research pipeline improvements (per-phase model routing via `RESEARCH_PHASE_DEPARTMENT_MAP`, Zod artifact validation with `SearchStrategySchema`/`FactCheckResultSchema`, depth configuration `quick`/`standard`/`deep`, fan-out/fan-in crawl orchestration with transaction safety), video pipeline hardening (transaction-safe phase advancement, schema validation, config improvements), screenplay 4-part prompt structure guidance for ComfyUI `positive_prompt`, and codebase-wide strict lint/unused-variable cleanup
```

- [ ] **Step 2: Remove Roleplay from v2.0.0 description**

Line 4 mentions `roleplay` in the pack list. Remove `/roleplay` from the parenthetical.

- [ ] **Step 3: Commit**

```bash
git add docs/releases/README.md
git commit -m "docs: add unreleased section to releases README, remove roleplay from v2.0.0"
```

---

## Task 11: Add `.nvmrc`

**Files:**
- Create: `.nvmrc`

**Context:** Node.js version requirement is `>=22` (package.json engines, CI). No `.nvmrc` exists. Helps nvm/fnm users.

- [ ] **Step 1: Create `.nvmrc`**

```
22
```

- [ ] **Step 2: Commit**

```bash
git add .nvmrc
git commit -m "chore: add .nvmrc for Node.js version management"
```

---

## Task 12: Final Verification

- [ ] **Step 1: Verify no broken cross-references in docs**

```bash
grep -r "browser-testing" docs/ --include="*.md"
grep -r "Roleplay\|roleplay" docs/ --include="*.md" | grep -v "releases/v\|plans/"
grep -r "OfficeView\.tsx\|Sidebar\.tsx" docs/ --include="*.md" | grep -v "RetroOfficeView\|RetroSidebar\|office-view/"
grep -r "src/api\.ts" docs/ --include="*.md"
grep -r "server/index\.ts" docs/ --include="*.md"
```

Expected: No matches (stale references fully removed).

- [ ] **Step 2: Run lint to confirm no formatting issues**

```bash
pnpm run format:check
```

- [ ] **Step 3: Final commit if any fixes needed**

```bash
git add -A
git commit -m "docs: fix remaining cross-references from audit cleanup"
```
