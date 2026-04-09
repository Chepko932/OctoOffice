# Security Hygiene Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the Express security posture — HTTP headers via helmet, centralized auth middleware, Zod input validation on unprotected routes, CI dependency scanning, and Dependabot.

**Architecture:** Six tasks, ordered by dependency. Task 1 installs helmet and mounts it in the middleware chain. Task 2 exports a shared `requireAuth` from `auth.ts` and replaces all 8 local copies. Task 3 adds `requireAuth` to 3 route files that have no auth at all. Task 4 adds Zod schemas to unvalidated route handlers. Task 5 adds `pnpm audit` to CI and creates a Dependabot config. Task 6 updates `SECURITY.md`.

**Tech Stack:** Express 5, helmet, Zod 4, pnpm, GitHub Actions, Dependabot

**Spec:** `docs/superpowers/specs/2026-04-03-security-hygiene-design.md`

---

## File Map

### Task 1: Install and mount helmet
- Modify: `package.json` (add `helmet` dependency)
- Modify: `server/security/auth.ts:180-202` (mount helmet in `installSecurityMiddleware`)

### Task 2: Export shared `requireAuth` and replace 8 local copies
- Modify: `server/security/auth.ts` (add `requireAuth` export)
- Modify: `server/modules/routes/docs/routes.ts:50-56`
- Modify: `server/modules/routes/core/tasks/phase-approval.ts:71-74`
- Modify: `server/modules/routes/core/design-parser.ts:117-122`
- Modify: `server/modules/routes/ops/servers.ts:20-26`
- Modify: `server/modules/routes/ops/mcp-servers.ts:10-16`
- Modify: `server/modules/routes/ops/connectors.ts:12-18`
- Modify: `server/modules/routes/ops/comfyui-workflows.ts:13-19`
- Modify: `server/modules/routes/ops/operations.ts:83-89`

### Task 3: Add auth to unprotected route files
- Modify: `server/modules/routes/core/agents/sprites.ts` (add `requireAuth` import + mount)
- Modify: `server/modules/routes/ops/oauth/routes.ts` (add `requireAuth` to mutation routes)
- Modify: `server/modules/routes/ops/token-usage.ts` (add `requireAuth` import + mount)

### Task 4: Zod validation on unprotected routes
- Modify: `server/modules/routes/core/agents/sprites.ts` (add Zod schemas)
- Modify: `server/modules/routes/ops/oauth/routes.ts` (add Zod schemas)
- Modify: `server/modules/routes/ops/token-usage.ts` (add Zod schema)

### Task 5: CI security scanning + Dependabot
- Modify: `.github/workflows/ci.yml` (add `pnpm audit` step)
- Create: `.github/dependabot.yml`

### Task 6: Update SECURITY.md
- Modify: `SECURITY.md`

---

## Task 1: Install and Mount helmet

**Files:**
- Modify: `package.json`
- Modify: `server/security/auth.ts:180-202`

- [ ] **Step 1: Install helmet**

```bash
pnpm add helmet
```

- [ ] **Step 2: Verify helmet is in package.json**

```bash
grep '"helmet"' package.json
```

Expected: `"helmet": "^8.x.x"` (or similar) in `dependencies`.

- [ ] **Step 3: Import helmet and mount it in `installSecurityMiddleware`**

In `server/security/auth.ts`, add the import at the top:

```typescript
import helmet from "helmet";
```

Then in the `installSecurityMiddleware` function, add helmet as the **first** middleware, before the CORS wrapper. Replace lines 180-202:

```typescript
export function installSecurityMiddleware(app: Express): void {
  app.use(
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
    }),
  );

  const corsMiddleware = cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (isTrustedOrigin(origin)) return callback(null, true);
      return callback(new Error("origin_not_allowed"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["content-type", "authorization", "x-inbox-secret", "x-csrf-token", "x-task-interrupt-token"],
    maxAge: 600,
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    corsMiddleware(req, res, (err) => {
      if (err) {
        return res.status(403).json({ error: "origin_not_allowed" });
      }
      next();
    });
  });

  app.use(express.json({ limit: "12mb" }));
```

Everything after `express.json` stays unchanged (rate limiters, auth session, auth gate).

- [ ] **Step 4: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5: Run existing tests to verify nothing breaks**

```bash
pnpm test:api
```

Expected: all existing tests pass.

- [ ] **Step 6: Manually verify headers**

Start the dev server and check response headers:

```bash
curl -sI http://localhost:8790/api/health | grep -iE "(x-content-type|x-frame|strict-transport|content-security|x-powered|referrer-policy)"
```

Expected output includes:
- `Content-Security-Policy: default-src 'self'; ...`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Powered-By` should NOT appear.

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-lock.yaml server/security/auth.ts
git commit -m "feat: add helmet for HTTP security headers"
```

---

## Task 2: Export Shared `requireAuth` and Replace 8 Local Copies

**Files:**
- Modify: `server/security/auth.ts`
- Modify: 8 route files (see below)

- [ ] **Step 1: Add `requireAuth` export to `server/security/auth.ts`**

Add this after the `isAuthenticated` function (after line 115):

```typescript
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthenticated(req)) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}
```

Note: uses `function` declaration (not `const`) to match the existing export style in the file. `RequestHandler` type is not needed — Express infers it from the signature.

- [ ] **Step 2: Replace local copy in `server/modules/routes/docs/routes.ts`**

Remove lines 50-55 (the local `requireAuth` definition):

```typescript
  // DELETE these lines:
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!isAuthenticated(req)) {
      return res.status(401).json({ error: "unauthorized" });
    }
    return next();
  };
```

Update the import on line 2 to include `requireAuth`:

```typescript
import { isAuthenticated, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 3: Replace local copy in `server/modules/routes/core/tasks/phase-approval.ts`**

Remove lines 71-74 (the local `requireAuth` definition):

```typescript
  // DELETE these lines:
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!isAuthenticated(req)) return res.status(401).json({ error: "unauthorized" });
    return next();
  };
```

Update the import on line 4 to include `requireAuth`:

```typescript
import { isAuthenticated, requireAuth } from "../../../../security/auth.ts";
```

- [ ] **Step 4: Replace local copy in `server/modules/routes/core/design-parser.ts`**

Remove lines 117-122 (the local `requireAuth`). Update the import on line 3:

```typescript
import { isAuthenticated, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 5: Replace local copy in `server/modules/routes/ops/servers.ts`**

Remove lines 20-26. Update the import on line 3:

```typescript
import { isAuthenticated, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 6: Replace local copy in `server/modules/routes/ops/mcp-servers.ts`**

Remove lines 10-16. Update the import on line 2:

```typescript
import { isAuthenticated, isLoopbackRequest, shouldRequireCsrf, hasValidCsrfToken, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 7: Replace local copy in `server/modules/routes/ops/connectors.ts`**

Remove lines 12-18. Update the import on line 2:

```typescript
import { isAuthenticated, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 8: Replace local copy in `server/modules/routes/ops/comfyui-workflows.ts`**

Remove lines 13-19. Update the import on line 3:

```typescript
import { isAuthenticated, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 9: Replace local copy in `server/modules/routes/ops/operations.ts`**

Remove lines 83-89. Update the import on line 2:

```typescript
import { isAuthenticated, shouldRequireCsrf, hasValidCsrfToken, requireAuth } from "../../../security/auth.ts";
```

- [ ] **Step 10: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit
```

Expected: no errors. If any file still references its local `requireAuth`, tsc will report it as a duplicate or shadowed variable.

- [ ] **Step 11: Run all tests**

```bash
pnpm test
```

Expected: all tests pass — behavior is identical.

- [ ] **Step 12: Commit**

```bash
git add server/security/auth.ts server/modules/routes/docs/routes.ts server/modules/routes/core/tasks/phase-approval.ts server/modules/routes/core/design-parser.ts server/modules/routes/ops/servers.ts server/modules/routes/ops/mcp-servers.ts server/modules/routes/ops/connectors.ts server/modules/routes/ops/comfyui-workflows.ts server/modules/routes/ops/operations.ts
git commit -m "refactor: centralize requireAuth middleware in auth.ts"
```

---

## Task 3: Add Auth to Unprotected Route Files

Three route files have zero auth: `sprites.ts`, `oauth/routes.ts`, and `token-usage.ts`.

**Files:**
- Modify: `server/modules/routes/core/agents/sprites.ts`
- Modify: `server/modules/routes/ops/oauth/routes.ts`
- Modify: `server/modules/routes/ops/token-usage.ts`

- [ ] **Step 1: Add `requireAuth` to `sprites.ts`**

Add import at the top of `server/modules/routes/core/agents/sprites.ts`:

```typescript
import { requireAuth } from "../../../../security/auth.ts";
```

Add route-level auth inside `registerSpriteRoutes`, before the first `app.post(...)`:

```typescript
  app.use("/api/sprites", requireAuth);
```

- [ ] **Step 2: Add `requireAuth` to mutation routes in `oauth/routes.ts`**

Add import at the top of `server/modules/routes/ops/oauth/routes.ts`:

```typescript
import { requireAuth } from "../../../security/auth.ts";
```

Add auth to mutation endpoints. The OAuth callback and device-code flow endpoints must stay public (they're part of the OAuth handshake). Add `requireAuth` as route middleware to the mutation endpoints only:

- `app.post("/api/oauth/disconnect", requireAuth, (req, res) => {` (was `app.post("/api/oauth/disconnect", (req, res) => {`)
- `app.post("/api/oauth/refresh", requireAuth, async (req, res) => {` (was `app.post("/api/oauth/refresh", async (req, res) => {`)
- `app.post("/api/oauth/accounts/activate", requireAuth, (req, res) => {` (was `app.post("/api/oauth/accounts/activate", (req, res) => {`)
- `app.put("/api/oauth/accounts/:id", requireAuth, (req, res) => {` (was `app.put("/api/oauth/accounts/:id", (req, res) => {`)

Leave these endpoints unauthenticated (part of OAuth flow):
- `GET /api/oauth/accounts`
- `GET /api/oauth/accounts/:provider`
- `POST /api/oauth/github-copilot/device-poll` (polling during device auth flow)
- `GET /api/oauth/start`
- `GET /api/oauth/callback/*`

- [ ] **Step 3: Add `requireAuth` to `token-usage.ts`**

Add import at the top of `server/modules/routes/ops/token-usage.ts`:

```typescript
import { requireAuth } from "../../../security/auth.ts";
```

Add route-level auth inside the register function, before the first route handler:

```typescript
  app.use("/api/ops/token-usage", requireAuth);
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5: Run all tests**

```bash
pnpm test
```

Expected: all tests pass. If any existing tests hit these endpoints without auth tokens, they'll need auth headers added — but these endpoints were previously uncovered by tests, so this is unlikely.

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/core/agents/sprites.ts server/modules/routes/ops/oauth/routes.ts server/modules/routes/ops/token-usage.ts
git commit -m "fix: add auth middleware to unprotected sprite, OAuth, and token-usage routes"
```

---

## Task 4: Zod Validation on Unprotected Routes

**Files:**
- Modify: `server/modules/routes/core/agents/sprites.ts`
- Modify: `server/modules/routes/ops/oauth/routes.ts`
- Modify: `server/modules/routes/ops/token-usage.ts`

The project uses `zod/v4` (not `zod` directly). Reference pattern from `server/modules/routes/ops/api-providers.ts`.

- [ ] **Step 1: Add Zod schemas to `sprites.ts`**

Add import at the top of `server/modules/routes/core/agents/sprites.ts`:

```typescript
import { z } from "zod/v4";
```

Add schemas before `registerSpriteRoutes`:

```typescript
const ProcessSpriteBody = z.object({
  image: z.string().max(10_000_000),
});

const RegisterSpritesBody = z.object({
  sprites: z.record(z.string()).refine((obj) => Object.keys(obj).length <= 50, "Too many sprites (max 50)"),
  spriteNumber: z.number().int().min(1).max(9999),
});
```

Replace the `POST /api/sprites/process` handler body opening. Replace:

```typescript
      const { image } = req.body as { image: string };
      if (!image) return res.status(400).json({ error: "image_required" });
```

With:

```typescript
      const parsed = ProcessSpriteBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "validation_failed", detail: parsed.error.issues.map((i) => (i.path.length > 0 ? i.path.join(".") + ": " : "") + i.message).join("; ") });
      }
      const { image } = parsed.data;
      if (!image) return res.status(400).json({ error: "image_required" });
```

Replace the `POST /api/sprites/register` handler body opening. Replace:

```typescript
      const { sprites, spriteNumber } = req.body as {
        sprites: Record<string, string>;
        spriteNumber: number;
      };
      if (sprites === undefined || spriteNumber === undefined || spriteNumber === null) {
        return res.status(400).json({ error: "missing_data" });
      }
      if (!Number.isInteger(spriteNumber) || spriteNumber < 1 || spriteNumber > 9999) {
        return res.status(400).json({ error: "invalid_sprite_number" });
      }
      if (typeof sprites !== "object" || Array.isArray(sprites)) {
        return res.status(400).json({ error: "invalid_sprites_payload" });
      }
```

With:

```typescript
      const parsed = RegisterSpritesBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "validation_failed", detail: parsed.error.issues.map((i) => (i.path.length > 0 ? i.path.join(".") + ": " : "") + i.message).join("; ") });
      }
      const { sprites, spriteNumber } = parsed.data;
```

- [ ] **Step 2: Add Zod schemas to `oauth/routes.ts`**

Add import at the top of `server/modules/routes/ops/oauth/routes.ts`:

```typescript
import { z } from "zod/v4";
```

Add schemas before `registerOAuthRoutes` (or wherever the route registration function is):

```typescript
const DevicePollBody = z.object({
  stateId: z.string().optional(),
});

const DisconnectBody = z.object({
  provider: z.string(),
  account_id: z.string().optional(),
});

const RefreshBody = z.object({
  provider: z.string(),
  account_id: z.string().optional(),
});

const ActivateAccountBody = z.object({
  provider: z.string(),
  account_id: z.string(),
  mode: z.enum(["exclusive", "add", "remove", "toggle"]).optional(),
});

const UpdateAccountBody = z.object({
  label: z.string().nullable().optional(),
  model_override: z.string().nullable().optional(),
  priority: z.number().optional(),
  status: z.enum(["active", "disabled"]).optional(),
});
```

For each endpoint, replace the `req.body as { ... }` cast with a `safeParse` call. The pattern is the same for each — example for `POST /api/oauth/disconnect`:

Replace:

```typescript
    const body = (req.body as { provider?: string; account_id?: string }) ?? {};
    const provider = normalizeOAuthProvider(body.provider ?? "");
    const accountId = body.account_id;
```

With:

```typescript
    const parsed = DisconnectBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: "validation_failed", detail: parsed.error.issues.map((i) => (i.path.length > 0 ? i.path.join(".") + ": " : "") + i.message).join("; ") });
    }
    const provider = normalizeOAuthProvider(parsed.data.provider);
    const accountId = parsed.data.account_id;
```

Apply the same pattern for:
- `POST /api/oauth/github-copilot/device-poll` → use `DevicePollBody`
- `POST /api/oauth/refresh` → use `RefreshBody`
- `POST /api/oauth/accounts/activate` → use `ActivateAccountBody`
- `PUT /api/oauth/accounts/:id` → use `UpdateAccountBody`

- [ ] **Step 3: Add Zod schema to `token-usage.ts`**

Add import at the top of `server/modules/routes/ops/token-usage.ts`:

```typescript
import { z } from "zod/v4";
```

Add schema:

```typescript
const BulkTokenUsageBody = z.object({
  agent_ids: z.array(z.string()).max(200).optional(),
});
```

Replace the cast in `POST /api/ops/token-usage/bulk`. Replace:

```typescript
      const { agent_ids } = req.body as { agent_ids?: string[] };
      if (!Array.isArray(agent_ids) || agent_ids.length === 0) {
        return res.status(400).json({ error: "invalid_body", message: "agent_ids must be a non-empty array" });
      }
      const ids = agent_ids.slice(0, 200);
```

With:

```typescript
      const parsed = BulkTokenUsageBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "validation_failed", detail: parsed.error.issues.map((i) => (i.path.length > 0 ? i.path.join(".") + ": " : "") + i.message).join("; ") });
      }
      const agent_ids = parsed.data.agent_ids;
      if (!Array.isArray(agent_ids) || agent_ids.length === 0) {
        return res.status(400).json({ error: "invalid_body", message: "agent_ids must be a non-empty array" });
      }
      const ids = agent_ids;
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5: Run all tests**

```bash
pnpm test
```

Expected: all tests pass.

- [ ] **Step 6: Run format check**

```bash
pnpm format
```

The Zod `.map(...)` chains can be long — Prettier will wrap them correctly.

- [ ] **Step 7: Commit**

```bash
git add server/modules/routes/core/agents/sprites.ts server/modules/routes/ops/oauth/routes.ts server/modules/routes/ops/token-usage.ts
git commit -m "feat: add Zod input validation to sprite, OAuth, and token-usage routes"
```

---

## Task 5: CI Security Scanning + Dependabot

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `.github/dependabot.yml`

- [ ] **Step 1: Add `pnpm audit` step to CI**

In `.github/workflows/ci.yml`, in the `quality` job, add a new step after "Install dependencies" (after line 93) and before "Run format check":

```yaml
      - name: Security audit
        run: pnpm audit --prod --audit-level=high
```

- [ ] **Step 2: Create Dependabot configuration**

Create `.github/dependabot.yml`:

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

- [ ] **Step 3: Verify audit passes locally**

```bash
pnpm audit --prod --audit-level=high
```

Expected: exit code 0 (no high/critical vulnerabilities). If it fails, the `pnpm.overrides` in `package.json` may need updating — fix before committing.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml .github/dependabot.yml
git commit -m "ci: add pnpm audit step and Dependabot configuration"
```

---

## Task 6: Update SECURITY.md

**Files:**
- Modify: `SECURITY.md`

- [ ] **Step 1: Update the supported versions table**

In `SECURITY.md`, replace lines 7-9:

```markdown
| 1.2.x | Yes |
| < 1.2.0 | No |
```

With:

```markdown
| 2.0.x | Yes |
| < 2.0.0 | No |
```

- [ ] **Step 2: Commit**

```bash
git add SECURITY.md
git commit -m "docs: update SECURITY.md supported version to 2.0.x"
```
