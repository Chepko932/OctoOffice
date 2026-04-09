# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

OctoOffice (v2.0.1) is a local-first AI agent office simulator that orchestrates CLI providers (Claude Code, Codex CLI, Gemini CLI, OpenCode, OpenClaw, GitHub Copilot, Antigravity) as autonomous agents within a virtual company structure. It features a pixel-art retro office UI (Pixi.js) with an Express backend and SQLite database.

## Tech Stack

| Layer           | Technology                                 |
| --------------- | ------------------------------------------ |
| Frontend        | React 19, Vite 7, TailwindCSS 4, Pixi.js 8 |
| Backend         | Node.js 22+, Express 5, SQLite             |
| Language        | TypeScript 5.9 (strict)                    |
| Package Manager | pnpm 10                                    |
| Testing         | Vitest (unit), Playwright (E2E)            |
| Linting         | ESLint 9 + TypeScript ESLint, Prettier     |
| Validation      | Zod 4                                      |
| Real-time       | WebSocket (ws)                             |

## Essential Commands

```bash
# Development
pnpm install              # Install dependencies
pnpm setup                # First-time setup (creates .env, seeds DB, injects AGENTS.md rules)
pnpm dev                  # Start dev servers (web :8800, API :8790, binds 0.0.0.0)
pnpm dev:local            # Same but binds 127.0.0.1 only
pnpm dev:e2e              # Dev servers with isolated E2E database

# Quality
pnpm lint                 # ESLint check
pnpm lint:fix             # ESLint auto-fix
pnpm format               # Prettier format
pnpm format:check         # Check formatting
pnpm exec tsc --noEmit    # Type check

# Testing
pnpm test                 # All unit tests (frontend + backend)
pnpm test:web             # Frontend unit tests only
pnpm test:api             # Backend unit tests only
pnpm test:e2e             # Playwright E2E tests

# Run a single test file
pnpm test:web -- src/path/to/file.test.ts
pnpm test:api -- server/path/to/file.test.ts
pnpm test:e2e -- tests/e2e/specific.spec.ts

# Build & Production
pnpm build                # Build frontend + backend (tsc -b && vite build)
pnpm start                # Start production server

# API Contract
pnpm run openapi:check    # Validate OpenAPI contract
pnpm run openapi:sync     # Generate/sync OpenAPI spec

# Docker
docker compose --profile prod up --build    # Production (API + frontend on :8790)
docker compose --profile dev up --build     # Development (Vite :8800, API :8790)
```

## Project Structure

```
OctoOffice/
├── server/                     # Express backend
│   ├── packs/                  # Declarative workflow pack system
│   │   ├── built-in/          # Shipped packs (development, video-preprod, web-research, …)
│   │   │   └── <pack>/        # pack.yaml + guidance/<phase>.<lang>.md
│   │   ├── community/         # Drop-in community packs (override built-in by key)
│   │   ├── pack-loader.ts     # YAML loader + guidance cache
│   │   ├── pack-registry.ts   # Runtime registry (get / list / listEnabled)
│   │   └── pack-schema.ts     # Zod schemas for pack.yaml
│   ├── connectors/             # Capability-routed service connectors
│   │   ├── built-in/          # comfyui/, web-search/
│   │   ├── connector-interface.ts  # Connector + ConnectorExecuteResult types
│   │   └── registry.ts        # ConnectorRegistry
│   ├── adapters/               # Typed CLI/HTTP provider adapters
│   │   ├── claude.ts, codex.ts, gemini.ts, openclaw.ts, opencode.ts, …
│   │   ├── adapter-interface.ts    # CliAdapter / HttpAdapter / ProviderAdapter
│   │   └── index.ts / registry.ts # createAdapterRegistry()
│   ├── modules/
│   │   ├── workflow/           # Agent orchestration, task execution
│   │   │   ├── comfyui/       # ComfyUI HTTP connector (legacy path, still used)
│   │   │   ├── orchestration/ # graph-runner, graph-builder, run-complete-*
│   │   │   ├── packs/         # Legacy definitions.ts + bridge functions
│   │   │   └── tts/           # TTS connector interface (stub)
│   │   ├── routes/             # API handlers (collab/, core/, ops/, docs/)
│   │   ├── lifecycle/          # Server lifecycle hooks
│   │   └── bootstrap/          # DB schema, migrations, security audit
│   ├── config/                 # Runtime configuration
│   ├── db/                     # SQLite utilities
│   ├── oauth/                  # OAuth provider handling
│   ├── gateway/                # API gateway/proxy
│   ├── ws/                     # WebSocket management
│   ├── security/               # Auth, CORS, origin validation
│   ├── messenger/              # Chat infrastructure
│   ├── types/                  # Backend type definitions
│   ├── test/                   # Backend tests
│   └── server-main.ts          # Express app entry point
│
├── src/                        # React frontend
│   ├── components/             # Feature-based components (25+)
│   │   ├── mission-control/    # Home view: 3-column layout (agents, office+kanban+metrics)
│   │   ├── office-view/        # Pixel-art office (Pixi.js)
│   │   ├── github-import/      # GitHub OAuth UI
│   │   ├── pack-editor/        # Visual node editor (React Flow)
│   │   ├── skills-library/     # Skill management
│   │   └── chat/               # Chat interface
│   ├── app/                    # App-level logic
│   ├── api/                    # Frontend API client
│   ├── hooks/                  # Custom React hooks
│   ├── types/                  # Frontend type definitions
│   └── styles/                 # CSS/Tailwind
│
├── tools/                      # Integration tools
│   ├── playwright-mcp/         # Browser testing integration
│   ├── design-workflow/        # Design agent tools
│   ├── ppt_team_agent/         # PowerPoint generation (Remotion + PPTXGenJS)
│   └── taste-skill/            # Skill learning framework
│
├── docs/                       # Documentation
│   ├── architecture/           # System architecture maps
│   ├── integrations/           # Obsidian, browser testing, design workflow
│   ├── plans/                  # Feature planning
│   └── releases/               # Release notes
│
├── scripts/                    # Automation & QA scripts
├── tests/                      # E2E tests (Playwright)
├── public/                     # Static assets (sprites, SVG, fonts)
├── AGENTS.md                   # AI orchestration rules (19KB)
└── CONTRIBUTING.md             # Branch model & PR guidelines
```

## Code Conventions

### Naming

- **Files:** kebab-case (`server-main.ts`, `api-providers.ts`)
- **Types/Classes:** PascalCase
- **Functions/Variables:** camelCase
- **DB Tables:** snake_case (`oauth_credentials`, `task_logs`)
- **API Routes:** kebab-case path segments

### Formatting (Prettier)

- Print width: 120
- Double quotes, semicolons, trailing commas (all)

### TypeScript

- Strict mode enabled throughout
- No `any` in critical paths (especially `api/` and `config/`)
- Zod for runtime validation
- Shared types in `server/types/` and `src/types/`

### Frontend Patterns

- Feature-based component organization (not type-based)
- Custom hooks for state: `useWebSocket`, `usePolling`, `useRealtimeSync`
- TailwindCSS v4 with CSS custom properties for theming (`--bg-base`, `--accent`, `--border`, etc.)
- Dark theme: near-black base (#0d0d0f) + emerald accent (#34D399)
- Light theme: #fafafa base + darker emerald (#10B981)
- Typography: `Press Start 2P` (pixel headers), `JetBrains Mono` (body/data)
- Pixel-perfect rendering: `image-rendering: pixelated` for sprites

### Backend Patterns

- Modular routing split by domain: `collab/`, `core/`, `ops/`, `docs/`
- Transaction-based SQLite operations with busy retry
- Message idempotency for reliability
- Deferred runtime proxy for circular dependency resolution
- Security audit logging for sensitive operations

## CI Pipeline

Defined in `.github/workflows/ci.yml`. Runs on PRs and pushes to main:

1. Security check (hidden/bidi Unicode guard)
2. `pnpm install --frozen-lockfile`
3. `prettier --check`
4. `eslint`
5. OpenAPI contract validation
6. `tsc --noEmit`
7. `vite build` + `tsc -b`
8. Unit tests with coverage (web + API)
9. Playwright E2E tests

## Branch Model

- `main` — stable release (protected, maintainers only)
- `dev` — integration branch (PR-only)
- `feature/*`, `fix/*`, `docs/*`, `chore/*` — working branches
- `hotfix/*` — emergency fixes (merge to main, then back-merge to dev)
- Squash-and-merge preferred for clean history

### Branch Cleanup After Merge

After a PR is merged, ask the user whether the branch should be deleted (local + remote). Do not delete automatically — always ask first. If the user confirms, delete both the local branch and the corresponding remote branch.

## Architecture Notes

### Platform Architecture (Packs, Connectors, Adapters)

The system is built on three declarative layers introduced in the platform architecture refactor:

**1. Workflow Packs (`server/packs/`)**

Packs are declarative YAML files that describe a workflow: its phases, dependencies, capability bindings, input schema, cost profile, and QA rules. The pack loader reads them at startup and populates a `PackRegistry`.

- Each pack lives in `server/packs/built-in/<name>/pack.yaml` (or `community/` to override)
- Phases form a DAG validated by `graph-builder.ts` (refs, acyclicity, topo sort)
- Per-phase guidance lives in `guidance/<phase-id>.<lang>.md` alongside pack.yaml
- `pack-schema.ts` exports Zod schemas for all pack.yaml fields

**2. Connectors (`server/connectors/`)**

Connectors are API wrappers for external services. They expose named capabilities (e.g. `text2img`, `web_search`) that pack phases can invoke without requiring an LLM agent. Connectors are registered at server startup in `server-main.ts` and auto-bound from settings (e.g. `comfyui_server_url`).

- Implement the `Connector` interface (`connector-interface.ts`)
- Register instances in `ConnectorRegistry` (`registry.ts`)
- Built-in connectors: `comfyui/` (text2img, img2video), `web-search/`
- Settings UI configures connector endpoints; CRUD routes at `/api/ops/connectors`

**Phase execution modes** (`capability_mode` in pack.yaml):

| Mode              | Behavior                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `agent` (default) | Agent executes the phase, no connector involved                                          |
| `hybrid`          | Agent executes, but receives connector guidance (URL, params) in prompt                  |
| `server`          | Connector executes directly — no agent spawned, input read from previous phase artifacts |

When a phase has `capability_mode: server`, the graph-runner calls `executeConnectorPhase()` which reads input artifacts, invokes the connector API, saves outputs, and advances the graph automatically.

**3. Provider Adapters (`server/adapters/`)**

Adapters normalise the spawn/invocation API for each CLI or HTTP provider. They replace the old `buildAgentArgs` switch-case with typed, testable classes.

- Implement `CliAdapter` or `HttpAdapter` from `adapter-interface.ts`
- Register via `createAdapterRegistry()` in `server/adapters/index.ts`
- Current adapters: `claude`, `codex`, `gemini`, `openclaw`, `opencode`, `copilot`, `antigravity`

**Graph Runner (`server/modules/workflow/orchestration/graph-runner.ts`)**

The graph-runner drives pack execution: seeds subtasks from the phase DAG, advances phases when predecessors complete, invokes connectors for `server`-mode capability phases, and calls run-complete handlers for agent phases. All phase advancement is transaction-safe.

**Phase reset API** (`server/modules/routes/core/tasks/phase-approval.ts`):

- `POST /api/core/tasks/:taskId/phases/:phaseId/reset` — Reset a single phase to `pending`
- `POST /api/core/tasks/:taskId/phases/reset-from/:phaseId` — Reset phase + all downstream (uses graph BFS, not creation order)
- Both endpoints stop any active agent process before mutating state to prevent race conditions

### CEO Follow-Up Routing

When a follow-up request is submitted via the Decision Inbox or after a Review Round, the system uses an LLM-based CEO routing call (`routeFollowUpViaCeo` in `server/modules/workflow/orchestration/ceo-followup-router.ts`) to determine how to handle the request. The CEO analyzes the follow-up text against the task context (title, department, assigned agent, pipeline phases, review history) and available agents, then makes one of three routing decisions:

| Decision         | When                          | Effect                                                                                     |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `supplement`     | Small fix or clarification    | Starts supplement round with the most appropriate agent (may differ from current assignee) |
| `pipeline_reset` | Significant rework needed     | Resets pipeline phases from a specified phase onward; task re-enters the pipeline          |
| `new_task`       | Out of scope for current task | Creates a new first-class project task (no `source_task_id`, visible in all project flows) |

**Fallback:** If no API provider is configured or the LLM call fails, the system falls back to the original behavior (same agent, direct supplement round).

**Key files:**

- `server/modules/workflow/orchestration/ceo-followup-router.ts` — context collection, LLM call, response parsing
- `server/modules/workflow/orchestration/llm-call.ts` — shared LLM utilities (also used by CEO Orchestrator)
- `server/modules/routes/ops/messages/decision-inbox-routes.ts` — `openSupplementRound()` integration

**How to add a new workflow pack:**

1. Create `server/packs/community/<your-pack>/pack.yaml` (use an existing built-in as a template)
2. Add `guidance/<phase-id>.en.md` files for each phase (other languages optional)
3. Add a `ui:` section to `pack.yaml` for automatic UI registration (labels, departments, room themes, staff cycle, avatar pools). Without `ui:`, the pack loads but won't appear in the dashboard selector or settings dropdown with proper metadata.
4. Add `default_workspace` to the `staff:` section (e.g. `default_workspace: "workspaces/my-pack"`) — tasks created with this pack auto-get a project path under this directory. Without it, the generic `workspaces/` fallback is used.
5. Restart the server — the pack loader picks it up, and the `/api/ops/workflow-packs/registry` endpoint serves it to the frontend automatically
6. The new pack appears in the UI with its own agents, departments, and room themes — zero code changes required

**How to add a new connector:**

1. Create `server/connectors/built-in/<name>/connector.ts` implementing `Connector`
2. Import and register it in `server/server-main.ts` (`connectorRegistry.registerConnector(...)`)
3. Add auto-binding logic in `server-main.ts` (read URL from settings, call `connectorRegistry.setBinding(...)`)
4. Reference the capability in a pack phase via `capability: <capability-name>` and set `capability_mode: server` for auto-dispatch or `hybrid` for agent-assisted

**How to add a new CLI provider:**

1. Create `server/adapters/<provider>.ts` implementing `CliAdapter`
2. Export it from `server/adapters/index.ts` and add it to `createAdapterRegistry()`
3. The provider key becomes usable in the `cli_provider` agent column

### Node Type System

Node types are reusable workflow building blocks dispatched by the graph-runner. Unlike agent phases, they run server-side TypeScript logic with defined inputs, outputs, and configuration.

**Directory:** `server/node-types/`

- `node-type-interface.ts` — `NodeTypeDefinition`, `NodeExecuteContext`, `NodeExecuteResult`
- `node-type-registry.ts` — `NodeTypeRegistry` (register/get/list)
- `node-type-loader.ts` — auto-scans `built-in/` and `community/` at startup
- `built-in/` — echo, comfyui-generate, planning-meeting, cross-dept
- `community/` — user-created nodes (override built-in by key)

**Built-in node types:**

| Key                | Category      | Description                                 |
| ------------------ | ------------- | ------------------------------------------- |
| `echo`             | control       | Pass-through for testing                    |
| `comfyui_generate` | connector     | Generate images/video/speech via ComfyUI    |
| `planning_meeting` | collaboration | Structured plan with department assignments |
| `cross_dept`       | collaboration | Route plan items to departments             |

**Pack YAML usage:**

```yaml
- id: planning
  node_type: planning_meeting
  node_config:
    max_items: 6
    require_approval: true
  inputs:
    - name: task_brief
      from: input.description
  outputs:
    - name: plan
      type: json
      path: output/planning/plan.json
```

**Graph-runner dispatch:** Phases with `node_type` are auto-dispatched without spawning an agent. The runner resolves config (schema defaults + `node_config`), resolves inputs via artifact-bridge, calls `execute()`, persists outputs, and advances downstream phases.

**Feedback loop:** When a node returns `awaiting_approval`, outputs are persisted to disk (so the UI can display them), and a notification is sent to configured messenger channels (Telegram etc.). Users can approve by replying `"approve <phaseId>"` or via the Dashboard Decision Panel.

**API:** `GET /api/ops/node-types` returns all registered types for the Graph Editor palette.

**Documentation:** `docs/node-types/` — README, per-node pages, system flow diagrams.

### Agent Organization

CEO oversees 7 departments: Planning, Development, Design, QA/QC, DevSecOps, Operations, Knowledge. Each has a team leader + sub-agents with assigned CLI providers.

### Key Orchestration Rules (see AGENTS.md)

- `$` prefix — CEO directive broadcast to all agents
- `#` prefix — post task to board without direct execution
- Always match user's language (KO/EN/JA/ZH/DE)
- Never guess project paths; ask the user
- Agents prepare commits; require user approval before merge

### Visual Node Editor

The TaskBoard includes a visual node editor for workflow packs, toggled via the "Graph" button. Built with React Flow (`@xyflow/react`) and dagre auto-layout.

**Four modes** (toggled via segmented control in TaskBoard header):

- **Visualizer** — Read-only graph of any pack's phase DAG
- **Monitor** — Live execution status overlay (maps `subtask_update` WS events to phase states)
- **Editor** — Visual editing: drag-to-connect ports, PropertyPanel, YAML preview + save
- **Builder** — Create new packs: node palette, guidance editor with language tabs

**Node type support:** The NodePalette fetches registered node types from `/api/ops/node-types` and groups them by category alongside template buttons. The PropertyPanel renders `configSchema` fields dynamically when a node type is selected. PhaseNode shows a puzzle-piece icon and colored tag for node type phases.

**Key files:** `src/components/pack-editor/` (GraphCanvas, PhaseNode, FanOutGroup, ArtifactEdge, PropertyPanel, PreviewPanel, GuidanceEditor, NodePalette)

**API endpoints:**

- `GET/PUT /api/ops/workflow-packs/:key/definition` — Full pack definition (read/write)
- `GET/PUT /api/ops/workflow-packs/:key/positions` — Node positions persistence
- `GET/PUT /api/ops/workflow-packs/:key/guidance/:phaseId/:lang` — Guidance markdown CRUD
- `POST /api/ops/workflow-packs/validate` — Dry-run validation
- `POST /api/ops/workflow-packs/create` — Create new community pack
- `DELETE /api/ops/workflow-packs/:key` — Delete community pack

**Design spec:** `docs/superpowers/specs/2026-03-20-visual-node-editor-design.md`

### Navigation

Desktop (≥1024px) uses `OctoOfficeTopBar` (46px unified top bar) with 9 tabs: Office, Tasks, Workflows, Ops, Roster, Library, Projects, Schedules, Settings. Mobile (<1024px) uses `MobileHeader` (56px) + `MobileBottomTabBar` (5 tabs: Office, Tasks, Chat, Ops, More). The "More" tab opens a bottom sheet with: Roster, Library, Projects, Schedules, Settings. The "Office" tab is the home/landing view.

### Mobile Architecture (Phase 1)

Mobile responsiveness uses separate `Mobile*` components in `src/components/mobile/`, switched via a central `useMobile()` hook (`src/hooks/useMobile.ts`) at the `max-width: 1023px` breakpoint (aligns with Tailwind `lg:`).

**Key mobile components:**

| Component              | File                                             | Replaces                             |
| ---------------------- | ------------------------------------------------ | ------------------------------------ |
| `useMobile()`          | `src/hooks/useMobile.ts`                         | Central hook, `matchMedia <= 1023px` |
| `MobileBottomTabBar`   | `src/components/mobile/MobileBottomTabBar.tsx`   | Old 9-item grid nav in AppMainLayout |
| `MobileBottomSheet`    | `src/components/mobile/MobileBottomSheet.tsx`    | Centered modals on mobile            |
| `MobileMissionControl` | `src/components/mobile/MobileMissionControl.tsx` | Desktop 3-column MissionControl      |
| `MobileTaskBoard`      | `src/components/mobile/MobileTaskBoard.tsx`      | Desktop Kanban columns               |
| `MobileChatPanel`      | `src/components/mobile/MobileChatPanel.tsx`      | Desktop ChatPanel sidebar            |
| `MobileTerminalPanel`  | `src/components/mobile/MobileTerminalPanel.tsx`  | Desktop TerminalPanel overlay        |
| `MobileProjectsView`   | `src/components/mobile/MobileProjectsView.tsx`   | Desktop sidebar+editor split         |

**Switch pattern** in parent components:

```tsx
const { isMobile } = useMobile();
if (isMobile) return <MobileVersion {...props} />;
// ... desktop code
```

**Mobile-specific behaviors:**

- All touch targets minimum 44px
- Modals render as bottom sheets (slide up, drag handle, max 85dvh)
- MiniKanban renders as vertical collapsible sections (not horizontal columns)
- MetricsStrip uses stacked 2-column grid
- Pack Editor blocked on mobile with "Desktop verfügbar" message
- Office canvas supports pinch-to-zoom and has a collapse toggle
- `100dvh` used for viewport height (accounts for mobile browser URL bar)
- Safe area insets respected for iPhone home indicator

**Design spec:** `docs/superpowers/specs/2026-04-08-mobile-responsiveness-design.md`

### Office View (Home Tab)

The Office tab renders `MissionControl` (`src/components/mission-control/MissionControl.tsx`) — a 3-column layout:

- **Left (270px):** `AgentSidebarPanel` — scrollable agent cards with sprite avatars and token usage bars
- **Center (flex):** Embedded `RetroOfficeView` Pixi.js canvas (expandable to fullscreen via "↗ Expand") + `MiniKanban` (5-column compact board) + `MetricsStrip` (token donut, stats)
- **Right (384px, collapsible):** Real `ChatPanel` with all modes (task/announcement/report/directive)

`RetroOfficeView` (`src/components/RetroOfficeView.tsx`) renders a Tiled map (`public/office_map.json`) with Pixi.js. Agent positioning uses named point objects in the map's object layer (32×20 tiles, 32px/tile). Seat naming: `Office{N}_seat{M}`, `Breakroom_seat{N}`, `Meeting_seat{N}`. Clicking a department area opens `DepartmentDetail` overlay.

### Built-in Workflow Packs

Each pack is defined in `server/packs/built-in/<name>/pack.yaml` with phase guidance in `guidance/`. Read the pack.yaml for phase details, dependencies, and capability bindings.

| Pack             | Key                   | Phases               | Notable Features                                                  |
| ---------------- | --------------------- | -------------------- | ----------------------------------------------------------------- |
| Video Production | `video_preprod`       | 7 (concept→assembly) | ComfyUI connector (`text2img`, `img2video`), TTS stub             |
| Web Research     | `web_research_report` | 5 (plan→report)      | Fan-out/fan-in crawlers, depth-configurable (quick/standard/deep) |
| Design Studio    | `design_studio`       | 6                    | Figma integration, a11y auditing, design token extraction         |
| Development      | `development`         | varies               | Standard dev workflow                                             |

### Knowledge Base (Obsidian)

Bidirectional sync with Obsidian vault. Before task execution, vault files are copied into agent worktree (`.octooffice/docs/<provider-id>/`); after execution, changes sync back. Routes in `server/modules/routes/docs/`, frontend in `src/components/settings/KnowledgeSettingsTab.tsx`.

### OpenClaw CLI Provider

`openclaw` adapter supports per-agent profile isolation via `--profile <name>` (isolated state at `~/.openclaw-<name>/`). Unlike other providers, uses `--message` flag instead of stdin. See `server/adapters/openclaw.ts` for adapter implementation and `server/modules/workflow/agents/cli-runtime.ts` for spawn logic.

### MCP (Model Context Protocol) Integration

OctoOffice acts as an MCP client, connecting to external MCP servers and exposing their tools to all agents. Supports `stdio` and `sse` transports. Discovered tools auto-register as capabilities in `ConnectorRegistry` and appear in agent prompts. Implementation in `server/connectors/built-in/mcp/` (connector, manager, config). Routes at `/api/ops/mcp-servers`.

### Database

SQLite at `./octooffice.sqlite`. Key tables: `agents`, `tasks`, `subtasks`, `departments`, `messages`, `oauth_credentials`, `settings`, `api_providers`, `task_logs`, `docs_providers`, `docs_provider_bindings`, `comfyui_workflows`.

Schema managed via `server/modules/bootstrap/schema/` with migration system.

### Environment

Copy `.env.example` to `.env`. Required: `OAUTH_ENCRYPTION_SECRET`, `INBOX_WEBHOOK_SECRET`. See `.env.example` for full list of OAuth and API provider keys.

### Remote Access (Password Protection)

Remote access (e.g., via Tailscale) is disabled by default. To enable it, set a password in **Settings > General > Remote Access**. The password is stored as a scrypt hash in the `settings` table (`access_password_hash` key).

When configured, remote clients see a fullscreen login page. After login, a 7-day session token is stored as an HttpOnly cookie. Localhost access remains password-free.

**Key files:**

- `server/security/password.ts` — scrypt hashing, remote session CRUD
- `server/security/auth.ts` — login/logout/status endpoints, extended `isAuthenticated`
- `src/pages/LoginPage.tsx` — fullscreen login UI
- `src/App.tsx` — auth gate (checks `/api/auth/status` at startup)

**Endpoints:**

- `GET /api/auth/status` (public) — `{ passwordConfigured, authenticated, isRemote }`
- `POST /api/auth/login` (public) — validates password, creates session
- `POST /api/auth/logout` — invalidates session
- `PUT /api/auth/password` — set or change password
- `DELETE /api/auth/password` — remove password (invalidates all remote sessions)

## Common Pitfalls

- The frontend dev server proxies API requests to `:8790` — both must be running (`pnpm dev` handles this)
- `nodemon` watches `server/` — editing multiple server files in quick succession triggers restart loops; batch server-side changes when possible
- SQLite busy errors can occur under contention; the codebase uses pragma-based retry logic
- OAuth tokens are encrypted at rest; `OAUTH_ENCRYPTION_SECRET` must be set
- Pixi.js is chunked separately in the Vite build for bundle optimization
- CSS is split across `src/styles/index.part*.css` files — check which part file owns a selector before editing
- Docker: `HOST` must be `0.0.0.0` inside containers (server defaults to `127.0.0.1`); compose.yaml sets this automatically
- Docker: `tsx` is a devDependency but required at runtime (`pnpm start` uses it); the production image copies full node_modules, not `--prod` only
