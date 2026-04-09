# Project Context System — Design Spec

> **Date:** 2026-04-08
> **Status:** Draft
> **Scope:** Unified per-project context via structured CLAUDE.md, replacing Core Goal, with agent-driven init/update, UI editor, file browser, and optional Obsidian sync

---

## Problem

Agents currently have no persistent, shared project knowledge. The only cross-agent context mechanisms are:

1. **Core Goal** — a single text field, too shallow to be useful
2. **context-sharing.ts** — shows titles + 300 chars from last 3 completed tasks (surface-level)
3. **Obsidian integration** — powerful but requires external vault setup; most users don't configure it
4. **`ensureClaudeMd()`** — auto-generates a thin CLAUDE.md (tech-stack, key files) when none exists

When Agent A completes the analysis phase and Agent B picks up implementation, B has no idea what A decided, what the architecture looks like, or what conventions to follow. The result: agents repeat work, make contradictory decisions, or produce documentation instead of code.

## Solution

Use the project's **CLAUDE.md** as the single source of truth for shared project context. It gets a fixed section structure, is maintained by agents after each pipeline phase, and is editable in the Projects UI. Claude reads it natively; other CLI providers get it injected into their prompt.

---

## CLAUDE.md Section Structure

Every project CLAUDE.md follows this structure:

```markdown
# {Project Name}

## Overview
What the project is, who it's for, core goals.
Max ~2000 chars.

## Architecture  
Tech stack, directory structure, key files, data flow.
Max ~3000 chars.

## Conventions
Code style, naming, patterns, testing approach.
Max ~2000 chars.

## Decisions
Append-only log of architecture/design decisions with dates.
Max ~1500 chars (oldest entries trimmed when exceeded).

## Status
Current state, completed phases, open items, next steps.
Max ~1000 chars. OVERWRITTEN each phase (not appended).
```

**Total budget:** ~9500 chars (~2500 tokens). Fits comfortably alongside the existing execution prompt.

### Section Update Rules

| Section | Update Mode | When |
|---------|------------|------|
| `Overview` | Replace | Rarely — only if project scope changes fundamentally |
| `Architecture` | Replace | When structure changes (new deps, refactored modules) |
| `Conventions` | Replace | When patterns are established or changed |
| `Decisions` | Append | After each phase that involves an architecture/design choice |
| `Status` | Overwrite | After every phase — always reflects current state only |

These rules are included in the agent's phase prompt so it knows how to handle each section.

---

## Changes

### 1. Deprecate `core_goal` — Migrate to CLAUDE.md

The `projects.core_goal` DB column remains for backward compatibility but is no longer the primary context source. When a project has a CLAUDE.md with an `## Overview` section, that takes precedence. The Core Goal field in the UI becomes the Overview section editor.

**Migration path:**
- Existing projects with `core_goal` but no CLAUDE.md: the init agent incorporates core_goal into the Overview section
- New projects: Core Goal textarea is replaced by the structured CLAUDE.md editor

### 2. Project Init via Agent

When a user creates a new project from an existing repo:

1. User selects project path via file browser (default: `/workspaces/`)
2. System creates the project record in DB
3. System dispatches a **lightweight init agent** (single Claude call, no full task pipeline) that:
   - Reads `README.md`, `package.json`, `pyproject.toml`, `Cargo.toml`, etc.
   - Scans directory structure (top 3 levels)
   - Reads existing `CLAUDE.md` if present (preserve user content)
   - Generates a structured CLAUDE.md with all 5 sections
   - Writes it to `{project_path}/CLAUDE.md`
4. UI displays the generated CLAUDE.md in the section editor for user review/adjustment

**For empty projects** (no files yet): generates a minimal CLAUDE.md with Overview from the user's description and empty Architecture/Conventions sections. These get filled as the first task runs.

### 3. Modify `ensureClaudeMd()` 

Current behavior: generates a thin auto-CLAUDE.md if none exists.

New behavior:
- If `{project_path}/CLAUDE.md` exists → **use it as-is** (no overwrite, no auto-generation)
- If it doesn't exist → generate from project analysis (same as today but with the structured section format)
- Copy to worktree as before

No changes needed for Claude provider — it reads CLAUDE.md natively. For other providers, the content is already injected into the prompt via `ensureClaudeMd()`.

### 4. Phase-Aware Context Injection

Instead of dumping all sections into every prompt, inject selectively based on phase department:

| Phase Department | Sections Injected |
|-----------------|-------------------|
| `planning` | Overview, Architecture, Conventions |
| `dev` | Architecture, Conventions, Status |
| `qa` | Overview, Architecture, Decisions (last 5) |
| `design` | Overview, Architecture, Conventions |
| *no pack / single mode* | All sections |

Implementation: A new function `buildProjectContextBlock(claudeMdContent, phaseDepartment)` in `project-context-tools.ts` that parses the CLAUDE.md by `##` headers and selects the relevant sections. Falls back to full content if sections can't be parsed.

**For Claude provider:** Claude reads the full CLAUDE.md natively from the worktree. The selective injection applies only to the execution prompt block — Claude gets both (file + prompt), but the prompt block highlights the relevant sections for the current phase.

**For other providers:** Only the selected sections are injected into the prompt.

### 5. Post-Phase CLAUDE.md Update

After each successful phase completion (exit code 0), before syncing docs back:

1. Read current CLAUDE.md from worktree
2. Check if the agent made any changes to it during execution
3. If changed: copy updated CLAUDE.md back to `{project_path}/CLAUDE.md`
4. If unchanged: check if Status section needs updating based on phase completion, and update it server-side

The agent receives this instruction as part of the phase guidance footer (appended to all phase guidance files):

```
[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next)
- Decisions section: APPEND if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section within its character budget. Be concise — facts only, no narration.
```

### 6. Projects Tab UI Changes

#### 6a. Replace Core Goal with Section Editor

The current `core_goal` textarea is replaced by a tabbed or accordion section editor:

- 5 tabs/sections: Overview, Architecture, Conventions, Decisions, Status
- Each section is a markdown textarea with its character budget shown
- "Save" persists to the CLAUDE.md file on disk and updates the DB timestamp
- "Init from Repo" button triggers the agent-based project init (for existing repos)

#### 6b. File Browser

Add a file browser panel to the Projects Insights view (right side):

- Shows the project directory tree (like the path browser but for viewing, not selecting)
- Click to expand directories
- Click files to view content (read-only preview)
- Reuses the existing `path-browse` API (`GET /api/projects/path-browse`)
- New API: `GET /api/projects/:id/file-content?path=...` to read file contents

#### 6c. Init Flow

When creating a new project:
1. User selects path via file browser (default to `/workspaces/`)
2. User enters project name
3. If path has existing files: "Initialize from Repo" button appears
4. Click → spinner while init agent runs → section editor populates with generated content
5. User reviews/edits → Save
6. If path is empty: user fills in Overview manually, other sections stay empty until first task

### 7. Obsidian Integration

When an Obsidian vault is bound to a project:
- The CLAUDE.md is included in the doc snapshot (it's a `.md` file in the project root)
- Changes by agents sync back to the vault automatically (existing `syncTaskDocsBackToVault`)
- No new code needed — the existing bidirectional sync already handles `.md` files in the project directory

The only change: ensure `CLAUDE.md` is included in `PINNED_NOTE_NAMES` so it gets prioritized in the Obsidian context block. Add it as the first entry:

```typescript
const PINNED_NOTE_NAMES = ["CLAUDE.md", "Project Overview.md", "AGENTS.md", "README.md"];
```

### 8. API Changes

**New endpoints:**

| Method | Route | Purpose |
|--------|-------|---------|
| `GET` | `/api/projects/:id/context` | Read parsed CLAUDE.md sections as JSON |
| `PUT` | `/api/projects/:id/context` | Write CLAUDE.md sections from JSON |
| `POST` | `/api/projects/:id/init-context` | Trigger agent-based repo analysis and CLAUDE.md generation |
| `GET` | `/api/projects/:id/file-content` | Read file content for the file browser |

**`GET /api/projects/:id/context` response:**
```json
{
  "raw": "# TeleCalm\n\n## Overview\n...",
  "sections": {
    "overview": "What the project is...",
    "architecture": "Next.js 14, React 18...",
    "conventions": "Strict TypeScript...",
    "decisions": "- 2026-04-07: Zustand...",
    "status": "Implementation complete..."
  },
  "charCounts": {
    "overview": 450,
    "architecture": 1200,
    "conventions": 800,
    "decisions": 340,
    "status": 280
  }
}
```

**`PUT /api/projects/:id/context` request:**
```json
{
  "sections": {
    "overview": "Updated overview text...",
    "architecture": "...",
    "conventions": "...",
    "decisions": "...",
    "status": "..."
  }
}
```
Server assembles sections into CLAUDE.md format and writes to `{project_path}/CLAUDE.md`.

---

## What Does NOT Change

- `AGENTS.md` — stays as the global orchestration rules file
- Execution prompt assembly — same structure, project context block just gets smarter content
- Phase guidance files — unchanged (only a footer instruction is appended at runtime)
- Graph-runner pipeline — unchanged
- Agent routing mode — unchanged (works orthogonally)
- Review meetings — unchanged
- The older department-pipeline system — unchanged

---

## Scope Boundaries

**In scope:**
- Structured CLAUDE.md with 5 sections and character budgets
- Agent-based project init from existing repo
- Section editor in Projects UI
- File browser in Projects UI
- Selective section injection per phase department
- Post-phase CLAUDE.md update instruction
- CLAUDE.md in Obsidian PINNED_NOTE_NAMES

**Out of scope (future work):**
- Auto-update CLAUDE.md server-side (agents do it via their normal file operations)
- Version history / diff view for CLAUDE.md changes
- Multi-file project docs (beyond the single structured CLAUDE.md)
- CLAUDE.md templates per workflow pack

---

## Test Plan

1. **Init from repo:** Create project pointing to existing repo → verify CLAUDE.md is generated with all 5 sections populated
2. **Init empty project:** Create project with empty directory → verify minimal CLAUDE.md with Overview only
3. **Section editor:** Edit sections in UI → verify CLAUDE.md file on disk updates correctly
4. **Selective injection:** Run a dev-department phase → verify only Architecture + Conventions + Status in prompt
5. **Post-phase update:** Complete a phase → verify Status section is updated in CLAUDE.md
6. **Obsidian sync:** Bind vault to project → verify CLAUDE.md syncs bidirectionally
7. **Backward compat:** Project with core_goal but no CLAUDE.md → verify core_goal still appears in prompt
8. **Character budgets:** Write section exceeding limit in UI → verify truncation/warning
9. **Other providers:** Run task with Codex/Gemini → verify CLAUDE.md content in execution prompt
