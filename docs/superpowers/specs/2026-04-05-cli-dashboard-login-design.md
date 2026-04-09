# CLI Dashboard Login — Design Spec

**Date:** 2026-04-05
**Status:** Draft
**Scope:** Claude, Codex, Gemini CLI authentication from the OctoOffice dashboard

## Problem

CLI providers (Claude, Codex, Gemini) require terminal-based authentication (`claude auth login`, `codex auth login`, `gemini auth login`). Users must leave the dashboard, open a terminal, and run commands manually. This breaks the onboarding flow and makes re-authentication after token expiry inconvenient.

## Solution

A hybrid approach: spawn the actual CLI login commands as subprocesses from the backend, parse the OAuth verification URL / device code from stdout, and present them in a polished modal UI in the dashboard. The CLI handles the real OAuth flow; OctoOffice wraps the UX.

## Scope

- **In scope:** Claude, Codex, Gemini — login from Onboarding ProviderStep + Settings CliSettingsTab + passive token expiry detection
- **Out of scope:** OpenCode, OpenClaw, remote-server deployments, multi-account rotation, automatic silent token refresh

---

## Backend

### New Module: `server/modules/routes/ops/cli-auth/`

```
server/modules/routes/ops/cli-auth/
├── routes.ts          # Express route handlers
├── cli-auth-runner.ts # Subprocess management + session tracking
└── parsers.ts         # Provider-specific stdout parsers
```

### API Endpoints

#### `POST /api/ops/cli-auth/:provider/start`

Spawns the CLI login subprocess for the given provider.

**Request:** `{ provider: "claude" | "codex" | "gemini" }`

**Response:**
```json
{
  "sessionId": "uuid",
  "verificationUrl": "https://claude.com/cai/oauth/authorize?...",
  "deviceCode": null,
  "rawOutput": "Opening browser to sign in...\nIf the browser didn't open, visit: https://..."
}
```

**Behavior:**
- Spawns the CLI command (`claude auth login`, `codex auth login`, `gemini auth login`)
- Buffers stdout, applies provider-specific parser to extract URL/device code
- Returns parsed result immediately (within ~2s of subprocess start)
- Max 1 session per provider at a time; returns 409 if already running

#### `GET /api/ops/cli-auth/:provider/status/:sessionId`

Polls the subprocess status.

**Response:**
```json
{
  "status": "pending" | "success" | "failed" | "timeout",
  "authenticated": true,
  "error": null
}
```

**Behavior:**
- `pending` — subprocess still running, user hasn't completed browser auth yet
- `success` — subprocess exited 0 AND `detectAllCli()` confirms `authenticated: true`
- `failed` — subprocess exited non-zero, `error` contains stderr
- `timeout` — 5-minute TTL exceeded, subprocess killed

#### `POST /api/ops/cli-auth/:provider/cancel/:sessionId`

Sends SIGTERM to the subprocess, removes session.

**Response:** `{ "cancelled": true }`

#### `POST /api/ops/cli-auth/codex/api-key`

Codex-only: saves an API key directly.

**Request:** `{ "apiKey": "sk-..." }`

**Behavior:**
- Validates key format (`sk-` prefix)
- Writes to `~/.codex/auth.json` as `{ "OPENAI_API_KEY": "<key>" }`
- Runs `detectAllCli()` to confirm auth status

**Response:** `{ "authenticated": true }`

### Subprocess Management (`cli-auth-runner.ts`)

```typescript
interface AuthSession {
  id: string;
  provider: "claude" | "codex" | "gemini";
  process: ChildProcess;
  stdout: string;
  stderr: string;
  status: "pending" | "success" | "failed" | "timeout";
  parsed: { verificationUrl: string | null; deviceCode: string | null };
  createdAt: number;
}
```

- In-memory `Map<string, AuthSession>` — no DB persistence needed (ephemeral sessions)
- TTL: 5 minutes per session, then SIGTERM + cleanup
- On process exit: run `detectAllCli()` for the provider to verify auth succeeded
- Early exit (before URL parsed): treated as `failed` with stderr as error message
- Cleanup interval: every 60s, remove expired sessions

### Provider Commands

| Provider | Command | Expected stdout pattern |
|----------|---------|------------------------|
| Claude | `claude auth login` | `"visit: https://claude.com/cai/oauth/authorize?..."` |
| Codex | `codex auth login` | Device code + verification URI (to be validated when CLI is available) |
| Gemini | `gemini auth login` | Google OAuth URL (to be validated when CLI is available) |

### Stdout Parsers (`parsers.ts`)

Each parser is a function `(stdout: string) => { verificationUrl: string | null; deviceCode: string | null }`.

**Claude parser:**
```typescript
// Regex: URL starting with https:// containing oauth/authorize
const urlMatch = stdout.match(/(https:\/\/[^\s]+oauth[^\s]+)/);
```

**Codex parser:**
```typescript
// Regex: device code pattern (alphanumeric, typically XXXX-XXXX)
// + verification URI
const codeMatch = stdout.match(/code[:\s]+([A-Z0-9-]+)/i);
const urlMatch = stdout.match(/(https:\/\/[^\s]+)/);
```

**Gemini parser:**
```typescript
// Regex: Google accounts OAuth URL
const urlMatch = stdout.match(/(https:\/\/accounts\.google\.com[^\s]+)/);
```

**Fallback:** If no pattern matches, `verificationUrl` and `deviceCode` are `null`. The frontend shows `rawOutput` with a hint to run the command manually.

### Token Freshness Check

New function in `usage-cli-tools.ts`:

```typescript
function checkTokenFreshness(provider: string): "valid" | "expired" | "unknown"
```

- **Claude:** Read `~/.claude.json` or `~/.claude/.credentials.json`, check OAuth token expiry timestamp
- **Codex:** Read `~/.codex/auth.json`, check token expiry if present
- **Gemini:** Read `~/.gemini/oauth_creds.json`, check `expiry_date` field

### Agent-Spawn Integration

In `cli-runtime.ts`, before spawning an agent process:

1. Call `checkTokenFreshness(provider)`
2. If `expired`:
   - Do NOT block the spawn (token might still work, or env vars might be set)
   - Emit WebSocket event: `{ type: "cli_auth_warning", provider, reason: "token_expired" }`
   - Write task_log entry: `"Warning: ${provider} token may be expired"`

---

## Frontend

### New Components: `src/components/cli-auth/`

```
src/components/cli-auth/
├── CliAuthModal.tsx        # Main modal — orchestrates flow per provider
├── CliAuthDeviceFlow.tsx   # Shows verification URL + device code + polling
├── CliAuthApiKeyFlow.tsx   # API key input (Codex fallback)
└── CliAuthMethodPicker.tsx # "ChatGPT Account" vs "API Key" choice (Codex only)
```

### CliAuthModal

**Props:**
```typescript
interface CliAuthModalProps {
  provider: "claude" | "codex" | "gemini";
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;  // triggers status refresh in parent
}
```

**Flow by provider:**

- **Claude / Gemini:** Modal opens → calls `/start` → shows `CliAuthDeviceFlow` → polls `/status` every 3s → success/fail
- **Codex:** Modal opens → shows `CliAuthMethodPicker` → user picks ChatGPT or API Key → routes to `CliAuthDeviceFlow` or `CliAuthApiKeyFlow`

### CliAuthDeviceFlow

Displays the parsed auth information:

- **If `verificationUrl` exists:** Large "Open Browser" button + clickable URL text + copy button
- **If `deviceCode` exists:** Large monospace code display with copy-to-clipboard
- **Polling indicator:** Pulsing dot + "Waiting for you to complete login..."
- **On success:** Green checkmark animation + "Authenticated!" + auto-close after 2s
- **On failure:** Red error message + "Retry" button + "Run `<command>` in terminal" fallback hint
- **On timeout:** "Session expired" + "Try Again" button
- **Cancel button:** Always visible, calls `/cancel`

### CliAuthApiKeyFlow (Codex only)

- Input field with `type="password"` for API key
- Client-side validation: must start with `sk-`
- "Save" button → calls `POST /api/ops/cli-auth/codex/api-key`
- Success/error feedback inline

### CliAuthMethodPicker (Codex only)

Two cards side by side:

- **"ChatGPT Account"** — Icon: ChatGPT logo, description: "Log in with your ChatGPT Plus/Pro account"
- **"API Key"** — Icon: key icon, description: "Use an OpenAI API key directly"

Click routes to the respective sub-flow.

### Integration Points

#### Onboarding ProviderStep (`src/components/onboarding/ProviderStep.tsx`)

- Provider cards that show `auth needed` get an additional "Authenticate" button
- Button opens `CliAuthModal` for that provider
- After successful auth → refresh `cliStatus` → card updates to `ready`
- Authentication is NOT blocking — user can still click "Next" without auth

#### Settings CliSettingsTab (`src/components/settings/CliSettingsTab.tsx`)

- Each provider section gets a "Login" button (when not authenticated) or "Re-authenticate" button (when authenticated but expired)
- Opens `CliAuthModal`
- After auth → refresh provider status + model list

#### Token Expiry Notifications

Frontend listens for WebSocket event `cli_auth_warning`:

1. **Toast notification:** "{Provider} authentication expired — click to re-authenticate" (clickable, opens `CliAuthModal`)
2. **Badge in CliSettingsTab:** Orange "Expired" badge next to provider
3. **Badge in AgentSidebarPanel:** Orange warning icon on agents using the expired provider

---

## Design Decisions

### Why spawn CLI subprocess instead of implementing OAuth ourselves?

1. CLI OAuth endpoints (client IDs, scopes, token endpoints) are not public stable APIs
2. Tokens land in the right location automatically — the CLI knows where to store them
3. Future CLI updates (new auth methods, changed scopes) are handled automatically
4. No need to reverse-engineer each provider's OAuth implementation

### Why passive refresh instead of proactive?

1. CLI tokens belong to the user's system, not to OctoOffice
2. Silent refresh could interfere with active CLI sessions
3. User should consciously decide when to re-authenticate
4. Keeps the implementation simple — no background jobs needed

### Why not block agent spawn on expired tokens?

1. Token might still work (some providers have grace periods)
2. Environment variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) might be set as fallback
3. Better to warn than to block — the CLI itself will report auth errors if they occur

---

## Known Limitations

1. **CLI output parsing is fragile** — If Claude/Codex/Gemini change their stdout format, parsers break. Mitigation: fallback shows raw output + manual command hint.

2. **Local-only** — CLI login requires filesystem access on the server. Won't work for remote deployments. This is fine — OctoOffice is local-first.

3. **Codex/Gemini parsers are untested** — Neither CLI is installed on the current system. Parsers are based on documentation and known patterns. Need community validation.

4. **No parallel auth** — Max 1 auth session per provider. Sufficient for the use case, prevents race conditions.

5. **Browser must be reachable** — User must be able to open the verification URL in a browser. In headless environments, the URL must be copied manually (which the UI supports).
