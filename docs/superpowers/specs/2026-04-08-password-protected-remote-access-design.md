# Password-Protected Remote Access

**Date:** 2026-04-08
**Status:** Approved

## Problem

The app is only usable via localhost. Over Tailscale/remote IPs, the session bootstrap fails (401) because `isLoopbackRequest` is a prerequisite for `GET /api/auth/session`. Without a session, no CSRF token is issued, and all POST requests fail silently. The empty `catch` block in `DecisionInboxModal.tsx` masks the error on the frontend.

## Solution

Optional password in Settings. When set: remote access is allowed, a fullscreen login page protects the app. When not set: localhost works as before, remote stays locked.

## Auth Flow

```
Request arrives
  │
  ├─ Loopback (localhost/127.0.0.1/::1)?
  │    → Pass through as before (no password required)
  │
  └─ Remote (Tailscale, LAN, etc.)?
       ├─ Password configured?
       │    ├─ Valid session cookie? → Pass through
       │    └─ No cookie / invalid? → 401 (frontend redirects to /login)
       │
       └─ No password configured?
            → 401 (as before)
```

## Password Storage

- Stored in `settings` table: key = `access_password_hash`
- Hash format: `scrypt:<base64-salt>:<base64-hash>` (salt = 16 random bytes, keylen = 64)
- Uses `node:crypto` scrypt — no new dependency
- Follows existing pattern: project already uses `node:crypto` for AES-GCM encryption of OAuth tokens

## Remote Sessions

- On successful login: random 32-byte session token generated
- Stored in `settings` table as `remote_session:<token>` with value = JSON `{ created_at, ip, user_agent }`
- Session cookie `claw_session` receives this token (same cookie name as existing auth)
- Remote sessions can be invalidated independently of the master `SESSION_AUTH_TOKEN`
- Sessions expire after 7 days (configurable)
- Removing the password invalidates all active remote sessions

## Backend Changes

### New File: `server/security/password.ts`

Scrypt-based password hashing and verification, plus remote session token management.

**Exports:**

```typescript
// Password hashing
hashPassword(plaintext: string): Promise<string>
// Returns "scrypt:<base64-salt>:<base64-hash>"

verifyPassword(plaintext: string, stored: string): Promise<boolean>
// Timing-safe comparison of scrypt hashes

// Remote session management
createRemoteSession(db: DatabaseSync, ip: string, userAgent: string): string
// Returns session token, stores in settings

validateRemoteSession(db: DatabaseSync, token: string): boolean
// Checks token exists and is not expired

invalidateRemoteSession(db: DatabaseSync, token: string): void
// Removes session from settings

invalidateAllRemoteSessions(db: DatabaseSync): void
// Removes all remote_session:* entries from settings

// Password check
isPasswordConfigured(db: DatabaseSync): boolean
// Returns true if access_password_hash exists in settings
```

### New Endpoints

| Endpoint | Method | Auth Required | Purpose |
|---|---|---|---|
| `/api/auth/status` | GET | No | Returns `{ passwordConfigured: boolean, authenticated: boolean, isRemote: boolean }` |
| `/api/auth/login` | POST | No | Body: `{ password }`. Validates password, returns session cookie + CSRF token |
| `/api/auth/logout` | POST | Yes | Invalidates current remote session, clears cookie |

### Modified: `server/security/auth.ts`

**`GET /api/auth/session` changes:**

Current (line 240-248):
```typescript
app.get("/api/auth/session", (req, res) => {
    const bearer = bearerToken(req);
    const hasBearerAuth = bearer !== null && safeSecretEquals(bearer, SESSION_AUTH_TOKEN);
    if (!isLoopbackRequest(req) && !hasBearerAuth) {
      return res.status(401).json({ error: "unauthorized" });
    }
    issueSessionCookie(req, res);
    res.json({ ok: true, csrf_token: CSRF_TOKEN });
});
```

New behavior:
```
if loopback → issue session + CSRF (unchanged)
if bearer auth → issue session + CSRF (unchanged)
if remote + valid remote session cookie → issue CSRF token
if remote + no valid session → 401
```

**`isAuthenticated()` changes:**

Current: checks Bearer token OR master session cookie.
New: also accepts valid remote session tokens in the cookie.

```typescript
function isAuthenticated(req: Request): boolean {
  const bearer = bearerToken(req);
  if (bearer && safeSecretEquals(bearer, SESSION_AUTH_TOKEN)) return true;
  const cookieToken = cookieSessionToken(req);
  if (cookieToken && safeSecretEquals(cookieToken, SESSION_AUTH_TOKEN)) return true;
  // NEW: check remote session token
  if (cookieToken && validateRemoteSession(db, cookieToken)) return true;
  return false;
}
```

**New endpoint: `GET /api/auth/status`**

Public endpoint (no auth required). Returns minimal info for the frontend to decide whether to show login page:

```typescript
app.get("/api/auth/status", (req, res) => {
    res.json({
      passwordConfigured: isPasswordConfigured(db),
      authenticated: isAuthenticated(req),
      isRemote: !isLoopbackRequest(req),
    });
});
```

**New endpoint: `POST /api/auth/login`**

```typescript
app.post("/api/auth/login", loginRateLimiter, async (req, res) => {
    const { password } = req.body;
    if (!password || typeof password !== "string") {
      return res.status(400).json({ error: "password_required" });
    }
    const hash = getPasswordHash(db);
    if (!hash) {
      return res.status(403).json({ error: "remote_access_not_configured" });
    }
    const valid = await verifyPassword(password, hash);
    if (!valid) {
      return res.status(401).json({ error: "invalid_password" });
    }
    const ip = req.socket.remoteAddress ?? "unknown";
    const ua = req.header("user-agent") ?? "unknown";
    const sessionToken = createRemoteSession(db, ip, ua);
    // Set session cookie with the remote session token
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true, sameSite: "strict", path: "/",
      secure: req.header("x-forwarded-proto") === "https",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
    res.json({ ok: true, csrf_token: CSRF_TOKEN });
});
```

**New endpoint: `POST /api/auth/logout`**

```typescript
app.post("/api/auth/logout", (req, res) => {
    const cookieToken = cookieSessionToken(req);
    if (cookieToken) invalidateRemoteSession(db, cookieToken);
    res.clearCookie(SESSION_COOKIE_NAME);
    res.json({ ok: true });
});
```

### Modified: `server/security/rate-limit.ts`

New rate limiter for login endpoint:

```typescript
export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,   // 1 minute
  max: 5,                 // 5 attempts per minute per IP
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isLoopbackRequest(req),
});
```

Additional IP lockout after 10 failed attempts: 15-minute block. Tracked in-memory via a `Map<string, { count: number, lockedUntil: number }>`. Resets on server restart (acceptable for brute-force protection).

## Frontend Changes

### New Component: `src/pages/LoginPage.tsx`

Fullscreen login page matching the pixel-art theme:
- Centered card with OctoOffice logo
- Password input field
- Submit button
- Error message on failed login ("Invalid password")
- Redirects to original URL after successful login
- Responsive (works on mobile)

### Modified: `src/api/core.ts`

**New function: `checkAuthStatus()`**
- Calls `GET /api/auth/status`
- Returns `{ passwordConfigured, authenticated, isRemote }`
- Called once at app startup

**New function: `login(password: string)`**
- Calls `POST /api/auth/login` with password
- On success: stores CSRF token in sessionStorage, returns true
- On failure: returns false

**Modified: `doBootstrapSession()`**
- On 401 from remote: don't show browser prompt, let the app redirect to login page instead

### Modified: `src/App.tsx` (or equivalent root component)

Add auth gate at the top level:

```tsx
function App() {
  const [authState, setAuthState] = useState<"loading" | "authenticated" | "login_required">("loading");

  useEffect(() => {
    checkAuthStatus().then(status => {
      if (!status.isRemote || status.authenticated) {
        setAuthState("authenticated");
      } else if (status.passwordConfigured) {
        setAuthState("login_required");
      } else {
        setAuthState("authenticated"); // no password = localhost-only, handled by API
      }
    });
  }, []);

  if (authState === "loading") return <LoadingSpinner />;
  if (authState === "login_required") return <LoginPage onSuccess={() => setAuthState("authenticated")} />;
  return <AppMainLayout />;
}
```

### Modified: `src/components/settings/GeneralSettingsTab.tsx`

New "Remote Access" section:

| State | UI |
|---|---|
| No password set | "Remote access is disabled. Set a password to enable access from other devices." + password input + confirm input + "Enable Remote Access" button |
| Password set | "Remote access is protected." + "Change Password" button + "Remove Password" button (with confirmation) |

**Set password:** `PUT /api/auth/password` with `{ password }` — hashes and stores
**Change password:** `PUT /api/auth/password` with `{ current_password, new_password }` — verifies old, stores new
**Remove password:** `DELETE /api/auth/password` with `{ current_password }` — verifies, removes hash, invalidates all remote sessions

### New Endpoints for Password Management (Settings)

| Endpoint | Method | Auth Required | Purpose |
|---|---|---|---|
| `PUT /api/auth/password` | PUT | Yes | Set or change password |
| `DELETE /api/auth/password` | DELETE | Yes | Remove password, invalidate remote sessions |

## Affected Files

### New Files

| File | Purpose |
|---|---|
| `server/security/password.ts` | Password hashing (scrypt), remote session CRUD |
| `src/pages/LoginPage.tsx` | Fullscreen login UI |

### Modified Files

| File | Change |
|---|---|
| `server/security/auth.ts` | New endpoints (status, login, logout, password mgmt), extended `isAuthenticated` for remote sessions |
| `server/security/rate-limit.ts` | Login rate limiter + IP lockout |
| `src/api/core.ts` | `checkAuthStatus()`, `login()`, modified bootstrap |
| `src/App.tsx` | Auth gate at root level |
| `src/components/settings/GeneralSettingsTab.tsx` | Remote Access password UI |
| `CLAUDE.md` | Documentation update |

## What Does NOT Change

- **Localhost access** remains password-free
- **WebSocket auth** works automatically (cookie-based, same cookie)
- **Messenger webhooks** use `INBOX_WEBHOOK_SECRET`, unaffected
- **Agent CLI processes** run locally, unaffected
- **OAuth tokens** encrypted separately, unaffected
- **API_AUTH_TOKEN env var** still works as Bearer token for programmatic access

## Security Considerations

- Scrypt with 16-byte random salt, keylen 64 — resistant to brute force and rainbow tables
- Timing-safe comparison via `crypto.timingSafeEqual` — prevents timing attacks
- Rate limiting: 5 attempts/min/IP, lockout after 10 failures for 15 min
- HttpOnly + SameSite=Strict cookies — prevents XSS and CSRF
- Secure flag set when HTTPS detected — prevents cookie sniffing
- Remote sessions stored with IP and user-agent for audit
- Password removal invalidates all remote sessions immediately

## Edge Cases

### Server restart with active remote sessions
Remote session tokens are stored in SQLite `settings` table, so they survive restarts. Sessions continue to work.

### Password changed while remote session active
Changing the password does NOT invalidate existing sessions (they're token-based, not password-based). User can explicitly "Remove Password" to invalidate all sessions.

### Tailscale + localhost simultaneously
Localhost requests bypass password entirely. Only remote requests require login.

### No API provider configured (no LLM for CEO routing)
Unrelated — password auth is independent of API providers.
