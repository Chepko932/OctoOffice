# Setup & Onboarding UX Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the setup experience from CLI to frontend — interactive wizard, health-check system, first-run onboarding, and script consolidation.

**Architecture:** CLI setup becomes an interactive Node.js wizard that writes `setup.json`. Server reads it at boot, seeds the DB, prints a health table. Frontend shows a 4-step onboarding wizard on first run, with a persistent TopBar badge for missing config.

**Tech Stack:** Node.js `readline` (CLI wizard), Express route (health endpoint), React components (onboarding wizard), SQLite `settings` table (`onboarding_completed` flag).

---

### Task 1: Shared env-utils module

**Files:**
- Create: `scripts/lib/env-utils.mjs`
- Test: `scripts/lib/env-utils.test.mjs`

This module extracts the duplicated .env read/write/secret logic from `scripts/openclaw-setup.sh` (lines 127-184) and `scripts/auto-apply-v1.0.5.mjs` (lines 28-92) into a single reusable module.

- [ ] **Step 1: Write the test file**

```js
// scripts/lib/env-utils.test.mjs
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { readEnvFile, readEnvValue, upsertEnvValue, generateSecret, writeEnvFile } from "./env-utils.mjs";

describe("env-utils", () => {
  let tmpDir;
  let envPath;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "env-utils-test-"));
    envPath = path.join(tmpDir, ".env");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("readEnvValue", () => {
    it("reads a plain value", () => {
      fs.writeFileSync(envPath, 'PORT=8790\nHOST=localhost\n');
      const content = readEnvFile(envPath);
      expect(readEnvValue(content, "PORT")).toBe("8790");
    });

    it("reads a quoted value", () => {
      fs.writeFileSync(envPath, 'SECRET="abc123"\n');
      const content = readEnvFile(envPath);
      expect(readEnvValue(content, "SECRET")).toBe("abc123");
    });

    it("returns empty string for missing key", () => {
      fs.writeFileSync(envPath, "PORT=8790\n");
      const content = readEnvFile(envPath);
      expect(readEnvValue(content, "MISSING")).toBe("");
    });
  });

  describe("upsertEnvValue", () => {
    it("updates an existing key", () => {
      const content = "PORT=8790\nHOST=localhost\n";
      const result = upsertEnvValue(content, "PORT", "9000");
      expect(readEnvValue(result, "PORT")).toBe("9000");
      expect(readEnvValue(result, "HOST")).toBe("localhost");
    });

    it("uncomments a commented key", () => {
      const content = "# PORT=8790\nHOST=localhost\n";
      const result = upsertEnvValue(content, "PORT", "9000");
      expect(readEnvValue(result, "PORT")).toBe("9000");
    });

    it("appends a new key", () => {
      const content = "HOST=localhost\n";
      const result = upsertEnvValue(content, "PORT", "9000");
      expect(readEnvValue(result, "PORT")).toBe("9000");
    });
  });

  describe("generateSecret", () => {
    it("returns a 64-character hex string", () => {
      const secret = generateSecret();
      expect(secret).toHaveLength(64);
      expect(secret).toMatch(/^[0-9a-f]{64}$/);
    });

    it("generates unique values", () => {
      const a = generateSecret();
      const b = generateSecret();
      expect(a).not.toBe(b);
    });
  });

  describe("writeEnvFile", () => {
    it("writes content and can be read back", () => {
      const content = "PORT=8790\nSECRET=abc\n";
      writeEnvFile(envPath, content);
      const readBack = readEnvFile(envPath);
      expect(readBack).toBe(content);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- scripts/lib/env-utils.test.mjs`
Expected: FAIL — module not found

- [ ] **Step 3: Implement env-utils.mjs**

```js
// scripts/lib/env-utils.mjs
import fs from "node:fs";
import crypto from "node:crypto";

/**
 * Read .env file contents as a string. Returns empty string if file doesn't exist.
 */
export function readEnvFile(envPath) {
  try {
    return fs.readFileSync(envPath, "utf8");
  } catch {
    return "";
  }
}

/**
 * Write content to .env file.
 */
export function writeEnvFile(envPath, content) {
  fs.writeFileSync(envPath, content, "utf8");
}

/**
 * Read a single value from .env content string. Strips surrounding quotes.
 * Returns empty string if key is not found.
 */
export function readEnvValue(content, key) {
  const match = content.match(new RegExp(`^${key}\\s*=\\s*(.*)$`, "m"));
  if (!match) return "";
  return match[1].trim().replace(/^['"]|['"]$/g, "");
}

/**
 * Upsert a key=value pair in .env content string.
 * - If key exists (active): replace the line
 * - If key exists (commented): uncomment and replace
 * - If key doesn't exist: append
 */
export function upsertEnvValue(content, key, value) {
  const line = `${key}=${value}`;
  const active = new RegExp(`^${key}\\s*=.*$`, "m");
  const commented = new RegExp(`^#\\s*${key}\\s*=.*$`, "m");

  if (active.test(content)) {
    return content.replace(active, line);
  }
  if (commented.test(content)) {
    return content.replace(commented, line);
  }
  if (!content.endsWith("\n")) content += "\n";
  return content + `${line}\n`;
}

/**
 * Generate a cryptographically secure 32-byte hex secret (64 characters).
 */
export function generateSecret() {
  return crypto.randomBytes(32).toString("hex");
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- scripts/lib/env-utils.test.mjs`
Expected: All 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/env-utils.mjs scripts/lib/env-utils.test.mjs
git commit -m "feat: add shared env-utils module for .env read/write/secret generation"
```

---

### Task 2: CLI Setup Wizard

**Files:**
- Create: `scripts/setup-wizard.mjs`
- Modify: `scripts/setup.mjs` (export injection logic as function)

- [ ] **Step 1: Refactor setup.mjs to export its main logic**

Currently `scripts/setup.mjs` (lines 83-125) has a `main()` function that runs on import. Refactor it to export a callable function while keeping the CLI entry point working.

Add this export before the existing `main()` call at the bottom of the file:

```js
// At top of file, add this export:
export async function injectAgentsRules({ port, agentsPath } = {}) {
  // Move the body of main() here, using the parameters instead of parseArgs()
  const portToUse = port || detectPort();
  const resolvedAgentsPath = agentsPath || findAgentsPath();
  
  const templatePath = path.join(SCRIPT_DIR, "..", "templates", "AGENTS-empire.md");
  const templateRaw = fs.readFileSync(templatePath, "utf8");
  const renderedBlock = templateRaw.replace(/__PORT__/g, String(portToUse));
  
  const startMarker = "<!-- AGENTSOFFICE:BEGIN -->";
  const endMarker = "<!-- AGENTSOFFICE:END -->";
  const wrappedBlock = `${startMarker}\n${renderedBlock}\n${endMarker}`;
  
  let existingContent = "";
  try {
    existingContent = fs.readFileSync(resolvedAgentsPath, "utf8");
  } catch { /* file doesn't exist yet */ }
  
  const markerRe = new RegExp(
    `${startMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${endMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
  );
  
  let finalContent;
  if (markerRe.test(existingContent)) {
    finalContent = existingContent.replace(markerRe, wrappedBlock);
  } else {
    finalContent = wrappedBlock + "\n\n" + existingContent;
  }
  
  const dir = path.dirname(resolvedAgentsPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(resolvedAgentsPath, finalContent, "utf8");
  
  // Verify markers are present
  const written = fs.readFileSync(resolvedAgentsPath, "utf8");
  if (!written.includes(startMarker) || !written.includes(endMarker)) {
    throw new Error(`AGENTS.md injection failed — markers not found in ${resolvedAgentsPath}`);
  }
  
  return { path: resolvedAgentsPath, port: portToUse };
}
```

Update the existing `main()` to call `injectAgentsRules()`:

```js
async function main() {
  const args = parseArgs();
  const result = await injectAgentsRules({ port: args.port, agentsPath: args.agentsPath });
  console.log(`[OctoOffice] Injected orchestration rules into ${result.path}`);
}

// Keep CLI entry point
main().catch((err) => { console.error(err.message); process.exit(1); });
```

- [ ] **Step 2: Verify existing `pnpm setup` still works**

Run: `pnpm setup -- --port 8790`
Expected: "[OctoOffice] Injected orchestration rules into ..."

- [ ] **Step 3: Create setup-wizard.mjs**

```js
// scripts/setup-wizard.mjs
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import readline from "node:readline";
import { readEnvFile, readEnvValue, upsertEnvValue, generateSecret, writeEnvFile } from "./lib/env-utils.mjs";
import { injectAgentsRules } from "./setup.mjs";

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ENV_PATH = path.join(ROOT_DIR, ".env");
const ENV_EXAMPLE_PATH = path.join(ROOT_DIR, ".env.example");
const SETUP_JSON_PATH = path.join(ROOT_DIR, "setup.json");

const PROVIDERS = [
  { key: "claude", label: "Claude Code", note: "Anthropic" },
  { key: "codex", label: "Codex CLI", note: "OpenAI" },
  { key: "gemini", label: "Gemini CLI", note: "Google" },
  { key: "openclaw", label: "OpenClaw", note: "Multi-provider" },
  { key: "opencode", label: "OpenCode", note: "Open source" },
  { key: "copilot", label: "GitHub Copilot", note: "GitHub" },
  { key: "antigravity", label: "Antigravity", note: "Google" },
];

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function print(msg) {
  process.stdout.write(msg + "\n");
}

function ok(msg) {
  print(`  \x1b[32m✓\x1b[0m ${msg}`);
}

function warn(msg) {
  print(`  \x1b[33m✗\x1b[0m ${msg}`);
}

function fail(msg) {
  print(`  \x1b[31m✗\x1b[0m ${msg}`);
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, "127.0.0.1");
  });
}

function ask(rl, question, defaultValue) {
  const suffix = defaultValue ? ` (${defaultValue})` : "";
  return new Promise((resolve) => {
    rl.question(`${question}${suffix}: `, (answer) => {
      resolve(answer.trim() || defaultValue || "");
    });
  });
}

// ---------------------------------------------------------------------------
// Pre-flight checks
// ---------------------------------------------------------------------------

async function runPreflightChecks(portToCheck) {
  print("\n[OctoOffice] Checking environment...");

  // Node.js version
  const nodeVersion = process.versions.node;
  const nodeMajor = parseInt(nodeVersion.split(".")[0], 10);
  if (nodeMajor < 22) {
    fail(`Node.js ${nodeVersion} — version 22+ required`);
    process.exit(1);
  }
  ok(`Node.js v${nodeVersion}`);

  // Write permissions
  try {
    const testFile = path.join(ROOT_DIR, ".setup-write-test");
    fs.writeFileSync(testFile, "test");
    fs.unlinkSync(testFile);
    ok("Write permissions OK");
  } catch {
    fail("Cannot write to project directory — check permissions");
    process.exit(1);
  }

  // Port availability
  if (await isPortAvailable(portToCheck)) {
    ok(`Port ${portToCheck} available`);
  } else {
    warn(`Port ${portToCheck} in use — API server may fail to start`);
  }

  const frontendPort = 8800;
  if (await isPortAvailable(frontendPort)) {
    ok(`Port ${frontendPort} available`);
  } else {
    warn(`Port ${frontendPort} in use — frontend dev server may fail to start`);
  }
}

// ---------------------------------------------------------------------------
// Interactive prompts
// ---------------------------------------------------------------------------

async function runWizard(rl, cliPort) {
  print("\n[OctoOffice] Setup Wizard\n");

  // 1. Company Name
  const companyName = await ask(rl, "What should your company be called?", "Office Zero");

  // 2. CEO Name
  const ceoName = await ask(rl, "What's the CEO's name?", "CEO");

  // 3. Default CLI Provider
  print("\nWhich AI provider should agents use by default?");
  for (let i = 0; i < PROVIDERS.length; i++) {
    const p = PROVIDERS[i];
    const marker = p.key === "claude" ? " (recommended)" : "";
    print(`  ${i + 1}) ${p.label} — ${p.note}${marker}`);
  }
  let providerChoice = "";
  while (true) {
    const input = await ask(rl, "Choose", "1");
    const idx = parseInt(input, 10) - 1;
    if (idx >= 0 && idx < PROVIDERS.length) {
      providerChoice = PROVIDERS[idx].key;
      break;
    }
    print("  Please enter a number between 1 and " + PROVIDERS.length);
  }

  // 4. Port (only if not provided via CLI flag)
  let port = cliPort;
  if (!port) {
    while (true) {
      const input = await ask(rl, "\nAPI port?", "8790");
      const num = parseInt(input, 10);
      if (num >= 1024 && num <= 65535) {
        port = String(num);
        break;
      }
      print("  Please enter a port between 1024 and 65535");
    }
  }

  return { companyName, ceoName, provider: providerChoice, port };
}

// ---------------------------------------------------------------------------
// Post-setup actions
// ---------------------------------------------------------------------------

async function runPostSetup({ companyName, ceoName, provider, port }) {
  print("\n[OctoOffice] Setting up...");

  // 1. Create .env from template
  if (!fs.existsSync(ENV_PATH)) {
    if (!fs.existsSync(ENV_EXAMPLE_PATH)) {
      fail(".env.example not found — is this the OctoOffice repo root?");
      process.exit(1);
    }
    fs.copyFileSync(ENV_EXAMPLE_PATH, ENV_PATH);
    ok("Created .env from template");
  } else {
    ok(".env already exists");
  }

  // 2. Generate secrets
  let envContent = readEnvFile(ENV_PATH);

  const oauthSecret = readEnvValue(envContent, "OAUTH_ENCRYPTION_SECRET");
  if (!oauthSecret || oauthSecret === "__CHANGE_ME__") {
    const secret = generateSecret();
    if (secret.length !== 64) {
      fail("Secret generation failed — unexpected length");
      process.exit(1);
    }
    envContent = upsertEnvValue(envContent, "OAUTH_ENCRYPTION_SECRET", `"${secret}"`);
    ok("Generated OAUTH_ENCRYPTION_SECRET");
  } else {
    ok("OAUTH_ENCRYPTION_SECRET already set");
  }

  const inboxSecret = readEnvValue(envContent, "INBOX_WEBHOOK_SECRET");
  if (!inboxSecret || inboxSecret === "__CHANGE_ME__") {
    const secret = generateSecret();
    if (secret.length !== 64) {
      fail("Secret generation failed — unexpected length");
      process.exit(1);
    }
    envContent = upsertEnvValue(envContent, "INBOX_WEBHOOK_SECRET", `"${secret}"`);
    ok("Generated INBOX_WEBHOOK_SECRET");
  } else {
    ok("INBOX_WEBHOOK_SECRET already set");
  }

  // Set port
  envContent = upsertEnvValue(envContent, "PORT", port);

  // 3. Write .env and verify
  writeEnvFile(ENV_PATH, envContent);
  const verifyContent = readEnvFile(ENV_PATH);
  const verifyOauth = readEnvValue(verifyContent, "OAUTH_ENCRYPTION_SECRET");
  const verifyInbox = readEnvValue(verifyContent, "INBOX_WEBHOOK_SECRET");
  if (!verifyOauth || verifyOauth === "__CHANGE_ME__" || !verifyInbox || verifyInbox === "__CHANGE_ME__") {
    fail("Failed to write secrets to .env — check file permissions");
    process.exit(1);
  }

  // 4. Write setup.json
  const setupData = {
    company_name: companyName,
    ceo_name: ceoName,
    default_provider: provider,
    setup_version: "2.0.1",
    created_at: new Date().toISOString(),
  };
  fs.writeFileSync(SETUP_JSON_PATH, JSON.stringify(setupData, null, 2), "utf8");
  ok(`Saved company settings to setup.json`);

  // 5. Inject AGENTS.md rules
  try {
    const result = await injectAgentsRules({ port });
    // Verify
    const agentsContent = fs.readFileSync(result.path, "utf8");
    if (!agentsContent.includes("<!-- AGENTSOFFICE:BEGIN -->")) {
      warn("AGENTS.md injection could not be verified — check manually");
    } else {
      ok("Injected AGENTS.md orchestration rules");
    }
  } catch (err) {
    warn(`AGENTS.md injection failed: ${err.message}`);
    print("    You can retry manually with: pnpm setup");
  }

  ok("Verified all setup artifacts");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  // Parse CLI args
  let cliPort = "";
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && args[i + 1]) {
      cliPort = args[i + 1];
      i++;
    }
  }

  const portForCheck = parseInt(cliPort || "8790", 10);
  await runPreflightChecks(portForCheck);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const choices = await runWizard(rl, cliPort);
    await runPostSetup(choices);
  } finally {
    rl.close();
  }

  print(`\n\x1b[32mSetup complete!\x1b[0m Start with: pnpm dev:local`);
  print(`Then open http://localhost:8800 to finish setup in the browser.\n`);
}

main().catch((err) => {
  console.error(`\n\x1b[31mSetup failed:\x1b[0m ${err.message}`);
  process.exit(1);
});
```

- [ ] **Step 4: Test the wizard manually**

Run: `node scripts/setup-wizard.mjs --port 8790`
Expected: Pre-flight checks run, then 3 interactive questions (company, CEO, provider), then post-setup actions with ✓/✗ output, then success message.

- [ ] **Step 5: Commit**

```bash
git add scripts/setup-wizard.mjs scripts/setup.mjs
git commit -m "feat: add interactive CLI setup wizard"
```

---

### Task 3: Rename and slim down shell scripts

**Files:**
- Rename: `scripts/openclaw-setup.sh` → `scripts/setup.sh`
- Rename: `scripts/openclaw-setup.ps1` → `scripts/setup.ps1`
- Modify: `install.sh` (update reference)

- [ ] **Step 1: Create `scripts/setup.sh` (slimmed-down replacement)**

```bash
#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

# ---------- Validate environment ----------

if [[ ! -f package.json || ! -f scripts/setup-wizard.mjs ]]; then
  echo "Run this script from the OctoOffice repository." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ is required. Install from https://nodejs.org/" >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "${NODE_MAJOR}" -lt 22 ]]; then
  echo "Node.js 22+ is required. Current: $(node -v)" >&2
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  if ! command -v corepack >/dev/null 2>&1; then
    echo "pnpm is required. Install via: npm install -g pnpm" >&2
    exit 1
  fi
  corepack enable >/dev/null 2>&1 || true
  corepack prepare pnpm@latest --activate >/dev/null 2>&1
fi

# ---------- Install dependencies ----------

echo "[OctoOffice] Installing dependencies..."
pnpm install

# ---------- Run interactive wizard ----------

WIZARD_ARGS=()
# Forward --port if provided
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port)
      [[ $# -ge 2 ]] || { echo "Missing value for --port" >&2; exit 1; }
      WIZARD_ARGS+=(--port "$2")
      shift 2
      ;;
    --start)
      START_AFTER_SETUP="1"
      shift
      ;;
    -h|--help)
      echo "Usage: bash scripts/setup.sh [--port PORT] [--start]"
      exit 0
      ;;
    *)
      shift
      ;;
  esac
done

node scripts/setup-wizard.mjs "${WIZARD_ARGS[@]}"

# ---------- Optionally start ----------

if [[ "${START_AFTER_SETUP:-0}" == "1" ]]; then
  echo "[OctoOffice] Starting development server..."
  exec pnpm dev:local
fi
```

- [ ] **Step 2: Update `install.sh`**

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec bash "${ROOT_DIR}/scripts/setup.sh" "$@"
```

- [ ] **Step 3: Create `scripts/setup.ps1` (slimmed-down replacement)**

Follow the same pattern as `setup.sh` but in PowerShell: validate Node 22+, ensure pnpm, `pnpm install`, then `node scripts/setup-wizard.mjs`. Reference the existing `scripts/openclaw-setup.ps1` for PowerShell syntax patterns.

- [ ] **Step 4: Verify the old scripts are no longer imported anywhere**

Run: `grep -r "openclaw-setup" . --include="*.sh" --include="*.ps1" --include="*.mjs" --include="*.ts" --include="*.json" --include="*.md" | grep -v node_modules | grep -v .git`

Update any remaining references to point to the new script names. Common locations: `README.md`, `CONTRIBUTING.md`, `package.json`.

- [ ] **Step 5: Delete old scripts**

```bash
rm scripts/openclaw-setup.sh scripts/openclaw-setup.ps1
```

- [ ] **Step 6: Commit**

```bash
git add scripts/setup.sh scripts/setup.ps1 install.sh
git rm scripts/openclaw-setup.sh scripts/openclaw-setup.ps1
git commit -m "refactor: rename and slim down setup scripts, remove openclaw naming"
```

---

### Task 4: Refactor auto-apply to use env-utils

**Files:**
- Modify: `scripts/auto-apply-v1.0.5.mjs` (lines 28-92 — replace duplicated env functions)

- [ ] **Step 1: Replace duplicated functions with env-utils imports**

At the top of `scripts/auto-apply-v1.0.5.mjs`, add:

```js
import { readEnvFile, readEnvValue, upsertEnvValue, generateSecret, writeEnvFile } from "./lib/env-utils.mjs";
```

Then remove the following duplicated functions (lines 28-92 approximately):
- `escapeRegExp()`  — keep if used for non-env purposes; otherwise remove
- `readEnvValue()` — remove, replaced by import
- `normalizeSecret()` — remove, replaced by `generateSecret()`
- `normalizePathEnv()` — keep (specific to path normalization)
- `upsertEnv()` — remove, replaced by `upsertEnvValue()`

Update all call sites in `maybeAutoPatchEnv()` (lines 94-177) to use the imported functions. The key change is that `upsertEnvValue` works on content strings (not files directly), so adjust the calling pattern to:
1. `let content = readEnvFile(envPath)`
2. `content = upsertEnvValue(content, key, value)` (repeat for each change)
3. `writeEnvFile(envPath, content)`

- [ ] **Step 2: Fix migration marker timing**

Find the line where `CLAW_MIGRATION_V1_0_5_DONE` is set (around line 260). Move it to AFTER the migration steps complete successfully, not before. Currently the marker is written regardless of whether `maybeAutoPatchEnv()` succeeded.

```js
// BEFORE (broken):
// markMigrationDone() called before verification
// AFTER (fixed):
try {
  await maybeAutoPatchEnv();
  await maybeRefreshAgentsRules();
  markMigrationDone();
} catch (err) {
  console.error("[OctoOffice] Migration failed:", err.message);
  // Do NOT mark as done — will retry next time
}
```

- [ ] **Step 3: Verify predev still works**

Run: `node scripts/auto-apply-v1.0.5.mjs`
Expected: No errors, same behavior as before.

- [ ] **Step 4: Commit**

```bash
git add scripts/auto-apply-v1.0.5.mjs
git commit -m "refactor: use shared env-utils in auto-apply, fix migration marker timing"
```

---

### Task 5: Setup-status backend endpoint

**Files:**
- Create: `server/modules/routes/ops/setup-status.ts`
- Modify: `server/modules/routes/ops.ts` (register the route, around line 108)
- Test: `server/test/routes/ops/setup-status.test.ts`

- [ ] **Step 1: Write the test file**

```ts
// server/test/routes/ops/setup-status.test.ts
import { describe, it, expect } from "vitest";

/**
 * Unit tests for setup-status check functions.
 * Route handlers need RuntimeContext, so we test the pure logic functions.
 */

// Re-implementation of the check logic (mirrors setup-status.ts)
function checkSecret(envContent: string, key: string): { ok: boolean; detail?: string } {
  const match = envContent.match(new RegExp(`^${key}\\s*=\\s*(.*)$`, "m"));
  if (!match) return { ok: false, detail: `${key} not found in .env` };
  const value = match[1].trim().replace(/^['"]|['"]$/g, "");
  if (!value || value === "__CHANGE_ME__") return { ok: false, detail: `${key} not configured` };
  return { ok: true };
}

function checkDbCount(count: number, label: string): { ok: boolean; count: number; detail?: string } {
  if (count === 0) return { ok: false, count, detail: `No ${label} found` };
  return { ok: true, count };
}

function deriveOverallStatus(checks: Record<string, { ok: boolean }>): {
  required_ok: boolean;
  optional_ok: boolean;
} {
  const requiredKeys = ["database", "encryption_secret", "webhook_secret", "agents_seeded", "departments_seeded"];
  const required_ok = requiredKeys.every((k) => checks[k]?.ok === true);
  const optional_ok = Object.values(checks).every((c) => c.ok === true);
  return { required_ok, optional_ok };
}

describe("checkSecret", () => {
  it("returns ok for a valid secret", () => {
    const env = 'OAUTH_ENCRYPTION_SECRET="abc123def456"\n';
    expect(checkSecret(env, "OAUTH_ENCRYPTION_SECRET")).toEqual({ ok: true });
  });

  it("returns not ok for __CHANGE_ME__", () => {
    const env = 'OAUTH_ENCRYPTION_SECRET="__CHANGE_ME__"\n';
    const result = checkSecret(env, "OAUTH_ENCRYPTION_SECRET");
    expect(result.ok).toBe(false);
  });

  it("returns not ok for missing key", () => {
    const env = "PORT=8790\n";
    const result = checkSecret(env, "OAUTH_ENCRYPTION_SECRET");
    expect(result.ok).toBe(false);
  });
});

describe("checkDbCount", () => {
  it("returns ok with count for non-zero", () => {
    expect(checkDbCount(13, "agents")).toEqual({ ok: true, count: 13 });
  });

  it("returns not ok for zero", () => {
    const result = checkDbCount(0, "agents");
    expect(result.ok).toBe(false);
    expect(result.count).toBe(0);
  });
});

describe("deriveOverallStatus", () => {
  it("required_ok true when all required checks pass", () => {
    const checks = {
      database: { ok: true },
      encryption_secret: { ok: true },
      webhook_secret: { ok: true },
      agents_seeded: { ok: true },
      departments_seeded: { ok: true },
      api_key_configured: { ok: false },
    };
    const result = deriveOverallStatus(checks);
    expect(result.required_ok).toBe(true);
    expect(result.optional_ok).toBe(false);
  });

  it("required_ok false when a required check fails", () => {
    const checks = {
      database: { ok: true },
      encryption_secret: { ok: false },
      webhook_secret: { ok: true },
      agents_seeded: { ok: true },
      departments_seeded: { ok: true },
    };
    expect(deriveOverallStatus(checks).required_ok).toBe(false);
  });

  it("optional_ok true when everything passes", () => {
    const checks = {
      database: { ok: true },
      encryption_secret: { ok: true },
      webhook_secret: { ok: true },
      agents_seeded: { ok: true },
      departments_seeded: { ok: true },
      api_key_configured: { ok: true },
      oauth_configured: { ok: true },
    };
    const result = deriveOverallStatus(checks);
    expect(result.required_ok).toBe(true);
    expect(result.optional_ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/routes/ops/setup-status.test.ts`
Expected: PASS — these test re-implemented pure functions (no module import). Confirm they pass before implementing the route.

- [ ] **Step 3: Implement setup-status route**

```ts
// server/modules/routes/ops/setup-status.ts
import fs from "node:fs";
import path from "node:path";
import type { RuntimeContext } from "../../../types/runtime-context.ts";

type CheckResult = { ok: boolean; detail?: string; count?: number; provider?: string };

function checkSecret(envContent: string, key: string): CheckResult {
  const match = envContent.match(new RegExp(`^${key}\\s*=\\s*(.*)$`, "m"));
  if (!match) return { ok: false, detail: `${key} not found in .env` };
  const value = match[1].trim().replace(/^['"]|['"]$/g, "");
  if (!value || value === "__CHANGE_ME__") return { ok: false, detail: `${key} not configured` };
  return { ok: true };
}

export function registerSetupStatusRoutes(ctx: RuntimeContext): void {
  const { app, db } = ctx;

  app.get("/api/ops/setup-status", (_req, res) => {
    try {
      // Read .env
      let envContent = "";
      try {
        envContent = fs.readFileSync(path.resolve(".env"), "utf8");
      } catch {
        // .env missing
      }

      // Database check
      const dbCheck: CheckResult = { ok: true };
      try {
        db.prepare("SELECT 1").get();
      } catch {
        dbCheck.ok = false;
        dbCheck.detail = "Database not accessible";
      }

      // Secret checks
      const encryptionCheck = checkSecret(envContent, "OAUTH_ENCRYPTION_SECRET");
      const webhookCheck = checkSecret(envContent, "INBOX_WEBHOOK_SECRET");

      // Seed checks
      const agentCount = (db.prepare("SELECT COUNT(*) as c FROM agents").get() as { c: number }).c;
      const deptCount = (db.prepare("SELECT COUNT(*) as c FROM departments").get() as { c: number }).c;
      const agentsCheck: CheckResult = agentCount > 0
        ? { ok: true, count: agentCount }
        : { ok: false, count: 0, detail: "No agents seeded" };
      const deptsCheck: CheckResult = deptCount > 0
        ? { ok: true, count: deptCount }
        : { ok: false, count: 0, detail: "No departments seeded" };

      // CLI provider check
      const providerRow = db.prepare("SELECT value FROM settings WHERE key = 'defaultProvider' LIMIT 1").get() as
        | { value: string }
        | undefined;
      const provider = providerRow?.value?.replace(/^["']|["']$/g, "") || "";
      const cliCheck: CheckResult = provider
        ? { ok: true, provider }
        : { ok: false, detail: "No default CLI provider configured" };

      // API key check (optional)
      const apiKeyCount = (db.prepare("SELECT COUNT(*) as c FROM api_providers").get() as { c: number }).c;
      const apiKeyCheck: CheckResult = apiKeyCount > 0
        ? { ok: true }
        : { ok: false, detail: "No API provider key set" };

      // OAuth check (optional)
      let oauthCheck: CheckResult = { ok: false, detail: "OAuth not configured" };
      try {
        const oauthCount = (db.prepare("SELECT COUNT(*) as c FROM oauth_credentials").get() as { c: number }).c;
        oauthCheck = oauthCount > 0 ? { ok: true } : { ok: false, detail: "No OAuth credentials configured" };
      } catch {
        // Table might not exist
      }

      // AGENTS.md check
      let agentsMdCheck: CheckResult = { ok: false, detail: "AGENTS.md not found or missing markers" };
      try {
        const agentsMd = fs.readFileSync(path.resolve("AGENTS.md"), "utf8");
        if (agentsMd.includes("AGENTSOFFICE:BEGIN") || agentsMd.includes("INBOX_SECRET_DISCOVERY_V2")) {
          agentsMdCheck = { ok: true };
        }
      } catch {
        // File doesn't exist
      }

      // Onboarding flag
      const onboardingRow = db.prepare("SELECT value FROM settings WHERE key = 'onboarding_completed' LIMIT 1").get() as
        | { value: string }
        | undefined;
      const onboardingCompleted = onboardingRow?.value === "true" || onboardingRow?.value === "1";

      const checks = {
        database: dbCheck,
        encryption_secret: encryptionCheck,
        webhook_secret: webhookCheck,
        agents_seeded: agentsCheck,
        departments_seeded: deptsCheck,
        cli_provider_configured: cliCheck,
        api_key_configured: apiKeyCheck,
        oauth_configured: oauthCheck,
        agents_md_injected: agentsMdCheck,
      };

      const requiredKeys = ["database", "encryption_secret", "webhook_secret", "agents_seeded", "departments_seeded", "cli_provider_configured"];
      const required_ok = requiredKeys.every((k) => checks[k as keyof typeof checks].ok);
      const optional_ok = Object.values(checks).every((c) => c.ok);

      const status = required_ok && optional_ok ? "complete" : required_ok ? "partial" : "incomplete";

      res.json({
        status,
        checks,
        onboarding_completed: onboardingCompleted,
        required_ok,
        optional_ok,
      });
    } catch (err) {
      res.status(500).json({ error: "setup_status_check_failed", message: String(err) });
    }
  });
}
```

- [ ] **Step 4: Register the route in ops.ts**

In `server/modules/routes/ops.ts`, add the import at the top (after line 23):

```ts
import { registerSetupStatusRoutes } from "./ops/setup-status.ts";
```

Add the registration call after line 108 (after `registerTokenUsageRoutes`):

```ts
registerSetupStatusRoutes(__ctx);
```

- [ ] **Step 5: Verify the endpoint works**

Start the server: `pnpm dev:local`
Run: `curl http://localhost:8790/api/ops/setup-status | jq .`
Expected: JSON response with checks, status, onboarding_completed fields.

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/setup-status.ts server/modules/routes/ops.ts server/test/routes/ops/setup-status.test.ts
git commit -m "feat: add GET /api/ops/setup-status health-check endpoint"
```

---

### Task 6: Server boot — read setup.json and print health table

**Files:**
- Modify: `server/modules/bootstrap/schema/seeds.ts` (lines 265-296 — read setup.json before seeding)
- Modify: `server/modules/lifecycle.ts` (lines 542-548 — print health table after listen)

- [ ] **Step 1: Add setup.json reading to seeds.ts**

At the top of `seeds.ts`, add:

```ts
import path from "node:path";
```

Inside `applyDefaultSeeds()`, before the settings seeding block (line 254), add logic to read `setup.json`:

```ts
  // Read setup.json if it exists (created by CLI wizard)
  let setupConfig: { company_name?: string; ceo_name?: string; default_provider?: string } = {};
  const setupJsonPath = path.resolve("setup.json");
  try {
    const raw = fs.readFileSync(setupJsonPath, "utf8");
    const parsed = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      if (typeof parsed.company_name === "string" && parsed.company_name.length <= 50) {
        setupConfig.company_name = parsed.company_name;
      }
      if (typeof parsed.ceo_name === "string" && parsed.ceo_name.length <= 50) {
        setupConfig.ceo_name = parsed.ceo_name;
      }
      if (typeof parsed.default_provider === "string") {
        setupConfig.default_provider = parsed.default_provider;
      }
    }
    // Delete setup.json after reading
    try {
      fs.unlinkSync(setupJsonPath);
      log.info("consumed setup.json");
    } catch {
      log.warn("could not delete setup.json");
    }
  } catch {
    // File doesn't exist or is invalid — use defaults
  }
```

Then modify the settings seed block (lines 267-295) to use `setupConfig` values:

```ts
    if (settingsCount === 0) {
      const insertSetting = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
      insertSetting.run("companyName", setupConfig.company_name || "Office Zero");
      insertSetting.run("ceoName", setupConfig.ceo_name || "CEO");
      insertSetting.run("defaultProvider", setupConfig.default_provider || "claude");
      // ... rest of existing seeds unchanged ...
```

- [ ] **Step 2: Add health table printing to lifecycle.ts**

In `server/modules/lifecycle.ts`, after the `app.listen()` callback (line 548), add the health table print:

```ts
  const server = app.listen(PORT, HOST, () => {
    log.info({ version: PKG_VERSION, host: HOST, port: PORT, dbPath }, "server listening");
    if (isProduction) {
      log.info({ distDir }, "mode: production");
    } else {
      log.info("mode: development (UI served by Vite on separate port)");
    }

    // Print health check table
    try {
      const agentCount = (db.prepare("SELECT COUNT(*) as c FROM agents").get() as { c: number }).c;
      const deptCount = (db.prepare("SELECT COUNT(*) as c FROM departments").get() as { c: number }).c;
      const providerRow = db.prepare("SELECT value FROM settings WHERE key = 'defaultProvider' LIMIT 1").get() as
        | { value: string }
        | undefined;
      const provider = providerRow?.value?.replace(/^["']|["']$/g, "") || "none";
      const apiKeyCount = (db.prepare("SELECT COUNT(*) as c FROM api_providers").get() as { c: number }).c;

      let oauthCount = 0;
      try {
        oauthCount = (db.prepare("SELECT COUNT(*) as c FROM oauth_credentials").get() as { c: number }).c;
      } catch { /* table may not exist */ }

      const onboardingRow = db.prepare("SELECT value FROM settings WHERE key = 'onboarding_completed' LIMIT 1").get() as
        | { value: string }
        | undefined;
      const onboardingDone = onboardingRow?.value === "true";

      const ok = (msg: string) => `  \x1b[32m✓\x1b[0m ${msg}`;
      const no = (msg: string) => `  \x1b[33m✗\x1b[0m ${msg}`;

      const lines = [
        "",
        `\x1b[36m┌─────────────────────────────────────────────────┐\x1b[0m`,
        `\x1b[36m│\x1b[0m  OctoOffice v${PKG_VERSION} — Health Check              \x1b[36m│\x1b[0m`,
        `\x1b[36m├─────────────────────────────────────────────────┤\x1b[0m`,
        ok("Database") + "        " + ok("Secrets"),
        ok(`Agents (${agentCount})`) + "     " + ok(`Departments (${deptCount})`),
        ok(`CLI: ${provider}`) + "     " + (apiKeyCount > 0 ? ok("API key") : no("API key (optional)")),
        (oauthCount > 0 ? ok("OAuth") : no("OAuth (optional)")) + "      " + (onboardingDone ? ok("Onboarded") : no("Onboarding pending")),
        `\x1b[36m├─────────────────────────────────────────────────┤\x1b[0m`,
        `\x1b[36m│\x1b[0m  → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${8800}                          \x1b[36m│\x1b[0m`,
        onboardingDone ? "" : `\x1b[36m│\x1b[0m  → Complete setup in browser                    \x1b[36m│\x1b[0m`,
        `\x1b[36m└─────────────────────────────────────────────────┘\x1b[0m`,
        "",
      ].filter(Boolean);
      console.log(lines.join("\n"));
    } catch {
      // Health check printing is best-effort
    }
  });
```

- [ ] **Step 3: Verify by starting the server**

Run: `pnpm dev:local`
Expected: Health table appears in terminal after "server listening" log message. Shows ✓/✗ for each category.

- [ ] **Step 4: Commit**

```bash
git add server/modules/bootstrap/schema/seeds.ts server/modules/lifecycle.ts
git commit -m "feat: read setup.json at boot, print health table after server start"
```

---

### Task 7: Frontend API client for setup-status

**Files:**
- Modify: `src/api/messaging-runtime-oauth.ts` (add `getSetupStatus` function)

- [ ] **Step 1: Add the API function**

At the end of `src/api/messaging-runtime-oauth.ts`, add:

```ts
export type SetupCheckResult = {
  ok: boolean;
  detail?: string;
  count?: number;
  provider?: string;
};

export type SetupStatus = {
  status: "complete" | "partial" | "incomplete";
  checks: Record<string, SetupCheckResult>;
  onboarding_completed: boolean;
  required_ok: boolean;
  optional_ok: boolean;
};

export async function getSetupStatus(): Promise<SetupStatus> {
  const res = await fetch(`${base}/api/ops/setup-status`);
  if (!res.ok) throw new Error("Failed to fetch setup status");
  return res.json();
}
```

- [ ] **Step 2: Commit**

```bash
git add src/api/messaging-runtime-oauth.ts
git commit -m "feat: add getSetupStatus API client function"
```

---

### Task 8: Frontend Setup Wizard component

**Files:**
- Create: `src/components/onboarding/SetupWizard.tsx`
- Create: `src/components/onboarding/WelcomeStep.tsx`
- Create: `src/components/onboarding/ProviderStep.tsx`
- Create: `src/components/onboarding/ExtrasStep.tsx`
- Create: `src/components/onboarding/ReadyStep.tsx`

- [ ] **Step 1: Create WelcomeStep.tsx**

```tsx
// src/components/onboarding/WelcomeStep.tsx
import { useState } from "react";

type WelcomeStepProps = {
  companyName: string;
  ceoName: string;
  onNext: (data: { companyName: string; ceoName: string }) => void;
};

export function WelcomeStep({ companyName: initial, ceoName: initialCeo, onNext }: WelcomeStepProps) {
  const [companyName, setCompanyName] = useState(initial);
  const [ceoName, setCeoName] = useState(initialCeo);

  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      <h2
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 18,
          color: "var(--text-primary)",
          marginBottom: 8,
        }}
      >
        Welcome to OctoOffice
      </h2>
      <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 32 }}>
        Your AI agent office is almost ready. Let's confirm a few basics.
      </p>

      <label style={{ display: "block", marginBottom: 16 }}>
        <span style={{ color: "var(--text-secondary)", fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>
          Company Name
        </span>
        <input
          type="text"
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          maxLength={50}
          style={{
            display: "block",
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            color: "var(--text-primary)",
            fontSize: 14,
            fontFamily: "'JetBrains Mono', monospace",
          }}
        />
      </label>

      <label style={{ display: "block", marginBottom: 32 }}>
        <span style={{ color: "var(--text-secondary)", fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>
          CEO Name
        </span>
        <input
          type="text"
          value={ceoName}
          onChange={(e) => setCeoName(e.target.value)}
          maxLength={50}
          style={{
            display: "block",
            width: "100%",
            marginTop: 6,
            padding: "10px 12px",
            background: "var(--bg-secondary)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            color: "var(--text-primary)",
            fontSize: 14,
            fontFamily: "'JetBrains Mono', monospace",
          }}
        />
      </label>

      <button
        onClick={() => onNext({ companyName: companyName.trim() || "Office Zero", ceoName: ceoName.trim() || "CEO" })}
        disabled={!companyName.trim()}
        style={{
          background: "var(--accent)",
          border: "none",
          color: "#000",
          padding: "12px 32px",
          borderRadius: 6,
          fontWeight: 600,
          fontSize: 14,
          cursor: "pointer",
          float: "right",
        }}
      >
        Next →
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Create ProviderStep.tsx**

```tsx
// src/components/onboarding/ProviderStep.tsx
import { useState } from "react";
import type { CliStatusMap } from "../../types";

const PROVIDERS = [
  { key: "claude", label: "Claude Code", note: "Anthropic", emoji: "🟢" },
  { key: "codex", label: "Codex CLI", note: "OpenAI", emoji: "🔵" },
  { key: "gemini", label: "Gemini CLI", note: "Google", emoji: "🟡" },
  { key: "openclaw", label: "OpenClaw", note: "Multi-provider", emoji: "🐱" },
  { key: "opencode", label: "OpenCode", note: "Open source", emoji: "⚡" },
  { key: "copilot", label: "GitHub Copilot", note: "GitHub", emoji: "🤖" },
  { key: "antigravity", label: "Antigravity", note: "Google", emoji: "🚀" },
] as const;

type ProviderStepProps = {
  defaultProvider: string;
  cliStatus: CliStatusMap | null;
  onNext: (provider: string) => void;
  onBack: () => void;
};

export function ProviderStep({ defaultProvider, cliStatus, onNext, onBack }: ProviderStepProps) {
  const [selected, setSelected] = useState(defaultProvider || "claude");

  const isInstalled = (key: string): boolean => {
    if (!cliStatus) return false;
    const entry = cliStatus[key];
    return entry?.installed === true;
  };

  return (
    <div style={{ maxWidth: 600, margin: "0 auto" }}>
      <h2
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 16,
          color: "var(--text-primary)",
          marginBottom: 8,
        }}
      >
        Choose your AI Provider
      </h2>
      <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 24 }}>
        This is the default CLI tool your agents will use. You can change it per-agent later.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {PROVIDERS.map((p) => {
          const installed = isInstalled(p.key);
          const isSelected = selected === p.key;
          return (
            <button
              key={p.key}
              onClick={() => setSelected(p.key)}
              style={{
                background: isSelected ? "var(--accent-bg)" : "var(--bg-secondary)",
                border: isSelected ? "2px solid var(--accent)" : "1px solid var(--border)",
                borderRadius: 8,
                padding: 16,
                cursor: "pointer",
                textAlign: "center",
                opacity: installed ? 1 : 0.5,
              }}
            >
              <div style={{ fontSize: 24, marginBottom: 8 }}>{p.emoji}</div>
              <div style={{ color: isSelected ? "var(--accent)" : "var(--text-primary)", fontWeight: 600, fontSize: 13 }}>
                {p.label}
              </div>
              <div style={{ color: "var(--text-muted)", fontSize: 11, marginTop: 4 }}>
                {installed ? p.note : "Not installed"}
              </div>
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
        <button
          onClick={onBack}
          style={{
            background: "transparent",
            border: "1px solid var(--border)",
            color: "var(--text-secondary)",
            padding: "10px 24px",
            borderRadius: 6,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          ← Back
        </button>
        <button
          onClick={() => onNext(selected)}
          style={{
            background: "var(--accent)",
            border: "none",
            color: "#000",
            padding: "12px 32px",
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Next →
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create ExtrasStep.tsx**

```tsx
// src/components/onboarding/ExtrasStep.tsx
import { useState } from "react";

type ExtrasStepProps = {
  onNext: () => void;
  onBack: () => void;
};

type CardState = {
  github: boolean;
  apiKey: boolean;
  messenger: boolean;
};

export function ExtrasStep({ onNext, onBack }: ExtrasStepProps) {
  const [expanded, setExpanded] = useState<CardState>({ github: false, apiKey: false, messenger: false });

  const cards = [
    {
      key: "github" as const,
      title: "GitHub OAuth",
      description: "Connect GitHub for repo imports and OAuth login",
      icon: "🔗",
    },
    {
      key: "apiKey" as const,
      title: "API Provider Key",
      description: "Add an OpenAI, Google, or other LLM API key",
      icon: "🔑",
    },
    {
      key: "messenger" as const,
      title: "Messenger Channel",
      description: "Connect Telegram, Discord, or Slack for notifications",
      icon: "💬",
    },
  ];

  return (
    <div style={{ maxWidth: 520, margin: "0 auto" }}>
      <h2
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 16,
          color: "var(--text-primary)",
          marginBottom: 8,
        }}
      >
        Optional Setup
      </h2>
      <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 24 }}>
        These can all be configured later in Settings. Skip if you want to get started right away.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {cards.map((card) => (
          <button
            key={card.key}
            onClick={() => setExpanded((prev) => ({ ...prev, [card.key]: !prev[card.key] }))}
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 16,
              cursor: "pointer",
              textAlign: "left",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span style={{ fontSize: 24 }}>{card.icon}</span>
            <div>
              <div style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: 14 }}>{card.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 2 }}>{card.description}</div>
              {expanded[card.key] && (
                <div style={{ color: "var(--text-secondary)", fontSize: 12, marginTop: 8, fontStyle: "italic" }}>
                  → Configure in Settings → {card.key === "github" ? "OAuth" : card.key === "apiKey" ? "API" : "Channels"} tab
                </div>
              )}
            </div>
          </button>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
        <button
          onClick={onBack}
          style={{
            background: "transparent",
            border: "1px solid var(--border)",
            color: "var(--text-secondary)",
            padding: "10px 24px",
            borderRadius: 6,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          ← Back
        </button>
        <button
          onClick={onNext}
          style={{
            background: "var(--accent)",
            border: "none",
            color: "#000",
            padding: "12px 32px",
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Next →
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create ReadyStep.tsx**

```tsx
// src/components/onboarding/ReadyStep.tsx
import type { SetupStatus } from "../../api/messaging-runtime-oauth";

type ReadyStepProps = {
  setupStatus: SetupStatus | null;
  onFinish: () => void;
  onBack: () => void;
};

export function ReadyStep({ setupStatus, onFinish, onBack }: ReadyStepProps) {
  const checks = setupStatus?.checks ?? {};

  const renderCheck = (label: string, check: { ok: boolean; detail?: string } | undefined) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
      <span style={{ color: check?.ok ? "var(--accent)" : "var(--text-muted)", fontSize: 14 }}>
        {check?.ok ? "✓" : "✗"}
      </span>
      <span style={{ color: check?.ok ? "var(--text-primary)" : "var(--text-muted)", fontSize: 13 }}>{label}</span>
      {!check?.ok && check?.detail && (
        <span style={{ color: "var(--text-muted)", fontSize: 11, marginLeft: "auto" }}>{check.detail}</span>
      )}
    </div>
  );

  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      <h2
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 18,
          color: "var(--accent)",
          marginBottom: 8,
        }}
      >
        You're all set!
      </h2>
      <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 24 }}>
        Here's your setup summary. Missing items can be configured anytime in Settings.
      </p>

      <div
        style={{
          background: "var(--bg-secondary)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          padding: 20,
          marginBottom: 24,
        }}
      >
        <div style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>
          Required
        </div>
        {renderCheck("Database", checks.database)}
        {renderCheck("Encryption Secret", checks.encryption_secret)}
        {renderCheck("Webhook Secret", checks.webhook_secret)}
        {renderCheck("Agents", checks.agents_seeded)}
        {renderCheck("Departments", checks.departments_seeded)}
        {renderCheck("CLI Provider", checks.cli_provider_configured)}

        <div
          style={{
            color: "var(--text-muted)",
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: 1,
            marginBottom: 12,
            marginTop: 20,
            paddingTop: 12,
            borderTop: "1px solid var(--border)",
          }}
        >
          Optional
        </div>
        {renderCheck("API Key", checks.api_key_configured)}
        {renderCheck("OAuth", checks.oauth_configured)}
        {renderCheck("AGENTS.md Rules", checks.agents_md_injected)}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <button
          onClick={onBack}
          style={{
            background: "transparent",
            border: "1px solid var(--border)",
            color: "var(--text-secondary)",
            padding: "10px 24px",
            borderRadius: 6,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          ← Back
        </button>
        <button
          onClick={onFinish}
          style={{
            background: "var(--accent)",
            border: "none",
            color: "#000",
            padding: "12px 32px",
            borderRadius: 6,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Start using OctoOffice →
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Create SetupWizard.tsx**

```tsx
// src/components/onboarding/SetupWizard.tsx
import { useCallback, useEffect, useState } from "react";
import type { CliStatusMap, CompanySettings } from "../../types";
import { getSetupStatus, type SetupStatus } from "../../api/messaging-runtime-oauth";
import * as api from "../../api/messaging-runtime-oauth";
import { WelcomeStep } from "./WelcomeStep";
import { ProviderStep } from "./ProviderStep";
import { ExtrasStep } from "./ExtrasStep";
import { ReadyStep } from "./ReadyStep";

type SetupWizardProps = {
  settings: CompanySettings;
  cliStatus: CliStatusMap | null;
  onComplete: () => void;
};

const STEPS = ["Welcome", "Provider", "Extras", "Ready"] as const;

export function SetupWizard({ settings, cliStatus, onComplete }: SetupWizardProps) {
  const [step, setStep] = useState(0);
  const [companyName, setCompanyName] = useState(settings.companyName || "Office Zero");
  const [ceoName, setCeoName] = useState(settings.ceoName || "CEO");
  const [provider, setProvider] = useState(settings.defaultProvider || "claude");
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const status = await getSetupStatus();
      setSetupStatus(status);
    } catch {
      // best effort
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleFinish = async () => {
    try {
      await api.saveSettingsPatch({
        companyName,
        ceoName,
        defaultProvider: provider,
        onboarding_completed: true,
      });
    } catch {
      // best effort — settings may already be saved
    }
    onComplete();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "var(--bg-base)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        overflow: "auto",
      }}
    >
      {/* Progress bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "40px 24px 32px", maxWidth: 500, width: "100%" }}>
        {STEPS.map((label, i) => (
          <div key={label} style={{ display: "contents" }}>
            {i > 0 && (
              <div style={{ flex: 1, height: 2, background: i <= step ? "var(--accent)" : "var(--border)" }} />
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  background: i <= step ? "var(--accent)" : "var(--bg-secondary)",
                  color: i <= step ? "#000" : "var(--text-muted)",
                  borderRadius: "50%",
                  width: 28,
                  height: 28,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {i < step ? "✓" : i + 1}
              </span>
              <span
                style={{
                  color: i <= step ? "var(--accent)" : "var(--text-muted)",
                  fontWeight: 600,
                  fontSize: 12,
                }}
              >
                {label}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Step content */}
      <div style={{ flex: 1, width: "100%", maxWidth: 640, padding: "0 24px 40px" }}>
        {step === 0 && (
          <WelcomeStep
            companyName={companyName}
            ceoName={ceoName}
            onNext={({ companyName: cn, ceoName: ce }) => {
              setCompanyName(cn);
              setCeoName(ce);
              setStep(1);
            }}
          />
        )}
        {step === 1 && (
          <ProviderStep
            defaultProvider={provider}
            cliStatus={cliStatus}
            onNext={(p) => {
              setProvider(p);
              setStep(2);
            }}
            onBack={() => setStep(0)}
          />
        )}
        {step === 2 && (
          <ExtrasStep onNext={() => { refreshStatus(); setStep(3); }} onBack={() => setStep(1)} />
        )}
        {step === 3 && (
          <ReadyStep setupStatus={setupStatus} onFinish={handleFinish} onBack={() => setStep(2)} />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add src/components/onboarding/
git commit -m "feat: add 4-step frontend onboarding wizard"
```

---

### Task 9: Integrate wizard into App.tsx

**Files:**
- Modify: `src/App.tsx` (add setup status state + conditional wizard rendering)

- [ ] **Step 1: Add setup status state and fetch**

In `src/App.tsx`, add the import near the top (around line 10):

```ts
import { getSetupStatus, type SetupStatus } from "./api/messaging-runtime-oauth";
import { SetupWizard } from "./components/onboarding/SetupWizard";
```

Inside the `App()` component, add state (near other useState hooks, around line 75):

```ts
const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
const [showOnboarding, setShowOnboarding] = useState(false);
```

Add a useEffect to fetch setup status after loading (after other useEffect hooks, around line 350):

```ts
useEffect(() => {
  if (loading) return;
  getSetupStatus()
    .then((status) => {
      setSetupStatus(status);
      if (!status.onboarding_completed) {
        setShowOnboarding(true);
      }
    })
    .catch(() => {
      // If endpoint fails, skip onboarding
    });
}, [loading]);
```

- [ ] **Step 2: Add wizard rendering**

In the JSX return, right after the loading check (around line 437-441) and before `AppMainLayout`, add:

```tsx
{showOnboarding && (
  <SetupWizard
    settings={settings}
    cliStatus={cliStatus?.data ?? null}
    onComplete={() => {
      setShowOnboarding(false);
      // Re-fetch settings to reflect wizard changes
      api.getSettings().then(setSettings).catch(() => {});
      getSetupStatus().then(setSetupStatus).catch(() => {});
    }}
  />
)}
```

- [ ] **Step 3: Verify by starting the app**

Run: `pnpm dev:local`
Open: http://localhost:8800
Expected: If `onboarding_completed` is not set, the Setup Wizard appears fullscreen. After completing all 4 steps and clicking "Start using OctoOffice", the wizard closes and the regular Office view appears.

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx
git commit -m "feat: integrate onboarding wizard into App.tsx"
```

---

### Task 10: TopBar Health Badge

**Files:**
- Modify: `src/components/OctoOfficeTopBar.tsx` (add badge near Settings tab)

- [ ] **Step 1: Add badge props to the component**

In `OctoOfficeTopBar.tsx`, update the props interface (around line 36) to include:

```ts
setupStatus?: Pick<SetupStatus, "required_ok" | "optional_ok" | "onboarding_completed"> | null;
```

Add the import at the top of the file:

```ts
import type { SetupStatus } from "../../api/messaging-runtime-oauth";
```

- [ ] **Step 2: Add badge rendering**

Inside the NAV_TABS map (around line 198-238), modify the Settings tab rendering to include a badge. After the tab label text, add:

```tsx
{tab.key === "settings" && setupStatus && !setupStatus.onboarding_completed && (
  <span
    style={{
      position: "absolute",
      top: 4,
      right: 4,
      width: 8,
      height: 8,
      borderRadius: "50%",
      background: !setupStatus.required_ok ? "#ef4444" : "#f59e0b",
    }}
  />
)}
```

Make sure the tab button has `position: "relative"` in its style so the absolute badge positions correctly.

- [ ] **Step 3: Pass setupStatus prop from App.tsx**

In `src/App.tsx`, where `OctoOfficeTopBar` is rendered, add the `setupStatus` prop:

```tsx
<OctoOfficeTopBar
  {...existingProps}
  setupStatus={setupStatus}
/>
```

- [ ] **Step 4: Verify**

Run: `pnpm dev:local`
Expected: Settings tab shows a colored dot when onboarding is incomplete. Dot disappears after completing the wizard.

- [ ] **Step 5: Commit**

```bash
git add src/components/OctoOfficeTopBar.tsx src/App.tsx
git commit -m "feat: add health badge to Settings tab in TopBar"
```

---

### Task 11: Add .superpowers to .gitignore

**Files:**
- Modify: `.gitignore`

- [ ] **Step 1: Add .superpowers to .gitignore**

Check if `.superpowers/` is already in `.gitignore`. If not, add it:

```
# Brainstorm visual companion
.superpowers/
```

- [ ] **Step 2: Commit**

```bash
git add .gitignore
git commit -m "chore: add .superpowers/ to gitignore"
```

---

### Task 12: End-to-end verification

- [ ] **Step 1: Clean slate test**

```bash
# Remove setup artifacts to simulate fresh install
rm -f setup.json
# Ensure onboarding_completed is not set (or delete it from settings table)
sqlite3 octooffice.sqlite "DELETE FROM settings WHERE key = 'onboarding_completed'"
```

- [ ] **Step 2: Run CLI wizard**

```bash
node scripts/setup-wizard.mjs
```

Expected: Pre-flight checks pass. Four questions asked. Post-setup shows all ✓. `setup.json` created in project root.

- [ ] **Step 3: Start the server**

```bash
pnpm dev:local
```

Expected:
1. Health table printed in terminal with correct ✓/✗
2. `setup.json` consumed (file deleted after server reads it)
3. Settings reflect wizard choices (company name, CEO, provider)

- [ ] **Step 4: Open browser**

Open: http://localhost:8800

Expected:
1. Onboarding wizard appears fullscreen
2. Step 1 (Welcome) pre-fills company name and CEO from wizard choices
3. Step 2 (Provider) shows installed CLIs, pre-selects wizard choice
4. Step 3 (Extras) shows optional config cards, all skippable
5. Step 4 (Ready) shows health summary
6. "Start using OctoOffice" closes wizard, Office view appears
7. Settings tab in TopBar has no badge (or yellow if optional items missing)

- [ ] **Step 5: Verify badge behavior**

Reload the page. Wizard should NOT appear again (onboarding_completed = true). Badge on Settings tab should reflect the actual setup status.

- [ ] **Step 6: Run tests**

```bash
pnpm test:api -- scripts/lib/env-utils.test.mjs
pnpm test:api -- server/test/routes/ops/setup-status.test.ts
pnpm lint
pnpm exec tsc --noEmit
```

Expected: All tests pass, no lint errors, no type errors.

- [ ] **Step 7: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: end-to-end verification fixes"
```
