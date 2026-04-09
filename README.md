<p align="center">
  <img src="public/assets/octooffice-logo.png" width="80" alt="OctoOffice" />
</p>

<h1 align="center">OctoOffice</h1>

<p align="center">
  <strong>Command Your AI Agent OctoOffice from the CEO Desk</strong><br>
  A local-first AI agent orchestrator that runs Claude Code, Codex CLI,<br>
  Gemini CLI, OpenCode, OpenClaw, Copilot, and Antigravity as a virtual software company.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.1-blue" alt="Version" />
  <a href="https://github.com/Chepko932/OctoOffice/actions/workflows/ci.yml"><img src="https://github.com/Chepko932/OctoOffice/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22-brightgreen" alt="Node.js 22+" />
  <img src="https://img.shields.io/badge/license-Apache%202.0-orange" alt="License" />
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey" alt="Platform" />
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#how-it-works">How It Works</a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="#workflow-packs">Workflow Packs</a> &middot;
  <a href="#screenshots">Screenshots</a> &middot;
  <a href="#provider-setup">Providers</a> &middot;
  <a href="#messenger-integration">Messenger</a> &middot;
  <a href="#tech-stack">Tech Stack</a> &middot;
  <a href="#security">Security</a> &middot;
  <a href="docs/releases/v2.0.1.md">Release Notes</a>
</p>

<p align="center">
  <b>English</b>
</p>

<p align="center">
  <img src="docs/hero-banner.svg" alt="OctoOffice — CEO orchestrates departments, agents, and messengers" width="100%" />
</p>

---

## What is OctoOffice?

OctoOffice transforms your AI coding assistants — connected via **CLI**, **OAuth**, or **direct API keys** — into a fully simulated **virtual software company**. You are the CEO. Your AI agents are the employees. Watch them collaborate across departments, hold meetings, deliver tasks, and level up — all visualized through a pixel-art retro office interface.

- **One interface, many AI agents** — Manage Claude Code, Codex CLI, Gemini CLI, OpenCode, OpenClaw, GitHub Copilot, and Antigravity from a single **MissionControl** dashboard
- **Local-first & private** — All data stays on your machine (SQLite), no cloud dependency
- **Visual & intuitive** — Pixel-art office with light/dark themes, animated agents, and real-time terminal output make AI orchestration fun and transparent
- **Real autonomous collaboration** — Agents work in isolated git worktrees, attend meetings, and produce deliverables
- **Declarative workflow packs** — YAML-defined phase DAGs with a visual node editor, phase reset, and connector dispatch

---

<a id="how-it-works"></a>

## How It Works

```
                    ┌──────────────────────────────────────────────────────┐
                    │                    OctoOffice                        │
                    │                                                      │
 ┌───────────┐     │   ┌─────────┐    delegate    ┌──────────────────┐   │
 │  Web UI   │────▶│   │         │ ──────────────▶ │  Team Leaders    │   │
 │  $ Chat   │     │   │   CEO   │                 │  ┌── Planning    │   │
 └───────────┘     │   │         │ ◀── report ──── │  ├── Development │   │
                    │   │ Orchest-│                 │  ├── Design      │   │
 ┌───────────┐     │   │  rator  │    assign       │  ├── QA/QC       │   │
 │ Telegram  │────▶│   │         │ ──────────────▶ │  ├── DevSecOps   │   │
 │ Discord   │     │   └────┬────┘                 │  └── Operations  │   │
 │ Slack     │     │        │                      └────────┬─────────┘   │
 │ WhatsApp  │     │        │ autonomous tick               │             │
 └───────────┘     │        │ (review, create,              ▼             │
                    │        │  reprioritize)        ┌──────────────┐     │
                    │        └─────────────────────▶ │    Agents    │     │
                    │                                │  (CLI / API) │     │
                    │                                └──────────────┘     │
                    └──────────────────────────────────────────────────────┘
```

### CEO Directives (`$` prefix)

Prefix any message with **`$`** to broadcast a **CEO directive** to the entire company:

1. **Broadcast** — The directive is announced to all agents
2. **Delegation** — The Planning team leader receives the task and delegates to the best-fit agent
3. **Cross-department** — Use `@mentions` to involve additional departments (e.g., `$ @design @qa Redesign the login page`)
4. **Execution** — Agents work in isolated git worktrees, produce deliverables, and report back

### CEO Orchestrator (Autonomous Mode)

When enabled in **Settings > General**, the CEO Orchestrator runs on a periodic tick and autonomously:

| Action | Description |
|--------|-------------|
| **Inbox Review** | Scans recent messages (last 10 min) for actionable requests |
| **Task Creation** | Creates tasks from clear requests found in messages |
| **Queue Management** | Reprioritizes tasks when bottlenecks are detected |
| **Review Approval** | Auto-approves completed tasks waiting for review |
| **Reassignment** | Moves tasks between departments if agents are overloaded |

The orchestrator uses your configured API provider and model. It is conservative by design — max 3 decisions per tick, only acts on clear signals.

### CEO Follow-Up Routing

When you submit a **follow-up request** for a task in review (via the Decision Inbox or after a Review Round), the CEO analyzes your request and makes an intelligent routing decision:

| Decision | When | Effect |
|----------|------|--------|
| **Supplement** | Small fix or clarification | Routes to the most appropriate agent — may differ from the original assignee |
| **Pipeline Reset** | Significant rework needed | Resets the workflow pipeline from a specified phase; task re-enters the full pipeline |
| **New Task** | Out of scope for current task | Creates a separate task linked to the original, with its own pipeline |

This replaces the previous behavior where follow-ups always went back to the same agent regardless of content. Requires a configured API provider; falls back to direct supplement when unavailable.

### Direct Agent Chat

Send a message **without** `$` to talk directly to a specific agent. This requires a **session mapping** (messenger channel → agent). The agent responds in the same channel.

---

## Quick Start

### Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| **Node.js** | >= 22 | [nodejs.org](https://nodejs.org/) |
| **pnpm** | latest | `corepack enable` (built into Node.js) |
| **Git** | any | [git-scm.com](https://git-scm.com/) |

### One-Click Setup

| Platform | Command |
|----------|---------|
| **macOS / Linux** | `git clone https://github.com/Chepko932/OctoOffice.git && cd OctoOffice && bash install.sh` |
| **Windows (PowerShell)** | `git clone https://github.com/Chepko932/OctoOffice.git; cd OctoOffice; powershell -ExecutionPolicy Bypass -File .\install.ps1` |

### Start the Server

```bash
pnpm dev          # Development (web :8800, API :8790)
```

Open `http://127.0.0.1:8800` in your browser. Health check: `curl http://127.0.0.1:8790/healthz`

<details>
<summary><b>Manual Setup (if install script was skipped)</b></summary>

```bash
corepack enable
pnpm install
cp .env.example .env
# Generate encryption secret
node -e "const fs=require('fs'),c=require('crypto');const p='.env',t=fs.readFileSync(p,'utf8');fs.writeFileSync(p,t.replace('__CHANGE_ME__',c.randomBytes(32).toString('hex')))"
pnpm setup -- --port 8790
pnpm dev
```

</details>

<details>
<summary><b>Install with AI (paste to your coding agent)</b></summary>

```
Install OctoOffice following the guide at:
https://github.com/Chepko932/OctoOffice
```

The AI will read this README and handle everything automatically.

</details>

### Docker

No local Node.js or pnpm required — just Docker:

```bash
git clone https://github.com/Chepko932/OctoOffice.git && cd OctoOffice
cp .env.example .env   # fill in OAUTH_ENCRYPTION_SECRET + INBOX_WEBHOOK_SECRET

# Production (API + built frontend on :8790)
docker compose --profile prod up --build

# Development (Vite hot-reload on :8800, API on :8790)
docker compose --profile dev up --build
```

All CLI providers (Claude Code, Codex, Gemini, OpenCode, OpenClaw) are pre-installed in the image. SQLite database is persisted to a Docker volume.

---

## Features

### Core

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

### AI Providers

| Feature | Description |
|---------|-------------|
| **Multi-Provider Support** | Claude Code, Codex CLI, Gemini CLI, OpenCode, OpenClaw, Copilot, Antigravity |
| **External API Providers** | Connect to OpenAI, Anthropic, Google, Ollama, OpenRouter, Together, Groq, Cerebras APIs |
| **OAuth Integration** | GitHub & Google OAuth with AES-256-GCM encrypted token storage |

### Workflow Packs

| Feature | Description |
|---------|-------------|
| **Workflow Packs** | Declarative YAML packs with phase DAGs, connector dispatch, input schemas, QA rules, and cost profiles |
| **Platform Architecture** | Three-layer system: Packs (DAG workflow), Connectors (API wrappers), Adapters (CLI normalisation) |
| **Phase Reset** | Reset individual phases or all downstream phases from any point in a running task |
| **Video Production** | 7-phase ComfyUI pipeline: concept → screenplay → image gen → video gen → assembly |
| **Web Research** | Fan-out/fan-in research with parallel crawlers and fact-checking |
| **Design Studio** | Structured UI design with Figma integration, design tokens, and A11y auditing |

### Integrations

| Feature | Description |
|---------|-------------|
| **Messenger Integration** | Telegram, Discord, Slack, WhatsApp, Google Chat, Signal, iMessage — send `$` directives and receive updates |
| **Decision Inbox** | Approve/reject agent decisions directly from messenger (numbered options) |
| **Obsidian Knowledge Base** | Bidirectional sync with local Obsidian vaults for notes, wikilinks, and tags |
| **Skills Library** | 600+ categorized skills with custom skill upload and classroom training |
| **Server Management** | External server registry with health checks, allocation, and queue processing |
| **PowerPoint Export** | Generate presentation slides from reports and meeting minutes |
| **In-App Updates** | Auto-detect new GitHub releases with guided update instructions |

---

## Workflow Packs

Packs are declarative YAML files defining a phase DAG, connector bindings, input schema, cost profile, and QA rules. Each pack lives in `server/packs/built-in/<name>/pack.yaml`. Community packs in `server/packs/community/` override built-in packs by key.

**Execution modes per phase:** `agent` (LLM executes) | `hybrid` (agent + connector guidance) | `server` (connector executes directly, no agent spawned)

Each pack applies a different collaboration topology, naming seed, and workflow bias.

| Pack | Slug | Focus | Departments |
|------|------|-------|-------------|
| **Development** | `DEV` | Default engineering baseline | Planning, Development, Design, QA/QC, DevSecOps, Operations |
| **Design Studio** | `DSN` | UI design, design systems, accessibility | Design Planning, UI Design, Design QA, Handoff Engineering |
| **Report** | `RPT` | Structured report and document production | Editorial Planning, Research Engine, Doc Design, Review Desk |
| **Web Research** | `WEB` | Source collection, citation-first fact validation | Research Strategy, Crawler Team, Fact Check |
| **Novel** | `NOV` | Worldbuilding, narrative flow, tone consistency | Worldbuilding, Narrative Engine, Character Art, Tone QA |
| **Video Pre-Production** | `VID` | ComfyUI-based 7-phase video pipeline | Creative Direction, Visual Production, Visual QA |

Select packs in **Settings > General > Office Workflow Pack**.

---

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

<img src="docs/screenshots/screenshot-workflows.png" alt="Visual Node Editor" width="100%" />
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

---

<a id="provider-setup"></a>

## Provider Setup

OctoOffice supports three provider paths:

- **CLI tools** — Local coding CLIs running tasks through local processes
- **OAuth accounts** — GitHub/Google-backed flows via secure token exchange
- **Direct API keys** — External LLM APIs from **Settings > API** (no CLI needed)

### CLI Providers

| Provider | Install | Auth |
|----------|---------|------|
| [Claude Code](https://docs.anthropic.com/en/docs/claude-code) | `npm i -g @anthropic-ai/claude-code` | `claude` (follow prompts) |
| [Codex CLI](https://github.com/openai/codex) | `npm i -g @openai/codex` | `OPENAI_API_KEY` in `.env` |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | `npm i -g @google/gemini-cli` | OAuth via Settings panel |
| [OpenCode](https://github.com/opencode-ai/opencode) | `npm i -g opencode` | Provider-specific |
| [OpenClaw](https://docs.openclaw.ai/cli) | `npm i -g openclaw` | Profile-based (`--profile`) |

Configure providers and models in **Settings > CLI Tools**.

<details>
<summary><b>OpenClaw Profile-Based Local LLM Setup</b></summary>

OpenClaw supports per-agent profile isolation via `--profile <name>`. Each profile maintains its own config and model under `~/.openclaw-<name>/`.

```bash
# Create a profile pointing to a local vLLM endpoint
openclaw --profile qwen config set agents.defaults.model.primary "vllm/qwen3.5-35b-moe"
openclaw --profile qwen config set tools.elevated.enabled true
```

In the dashboard, set an agent's provider to **OpenClaw** and enter the profile name (e.g., `qwen`).

</details>

---

<a id="messenger-integration"></a>

## Messenger Integration

Configure channels in **Settings > Channel Messages**.

### Channels with built-in receivers (inbound + outbound)

These channels have built-in polling receivers that launch automatically on server start. They support full bidirectional messaging: inbound directives/chat, decision replies, and outbound notifications.

| Channel | Protocol | Requirements |
|---------|----------|-------------|
| **Telegram** | Long-polling (built-in receiver) | Bot token from [@BotFather](https://t.me/BotFather), chat ID |
| **Discord** | Polling (built-in receiver) | Bot token, channel ID |

### Send-only channels (outbound)

These channels support outbound messages (task reports, decision notices, agent replies) but do **not** have built-in inbound receivers. To receive messages from these channels, you need an external webhook relay or bridge that forwards to `/api/inbox`.

| Channel | Transport | Requirements |
|---------|-----------|-------------|
| **Slack** | Bot API (`chat.postMessage`) | Bot token + channel ID |
| **WhatsApp** | Cloud API | Access token, phone number ID |
| **Google Chat** | Webhook | Webhook URL or `key\|token` |
| **Signal** | RPC | Signal RPC base URL |
| **iMessage** | macOS native | macOS runtime only |

All tokens are encrypted at rest (AES-256-GCM via `OAUTH_ENCRYPTION_SECRET`).

### Message Routing

| You send | What happens |
|----------|-------------|
| `$ Build a REST API for users` | **CEO directive** — broadcast to all agents, delegated to Planning → best-fit agent |
| `$ @design @qa Redesign login` | **Targeted directive** — Planning + Design + QA departments all receive the task |
| `Fix the null check in auth.ts` | **Direct agent chat** — routed to the agent mapped to this messenger session |
| `1` or `approve` | **Decision reply** — approves the latest pending decision in this channel |
| `/new` | **Session reset** — clears conversation history with the mapped agent |

### Setup (Telegram Example)

1. Create a bot via [@BotFather](https://t.me/BotFather) and copy the token
2. In OctoOffice, go to **Settings > Channel Messages > Telegram**
3. Paste the bot token
4. Add a **session**: enter the Telegram chat ID and select which agent should receive messages
5. Enable **Receive** — the built-in receiver starts polling automatically
6. Send a test message in Telegram — it should appear in the OctoOffice activity feed

> **Tip:** Send `$ Hello from Telegram` to verify the directive flow end-to-end.

### Decision Inbox via Messenger

When agents need your approval (e.g., review gates, meeting decisions), OctoOffice sends a numbered option list to your messenger channel:

```
📋 Decision Required: Code Review for auth-refactor
1. Approve and merge
2. Request changes
3. Reject

Reply with the option number.
```

Reply with `1`, `approve`, or `승인` — the system handles multi-language responses.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 7, TailwindCSS 4, TypeScript 5.9 |
| **Pixel Art Engine** | Pixi.js 8 |
| **Backend** | Express 5, SQLite (zero-config embedded DB) |
| **Real-time** | WebSocket (ws) |
| **Validation** | Zod 4 |
| **Icons** | Lucide React |
| **Routing** | React Router 7 |
| **Export** | PptxGenJS (PowerPoint generation) |

---

## Project Structure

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
├── public/                     # Static assets (sprites, maps, fonts, octooffice-logo.png)
├── AGENTS.md                   # AI orchestration rules
└── CONTRIBUTING.md             # Branch model & PR guidelines
```

---

## Environment Variables

Copy `.env.example` to `.env`. Key variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `OAUTH_ENCRYPTION_SECRET` | **Yes** | Encrypts OAuth/messenger tokens (AES-256-GCM) |
| `INBOX_WEBHOOK_SECRET` | For `/api/inbox` | Shared secret for webhook flows |
| `PORT` | No | Server port (default: `8790`) |
| `API_AUTH_TOKEN` | Recommended | Bearer token for non-loopback API access |
| `OPENCLAW_CONFIG` | For OpenClaw | Path to `openclaw.json` for gateway discovery |
| `DB_PATH` | No | SQLite path (default: `./octooffice.sqlite`) |

See [`.env.example`](.env.example) for all available variables including OAuth client IDs, auto-update settings, and API provider keys.

---

## Run Modes

```bash
pnpm dev:local     # Development, localhost only (127.0.0.1)
pnpm dev           # Development, network-accessible (0.0.0.0)
pnpm build         # Production build
pnpm start         # Production server
```

### Docker

```bash
docker compose --profile prod up --build    # Production (:8790)
docker compose --profile dev up --build     # Development (:8800 + :8790)
```

### CI Pipeline

On every PR, [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs: Unicode guard → install → format check → lint → OpenAPI validation → type check → build → unit tests (with coverage) → Playwright E2E.

```bash
# Local pre-PR check
pnpm format:check && pnpm lint && pnpm build && pnpm test:ci
```

---

## Security

- **Local-first** — All data in SQLite, no external cloud services
- **Encrypted tokens** — OAuth and messenger tokens encrypted at rest (AES-256-GCM)
- **Localhost by default** — Dev server binds to `127.0.0.1`
- **No secrets in repo** — `.gitignore` blocks `.env`, `*.pem`, `*.key`, etc.
- **Preflight checks** — `pnpm run preflight:public` scans for leaked secrets

Security policy: [`SECURITY.md`](SECURITY.md) | API docs: [`docs/api.md`](docs/api.md) | OpenAPI spec: [`docs/openapi.json`](docs/openapi.json)

---

## Contributing

1. Fork the repository
2. Create a feature branch from `dev` (`git checkout -b feature/amazing-feature`)
3. Run checks: `pnpm format:check && pnpm lint && pnpm build && pnpm test:ci`
4. Open a Pull Request to `dev`

Full policy: [`CONTRIBUTING.md`](CONTRIBUTING.md)

---

## License

[Apache 2.0](LICENSE) — Free for personal and commercial use.

---

<div align="center">

**Built with pixels and passion.**

_OctoOffice — Where AI agents come to work._

</div>
