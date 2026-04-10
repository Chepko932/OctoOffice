import type { Express } from "express";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import {
  parseClaudeMd,
  writeClaudeMd,
  SECTION_CHAR_LIMITS,
  SECTION_KEYS,
  type ClaudeMdSections,
} from "../../../workflow/core/claude-md-parser.ts";

interface RegisterProjectContextRoutesOptions {
  app: Express;
  db: DatabaseSync;
}

interface ProjectRow {
  id: string;
  name: string;
  project_path: string;
  core_goal: string | null;
}

/**
 * Detect tech stack by inspecting common project files.
 */
function detectTechStack(projectPath: string): string[] {
  const stack: string[] = [];
  try {
    const pkgPath = path.join(projectPath, "package.json");
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      const sv = (v: unknown) =>
        String(v ?? "")
          .replace(/[\n\r]/g, "")
          .slice(0, 20);
      if (allDeps.react) stack.push(`React ${sv(allDeps.react)}`);
      if (allDeps.next) stack.push(`Next.js ${sv(allDeps.next)}`);
      if (allDeps.vue) stack.push(`Vue ${sv(allDeps.vue)}`);
      if (allDeps.svelte) stack.push("Svelte");
      if (allDeps.express) stack.push("Express");
      if (allDeps.fastify) stack.push("Fastify");
      if (allDeps.typescript) stack.push("TypeScript");
      if (allDeps.tailwindcss) stack.push("Tailwind CSS");
      if (allDeps.vite) stack.push("Vite");
      const runtime = pkg.engines?.node ? `Node.js ${sv(pkg.engines.node)}` : "Node.js";
      if (!stack.some((s) => s.startsWith("Node"))) stack.unshift(runtime);
    }
  } catch {
    /* ignore */
  }
  try {
    if (fs.existsSync(path.join(projectPath, "requirements.txt"))) stack.push("Python");
  } catch {
    /* ignore */
  }
  try {
    if (fs.existsSync(path.join(projectPath, "go.mod"))) stack.push("Go");
  } catch {
    /* ignore */
  }
  try {
    if (fs.existsSync(path.join(projectPath, "Cargo.toml"))) stack.push("Rust");
  } catch {
    /* ignore */
  }
  return stack;
}

/**
 * Get notable files/directories in a project.
 */
function getKeyFiles(projectPath: string): string[] {
  const keyPatterns = [
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "vite.config.js",
    "next.config.js",
    "next.config.ts",
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".env.example",
    "Makefile",
  ];
  const result: string[] = [];
  for (const p of keyPatterns) {
    try {
      if (fs.existsSync(path.join(projectPath, p))) {
        result.push(p);
      }
    } catch {
      /* ignore */
    }
  }
  return result;
}

export function registerProjectContextRoutes({ app, db }: RegisterProjectContextRoutesOptions): void {
  // ---------- GET /api/projects/:id/context ----------
  app.get("/api/projects/:id/context", (req, res) => {
    const id = String(req.params.id);
    const project = db.prepare("SELECT id, name, project_path, core_goal FROM projects WHERE id = ?").get(id) as
      | ProjectRow
      | undefined;
    if (!project) return res.status(404).json({ ok: false, error: "not_found" });

    const claudeMdPath = path.join(project.project_path, "CLAUDE.md");
    let raw = "";
    let exists = false;

    try {
      raw = fs.readFileSync(claudeMdPath, "utf8");
      exists = true;
    } catch {
      // CLAUDE.md does not exist
    }

    if (exists) {
      const parsed = parseClaudeMd(raw);
      const charCounts: Record<string, number> = {};
      for (const key of SECTION_KEYS) {
        charCounts[key] = parsed.sections[key].length;
      }
      return res.json({
        raw: parsed.raw,
        sections: parsed.sections,
        charLimits: SECTION_CHAR_LIMITS,
        charCounts,
        exists: true,
      });
    }

    // No CLAUDE.md — return empty sections with core_goal fallback
    const emptySections: ClaudeMdSections = {
      overview: project.core_goal ?? "",
      architecture: "",
      conventions: "",
      decisions: "",
      status: "",
    };
    const charCounts: Record<string, number> = {};
    for (const key of SECTION_KEYS) {
      charCounts[key] = emptySections[key].length;
    }
    return res.json({
      raw: "",
      sections: emptySections,
      charLimits: SECTION_CHAR_LIMITS,
      charCounts,
      exists: false,
    });
  });

  // ---------- PUT /api/projects/:id/context ----------
  app.put("/api/projects/:id/context", (req, res) => {
    const id = String(req.params.id);
    const project = db.prepare("SELECT id, name, project_path, core_goal FROM projects WHERE id = ?").get(id) as
      | ProjectRow
      | undefined;
    if (!project) return res.status(404).json({ ok: false, error: "not_found" });

    const body = (req.body ?? {}) as { title?: string; sections?: ClaudeMdSections };
    if (!body.sections) return res.status(400).json({ ok: false, error: "sections_required" });

    const title = typeof body.title === "string" ? body.title.trim() : project.name;
    const assembled = writeClaudeMd(title, body.sections);

    try {
      fs.writeFileSync(path.join(project.project_path, "CLAUDE.md"), assembled, "utf8");
    } catch (err) {
      console.error("[projects] write_failed:", err);
      return res.status(500).json({ ok: false, error: "write_failed" });
    }

    // Backward compat: update core_goal from overview
    const overviewSlice = (body.sections.overview ?? "").slice(0, 1000);
    if (overviewSlice) {
      db.prepare("UPDATE projects SET core_goal = ? WHERE id = ?").run(
        overviewSlice as SQLInputValue,
        id as SQLInputValue,
      );
    }

    return res.json({ ok: true });
  });

  // ---------- POST /api/projects/:id/init-context ----------
  app.post("/api/projects/:id/init-context", (req, res) => {
    const id = String(req.params.id);
    const project = db.prepare("SELECT id, name, project_path, core_goal FROM projects WHERE id = ?").get(id) as
      | ProjectRow
      | undefined;
    if (!project) return res.status(404).json({ ok: false, error: "not_found" });

    const projectPath = project.project_path;

    // Gather analysis
    const techStack = detectTechStack(projectPath);
    const keyFiles = getKeyFiles(projectPath);

    // Read README if present
    let readmeSnippet = "";
    for (const name of ["README.md", "readme.md", "README.rst"]) {
      try {
        const content = fs.readFileSync(path.join(projectPath, name), "utf8");
        readmeSnippet = content.slice(0, 3000);
        break;
      } catch {
        /* not found */
      }
    }

    // Build architecture section from analysis
    const archParts: string[] = [];
    if (techStack.length) archParts.push(`**Tech stack:** ${techStack.join(", ")}`);
    if (keyFiles.length) archParts.push(`**Key files:** ${keyFiles.join(", ")}`);
    if (readmeSnippet) {
      const trimmed = readmeSnippet.split("\n").slice(0, 30).join("\n");
      archParts.push(`**From README:**\n${trimmed}`);
    }

    const sections: ClaudeMdSections = {
      overview: project.core_goal ?? project.name,
      architecture: archParts.join("\n\n") || "No architecture info detected.",
      conventions: "<!-- Add project conventions here -->",
      decisions: "",
      status: "Project context initialized.",
    };

    const title = project.name;
    const raw = writeClaudeMd(title, sections);

    try {
      fs.writeFileSync(path.join(projectPath, "CLAUDE.md"), raw, "utf8");
    } catch (err) {
      console.error("[projects] write_failed:", err);
      return res.status(500).json({ ok: false, error: "write_failed" });
    }

    return res.json({ sections, raw });
  });

  // ---------- GET /api/projects/:id/file-content ----------
  app.get("/api/projects/:id/file-content", (req, res) => {
    const id = String(req.params.id);
    const project = db.prepare("SELECT id, name, project_path FROM projects WHERE id = ?").get(id) as
      | Pick<ProjectRow, "id" | "name" | "project_path">
      | undefined;
    if (!project) return res.status(404).json({ ok: false, error: "not_found" });

    const relativePath = typeof req.query.path === "string" ? req.query.path : "";
    if (!relativePath) return res.status(400).json({ ok: false, error: "path_required" });

    // Resolve and guard against traversal
    const resolved = path.resolve(project.project_path, relativePath);
    if (!resolved.startsWith(project.project_path + path.sep) && resolved !== project.project_path) {
      return res.status(403).json({ ok: false, error: "path_traversal" });
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolved);
    } catch {
      return res.status(404).json({ ok: false, error: "file_not_found" });
    }

    const MAX_SIZE = 500 * 1024; // 500KB
    if (stat.size > MAX_SIZE) {
      return res.status(413).json({ ok: false, error: "file_too_large", size: stat.size, max: MAX_SIZE });
    }

    try {
      const content = fs.readFileSync(resolved, "utf8");
      return res.json({ content, path: relativePath, size: stat.size });
    } catch (err) {
      console.error("[projects] read_failed:", err);
      return res.status(500).json({ ok: false, error: "read_failed" });
    }
  });
}
