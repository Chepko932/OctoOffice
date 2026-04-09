# Project Context System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Use a structured CLAUDE.md per project as shared agent context — with section parsing, phase-aware injection, agent-driven init, post-phase updates, UI editor, file browser, and optional Obsidian sync.

**Architecture:** A parser/writer utility handles CLAUDE.md with 5 fixed sections (Overview, Architecture, Conventions, Decisions, Status). New API endpoints serve parsed sections to the frontend and accept updates. `ensureClaudeMd()` defers to existing project CLAUDE.md. Phase-aware injection selects relevant sections per department. The Projects UI gets a section editor replacing Core Goal and a project file browser.

**Tech Stack:** TypeScript, Zod 4, Express 5, React 19, SQLite

---

### File Map

| Action | File | Responsibility |
|--------|------|---------------|
| Create | `server/modules/workflow/core/claude-md-parser.ts` | Parse/write structured CLAUDE.md sections |
| Create | `server/test/workflow/core/claude-md-parser.test.ts` | Tests for parser/writer |
| Create | `server/modules/routes/core/projects/context-routes.ts` | API: GET/PUT context, POST init, GET file-content |
| Create | `server/test/routes/core/projects/context-routes.test.ts` | Tests for context API |
| Modify | `server/modules/routes/core/projects.ts` | Register context routes |
| Modify | `server/modules/workflow/core/project-context-tools.ts:438-506` | Update `ensureClaudeMd()` to respect existing CLAUDE.md |
| Modify | `server/modules/routes/core/tasks/execution-run.ts:448-503` | Phase-aware context injection |
| Modify | `server/modules/routes/docs/task-docs-sync.ts:29` | Add CLAUDE.md to PINNED_NOTE_NAMES |
| Modify | `server/packs/built-in/development/guidance/implementation.en.md` | Append context update instruction |
| Modify | `server/packs/built-in/development/guidance/planning.en.md` | Append context update instruction |
| Modify | `server/packs/built-in/development/guidance/review.en.md` | Append context update instruction |
| Modify | `server/packs/built-in/development/guidance/analysis.en.md` | Append context update instruction |
| Create | `src/components/project-manager/ProjectContextEditor.tsx` | Section editor component |
| Create | `src/components/project-manager/ProjectFileBrowser.tsx` | File browser component |
| Modify | `src/components/project-manager/ProjectInsightsPanel.tsx` | Integrate editor + file browser |
| Modify | `src/components/project-manager/ProjectEditorPanel.tsx:341-358` | Replace Core Goal with init trigger |
| Modify | `src/api/organization-projects.ts` | Add context API functions |
| Modify | `src/types/index.ts` | Add ProjectContextSections type |

---

### Task 1: CLAUDE.md Parser/Writer Utility

**Files:**
- Create: `server/modules/workflow/core/claude-md-parser.ts`
- Create: `server/test/workflow/core/claude-md-parser.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `server/test/workflow/core/claude-md-parser.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { parseClaudeMd, writeClaudeMd, SECTION_CHAR_LIMITS } from "../../../modules/workflow/core/claude-md-parser.ts";

const SAMPLE_MD = `# TeleCalm

## Overview
Telehealth demo app for Nefesh.

## Architecture
Next.js 14, React 18, Zustand.

## Conventions
Strict TypeScript, Zod validation.

## Decisions
- 2026-04-07: Zustand over Redux for bundle size

## Status
Analysis phase complete. Planning next.
`;

describe("parseClaudeMd", () => {
  it("parses all 5 sections from well-formed CLAUDE.md", () => {
    const result = parseClaudeMd(SAMPLE_MD);
    expect(result.title).toBe("TeleCalm");
    expect(result.sections.overview).toBe("Telehealth demo app for Nefesh.");
    expect(result.sections.architecture).toBe("Next.js 14, React 18, Zustand.");
    expect(result.sections.conventions).toBe("Strict TypeScript, Zod validation.");
    expect(result.sections.decisions).toBe("- 2026-04-07: Zustand over Redux for bundle size");
    expect(result.sections.status).toBe("Analysis phase complete. Planning next.");
  });

  it("returns empty sections for missing headers", () => {
    const result = parseClaudeMd("# MyProject\n\n## Overview\nHello\n");
    expect(result.title).toBe("MyProject");
    expect(result.sections.overview).toBe("Hello");
    expect(result.sections.architecture).toBe("");
    expect(result.sections.conventions).toBe("");
    expect(result.sections.decisions).toBe("");
    expect(result.sections.status).toBe("");
  });

  it("handles CLAUDE.md without structured sections (legacy)", () => {
    const legacy = "# Project\n\nSome unstructured content here.\nMore content.";
    const result = parseClaudeMd(legacy);
    expect(result.title).toBe("Project");
    expect(result.sections.overview).toContain("Some unstructured content");
  });

  it("handles empty string", () => {
    const result = parseClaudeMd("");
    expect(result.title).toBe("");
    expect(result.sections.overview).toBe("");
  });
});

describe("writeClaudeMd", () => {
  it("writes all sections in correct order", () => {
    const md = writeClaudeMd("TeleCalm", {
      overview: "A demo app.",
      architecture: "Next.js stack.",
      conventions: "TypeScript strict.",
      decisions: "- 2026-04-07: Choice A",
      status: "In progress.",
    });
    expect(md).toContain("# TeleCalm");
    expect(md).toContain("## Overview\nA demo app.");
    expect(md).toContain("## Architecture\nNext.js stack.");
    expect(md).toContain("## Conventions\nTypeScript strict.");
    expect(md).toContain("## Decisions\n- 2026-04-07: Choice A");
    expect(md).toContain("## Status\nIn progress.");
  });

  it("truncates sections exceeding char limits", () => {
    const longText = "x".repeat(SECTION_CHAR_LIMITS.overview + 500);
    const md = writeClaudeMd("Test", {
      overview: longText,
      architecture: "",
      conventions: "",
      decisions: "",
      status: "",
    });
    const parsed = parseClaudeMd(md);
    expect(parsed.sections.overview.length).toBeLessThanOrEqual(SECTION_CHAR_LIMITS.overview);
  });

  it("omits empty sections", () => {
    const md = writeClaudeMd("Test", {
      overview: "Hello",
      architecture: "",
      conventions: "",
      decisions: "",
      status: "",
    });
    expect(md).toContain("## Overview");
    expect(md).not.toContain("## Architecture");
    expect(md).not.toContain("## Conventions");
  });
});

describe("roundtrip", () => {
  it("parse then write preserves content", () => {
    const parsed = parseClaudeMd(SAMPLE_MD);
    const written = writeClaudeMd(parsed.title, parsed.sections);
    const reparsed = parseClaudeMd(written);
    expect(reparsed.sections).toEqual(parsed.sections);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/workflow/core/claude-md-parser.test.ts --run 2>&1 | tail -5`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `server/modules/workflow/core/claude-md-parser.ts`:

```typescript
export const SECTION_KEYS = ["overview", "architecture", "conventions", "decisions", "status"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export type ClaudeMdSections = Record<SectionKey, string>;

export const SECTION_CHAR_LIMITS: Record<SectionKey, number> = {
  overview: 2000,
  architecture: 3000,
  conventions: 2000,
  decisions: 1500,
  status: 1000,
};

const SECTION_HEADERS: Record<SectionKey, string> = {
  overview: "Overview",
  architecture: "Architecture",
  conventions: "Conventions",
  decisions: "Decisions",
  status: "Status",
};

export interface ParsedClaudeMd {
  title: string;
  sections: ClaudeMdSections;
  raw: string;
}

/**
 * Parse a CLAUDE.md into its title and structured sections.
 * If the file lacks structured `## Section` headers, all content after the title
 * is placed into the `overview` section (legacy fallback).
 */
export function parseClaudeMd(content: string): ParsedClaudeMd {
  const empty: ClaudeMdSections = { overview: "", architecture: "", conventions: "", decisions: "", status: "" };
  if (!content.trim()) return { title: "", sections: empty, raw: content };

  const lines = content.split("\n");
  let title = "";

  // Extract title from first H1
  const titleLine = lines.find((l) => /^#\s+/.test(l));
  if (titleLine) title = titleLine.replace(/^#\s+/, "").trim();

  // Find section boundaries
  const sectionPattern = /^##\s+(.+)$/;
  const headerToKey = new Map<string, SectionKey>();
  for (const key of SECTION_KEYS) {
    headerToKey.set(SECTION_HEADERS[key].toLowerCase(), key);
  }

  const sectionRanges: Array<{ key: SectionKey; startLine: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(sectionPattern);
    if (match) {
      const key = headerToKey.get(match[1].trim().toLowerCase());
      if (key) sectionRanges.push({ key, startLine: i + 1 });
    }
  }

  if (sectionRanges.length === 0) {
    // Legacy: no structured sections — put everything after title into overview
    const titleIdx = lines.findIndex((l) => /^#\s+/.test(l));
    const body = lines
      .slice(titleIdx >= 0 ? titleIdx + 1 : 0)
      .join("\n")
      .trim();
    return { title, sections: { ...empty, overview: body }, raw: content };
  }

  const sections = { ...empty };
  for (let i = 0; i < sectionRanges.length; i++) {
    const { key, startLine } = sectionRanges[i];
    const endLine = i + 1 < sectionRanges.length ? sectionRanges[i + 1].startLine - 1 : lines.length;
    // Collect lines between this header and the next, trimming
    const sectionLines: string[] = [];
    for (let j = startLine; j < endLine; j++) {
      const line = lines[j];
      // Stop if we hit another H1 or H2 that's not one of ours
      if (/^##?\s+/.test(line) && j !== startLine - 1) break;
      sectionLines.push(line);
    }
    sections[key] = sectionLines.join("\n").trim();
  }

  return { title, sections, raw: content };
}

/**
 * Assemble a CLAUDE.md from title and sections.
 * Sections exceeding their char limit are truncated.
 * Empty sections are omitted.
 */
export function writeClaudeMd(title: string, sections: ClaudeMdSections): string {
  const parts: string[] = [`# ${title}`, ""];

  for (const key of SECTION_KEYS) {
    let content = sections[key]?.trim() ?? "";
    if (!content) continue;
    const limit = SECTION_CHAR_LIMITS[key];
    if (content.length > limit) {
      content = content.slice(0, limit);
      // Don't cut in the middle of a line
      const lastNewline = content.lastIndexOf("\n");
      if (lastNewline > limit * 0.8) content = content.slice(0, lastNewline);
    }
    parts.push(`## ${SECTION_HEADERS[key]}`, content, "");
  }

  return parts.join("\n").trimEnd() + "\n";
}

/**
 * Select sections relevant to a given department.
 */
export function selectSectionsForDepartment(
  sections: ClaudeMdSections,
  department: string | null,
): Partial<ClaudeMdSections> {
  if (!department) return sections;
  switch (department) {
    case "planning":
      return { overview: sections.overview, architecture: sections.architecture, conventions: sections.conventions };
    case "dev":
      return { architecture: sections.architecture, conventions: sections.conventions, status: sections.status };
    case "qa":
      return { overview: sections.overview, architecture: sections.architecture, decisions: sections.decisions };
    case "design":
      return { overview: sections.overview, architecture: sections.architecture, conventions: sections.conventions };
    default:
      return sections;
  }
}

/**
 * Build a prompt block from selected sections.
 */
export function buildProjectContextPromptBlock(
  title: string,
  sections: Partial<ClaudeMdSections>,
): string {
  const parts: string[] = [`[Project Context] ${title}`];
  for (const key of SECTION_KEYS) {
    const content = sections[key as SectionKey];
    if (content) parts.push(`### ${SECTION_HEADERS[key as SectionKey]}`, content);
  }
  return parts.join("\n");
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/workflow/core/claude-md-parser.test.ts --run 2>&1 | tail -5`
Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/core/claude-md-parser.ts server/test/workflow/core/claude-md-parser.test.ts
git commit -m "feat(context): add CLAUDE.md parser/writer with section structure"
```

---

### Task 2: Project Context API Endpoints

**Files:**
- Create: `server/modules/routes/core/projects/context-routes.ts`
- Modify: `server/modules/routes/core/projects.ts`

- [ ] **Step 1: Create context-routes.ts**

Create `server/modules/routes/core/projects/context-routes.ts`:

```typescript
import type { Express } from "express";
import type { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { parseClaudeMd, writeClaudeMd, SECTION_CHAR_LIMITS } from "../../../workflow/core/claude-md-parser.ts";
import type { ClaudeMdSections } from "../../../workflow/core/claude-md-parser.ts";

interface RegisterContextRoutesOptions {
  app: Express;
  db: DatabaseSync;
}

export function registerProjectContextRoutes({ app, db }: RegisterContextRoutesOptions): void {
  // GET /api/projects/:id/context — read parsed CLAUDE.md sections
  app.get("/api/projects/:id/context", (req, res) => {
    const project = db
      .prepare("SELECT id, name, project_path, core_goal FROM projects WHERE id = ?")
      .get(req.params.id) as { id: string; name: string; project_path: string; core_goal: string } | undefined;
    if (!project) return res.status(404).json({ error: "project_not_found" });

    const claudeMdPath = path.join(project.project_path, "CLAUDE.md");
    let raw = "";
    try {
      raw = fs.readFileSync(claudeMdPath, "utf-8");
    } catch {
      // No CLAUDE.md yet — return empty sections with core_goal as overview fallback
      return res.json({
        raw: "",
        sections: {
          overview: project.core_goal || "",
          architecture: "",
          conventions: "",
          decisions: "",
          status: "",
        },
        charLimits: SECTION_CHAR_LIMITS,
        exists: false,
      });
    }

    const parsed = parseClaudeMd(raw);
    const charCounts: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed.sections)) {
      charCounts[key] = val.length;
    }

    res.json({
      raw: parsed.raw,
      sections: parsed.sections,
      charLimits: SECTION_CHAR_LIMITS,
      charCounts,
      exists: true,
    });
  });

  // PUT /api/projects/:id/context — write CLAUDE.md from sections
  app.put("/api/projects/:id/context", (req, res) => {
    const project = db
      .prepare("SELECT id, name, project_path FROM projects WHERE id = ?")
      .get(req.params.id) as { id: string; name: string; project_path: string } | undefined;
    if (!project) return res.status(404).json({ error: "project_not_found" });

    const sections = req.body?.sections as ClaudeMdSections | undefined;
    if (!sections || typeof sections !== "object") {
      return res.status(400).json({ error: "sections_required" });
    }

    const title = req.body?.title ?? project.name;
    const md = writeClaudeMd(title, sections);
    const claudeMdPath = path.join(project.project_path, "CLAUDE.md");

    try {
      fs.writeFileSync(claudeMdPath, md, "utf-8");
    } catch (err) {
      return res.status(500).json({ error: "write_failed", detail: String(err) });
    }

    // Also update core_goal in DB to keep backward compat
    if (sections.overview) {
      db.prepare("UPDATE projects SET core_goal = ?, updated_at = ? WHERE id = ?").run(
        sections.overview.slice(0, 1000),
        Date.now(),
        project.id,
      );
    }

    res.json({ ok: true });
  });

  // POST /api/projects/:id/init-context — trigger CLAUDE.md generation from repo analysis
  app.post("/api/projects/:id/init-context", async (req, res) => {
    const project = db
      .prepare("SELECT id, name, project_path, core_goal FROM projects WHERE id = ?")
      .get(req.params.id) as { id: string; name: string; project_path: string; core_goal: string } | undefined;
    if (!project) return res.status(404).json({ error: "project_not_found" });

    // Import project analysis tools
    const { detectTechStack, getKeyFiles, generateProjectContext } = await import(
      "../../../workflow/core/project-context-tools.ts"
    );

    const techStack = detectTechStack(project.project_path);
    const keyFiles = getKeyFiles(project.project_path);
    const projectContext = generateProjectContext(project.project_path);

    // Read README if exists
    let readme = "";
    try {
      readme = fs.readFileSync(path.join(project.project_path, "README.md"), "utf-8").slice(0, 3000);
    } catch {
      /* no README */
    }

    // Build sections from analysis
    const sections: ClaudeMdSections = {
      overview: project.core_goal || `${project.name} project.`,
      architecture: [
        techStack.length > 0 ? `**Stack:** ${techStack.join(", ")}` : "",
        keyFiles.length > 0 ? `**Key files:** ${keyFiles.slice(0, 15).join(", ")}` : "",
        projectContext ? projectContext.split("\n").slice(0, 30).join("\n") : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      conventions: readme
        ? "Derived from README — review and refine after first task run."
        : "",
      decisions: "",
      status: "Project initialized. No tasks completed yet.",
    };

    const md = writeClaudeMd(project.name, sections);
    const claudeMdPath = path.join(project.project_path, "CLAUDE.md");

    try {
      fs.writeFileSync(claudeMdPath, md, "utf-8");
    } catch (err) {
      return res.status(500).json({ error: "write_failed", detail: String(err) });
    }

    const parsed = parseClaudeMd(md);
    res.json({ sections: parsed.sections, raw: md });
  });

  // GET /api/projects/:id/file-content — read file for file browser
  app.get("/api/projects/:id/file-content", (req, res) => {
    const project = db
      .prepare("SELECT id, project_path FROM projects WHERE id = ?")
      .get(req.params.id) as { id: string; project_path: string } | undefined;
    if (!project) return res.status(404).json({ error: "project_not_found" });

    const filePath = req.query.path as string;
    if (!filePath) return res.status(400).json({ error: "path_required" });

    // Security: ensure requested path is within project
    const resolved = path.resolve(project.project_path, filePath);
    if (!resolved.startsWith(path.resolve(project.project_path))) {
      return res.status(403).json({ error: "path_outside_project" });
    }

    try {
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        return res.status(400).json({ error: "path_is_directory" });
      }
      if (stat.size > 500_000) {
        return res.status(413).json({ error: "file_too_large" });
      }
      const content = fs.readFileSync(resolved, "utf-8");
      res.json({ content, path: filePath, size: stat.size });
    } catch {
      return res.status(404).json({ error: "file_not_found" });
    }
  });
}
```

- [ ] **Step 2: Register routes in projects.ts**

In `server/modules/routes/core/projects.ts`, add at the top of the file (with other imports):

```typescript
import { registerProjectContextRoutes } from "./projects/context-routes.ts";
```

At the end of `registerProjectRoutes()` (before the closing brace), add:

```typescript
  registerProjectContextRoutes({ app, db });
```

- [ ] **Step 3: Verify it compiles**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/core/projects/context-routes.ts server/modules/routes/core/projects.ts
git commit -m "feat(api): add project context CRUD and init endpoints"
```

---

### Task 3: Update `ensureClaudeMd()` to Respect Existing CLAUDE.md

**Files:**
- Modify: `server/modules/workflow/core/project-context-tools.ts:438-506`

- [ ] **Step 1: Modify ensureClaudeMd()**

In `server/modules/workflow/core/project-context-tools.ts`, find `ensureClaudeMd()` at line 438.

Current first line (line 439):
```typescript
    if (fs.existsSync(path.join(projectPath, "CLAUDE.md"))) return;
```

This already returns early if CLAUDE.md exists in the project root — which is correct. But it only checks the project root, not the worktree. Change to also copy existing CLAUDE.md from project root to worktree:

```typescript
  function ensureClaudeMd(projectPath: string, worktreePath: string): void {
    const projectClaudeMd = path.join(projectPath, "CLAUDE.md");

    // If project has a CLAUDE.md, copy it directly to worktree (no auto-generation)
    if (fs.existsSync(projectClaudeMd)) {
      const dst = path.join(worktreePath, "CLAUDE.md");
      try {
        fs.copyFileSync(projectClaudeMd, dst);
      } catch (err) {
        log.warn({ err }, "failed to copy project CLAUDE.md to worktree");
      }
      return;
    }

    // No project CLAUDE.md — auto-generate one with structured sections
```

Then keep the rest of the existing auto-generation logic but update the generated format to use sections. Replace the content building block (lines 476-494) with:

```typescript
      const { writeClaudeMd: writeMd } = await import("./claude-md-parser.ts");
```

Wait — `ensureClaudeMd` is synchronous. We can't use dynamic import. Instead, build the structured format inline:

Replace the content array (lines 476-494) with:

```typescript
      const content = [
        `# ${projectName}`,
        "",
        "## Overview",
        `${projectName} project.`,
        "",
        "## Architecture",
        techStack.length ? `**Stack:** ${techStack.join(", ")}` : "**Stack:** (unable to detect)",
        "",
        keyFiles.length
          ? `**Key files:** ${keyFiles.slice(0, 12).join(", ")}`
          : "**Key files:** (unable to detect)",
        "",
        contextSnapshot
          ? contextSnapshot.slice(0, 3000)
          : "",
        "",
        "## Conventions",
        "",
        "## Decisions",
        "",
        "## Status",
        "Project initialized.",
        "",
        AUTO_GEN_MARKER,
      ]
        .filter((line) => line !== undefined)
        .join("\n");
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api -- server/test --run 2>&1 | tail -10`
Expected: existing tests pass

- [ ] **Step 3: Commit**

```bash
git add server/modules/workflow/core/project-context-tools.ts
git commit -m "feat(context): ensureClaudeMd uses existing project CLAUDE.md and structured sections"
```

---

### Task 4: Phase-Aware Context Injection

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts:448-503`

- [ ] **Step 1: Add imports**

At the top of `server/modules/routes/core/tasks/execution-run.ts`, add:

```typescript
import { parseClaudeMd, selectSectionsForDepartment, buildProjectContextPromptBlock } from "../../../workflow/core/claude-md-parser.ts";
```

- [ ] **Step 2: Add phase-aware context block**

Find the area around lines 448-460 where `docsContext` and `projectContext` are built. After `ensureClaudeMd(projectPath, agentCwd)` (line 459), add:

```typescript
      // Build phase-aware project context from CLAUDE.md
      let projectContextBlock = "";
      try {
        const claudeMdPath = path.join(agentCwd, "CLAUDE.md");
        if (fs.existsSync(claudeMdPath)) {
          const claudeMdContent = fs.readFileSync(claudeMdPath, "utf-8");
          const parsed = parseClaudeMd(claudeMdContent);
          if (parsed.title) {
            // Determine current phase department for selective injection
            let phaseDept: string | null = null;
            if (task.workflow_pack_key && packRegistry) {
              try {
                const pack = packRegistry.get(task.workflow_pack_key as string);
                const currentPhaseSubtask = (db as any)
                  .prepare(
                    "SELECT title FROM subtasks WHERE task_id = ? AND title LIKE '[pipeline:%' AND status IN ('pending', 'in_progress') ORDER BY created_at ASC LIMIT 1",
                  )
                  .get(id) as { title?: string } | undefined;
                if (currentPhaseSubtask?.title) {
                  const phaseMatch = currentPhaseSubtask.title.match(/^\[pipeline:([^\]:]+)/);
                  if (phaseMatch) {
                    const phaseId = phaseMatch[1];
                    const phase = pack.graph.phases.find((p: any) => p.id === phaseId);
                    phaseDept = phase?.department ?? null;
                  }
                }
              } catch { /* pack not found */ }
            }
            const selected = selectSectionsForDepartment(parsed.sections, phaseDept);
            projectContextBlock = buildProjectContextPromptBlock(parsed.title, selected);
          }
        }
      } catch {
        // CLAUDE.md read error — skip
      }
```

Then find where `projectStructureBlock` is used in the prompt assembly (around line 758-766). Replace the `projectStructureBlock` line with:

```typescript
          projectContextBlock || projectStructureBlock,
```

This way: if we have a structured CLAUDE.md, use that; otherwise fall back to the auto-generated project structure block.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/core/tasks/execution-run.ts
git commit -m "feat(context): phase-aware project context injection from CLAUDE.md"
```

---

### Task 5: Post-Phase Context Update Instruction

**Files:**
- Modify: `server/packs/built-in/development/guidance/analysis.en.md`
- Modify: `server/packs/built-in/development/guidance/planning.en.md`
- Modify: `server/packs/built-in/development/guidance/implementation.en.md`
- Modify: `server/packs/built-in/development/guidance/review.en.md`

- [ ] **Step 1: Append context update footer to all 4 guidance files**

Append the following block to the end of each of the 4 guidance files:

```markdown

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 2: Verify guidance loads**

Run: `pnpm test:api -- server/test/workflow/orchestration/graph-runner.test.ts --run 2>&1 | tail -5`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/packs/built-in/development/guidance/*.en.md
git commit -m "feat(context): add CLAUDE.md update instruction to all development pack phases"
```

---

### Task 6: Obsidian PINNED_NOTE_NAMES Update

**Files:**
- Modify: `server/modules/routes/docs/task-docs-sync.ts:29`

- [ ] **Step 1: Add CLAUDE.md to pinned notes**

In `server/modules/routes/docs/task-docs-sync.ts`, find line 29:

```typescript
const PINNED_NOTE_NAMES = ["Project Overview.md", "AGENTS.md", "README.md"];
```

Change to:

```typescript
const PINNED_NOTE_NAMES = ["CLAUDE.md", "Project Overview.md", "AGENTS.md", "README.md"];
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api -- server/test --run 2>&1 | tail -5`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/modules/routes/docs/task-docs-sync.ts
git commit -m "feat(context): add CLAUDE.md to Obsidian pinned notes priority"
```

---

### Task 7: Frontend Types + API Functions

**Files:**
- Modify: `src/types/index.ts`
- Modify: `src/api/organization-projects.ts`

- [ ] **Step 1: Add types**

In `src/types/index.ts`, add:

```typescript
export interface ProjectContextSections {
  overview: string;
  architecture: string;
  conventions: string;
  decisions: string;
  status: string;
}

export interface ProjectContextResponse {
  raw: string;
  sections: ProjectContextSections;
  charLimits: Record<string, number>;
  charCounts?: Record<string, number>;
  exists: boolean;
}
```

- [ ] **Step 2: Add API functions**

In `src/api/organization-projects.ts`, add at the end of the file:

```typescript
export async function getProjectContext(projectId: string): Promise<ProjectContextResponse> {
  return get(`/api/projects/${projectId}/context`) as Promise<ProjectContextResponse>;
}

export async function updateProjectContext(
  projectId: string,
  title: string,
  sections: ProjectContextSections,
): Promise<{ ok: boolean }> {
  return post(`/api/projects/${projectId}/context`, { title, sections }) as Promise<{ ok: boolean }>;
}

export async function initProjectContext(
  projectId: string,
): Promise<{ sections: ProjectContextSections; raw: string }> {
  return post(`/api/projects/${projectId}/init-context`) as Promise<{ sections: ProjectContextSections; raw: string }>;
}

export async function getProjectFileContent(
  projectId: string,
  filePath: string,
): Promise<{ content: string; path: string; size: number }> {
  return get(`/api/projects/${projectId}/file-content?path=${encodeURIComponent(filePath)}`) as Promise<{
    content: string;
    path: string;
    size: number;
  }>;
}
```

Note: Check how `get` and `post` are imported/defined in this file — use the same pattern as existing functions. The file likely uses helpers like `get(url)` and `post(url, body)` that handle auth cookies and JSON parsing.

Also import the types at the top:

```typescript
import type { ProjectContextSections, ProjectContextResponse } from "../types";
```

Note: The `put` helper may need to be used for `updateProjectContext` since it's a PUT endpoint. Check what HTTP helpers exist in the file — if there's no `put`, use the same pattern as `post` but with `method: "PUT"`. Or change the backend to accept POST for the update endpoint.

- [ ] **Step 3: Verify**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts src/api/organization-projects.ts
git commit -m "feat(ui): add project context types and API functions"
```

---

### Task 8: Project Context Editor Component

**Files:**
- Create: `src/components/project-manager/ProjectContextEditor.tsx`

- [ ] **Step 1: Create the component**

Create `src/components/project-manager/ProjectContextEditor.tsx`:

```tsx
import { useCallback, useEffect, useState } from "react";
import type { ProjectContextSections } from "../../types";
import { getProjectContext, updateProjectContext, initProjectContext } from "../../api/organization-projects";
import { useI18n } from "../../i18n";

const SECTION_LABELS: Record<keyof ProjectContextSections, Record<string, string>> = {
  overview: { en: "Overview", de: "Übersicht", ko: "개요", ja: "概要", zh: "Overview" },
  architecture: { en: "Architecture", de: "Architektur", ko: "아키텍처", ja: "アーキテクチャ", zh: "Architecture" },
  conventions: { en: "Conventions", de: "Konventionen", ko: "컨벤션", ja: "コンベンション", zh: "Conventions" },
  decisions: { en: "Decisions", de: "Entscheidungen", ko: "결정사항", ja: "意思決定", zh: "Decisions" },
  status: { en: "Status", de: "Status", ko: "상태", ja: "ステータス", zh: "Status" },
};

const SECTION_KEYS: (keyof ProjectContextSections)[] = [
  "overview",
  "architecture",
  "conventions",
  "decisions",
  "status",
];

interface Props {
  projectId: string;
  projectName: string;
  projectPath: string;
}

export default function ProjectContextEditor({ projectId, projectName, projectPath }: Props) {
  const { t, language: locale } = useI18n();
  const [sections, setSections] = useState<ProjectContextSections>({
    overview: "",
    architecture: "",
    conventions: "",
    decisions: "",
    status: "",
  });
  const [charLimits, setCharLimits] = useState<Record<string, number>>({});
  const [exists, setExists] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [activeTab, setActiveTab] = useState<keyof ProjectContextSections>("overview");
  const [dirty, setDirty] = useState(false);

  const loadContext = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getProjectContext(projectId);
      setSections(data.sections);
      setCharLimits(data.charLimits);
      setExists(data.exists);
      setDirty(false);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateProjectContext(projectId, projectName, sections);
      setExists(true);
      setDirty(false);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  };

  const handleInit = async () => {
    setInitializing(true);
    try {
      const data = await initProjectContext(projectId);
      setSections(data.sections);
      setExists(true);
      setDirty(true);
    } catch {
      // ignore
    } finally {
      setInitializing(false);
    }
  };

  const handleSectionChange = (key: keyof ProjectContextSections, value: string) => {
    setSections((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  if (loading) {
    return (
      <div className="rounded-xl border p-4" style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}>
        <p className="text-xs" style={{ color: "var(--th-text-muted)" }}>
          {t({ en: "Loading project context...", de: "Lade Projektkontext...", ko: "프로젝트 컨텍스트 로딩...", ja: "プロジェクトコンテキスト読み込み中...", zh: "Loading..." })}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}>
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-semibold" style={{ color: "var(--th-text-heading)" }}>
          {t({ en: "Project Context (CLAUDE.md)", de: "Projektkontext (CLAUDE.md)", ko: "프로젝트 컨텍스트 (CLAUDE.md)", ja: "プロジェクトコンテキスト (CLAUDE.md)", zh: "Project Context (CLAUDE.md)" })}
        </h4>
        <div className="flex gap-2">
          {!exists && (
            <button
              onClick={handleInit}
              disabled={initializing}
              className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
            >
              {initializing
                ? t({ en: "Analyzing...", de: "Analysiere...", ko: "분석 중...", ja: "分析中...", zh: "Analyzing..." })
                : t({ en: "Init from Repo", de: "Aus Repo initialisieren", ko: "Repo에서 초기화", ja: "Repoから初期化", zh: "Init from Repo" })}
            </button>
          )}
          {dirty && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="rounded-md bg-green-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-green-500 disabled:opacity-50"
            >
              {saving
                ? t({ en: "Saving...", de: "Speichere...", ko: "저장 중...", ja: "保存中...", zh: "Saving..." })
                : t({ en: "Save", de: "Speichern", ko: "저장", ja: "保存", zh: "Save" })}
            </button>
          )}
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex gap-1 mb-3 overflow-x-auto">
        {SECTION_KEYS.map((key) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
              activeTab === key
                ? "bg-[var(--th-accent)] text-white"
                : "text-[var(--th-text-secondary)] hover:bg-[var(--th-bg-hover)]"
            }`}
          >
            {SECTION_LABELS[key][locale] ?? SECTION_LABELS[key].en}
          </button>
        ))}
      </div>

      {/* Active section editor */}
      <div>
        <textarea
          value={sections[activeTab]}
          onChange={(e) => handleSectionChange(activeTab, e.target.value)}
          rows={8}
          className="w-full resize-none rounded-lg border px-3 py-2 font-mono text-xs outline-none focus:border-blue-500"
          style={{
            borderColor: "var(--th-border)",
            background: "var(--th-input-bg)",
            color: "var(--th-text-primary)",
          }}
        />
        <div className="mt-1 flex justify-between text-[10px]" style={{ color: "var(--th-text-muted)" }}>
          <span>
            {sections[activeTab].length} / {charLimits[activeTab] ?? "?"} chars
          </span>
          {sections[activeTab].length > (charLimits[activeTab] ?? Infinity) && (
            <span className="text-amber-500">
              {t({ en: "Over limit — will be truncated on save", de: "Über Limit — wird beim Speichern gekürzt", ko: "한도 초과 — 저장 시 잘림", ja: "上限超過 — 保存時に切り捨て", zh: "Over limit" })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/project-manager/ProjectContextEditor.tsx
git commit -m "feat(ui): add ProjectContextEditor component with tabbed section editor"
```

---

### Task 9: Project File Browser Component

**Files:**
- Create: `src/components/project-manager/ProjectFileBrowser.tsx`

- [ ] **Step 1: Create the component**

Create `src/components/project-manager/ProjectFileBrowser.tsx`:

```tsx
import { useCallback, useEffect, useState } from "react";
import { browseProjectPath, getProjectFileContent } from "../../api/organization-projects";
import { useI18n } from "../../i18n";

interface Props {
  projectPath: string;
  projectId: string;
}

interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

export default function ProjectFileBrowser({ projectPath, projectId }: Props) {
  const { t } = useI18n();
  const [currentPath, setCurrentPath] = useState(projectPath);
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileViewPath, setFileViewPath] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const loadDir = useCallback(async (dirPath: string) => {
    setLoading(true);
    setFileContent(null);
    setFileViewPath(null);
    try {
      const data = await browseProjectPath(dirPath);
      setEntries(
        (data.entries ?? [])
          .filter((e: DirEntry) => !e.name.startsWith("."))
          .sort((a: DirEntry, b: DirEntry) => {
            if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
            return a.name.localeCompare(b.name);
          }),
      );
      setCurrentPath(dirPath);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDir(projectPath);
  }, [projectPath, loadDir]);

  const handleClickEntry = async (entry: DirEntry) => {
    if (entry.is_dir) {
      loadDir(entry.path);
    } else {
      // Read file content
      setFileLoading(true);
      try {
        const relativePath = entry.path.replace(projectPath + "/", "").replace(projectPath, "");
        const data = await getProjectFileContent(projectId, relativePath || entry.name);
        setFileContent(data.content);
        setFileViewPath(entry.name);
      } catch {
        setFileContent("(unable to read file)");
        setFileViewPath(entry.name);
      } finally {
        setFileLoading(false);
      }
    }
  };

  const goUp = () => {
    const parent = currentPath.replace(/\/[^/]+$/, "");
    if (parent && parent.length >= projectPath.length) {
      loadDir(parent);
    }
  };

  const relativeCurrent = currentPath.replace(projectPath, "") || "/";

  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}>
      <h4 className="text-sm font-semibold mb-2" style={{ color: "var(--th-text-heading)" }}>
        {t({ en: "Project Files", de: "Projektdateien", ko: "프로젝트 파일", ja: "プロジェクトファイル", zh: "Project Files" })}
      </h4>

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-2">
        {currentPath !== projectPath && (
          <button
            onClick={goUp}
            className="rounded px-1.5 py-0.5 text-xs hover:bg-[var(--th-bg-hover)]"
            style={{ color: "var(--th-text-secondary)" }}
          >
            ..
          </button>
        )}
        <span className="text-[10px] truncate" style={{ color: "var(--th-text-muted)" }}>
          {relativeCurrent}
        </span>
      </div>

      {loading ? (
        <p className="text-xs" style={{ color: "var(--th-text-muted)" }}>
          {t({ en: "Loading...", de: "Laden...", ko: "로딩...", ja: "読み込み中...", zh: "Loading..." })}
        </p>
      ) : fileContent !== null ? (
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium" style={{ color: "var(--th-text-primary)" }}>
              {fileViewPath}
            </span>
            <button
              onClick={() => {
                setFileContent(null);
                setFileViewPath(null);
              }}
              className="rounded px-2 py-0.5 text-[10px] hover:bg-[var(--th-bg-hover)]"
              style={{ color: "var(--th-text-secondary)" }}
            >
              {t({ en: "Back", de: "Zurück", ko: "뒤로", ja: "戻る", zh: "Back" })}
            </button>
          </div>
          <pre
            className="max-h-64 overflow-auto rounded-lg border p-2 font-mono text-[11px]"
            style={{
              borderColor: "var(--th-border)",
              background: "var(--th-bg-base)",
              color: "var(--th-text-primary)",
            }}
          >
            {fileLoading ? "Loading..." : fileContent}
          </pre>
        </div>
      ) : (
        <div className="max-h-64 overflow-auto space-y-0.5">
          {entries.length === 0 && (
            <p className="text-xs" style={{ color: "var(--th-text-muted)" }}>
              {t({ en: "Empty directory", de: "Leeres Verzeichnis", ko: "빈 디렉토리", ja: "空のディレクトリ", zh: "Empty" })}
            </p>
          )}
          {entries.map((entry) => (
            <button
              key={entry.path}
              onClick={() => handleClickEntry(entry)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition hover:bg-[var(--th-bg-hover)]"
              style={{ color: "var(--th-text-primary)" }}
            >
              <span className="w-4 text-center" style={{ color: "var(--th-text-muted)" }}>
                {entry.is_dir ? "📁" : "📄"}
              </span>
              <span className="truncate">{entry.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/project-manager/ProjectFileBrowser.tsx
git commit -m "feat(ui): add ProjectFileBrowser component with file viewing"
```

---

### Task 10: Integrate Editor + File Browser into Projects Tab

**Files:**
- Modify: `src/components/project-manager/ProjectInsightsPanel.tsx`
- Modify: `src/components/project-manager/ProjectEditorPanel.tsx:341-358`

- [ ] **Step 1: Add components to ProjectInsightsPanel**

In `src/components/project-manager/ProjectInsightsPanel.tsx`, add imports at the top:

```typescript
import ProjectContextEditor from "./ProjectContextEditor";
import ProjectFileBrowser from "./ProjectFileBrowser";
```

Then find the project info card (lines 86-153). After the closing `</div>` of the project info card (line 153), add:

```tsx
      {/* Project Context Editor */}
      {selectedProject && !isCreating && (
        <ProjectContextEditor
          projectId={selectedProject.id}
          projectName={selectedProject.name}
          projectPath={selectedProject.project_path}
        />
      )}

      {/* Project File Browser */}
      {selectedProject && !isCreating && (
        <ProjectFileBrowser
          projectId={selectedProject.id}
          projectPath={selectedProject.project_path}
        />
      )}
```

- [ ] **Step 2: Simplify Core Goal in ProjectEditorPanel**

In `src/components/project-manager/ProjectEditorPanel.tsx`, find the Core Goal textarea (lines 341-358). Replace the textarea with a simpler text showing it's managed in the context editor:

```tsx
<label className="block text-xs" style={{ color: "var(--th-text-secondary)" }}>
  {t({ ko: "프로젝트 설명", en: "Project Description", ja: "プロジェクト説明", zh: "Project Description", de: "Projektbeschreibung" })}
  <textarea
    rows={3}
    value={coreGoal}
    onChange={(e) => { setCoreGoal(e.target.value); setFormFeedback(null); }}
    disabled={!isCreating && !editingProjectId}
    placeholder={t({ en: "Brief project description (detailed context managed in CLAUDE.md editor)", de: "Kurze Projektbeschreibung (Details im CLAUDE.md Editor)", ko: "간단한 프로젝트 설명 (상세 컨텍스트는 CLAUDE.md 에디터에서 관리)", ja: "簡単なプロジェクト説明（詳細はCLAUDE.mdエディタで管理）", zh: "Brief description (details in CLAUDE.md editor)" })}
    className="mt-1 w-full resize-none rounded-lg border px-3 py-2 text-sm outline-none focus:border-blue-500"
    style={{
      borderColor: "var(--th-border)",
      background: "var(--th-input-bg)",
      color: "var(--th-text-primary)",
    }}
  />
</label>
```

- [ ] **Step 3: Verify it compiles**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add src/components/project-manager/ProjectInsightsPanel.tsx src/components/project-manager/ProjectEditorPanel.tsx
git commit -m "feat(ui): integrate context editor and file browser into Projects tab"
```

---

### Task 11: Integration Verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm test 2>&1 | tail -20`
Expected: all tests pass

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit 2>&1 | head -10`
Expected: no errors

- [ ] **Step 3: Run lint**

Run: `pnpm lint 2>&1 | tail -10`
Expected: 0 errors

- [ ] **Step 4: Verify API manually**

```bash
# In the running container:
curl -s http://localhost:8790/api/projects | head -5  # verify projects list works
```

- [ ] **Step 5: Final commit if fixes needed**

```bash
git add -A
git commit -m "fix: integration fixes for project context system"
```
