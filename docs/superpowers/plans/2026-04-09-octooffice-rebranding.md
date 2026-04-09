# OctoOffice Rebranding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand the entire codebase from "OctoOffice" / "OctoOffice" to "OctoOffice" — every user-facing string, technical identifier, asset, doc, and config.

**Architecture:** Systematic find-and-replace in dependency order: assets first (logo files), then file renames, then bulk text replacements across all file types, then verification. Each task targets a logical group of files. Replacements are ordered longest-match-first to avoid partial substitutions.

**Tech Stack:** ImageMagick (logo cropping), sed/grep for bulk ops verification, pnpm (build/lint/test verification)

**Spec:** `docs/superpowers/specs/2026-04-09-octooffice-rebranding-design.md`

---

### Task 1: Logo Assets — Crop, Place, Generate Favicon

**Files:**
- Source: `public/media/Black & White Octopus Logo (1).png` (icon-only)
- Source: `public/media/Black & White Octopus Logo.png` (with text)
- Create: `public/assets/octooffice-logo.png`
- Create: `public/assets/octooffice-logo-text.png`
- Create: `public/assets/octooffice-favicon.png`
- Delete: `public/assets/octooffice-logo.png`
- Delete: `public/assets/octooffice-logo.svg`

- [ ] **Step 1: Install ImageMagick if needed**

```bash
which convert || sudo apt-get install -y imagemagick
```

- [ ] **Step 2: Crop whitespace from icon-only logo and create main logo**

```bash
convert "public/media/Black & White Octopus Logo (1).png" -trim +repage -resize 128x128 public/assets/octooffice-logo.png
```

- [ ] **Step 3: Crop whitespace from text logo**

```bash
convert "public/media/Black & White Octopus Logo.png" -trim +repage public/assets/octooffice-logo-text.png
```

- [ ] **Step 4: Generate favicon from icon logo**

```bash
convert public/assets/octooffice-logo.png -resize 64x64 public/assets/octooffice-favicon.png
```

- [ ] **Step 5: Verify all three files exist and look right**

```bash
file public/assets/octooffice-logo.png public/assets/octooffice-logo-text.png public/assets/octooffice-favicon.png
identify public/assets/octooffice-logo.png public/assets/octooffice-logo-text.png public/assets/octooffice-favicon.png
```

Expected: Three PNG files with reasonable dimensions.

- [ ] **Step 6: Delete old logo files**

```bash
rm public/assets/octooffice-logo.png public/assets/octooffice-logo.svg
```

- [ ] **Step 7: Commit**

```bash
git add public/assets/octooffice-logo.png public/assets/octooffice-logo-text.png public/assets/octooffice-favicon.png
git rm public/assets/octooffice-logo.png public/assets/octooffice-logo.svg
git commit -m "chore: replace OctoOffice logos with OctoOffice logos"
```

---

### Task 2: Rename OctoOfficeTopBar Component File

**Files:**
- Rename: `src/components/OctoOfficeTopBar.tsx` → `src/components/OctoOfficeTopBar.tsx`
- Modify: `src/app/AppMainLayout.tsx:3` (import path)

- [ ] **Step 1: Rename the file**

```bash
git mv src/components/OctoOfficeTopBar.tsx src/components/OctoOfficeTopBar.tsx
```

- [ ] **Step 2: Update the interface and export in the renamed file**

In `src/components/OctoOfficeTopBar.tsx`:
- Rename `OctoOfficeTopBarProps` → `OctoOfficeTopBarProps`
- Rename `export default function OctoOfficeTopBar` → `export default function OctoOfficeTopBar`
- Update all internal references to the interface name

- [ ] **Step 3: Update the import in AppMainLayout.tsx**

In `src/app/AppMainLayout.tsx:3`, change:
```typescript
import OctoOfficeTopBar from "../components/OctoOfficeTopBar";
```
to:
```typescript
import OctoOfficeTopBar from "../components/OctoOfficeTopBar";
```

- [ ] **Step 4: Update JSX usage in AppMainLayout.tsx**

Find all `<OctoOfficeTopBar` usages in `src/app/AppMainLayout.tsx` and replace with `<OctoOfficeTopBar`.

- [ ] **Step 5: Update logo references in the TopBar component**

In `src/components/OctoOfficeTopBar.tsx`, replace:
- `src="/assets/octooffice-logo.png"` → `src="/assets/octooffice-logo.png"`
- `alt="OctoOffice"` → `alt="OctoOffice"`

- [ ] **Step 6: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit 2>&1 | head -20
```

Expected: No errors related to OctoOfficeTopBar.

- [ ] **Step 7: Commit**

```bash
git add src/components/OctoOfficeTopBar.tsx src/app/AppMainLayout.tsx
git commit -m "refactor: rename OctoOfficeTopBar to OctoOfficeTopBar"
```

---

### Task 3: Frontend Source — Brand Strings and Logo Refs

**Files:**
- Modify: `index.html` (title, favicon)
- Modify: `src/App.tsx` (loading text)
- Modify: `src/pages/LoginPage.tsx` (logo src, alt, heading)
- Modify: `src/components/RetroSidebar.tsx` (logo alt)
- Modify: `src/components/mission-control/MissionControl.tsx` (display text)
- Modify: `src/components/onboarding/SetupWizard.tsx` (step text)
- Modify: `src/components/onboarding/WelcomeStep.tsx` (welcome text, placeholder, default)
- Modify: `src/components/settings/GitHubOAuthAppConfig.tsx` (multi-language refs)
- Modify: `src/components/settings/OAuthConnectedProvidersSection.tsx` (multi-language refs)
- Modify: `src/app/useAppLabels.ts` (loading text, repo URLs)
- Modify: `src/types/index.ts` (default company name)

- [ ] **Step 1: Update index.html**

In `index.html`:
- Line 6: `<title>OctoOffice - AI Agent Company Simulation</title>` → `<title>OctoOffice - AI Agent Company Simulation</title>`
- Line 7: `href="/assets/octooffice-logo.png"` → `href="/assets/octooffice-favicon.png"`

- [ ] **Step 2: Update LoginPage.tsx**

In `src/pages/LoginPage.tsx`:
- `src="/assets/octooffice-logo.png"` → `src="/assets/octooffice-logo.png"`
- `alt="OctoOffice"` → `alt="OctoOffice"`
- Any `>OctoOffice<` text → `>OctoOffice<`

- [ ] **Step 3: Update RetroSidebar.tsx**

In `src/components/RetroSidebar.tsx`:
- `src="/assets/octooffice-logo.png"` → `src="/assets/octooffice-logo.png"`
- `alt="OctoOffice"` → `alt="OctoOffice"`

- [ ] **Step 4: Update MissionControl.tsx**

In `src/components/mission-control/MissionControl.tsx`:
- Replace display text `"OctoOffice"` → `"OctoOffice"`

- [ ] **Step 5: Update onboarding components**

In `src/components/onboarding/SetupWizard.tsx`:
- `"OctoOffice v2"` → `"OctoOffice"`

In `src/components/onboarding/WelcomeStep.tsx`:
- `"Welcome to OctoOffice"` → `"Welcome to OctoOffice"`
- Placeholder `"e.g. OctoOffice Corp"` → `"e.g. OctoOffice Corp"`
- Default value `"OctoOffice"` → `"OctoOffice"`

- [ ] **Step 6: Update settings components**

In `src/components/settings/GitHubOAuthAppConfig.tsx`:
- All `"OctoOffice"` display strings → `"OctoOffice"`

In `src/components/settings/OAuthConnectedProvidersSection.tsx`:
- All `"OctoOffice"` display strings → `"OctoOffice"`

- [ ] **Step 7: Update useAppLabels.ts**

In `src/app/useAppLabels.ts`:
- All `"Loading OctoOffice..."` variants → `"Loading OctoOffice..."`
- All `"Chepko932/OctoOffice"` → `"Chepko932/OctoOffice"`

- [ ] **Step 8: Update App.tsx**

In `src/App.tsx`:
- `"Loading OctoOffice..."` → `"Loading OctoOffice..."`

- [ ] **Step 9: Update default company name in types**

In `src/types/index.ts`:
- `companyName: "OctoOffice"` → `companyName: "OctoOffice"`

- [ ] **Step 10: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit 2>&1 | head -20
```

- [ ] **Step 11: Commit**

```bash
git add index.html src/
git commit -m "chore: rebrand frontend UI strings from OctoOffice to OctoOffice"
```

---

### Task 4: Frontend Source — Technical Identifiers (localStorage, Events, Constants)

**Files:**
- Modify: `src/app/constants.ts` (storage keys)
- Modify: `src/app/utils.ts` (custom event name)
- Modify: `src/i18n.ts` (storage keys, event listener)
- Modify: `src/components/taskboard/constants.ts` (storage key)
- Modify: `src/components/SkillsLibrary.esc-close.test.tsx` (storage key in test)
- Modify: `src/components/mission-control/__tests__/MissionControl.test.tsx` (test assertion)
- Modify: `src/components/taskboard/create-modal/useProjectPickerState.test.tsx` (test path)

- [ ] **Step 1: Update constants.ts**

In `src/app/constants.ts`:
- `"octooffice_update_banner_dismissed"` → `"octooffice_update_banner_dismissed"`
- `"octooffice_room_themes"` → `"octooffice_room_themes"`

- [ ] **Step 2: Update utils.ts**

In `src/app/utils.ts`:
- `"octooffice-language-change"` → `"octooffice-language-change"`

- [ ] **Step 3: Update i18n.ts**

In `src/i18n.ts`:
- `"octooffice.language"` → `"octooffice.language"`
- `"octooffice.language.user_set"` → `"octooffice.language.user_set"`
- `"octooffice-language-change"` → `"octooffice-language-change"`

- [ ] **Step 4: Update taskboard constants.ts**

In `src/components/taskboard/constants.ts`:
- `"octooffice.taskCreateDrafts"` → `"octooffice.taskCreateDrafts"`

- [ ] **Step 5: Update test files**

In `src/components/SkillsLibrary.esc-close.test.tsx`:
- `"octooffice.language"` → `"octooffice.language"`

In `src/components/mission-control/__tests__/MissionControl.test.tsx`:
- `"OctoOffice"` → `"OctoOffice"` (test assertions)

In `src/components/taskboard/create-modal/useProjectPickerState.test.tsx`:
- `"octooffice"` → `"octooffice"` in example paths

- [ ] **Step 6: Run frontend tests**

```bash
pnpm test:web 2>&1 | tail -20
```

Expected: All tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/
git commit -m "chore: rebrand frontend technical identifiers to octooffice"
```

---

### Task 5: Backend Source — Core Identifiers

**Files:**
- Modify: `server/config/runtime.ts:94` (DEFAULT_DB_PATH)
- Modify: `server/modules/routes/core/update-auto/register.ts:37` (UPDATE_CHECK_REPO)
- Modify: `server/modules/routes/core/agents/spawn.ts` (branch naming)
- Modify: `server/modules/routes/core/tasks/execution-run.ts` (branch naming)
- Modify: `server/modules/workflow/core/worktree/lifecycle.ts` (branch prefix, worktree dir)
- Modify: `server/modules/workflow/core/project-context-tools.ts` (`.octooffice` dir)
- Modify: `server/modules/workflow/ssh/ssh-connector.ts` (ControlPath)
- Modify: `server/observability/otlp-exporter.ts` (service/scope names)
- Modify: `server/connectors/built-in/mcp/mcp-connector.ts` (client name)

- [ ] **Step 1: Update DEFAULT_DB_PATH**

In `server/config/runtime.ts`:
- `"octooffice.sqlite"` → `"octooffice.sqlite"`

- [ ] **Step 2: Update UPDATE_CHECK_REPO**

In `server/modules/routes/core/update-auto/register.ts`:
- `"Chepko932/OctoOffice"` → `"Chepko932/OctoOffice"`

- [ ] **Step 3: Update git branch naming in spawn.ts**

In `server/modules/routes/core/agents/spawn.ts`:
- All `octooffice/` branch prefixes → `octooffice/`

- [ ] **Step 4: Update git branch naming in execution-run.ts**

In `server/modules/routes/core/tasks/execution-run.ts`:
- All `octooffice/` branch prefixes → `octooffice/`

- [ ] **Step 5: Update worktree lifecycle**

In `server/modules/workflow/core/worktree/lifecycle.ts`:
- `octooffice/` branch prefix → `octooffice/`
- `.octooffice-worktrees` → `.octooffice-worktrees`

- [ ] **Step 6: Update project-context-tools.ts**

In `server/modules/workflow/core/project-context-tools.ts`:
- `.octooffice` → `.octooffice` (directory references)

- [ ] **Step 7: Update SSH connector**

In `server/modules/workflow/ssh/ssh-connector.ts`:
- `octooffice` in ControlPath → `octooffice`

- [ ] **Step 8: Update observability**

In `server/observability/otlp-exporter.ts`:
- All `"octooffice"` service/scope names → `"octooffice"`

- [ ] **Step 9: Update MCP connector**

In `server/connectors/built-in/mcp/mcp-connector.ts`:
- `name: "octooffice"` → `name: "octooffice"`

- [ ] **Step 10: Verify TypeScript compiles**

```bash
pnpm exec tsc --noEmit 2>&1 | head -20
```

- [ ] **Step 11: Commit**

```bash
git add server/
git commit -m "chore: rebrand backend identifiers to octooffice"
```

---

### Task 6: Backend Source — User-Agent Headers and Remaining Server Files

**Files:**
- Modify: `server/modules/workflow/agents/providers/*.ts` (User-Agent headers)
- Modify: `server/modules/lifecycle.ts` (health check output if present)
- Modify: Any other server files with "octooffice" or "OctoOffice" references

- [ ] **Step 1: Update User-Agent headers in provider files**

Search and update all files in `server/modules/workflow/agents/providers/` that contain `octooffice` in User-Agent strings → `octooffice`.

- [ ] **Step 2: Update lifecycle.ts**

In `server/modules/lifecycle.ts`:
- Any "OctoOffice" or "octooffice" display strings → "OctoOffice" / "octooffice"

- [ ] **Step 3: Full backend grep verification**

```bash
grep -rn "octooffice\|OctoOffice\|[Mm]edusa" server/ --include="*.ts" | grep -v node_modules | grep -v ".test.ts"
```

Expected: No remaining references (except test files, handled in Task 8).

- [ ] **Step 4: Commit**

```bash
git add server/
git commit -m "chore: rebrand remaining backend references to OctoOffice"
```

---

### Task 7: Backend Tests

**Files:**
- Modify: `server/test/setup.ts` (`octooffice.vitest` DB name)
- Modify: `server/test/workflow/core/worktree/lifecycle.test.ts` (branch/worktree refs)
- Modify: `server/test/workflow/core/worktree/merge.test.ts` (branch/worktree refs)
- Modify: `server/test/security/security-audit.test.ts` (seed string)

- [ ] **Step 1: Update test setup DB name**

In `server/test/setup.ts`:
- `"octooffice.vitest"` → `"octooffice.vitest"` (or the exact DB filename pattern used)

- [ ] **Step 2: Update worktree lifecycle tests**

In `server/test/workflow/core/worktree/lifecycle.test.ts`:
- All `.octooffice-worktrees` → `.octooffice-worktrees`
- All `octooffice/` branch prefixes → `octooffice/`

- [ ] **Step 3: Update worktree merge tests**

In `server/test/workflow/core/worktree/merge.test.ts`:
- `.octooffice-worktrees` → `.octooffice-worktrees`
- `octooffice/task-000` → `octooffice/task-000`

- [ ] **Step 4: Update security audit tests**

In `server/test/security/security-audit.test.ts`:
- `"octooffice-security-audit-v1"` → `"octooffice-security-audit-v1"`

- [ ] **Step 5: Run backend tests**

```bash
pnpm test:api 2>&1 | tail -20
```

Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add server/test/
git commit -m "chore: rebrand backend test references to octooffice"
```

---

### Task 8: Config Files (package.json, Docker, env, ignore files)

**Files:**
- Modify: `package.json` (name, description, e2e DB path)
- Modify: `compose.yaml` (service names, DB paths, comments)
- Modify: `.env.example` (comments, DB path)
- Modify: `vite.config.ts` (ignore pattern)
- Modify: `eslint.config.mjs` (ignore pattern)
- Modify: `.dockerignore` (path pattern)
- Modify: `.gitignore` (path patterns)
- Modify: `.prettierignore` (path patterns)

- [ ] **Step 1: Update package.json**

- `"name": "octooffice"` → `"name": "octooffice"`
- `"description": "Office Zero - ..."` → `"description": "OctoOffice - AI Agent Company Simulation. Command your CLI agent empire from the CEO desk."`
- `octooffice.e2e.sqlite` → `octooffice.e2e.sqlite`

- [ ] **Step 2: Update compose.yaml**

- Comment: `# OctoOffice Docker Compose` → `# OctoOffice Docker Compose`
- Service `octooffice:` → `octooffice:`
- Service `octooffice-dev:` → `octooffice-dev:`
- Service `octooffice-data:` → `octooffice-data:` (if exists)
- `DB_PATH: /data/octooffice.sqlite` → `DB_PATH: /data/octooffice.sqlite`
- Any `depends_on: octooffice-data` → `depends_on: octooffice-data`

- [ ] **Step 3: Update .env.example**

- `# OctoOffice server defaults` → `# OctoOffice server defaults`
- `octooffice.sqlite` → `octooffice.sqlite`

- [ ] **Step 4: Update ignore/config files**

In `vite.config.ts`:
- `"**/.octooffice-worktrees/**"` → `"**/.octooffice-worktrees/**"`

In `eslint.config.mjs`:
- `"**/.octooffice/**"` → `"**/.octooffice/**"`

In `.dockerignore`:
- `.octooffice-worktrees/` → `.octooffice-worktrees/`

In `.gitignore`:
- `.octooffice-worktrees/*` → `.octooffice-worktrees/*`
- `.octooffice/` → `.octooffice/`
- Any `octooffice.sqlite*` → `octooffice.sqlite*`

In `.prettierignore`:
- All `.octooffice*` patterns → `.octooffice*`
- All `octooffice.sqlite*` → `octooffice.sqlite*`

- [ ] **Step 5: Commit**

```bash
git add package.json compose.yaml .env.example vite.config.ts eslint.config.mjs .dockerignore .gitignore .prettierignore
git commit -m "chore: rebrand config files to octooffice"
```

---

### Task 9: Scripts

**Files:**
- Modify: `scripts/setup.mjs` (console output, markers)
- Modify: `scripts/setup.sh` (messages)
- Modify: `scripts/setup.ps1` (messages)
- Modify: `scripts/setup-wizard.mjs` (title)
- Modify: `scripts/auto-apply-v1.0.5.mjs` (marker strings)
- Modify: `scripts/preflight-public.sh` (DB refs, log paths)
- Modify: `scripts/prepare-e2e-runtime.mjs` (DB path)
- Modify: `scripts/verify-security-audit-log.mjs` (seed string)
- Modify: `scripts/generate-architecture-report.mjs` (skip dirs, DB refs)
- Modify: `scripts/generate-intro-ppt.mjs` (company metadata)
- Modify: `scripts/openapi-contract.mjs` (API title)
- Modify: `scripts/migrate-custom-skills-canonical.mjs` (DB path)
- Modify: `scripts/qa/project-path-api-smoke.mjs` (path string)
- Modify: `scripts/qa/office-theme-requirements-lib/constants.mjs` (storage key)

- [ ] **Step 1: Update setup scripts**

In `scripts/setup.mjs`:
- All `OctoOffice` → `OctoOffice`
- All `octooffice` → `octooffice`
- Marker strings: `octooffice orchestration rules` → `octooffice orchestration rules`

In `scripts/setup.sh`:
- All `OctoOffice` → `OctoOffice`

In `scripts/setup.ps1`:
- All `OctoOffice` → `OctoOffice`

In `scripts/setup-wizard.mjs`:
- `"OctoOffice Interactive Setup"` → `"OctoOffice Interactive Setup"`

- [ ] **Step 2: Update auto-apply and migration scripts**

In `scripts/auto-apply-v1.0.5.mjs`:
- All `octooffice orchestration rules` markers → `octooffice orchestration rules`
- All `OctoOffice` → `OctoOffice`

In `scripts/migrate-custom-skills-canonical.mjs`:
- `"octooffice.sqlite"` → `"octooffice.sqlite"`

- [ ] **Step 3: Update infra scripts**

In `scripts/preflight-public.sh`:
- All `octooffice` → `octooffice`
- All `OctoOffice` → `OctoOffice`

In `scripts/prepare-e2e-runtime.mjs`:
- `"octooffice.e2e.sqlite"` → `"octooffice.e2e.sqlite"`

In `scripts/verify-security-audit-log.mjs`:
- `"octooffice-security-audit-v1"` → `"octooffice-security-audit-v1"`

In `scripts/generate-architecture-report.mjs`:
- `.octooffice-worktrees` → `.octooffice-worktrees`
- `octooffice.sqlite` → `octooffice.sqlite`

- [ ] **Step 4: Update content generation scripts**

In `scripts/generate-intro-ppt.mjs`:
- Company name `"OctoOffice"` → `"OctoOffice"`
- GitHub refs `"Chepko932/OctoOffice"` → `"Chepko932/OctoOffice"`

In `scripts/openapi-contract.mjs`:
- `"OctoOffice API"` → `"OctoOffice API"`

- [ ] **Step 5: Update QA scripts**

In `scripts/qa/project-path-api-smoke.mjs`:
- `"octooffice-qa-path"` → `"octooffice-qa-path"`

In `scripts/qa/office-theme-requirements-lib/constants.mjs`:
- `"octooffice_theme"` → `"octooffice_theme"`

- [ ] **Step 6: Commit**

```bash
git add scripts/
git commit -m "chore: rebrand scripts to OctoOffice"
```

---

### Task 10: AGENTS.md and Templates

**Files:**
- Modify: `AGENTS.md` (markers, product references)
- Modify: `templates/AGENTS-empire.md` (markers, product references)

- [ ] **Step 1: Update AGENTS.md**

- `<!-- BEGIN octooffice orchestration rules -->` → `<!-- BEGIN octooffice orchestration rules -->`
- `<!-- END octooffice orchestration rules -->` → `<!-- END octooffice orchestration rules -->`
- `# OctoOffice Orchestration Rules` → `# OctoOffice Orchestration Rules`
- `"This section was added by OctoOffice setup"` → `"This section was added by OctoOffice setup"`
- All `OctoOffice` product references → `OctoOffice`
- Korean text references: `OctoOffice` → `OctoOffice`

- [ ] **Step 2: Update templates/AGENTS-empire.md**

Same replacements as AGENTS.md — this is the template used for fresh setups.

- [ ] **Step 3: Verify markers are consistent**

```bash
grep -n "BEGIN\|END" AGENTS.md templates/AGENTS-empire.md
```

Expected: All markers use `octooffice`.

- [ ] **Step 4: Commit**

```bash
git add AGENTS.md templates/
git commit -m "chore: rebrand AGENTS.md and templates to OctoOffice"
```

---

### Task 11: CLAUDE.md

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Update project overview**

- `"OctoOffice (formerly OctoOffice, v2.0.1)"` → `"OctoOffice (v2.0.1)"`

- [ ] **Step 2: Update all component references**

- `OctoOfficeTopBar` → `OctoOfficeTopBar` (all occurrences)
- `OctoOfficeTopBar Navigation` → `OctoOfficeTopBar Navigation`

- [ ] **Step 3: Update directory tree**

- `OctoOffice/` root → `OctoOffice/`

- [ ] **Step 4: Update technical references**

- `.octooffice/docs/<provider-id>/` → `.octooffice/docs/<provider-id>/`
- `octooffice.sqlite` → `octooffice.sqlite`
- `OctoOffice acts as an MCP client` → `OctoOffice acts as an MCP client`
- All remaining `OctoOffice` → `OctoOffice`
- All remaining `octooffice` → `octooffice`

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md
git commit -m "chore: rebrand CLAUDE.md to OctoOffice"
```

---

### Task 12: README.md

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update header/logo**

- Logo src: `public/assets/octooffice-logo.png` → `public/assets/octooffice-logo.png`
- Alt text: `"OctoOffice"` → `"OctoOffice"`
- `<h1>OctoOffice</h1>` → `<h1>OctoOffice</h1>`
- Remove `"formerly OctoOffice"` text

- [ ] **Step 2: Update badges and URLs**

- All `github.com/Chepko932/OctoOffice` → `github.com/Chepko932/OctoOffice`

- [ ] **Step 3: Update body text**

- `"What is OctoOffice?"` → `"What is OctoOffice?"`
- All `"OctoOffice"` display text → `"OctoOffice"`
- ASCII art section: replace "OctoOffice" ASCII art with "OctoOffice" or remove
- `"octooffice.sqlite"` → `"octooffice.sqlite"`
- Directory tree: `OctoOfficeTopBar` → `OctoOfficeTopBar`

- [ ] **Step 4: Update footer**

- `"_OctoOffice — Where AI agents come to work._"` → `"_OctoOffice — Where AI agents come to work._"`

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "chore: rebrand README.md to OctoOffice"
```

---

### Task 13: CONTRIBUTING.md, SECURITY.md, GitHub Issue Templates

**Files:**
- Modify: `CONTRIBUTING.md`
- Modify: `SECURITY.md`
- Modify: `.github/ISSUE_TEMPLATE/bug_report.yml`
- Modify: `.github/ISSUE_TEMPLATE/feature_request.yml`
- Modify: `.github/ISSUE_TEMPLATE/question.yml`
- Modify: `.github/ISSUE_TEMPLATE/config.yml`

- [ ] **Step 1: Update CONTRIBUTING.md**

- `"Contributing to OctoOffice"` → `"Contributing to OctoOffice"`

- [ ] **Step 2: Update SECURITY.md**

- GitHub security advisory URL: `OctoOffice` → `OctoOffice`

- [ ] **Step 3: Update issue templates**

In all `.github/ISSUE_TEMPLATE/*.yml`:
- `"OctoOffice"` → `"OctoOffice"`
- GitHub URL references: `OctoOffice` → `OctoOffice`

- [ ] **Step 4: Commit**

```bash
git add CONTRIBUTING.md SECURITY.md .github/
git commit -m "chore: rebrand community docs and GitHub templates to OctoOffice"
```

---

### Task 14: Release Notes (All Versions)

**Files:**
- Modify: `docs/releases/README.md`
- Modify: `docs/releases/v1.0.1.md` through `docs/releases/v1.2.4.md` (~20 files)
- Modify: `docs/releases/v2.0.0.md` through `docs/releases/v2.5.0.md` (~7 files)

- [ ] **Step 1: Update release notes README**

- All `OctoOffice` / `OctoOffice` → `OctoOffice`

- [ ] **Step 2: Update all v1.x.x release notes**

For each file in `docs/releases/v1.*.md`:
- Title: `"OctoOffice vX.X.X"` → `"OctoOffice vX.X.X"`
- Body: All `"OctoOffice"` → `"OctoOffice"`

- [ ] **Step 3: Update all v2.x.x release notes**

For each file in `docs/releases/v2.*.md`:
- Title: `"OctoOffice vX.X.X"` or `"OctoOffice vX.X.X"` → `"OctoOffice vX.X.X"`
- Body: All `"OctoOffice"` / `"OctoOffice"` → `"OctoOffice"`
- v2.5.0 specifically: update logo/branding references

- [ ] **Step 4: Commit**

```bash
git add docs/releases/
git commit -m "chore: rebrand all release notes to OctoOffice"
```

---

### Task 15: Remaining Documentation (docs/, specs, plans, integrations)

**Files:**
- Modify: `docs/api.md`
- Modify: `docs/DESIGN.md`
- Modify: `docs/openapi.json`
- Modify: `docs/architecture/source-tree.txt`
- Modify: `docs/architecture/CEO-STRUCTURE-MAP.md`
- Modify: `docs/integrations/obsidian.md`
- Modify: `docs/integrations/server-management.md`
- Modify: All `docs/superpowers/specs/*.md` with old brand refs (~25 files)
- Modify: All `docs/superpowers/plans/*.md` with old brand refs (~20 files)

- [ ] **Step 1: Update core docs**

In `docs/api.md`:
- `"OctoOffice"` → `"OctoOffice"`

In `docs/DESIGN.md`:
- `"OctoOffice"` → `"OctoOffice"`

In `docs/openapi.json`:
- `"OctoOffice API"` → `"OctoOffice API"` (title and description)

In `docs/architecture/source-tree.txt`:
- Root directory `OctoOffice/` → `OctoOffice/`

In `docs/architecture/CEO-STRUCTURE-MAP.md`:
- All `OctoOffice` / `OctoOffice` → `OctoOffice`

- [ ] **Step 2: Update integration docs**

In `docs/integrations/obsidian.md`:
- `"OctoOffice"` → `"OctoOffice"`

In `docs/integrations/server-management.md`:
- `"OctoOffice"` → `"OctoOffice"`

- [ ] **Step 3: Bulk-update design specs and plans**

For all files in `docs/superpowers/specs/` and `docs/superpowers/plans/`:
- `"OctoOffice"` → `"OctoOffice"` (brand name context only, not "octooffice-logo" file refs which are already handled)
- `"OctoOffice"` → `"OctoOffice"`
- `"octooffice"` → `"octooffice"` (in paths, identifiers)
- `"OctoOfficeTopBar"` → `"OctoOfficeTopBar"`
- `"octooffice-logo"` → `"octooffice-logo"`
- `"Chepko932/OctoOffice"` → `"Chepko932/OctoOffice"`

- [ ] **Step 4: Commit**

```bash
git add docs/
git commit -m "chore: rebrand all documentation to OctoOffice"
```

---

### Task 16: E2E Tests

**Files:**
- Modify: `tests/e2e/flows/01-settings.spec.ts` (default value)
- Modify: Any other E2E test files with branding references

- [ ] **Step 1: Update settings E2E test**

In `tests/e2e/flows/01-settings.spec.ts`:
- Default value `"OctoOffice"` → `"OctoOffice"`

- [ ] **Step 2: Search for remaining E2E refs**

```bash
grep -rn "octooffice\|OctoOffice\|[Mm]edusa" tests/ --include="*.ts"
```

Fix any remaining references.

- [ ] **Step 3: Commit**

```bash
git add tests/
git commit -m "chore: rebrand E2E tests to OctoOffice"
```

---

### Task 17: OpenAPI Contract Sync

**Files:**
- Modify: `docs/openapi.json` (already done in Task 15, but need to validate)

- [ ] **Step 1: Run OpenAPI contract validation**

```bash
pnpm run openapi:check 2>&1 | tail -20
```

If it fails because the server-generated spec now says "OctoOffice" but the committed spec still says "OctoOffice":

- [ ] **Step 2: Sync the OpenAPI spec**

```bash
pnpm run openapi:sync
```

- [ ] **Step 3: Commit if changed**

```bash
git add docs/openapi.json
git commit -m "chore: sync OpenAPI spec after rebranding"
```

---

### Task 18: Final Verification

- [ ] **Step 1: Full grep for remaining old branding**

```bash
grep -rn "OctoOffice\|octooffice" --include="*.ts" --include="*.tsx" --include="*.mjs" --include="*.json" --include="*.yaml" --include="*.yml" --include="*.md" --include="*.html" --include="*.mts" --include="*.sh" --include="*.ps1" . | grep -v node_modules | grep -v pnpm-lock | grep -v ".tmp/" | grep -v "docs/superpowers/specs/2026-04-09-octooffice-rebranding"
```

```bash
grep -rn "OctoOffice\|octooffice" --include="*.ts" --include="*.tsx" --include="*.mjs" --include="*.json" --include="*.yaml" --include="*.yml" --include="*.md" --include="*.html" --include="*.mts" --include="*.sh" --include="*.ps1" . | grep -v node_modules | grep -v pnpm-lock | grep -v ".tmp/"
```

Expected: Zero results (or only the rebranding spec itself which documents the old names).

- [ ] **Step 2: Lint**

```bash
pnpm lint 2>&1 | tail -20
```

- [ ] **Step 3: Type check**

```bash
pnpm exec tsc --noEmit 2>&1 | tail -20
```

- [ ] **Step 4: Build**

```bash
pnpm build 2>&1 | tail -20
```

- [ ] **Step 5: Unit tests**

```bash
pnpm test 2>&1 | tail -30
```

- [ ] **Step 6: Fix any issues found and re-commit**

If any grep hits, lint errors, type errors, build failures, or test failures remain, fix them and commit:

```bash
git add -A
git commit -m "fix: resolve remaining rebranding issues"
```

- [ ] **Step 7: Final confirmation message**

All checks pass. OctoOffice rebranding complete.
