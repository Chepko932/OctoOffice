# Onboarding Obsidian Vault Step — Design Spec

**Date:** 2026-04-08
**Status:** Approved

---

## Overview

Add an optional "Knowledge Vault" step to the onboarding wizard that lets users connect an Obsidian vault during first-run setup. The step sits between the existing Extras step and the Ready step (Step 4 of 5).

## Onboarding Flow (Updated)

```
Step 1: Welcome (company name, CEO name)
Step 2: Provider (CLI provider selection)
Step 3: Extras (GitHub OAuth, API Key, Messenger)
Step 4: Knowledge Vault (NEW — Obsidian vault path + test + auto-bind)
Step 5: Ready (status checks)
```

## Knowledge Vault Step

### Layout

- Heading: "Knowledge Vault"
- Subtext: "Connect your Obsidian vault so agents can access your notes."
- Vault Path input: pre-filled with `workspaces/knowledge` (resolved to absolute path relative to project root at runtime). User can override with any absolute or relative path.
- Checkbox: "Auto-bind to all projects" (default: checked)
- "Test Connection" button
- Test result display: "N notes found" (success) or error message (failure)
- "Skip" button (left-aligned) — skips to Ready step without creating a provider
- "Continue" button (right-aligned) — active only after a successful test

### Behavior

1. **Default path:** `workspaces/knowledge` resolved to absolute path using the project root (e.g., `/home/dev/OctoOffice/workspaces/knowledge`). If the directory doesn't exist, it will be created by the backend when the provider is saved.
2. **Test Connection:** Creates the docs provider via `POST /api/knowledge/docs/providers` with `{ name: "Obsidian Vault", vaultPath: <resolved path>, enabled: true, readOnly: false }`, then calls `GET /api/knowledge/docs/providers/:id/test`. Displays result.
3. **Auto-Bind:** If checked, saves `auto_bind_new_projects: true` via the settings API (same mechanism as KnowledgeSettingsTab).
4. **Skip:** Navigates to Step 5 (Ready) without any API calls.
5. **Continue:** Only enabled after successful test. Navigates to Step 5.
6. **Re-test:** If user changes the path after a successful test, the success state resets and they must test again.
7. **Error handling:** If test fails (vault path doesn't exist, not readable, no markdown files), show the error inline below the test button. User can fix the path and retry.

### Path Resolution

The frontend resolves relative paths by prepending the project root. The project root is available from the existing app context or can be fetched from the API. If the user enters an absolute path (starts with `/`), it's used as-is.

## Ready Step Update

Add a new **optional** check: `knowledge_vault_configured`

- **Check:** Query `docs_providers` table for at least one enabled provider
- **Display:** Shows in the optional checks section alongside `api_key_configured`, `oauth_configured`, `agents_md_injected`
- **Label:** "Knowledge vault connected"

## Files

| Action | File |
|--------|------|
| Create | `src/components/onboarding/KnowledgeStep.tsx` |
| Modify | `src/components/onboarding/SetupWizard.tsx` — 5 steps, add KnowledgeStep between Extras and Ready, update progress bar |
| Modify | `server/modules/routes/ops/setup-status.ts` — add `knowledge_vault_configured` optional check |

## Non-Goals

- No multi-vault setup in onboarding (that's in Settings → Knowledge)
- No per-project binding UI (auto-bind handles it)
- No vault creation (just path pointing — user creates the vault themselves or uses the default empty directory)
- No read-only toggle in onboarding (default: read-write)
