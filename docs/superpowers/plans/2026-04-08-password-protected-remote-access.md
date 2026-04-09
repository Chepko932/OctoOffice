# Password-Protected Remote Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow password-protected remote access to OctoOffice over Tailscale/LAN while keeping localhost password-free.

**Architecture:** New `password.ts` module handles scrypt hashing and remote session tokens (stored in SQLite `settings` table). `auth.ts` gains login/logout/status endpoints and extended `isAuthenticated` that accepts remote session cookies. Frontend adds a fullscreen `LoginPage` gating remote access, and a "Remote Access" section in GeneralSettingsTab for password management.

**Tech Stack:** `node:crypto` scrypt (no new dependencies), SQLite `settings` table for storage, React for login page and settings UI.

---

### Task 1: Create `password.ts` — scrypt hashing and remote session management

**Files:**
- Create: `server/security/password.ts`
- Test: `server/test/security/password.test.ts`

- [ ] **Step 1: Write failing tests for password hashing**

```typescript
// server/test/security/password.test.ts
import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "../../security/password.ts";

describe("password hashing", () => {
  it("hashPassword returns scrypt-prefixed string", async () => {
    const hash = await hashPassword("test123");
    expect(hash).toMatch(/^scrypt:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
  });

  it("verifyPassword returns true for correct password", async () => {
    const hash = await hashPassword("mypassword");
    expect(await verifyPassword("mypassword", hash)).toBe(true);
  });

  it("verifyPassword returns false for wrong password", async () => {
    const hash = await hashPassword("mypassword");
    expect(await verifyPassword("wrongpassword", hash)).toBe(false);
  });

  it("verifyPassword returns false for malformed hash", async () => {
    expect(await verifyPassword("test", "not-a-hash")).toBe(false);
  });

  it("different calls produce different salts", async () => {
    const h1 = await hashPassword("same");
    const h2 = await hashPassword("same");
    expect(h1).not.toBe(h2);
    // But both verify correctly
    expect(await verifyPassword("same", h1)).toBe(true);
    expect(await verifyPassword("same", h2)).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/security/password.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement `password.ts`**

```typescript
// server/security/password.ts
import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_LEN = 16;
const SCRYPT_COST = 16384; // N
const SCRYPT_BLOCK_SIZE = 8; // r
const SCRYPT_PARALLELIZATION = 1; // p

export function hashPassword(plaintext: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = randomBytes(SCRYPT_SALT_LEN);
    scrypt(plaintext, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLELIZATION }, (err, derived) => {
      if (err) return reject(err);
      resolve(`scrypt:${salt.toString("base64")}:${derived.toString("base64")}`);
    });
  });
}

export function verifyPassword(plaintext: string, stored: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = stored.split(":");
    if (parts.length !== 3 || parts[0] !== "scrypt") return resolve(false);
    const salt = Buffer.from(parts[1], "base64");
    const expected = Buffer.from(parts[2], "base64");
    if (salt.length === 0 || expected.length === 0) return resolve(false);
    scrypt(plaintext, salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLELIZATION }, (err, derived) => {
      if (err) return resolve(false);
      if (derived.length !== expected.length) return resolve(false);
      resolve(timingSafeEqual(derived, expected));
    });
  });
}

// ---------------------------------------------------------------------------
// Remote session tokens (stored in SQLite settings table)
// ---------------------------------------------------------------------------

const REMOTE_SESSION_PREFIX = "remote_session:";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type DbLike = { prepare: (sql: string) => { run: (...args: unknown[]) => void; get: (...args: unknown[]) => unknown; all: (...args: unknown[]) => unknown[] } };

export function createRemoteSession(db: DbLike, ip: string, userAgent: string): string {
  const token = randomBytes(32).toString("hex");
  const key = `${REMOTE_SESSION_PREFIX}${token}`;
  const value = JSON.stringify({ created_at: Date.now(), ip, user_agent: userAgent });
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, value);
  return token;
}

export function validateRemoteSession(db: DbLike, token: string): boolean {
  if (!token || typeof token !== "string") return false;
  const key = `${REMOTE_SESSION_PREFIX}${token}`;
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  if (!row) return false;
  try {
    const data = JSON.parse(row.value) as { created_at?: number };
    if (typeof data.created_at !== "number") return false;
    return Date.now() - data.created_at < SESSION_TTL_MS;
  } catch {
    return false;
  }
}

export function invalidateRemoteSession(db: DbLike, token: string): void {
  const key = `${REMOTE_SESSION_PREFIX}${token}`;
  db.prepare("DELETE FROM settings WHERE key = ?").run(key);
}

export function invalidateAllRemoteSessions(db: DbLike): void {
  db.prepare("DELETE FROM settings WHERE key LIKE 'remote_session:%'").run();
}

export function isPasswordConfigured(db: DbLike): boolean {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'access_password_hash'").get() as { value: string } | undefined;
  return Boolean(row?.value);
}

export function getPasswordHash(db: DbLike): string | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'access_password_hash'").get() as { value: string } | undefined;
  return row?.value ?? null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/security/password.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Add remote session tests**

Add to the same test file:

```typescript
import { DatabaseSync } from "node:sqlite";
import {
  createRemoteSession,
  validateRemoteSession,
  invalidateRemoteSession,
  invalidateAllRemoteSessions,
  isPasswordConfigured,
  getPasswordHash,
} from "../../security/password.ts";

describe("remote sessions", () => {
  function createTestDb(): InstanceType<typeof DatabaseSync> {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    return db;
  }

  it("createRemoteSession returns a hex token", () => {
    const db = createTestDb();
    const token = createRemoteSession(db, "10.0.0.1", "Mozilla/5.0");
    expect(token).toMatch(/^[a-f0-9]{64}$/);
  });

  it("validateRemoteSession returns true for valid session", () => {
    const db = createTestDb();
    const token = createRemoteSession(db, "10.0.0.1", "test");
    expect(validateRemoteSession(db, token)).toBe(true);
  });

  it("validateRemoteSession returns false for unknown token", () => {
    const db = createTestDb();
    expect(validateRemoteSession(db, "nonexistent")).toBe(false);
  });

  it("invalidateRemoteSession removes the session", () => {
    const db = createTestDb();
    const token = createRemoteSession(db, "10.0.0.1", "test");
    invalidateRemoteSession(db, token);
    expect(validateRemoteSession(db, token)).toBe(false);
  });

  it("invalidateAllRemoteSessions removes all sessions", () => {
    const db = createTestDb();
    const t1 = createRemoteSession(db, "10.0.0.1", "test");
    const t2 = createRemoteSession(db, "10.0.0.2", "test");
    invalidateAllRemoteSessions(db);
    expect(validateRemoteSession(db, t1)).toBe(false);
    expect(validateRemoteSession(db, t2)).toBe(false);
  });
});

describe("password configuration", () => {
  function createTestDb(): InstanceType<typeof DatabaseSync> {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    return db;
  }

  it("isPasswordConfigured returns false when not set", () => {
    const db = createTestDb();
    expect(isPasswordConfigured(db)).toBe(false);
  });

  it("isPasswordConfigured returns true when hash exists", () => {
    const db = createTestDb();
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("access_password_hash", "scrypt:abc:def");
    expect(isPasswordConfigured(db)).toBe(true);
  });

  it("getPasswordHash returns null when not set", () => {
    const db = createTestDb();
    expect(getPasswordHash(db)).toBeNull();
  });

  it("getPasswordHash returns the stored hash", () => {
    const db = createTestDb();
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("access_password_hash", "scrypt:abc:def");
    expect(getPasswordHash(db)).toBe("scrypt:abc:def");
  });
});
```

- [ ] **Step 6: Run all tests**

Run: `pnpm test:api -- server/test/security/password.test.ts`
Expected: PASS (14 tests)

- [ ] **Step 7: Commit**

```bash
git add server/security/password.ts server/test/security/password.test.ts
git commit -m "$(cat <<'EOF'
feat: add scrypt password hashing and remote session management

New server/security/password.ts provides:
- hashPassword/verifyPassword using node:crypto scrypt
- Remote session CRUD stored in SQLite settings table
- Password configuration helpers (isPasswordConfigured, getPasswordHash)
EOF
)"
```

---

### Task 2: Add login rate limiter with IP lockout

**Files:**
- Modify: `server/security/rate-limit.ts`
- Test: `server/test/security/rate-limit-login.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// server/test/security/rate-limit-login.test.ts
import { describe, it, expect } from "vitest";
import { isLoginLockedOut, recordLoginFailure, resetLoginFailures } from "../../security/rate-limit.ts";

describe("login IP lockout", () => {
  it("isLoginLockedOut returns false for fresh IP", () => {
    expect(isLoginLockedOut("10.0.0.99")).toBe(false);
  });

  it("locks out after 10 failures", () => {
    const ip = "10.0.0.50";
    resetLoginFailures(ip);
    for (let i = 0; i < 10; i++) {
      recordLoginFailure(ip);
    }
    expect(isLoginLockedOut(ip)).toBe(true);
  });

  it("resetLoginFailures clears lockout", () => {
    const ip = "10.0.0.51";
    for (let i = 0; i < 10; i++) recordLoginFailure(ip);
    expect(isLoginLockedOut(ip)).toBe(true);
    resetLoginFailures(ip);
    expect(isLoginLockedOut(ip)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/security/rate-limit-login.test.ts`
Expected: FAIL — functions not found

- [ ] **Step 3: Add login rate limiter and lockout to `rate-limit.ts`**

Append to `server/security/rate-limit.ts`:

```typescript
// ---------------------------------------------------------------------------
// Login-specific rate limiter + IP lockout
// ---------------------------------------------------------------------------

const LOGIN_WINDOW_MS = envInt("RATE_LIMIT_LOGIN_WINDOW_MS", 60_000);
const LOGIN_MAX = envInt("RATE_LIMIT_LOGIN_MAX", 5);
const LOGIN_LOCKOUT_THRESHOLD = 10;
const LOGIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export const loginRateLimiter = rateLimit({
  windowMs: LOGIN_WINDOW_MS,
  max: LOGIN_MAX,
  standardHeaders,
  legacyHeaders,
  skip: (req) => isLoopbackRequest(req),
  message: { error: "rate_limited", retry_after_ms: LOGIN_WINDOW_MS },
});

// In-memory IP lockout (resets on server restart — acceptable for brute-force protection)
const loginFailures = new Map<string, { count: number; lockedUntil: number }>();

export function isLoginLockedOut(ip: string): boolean {
  const entry = loginFailures.get(ip);
  if (!entry) return false;
  if (entry.lockedUntil > 0 && Date.now() < entry.lockedUntil) return true;
  if (entry.lockedUntil > 0 && Date.now() >= entry.lockedUntil) {
    loginFailures.delete(ip);
    return false;
  }
  return false;
}

export function recordLoginFailure(ip: string): void {
  const entry = loginFailures.get(ip) ?? { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= LOGIN_LOCKOUT_THRESHOLD) {
    entry.lockedUntil = Date.now() + LOGIN_LOCKOUT_DURATION_MS;
  }
  loginFailures.set(ip, entry);
}

export function resetLoginFailures(ip: string): void {
  loginFailures.delete(ip);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/security/rate-limit-login.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/security/rate-limit.ts server/test/security/rate-limit-login.test.ts
git commit -m "$(cat <<'EOF'
feat: add login rate limiter with IP lockout (10 failures = 15min block)
EOF
)"
```

---

### Task 3: Integrate auth endpoints into `auth.ts`

**Files:**
- Modify: `server/security/auth.ts`

This task modifies the core auth middleware. The function `installSecurityMiddleware` needs a `db` parameter, which must be passed from the caller. Check how `installSecurityMiddleware` is called in `server/server-main.ts` and add `db` to the call.

- [ ] **Step 1: Update `installSecurityMiddleware` signature to accept `db`**

In `server/security/auth.ts`, change the function signature at line 189:

```typescript
// BEFORE:
export function installSecurityMiddleware(app: Express): void {

// AFTER:
import type { DatabaseSync } from "node:sqlite";
import {
  isPasswordConfigured,
  getPasswordHash,
  verifyPassword,
  createRemoteSession,
  validateRemoteSession,
  invalidateRemoteSession,
} from "./password.ts";
import { loginRateLimiter, isLoginLockedOut, recordLoginFailure, resetLoginFailures } from "./rate-limit.ts";

export function installSecurityMiddleware(app: Express, db?: DatabaseSync): void {
```

- [ ] **Step 2: Add `GET /api/auth/status` endpoint (public)**

Add after the rate-limiting section (after line 238), before the session endpoint:

```typescript
  app.get("/api/auth/status", (_req, res) => {
    res.json({
      passwordConfigured: db ? isPasswordConfigured(db) : false,
      authenticated: isAuthenticated(_req) || (db ? isRemoteAuthenticated(_req, db) : false),
      isRemote: !isLoopbackRequest(_req),
    });
  });
```

Add the `isPublicApiPath` entry for this new endpoint:

```typescript
// In isPublicApiPath, add:
if (pathname === "/api/auth/status") return true;
if (pathname === "/api/auth/login") return true;
```

- [ ] **Step 3: Add `POST /api/auth/login` endpoint**

Add after the status endpoint:

```typescript
  app.post("/api/auth/login", loginRateLimiter, async (req, res) => {
    if (!db) return res.status(503).json({ error: "not_available" });

    const ip = req.socket.remoteAddress ?? "unknown";
    if (isLoginLockedOut(ip)) {
      return res.status(429).json({ error: "too_many_attempts", retry_after_ms: 15 * 60 * 1000 });
    }

    const { password } = req.body ?? {};
    if (!password || typeof password !== "string") {
      return res.status(400).json({ error: "password_required" });
    }

    const hash = getPasswordHash(db);
    if (!hash) {
      return res.status(403).json({ error: "remote_access_not_configured" });
    }

    const valid = await verifyPassword(password, hash);
    if (!valid) {
      recordLoginFailure(ip);
      return res.status(401).json({ error: "invalid_password" });
    }

    resetLoginFailures(ip);
    const ua = req.header("user-agent") ?? "unknown";
    const sessionToken = createRemoteSession(db, ip, ua);

    const cookie = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      `Max-Age=${7 * 24 * 60 * 60}`,
    ];
    if (shouldUseSecureCookie(req)) cookie.push("Secure");
    res.append("Set-Cookie", cookie.join("; "));
    res.json({ ok: true, csrf_token: CSRF_TOKEN });
  });
```

- [ ] **Step 4: Add `POST /api/auth/logout` endpoint**

```typescript
  app.post("/api/auth/logout", (req, res) => {
    if (db) {
      const token = cookieToken(req);
      if (token) invalidateRemoteSession(db, token);
    }
    const cookie = [
      `${SESSION_COOKIE_NAME}=`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      "Max-Age=0",
    ];
    res.append("Set-Cookie", cookie.join("; "));
    res.json({ ok: true });
  });
```

- [ ] **Step 5: Add password management endpoints**

```typescript
  app.put("/api/auth/password", requireAuth, async (req, res) => {
    if (!db) return res.status(503).json({ error: "not_available" });

    const { password, current_password, new_password } = req.body ?? {};
    const existingHash = getPasswordHash(db);

    if (existingHash) {
      // Changing password — verify current first
      if (!current_password || typeof current_password !== "string") {
        return res.status(400).json({ error: "current_password_required" });
      }
      if (!new_password || typeof new_password !== "string" || new_password.length < 4) {
        return res.status(400).json({ error: "new_password_required" });
      }
      const valid = await verifyPassword(current_password, existingHash);
      if (!valid) return res.status(401).json({ error: "invalid_password" });
      const { hashPassword } = await import("./password.ts");
      const hash = await hashPassword(new_password);
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run("access_password_hash", hash);
      return res.json({ ok: true });
    }

    // Setting password for first time
    const pw = password ?? new_password;
    if (!pw || typeof pw !== "string" || pw.length < 4) {
      return res.status(400).json({ error: "password_required" });
    }
    const { hashPassword } = await import("./password.ts");
    const hash = await hashPassword(pw);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run("access_password_hash", hash);
    return res.json({ ok: true });
  });

  app.delete("/api/auth/password", requireAuth, async (req, res) => {
    if (!db) return res.status(503).json({ error: "not_available" });

    const { current_password } = req.body ?? {};
    const existingHash = getPasswordHash(db);
    if (!existingHash) return res.status(404).json({ error: "no_password_configured" });

    if (!current_password || typeof current_password !== "string") {
      return res.status(400).json({ error: "current_password_required" });
    }
    const valid = await verifyPassword(current_password, existingHash);
    if (!valid) return res.status(401).json({ error: "invalid_password" });

    db.prepare("DELETE FROM settings WHERE key = 'access_password_hash'").run();
    const { invalidateAllRemoteSessions } = await import("./password.ts");
    invalidateAllRemoteSessions(db);
    return res.json({ ok: true });
  });
```

- [ ] **Step 6: Modify `GET /api/auth/session` to accept remote sessions**

Replace the session endpoint (lines 240-248) with:

```typescript
  app.get("/api/auth/session", (req, res) => {
    const bearer = bearerToken(req);
    const hasBearerAuth = bearer !== null && safeSecretEquals(bearer, SESSION_AUTH_TOKEN);

    if (isLoopbackRequest(req) || hasBearerAuth) {
      issueSessionCookie(req, res);
      return res.json({ ok: true, csrf_token: CSRF_TOKEN });
    }

    // Remote: check for valid remote session cookie
    if (db) {
      const token = cookieToken(req);
      if (token && validateRemoteSession(db, token)) {
        return res.json({ ok: true, csrf_token: CSRF_TOKEN });
      }
    }

    return res.status(401).json({ error: "unauthorized" });
  });
```

- [ ] **Step 7: Extend `isAuthenticated` and WebSocket auth to accept remote sessions**

Add a helper function and modify `isAuthenticated`:

```typescript
function isRemoteAuthenticated(req: Request, database: DatabaseSync): boolean {
  const token = cookieToken(req);
  if (!token) return false;
  return validateRemoteSession(database, token);
}
```

Modify `isAuthenticated` (line 111):

```typescript
export function isAuthenticated(req: Request): boolean {
  const bearer = bearerToken(req);
  if (bearer && safeSecretEquals(bearer, SESSION_AUTH_TOKEN)) return true;
  const token = cookieToken(req);
  if (safeSecretEquals(token ?? "", SESSION_AUTH_TOKEN)) return true;
  // Remote session check (db is captured from installSecurityMiddleware closure)
  if (_db && token && validateRemoteSession(_db, token)) return true;
  return false;
}
```

For this to work, store the `db` reference in module scope:

```typescript
let _db: DatabaseSync | undefined;

export function installSecurityMiddleware(app: Express, db?: DatabaseSync): void {
  _db = db;
  // ... rest of function
```

Similarly, update `isIncomingMessageAuthenticated` (line 176) for WebSocket:

```typescript
export function isIncomingMessageAuthenticated(req: IncomingMessage): boolean {
  const bearer = incomingMessageBearerToken(req);
  if (bearer && safeSecretEquals(bearer, SESSION_AUTH_TOKEN)) return true;
  const cookie = incomingMessageCookieToken(req);
  if (safeSecretEquals(cookie ?? "", SESSION_AUTH_TOKEN)) return true;
  if (_db && cookie && validateRemoteSession(_db, cookie)) return true;
  return false;
}
```

- [ ] **Step 8: Pass `db` from `server-main.ts`**

Find where `installSecurityMiddleware(app)` is called in `server/server-main.ts` and change to:

```typescript
installSecurityMiddleware(app, db);
```

- [ ] **Step 9: Run type check and tests**

Run: `pnpm exec tsc --noEmit && pnpm test:api`
Expected: All pass

- [ ] **Step 10: Commit**

```bash
git add server/security/auth.ts server/server-main.ts
git commit -m "$(cat <<'EOF'
feat: add login/logout/status endpoints and remote session auth

- GET /api/auth/status (public) — returns password config + auth state
- POST /api/auth/login — validates password, creates remote session
- POST /api/auth/logout — invalidates remote session
- PUT/DELETE /api/auth/password — set/change/remove password
- isAuthenticated now accepts remote session cookies
- WebSocket auth also accepts remote sessions
EOF
)"
```

---

### Task 4: Create frontend `LoginPage.tsx`

**Files:**
- Create: `src/pages/LoginPage.tsx`

- [ ] **Step 1: Create the login page component**

```typescript
// src/pages/LoginPage.tsx
import { useState, type FormEvent } from "react";
import { post } from "../api/core";

interface LoginPageProps {
  onSuccess: (csrfToken: string) => void;
}

interface LoginResponse {
  ok: boolean;
  csrf_token?: string;
}

export default function LoginPage({ onSuccess }: LoginPageProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await post<LoginResponse>("/api/auth/login", { password });
      if (result.csrf_token) {
        onSuccess(result.csrf_token);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Login failed";
      if (msg.includes("invalid_password")) {
        setError("Invalid password");
      } else if (msg.includes("too_many_attempts")) {
        setError("Too many attempts. Try again in 15 minutes.");
      } else if (msg.includes("remote_access_not_configured")) {
        setError("Remote access is not configured on this server.");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="flex min-h-dvh items-center justify-center p-4"
      style={{ background: "var(--th-bg-base, #0d0d0f)" }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl border p-6"
        style={{
          borderColor: "var(--th-card-border, #2a2a2e)",
          background: "var(--th-bg-surface, #18181b)",
        }}
      >
        <div className="mb-6 text-center">
          <img src="/assets/octooffice-logo.png" alt="OctoOffice" className="mx-auto mb-3 h-16 w-16" style={{ imageRendering: "pixelated" }} />
          <h1
            className="text-lg"
            style={{ fontFamily: "'Press Start 2P', monospace", color: "var(--th-text-primary, #e4e4e7)" }}
          >
            OctoOffice
          </h1>
          <p className="mt-2 text-xs" style={{ color: "var(--th-text-secondary, #71717a)" }}>
            Enter password to access remotely
          </p>
        </div>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoFocus
          className="mb-3 w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
          style={{
            borderColor: error ? "#ef4444" : "var(--th-card-border, #2a2a2e)",
            background: "var(--th-input-bg, #0d0d0f)",
            color: "var(--th-text-primary, #e4e4e7)",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        />

        {error && (
          <p className="mb-3 text-xs" style={{ color: "#ef4444" }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || !password.trim()}
          className="w-full rounded-lg px-4 py-2.5 text-sm font-medium transition-opacity disabled:opacity-50"
          style={{
            background: "var(--th-accent, #34D399)",
            color: "#000",
            fontFamily: "'Press Start 2P', monospace",
            fontSize: "10px",
          }}
        >
          {loading ? "..." : "Login"}
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/pages/LoginPage.tsx
git commit -m "feat: add fullscreen LoginPage component for remote access"
```

---

### Task 5: Add auth gate to `App.tsx` and update `api/core.ts`

**Files:**
- Modify: `src/api/core.ts`
- Modify: `src/App.tsx`

- [ ] **Step 1: Add `checkAuthStatus` and `login` to `api/core.ts`**

Add these functions at the end of `src/api/core.ts`:

```typescript
export interface AuthStatus {
  passwordConfigured: boolean;
  authenticated: boolean;
  isRemote: boolean;
}

export async function checkAuthStatus(): Promise<AuthStatus> {
  const r = await fetch(`${base}/api/auth/status`, { credentials: "same-origin" });
  if (!r.ok) return { passwordConfigured: false, authenticated: false, isRemote: false };
  return r.json();
}
```

- [ ] **Step 2: Modify `doBootstrapSession` to not prompt on remote 401**

In `doBootstrapSession` (line 244), change the 401 handler:

```typescript
// BEFORE (line 257-262):
    if (response.status === 401 && promptOnUnauthorized) {
      const nextToken = promptForApiAuthToken(Boolean(readStoredApiAuthToken()));
      if (nextToken) {
        writeStoredApiAuthToken(nextToken);
        return doBootstrapSession(false);
      }
    }

// AFTER:
    if (response.status === 401 && promptOnUnauthorized) {
      // Don't prompt on remote — the LoginPage handles this
      const authStatus = await checkAuthStatus().catch(() => null);
      if (authStatus?.isRemote && authStatus?.passwordConfigured) {
        return false; // Let App.tsx redirect to login
      }
      const nextToken = promptForApiAuthToken(Boolean(readStoredApiAuthToken()));
      if (nextToken) {
        writeStoredApiAuthToken(nextToken);
        return doBootstrapSession(false);
      }
    }
```

- [ ] **Step 3: Add auth gate to `App.tsx`**

Add the import and state at the top of the `App` function (after existing imports):

```typescript
import LoginPage from "./pages/LoginPage";
import { checkAuthStatus, writeStoredCsrfToken } from "./api/core";
```

Note: `writeStoredCsrfToken` is not currently exported. Export it from `api/core.ts`:

```typescript
// Change line 98 from:
function writeStoredCsrfToken(token: string): void {
// To:
export function writeStoredCsrfToken(token: string): void {
```

Add auth state and effect at the start of the `App` function (before `loading` state on line 89):

```typescript
  const [authState, setAuthState] = useState<"checking" | "authenticated" | "login_required">("checking");

  useEffect(() => {
    checkAuthStatus()
      .then((status) => {
        if (!status.isRemote || status.authenticated) {
          setAuthState("authenticated");
        } else if (status.passwordConfigured) {
          setAuthState("login_required");
        } else {
          // Remote but no password — existing 401 behavior handles this
          setAuthState("authenticated");
        }
      })
      .catch(() => {
        setAuthState("authenticated"); // Fallback: let normal auth flow handle it
      });
  }, []);
```

Add the login gate before the loading check (before line 455):

```typescript
  if (authState === "checking") {
    return <AppLoadingScreen language="en" title="OctoOffice" subtitle="" />;
  }

  if (authState === "login_required") {
    return (
      <LoginPage
        onSuccess={(csrfToken) => {
          writeStoredCsrfToken(csrfToken);
          setAuthState("authenticated");
        }}
      />
    );
  }
```

- [ ] **Step 4: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/api/core.ts src/App.tsx src/pages/LoginPage.tsx
git commit -m "$(cat <<'EOF'
feat: add auth gate to App.tsx with LoginPage for remote access

- checkAuthStatus() calls /api/auth/status to determine if login needed
- App.tsx shows LoginPage when remote + password configured + not authenticated
- doBootstrapSession skips browser prompt for remote users (LoginPage handles it)
EOF
)"
```

---

### Task 6: Add "Remote Access" section to GeneralSettingsTab

**Files:**
- Modify: `src/components/settings/GeneralSettingsTab.tsx`

- [ ] **Step 1: Add Remote Access settings section**

Add a new section at the end of the GeneralSettingsTab return block (before the closing `</>`). Import `useState` if not already imported, and add `post`, `put`, `del` from `api/core`:

```typescript
import { put, del } from "../../api/core";
```

Add a new component `RemoteAccessSection` inside `GeneralSettingsTab.tsx` (before the default export):

```typescript
function RemoteAccessSection({ t }: { t: TFunction }) {
  const [passwordConfigured, setPasswordConfigured] = useState<boolean | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data: { passwordConfigured?: boolean }) => setPasswordConfigured(data.passwordConfigured ?? false))
      .catch(() => setPasswordConfigured(false));
  }, []);

  async function handleSetPassword() {
    if (newPassword.length < 4) {
      setMessage({ type: "error", text: "Password must be at least 4 characters" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage({ type: "error", text: "Passwords do not match" });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      if (passwordConfigured) {
        await put("/api/auth/password", { current_password: currentPassword, new_password: newPassword });
      } else {
        await put("/api/auth/password", { password: newPassword });
      }
      setPasswordConfigured(true);
      setNewPassword("");
      setConfirmPassword("");
      setCurrentPassword("");
      setMessage({ type: "ok", text: "Password saved" });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setLoading(false);
    }
  }

  async function handleRemovePassword() {
    if (!currentPassword) {
      setMessage({ type: "error", text: "Enter current password to confirm" });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      await del("/api/auth/password");
      setPasswordConfigured(false);
      setCurrentPassword("");
      setMessage({ type: "ok", text: "Password removed. Remote access disabled." });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setLoading(false);
    }
  }

  if (passwordConfigured === null) return null;

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--th-text-secondary)" }}>
        {t({ ko: "원격 접속", en: "Remote Access", ja: "リモートアクセス", zh: "远程访问", de: "Fernzugriff" })}
      </h3>

      <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
        {passwordConfigured
          ? t({
              ko: "원격 접속이 비밀번호로 보호됩니다.",
              en: "Remote access is password-protected.",
              ja: "リモートアクセスはパスワードで保護されています。",
              zh: "远程访问受密码保护。",
              de: "Fernzugriff ist passwortgeschützt.",
            })
          : t({
              ko: "비밀번호를 설정하면 다른 기기에서 접속할 수 있습니다.",
              en: "Set a password to enable access from other devices.",
              ja: "パスワードを設定すると他のデバイスからアクセスできます。",
              zh: "设置密码后可从其他设备访问。",
              de: "Setze ein Passwort, um Zugriff von anderen Geräten zu ermöglichen.",
            })}
      </p>

      <div className="space-y-2">
        {passwordConfigured && (
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder={t({ ko: "현재 비밀번호", en: "Current password", ja: "現在のパスワード", zh: "当前密码", de: "Aktuelles Passwort" })}
            className="w-full rounded-lg border px-3 py-2 text-sm"
            style={{ borderColor: "var(--th-card-border)", background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
          />
        )}
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder={t({ ko: "새 비밀번호", en: "New password", ja: "新しいパスワード", zh: "新密码", de: "Neues Passwort" })}
          className="w-full rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--th-card-border)", background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
        />
        <input
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder={t({ ko: "비밀번호 확인", en: "Confirm password", ja: "パスワード確認", zh: "确认密码", de: "Passwort bestätigen" })}
          className="w-full rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "var(--th-card-border)", background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
        />
      </div>

      {message && (
        <p className="text-xs" style={{ color: message.type === "ok" ? "var(--th-accent)" : "#ef4444" }}>
          {message.text}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={handleSetPassword}
          className="rounded-lg px-3 py-1.5 text-xs font-medium"
          style={{ background: "var(--th-accent)", color: "#000" }}
        >
          {passwordConfigured
            ? t({ ko: "변경", en: "Change", ja: "変更", zh: "更改", de: "Ändern" })
            : t({ ko: "설정", en: "Enable", ja: "設定", zh: "启用", de: "Aktivieren" })}
        </button>
        {passwordConfigured && (
          <button
            type="button"
            disabled={loading}
            onClick={handleRemovePassword}
            className="rounded-lg border px-3 py-1.5 text-xs"
            style={{ borderColor: "#ef4444", color: "#ef4444" }}
          >
            {t({ ko: "비활성화", en: "Remove", ja: "削除", zh: "移除", de: "Entfernen" })}
          </button>
        )}
      </div>
    </section>
  );
}
```

Then add `<RemoteAccessSection t={t} />` inside the return of `GeneralSettingsTab`, after the last existing section.

Note: `del` from `api/core.ts` needs the body for this endpoint. Check if `del` supports a body — current implementation at line 339 is `return request<T>(url, { method: "DELETE" })` which does NOT pass a body. Either modify `del` to accept an optional body, or use `request` directly:

```typescript
// Instead of del("/api/auth/password"), use:
await request("/api/auth/password", {
  method: "DELETE",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ current_password: currentPassword }),
});
```

Import `request` from `../../api/core`.

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/components/settings/GeneralSettingsTab.tsx
git commit -m "$(cat <<'EOF'
feat: add Remote Access password settings UI in GeneralSettingsTab
EOF
)"
```

---

### Task 7: Update documentation and final verification

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add Remote Access section to CLAUDE.md**

Add after the "Environment" section (before "Common Pitfalls"):

```markdown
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
```

- [ ] **Step 2: Run full verification**

```bash
pnpm exec tsc --noEmit
pnpm test:api
pnpm test:web
pnpm lint
pnpm format:check
```

Fix any issues.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: add Remote Access password protection section to CLAUDE.md"
```
