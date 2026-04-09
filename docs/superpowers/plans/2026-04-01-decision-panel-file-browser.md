# Decision Panel File Browser — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Embed a live, media-aware file browser into the Decision Inbox panel so users can inspect agent work results during the review phase.

**Architecture:** New backend browse + stream endpoints serve directory listings, file content, and media files with git status overlay. A new frontend `TaskFileBrowser` component (split tree + viewer) is inserted into the existing `DecisionInboxModal`. The FileViewer renders different content types (code, markdown, images, video, audio, PDF) based on file extension.

**Tech Stack:** Express (backend routes), Node.js `fs`/`path`/`child_process` (file system + git), React (frontend components), native HTML5 `<video>`/`<audio>`/`<img>` elements (media playback).

**Spec:** `docs/superpowers/specs/2026-04-01-decision-panel-file-browser-design.md`

---

### Task 1: Backend — Browse API Endpoint

**Files:**
- Create: `server/modules/routes/ops/task-browse.ts`
- Modify: `server/modules/routes/ops.ts:1-24` (add import + registration)

- [ ] **Step 1: Create the browse route file with directory listing**

```typescript
// server/modules/routes/ops/task-browse.ts
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import type { RuntimeContext } from "../../../types/runtime-context.ts";
import { logger } from "../../../observability/logger.ts";

const log = logger.child({ module: "task-browse" });

interface DirEntry {
  name: string;
  type: "file" | "directory";
  size: number;
  gitStatus: string | null;
}

interface FileTypeInfo {
  type: "text" | "markdown" | "image" | "video" | "audio" | "pdf" | "binary";
  language: string | null;
  mimeType: string;
}

const EXT_MAP: Record<string, FileTypeInfo> = {
  ".ts": { type: "text", language: "typescript", mimeType: "text/plain" },
  ".tsx": { type: "text", language: "typescript", mimeType: "text/plain" },
  ".js": { type: "text", language: "javascript", mimeType: "text/plain" },
  ".jsx": { type: "text", language: "javascript", mimeType: "text/plain" },
  ".json": { type: "text", language: "json", mimeType: "text/plain" },
  ".css": { type: "text", language: "css", mimeType: "text/plain" },
  ".yaml": { type: "text", language: "yaml", mimeType: "text/plain" },
  ".yml": { type: "text", language: "yaml", mimeType: "text/plain" },
  ".html": { type: "text", language: "html", mimeType: "text/plain" },
  ".py": { type: "text", language: "python", mimeType: "text/plain" },
  ".sh": { type: "text", language: "shell", mimeType: "text/plain" },
  ".sql": { type: "text", language: "sql", mimeType: "text/plain" },
  ".env": { type: "text", language: "text", mimeType: "text/plain" },
  ".txt": { type: "text", language: "text", mimeType: "text/plain" },
  ".md": { type: "markdown", language: "markdown", mimeType: "text/plain" },
  ".mdx": { type: "markdown", language: "markdown", mimeType: "text/plain" },
  ".png": { type: "image", language: null, mimeType: "image/png" },
  ".jpg": { type: "image", language: null, mimeType: "image/jpeg" },
  ".jpeg": { type: "image", language: null, mimeType: "image/jpeg" },
  ".gif": { type: "image", language: null, mimeType: "image/gif" },
  ".svg": { type: "image", language: null, mimeType: "image/svg+xml" },
  ".webp": { type: "image", language: null, mimeType: "image/webp" },
  ".ico": { type: "image", language: null, mimeType: "image/x-icon" },
  ".mp4": { type: "video", language: null, mimeType: "video/mp4" },
  ".webm": { type: "video", language: null, mimeType: "video/webm" },
  ".mov": { type: "video", language: null, mimeType: "video/quicktime" },
  ".mp3": { type: "audio", language: null, mimeType: "audio/mpeg" },
  ".wav": { type: "audio", language: null, mimeType: "audio/wav" },
  ".ogg": { type: "audio", language: null, mimeType: "audio/ogg" },
  ".m4a": { type: "audio", language: null, mimeType: "audio/mp4" },
  ".pdf": { type: "pdf", language: null, mimeType: "application/pdf" },
};

function getFileTypeInfo(filePath: string): FileTypeInfo {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_MAP[ext] ?? { type: "binary", language: null, mimeType: "application/octet-stream" };
}

const MAX_TEXT_SIZE = 500 * 1024; // 500KB
const MAX_STREAM_SIZES: Record<string, number> = {
  image: 20 * 1024 * 1024,
  video: 2 * 1024 * 1024 * 1024,
  audio: 100 * 1024 * 1024,
  pdf: 50 * 1024 * 1024,
};

function parseGitStatus(projectRoot: string): Map<string, string> {
  const statusMap = new Map<string, string>();
  try {
    const raw = execSync("git status --porcelain", {
      cwd: projectRoot,
      encoding: "utf8",
      timeout: 5000,
    });
    for (const line of raw.split("\n")) {
      if (!line || line.length < 4) continue;
      const code = line.slice(0, 2).trim();
      const filePath = line.slice(3).trim();
      if (!filePath) continue;
      let status: string;
      if (code === "??" || code === "A" || code.includes("A")) status = "added";
      else if (code === "D" || code.includes("D")) status = "deleted";
      else if (code === "R" || code.includes("R")) status = "renamed";
      else if (code === "M" || code.includes("M")) status = "modified";
      else status = "untracked";
      statusMap.set(filePath, status);
    }
  } catch {
    // git not available or not a repo — return empty map
  }
  return statusMap;
}

function getGitBranch(projectRoot: string): string | null {
  try {
    return execSync("git rev-parse --abbrev-ref HEAD", {
      cwd: projectRoot,
      encoding: "utf8",
      timeout: 3000,
    }).trim() || null;
  } catch {
    return null;
  }
}

function resolveProjectRoot(
  taskId: string,
  db: RuntimeContext["db"],
  taskWorktrees: RuntimeContext["taskWorktrees"],
): string | null {
  const wtInfo = taskWorktrees.get(taskId);
  if (wtInfo?.worktreePath) return wtInfo.worktreePath;
  const task = db.prepare("SELECT project_path FROM tasks WHERE id = ?").get(taskId) as
    | { project_path: string | null }
    | undefined;
  return task?.project_path || null;
}

function isPathSafe(root: string, requestedPath: string): string | null {
  const resolved = path.resolve(root, requestedPath);
  if (!resolved.startsWith(root)) return null;
  return resolved;
}

function dirHasGitChanges(dirRelative: string, gitMap: Map<string, string>): boolean {
  const prefix = dirRelative.endsWith("/") ? dirRelative : `${dirRelative}/`;
  for (const key of gitMap.keys()) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

export function registerTaskBrowseRoutes(ctx: RuntimeContext): void {
  const { app, db, taskWorktrees } = ctx;

  // Directory listing / file metadata
  app.get("/api/tasks/:taskId/browse", (req, res) => {
    const { taskId } = req.params;
    const relativePath = String(req.query.path ?? "/").replace(/^\/+/, "");
    const wantContent = req.query.content === "true";

    const projectRoot = resolveProjectRoot(taskId, db, taskWorktrees);
    if (!projectRoot) {
      return res.status(404).json({ ok: false, error: "no_project_path" });
    }

    const fullPath = isPathSafe(projectRoot, relativePath);
    if (!fullPath) {
      return res.status(400).json({ ok: false, error: "invalid_path" });
    }

    try {
      const stat = fs.statSync(fullPath);
      const gitMap = parseGitStatus(projectRoot);
      const branchName = getGitBranch(projectRoot);

      if (stat.isDirectory()) {
        const entries: DirEntry[] = [];
        const dirents = fs.readdirSync(fullPath, { withFileTypes: true });
        for (const dirent of dirents) {
          if (dirent.name.startsWith(".")) continue; // skip hidden files
          const entryRelative = relativePath ? `${relativePath}/${dirent.name}` : dirent.name;
          const isDir = dirent.isDirectory();
          let size = 0;
          if (!isDir) {
            try {
              size = fs.statSync(path.join(fullPath, dirent.name)).size;
            } catch { /* ignore */ }
          }
          const gitStatus = isDir
            ? (dirHasGitChanges(entryRelative, gitMap) ? "has_changes" : null)
            : (gitMap.get(entryRelative) ?? null);
          entries.push({
            name: dirent.name,
            type: isDir ? "directory" : "file",
            size,
            gitStatus,
          });
        }
        // Sort: directories first (alphabetical), then files (alphabetical)
        entries.sort((a, b) => {
          if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
        return res.json({
          ok: true,
          basePath: projectRoot,
          branchName,
          relativePath: relativePath || "/",
          entries,
        });
      }

      // File
      const typeInfo = getFileTypeInfo(fullPath);
      const fileRelative = relativePath;

      if (wantContent && (typeInfo.type === "text" || typeInfo.type === "markdown")) {
        if (stat.size > MAX_TEXT_SIZE) {
          return res.json({
            ok: true,
            relativePath: fileRelative,
            type: typeInfo.type,
            language: typeInfo.language,
            mimeType: typeInfo.mimeType,
            size: stat.size,
            gitStatus: gitMap.get(fileRelative) ?? null,
            content: null,
            error: "file_too_large",
          });
        }
        const content = fs.readFileSync(fullPath, "utf8");
        return res.json({
          ok: true,
          relativePath: fileRelative,
          type: typeInfo.type,
          language: typeInfo.language,
          mimeType: typeInfo.mimeType,
          size: stat.size,
          gitStatus: gitMap.get(fileRelative) ?? null,
          content,
        });
      }

      // Metadata only (for media files, or when content not requested)
      const maxStream = MAX_STREAM_SIZES[typeInfo.type] ?? MAX_TEXT_SIZE;
      return res.json({
        ok: true,
        relativePath: fileRelative,
        type: typeInfo.type,
        language: typeInfo.language,
        mimeType: typeInfo.mimeType,
        size: stat.size,
        gitStatus: gitMap.get(fileRelative) ?? null,
        streamUrl: stat.size <= maxStream
          ? `/api/tasks/${taskId}/browse/stream?path=${encodeURIComponent(fileRelative)}`
          : null,
        ...(wantContent && (typeInfo.type === "text" || typeInfo.type === "markdown")
          ? {}
          : { content: undefined }),
      });
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
      log.error({ err }, "browse error");
      return res.status(500).json({ ok: false, error: "browse_failed" });
    }
  });

  // Stream endpoint for media files
  app.get("/api/tasks/:taskId/browse/stream", (req, res) => {
    const { taskId } = req.params;
    const relativePath = String(req.query.path ?? "");

    const projectRoot = resolveProjectRoot(taskId, db, taskWorktrees);
    if (!projectRoot) return res.status(404).json({ ok: false, error: "no_project_path" });

    const fullPath = isPathSafe(projectRoot, relativePath);
    if (!fullPath) return res.status(400).json({ ok: false, error: "invalid_path" });

    try {
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) return res.status(400).json({ ok: false, error: "is_directory" });

      const typeInfo = getFileTypeInfo(fullPath);
      const maxSize = MAX_STREAM_SIZES[typeInfo.type] ?? MAX_TEXT_SIZE;
      if (stat.size > maxSize) {
        return res.status(413).json({ ok: false, error: "file_too_large" });
      }

      // Range request support for video/audio seeking
      const range = req.headers.range;
      if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        const chunkSize = end - start + 1;
        const stream = fs.createReadStream(fullPath, { start, end });
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": chunkSize,
          "Content-Type": typeInfo.mimeType,
        });
        stream.pipe(res);
      } else {
        res.writeHead(200, {
          "Content-Length": stat.size,
          "Content-Type": typeInfo.mimeType,
          "Accept-Ranges": "bytes",
        });
        fs.createReadStream(fullPath).pipe(res);
      }
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return res.status(404).json({ ok: false, error: "not_found" });
      }
      log.error({ err }, "stream error");
      return res.status(500).json({ ok: false, error: "stream_failed" });
    }
  });
}
```

- [ ] **Step 2: Register the route in ops.ts**

In `server/modules/routes/ops.ts`, add the import at line 23 (after the last existing import):

```typescript
import { registerTaskBrowseRoutes } from "./ops/task-browse.ts";
```

And add the registration call at line 106 (after `registerObservabilityRoutes`):

```typescript
registerTaskBrowseRoutes(__ctx);
```

- [ ] **Step 3: Manual test — verify endpoint works**

Start dev server with `pnpm dev`, then:

```bash
# Find a task with a project_path
curl -s http://localhost:8790/api/tasks | jq '.tasks[0].id, .tasks[0].project_path'

# Test directory listing (replace TASK_ID)
curl -s "http://localhost:8790/api/tasks/TASK_ID/browse?path=/" | jq '.entries[:3]'

# Test file content
curl -s "http://localhost:8790/api/tasks/TASK_ID/browse?path=package.json&content=true" | jq '.type, .language, .size'
```

Expected: JSON responses with `ok: true`, entries array for directories, content string for files.

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/ops/task-browse.ts server/modules/routes/ops.ts
git commit -m "feat: add task file browse + stream API endpoints

New endpoints for browsing task project directories with git status
overlay and streaming media files with range request support."
```

---

### Task 2: Frontend — API Client

**Files:**
- Create: `src/api/task-browse.ts`

- [ ] **Step 1: Create the API client module**

```typescript
// src/api/task-browse.ts
import { request } from "./core";

export interface BrowseEntry {
  name: string;
  type: "file" | "directory";
  size: number;
  gitStatus: "modified" | "added" | "deleted" | "renamed" | "untracked" | "has_changes" | null;
}

export interface BrowseDirResult {
  ok: boolean;
  basePath: string;
  branchName: string | null;
  relativePath: string;
  entries: BrowseEntry[];
  error?: string;
}

export interface BrowseFileResult {
  ok: boolean;
  relativePath: string;
  type: "text" | "markdown" | "image" | "video" | "audio" | "pdf" | "binary";
  language: string | null;
  mimeType: string;
  size: number;
  gitStatus: string | null;
  content?: string | null;
  streamUrl?: string | null;
  error?: string;
}

export async function browseTaskDirectory(taskId: string, relativePath = "/"): Promise<BrowseDirResult> {
  return request<BrowseDirResult>(`/api/tasks/${taskId}/browse?path=${encodeURIComponent(relativePath)}`);
}

export async function browseTaskFile(taskId: string, relativePath: string): Promise<BrowseFileResult> {
  return request<BrowseFileResult>(
    `/api/tasks/${taskId}/browse?path=${encodeURIComponent(relativePath)}&content=true`,
  );
}

export function getStreamUrl(taskId: string, relativePath: string): string {
  return `/api/tasks/${taskId}/browse/stream?path=${encodeURIComponent(relativePath)}`;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/api/task-browse.ts
git commit -m "feat: add task browse API client functions"
```

---

### Task 3: Frontend — FileTree Component

**Files:**
- Create: `src/components/decision-inbox/FileTree.tsx`

- [ ] **Step 1: Create the recursive file tree component**

```typescript
// src/components/decision-inbox/FileTree.tsx
import { useState, useCallback } from "react";
import type { BrowseEntry } from "../../api/task-browse";
import { browseTaskDirectory } from "../../api/task-browse";

interface FileTreeProps {
  taskId: string;
  initialEntries: BrowseEntry[];
  basePath: string;
  selectedFile: string | null;
  onSelectFile: (relativePath: string) => void;
}

interface TreeNodeProps {
  taskId: string;
  entry: BrowseEntry;
  parentPath: string;
  selectedFile: string | null;
  onSelectFile: (relativePath: string) => void;
}

function gitStatusBadge(status: BrowseEntry["gitStatus"]): JSX.Element | null {
  if (!status) return null;
  const map: Record<string, { label: string; color: string }> = {
    modified: { label: "M", color: "var(--accent)" },
    added: { label: "A", color: "#60a5fa" },
    deleted: { label: "D", color: "#f87171" },
    renamed: { label: "R", color: "#fbbf24" },
    untracked: { label: "U", color: "#9ca3af" },
    has_changes: { label: "●", color: "var(--accent)" },
  };
  const info = map[status];
  if (!info) return null;
  return (
    <span
      className="ml-auto shrink-0 text-[9px] font-bold"
      style={{ color: info.color }}
    >
      {info.label}
    </span>
  );
}

function fileIcon(entry: BrowseEntry): string {
  if (entry.type === "directory") return "📂";
  const ext = entry.name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "svg", "webp", "ico"].includes(ext)) return "🖼️";
  if (["mp4", "webm", "mov"].includes(ext)) return "🎬";
  if (["mp3", "wav", "ogg", "m4a"].includes(ext)) return "🔊";
  if (["md", "mdx"].includes(ext)) return "📝";
  return "📄";
}

function TreeNode({ taskId, entry, parentPath, selectedFile, onSelectFile }: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<BrowseEntry[] | null>(null);
  const [loading, setLoading] = useState(false);

  const fullPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;

  const toggleExpand = useCallback(async () => {
    if (entry.type !== "directory") return;
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (!children) {
      setLoading(true);
      try {
        const result = await browseTaskDirectory(taskId, fullPath);
        setChildren(result.ok ? result.entries : []);
      } catch {
        setChildren([]);
      } finally {
        setLoading(false);
      }
    }
    setExpanded(true);
  }, [taskId, fullPath, expanded, children, entry.type]);

  const handleClick = () => {
    if (entry.type === "directory") {
      void toggleExpand();
    } else {
      onSelectFile(fullPath);
    }
  };

  const isSelected = entry.type === "file" && selectedFile === fullPath;

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        className="flex w-full items-center gap-1.5 rounded px-1.5 py-0.5 text-left text-[11px] transition hover:opacity-80"
        style={{
          background: isSelected ? "var(--accent-dim)" : "transparent",
          color: isSelected ? "var(--accent)" : "var(--th-text-primary)",
        }}
      >
        {entry.type === "directory" && (
          <span className="w-3 shrink-0 text-center text-[9px]" style={{ color: "var(--th-text-muted)" }}>
            {loading ? "…" : expanded ? "▼" : "▶"}
          </span>
        )}
        {entry.type === "file" && <span className="w-3 shrink-0" />}
        <span className="shrink-0">{fileIcon(entry)}</span>
        <span className="truncate">{entry.name}</span>
        {gitStatusBadge(entry.gitStatus)}
      </button>
      {expanded && children && (
        <div className="ml-3 border-l" style={{ borderColor: "var(--th-border)" }}>
          {children.map((child) => (
            <TreeNode
              key={child.name}
              taskId={taskId}
              entry={child}
              parentPath={fullPath}
              selectedFile={selectedFile}
              onSelectFile={onSelectFile}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function FileTree({ taskId, initialEntries, basePath, selectedFile, onSelectFile }: FileTreeProps) {
  return (
    <div className="overflow-y-auto" style={{ maxHeight: "360px" }}>
      {initialEntries.map((entry) => (
        <TreeNode
          key={entry.name}
          taskId={taskId}
          entry={entry}
          parentPath={basePath}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/decision-inbox/FileTree.tsx
git commit -m "feat: add FileTree component with lazy loading and git status markers"
```

---

### Task 4: Frontend — FileViewer Component (Media-Aware)

**Files:**
- Create: `src/components/decision-inbox/FileViewer.tsx`

- [ ] **Step 1: Create the media-aware file viewer component**

```typescript
// src/components/decision-inbox/FileViewer.tsx
import { useState } from "react";
import type { BrowseFileResult } from "../../api/task-browse";
import { getStreamUrl } from "../../api/task-browse";
import MessageContent from "../MessageContent";
import { pickLang } from "../../i18n";
import type { UiLanguage } from "../../i18n";

interface FileViewerProps {
  taskId: string;
  file: BrowseFileResult | null;
  loading: boolean;
  uiLanguage: UiLanguage;
}

const MAX_DISPLAY_LINES = 500;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function TextViewer({ content, language }: { content: string; language: string | null }) {
  const lines = content.split("\n");
  const truncated = lines.length > MAX_DISPLAY_LINES;
  const displayLines = truncated ? lines.slice(0, MAX_DISPLAY_LINES) : lines;

  return (
    <div className="overflow-auto" style={{ maxHeight: "340px" }}>
      <table className="w-full border-collapse text-[11px]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
        <tbody>
          {displayLines.map((line, i) => (
            <tr key={i} className="hover:opacity-80">
              <td
                className="select-none pr-3 text-right"
                style={{
                  color: "var(--th-text-muted)",
                  minWidth: "2.5rem",
                  userSelect: "none",
                }}
              >
                {i + 1}
              </td>
              <td className="whitespace-pre" style={{ color: "var(--th-text-primary)" }}>
                {line || " "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {truncated && (
        <div
          className="border-t px-3 py-1.5 text-center text-[10px]"
          style={{ borderColor: "var(--th-border)", color: "var(--th-text-muted)" }}
        >
          File truncated — showing first {MAX_DISPLAY_LINES} of {lines.length} lines
        </div>
      )}
    </div>
  );
}

function MarkdownViewer({ content, uiLanguage }: { content: string; uiLanguage: UiLanguage }) {
  const [showRaw, setShowRaw] = useState(false);
  const t = (text: { ko: string; en: string; de?: string }) => pickLang(uiLanguage, text);

  return (
    <div>
      <div className="flex justify-end px-2 py-1">
        <button
          type="button"
          onClick={() => setShowRaw(!showRaw)}
          className="rounded px-2 py-0.5 text-[10px] font-medium transition hover:opacity-80"
          style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
        >
          {showRaw
            ? t({ ko: "미리보기", en: "Preview", de: "Vorschau" })
            : t({ ko: "소스 보기", en: "View Source", de: "Quelltext" })}
        </button>
      </div>
      <div className="overflow-auto px-3 pb-2" style={{ maxHeight: "320px" }}>
        {showRaw ? (
          <pre
            className="whitespace-pre-wrap text-[11px]"
            style={{ fontFamily: "'JetBrains Mono', monospace", color: "var(--th-text-primary)" }}
          >
            {content}
          </pre>
        ) : (
          <div className="prose-sm text-[12px]" style={{ color: "var(--th-text-primary)" }}>
            <MessageContent content={content} />
          </div>
        )}
      </div>
    </div>
  );
}

function ImageViewer({ streamUrl }: { streamUrl: string }) {
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-center overflow-auto p-3" style={{ maxHeight: "340px" }}>
        <img
          src={streamUrl}
          alt=""
          className="max-h-80 max-w-full cursor-pointer rounded object-contain"
          style={{ imageRendering: "auto" }}
          onClick={() => setFullscreen(true)}
        />
      </div>
      {fullscreen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80"
          onClick={() => setFullscreen(false)}
        >
          <img src={streamUrl} alt="" className="max-h-[90vh] max-w-[90vw] rounded object-contain" />
        </div>
      )}
    </>
  );
}

function VideoViewer({ streamUrl, mimeType }: { streamUrl: string; mimeType: string }) {
  return (
    <div className="flex items-center justify-center p-3" style={{ maxHeight: "340px" }}>
      <video controls className="max-h-72 max-w-full rounded" preload="metadata">
        <source src={streamUrl} type={mimeType} />
      </video>
    </div>
  );
}

function AudioViewer({ streamUrl, mimeType }: { streamUrl: string; mimeType: string }) {
  return (
    <div className="flex items-center justify-center p-4">
      <audio controls className="w-full max-w-md" preload="metadata">
        <source src={streamUrl} type={mimeType} />
      </audio>
    </div>
  );
}

function PdfViewer({ streamUrl }: { streamUrl: string }) {
  return (
    <div className="overflow-hidden rounded" style={{ height: "340px" }}>
      <iframe src={streamUrl} className="h-full w-full border-0" title="PDF preview" />
    </div>
  );
}

function BinaryViewer({
  file,
  uiLanguage,
}: {
  file: BrowseFileResult;
  uiLanguage: UiLanguage;
}) {
  const t = (text: { ko: string; en: string; de?: string }) => pickLang(uiLanguage, text);
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-6" style={{ color: "var(--th-text-secondary)" }}>
      <span className="text-3xl">📦</span>
      <span className="text-xs">{file.relativePath}</span>
      <span className="text-[10px]">{formatSize(file.size)}</span>
      {file.streamUrl && (
        <a
          href={file.streamUrl}
          download
          className="mt-1 rounded px-3 py-1 text-[11px] font-medium transition hover:opacity-80"
          style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
        >
          {t({ ko: "다운로드", en: "Download", de: "Herunterladen" })}
        </a>
      )}
    </div>
  );
}

export default function FileViewer({ taskId, file, loading, uiLanguage }: FileViewerProps) {
  const t = (text: { ko: string; en: string; de?: string }) => pickLang(uiLanguage, text);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-6" style={{ color: "var(--th-text-muted)" }}>
        <span className="text-xs">{t({ ko: "로딩 중...", en: "Loading...", de: "Laden..." })}</span>
      </div>
    );
  }

  if (!file) {
    return (
      <div className="flex h-full items-center justify-center p-6" style={{ color: "var(--th-text-muted)" }}>
        <span className="text-xs">
          {t({
            ko: "파일을 선택하세요",
            en: "Select a file to preview",
            de: "Datei auswählen",
          })}
        </span>
      </div>
    );
  }

  const streamUrl = file.streamUrl ? file.streamUrl : getStreamUrl(taskId, file.relativePath);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex items-center gap-2 border-b px-2.5 py-1.5"
        style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}
      >
        <span className="truncate text-[11px] font-medium" style={{ color: "var(--th-text-primary)" }}>
          {file.relativePath}
        </span>
        {file.gitStatus && (
          <span
            className="shrink-0 text-[9px] font-bold"
            style={{
              color: file.gitStatus === "added" ? "#60a5fa"
                : file.gitStatus === "deleted" ? "#f87171"
                : "var(--accent)",
            }}
          >
            {file.gitStatus}
          </span>
        )}
        <span className="ml-auto shrink-0 text-[10px]" style={{ color: "var(--th-text-muted)" }}>
          {formatSize(file.size)}
        </span>
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1">
        {file.error === "file_too_large" && (
          <BinaryViewer file={file} uiLanguage={uiLanguage} />
        )}
        {!file.error && file.type === "text" && file.content != null && (
          <TextViewer content={file.content} language={file.language} />
        )}
        {!file.error && file.type === "markdown" && file.content != null && (
          <MarkdownViewer content={file.content} uiLanguage={uiLanguage} />
        )}
        {!file.error && file.type === "image" && (
          <ImageViewer streamUrl={streamUrl} />
        )}
        {!file.error && file.type === "video" && (
          <VideoViewer streamUrl={streamUrl} mimeType={file.mimeType} />
        )}
        {!file.error && file.type === "audio" && (
          <AudioViewer streamUrl={streamUrl} mimeType={file.mimeType} />
        )}
        {!file.error && file.type === "pdf" && (
          <PdfViewer streamUrl={streamUrl} />
        )}
        {!file.error && file.type === "binary" && (
          <BinaryViewer file={file} uiLanguage={uiLanguage} />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/decision-inbox/FileViewer.tsx
git commit -m "feat: add media-aware FileViewer (code, markdown, image, video, audio, PDF)"
```

---

### Task 5: Frontend — TaskFileBrowser Wrapper Component

**Files:**
- Create: `src/components/decision-inbox/TaskFileBrowser.tsx`

- [ ] **Step 1: Create the main wrapper that combines FileTree + FileViewer**

```typescript
// src/components/decision-inbox/TaskFileBrowser.tsx
import { useState, useEffect, useCallback } from "react";
import type { BrowseEntry, BrowseDirResult, BrowseFileResult } from "../../api/task-browse";
import { browseTaskDirectory, browseTaskFile } from "../../api/task-browse";
import FileTree from "./FileTree";
import FileViewer from "./FileViewer";
import { pickLang } from "../../i18n";
import type { UiLanguage } from "../../i18n";

interface TaskFileBrowserProps {
  taskId: string;
  uiLanguage: UiLanguage;
  agentName?: string;
  onOpenDiff?: (taskId: string) => void;
  onOpenTerminal?: (taskId: string) => void;
}

function countChanges(entries: BrowseEntry[]): { modified: number; added: number } {
  let modified = 0;
  let added = 0;
  for (const e of entries) {
    if (e.gitStatus === "modified") modified++;
    else if (e.gitStatus === "added" || e.gitStatus === "untracked") added++;
  }
  return { modified, added };
}

export default function TaskFileBrowser({
  taskId,
  uiLanguage,
  agentName,
  onOpenDiff,
  onOpenTerminal,
}: TaskFileBrowserProps) {
  const t = (text: { ko: string; en: string; de?: string }) => pickLang(uiLanguage, text);
  const [expanded, setExpanded] = useState(false);
  const [rootData, setRootData] = useState<BrowseDirResult | null>(null);
  const [rootLoading, setRootLoading] = useState(false);
  const [rootError, setRootError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileData, setFileData] = useState<BrowseFileResult | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const loadRoot = useCallback(async () => {
    setRootLoading(true);
    setRootError(null);
    try {
      const data = await browseTaskDirectory(taskId, "/");
      if (!data.ok) {
        setRootError(data.error ?? "unknown");
        return;
      }
      setRootData(data);
    } catch {
      setRootError("fetch_failed");
    } finally {
      setRootLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (expanded && !rootData && !rootLoading) {
      void loadRoot();
    }
  }, [expanded, rootData, rootLoading, loadRoot]);

  const handleSelectFile = useCallback(
    async (relativePath: string) => {
      setSelectedFile(relativePath);
      setFileLoading(true);
      try {
        const data = await browseTaskFile(taskId, relativePath);
        setFileData(data.ok ? data : null);
      } catch {
        setFileData(null);
      } finally {
        setFileLoading(false);
      }
    },
    [taskId],
  );

  // Collapsed header with summary
  const summaryLabel = rootData
    ? (() => {
        const { modified, added } = countChanges(rootData.entries);
        const parts: string[] = [];
        if (modified > 0) parts.push(`${modified} ${t({ ko: "수정", en: "modified", de: "geändert" })}`);
        if (added > 0) parts.push(`${added} ${t({ ko: "추가", en: "added", de: "neu" })}`);
        return parts.length > 0 ? parts.join(", ") : t({ ko: "변경 없음", en: "no changes", de: "keine Änderungen" });
      })()
    : null;

  return (
    <div
      className="mt-2 overflow-hidden rounded-lg border"
      style={{ borderColor: "var(--th-border)", background: "var(--th-bg-secondary)" }}
    >
      {/* Collapsed header bar */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition hover:opacity-80"
        style={{ background: "var(--th-card-bg)" }}
      >
        <span className="text-[10px]" style={{ color: "var(--th-text-muted)" }}>
          {expanded ? "▼" : "▶"}
        </span>
        <span className="text-[11px] font-medium" style={{ color: "var(--th-text-primary)" }}>
          {t({ ko: "작업 결과", en: "Work Result", de: "Arbeitsergebnis" })}
        </span>
        {agentName && (
          <span className="text-[10px]" style={{ color: "var(--th-text-secondary)" }}>
            — {agentName}
          </span>
        )}
        {rootData?.branchName && (
          <span className="text-[10px]" style={{ color: "var(--accent)" }}>
            🌿 {rootData.branchName}
          </span>
        )}
        {summaryLabel && (
          <span className="ml-auto text-[10px]" style={{ color: "var(--th-text-muted)" }}>
            {summaryLabel}
          </span>
        )}
      </button>

      {/* Expanded body */}
      {expanded && (
        <div>
          {rootLoading && (
            <div className="px-3 py-4 text-center text-[11px]" style={{ color: "var(--th-text-muted)" }}>
              {t({ ko: "로딩 중...", en: "Loading...", de: "Laden..." })}
            </div>
          )}
          {rootError && (
            <div className="px-3 py-4 text-center text-[11px]" style={{ color: "var(--th-text-muted)" }}>
              {rootError === "no_project_path"
                ? t({ ko: "프로젝트 경로 없음", en: "No project path", de: "Kein Projektpfad" })
                : t({ ko: "파일 로드 실패", en: "Failed to load files", de: "Dateien konnten nicht geladen werden" })}
            </div>
          )}
          {rootData && !rootLoading && (
            <>
              {/* Project path */}
              <div
                className="border-t px-2.5 py-1"
                style={{ borderColor: "var(--th-border)", color: "var(--th-text-muted)" }}
              >
                <span className="text-[10px]">📂 {rootData.basePath}</span>
              </div>
              {/* Split view */}
              <div
                className="flex border-t"
                style={{ borderColor: "var(--th-border)", height: "400px" }}
              >
                {/* Tree pane */}
                <div
                  className="shrink-0 overflow-y-auto border-r p-1"
                  style={{ width: "35%", borderColor: "var(--th-border)" }}
                >
                  <FileTree
                    taskId={taskId}
                    initialEntries={rootData.entries}
                    basePath=""
                    selectedFile={selectedFile}
                    onSelectFile={handleSelectFile}
                  />
                </div>
                {/* Viewer pane */}
                <div className="min-w-0 flex-1">
                  <FileViewer
                    taskId={taskId}
                    file={fileData}
                    loading={fileLoading}
                    uiLanguage={uiLanguage}
                  />
                </div>
              </div>
            </>
          )}

          {/* Quick links */}
          <div
            className="flex items-center gap-2 border-t px-2.5 py-1.5"
            style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}
          >
            {onOpenDiff && (
              <button
                type="button"
                onClick={() => onOpenDiff(taskId)}
                className="rounded px-2 py-0.5 text-[10px] font-medium transition hover:opacity-80"
                style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
              >
                {t({ ko: "Diff 보기", en: "View Diff", de: "Diff anzeigen" })}
              </button>
            )}
            {onOpenTerminal && (
              <button
                type="button"
                onClick={() => onOpenTerminal(taskId)}
                className="rounded px-2 py-0.5 text-[10px] font-medium transition hover:opacity-80"
                style={{
                  background: "var(--th-bg-surface-hover)",
                  color: "var(--th-text-secondary)",
                }}
              >
                {t({ ko: "터미널 로그", en: "Terminal Log", de: "Terminal-Log" })}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/decision-inbox/TaskFileBrowser.tsx
git commit -m "feat: add TaskFileBrowser wrapper with collapsible split view"
```

---

### Task 6: Fix task_id for project_review_ready Items

**Files:**
- Modify: `server/modules/routes/ops/messages/decision-inbox/project-timeout-items.ts:267-283,317-332`

- [ ] **Step 1: Add task_id resolution for project_review_ready items**

In `project-timeout-items.ts`, find the first `task_id: null` block (around line 279, inside the collecting fallback path). The `reviewTaskChoices` array is already available at this point (populated at line 149). Replace the null with the most recent review task:

```typescript
// Replace at line 279 (collecting path):
        task_id: reviewTaskChoices.length > 0 ? reviewTaskChoices[reviewTaskChoices.length - 1].id : null,
        task_title: reviewTaskChoices.length > 0 ? reviewTaskChoices[reviewTaskChoices.length - 1].title : null,
```

Find the second `task_id: null` block (around line 329, inside the main ready path). Apply the same fix:

```typescript
// Replace at line 329 (ready path):
        task_id: reviewTaskChoices.length > 0 ? reviewTaskChoices[reviewTaskChoices.length - 1].id : null,
        task_title: reviewTaskChoices.length > 0 ? reviewTaskChoices[reviewTaskChoices.length - 1].title : null,
```

- [ ] **Step 2: Verify the types allow task_id to be a string**

Check the `ProjectReviewDecisionItem` type in `types.ts`. The `task_id` field should already allow `string | null`. If it's typed as `null` only, update it to `string | null`.

- [ ] **Step 3: Commit**

```bash
git add server/modules/routes/ops/messages/decision-inbox/project-timeout-items.ts
git commit -m "fix: populate task_id for project_review_ready decision items

Previously always null, preventing View Report button and File Browser
from rendering. Now uses the most recently updated review task."
```

---

### Task 7: Integrate TaskFileBrowser into DecisionInboxModal

**Files:**
- Modify: `src/components/DecisionInboxModal.tsx:1-8,436-438`
- Modify: `src/components/chat/decision-inbox-modal.meta.ts` (if props need updating)

- [ ] **Step 1: Add imports to DecisionInboxModal.tsx**

At the top of the file (after the existing imports around line 6), add:

```typescript
import TaskFileBrowser from "./decision-inbox/TaskFileBrowser";
```

- [ ] **Step 2: Add callback props to the component interface**

The `DecisionInboxModalProps` interface is in `decision-inbox-modal.meta.ts`. Add two new optional props:

```typescript
  onOpenDiff?: (taskId: string) => void;
  onOpenTerminal?: (taskId: string) => void;
```

Destructure them in `DecisionInboxModal` alongside existing props.

- [ ] **Step 3: Insert TaskFileBrowser between content and options**

In `DecisionInboxModal.tsx`, after the content block closing `</div>` at line 436 and before the options `<div>` at line 438, insert:

```typescript
                  {/* File Browser */}
                  {item.taskId && (
                    <TaskFileBrowser
                      taskId={item.taskId}
                      uiLanguage={uiLanguage}
                      agentName={item.agentName}
                      onOpenDiff={onOpenDiff}
                      onOpenTerminal={onOpenTerminal}
                    />
                  )}
```

- [ ] **Step 4: Wire up the callbacks in AppOverlays.tsx and App.tsx**

In `AppOverlays.tsx`, add the new props to the `DecisionInboxModal` usage:

```typescript
          onOpenDiff={(taskId) => {
            // Open existing DiffModal — set state that triggers DiffModal render
            // This depends on existing DiffModal state management in the parent
          }}
          onOpenTerminal={(taskId) => {
            // Open terminal view for the task
          }}
```

The exact wiring depends on how `DiffModal` and terminal are triggered in the parent `App.tsx`. `DiffModal` is currently triggered per-TaskCard via local `showDiff` state. For the Decision Panel, add a new top-level `diffTaskId` state in `App.tsx`:

In `App.tsx`, add state:
```typescript
const [diffTaskId, setDiffTaskId] = useState<string | null>(null);
```

Pass to AppOverlays:
```typescript
onOpenDecisionDiff={(taskId) => setDiffTaskId(taskId)}
onOpenDecisionTerminal={(taskId) => {
  // Find the task and open terminal panel
  setTaskPanel({ taskId, tab: "terminal" });
}}
```

Render DiffModal at root level:
```typescript
{diffTaskId && <DiffModal taskId={diffTaskId} onClose={() => setDiffTaskId(null)} />}
```

Import `DiffModal` in `App.tsx`:
```typescript
import DiffModal from "./components/taskboard/DiffModal";
```

- [ ] **Step 5: Commit**

```bash
git add src/components/DecisionInboxModal.tsx src/components/chat/decision-inbox-modal.meta.ts src/app/AppOverlays.tsx src/App.tsx
git commit -m "feat: integrate TaskFileBrowser into Decision Panel

File browser appears between the content summary and action options
when a decision item has a task_id. Quick links wire to existing
DiffModal and terminal panel."
```

---

### Task 8: End-to-End Verification

**Files:** None (testing only)

- [ ] **Step 1: Type check**

```bash
pnpm exec tsc --noEmit
```

Expected: No errors.

- [ ] **Step 2: Lint check**

```bash
pnpm lint
```

Expected: No errors (may need `pnpm lint:fix` for formatting).

- [ ] **Step 3: Format**

```bash
pnpm format
```

- [ ] **Step 4: Build check**

```bash
pnpm build
```

Expected: Clean build with no errors.

- [ ] **Step 5: Manual E2E test**

1. Start dev server: `pnpm dev`
2. Create or find a task that has completed and is in review status
3. Open the Decision Inbox (Entscheidungen tab)
4. Verify: "Arbeitsergebnis" / "Work Result" collapsed block appears below the content
5. Click to expand — verify the file tree loads with git status markers
6. Click a `.ts` file — verify monospace code display with line numbers
7. Click a `.md` file — verify rendered markdown with toggle to source
8. If available: click an image file — verify inline preview with lightbox on click
9. If available: click a video file — verify `<video>` player with controls
10. Click "Diff anzeigen" — verify DiffModal opens
11. Click "Terminal-Log" — verify terminal panel opens
12. Verify the "Bericht öffnen" / "View Report" button now appears for project review items

- [ ] **Step 6: Final commit with formatting**

```bash
pnpm format
git add -A
git commit -m "chore: format and verify Decision Panel File Browser"
```
