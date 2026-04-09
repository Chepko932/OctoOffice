# OctoOffice Rebranding Design Spec

**Date:** 2026-04-09
**Status:** Approved

## Summary

Complete rebrand from "OctoOffice" (and legacy "OctoOffice") to **OctoOffice** across the entire codebase: user-facing strings, technical identifiers, documentation, assets, configuration, and infrastructure names.

## Scope

### Brand Name Mapping

| Context | Old Value(s) | New Value |
|---------|-------------|-----------|
| Product name (display) | OctoOffice, OctoOffice | OctoOffice |
| package.json `name` | `octooffice` | `octooffice` |
| Database path | `octooffice.sqlite` | `octooffice.sqlite` |
| Internal directories | `.octooffice/`, `.octooffice-worktrees/` | `.octooffice/`, `.octooffice-worktrees/` |
| Git branch prefix | `octooffice/{taskId}` | `octooffice/{taskId}` |
| localStorage keys | `octooffice.*`, `octooffice_*` | `octooffice.*`, `octooffice_*` |
| Custom DOM events | `octooffice-language-change` | `octooffice-language-change` |
| React component | `OctoOfficeTopBar` | `OctoOfficeTopBar` |
| GitHub repository | `Chepko932/OctoOffice` | `Chepko932/OctoOffice` |
| Docker services | `octooffice`, `octooffice-dev`, `octooffice-data` | `octooffice`, `octooffice-dev`, `octooffice-data` |
| Observability service | `octooffice` | `octooffice` |
| MCP client name | `octooffice` | `octooffice` |
| SSH control path | `octooffice` | `octooffice` |
| AGENTS.md markers | `octooffice orchestration rules` | `octooffice orchestration rules` |
| AGENTS.md product ref | `OctoOffice` | `OctoOffice` |

### Logo Assets

| Source File | Target | Processing |
|-------------|--------|------------|
| `public/media/Black & White Octopus Logo (1).png` | `public/assets/octooffice-logo.png` | Crop whitespace, optimize |
| `public/media/Black & White Octopus Logo.png` | `public/assets/octooffice-logo-text.png` | Crop whitespace, optimize |
| (generated from icon) | `public/assets/octooffice-favicon.png` | 32x32 or 64x64 favicon |

Old assets to remove:
- `public/assets/octooffice-logo.png`
- `public/assets/octooffice-logo.svg`

### Files Affected (by category)

**Documentation (~30 files):**
- `README.md` — Title, badges, clone URLs, description, footer, ASCII art
- `CLAUDE.md` — Project overview, structure tree, component references, DB path
- `AGENTS.md` — HTML markers, orchestration rules header, product references
- `CONTRIBUTING.md` — Title
- `SECURITY.md` — Advisory URL
- `docs/releases/*.md` — All release note titles and body text
- `docs/integrations/*.md` — Product references
- `docs/DESIGN.md` — Guide title
- `docs/api.md` — API baseline reference
- `docs/architecture/source-tree.txt` — Root directory name
- `docs/openapi.json` — API title and description
- Design specs referencing "OctoOffice" or "OctoOffice"

**Frontend source (~20 files):**
- `src/components/OctoOfficeTopBar.tsx` → rename file to `OctoOfficeTopBar.tsx`
- `src/components/RetroSidebar.tsx` — Logo alt text
- `src/components/mission-control/MissionControl.tsx` — Display text
- `src/components/onboarding/SetupWizard.tsx` — Step text
- `src/components/onboarding/WelcomeStep.tsx` — Welcome text, placeholders, defaults
- `src/components/settings/GitHubOAuthAppConfig.tsx` — Multi-language refs
- `src/components/settings/OAuthConnectedProvidersSection.tsx` — Multi-language refs
- `src/pages/LoginPage.tsx` — Logo src, alt, text
- `src/app/AppMainLayout.tsx` — Import
- `src/app/useAppLabels.ts` — Loading text, repo URLs
- `src/app/constants.ts` — Storage keys
- `src/app/utils.ts` — Event name
- `src/i18n.ts` — Storage keys, event listener
- `src/types/index.ts` — Default company name
- `src/App.tsx` — Loading text
- `src/components/taskboard/constants.ts` — Storage key
- Tests referencing old names

**Backend source (~20 files):**
- `server/config/runtime.ts` — DEFAULT_DB_PATH
- `server/modules/routes/core/update-auto/register.ts` — UPDATE_CHECK_REPO
- `server/modules/routes/core/agents/spawn.ts` — Branch naming
- `server/modules/routes/core/tasks/execution-run.ts` — Branch naming
- `server/modules/workflow/core/worktree/lifecycle.ts` — Branch prefix, worktree dir
- `server/modules/workflow/core/project-context-tools.ts` — `.octooffice` dir
- `server/modules/workflow/ssh/ssh-connector.ts` — ControlPath
- `server/observability/otlp-exporter.ts` — Service/scope names
- `server/connectors/built-in/mcp/mcp-connector.ts` — Client name
- `server/modules/workflow/agents/providers/*.ts` — User-Agent headers

**Config files:**
- `package.json` — name, description, e2e DB path
- `index.html` — title, favicon
- `.env.example` — comments, DB path
- `compose.yaml` — service names, DB path, comments
- `vite.config.ts` — ignore pattern
- `eslint.config.mjs` — ignore pattern
- `.dockerignore`, `.gitignore`, `.prettierignore` — path patterns

**Scripts (~10 files):**
- `scripts/setup.mjs`, `setup.sh`, `setup.ps1` — Console output
- `scripts/setup-wizard.mjs` — Title
- `scripts/generate-intro-ppt.mjs` — Company metadata
- `scripts/preflight-public.sh` — DB references
- `scripts/auto-apply-v1.0.5.mjs` — Marker strings
- `scripts/generate-architecture-report.mjs` — Skip dirs
- `scripts/verify-security-audit-log.mjs` — Seed string
- `scripts/qa/*.mjs` — Test constants

**Templates:**
- `templates/AGENTS-empire.md` — Markers, product references

**GitHub config:**
- `.github/ISSUE_TEMPLATE/*.yml` — Product references
- `.github/ISSUE_TEMPLATE/config.yml` — Security URL

**Tests:**
- E2E tests with default values
- Server tests with branch/path references
- Component tests with storage key references

### Out of Scope

- Pixi.js office map (`public/office_map.json`) — no branding content
- Sprite/tile assets — no branding content
- `node_modules/`, `pnpm-lock.yaml` — auto-managed
- Actual GitHub repo rename (manual step by maintainer)

## Implementation Strategy

1. **Logo processing** — Crop and place new assets, generate favicon, remove old logos
2. **File rename** — `OctoOfficeTopBar.tsx` → `OctoOfficeTopBar.tsx`
3. **Bulk text replacements** — Systematic find-and-replace with careful ordering (longest matches first to avoid partial replacements)
4. **Manual review passes** — For context-sensitive replacements (release notes, multi-language strings, ASCII art)
5. **Config updates** — package.json, Docker, env, gitignore, etc.
6. **CLAUDE.md update** — Ensure project documentation reflects the new name
7. **Verification** — `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`

### Replacement Order (to avoid partial matches)

1. `OctoOffice` → `OctoOffice` (PascalCase)
2. `octooffice` → `octooffice` (lowercase)
3. `OctoOffice` → `OctoOffice` (display name — requires context awareness, not blind replace)
4. `octooffice` → `octooffice` (lowercase paths/identifiers)
5. `OctoOfficeTopBar` → `OctoOfficeTopBar` (component name — do before generic OctoOffice replace)

## Risk Notes

- **Breaking change for existing installations:** DB path, worktree dirs, localStorage keys all change. Users with existing data need manual migration (rename files/dirs). Document this in release notes.
- **GitHub URL references** will 404 until the repo is actually renamed on GitHub.
- **AGENTS.md markers** — The `auto-apply` script uses these markers to inject rules. Must be updated in lockstep with template.
