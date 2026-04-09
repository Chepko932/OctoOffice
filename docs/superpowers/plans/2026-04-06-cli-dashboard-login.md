# CLI Dashboard Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Claude, Codex, and Gemini CLI authentication directly from the OctoOffice dashboard (onboarding + settings) by spawning CLI login subprocesses and presenting parsed OAuth URLs in a modal UI.

**Architecture:** Backend spawns CLI login commands as subprocesses, parses stdout for OAuth URLs/device codes, and exposes them via REST endpoints. Frontend shows a reusable modal with the parsed auth info and polls for completion. Token expiry is detected passively at agent-spawn time and surfaced via WebSocket events.

**Tech Stack:** Express 5, Node.js child_process, React 19, WebSocket (ws), Vitest + supertest

**Spec:** `docs/superpowers/specs/2026-04-05-cli-dashboard-login-design.md`

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `server/modules/routes/ops/cli-auth/parsers.ts` | Provider-specific stdout parsers (regex extraction of URLs/device codes) |
| `server/modules/routes/ops/cli-auth/cli-auth-runner.ts` | Subprocess lifecycle management (spawn, track, kill, cleanup) |
| `server/modules/routes/ops/cli-auth/routes.ts` | Express route handlers for `/api/ops/cli-auth/*` |
| `server/test/routes/ops/cli-auth/parsers.test.ts` | Unit tests for stdout parsers |
| `server/test/routes/ops/cli-auth/cli-auth-runner.test.ts` | Unit tests for subprocess runner |
| `server/test/routes/ops/cli-auth/routes.test.ts` | Integration tests for route handlers |
| `src/components/cli-auth/CliAuthModal.tsx` | Main modal component — orchestrates per-provider flow |
| `src/components/cli-auth/CliAuthDeviceFlow.tsx` | Shows verification URL + device code + polling status |
| `src/components/cli-auth/CliAuthApiKeyFlow.tsx` | API key input for Codex fallback |
| `src/components/cli-auth/CliAuthMethodPicker.tsx` | "ChatGPT Account" vs "API Key" choice (Codex only) |
| `src/components/cli-auth/__tests__/CliAuthModal.test.tsx` | Frontend unit tests |

### Modified Files

| File | Change |
|------|--------|
| `server/modules/routes/ops.ts` | Import + register CLI auth routes |
| `server/modules/workflow/agents/providers/usage-cli-tools.ts` | Add `checkTokenFreshness()` function |
| `server/modules/workflow/agents/providers/types.ts` | Add `TokenFreshness` type |
| `server/modules/workflow/agents/cli-runtime.ts` | Add token expiry check before agent spawn |
| `src/api/messaging-runtime-oauth.ts` | Add API client functions for CLI auth endpoints |
| `src/types/index.ts` | Add `CliAuthProvider`, `CliAuthStartResult`, `CliAuthStatusResult` types |
| `src/components/settings/CliSettingsTab.tsx` | Add "Login" / "Re-authenticate" button per provider |
| `src/components/onboarding/ProviderStep.tsx` | Add "Authenticate" button on provider cards |

---

### Task 1: Stdout Parsers

**Files:**
- Create: `server/modules/routes/ops/cli-auth/parsers.ts`
- Test: `server/test/routes/ops/cli-auth/parsers.test.ts`

- [ ] **Step 1: Write failing tests for all three parsers**

```typescript
// server/test/routes/ops/cli-auth/parsers.test.ts
import { describe, it, expect } from "vitest";
import { parseClaudeOutput, parseCodexOutput, parseGeminiOutput } from "../../../../modules/routes/ops/cli-auth/parsers.ts";

describe("parseClaudeOutput", () => {
  it("extracts OAuth URL from claude auth login stdout", () => {
    const stdout =
      'Opening browser to sign in…\nIf the browser didn\'t open, visit: https://claude.com/cai/oauth/authorize?code=true&client_id=9d1c250a&response_type=code&redirect_uri=https%3A%2F%2Fplatform.claude.com%2Foauth%2Fcode%2Fcallback&scope=org%3Acreate_api_key&code_challenge=X_toWY5f&code_challenge_method=S256&state=pwjSFn70';
    const result = parseClaudeOutput(stdout);
    expect(result.verificationUrl).toMatch(/^https:\/\/claude\.com\/cai\/oauth\/authorize\?/);
    expect(result.deviceCode).toBeNull();
  });

  it("returns nulls when stdout has no URL", () => {
    const result = parseClaudeOutput("Some unexpected output");
    expect(result.verificationUrl).toBeNull();
    expect(result.deviceCode).toBeNull();
  });
});

describe("parseCodexOutput", () => {
  it("extracts device code and verification URL", () => {
    const stdout = "Enter this code: ABCD-1234\nVisit: https://auth.openai.com/device\nWaiting for authentication...";
    const result = parseCodexOutput(stdout);
    expect(result.verificationUrl).toBe("https://auth.openai.com/device");
    expect(result.deviceCode).toBe("ABCD-1234");
  });

  it("extracts URL-only output (no device code)", () => {
    const stdout = "Opening browser to: https://auth.openai.com/authorize?client_id=abc";
    const result = parseCodexOutput(stdout);
    expect(result.verificationUrl).toMatch(/^https:\/\/auth\.openai\.com/);
    expect(result.deviceCode).toBeNull();
  });

  it("returns nulls for empty output", () => {
    const result = parseCodexOutput("");
    expect(result.verificationUrl).toBeNull();
    expect(result.deviceCode).toBeNull();
  });
});

describe("parseGeminiOutput", () => {
  it("extracts Google OAuth URL", () => {
    const stdout =
      "To authenticate, visit:\nhttps://accounts.google.com/o/oauth2/v2/auth?client_id=abc&scope=email&response_type=code";
    const result = parseGeminiOutput(stdout);
    expect(result.verificationUrl).toMatch(/^https:\/\/accounts\.google\.com/);
    expect(result.deviceCode).toBeNull();
  });

  it("returns nulls for unrecognized output", () => {
    const result = parseGeminiOutput("Error: network unavailable");
    expect(result.verificationUrl).toBeNull();
    expect(result.deviceCode).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/parsers.test.ts`
Expected: FAIL — cannot resolve `parsers.ts`

- [ ] **Step 3: Implement parsers**

```typescript
// server/modules/routes/ops/cli-auth/parsers.ts

export interface ParsedAuthOutput {
  verificationUrl: string | null;
  deviceCode: string | null;
}

export function parseClaudeOutput(stdout: string): ParsedAuthOutput {
  const urlMatch = stdout.match(/(https:\/\/claude\.com\/cai\/oauth\/authorize\?[^\s]+)/);
  return {
    verificationUrl: urlMatch?.[1] ?? null,
    deviceCode: null,
  };
}

export function parseCodexOutput(stdout: string): ParsedAuthOutput {
  const codeMatch = stdout.match(/code[:\s]+([A-Z0-9]{4}-[A-Z0-9]{4})/i);
  const urlMatch = stdout.match(/(https:\/\/auth\.openai\.com[^\s]+)/);
  return {
    verificationUrl: urlMatch?.[1] ?? null,
    deviceCode: codeMatch?.[1] ?? null,
  };
}

export function parseGeminiOutput(stdout: string): ParsedAuthOutput {
  const urlMatch = stdout.match(/(https:\/\/accounts\.google\.com[^\s]+)/);
  return {
    verificationUrl: urlMatch?.[1] ?? null,
    deviceCode: null,
  };
}

const parserMap: Record<string, (stdout: string) => ParsedAuthOutput> = {
  claude: parseClaudeOutput,
  codex: parseCodexOutput,
  gemini: parseGeminiOutput,
};

export function parseProviderOutput(provider: string, stdout: string): ParsedAuthOutput {
  const parser = parserMap[provider];
  if (!parser) return { verificationUrl: null, deviceCode: null };
  return parser(stdout);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/parsers.test.ts`
Expected: PASS (all 7 tests)

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/ops/cli-auth/parsers.ts server/test/routes/ops/cli-auth/parsers.test.ts
git commit -m "feat(cli-auth): add stdout parsers for Claude, Codex, Gemini"
```

---

### Task 2: CLI Auth Runner (Subprocess Management)

**Files:**
- Create: `server/modules/routes/ops/cli-auth/cli-auth-runner.ts`
- Test: `server/test/routes/ops/cli-auth/cli-auth-runner.test.ts`

- [ ] **Step 1: Write failing tests for the runner**

```typescript
// server/test/routes/ops/cli-auth/cli-auth-runner.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CliAuthRunner, type AuthSession } from "../../../../modules/routes/ops/cli-auth/cli-auth-runner.ts";

// Mock child_process.spawn
vi.mock("node:child_process", () => {
  const EventEmitter = require("node:events").EventEmitter;
  return {
    spawn: vi.fn(() => {
      const proc = new EventEmitter();
      proc.stdout = new EventEmitter();
      proc.stderr = new EventEmitter();
      proc.pid = 12345;
      proc.kill = vi.fn();
      // Simulate async stdout emission
      setTimeout(() => {
        proc.stdout.emit(
          "data",
          Buffer.from(
            "If the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true&client_id=test",
          ),
        );
      }, 10);
      return proc;
    }),
  };
});

describe("CliAuthRunner", () => {
  let runner: CliAuthRunner;

  beforeEach(() => {
    runner = new CliAuthRunner({
      detectAllCli: vi.fn().mockResolvedValue({ claude: { installed: true, authenticated: true, version: "1.0", authHint: "" } }),
      sessionTtlMs: 5000,
    });
  });

  afterEach(() => {
    runner.dispose();
  });

  it("starts a session and returns parsed output", async () => {
    const result = await runner.startSession("claude");
    expect(result.sessionId).toBeDefined();
    expect(result.verificationUrl).toMatch(/^https:\/\/claude\.com/);
  });

  it("rejects duplicate sessions for the same provider", async () => {
    await runner.startSession("claude");
    await expect(runner.startSession("claude")).rejects.toThrow(/already running/);
  });

  it("returns session status", async () => {
    const { sessionId } = await runner.startSession("claude");
    const status = await runner.getStatus("claude", sessionId);
    expect(["pending", "success"]).toContain(status.status);
  });

  it("cancels a session", async () => {
    const { sessionId } = await runner.startSession("claude");
    const result = runner.cancelSession("claude", sessionId);
    expect(result.cancelled).toBe(true);
  });

  it("rejects unknown provider", async () => {
    await expect(runner.startSession("unknown" as any)).rejects.toThrow(/unsupported provider/i);
  });

  it("rejects invalid session ID on status check", async () => {
    const status = await runner.getStatus("claude", "nonexistent");
    expect(status.status).toBe("failed");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/cli-auth-runner.test.ts`
Expected: FAIL — cannot resolve module

- [ ] **Step 3: Implement the runner**

```typescript
// server/modules/routes/ops/cli-auth/cli-auth-runner.ts
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { parseProviderOutput, type ParsedAuthOutput } from "./parsers.ts";

export interface AuthSession {
  id: string;
  provider: string;
  process: ChildProcess;
  stdout: string;
  stderr: string;
  status: "pending" | "success" | "failed" | "timeout";
  parsed: ParsedAuthOutput;
  createdAt: number;
}

export interface StartResult {
  sessionId: string;
  verificationUrl: string | null;
  deviceCode: string | null;
  rawOutput: string;
}

export interface StatusResult {
  status: "pending" | "success" | "failed" | "timeout";
  authenticated: boolean;
  error: string | null;
}

interface CliAuthRunnerDeps {
  detectAllCli: () => Promise<Record<string, { installed: boolean; authenticated: boolean; version: string | null; authHint: string }>>;
  sessionTtlMs?: number;
}

const PROVIDER_COMMANDS: Record<string, { cmd: string; args: string[] }> = {
  claude: { cmd: "claude", args: ["auth", "login"] },
  codex: { cmd: "codex", args: ["auth", "login"] },
  gemini: { cmd: "gemini", args: ["auth", "login"] },
};

export class CliAuthRunner {
  private sessions = new Map<string, AuthSession>();
  private detectAllCli: CliAuthRunnerDeps["detectAllCli"];
  private sessionTtlMs: number;
  private cleanupTimer: ReturnType<typeof setInterval>;

  constructor(deps: CliAuthRunnerDeps) {
    this.detectAllCli = deps.detectAllCli;
    this.sessionTtlMs = deps.sessionTtlMs ?? 5 * 60 * 1000;
    this.cleanupTimer = setInterval(() => this.cleanupExpired(), 60_000);
  }

  async startSession(provider: string): Promise<StartResult> {
    const cmdDef = PROVIDER_COMMANDS[provider];
    if (!cmdDef) throw new Error(`Unsupported provider: ${provider}`);

    // Check if a session is already running for this provider
    for (const session of this.sessions.values()) {
      if (session.provider === provider && session.status === "pending") {
        throw new Error(`Auth session already running for ${provider}`);
      }
    }

    const sessionId = randomUUID();
    const proc = spawn(cmdDef.cmd, cmdDef.args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    });

    const session: AuthSession = {
      id: sessionId,
      provider,
      process: proc,
      stdout: "",
      stderr: "",
      status: "pending",
      parsed: { verificationUrl: null, deviceCode: null },
      createdAt: Date.now(),
    };

    this.sessions.set(sessionId, session);

    proc.stdout?.on("data", (chunk: Buffer) => {
      session.stdout += chunk.toString();
      session.parsed = parseProviderOutput(provider, session.stdout);
    });

    proc.stderr?.on("data", (chunk: Buffer) => {
      session.stderr += chunk.toString();
    });

    proc.on("close", async (code) => {
      if (session.status === "timeout") return; // already handled
      if (code === 0) {
        try {
          const cliResult = await this.detectAllCli();
          const providerStatus = cliResult[provider];
          session.status = providerStatus?.authenticated ? "success" : "failed";
        } catch {
          session.status = "failed";
        }
      } else {
        session.status = "failed";
      }
    });

    // Wait briefly for stdout to arrive with the URL
    await new Promise((resolve) => setTimeout(resolve, 2000));

    return {
      sessionId,
      verificationUrl: session.parsed.verificationUrl,
      deviceCode: session.parsed.deviceCode,
      rawOutput: session.stdout,
    };
  }

  async getStatus(provider: string, sessionId: string): Promise<StatusResult> {
    const session = this.sessions.get(sessionId);
    if (!session || session.provider !== provider) {
      return { status: "failed", authenticated: false, error: "Session not found" };
    }

    // If still pending, re-check if CLI is now authenticated
    if (session.status === "pending") {
      try {
        const cliResult = await this.detectAllCli();
        const providerStatus = cliResult[provider];
        if (providerStatus?.authenticated) {
          session.status = "success";
          session.process.kill("SIGTERM");
        }
      } catch {
        // ignore detection errors during polling
      }
    }

    return {
      status: session.status,
      authenticated: session.status === "success",
      error: session.status === "failed" ? session.stderr || "Authentication failed" : null,
    };
  }

  cancelSession(provider: string, sessionId: string): { cancelled: boolean } {
    const session = this.sessions.get(sessionId);
    if (!session || session.provider !== provider) {
      return { cancelled: false };
    }
    session.process.kill("SIGTERM");
    this.sessions.delete(sessionId);
    return { cancelled: true };
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.createdAt > this.sessionTtlMs) {
        if (session.status === "pending") {
          session.status = "timeout";
          session.process.kill("SIGTERM");
        }
        // Remove completed/failed/timeout sessions older than TTL
        this.sessions.delete(id);
      }
    }
  }

  dispose(): void {
    clearInterval(this.cleanupTimer);
    for (const session of this.sessions.values()) {
      session.process.kill("SIGTERM");
    }
    this.sessions.clear();
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/cli-auth-runner.test.ts`
Expected: PASS (all 6 tests)

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/ops/cli-auth/cli-auth-runner.ts server/test/routes/ops/cli-auth/cli-auth-runner.test.ts
git commit -m "feat(cli-auth): add subprocess runner for CLI login sessions"
```

---

### Task 3: Backend Routes

**Files:**
- Create: `server/modules/routes/ops/cli-auth/routes.ts`
- Modify: `server/modules/routes/ops.ts` (add import + registration at line ~74)
- Test: `server/test/routes/ops/cli-auth/routes.test.ts`

- [ ] **Step 1: Write failing route tests**

```typescript
// server/test/routes/ops/cli-auth/routes.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

// Mock the runner module
const mockStartSession = vi.fn();
const mockGetStatus = vi.fn();
const mockCancelSession = vi.fn();
vi.mock("../../../../modules/routes/ops/cli-auth/cli-auth-runner.ts", () => ({
  CliAuthRunner: vi.fn().mockImplementation(() => ({
    startSession: mockStartSession,
    getStatus: mockGetStatus,
    cancelSession: mockCancelSession,
    dispose: vi.fn(),
  })),
}));

import { registerCliAuthRoutes } from "../../../../modules/routes/ops/cli-auth/routes.ts";

describe("CLI Auth Routes", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = express();
    app.use(express.json());
    registerCliAuthRoutes({
      app,
      detectAllCli: vi.fn().mockResolvedValue({}),
    } as any);
  });

  describe("POST /api/ops/cli-auth/:provider/start", () => {
    it("returns 200 with session data for valid provider", async () => {
      mockStartSession.mockResolvedValue({
        sessionId: "test-uuid",
        verificationUrl: "https://claude.com/cai/oauth/authorize?test",
        deviceCode: null,
        rawOutput: "Opening browser...",
      });
      const res = await request(app).post("/api/ops/cli-auth/claude/start").expect(200);
      expect(res.body.sessionId).toBe("test-uuid");
      expect(res.body.verificationUrl).toMatch(/claude\.com/);
    });

    it("returns 400 for unsupported provider", async () => {
      mockStartSession.mockRejectedValue(new Error("Unsupported provider: unknown"));
      await request(app).post("/api/ops/cli-auth/unknown/start").expect(400);
    });

    it("returns 409 when session already running", async () => {
      mockStartSession.mockRejectedValue(new Error("Auth session already running for claude"));
      await request(app).post("/api/ops/cli-auth/claude/start").expect(409);
    });
  });

  describe("GET /api/ops/cli-auth/:provider/status/:sessionId", () => {
    it("returns session status", async () => {
      mockGetStatus.mockResolvedValue({ status: "pending", authenticated: false, error: null });
      const res = await request(app).get("/api/ops/cli-auth/claude/status/test-uuid").expect(200);
      expect(res.body.status).toBe("pending");
    });
  });

  describe("POST /api/ops/cli-auth/:provider/cancel/:sessionId", () => {
    it("cancels a session", async () => {
      mockCancelSession.mockReturnValue({ cancelled: true });
      const res = await request(app).post("/api/ops/cli-auth/claude/cancel/test-uuid").expect(200);
      expect(res.body.cancelled).toBe(true);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/routes.test.ts`
Expected: FAIL — cannot resolve `routes.ts`

- [ ] **Step 3: Implement route handlers**

```typescript
// server/modules/routes/ops/cli-auth/routes.ts
import type { RuntimeContext } from "../../../../types/runtime-context.ts";
import { CliAuthRunner } from "./cli-auth-runner.ts";

const VALID_PROVIDERS = ["claude", "codex", "gemini"];

export function registerCliAuthRoutes(ctx: Pick<RuntimeContext, "app" | "detectAllCli">) {
  const { app, detectAllCli } = ctx;
  const runner = new CliAuthRunner({ detectAllCli });

  app.post("/api/ops/cli-auth/:provider/start", async (req, res) => {
    const { provider } = req.params;
    if (!VALID_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    }
    try {
      const result = await runner.startSession(provider);
      res.json(result);
    } catch (err: any) {
      if (err.message?.includes("already running")) {
        return res.status(409).json({ error: err.message });
      }
      res.status(400).json({ error: err.message ?? "Failed to start auth session" });
    }
  });

  app.get("/api/ops/cli-auth/:provider/status/:sessionId", async (req, res) => {
    const { provider, sessionId } = req.params;
    const status = await runner.getStatus(provider, sessionId);
    res.json(status);
  });

  app.post("/api/ops/cli-auth/:provider/cancel/:sessionId", (req, res) => {
    const { provider, sessionId } = req.params;
    const result = runner.cancelSession(provider, sessionId);
    res.json(result);
  });

  // Codex-only: save API key directly
  app.post("/api/ops/cli-auth/codex/api-key", async (req, res) => {
    const { apiKey } = req.body;
    if (!apiKey || typeof apiKey !== "string" || !apiKey.startsWith("sk-")) {
      return res.status(400).json({ error: "Invalid API key format (must start with sk-)" });
    }
    try {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const os = await import("node:os");
      const codexDir = path.join(os.homedir(), ".codex");
      if (!fs.existsSync(codexDir)) fs.mkdirSync(codexDir, { recursive: true });
      const authPath = path.join(codexDir, "auth.json");
      let existing: Record<string, unknown> = {};
      try {
        existing = JSON.parse(fs.readFileSync(authPath, "utf8"));
      } catch {
        /* no existing file */
      }
      existing.OPENAI_API_KEY = apiKey;
      fs.writeFileSync(authPath, JSON.stringify(existing, null, 2));

      const cliResult = await detectAllCli();
      const authenticated = cliResult.codex?.authenticated ?? false;
      res.json({ authenticated });
    } catch (err: any) {
      res.status(500).json({ error: err.message ?? "Failed to save API key" });
    }
  });
}
```

- [ ] **Step 4: Run route tests to verify they pass**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/routes.test.ts`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Register routes in ops.ts**

In `server/modules/routes/ops.ts`, add import at top and registration call after line 74 (after `registerOAuthRoutes`):

Add to imports (after line 12):
```typescript
import { registerCliAuthRoutes } from "./ops/cli-auth/routes.ts";
```

Add registration (after line 74):
```typescript
registerCliAuthRoutes(__ctx);
```

- [ ] **Step 6: Run all backend tests to check for regressions**

Run: `pnpm test:api`
Expected: All existing tests pass + new tests pass

- [ ] **Step 7: Commit**

```bash
git add server/modules/routes/ops/cli-auth/routes.ts server/test/routes/ops/cli-auth/routes.test.ts server/modules/routes/ops.ts
git commit -m "feat(cli-auth): add REST endpoints for CLI auth sessions"
```

---

### Task 4: Token Freshness Check

**Files:**
- Modify: `server/modules/workflow/agents/providers/types.ts` (add type)
- Modify: `server/modules/workflow/agents/providers/usage-cli-tools.ts` (add function)
- Modify: `server/modules/workflow/agents/cli-runtime.ts` (add check before spawn)

- [ ] **Step 1: Add TokenFreshness type**

In `server/modules/workflow/agents/providers/types.ts`, add after line 68:

```typescript
export type TokenFreshness = "valid" | "expired" | "unknown";
```

- [ ] **Step 2: Write failing test for checkTokenFreshness**

Create test or add to existing test file for usage-cli-tools. Since the function reads filesystem, we test the logic with mocked deps:

```typescript
// Add to an existing or new test file: server/test/routes/ops/cli-auth/token-freshness.test.ts
import { describe, it, expect, vi } from "vitest";
import { createUsageCliTools } from "../../../../modules/workflow/agents/providers/usage-cli-tools.ts";

describe("checkTokenFreshness", () => {
  function buildTools(overrides: Partial<Parameters<typeof createUsageCliTools>[0]> = {}) {
    return createUsageCliTools({
      jsonHasKey: vi.fn().mockReturnValue(false),
      fileExistsNonEmpty: vi.fn().mockReturnValue(false),
      readClaudeToken: vi.fn().mockReturnValue(null),
      readCodexTokens: vi.fn().mockReturnValue(null),
      readGeminiCredsFromKeychain: vi.fn().mockReturnValue(null),
      freshGeminiToken: vi.fn().mockResolvedValue(null),
      getGeminiProjectId: vi.fn().mockResolvedValue(null),
      ...overrides,
    });
  }

  it("returns 'unknown' for unrecognized provider", () => {
    const tools = buildTools();
    expect(tools.checkTokenFreshness("unknown")).toBe("unknown");
  });

  it("returns 'expired' when claude token is not found", () => {
    const tools = buildTools({ readClaudeToken: vi.fn().mockReturnValue(null) });
    expect(tools.checkTokenFreshness("claude")).toBe("expired");
  });

  it("returns 'valid' when claude token exists", () => {
    const tools = buildTools({ readClaudeToken: vi.fn().mockReturnValue("some-token") });
    expect(tools.checkTokenFreshness("claude")).toBe("valid");
  });

  it("returns 'expired' when codex tokens not found", () => {
    const tools = buildTools({ readCodexTokens: vi.fn().mockReturnValue(null) });
    expect(tools.checkTokenFreshness("codex")).toBe("expired");
  });

  it("returns 'valid' when codex tokens exist", () => {
    const tools = buildTools({
      readCodexTokens: vi.fn().mockReturnValue({ access_token: "tok", account_id: "acc" }),
    });
    expect(tools.checkTokenFreshness("codex")).toBe("valid");
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/token-freshness.test.ts`
Expected: FAIL — `checkTokenFreshness` not exported

- [ ] **Step 4: Implement checkTokenFreshness**

In `server/modules/workflow/agents/providers/usage-cli-tools.ts`, add inside `createUsageCliTools` (after line 272, before the return statement):

```typescript
  function checkTokenFreshness(provider: string): "valid" | "expired" | "unknown" {
    switch (provider) {
      case "claude":
        return readClaudeToken() ? "valid" : "expired";
      case "codex":
        return readCodexTokens() ? "valid" : "expired";
      case "gemini":
        return readGeminiCredsFromKeychain() ||
          fileExistsNonEmpty(path.join(os.homedir(), ".gemini", "oauth_creds.json"))
          ? "valid"
          : "expired";
      default:
        return "unknown";
    }
  }
```

Add `checkTokenFreshness` to the return object (line 274+):

```typescript
  return {
    fetchClaudeUsage,
    fetchCodexUsage,
    fetchGeminiUsage,
    CLI_TOOLS,
    cachedCliStatus,
    CLI_STATUS_TTL,
    execWithTimeout,
    detectAllCli,
    checkTokenFreshness,
  };
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm test:api -- server/test/routes/ops/cli-auth/token-freshness.test.ts`
Expected: PASS

- [ ] **Step 6: Add WebSocket warning in cli-runtime.ts**

In `server/modules/workflow/agents/cli-runtime.ts`, the `createCliRuntimeTools` function needs a `checkTokenFreshness` dependency. Add to the `CliRuntimeDeps` type (after line 31):

```typescript
  checkTokenFreshness?: (provider: string) => "valid" | "expired" | "unknown";
```

Destructure it in the function body (after line 53):

```typescript
  const { /* ...existing... */ checkTokenFreshness } = deps;
```

Then, inside the spawn function (find the point just before `spawn()` is called for the CLI process — look for where the adapter builds args and the process is spawned), add:

```typescript
    // Check token freshness before spawn
    if (checkTokenFreshness) {
      const freshness = checkTokenFreshness(cliProvider);
      if (freshness === "expired") {
        appendTaskLog(taskId, "warn", `${cliProvider} token may be expired — re-authenticate in Settings`);
        broadcast("cli_auth_warning", { provider: cliProvider, reason: "token_expired" });
      }
    }
```

The exact insertion point is before the `const proc = spawn(...)` call in the agent spawn path. Search for `spawn(` in the file and insert just above it.

- [ ] **Step 7: Run full backend tests**

Run: `pnpm test:api`
Expected: All pass

- [ ] **Step 8: Commit**

```bash
git add server/modules/workflow/agents/providers/types.ts server/modules/workflow/agents/providers/usage-cli-tools.ts server/modules/workflow/agents/cli-runtime.ts server/test/routes/ops/cli-auth/token-freshness.test.ts
git commit -m "feat(cli-auth): add token freshness check with WS warning on expired tokens"
```

---

### Task 5: Frontend Types and API Client

**Files:**
- Modify: `src/types/index.ts` (add types after line 392)
- Modify: `src/api/messaging-runtime-oauth.ts` (add API functions)

- [ ] **Step 1: Add frontend types**

In `src/types/index.ts`, add after line 392 (`CliStatusMap` definition):

```typescript
export type CliAuthProvider = "claude" | "codex" | "gemini";

export interface CliAuthStartResult {
  sessionId: string;
  verificationUrl: string | null;
  deviceCode: string | null;
  rawOutput: string;
}

export interface CliAuthStatusResult {
  status: "pending" | "success" | "failed" | "timeout";
  authenticated: boolean;
  error: string | null;
}
```

- [ ] **Step 2: Add API client functions**

In `src/api/messaging-runtime-oauth.ts`, add after the existing `pollGitHubDevice` function (after line 376):

```typescript
// ---------------------------------------------------------------------------
// CLI Auth (Claude / Codex / Gemini dashboard login)
// ---------------------------------------------------------------------------

export async function startCliAuth(provider: string): Promise<{
  sessionId: string;
  verificationUrl: string | null;
  deviceCode: string | null;
  rawOutput: string;
}> {
  return post(`/api/ops/cli-auth/${provider}/start`) as Promise<any>;
}

export async function pollCliAuthStatus(
  provider: string,
  sessionId: string,
): Promise<{ status: string; authenticated: boolean; error: string | null }> {
  return get(`/api/ops/cli-auth/${provider}/status/${sessionId}`) as Promise<any>;
}

export async function cancelCliAuth(provider: string, sessionId: string): Promise<{ cancelled: boolean }> {
  return post(`/api/ops/cli-auth/${provider}/cancel/${sessionId}`) as Promise<any>;
}

export async function saveCodexApiKey(apiKey: string): Promise<{ authenticated: boolean }> {
  return post("/api/ops/cli-auth/codex/api-key", { apiKey }) as Promise<any>;
}
```

Make sure `get` is available — check if the file already imports/exports a `get` helper. If only `post` exists, use `fetch` directly for the GET endpoint:

```typescript
export async function pollCliAuthStatus(
  provider: string,
  sessionId: string,
): Promise<{ status: string; authenticated: boolean; error: string | null }> {
  const resp = await fetch(`/api/ops/cli-auth/${provider}/status/${sessionId}`);
  if (!resp.ok) throw new Error(`Poll failed: ${resp.status}`);
  return resp.json() as Promise<any>;
}
```

- [ ] **Step 3: Verify types compile**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts src/api/messaging-runtime-oauth.ts
git commit -m "feat(cli-auth): add frontend types and API client functions"
```

---

### Task 6: CliAuthModal Components

**Files:**
- Create: `src/components/cli-auth/CliAuthDeviceFlow.tsx`
- Create: `src/components/cli-auth/CliAuthApiKeyFlow.tsx`
- Create: `src/components/cli-auth/CliAuthMethodPicker.tsx`
- Create: `src/components/cli-auth/CliAuthModal.tsx`

- [ ] **Step 1: Create CliAuthDeviceFlow**

```tsx
// src/components/cli-auth/CliAuthDeviceFlow.tsx
import { useCallback, useEffect, useRef, useState } from "react";
import { cancelCliAuth, pollCliAuthStatus, startCliAuth } from "../../api";
import { useI18n } from "../../i18n";

interface CliAuthDeviceFlowProps {
  provider: "claude" | "codex" | "gemini";
  onSuccess: () => void;
  onCancel: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  gemini: "Gemini",
};

const PROVIDER_COMMANDS: Record<string, string> = {
  claude: "claude auth login",
  codex: "codex auth login",
  gemini: "gemini auth login",
};

export default function CliAuthDeviceFlow({ provider, onSuccess, onCancel }: CliAuthDeviceFlowProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"starting" | "waiting" | "success" | "failed" | "timeout">("starting");
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null);
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [rawOutput, setRawOutput] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  const startFlow = useCallback(async () => {
    setStatus("starting");
    setError(null);
    try {
      const result = await startCliAuth(provider);
      sessionRef.current = result.sessionId;
      setVerificationUrl(result.verificationUrl);
      setDeviceCode(result.deviceCode);
      setRawOutput(result.rawOutput);
      setStatus("waiting");

      if (result.verificationUrl) {
        window.open(result.verificationUrl, "_blank");
      }

      // Start polling
      let stopped = false;
      const poll = () => {
        if (stopped) return;
        pollTimerRef.current = setTimeout(async () => {
          if (stopped) return;
          try {
            const pollResult = await pollCliAuthStatus(provider, result.sessionId);
            if (pollResult.status === "success") {
              stopped = true;
              setStatus("success");
              setTimeout(onSuccess, 1500);
              return;
            }
            if (pollResult.status === "failed") {
              stopped = true;
              setStatus("failed");
              setError(pollResult.error ?? "Authentication failed");
              return;
            }
            if (pollResult.status === "timeout") {
              stopped = true;
              setStatus("timeout");
              return;
            }
          } catch {
            // poll error, retry
          }
          poll();
        }, 3000);
      };
      poll();
    } catch (err) {
      setStatus("failed");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [provider, onSuccess]);

  useEffect(() => {
    void startFlow();
  }, [startFlow]);

  const handleCancel = () => {
    if (sessionRef.current) {
      void cancelCliAuth(provider, sessionRef.current);
    }
    onCancel();
  };

  const label = PROVIDER_LABELS[provider] ?? provider;
  const fallbackCmd = PROVIDER_COMMANDS[provider] ?? "";

  return (
    <div className="space-y-4 p-6">
      {status === "starting" && (
        <div className="flex items-center gap-2">
          <span className="animate-spin text-sm">⏳</span>
          <span className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
            {t({
              ko: `${label} 인증 시작 중...`,
              en: `Starting ${label} authentication...`,
              ja: `${label} 認証を開始中...`,
              zh: `Starting ${label} authentication...`,
              de: `${label}-Authentifizierung wird gestartet...`,
            })}
          </span>
        </div>
      )}

      {status === "waiting" && (
        <div className="space-y-3 rounded-xl border border-blue-500/30 bg-blue-900/20 p-4">
          {deviceCode && (
            <>
              <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
                {t({
                  ko: "아래 코드를 인증 페이지에 입력하세요:",
                  en: "Enter this code on the verification page:",
                  ja: "下記のコードを認証ページに入力してください:",
                  zh: "Enter this code on the verification page:",
                  de: "Geben Sie diesen Code auf der Verifizierungsseite ein:",
                })}
              </p>
              <div className="flex items-center gap-3">
                <code
                  className="rounded-lg px-4 py-2 text-lg font-bold tracking-widest"
                  style={{ background: "var(--th-card-bg)", color: "var(--th-text-heading)" }}
                >
                  {deviceCode}
                </code>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(deviceCode)}
                  className="rounded border px-2 py-1 text-xs"
                  style={{ borderColor: "var(--th-border-strong)", color: "var(--th-text-secondary)" }}
                >
                  {t({ ko: "복사", en: "Copy", ja: "コピー", zh: "Copy", de: "Kopieren" })}
                </button>
              </div>
            </>
          )}
          {verificationUrl && (
            <a
              href={verificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-xs text-blue-400 underline hover:text-blue-300"
            >
              {t({
                ko: "인증 페이지 열기",
                en: "Open verification page",
                ja: "認証ページを開く",
                zh: "Open verification page",
                de: "Verifizierungsseite öffnen",
              })}
            </a>
          )}
          {!verificationUrl && !deviceCode && rawOutput && (
            <div className="space-y-2">
              <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
                {t({
                  ko: "CLI 출력을 확인하세요:",
                  en: "Check the CLI output:",
                  ja: "CLI出力を確認してください:",
                  zh: "Check the CLI output:",
                  de: "Überprüfen Sie die CLI-Ausgabe:",
                })}
              </p>
              <pre
                className="rounded-lg p-3 text-xs overflow-auto max-h-32 whitespace-pre-wrap"
                style={{ background: "var(--th-card-bg)", color: "var(--th-text-primary)" }}
              >
                {rawOutput}
              </pre>
            </div>
          )}
          <p className="animate-pulse text-xs" style={{ color: "var(--th-text-secondary)" }}>
            {t({
              ko: "인증 대기 중...",
              en: "Waiting for authorization...",
              ja: "認証待ち...",
              zh: "Waiting for authorization...",
              de: "Warte auf Autorisierung...",
            })}
          </p>
        </div>
      )}

      {status === "success" && (
        <div className="rounded-lg border border-green-500/20 bg-green-500/10 px-3 py-2 text-xs text-green-400">
          {t({
            ko: `${label} 인증 완료!`,
            en: `${label} authenticated!`,
            ja: `${label} 認証完了！`,
            zh: `${label} authenticated!`,
            de: `${label} authentifiziert!`,
          })}
        </div>
      )}

      {(status === "failed" || status === "timeout") && (
        <div className="space-y-3">
          <div className="rounded-lg border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {status === "timeout"
              ? t({
                  ko: "세션 만료",
                  en: "Session expired",
                  ja: "セッション期限切れ",
                  zh: "Session expired",
                  de: "Sitzung abgelaufen",
                })
              : error}
          </div>
          {fallbackCmd && (
            <p className="text-xs" style={{ color: "var(--th-text-muted)" }}>
              {t({
                ko: `대안: 터미널에서 \`${fallbackCmd}\` 실행`,
                en: `Alternatively, run \`${fallbackCmd}\` in your terminal`,
                ja: `代替: ターミナルで \`${fallbackCmd}\` を実行`,
                zh: `Alternatively, run \`${fallbackCmd}\` in your terminal`,
                de: `Alternativ: \`${fallbackCmd}\` im Terminal ausführen`,
              })}
            </p>
          )}
          <button
            type="button"
            onClick={() => void startFlow()}
            className="rounded-lg border px-3 py-1.5 text-xs"
            style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
          >
            {t({ ko: "다시 시도", en: "Try again", ja: "再試行", zh: "Try again", de: "Erneut versuchen" })}
          </button>
        </div>
      )}

      {status !== "success" && (
        <button
          type="button"
          onClick={handleCancel}
          className="rounded-lg border px-3 py-1.5 text-xs"
          style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
        >
          {t({ ko: "취소", en: "Cancel", ja: "キャンセル", zh: "Cancel", de: "Abbrechen" })}
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Create CliAuthApiKeyFlow**

```tsx
// src/components/cli-auth/CliAuthApiKeyFlow.tsx
import { useState } from "react";
import { saveCodexApiKey } from "../../api";
import { useI18n } from "../../i18n";

interface CliAuthApiKeyFlowProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export default function CliAuthApiKeyFlow({ onSuccess, onCancel }: CliAuthApiKeyFlowProps) {
  const { t } = useI18n();
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isValid = apiKey.startsWith("sk-") && apiKey.length > 10;

  const handleSave = async () => {
    if (!isValid) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveCodexApiKey(apiKey);
      if (result.authenticated) {
        onSuccess();
      } else {
        setError(
          t({
            ko: "키가 저장되었지만 인증을 확인할 수 없습니다",
            en: "Key saved but authentication could not be verified",
            ja: "キーは保存されましたが認証を確認できませんでした",
            zh: "Key saved but authentication could not be verified",
            de: "Schlüssel gespeichert, aber Authentifizierung konnte nicht verifiziert werden",
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 p-6">
      <p className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
        {t({
          ko: "OpenAI API 키를 입력하세요:",
          en: "Enter your OpenAI API key:",
          ja: "OpenAI API キーを入力してください:",
          zh: "Enter your OpenAI API key:",
          de: "Geben Sie Ihren OpenAI-API-Schlüssel ein:",
        })}
      </p>
      <input
        type="password"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        placeholder="sk-..."
        className="w-full rounded border px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
        style={{
          background: "var(--th-input-bg)",
          borderColor: "var(--th-input-border)",
          color: "var(--th-text-primary)",
        }}
      />
      {error && (
        <div className="rounded-lg border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!isValid || saving}
          onClick={() => void handleSave()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {saving
            ? t({ ko: "저장 중...", en: "Saving...", ja: "保存中...", zh: "Saving...", de: "Wird gespeichert..." })
            : t({ ko: "저장", en: "Save", ja: "保存", zh: "Save", de: "Speichern" })}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border px-3 py-2 text-xs"
          style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
        >
          {t({ ko: "취소", en: "Cancel", ja: "キャンセル", zh: "Cancel", de: "Abbrechen" })}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create CliAuthMethodPicker**

```tsx
// src/components/cli-auth/CliAuthMethodPicker.tsx
import { useI18n } from "../../i18n";

interface CliAuthMethodPickerProps {
  onSelectOAuth: () => void;
  onSelectApiKey: () => void;
  onCancel: () => void;
}

export default function CliAuthMethodPicker({ onSelectOAuth, onSelectApiKey, onCancel }: CliAuthMethodPickerProps) {
  const { t } = useI18n();

  return (
    <div className="space-y-4 p-6">
      <p className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
        {t({
          ko: "Codex 인증 방법을 선택하세요:",
          en: "Choose your Codex authentication method:",
          ja: "Codex の認証方法を選択してください:",
          zh: "Choose your Codex authentication method:",
          de: "Wählen Sie Ihre Codex-Authentifizierungsmethode:",
        })}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onSelectOAuth}
          className="rounded-xl border p-4 text-left transition-colors hover:border-blue-500/50"
          style={{ background: "var(--th-bg-surface-hover)", borderColor: "var(--th-border)" }}
        >
          <div className="text-lg mb-1">💬</div>
          <div className="text-sm font-medium" style={{ color: "var(--th-text-heading)" }}>
            ChatGPT Account
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--th-text-muted)" }}>
            {t({
              ko: "ChatGPT Plus/Pro 계정으로 로그인",
              en: "Log in with your ChatGPT Plus/Pro account",
              ja: "ChatGPT Plus/Pro アカウントでログイン",
              zh: "Log in with your ChatGPT Plus/Pro account",
              de: "Mit Ihrem ChatGPT Plus/Pro-Konto anmelden",
            })}
          </div>
        </button>
        <button
          type="button"
          onClick={onSelectApiKey}
          className="rounded-xl border p-4 text-left transition-colors hover:border-blue-500/50"
          style={{ background: "var(--th-bg-surface-hover)", borderColor: "var(--th-border)" }}
        >
          <div className="text-lg mb-1">🔑</div>
          <div className="text-sm font-medium" style={{ color: "var(--th-text-heading)" }}>
            API Key
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--th-text-muted)" }}>
            {t({
              ko: "OpenAI API 키를 직접 입력",
              en: "Use an OpenAI API key directly",
              ja: "OpenAI API キーを直接入力",
              zh: "Use an OpenAI API key directly",
              de: "OpenAI-API-Schlüssel direkt verwenden",
            })}
          </div>
        </button>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg border px-3 py-1.5 text-xs"
        style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
      >
        {t({ ko: "취소", en: "Cancel", ja: "キャンセル", zh: "Cancel", de: "Abbrechen" })}
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Create CliAuthModal (orchestrator)**

```tsx
// src/components/cli-auth/CliAuthModal.tsx
import { useState } from "react";
import { useI18n } from "../../i18n";
import CliAuthDeviceFlow from "./CliAuthDeviceFlow";
import CliAuthApiKeyFlow from "./CliAuthApiKeyFlow";
import CliAuthMethodPicker from "./CliAuthMethodPicker";

interface CliAuthModalProps {
  provider: "claude" | "codex" | "gemini";
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const PROVIDER_LABELS: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex CLI",
  gemini: "Gemini CLI",
};

export default function CliAuthModal({ provider, open, onClose, onSuccess }: CliAuthModalProps) {
  const { t } = useI18n();
  const [codexMethod, setCodexMethod] = useState<"pick" | "oauth" | "apikey">("pick");

  if (!open) return null;

  const label = PROVIDER_LABELS[provider] ?? provider;

  const handleSuccess = () => {
    onSuccess();
    // Auto-close after brief delay
    setTimeout(onClose, 2000);
  };

  const renderContent = () => {
    if (provider === "codex") {
      if (codexMethod === "pick") {
        return (
          <CliAuthMethodPicker
            onSelectOAuth={() => setCodexMethod("oauth")}
            onSelectApiKey={() => setCodexMethod("apikey")}
            onCancel={onClose}
          />
        );
      }
      if (codexMethod === "apikey") {
        return <CliAuthApiKeyFlow onSuccess={handleSuccess} onCancel={() => setCodexMethod("pick")} />;
      }
      // codexMethod === "oauth"
      return <CliAuthDeviceFlow provider="codex" onSuccess={handleSuccess} onCancel={() => setCodexMethod("pick")} />;
    }

    // Claude / Gemini — direct device flow
    return <CliAuthDeviceFlow provider={provider} onSuccess={handleSuccess} onCancel={onClose} />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl shadow-xl"
        style={{ background: "var(--th-card-bg)", border: "1px solid var(--th-card-border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--th-border)" }}>
          <h3 className="text-sm font-semibold" style={{ color: "var(--th-text-heading)" }}>
            {t({
              ko: `${label} 인증`,
              en: `Authenticate ${label}`,
              ja: `${label} 認証`,
              zh: `Authenticate ${label}`,
              de: `${label} authentifizieren`,
            })}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-lg leading-none"
            style={{ color: "var(--th-text-muted)" }}
          >
            ×
          </button>
        </div>
        {renderContent()}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Verify types compile**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 6: Commit**

```bash
git add src/components/cli-auth/
git commit -m "feat(cli-auth): add CliAuthModal with device flow, API key, and method picker"
```

---

### Task 7: Integrate into CliSettingsTab

**Files:**
- Modify: `src/components/settings/CliSettingsTab.tsx`

- [ ] **Step 1: Add "Login" button to CliSettingsTab**

In `src/components/settings/CliSettingsTab.tsx`:

Add import at top (after line 2):
```typescript
import { useState } from "react";
import CliAuthModal from "../cli-auth/CliAuthModal";
```

Inside the component function (after line 13, before `return`):
```typescript
  const [authModalProvider, setAuthModalProvider] = useState<"claude" | "codex" | "gemini" | null>(null);
  const cliAuthProviders = ["claude", "codex", "gemini"];
```

After the auth badges block (after line 134, the closing `</div>` of the badges flex container), add a "Login" button:

```tsx
                    {cliAuthProviders.includes(provider) && status.installed && !status.authenticated && (
                      <button
                        onClick={() => setAuthModalProvider(provider as "claude" | "codex" | "gemini")}
                        className="text-xs px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                      >
                        {t({ ko: "로그인", en: "Login", ja: "ログイン", zh: "Login", de: "Anmelden" })}
                      </button>
                    )}
                    {cliAuthProviders.includes(provider) && status.installed && status.authenticated && (
                      <button
                        onClick={() => setAuthModalProvider(provider as "claude" | "codex" | "gemini")}
                        className="text-xs px-2 py-0.5 rounded-lg bg-transparent hover:bg-blue-600/20 text-blue-400 transition-colors"
                        style={{ border: "1px solid color-mix(in srgb, var(--th-border) 50%, transparent)" }}
                      >
                        {t({
                          ko: "재인증",
                          en: "Re-authenticate",
                          ja: "再認証",
                          zh: "Re-authenticate",
                          de: "Erneut authentifizieren",
                        })}
                      </button>
                    )}
```

Before the closing `</section>` tag (before the last line), add the modal:
```tsx
      {authModalProvider && (
        <CliAuthModal
          provider={authModalProvider}
          open={!!authModalProvider}
          onClose={() => setAuthModalProvider(null)}
          onSuccess={() => {
            setAuthModalProvider(null);
            onRefresh();
          }}
        />
      )}
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 3: Commit**

```bash
git add src/components/settings/CliSettingsTab.tsx
git commit -m "feat(cli-auth): add Login/Re-authenticate buttons to CLI settings tab"
```

---

### Task 8: Integrate into Onboarding ProviderStep

**Files:**
- Modify: `src/components/onboarding/ProviderStep.tsx`

- [ ] **Step 1: Add auth button to ProviderStep provider cards**

In `src/components/onboarding/ProviderStep.tsx`:

Add import at top:
```typescript
import { useState } from "react";
import CliAuthModal from "../cli-auth/CliAuthModal";
```

The component already imports `useState` (line 1). Add `CliAuthModal` import after line 2.

Inside the component (after line 22, before `return`):
```typescript
  const [authModalProvider, setAuthModalProvider] = useState<"claude" | "codex" | "gemini" | null>(null);
  const cliAuthProviders = ["claude", "codex", "gemini"];
```

Inside the provider card's `<button>` element, after the status badge `<span>` (after line 100), add an "Authenticate" button. Since the card itself is a `<button>`, we need to add this as a separate element. Restructure: wrap each card in a `<div>` instead, and split the selection click from the auth click.

Replace the provider card rendering block (lines 64-124) — the full `<button key={key}>...</button>` — with:

```tsx
            <div key={key} className="flex flex-col gap-1">
              <button
                onClick={() => setSelected(key)}
                style={{
                  padding: "14px 12px",
                  background: isSelected
                    ? "color-mix(in srgb, var(--accent) 15%, var(--bg-secondary))"
                    : "var(--bg-secondary)",
                  border: isSelected ? "2px solid var(--accent)" : "2px solid var(--border)",
                  borderRadius: 8,
                  cursor: "pointer",
                  textAlign: "left",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  transition: "border-color 0.15s, background 0.15s",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 22 }}>{icon}</span>
                  <span
                    style={{
                      fontSize: 9,
                      fontFamily: "'JetBrains Mono', monospace",
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: isReady
                        ? "color-mix(in srgb, var(--accent) 20%, transparent)"
                        : isInstalled
                          ? "color-mix(in srgb, #f59e0b 20%, transparent)"
                          : "color-mix(in srgb, var(--text-muted) 15%, transparent)",
                      color: isReady ? "var(--accent)" : isInstalled ? "#f59e0b" : "var(--text-muted)",
                    }}
                  >
                    {cliStatus == null ? "..." : isReady ? "ready" : isInstalled ? "auth needed" : "not installed"}
                  </span>
                </div>
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 12,
                    fontWeight: 600,
                    color: isSelected ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  {label}
                </div>
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 10,
                    color: "var(--text-muted)",
                    lineHeight: 1.4,
                  }}
                >
                  {description}
                </div>
              </button>
              {cliAuthProviders.includes(key) && isInstalled && !isAuthenticated && (
                <button
                  onClick={() => setAuthModalProvider(key as "claude" | "codex" | "gemini")}
                  style={{
                    padding: "6px 12px",
                    background: "color-mix(in srgb, var(--accent) 15%, var(--bg-secondary))",
                    border: "1px solid var(--accent)",
                    borderRadius: 6,
                    cursor: "pointer",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 10,
                    color: "var(--accent)",
                  }}
                >
                  Authenticate
                </button>
              )}
            </div>
```

Before the closing `</div>` of the component's root element, add the modal:
```tsx
      {authModalProvider && (
        <CliAuthModal
          provider={authModalProvider}
          open={!!authModalProvider}
          onClose={() => setAuthModalProvider(null)}
          onSuccess={() => setAuthModalProvider(null)}
        />
      )}
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 3: Commit**

```bash
git add src/components/onboarding/ProviderStep.tsx
git commit -m "feat(cli-auth): add Authenticate button to onboarding provider cards"
```

---

### Task 9: (Skipped — Covered by Existing UI)

The backend emits `cli_auth_warning` via WebSocket (Task 4). The CliSettingsTab already shows "Not Authenticated" badges when `cliStatus` refreshes, and Task 7 adds the "Login" button for those providers. A toast-notification system for WS events can be added as a follow-up if needed.

---

### Task 10: Final Integration Test

**Files:**
- Test: `src/components/cli-auth/__tests__/CliAuthModal.test.tsx`

- [ ] **Step 1: Write a basic render test for CliAuthModal**

```tsx
// src/components/cli-auth/__tests__/CliAuthModal.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import CliAuthModal from "../CliAuthModal";

// Mock the API module
vi.mock("../../../api", () => ({
  startCliAuth: vi.fn().mockResolvedValue({
    sessionId: "test-id",
    verificationUrl: "https://claude.com/oauth",
    deviceCode: null,
    rawOutput: "Opening browser...",
  }),
  pollCliAuthStatus: vi.fn().mockResolvedValue({ status: "pending", authenticated: false, error: null }),
  cancelCliAuth: vi.fn().mockResolvedValue({ cancelled: true }),
  saveCodexApiKey: vi.fn().mockResolvedValue({ authenticated: true }),
}));

// Mock i18n
vi.mock("../../../i18n", () => ({
  useI18n: () => ({
    t: (msgs: Record<string, string>) => msgs.en ?? Object.values(msgs)[0],
  }),
}));

describe("CliAuthModal", () => {
  it("renders nothing when not open", () => {
    const { container } = render(
      <CliAuthModal provider="claude" open={false} onClose={vi.fn()} onSuccess={vi.fn()} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("renders modal with provider name when open", () => {
    render(<CliAuthModal provider="claude" open={true} onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(screen.getByText("Authenticate Claude Code")).toBeDefined();
  });

  it("shows method picker for codex", () => {
    render(<CliAuthModal provider="codex" open={true} onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(screen.getByText("ChatGPT Account")).toBeDefined();
    expect(screen.getByText("API Key")).toBeDefined();
  });
});
```

- [ ] **Step 2: Run frontend tests**

Run: `pnpm test:web -- src/components/cli-auth/__tests__/CliAuthModal.test.tsx`
Expected: PASS (all 3 tests)

- [ ] **Step 3: Run full test suite**

Run: `pnpm test`
Expected: All tests pass

- [ ] **Step 4: Run type check and lint**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add src/components/cli-auth/__tests__/CliAuthModal.test.tsx
git commit -m "test(cli-auth): add CliAuthModal render tests"
```

---

### Task 11: Wire checkTokenFreshness into RuntimeContext

**Files:**
- Modify: `server/server-main.ts` (pass `checkTokenFreshness` to CLI runtime deps)

- [ ] **Step 1: Find where createCliRuntimeTools is called**

Search `server/server-main.ts` or wherever `createCliRuntimeTools` is invoked. The `checkTokenFreshness` function from `usage-cli-tools.ts` needs to be passed into the deps object.

Find the call to `createCliRuntimeTools({...})` and add `checkTokenFreshness` to the deps:

```typescript
checkTokenFreshness,
```

This connects the token freshness check (Task 4) to the CLI runtime (agent spawn path).

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Run backend tests**

Run: `pnpm test:api`
Expected: All pass

- [ ] **Step 4: Commit**

```bash
git add server/server-main.ts
git commit -m "feat(cli-auth): wire checkTokenFreshness into CLI runtime context"
```
