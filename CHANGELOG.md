# Changelog

All notable changes to OctoOffice will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.5.2] - 2026-05-07

See the [detailed release notes](docs/releases/v2.5.2.md) for the complete write-up.

### Fixed

- Replaced remaining `pnpm setup` references with `pnpm run setup` across
  CHANGELOG, release notes, AGENTS templates, setup scripts, and runtime
  routes (`setup-status`, OpenClaw `agent_upgrade_required` payload). The
  bare `pnpm setup` command is reserved by pnpm itself for installing pnpm
  and would not run the project setup script.
- `scripts/setup-wizard.mjs` no longer hangs when stdin is non-interactive
  (piped, redirected, or absent — common in CI, Docker provisioning, and
  AI-coding-agent driven installs). When `process.stdin.isTTY` is false or
  the new `--yes` / `-y` flag is passed, the wizard accepts all defaults
  without prompting. `bash install.sh --yes` is the recommended shorthand.

### Docs

- Simplified `docs/how-it-works.svg` to a single linear pipeline diagram.

## [2.5.1] - 2026-04-28

See the [detailed release notes](docs/releases/v2.5.1.md) for the complete write-up.

### Added

- Mobile agent picker in the Chat Panel — switch the active agent without leaving
  the conversation view.

### Security

- Dependency security patches via pnpm overrides: `@xmldom/xmldom >=0.8.13`,
  `hono >=4.12.14`, `@hono/node-server >=1.19.13`, `postcss >=8.5.10`.
- Auth hardening, data validation, WebSocket safety, and API shape consistency
  (deep audit follow-up).

### Changed

- Release polish: community health files (`CODE_OF_CONDUCT.md`, `CHANGELOG.md`),
  `package.json` metadata (`description`, `repository`, `homepage`, `bugs`,
  `keywords`, `author`), README troubleshooting section, CONTRIBUTING branch
  model sync.
- Reports now always produce a markdown deliverable; the presentation output
  format, its design-checkpoint workflow, and the upstream `tools/ppt_team_agent`
  submodule have been removed.
- `templates/AGENTS-octooffice.md` restored so `pnpm run setup` works on a fresh
  clone (was missing from the shipped tree).
- Personal identifiers in UI placeholders and test fixtures replaced with
  neutral RFC 5737 documentation values.

### Fixed

- `pnpm build` regression from the dormant-code cleanup (unused binding in
  `server/modules/workflow/orchestration.ts`).
- Auth noise, New Pack dialog race condition, `branches` endpoint, and CSRF
  token race on realtime-updates session restore.
- E2E test suite: pack-selector contamination, department ID casing, settings
  language selector, SetupWizard overlay, and WebSocket UI test flakiness.
- Mobile UI polish: header, bottom sheet, tab bar typography, Projects view,
  Mission Control tabs, and Terminal panel header.

## [2.5.0] - 2026-04-21

Full rebrand release with a new visual identity, redesigned home layout, unified
navigation, live activity panel, and safer autonomous scheduling. See the
[detailed release notes](docs/releases/v2.5.0.md) for the complete write-up.

### Added

- `MissionControl` 3-column Office home layout: `AgentSidebarPanel` (left),
  embedded `RetroOfficeView` + `MiniKanban` + `MetricsStrip` (center), and
  collapsible `ChatPanel` (right).
- `LiveTaskView` panel streaming agent activity, CLI output, and phase state
  via existing `cli_output` / `subtask_update` WebSocket events.
- Phase selection UI in task creation: pick a starting phase for pack-based
  tasks (`POST /api/core/tasks` now accepts optional `startPhaseId`).
- `OctoOfficeTopBar` — unified 46px top-bar navigation (Office, Tasks, Ops,
  Roster, Library, Projects, Settings) with theme toggle, clock, and action
  buttons.
- New pixel-art logo at `public/assets/octooffice-logo.svg`.

### Changed

- Rebranded the application to OctoOffice with a new dark palette
  (`#0d0d0f` base + `#34D399` emerald accent) and light palette
  (`#fafafa` base + `#10B981` emerald accent).
- Typography standardised on `Press Start 2P` for pixel headers and
  `JetBrains Mono` for body and data readouts.
- CSS custom properties (`--bg-base`, `--accent`, `--border`) are now the
  canonical colour tokens across all components.
- `RetroSidebar` and `RetroHeader` replaced by the unified `OctoOfficeTopBar`.
- `TerminalPanel` restyled with the new palette and pinned below the top
  bar via `--topbar-height`.
- Pack-to-department mapping is now owned by each pack's `departments:`
  YAML section; runtime department sync reads from there at hydration.
- Web research pack: removed the unused analysis department.
- Graph editor: more reliable drag-to-connect ports, improved node layout
  and label rendering, refined Editor/Builder modes, and a more accurate
  YAML preview panel.
- Autonomous CEO scheduler now skips tasks with subtasks in
  `awaiting_approval` state to prevent automation past approval gates
  (manual execution is unaffected).
- Seed agents renamed to German names for German-locale deployments.

### Fixed

- Pipeline subtasks reset on hard failure, enabling clean retry without
  manual intervention.
- Build errors and workflow view layout issues (#23).
- Security and UX issues surfaced during code review (#24).

### Removed

- Design mockup images and legacy pre-rebrand branding assets.

[Unreleased]: https://github.com/Chepko932/OctoOffice/compare/v2.5.2...HEAD
[2.5.2]: https://github.com/Chepko932/OctoOffice/compare/v2.5.1...v2.5.2
[2.5.1]: https://github.com/Chepko932/OctoOffice/compare/v2.5.0...v2.5.1
[2.5.0]: https://github.com/Chepko932/OctoOffice/releases/tag/v2.5.0
