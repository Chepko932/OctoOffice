# Security Hygiene Design

**Date:** 2026-04-03
**Status:** Approved
**Scope:** HTTP security headers, auth middleware deduplication, input validation, CI security scanning, dependency management

---

## Problem

OctoOffice is deployed in varying environments — local-only, Tailscale tunnels, LAN servers, and public cloud. The current security posture has gaps that matter across all these scenarios:

1. No HTTP security headers (CSP, HSTS, X-Frame-Options, etc.)
2. 8 copy-pasted `requireAuth` middleware definitions with no shared export
3. Multiple route endpoints accept `req.body` via bare TypeScript casts without runtime validation
4. No automated dependency vulnerability scanning in CI
5. No Dependabot configuration for automated dependency update PRs
6. `SECURITY.md` references version `1.2.x` — project is at `2.0.1`

## Approach

Install `helmet` for security headers, centralize auth middleware, add Zod validation at unprotected route boundaries, add `pnpm audit` to CI, configure Dependabot. All changes are incremental, independently revertable, and introduce no breaking changes.

---

## 1. helmet + Security Headers

### Install

Add `helmet` as a production dependency.

### Mount

In `server/security/auth.ts` → `installSecurityMiddleware()`, mount `helmet()` as the first middleware, before CORS and body parser.

### Configuration

```ts
helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:"],
      workerSrc: ["'self'", "blob:"],
      frameSrc: ["'none'"],
    },
  },
  hsts: { maxAge: 31536000, includeSubDomains: true },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
})
```

### Rationale

- `styleSrc: 'unsafe-inline'` — required for Tailwind CSS and PixiJS inline styles
- `imgSrc: data:, blob:` — Base64 sprite processing and PixiJS canvas export
- `connectSrc: ws:, wss:` — WebSocket connections to own server
- `workerSrc: blob:` — PixiJS Web Workers
- `frameSrc: 'none'` — app should never be iframed
- `unsafe-eval` is not included anywhere
- HSTS only activates over HTTPS; harmless on plain HTTP

### Headers set by helmet (defaults)

| Header | Value |
|--------|-------|
| `Content-Security-Policy` | As configured above |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` (via CSP `frame-ancestors` + legacy header) |
| `X-DNS-Prefetch-Control` | `off` |
| `X-Download-Options` | `noopen` |
| `X-Permitted-Cross-Domain-Policies` | `none` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Powered-By` | Removed |

---

## 2. Shared `requireAuth` Middleware

### New export in `server/security/auth.ts`

```ts
export const requireAuth: RequestHandler = (req, res, next) => {
  if (!isAuthenticated(req)) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
};
```

### Migration

Remove local `requireAuth` definitions and replace with import from `server/security/auth.ts` in:

| File | Line (approx) |
|------|---------------|
| `server/modules/routes/docs/routes.ts` | 50 |
| `server/modules/routes/core/tasks/phase-approval.ts` | 71 |
| `server/modules/routes/core/design-parser.ts` | 117 |
| `server/modules/routes/ops/servers.ts` | 20 |
| `server/modules/routes/ops/mcp-servers.ts` | 10 |
| `server/modules/routes/ops/connectors.ts` | 12 |
| `server/modules/routes/ops/comfyui-workflows.ts` | 13 |
| `server/modules/routes/ops/operations.ts` | 83 |

Behavior is identical — only the source changes. No route changes its auth semantics.

---

## 3. Zod Validation at Route Boundaries

Add Zod schemas to endpoints that currently use bare `req.body as` casts. On validation failure, return `400 { error: "validation_error", details: [...] }`.

### `server/modules/routes/core/agents/sprites.ts`

**`POST /api/sprites/process`**
```ts
const ProcessSpriteBody = z.object({
  image: z.string().max(10_000_000),
});
```

**`POST /api/sprites/register`**
```ts
const RegisterSpritesBody = z.object({
  sprites: z.record(z.string()).refine(
    (obj) => Object.keys(obj).length <= 50,
    "Too many sprites (max 50)"
  ),
  spriteNumber: z.number().int().min(0).max(999),
});
```

### `server/modules/routes/ops/oauth/routes.ts`

**`POST /device-poll`**
```ts
const DevicePollBody = z.object({
  stateId: z.string().optional(),
});
```

**`POST /disconnect`**
```ts
const DisconnectBody = z.object({
  provider: z.string(),
  account_id: z.string().optional(),
});
```

**`POST /refresh`**
```ts
const RefreshBody = z.object({
  provider: z.string(),
  account_id: z.string().optional(),
});
```

**`POST /accounts/activate`**
```ts
const ActivateBody = z.object({
  provider: z.string(),
  account_id: z.string(),
  mode: z.enum(["exclusive", "add", "remove", "toggle"]).optional(),
});
```

**`PUT /accounts/:id`**
```ts
const UpdateAccountBody = z.object({
  label: z.string().optional(),
  model_override: z.string().optional(),
  priority: z.number().optional(),
  status: z.string().optional(),
});
```

### `server/modules/routes/ops/token-usage.ts`

**Reset endpoint**
```ts
const ResetTokenUsageBody = z.object({
  agent_ids: z.array(z.string()).max(100).optional(),
});
```

### Pattern

Follow existing Zod usage in `server/modules/routes/ops/api-providers.ts`:
```ts
const parsed = Schema.safeParse(req.body);
if (!parsed.success) {
  res.status(400).json({ error: "validation_error", details: parsed.error.issues });
  return;
}
const body = parsed.data;
```

---

## 4. CI Security Scanning

### `pnpm audit` step in `.github/workflows/ci.yml`

Add to the `quality` job, after `pnpm install --frozen-lockfile`:

```yaml
- name: Security audit
  run: pnpm audit --prod --audit-level=high
```

- `--prod` — only production dependencies (dev-deps are not a deployment risk)
- `--audit-level=high` — blocks on high/critical only, avoids CI fragility from moderate advisories
- Existing `pnpm.overrides` in `package.json` already pin known CVE fixes; this step ensures they stay current

### Dependabot configuration

New file `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 10
    labels: ["dependencies"]
    groups:
      minor-and-patch:
        update-types: ["minor", "patch"]
```

- Weekly checks, max 10 open PRs
- Minor/patch updates grouped into single PRs
- Major updates arrive individually for deliberate review

---

## 5. SECURITY.md Update

Update the supported versions table:

```markdown
| Version | Supported |
|---------|-----------|
| 2.0.x   | Yes       |
| < 2.0.0 | No        |
```

---

## Out of Scope

- `@typescript-eslint/no-explicit-any` → `error` (138 locations, separate initiative)
- Multi-user auth / RBAC (architectural change, separate project)
- Rate limiting adjustments (current defaults are reasonable)
- Swallowed `.catch(() => {})` blocks (related to error handling initiative, not security headers)

## Risk Assessment

| Change | Risk | Mitigation |
|--------|------|------------|
| helmet CSP | Medium — could block legitimate resources | Test all views (Office, Tasks, Pack Editor) after adding; CSP violations appear in browser console |
| requireAuth dedup | None — identical behavior | Existing tests + E2E cover auth gating |
| Zod validation | Low — new 400s for previously-unchecked invalid input | Only rejects requests that would have failed downstream anyway |
| pnpm audit in CI | None — additive step | `--audit-level=high` prevents false positives |
| Dependabot | None — creates PRs only, no auto-merge | Manual review required |

## Testing Strategy

- **helmet:** Manual verification of response headers via `curl -I`. E2E tests will catch if CSP blocks critical resources (fonts, sprites, WebSocket).
- **requireAuth:** Existing auth tests cover the behavior. A focused test that imports the shared middleware verifies the export works.
- **Zod schemas:** Unit tests per schema — valid input passes, invalid input returns 400 with correct error shape.
- **CI audit:** Verify the step runs green on the PR itself.
