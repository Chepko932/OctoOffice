# OAuthContext Module Extraction Design

**Date:** 2026-04-09
**Status:** Approved
**Scope:** Extract OAuthContext as the first standalone context module (RuntimeContext Phase 3, Module 1 of 8)
**Predecessor:** `docs/superpowers/specs/2026-04-09-runtime-context-any-type-elimination-design.md` (Phase 1+2 complete)

## Problem

The RuntimeContext is a god-object with 230+ properties assembled via `Object.assign()` in `server-main.ts`. Phase 1+2 eliminated all `any` types and created 8 domain interfaces. Phase 3 extracts each domain into a standalone module. OAuthContext is first because it has the cleanest consumer boundaries (3 OAuth-specific files).

## Design

### New Module

**`server/contexts/oauth-context.ts`**

Factory function that creates a typed OAuthContext by importing functions directly from their source modules and binding dependencies via closures.

```ts
export interface OAuthDeps {
  db: DatabaseSync;
  nowMs: () => number;
  runInTransaction: (fn: () => void) => void;
}

export function createOAuthContext(deps: OAuthDeps): OAuthContext { ... }
```

The factory imports standalone functions from:
- `server/modules/workflow/agents/providers/oauth-tools.ts`
- `server/modules/workflow/agents/providers/credential-tools.ts`
- `server/modules/routes/ops/oauth/helpers.ts`

### Source File Refactoring

The source files currently define functions as closures over `runtimeContext`. They must be refactored to export standalone functions that take explicit dependencies (`OAuthDeps` or subsets thereof).

**Pattern — before:**
```ts
// Inside initializeWorkflowPartB(ctx):
function freshGeminiToken(accountId: string): Promise<string> {
  const db = ctx.db;  // closes over ctx
  // ...
}
return { freshGeminiToken, ... };
```

**Pattern — after:**
```ts
// Standalone export:
export function freshGeminiToken(deps: { db: DatabaseSync }, accountId: string): Promise<string> {
  // uses deps.db directly
}
```

The `createOAuthContext` factory then wraps these into the OAuthContext interface by binding deps:

```ts
export function createOAuthContext(deps: OAuthDeps): OAuthContext {
  return {
    freshGeminiToken: (accountId) => freshGeminiTokenImpl(deps, accountId),
    // ...
  };
}
```

### Consumer Migration

3 OAuth-specific files migrated to receive `OAuthContext` as an explicit parameter instead of destructuring from `RuntimeContext`:

| File | Change |
|------|--------|
| `server/modules/routes/ops/oauth/routes.ts` | `(ctx: RuntimeContext)` → `(app: Express, oauth: OAuthContext, base: { db, nowMs })` |
| `server/modules/routes/ops/oauth/helpers.ts` | Functions receive `OAuthContext` or relevant subset |
| `server/modules/routes/ops/oauth/status.ts` | Functions receive `OAuthContext` or relevant subset |

### Assembly in server-main.ts

```ts
import { createOAuthContext } from "./contexts/oauth-context.ts";

const oauthCtx = createOAuthContext({ db, nowMs, runInTransaction });

// Backward compatibility: OAuth properties also on runtimeContext
Object.assign(runtimeContext, oauthCtx);

// OAuth routes get oauthCtx directly (no more RuntimeContext dependency)
registerOAuthRoutes(app, oauthCtx);
```

### Backward Compatibility

- `RuntimeContext` union type still includes `OAuthContext` — all non-migrated consumers work unchanged via `runtimeContext.freshGeminiToken()` etc.
- `Object.assign(runtimeContext, oauthCtx)` keeps properties on the god-object during transition
- Only the 3 OAuth consumer files are migrated in this PR

### File Map

| File | Action |
|------|--------|
| `server/contexts/oauth-context.ts` | CREATE — Factory + OAuthDeps interface |
| `server/modules/workflow/agents/providers/oauth-tools.ts` | MODIFY — make functions standalone |
| `server/modules/workflow/agents/providers/credential-tools.ts` | MODIFY — make functions standalone |
| `server/modules/routes/ops/oauth/helpers.ts` | MODIFY — make functions standalone + consumer migration |
| `server/modules/routes/ops/oauth/routes.ts` | MODIFY — consumer migration |
| `server/modules/routes/ops/oauth/status.ts` | MODIFY — consumer migration |
| `server/server-main.ts` | MODIFY — create + assign + pass oauthCtx |
| `server/test/contexts/oauth-context.test.ts` | CREATE — unit tests |

### Out of Scope

- Other 7 domain modules (MessagingContext, TaskExecutionContext, etc.) — separate PRs
- Removing OAuthContext properties from RuntimeContextAutoAugmented — Phase 4
- Removing the deferred proxy — Phase 4 (after all 8 modules extracted)
- ContextRegistry — not needed for parameter-injection approach

### Testing Strategy

- Unit test: `createOAuthContext(deps)` returns object satisfying `OAuthContext` interface
- Unit test: key functions (freshGeminiToken, getOAuthAccounts) work with mocked deps
- Regression: `pnpm test` stays green (backward compatibility via Object.assign)
- Type check: `pnpm exec tsc --noEmit` — no new errors
