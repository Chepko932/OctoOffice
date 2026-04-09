# OAuthContext Module Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract all OAuth functions into a standalone `OAuthContext` module, migrate 3 OAuth consumer files to use it directly via parameter injection, and maintain backward compatibility for all other consumers.

**Architecture:** A new factory `createOAuthContext(deps)` wraps the existing `createOAuthTools()` and `createCredentialTools()` factories plus refactored helper/status builders. OAuth route files receive `OAuthContext` directly instead of `RuntimeContext`. Backward compatibility is maintained via `Object.assign(runtimeContext, oauthCtx)`.

**Tech Stack:** TypeScript 5.9, Express 5, node:sqlite, Vitest

**Spec:** `docs/superpowers/specs/2026-04-09-oauth-context-extraction-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `server/contexts/oauth-context.ts` | CREATE | OAuthDeps interface + createOAuthContext factory |
| `server/modules/routes/ops/oauth/helpers.ts` | MODIFY | Narrow from RuntimeContext to OAuthHelperDeps |
| `server/modules/routes/ops/oauth/status.ts` | MODIFY | Narrow from RuntimeContext to OAuthStatusDeps |
| `server/modules/routes/ops/oauth/routes.ts` | MODIFY | Accept OAuthContext + base deps instead of RuntimeContext |
| `server/modules/routes/ops.ts` | MODIFY | Pass oauthCtx to registerOAuthRoutes |
| `server/server-main.ts` | MODIFY | Create oauthCtx, assign to runtimeContext, pass to routes |
| `server/test/contexts/oauth-context.test.ts` | CREATE | Unit tests for factory |

---

### Task 1: Create OAuthContext Factory

**Files:**
- Create: `server/contexts/oauth-context.ts`
- Create: `server/test/contexts/oauth-context.test.ts`

- [ ] **Step 1: Read the existing factories to understand their interfaces**

Read these files to understand the factory signatures:
- `server/modules/workflow/agents/providers/oauth-tools.ts` — find `createOAuthTools` and its deps type (`CreateOAuthToolsDeps`)
- `server/modules/workflow/agents/providers/credential-tools.ts` — find `createCredentialTools` (zero deps)
- `server/types/runtime-context-domains.ts` — find the `OAuthContext` interface (the target shape)

- [ ] **Step 2: Write failing tests**

```typescript
// server/test/contexts/oauth-context.test.ts
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createOAuthContext } from "../../contexts/oauth-context.ts";
import { applyBaseSchema } from "../../modules/bootstrap/schema/base-schema.ts";

let db: DatabaseSync;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  applyBaseSchema(db);
});

afterEach(() => {
  db.close();
});

describe("createOAuthContext", () => {
  it("returns an object with all expected OAuth properties", () => {
    const ctx = createOAuthContext({
      db,
      nowMs: () => Date.now(),
      runInTransaction: (fn) => fn(),
      ensureOAuthActiveAccount: () => {},
      getActiveOAuthAccountIds: () => [],
      setActiveOAuthAccount: () => {},
      setOAuthActiveAccounts: () => {},
      removeActiveOAuthAccount: () => {},
    });

    // Credential tools (standalone)
    expect(typeof ctx.readClaudeToken).toBe("function");
    expect(typeof ctx.readCodexTokens).toBe("function");
    expect(typeof ctx.readGeminiCreds).toBe("function");
    expect(typeof ctx.freshGeminiToken).toBe("function");
    expect(typeof ctx.fileExistsNonEmpty).toBe("function");

    // OAuth tools
    expect(typeof ctx.normalizeOAuthProvider).toBe("function");
    expect(typeof ctx.getOAuthAccounts).toBe("function");
    expect(typeof ctx.getPreferredOAuthAccounts).toBe("function");
    expect(typeof ctx.getDecryptedOAuthToken).toBe("function");
    expect(typeof ctx.refreshGoogleToken).toBe("function");
    expect(typeof ctx.exchangeCopilotToken).toBe("function");
    expect(typeof ctx.rotateOAuthAccounts).toBe("function");
    expect(typeof ctx.getProviderModelConfig).toBe("function");

    // Constants
    expect(ctx.ANTIGRAVITY_ENDPOINTS).toBeDefined();
    expect(ctx.ANTIGRAVITY_DEFAULT_PROJECT).toBeDefined();
    expect(typeof ctx.GEMINI_OAUTH_CLIENT_ID).toBe("string");
    expect(typeof ctx.GEMINI_OAUTH_CLIENT_SECRET).toBe("string");
  });

  it("credential tools work without db", () => {
    const ctx = createOAuthContext({
      db,
      nowMs: () => Date.now(),
      runInTransaction: (fn) => fn(),
      ensureOAuthActiveAccount: () => {},
      getActiveOAuthAccountIds: () => [],
      setActiveOAuthAccount: () => {},
      setOAuthActiveAccounts: () => {},
      removeActiveOAuthAccount: () => {},
    });

    // These read from filesystem, not db — should not throw
    const token = ctx.readClaudeToken();
    expect(token === null || typeof token === "string").toBe(true);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/contexts/oauth-context.test.ts`
Expected: FAIL — cannot resolve `../../contexts/oauth-context.ts`

- [ ] **Step 4: Implement the factory**

Create `server/contexts/oauth-context.ts`:

```typescript
import type { DatabaseSync } from "node:sqlite";
import { createOAuthTools } from "../modules/workflow/agents/providers/oauth-tools.ts";
import { createCredentialTools } from "../modules/workflow/agents/providers/credential-tools.ts";
import type { OAuthContext } from "../types/runtime-context-domains.ts";

export interface OAuthDeps {
  db: DatabaseSync;
  nowMs: () => number;
  runInTransaction: (fn: () => void) => void;
  // These come from BaseRuntimeContext (OAuth management built into server-main.ts)
  ensureOAuthActiveAccount: (provider: string) => void;
  getActiveOAuthAccountIds: (provider: string) => string[];
  setActiveOAuthAccount: (provider: string, accountId: string) => void;
  setOAuthActiveAccounts: (provider: string, accountIds: string[]) => void;
  removeActiveOAuthAccount: (provider: string, accountId: string) => void;
}

export function createOAuthContext(deps: OAuthDeps): OAuthContext {
  const credentialTools = createCredentialTools();
  const oauthTools = createOAuthTools({
    db: deps.db,
    nowMs: deps.nowMs,
    ensureOAuthActiveAccount: deps.ensureOAuthActiveAccount,
    getActiveOAuthAccountIds: deps.getActiveOAuthAccountIds,
  });

  return {
    // Constants from oauth-tools
    ANTIGRAVITY_ENDPOINTS: oauthTools.ANTIGRAVITY_ENDPOINTS,
    ANTIGRAVITY_DEFAULT_PROJECT: oauthTools.ANTIGRAVITY_DEFAULT_PROJECT,

    // Constants from credential-tools
    GEMINI_OAUTH_CLIENT_ID: credentialTools.GEMINI_OAUTH_CLIENT_ID,
    GEMINI_OAUTH_CLIENT_SECRET: credentialTools.GEMINI_OAUTH_CLIENT_SECRET,
    GEMINI_PROJECT_TTL: credentialTools.GEMINI_PROJECT_TTL,

    // Caches
    antigravityProjectCache: oauthTools.antigravityProjectCache,
    copilotTokenCache: oauthTools.copilotTokenCache,
    geminiProjectCache: credentialTools.geminiProjectCache,
    oauthDispatchCursor: oauthTools.oauthDispatchCursor,

    // Functions from credential-tools
    fileExistsNonEmpty: credentialTools.fileExistsNonEmpty,
    jsonHasKey: credentialTools.jsonHasKey,
    readClaudeToken: credentialTools.readClaudeToken,
    readCodexTokens: credentialTools.readCodexTokens,
    readGeminiCreds: credentialTools.readGeminiCreds,
    readGeminiCredsFromFile: credentialTools.readGeminiCredsFromFile,
    readGeminiCredsFromKeychain: credentialTools.readGeminiCredsFromKeychain,
    freshGeminiToken: credentialTools.freshGeminiToken,
    getGeminiProjectId: credentialTools.getGeminiProjectId,

    // Functions from oauth-tools
    oauthProviderPrefix: oauthTools.oauthProviderPrefix,
    normalizeOAuthProvider: oauthTools.normalizeOAuthProvider,
    getOAuthAccountDisplayName: oauthTools.getOAuthAccountDisplayName,
    getNextOAuthLabel: oauthTools.getNextOAuthLabel,
    getOAuthAutoSwapEnabled: oauthTools.getOAuthAutoSwapEnabled,
    rotateOAuthAccounts: oauthTools.rotateOAuthAccounts,
    prioritizeOAuthAccount: oauthTools.prioritizeOAuthAccount,
    markOAuthAccountFailure: oauthTools.markOAuthAccountFailure,
    markOAuthAccountSuccess: oauthTools.markOAuthAccountSuccess,
    getOAuthAccounts: oauthTools.getOAuthAccounts,
    getPreferredOAuthAccounts: oauthTools.getPreferredOAuthAccounts,
    getDecryptedOAuthToken: oauthTools.getDecryptedOAuthToken,
    getProviderModelConfig: oauthTools.getProviderModelConfig,
    refreshGoogleToken: oauthTools.refreshGoogleToken,
    exchangeCopilotToken: oauthTools.exchangeCopilotToken,
    loadCodeAssistProject: oauthTools.loadCodeAssistProject,
  };
}
```

**IMPORTANT:** The exact property list must match what's in `OAuthContext` from `runtime-context-domains.ts`. Read that interface first and ensure every property is covered. The code above is a starting point — verify each property exists on the source factories by reading `createOAuthTools` and `createCredentialTools` return types.

If `createOAuthTools` or `createCredentialTools` don't expose certain properties that `OAuthContext` requires (like constants or caches), check what the factories actually return and adjust. Some properties might be on the factory return object but not destructured in the barrel file.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/contexts/oauth-context.test.ts`
Expected: All tests PASS

- [ ] **Step 6: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 7: Commit**

```bash
git add server/contexts/oauth-context.ts server/test/contexts/oauth-context.test.ts
git commit -m "feat: add OAuthContext factory wrapping existing OAuth tools"
```

---

### Task 2: Narrow OAuth Helpers and Status Builder Dependencies

**Files:**
- Modify: `server/modules/routes/ops/oauth/helpers.ts`
- Modify: `server/modules/routes/ops/oauth/status.ts`

Currently these files accept full `RuntimeContext`. We narrow them to accept only the specific properties they need, making them compatible with `OAuthContext` + base deps.

- [ ] **Step 1: Read helpers.ts factory signature**

Read `server/modules/routes/ops/oauth/helpers.ts` and find `createOAuthRouteHelpers`. Note which properties it destructures from `ctx: RuntimeContext`.

- [ ] **Step 2: Create a narrow deps type and update helpers.ts**

Change the factory function signature from:
```typescript
export function createOAuthRouteHelpers(ctx: RuntimeContext) {
  const { db, nowMs, getNextOAuthLabel, normalizeOAuthProvider, setActiveOAuthAccount, ensureOAuthActiveAccount } = ctx;
```

To a narrow deps interface:
```typescript
export interface OAuthHelperDeps {
  db: DatabaseSync;
  nowMs: () => number;
  getNextOAuthLabel: (provider: string) => string;
  normalizeOAuthProvider: (provider: string) => "github" | "google_antigravity" | null;
  setActiveOAuthAccount: (provider: string, accountId: string) => void;
  ensureOAuthActiveAccount: (provider: string) => void;
}

export function createOAuthRouteHelpers(deps: OAuthHelperDeps) {
  const { db, nowMs, getNextOAuthLabel, normalizeOAuthProvider, setActiveOAuthAccount, ensureOAuthActiveAccount } = deps;
```

**IMPORTANT:** Read the actual file to get the exact properties destructured. The list above is from the analysis but may be incomplete. Include ALL properties the function actually uses.

- [ ] **Step 3: Read status.ts factory signature and narrow it**

Read `server/modules/routes/ops/oauth/status.ts` and find `createOAuthStatusBuilder`. Apply the same pattern:

```typescript
export interface OAuthStatusDeps {
  db: DatabaseSync;
  ensureOAuthActiveAccount: (provider: string) => void;
  getActiveOAuthAccountIds: (provider: string) => string[];
  setActiveOAuthAccount: (provider: string, accountId: string) => void;
  setOAuthActiveAccounts: (provider: string, accountIds: string[]) => void;
  getOAuthAccounts: (provider: string, includeDisabled?: boolean) => DecryptedOAuthToken[];
}

export function createOAuthStatusBuilder(deps: OAuthStatusDeps) {
```

Again — read the actual file and include ALL properties it destructures.

- [ ] **Step 4: Update callers of these factories**

Currently `routes.ts` calls `createOAuthRouteHelpers(ctx)` and `createOAuthStatusBuilder(ctx)` with the full RuntimeContext. After narrowing, the caller still works because RuntimeContext is a superset of the narrow deps types. No caller changes needed yet — TypeScript structural typing handles this.

- [ ] **Step 5: Run type check and tests**

Run: `pnpm exec tsc --noEmit`
Run: `pnpm test:api`
Expected: No new errors (structural typing means RuntimeContext still satisfies the narrow deps)

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/oauth/helpers.ts server/modules/routes/ops/oauth/status.ts
git commit -m "refactor: narrow OAuth helper and status builder dependencies"
```

---

### Task 3: Add Helpers and Status to OAuthContext

**Files:**
- Modify: `server/contexts/oauth-context.ts`

Now that helpers.ts and status.ts accept narrow deps, the OAuthContext factory can create them internally.

- [ ] **Step 1: Read what helpers.ts and status.ts export**

Read the return values of `createOAuthRouteHelpers` and `createOAuthStatusBuilder` — these are the functions that need to be added to OAuthContext.

From analysis:
- helpers: `consumeOAuthState`, `upsertOAuthCredential`, `startGitHubOAuth`, `startGoogleAntigravityOAuth`, `handleGitHubCallback`, `handleGoogleAntigravityCallback`
- status: `buildOAuthStatus`

- [ ] **Step 2: Check if these functions are in the OAuthContext domain interface**

Read `server/types/runtime-context-domains.ts` → `OAuthContext` and check if these 7 functions are listed. If they are, add them to the factory. If they aren't (because they were categorized into a different domain), check `RuntimeContextAutoAugmented` instead.

- [ ] **Step 3: Update createOAuthContext to include helpers and status**

Add to `server/contexts/oauth-context.ts`:

```typescript
import { createOAuthRouteHelpers } from "../modules/routes/ops/oauth/helpers.ts";
import { createOAuthStatusBuilder } from "../modules/routes/ops/oauth/status.ts";

export function createOAuthContext(deps: OAuthDeps): OAuthContext {
  const credentialTools = createCredentialTools();
  const oauthTools = createOAuthTools({ ... });

  const helpers = createOAuthRouteHelpers({
    db: deps.db,
    nowMs: deps.nowMs,
    getNextOAuthLabel: oauthTools.getNextOAuthLabel,
    normalizeOAuthProvider: oauthTools.normalizeOAuthProvider,
    setActiveOAuthAccount: deps.setActiveOAuthAccount,
    ensureOAuthActiveAccount: deps.ensureOAuthActiveAccount,
  });

  const statusBuilder = createOAuthStatusBuilder({
    db: deps.db,
    ensureOAuthActiveAccount: deps.ensureOAuthActiveAccount,
    getActiveOAuthAccountIds: deps.getActiveOAuthAccountIds,
    setActiveOAuthAccount: deps.setActiveOAuthAccount,
    setOAuthActiveAccounts: deps.setOAuthActiveAccounts,
    getOAuthAccounts: oauthTools.getOAuthAccounts,
  });

  return {
    // ... existing properties ...

    // Helpers
    consumeOAuthState: helpers.consumeOAuthState,
    upsertOAuthCredential: helpers.upsertOAuthCredential,
    startGitHubOAuth: helpers.startGitHubOAuth,
    startGoogleAntigravityOAuth: helpers.startGoogleAntigravityOAuth,
    handleGitHubCallback: helpers.handleGitHubCallback,
    handleGoogleAntigravityCallback: helpers.handleGoogleAntigravityCallback,

    // Status
    buildOAuthStatus: statusBuilder.buildOAuthStatus,
  };
}
```

**IMPORTANT:** The exact deps passed to `createOAuthRouteHelpers` and `createOAuthStatusBuilder` must match their narrowed interfaces from Task 2. Read the actual narrowed types to verify.

- [ ] **Step 4: Update tests**

Add to `server/test/contexts/oauth-context.test.ts`:

```typescript
  it("includes OAuth helper functions", () => {
    const ctx = createOAuthContext({ /* same deps as above */ });

    expect(typeof ctx.consumeOAuthState).toBe("function");
    expect(typeof ctx.upsertOAuthCredential).toBe("function");
    expect(typeof ctx.startGitHubOAuth).toBe("function");
    expect(typeof ctx.handleGitHubCallback).toBe("function");
    expect(typeof ctx.buildOAuthStatus).toBe("function");
  });
```

- [ ] **Step 5: Run type check and tests**

Run: `pnpm exec tsc --noEmit`
Run: `pnpm test:api -- server/test/contexts/oauth-context.test.ts`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add server/contexts/oauth-context.ts server/test/contexts/oauth-context.test.ts
git commit -m "feat: add OAuth helpers and status builder to OAuthContext"
```

---

### Task 4: Migrate OAuth Routes to OAuthContext

**Files:**
- Modify: `server/modules/routes/ops/oauth/routes.ts`
- Modify: `server/modules/routes/ops.ts`

- [ ] **Step 1: Read routes.ts and understand what it needs**

Read `server/modules/routes/ops/oauth/routes.ts`. It currently:
1. Receives `ctx: RuntimeContext`
2. Destructures: `app`, `db`, `nowMs`, `firstQueryValue`, `normalizeOAuthProvider`, `ensureOAuthActiveAccount`, `getOAuthAccounts`, `getPreferredOAuthAccounts`, `refreshGoogleToken`, `getActiveOAuthAccountIds`, `setOAuthActiveAccounts`, `setActiveOAuthAccount`, `removeActiveOAuthAccount`
3. Creates helpers via `createOAuthRouteHelpers(ctx)`
4. Creates status builder via `createOAuthStatusBuilder(ctx)`

After migration:
1. Receives `app: Express`, `oauthCtx: OAuthContext`, `base: OAuthRoutesBaseDeps`
2. Gets OAuth functions from `oauthCtx`
3. Gets base functions (`firstQueryValue`, `removeActiveOAuthAccount`, etc.) from `base`
4. No longer calls `createOAuthRouteHelpers` or `createOAuthStatusBuilder` — those functions are already on `oauthCtx`

- [ ] **Step 2: Define the narrow base deps type**

Add to routes.ts:
```typescript
import type { OAuthContext } from "../../../../types/runtime-context-domains.ts";
import type { Express } from "express";

export interface OAuthRoutesBaseDeps {
  db: DatabaseSync;
  nowMs: () => number;
  firstQueryValue: (value: unknown) => string | undefined;
  removeActiveOAuthAccount: (provider: string, accountId: string) => void;
  setOAuthActiveAccounts: (provider: string, accountIds: string[]) => void;
  getActiveOAuthAccountIds: (provider: string) => string[];
  ensureOAuthActiveAccount: (provider: string) => void;
  setActiveOAuthAccount: (provider: string, accountId: string) => void;
}
```

**IMPORTANT:** Read the actual file to determine which non-OAuth properties are used (like `firstQueryValue`). Include ALL of them in `OAuthRoutesBaseDeps`.

- [ ] **Step 3: Update registerOAuthRoutes signature**

Change from:
```typescript
export function registerOAuthRoutes(ctx: RuntimeContext): void {
```

To:
```typescript
export function registerOAuthRoutes(app: Express, oauth: OAuthContext, base: OAuthRoutesBaseDeps): void {
```

Then update the function body:
- Replace `const { app, db, ... } = ctx;` with destructuring from `oauth` and `base`
- Replace `createOAuthRouteHelpers(ctx)` calls with direct access from `oauth` (since helpers are now part of OAuthContext)
- Replace `createOAuthStatusBuilder(ctx)` calls with direct access from `oauth`

- [ ] **Step 4: Update the barrel file ops.ts**

Read `server/modules/routes/ops.ts` to find where `registerOAuthRoutes(__ctx)` is called. Change to:

```typescript
registerOAuthRoutes(__ctx.app, oauthCtx, {
  db: __ctx.db,
  nowMs: __ctx.nowMs,
  firstQueryValue: __ctx.firstQueryValue,
  removeActiveOAuthAccount: __ctx.removeActiveOAuthAccount,
  setOAuthActiveAccounts: __ctx.setOAuthActiveAccounts,
  getActiveOAuthAccountIds: __ctx.getActiveOAuthAccountIds,
  ensureOAuthActiveAccount: __ctx.ensureOAuthActiveAccount,
  setActiveOAuthAccount: __ctx.setActiveOAuthAccount,
});
```

**IMPORTANT:** The barrel file `ops.ts` needs access to `oauthCtx`. This means `registerRoutesPartC` (or whatever the barrel function is called) must receive it as a parameter. Read the barrel file to understand how it's structured and how to thread `oauthCtx` through.

The barrel function currently receives `RuntimeContext`. One approach: add `oauthCtx` as a second parameter:
```typescript
export function registerRoutesPartC(ctx: RuntimeContext, oauthCtx: OAuthContext) {
```

Then update the caller in `server-main.ts` (Task 5).

- [ ] **Step 5: Run type check and tests**

Run: `pnpm exec tsc --noEmit`
Run: `pnpm test:api`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/oauth/routes.ts server/modules/routes/ops.ts
git commit -m "refactor: migrate OAuth routes to use OAuthContext directly"
```

---

### Task 5: Wire OAuthContext in server-main.ts

**Files:**
- Modify: `server/server-main.ts`

- [ ] **Step 1: Read server-main.ts to find where to add createOAuthContext**

The OAuth context must be created AFTER `db` is initialized but BEFORE routes are registered. Find the correct insertion point by reading the initialization sequence.

- [ ] **Step 2: Add OAuthContext creation**

Add after the base runtimeContext is created (after `initializeOAuthRuntime`), before `initializeWorkflow`:

```typescript
import { createOAuthContext } from "./contexts/oauth-context.ts";

const oauthCtx = createOAuthContext({
  db,
  nowMs,
  runInTransaction,
  ensureOAuthActiveAccount: oauthRuntime.ensureOAuthActiveAccount,
  getActiveOAuthAccountIds: oauthRuntime.getActiveOAuthAccountIds,
  setActiveOAuthAccount: oauthRuntime.setActiveOAuthAccount,
  setOAuthActiveAccounts: oauthRuntime.setOAuthActiveAccounts,
  removeActiveOAuthAccount: oauthRuntime.removeActiveOAuthAccount,
});
```

**IMPORTANT:** Read `server-main.ts` to find where `ensureOAuthActiveAccount` etc. come from. They're set up in `initializeOAuthRuntime()`. Verify the exact variable names and how they're exposed.

- [ ] **Step 3: Assign to runtimeContext for backward compatibility**

```typescript
Object.assign(runtimeContext, oauthCtx);
```

This ensures all non-migrated consumers that access `runtimeContext.getOAuthAccounts()` etc. still work.

- [ ] **Step 4: Pass oauthCtx to route registration**

Update the call to `registerRoutesPartC` (or equivalent) to pass `oauthCtx`:

```typescript
Object.assign(runtimeContext, registerApiRoutes(runtimeContext as RuntimeContext, oauthCtx));
```

Read server-main.ts to find the exact call pattern and adjust accordingly.

- [ ] **Step 5: Run type check and full test suite**

Run: `pnpm exec tsc --noEmit`
Run: `pnpm test`
Expected: All pass — backward compatibility maintained

- [ ] **Step 6: Commit**

```bash
git add server/server-main.ts
git commit -m "feat: wire OAuthContext into server initialization"
```

---

### Task 6: Full Verification

- [ ] **Step 1: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 2: Run full test suite**

Run: `pnpm test`
Expected: All tests pass

- [ ] **Step 3: Run linter**

Run: `pnpm lint`
Expected: No new errors from our changes

- [ ] **Step 4: Verify OAuth routes still work**

Run: `pnpm dev` (if possible) and verify `/api/oauth/status` endpoint responds. If not testable manually, verify via existing E2E or integration tests.

- [ ] **Step 5: Format and commit if needed**

```bash
pnpm format -- server/contexts/ server/modules/routes/ops/oauth/ server/server-main.ts
git add -A
git commit -m "style: format OAuth context extraction files"
```
