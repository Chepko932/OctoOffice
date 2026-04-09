# Setup & Onboarding UX Redesign

**Date:** 2026-04-03
**Status:** Draft
**Scope:** CLI setup flow, frontend first-run wizard, health-check system

## Problem

The current setup experience has several issues:

1. **Script naming:** `openclaw-setup.sh` is misleadingly named — OpenClaw is one of 7 CLI providers, not the core product
2. **Duplicated logic:** Secret generation exists in both `openclaw-setup.sh` and `auto-apply-v1.0.5.mjs`
3. **No interactive guidance:** Setup runs silently with zero user input, using opaque defaults
4. **No frontend onboarding:** Users land in a 12-tab Settings panel with no orientation
5. **No health feedback:** No indication whether setup succeeded or what's misconfigured — CLI and frontend are both silent
6. **Silent failures:** Secret generation, AGENTS.md injection, and DB seeding can fail without any error surfacing

## Target Users

The redesign targets three user types with progressive complexity:

- **Solo developer** — familiar with CLI, wants to get started quickly
- **Team member** — following instructions, needs moderate guidance
- **Non-technical user** — e.g. project manager, minimal CLI experience

## Design

### 1. Script Consolidation & Renaming

**Renames:**

| Before | After |
|--------|-------|
| `scripts/openclaw-setup.sh` | `scripts/setup.sh` |
| `scripts/openclaw-setup.ps1` | `scripts/setup.ps1` |

`install.sh` remains as a thin wrapper — its content changes from `exec bash scripts/openclaw-setup.sh "$@"` to `exec bash scripts/setup.sh "$@"`.

**New files:**

- `scripts/setup-wizard.mjs` — interactive CLI wizard (Node.js, `readline`, zero dependencies)
- `scripts/lib/env-utils.mjs` — shared module for .env read/write and secret generation

**Refactored files:**

- `scripts/setup.mjs` — AGENTS.md injection logic stays, but is imported as a function by the wizard instead of running as a standalone `pnpm setup` script. The `pnpm setup` command remains as a backwards-compatible alias.
- `scripts/auto-apply-v1.0.5.mjs` — secret generation replaced with import from `env-utils.mjs`. Migration marker is set only after successful migration, not before.

**Flow after consolidation:**

```
install.sh → setup.sh (bash: node-check, pnpm install)
                → setup-wizard.mjs (node: interactive wizard)
                    → env-utils.mjs (shared: .env + secrets)
                    → setup.mjs logic (AGENTS.md injection)
                    → validation + summary
```

### 2. CLI Setup Wizard (`setup-wizard.mjs`)

Language: English only. Frontend handles localization.

#### Pre-flight Checks

Run before any interactive prompts. Output format:

```
[OctoOffice] Checking environment...
  ✓ Node.js v22.4.0
  ✓ pnpm 10.2.1
  ✓ Port 8790 available
  ✓ Write permissions OK
  ✗ Port 8800 in use (PID 12345) — frontend dev server will fail
```

Critical failures (write permissions, Node version) abort with a clear message. Warnings (port in use) are shown but setup continues.

#### Interactive Questions

Four questions, asked sequentially:

1. **Company Name** — `What should your company be called? (Office Zero)` — default in parentheses, Enter accepts default
2. **CEO Name** — `What's the CEO's name? (CEO)`
3. **Default CLI Provider** — `Which AI provider should agents use by default?` — numbered list: 1) Claude, 2) Codex, 3) Gemini, 4) OpenClaw, 5) OpenCode, 6) Copilot, 7) Antigravity
4. **Port** — `API port? (8790)` — only asked if not provided via `--port` flag

#### Post-Setup Actions

Automatic, with live feedback per step:

```
[OctoOffice] Setting up...
  ✓ Created .env from template
  ✓ Generated OAUTH_ENCRYPTION_SECRET
  ✓ Generated INBOX_WEBHOOK_SECRET
  ✓ Saved company settings to setup.json
  ✓ Injected AGENTS.md orchestration rules
  ✓ Verified all setup artifacts

Setup complete! Start with: pnpm dev:local
Then open http://localhost:8800 to finish setup in the browser.
```

#### setup.json

The wizard writes user choices to `setup.json` in the project root. The server reads this file on first boot, applies the values to the `settings` table, and deletes the file.

```json
{
  "company_name": "Acme Corp",
  "ceo_name": "Alice",
  "default_provider": "claude",
  "setup_version": "2.0.1",
  "created_at": "2026-04-03T14:30:00Z"
}
```

If `setup.json` does not exist (e.g. user ran `pnpm dev` without the wizard), the server seeds with existing defaults. The file is optional, not a hard dependency.

### 3. Health-Check System

#### Endpoint: `GET /api/ops/setup-status`

```json
{
  "status": "incomplete",
  "checks": {
    "database": { "ok": true },
    "encryption_secret": { "ok": true },
    "webhook_secret": { "ok": true },
    "agents_seeded": { "ok": true, "count": 13 },
    "departments_seeded": { "ok": true, "count": 7 },
    "cli_provider_configured": { "ok": true, "provider": "claude" },
    "api_key_configured": { "ok": false, "detail": "No API provider key set" },
    "oauth_configured": { "ok": false, "detail": "GitHub OAuth not configured" },
    "agents_md_injected": { "ok": true }
  },
  "onboarding_completed": false,
  "required_ok": true,
  "optional_ok": false
}
```

- **`required_ok`** — secrets, database, seeds, CLI provider. Must be `true` for the system to function.
- **`optional_ok`** — API keys, OAuth, messenger channels. Features are disabled when missing but the system works.
- **`onboarding_completed`** — flag in `settings` table, set to `true` by the frontend wizard's final step.

#### CLI Health Output

Printed by the server itself in `server-main.ts` after `app.listen()` completes. Uses a direct function call to the setup-status logic (no HTTP round-trip).

```
┌─────────────────────────────────────────────┐
│  OctoOffice v2.0.1 — Health Check         │
├─────────────────────────────────────────────┤
│  ✓ Database        ✓ Secrets                │
│  ✓ Agents (13)     ✓ Departments (7)        │
│  ✓ CLI: claude     ✗ API key (optional)     │
│  ✗ OAuth (optional) ✗ Messenger (optional)  │
├─────────────────────────────────────────────┤
│  → http://localhost:8800                    │
│  → Complete setup in browser                │
└─────────────────────────────────────────────┘
```

### 4. Frontend First-Run Wizard

#### Trigger

`App.tsx` fetches `/api/ops/setup-status` on mount. If `onboarding_completed === false`, a fullscreen wizard modal opens over the Office view.

#### Steps

| Step | Required? | Content |
|------|-----------|---------|
| **Welcome** | Yes | Confirm/edit Company Name + CEO Name (pre-filled from CLI wizard or defaults). Brief intro to OctoOffice. |
| **AI Provider** | Yes | Grid of CLI providers. Detects which are installed (via `/api/ops/cli-status`) and marks them green vs grey. Pre-selects the CLI wizard's choice. |
| **Extras** | No, skippable | Modular cards: "Set up GitHub OAuth", "Configure API Key", "Connect Messenger". Each card expands inline for configuration. |
| **Ready** | — | Health-check summary showing ✓ configured and ✗ missing items (with links to Settings tabs). "Start using OctoOffice" button sets `onboarding_completed: true`. |

#### Technical Details

- New component: `src/components/onboarding/SetupWizard.tsx`
- Each step is a subcomponent: `WelcomeStep.tsx`, `ProviderStep.tsx`, `ExtrasStep.tsx`, `ReadyStep.tsx`
- Mounted in `App.tsx`, conditional on `setupStatus.onboarding_completed === false`
- Provider detection via existing `/api/ops/cli-status` endpoint
- Final step calls `PUT /api/ops/settings` with `onboarding_completed: true`
- Progress bar at top with step indicators (completed ✓, current, upcoming)

### 5. TopBar Health Badge

Three states based on `setup-status` response:

| Condition | Badge | Click Action |
|-----------|-------|-------------|
| `required_ok === false` | Red dot + "Setup incomplete" | Opens Setup Wizard |
| `required_ok === true`, `optional_ok === false` | Yellow dot | Opens Settings on relevant tab |
| Everything OK | No badge | — |

**Polling:** Single fetch on app start + re-fetch after any settings change. No interval polling.

**Implementation:** `setupStatus` state in `App.tsx`, passed as prop to `OctoOfficeTopBar`. Badge is a `<span>` with absolute positioning near the Settings tab.

Badge disappears permanently once `onboarding_completed === true` and `required_ok === true`. Only returns if critical config is removed (e.g. secret deleted from `.env`).

### 6. Validation & Error Handling

#### CLI Wizard (strict — errors abort)

| Action | Validation | On Failure |
|--------|-----------|-----------|
| Create .env | Read file back after write, verify content | Abort + clear message |
| Generate secret | Verify hex string is 64 characters | Retry once, then abort |
| Write secret to .env | Read .env back, match secret value | Abort + "Check file permissions" |
| Inject AGENTS.md | Check file for marker tokens after write | Warning + manual instructions |
| Port input | Numeric, 1024-65535, not in use | Re-prompt |
| Company name | Non-empty, max 50 characters | Re-prompt |

#### Server Boot (resilient — warnings + fallbacks)

| Action | Validation | On Failure |
|--------|-----------|-----------|
| Read setup.json | `JSON.parse` with try/catch | Log warning, use default seeds |
| Process setup.json | Validate fields against Zod schema | Ignore invalid fields, use valid ones |
| Insert seeds | Check row count after insert | Log error, server starts anyway |
| Delete setup.json | `unlink` with try/catch | Log warning, no abort |

#### Migration Guard (`auto-apply`)

- Migration marker (`CLAW_MIGRATION_V1_0_5_DONE`) set only **after** successful migration, not before
- Uses `env-utils.mjs` instead of its own secret generation logic

**Principle:** CLI wizard is strict (failure = abort with guidance). Server boot is resilient (warning + fallback). Users who skip the wizard can still `pnpm dev` successfully.

## Files Changed

| File | Type | Description |
|------|------|-------------|
| `scripts/setup.sh` | Rename | From `openclaw-setup.sh`, slimmed to: node-check, pnpm install, call wizard |
| `scripts/setup.ps1` | Rename | From `openclaw-setup.ps1`, same changes |
| `scripts/setup-wizard.mjs` | **New** | Interactive CLI wizard with pre-flight checks |
| `scripts/lib/env-utils.mjs` | **New** | Shared .env read/write and secret generation |
| `scripts/setup.mjs` | Refactor | Export injection logic as importable function |
| `scripts/auto-apply-v1.0.5.mjs` | Refactor | Use env-utils, fix migration marker timing |
| `install.sh` | Update | Point to `scripts/setup.sh` |
| `server/server-main.ts` | Extend | Read setup.json, print health table after boot |
| `server/modules/routes/ops/setup-status.ts` | **New** | `GET /api/ops/setup-status` endpoint |
| `src/components/onboarding/SetupWizard.tsx` | **New** | 4-step onboarding wizard |
| `src/components/onboarding/WelcomeStep.tsx` | **New** | Step 1: company/CEO name |
| `src/components/onboarding/ProviderStep.tsx` | **New** | Step 2: CLI provider selection |
| `src/components/onboarding/ExtrasStep.tsx` | **New** | Step 3: optional config modules |
| `src/components/onboarding/ReadyStep.tsx` | **New** | Step 4: health summary + finish |
| `src/components/top-bar/OctoOfficeTopBar.tsx` | Extend | Health badge rendering |
| `src/App.tsx` | Extend | Setup status fetch, wizard conditional rendering |

## Not Changed

- Existing Settings tabs — no modifications
- Database schema — `onboarding_completed` uses the existing `settings` key-value table
- Frontend routing — wizard is a modal overlay, not a route
- Existing test suites — new tests added, existing untouched
