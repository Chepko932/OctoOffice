# Decision Panel File Browser

**Date:** 2026-04-01
**Status:** Approved
**Scope:** Embed a live file browser into the Decision Inbox panel so users can inspect agent work results during the review phase.

## Problem

When a task completes and enters review, the Decision Panel shows only "Planning consolidation complete" with cherry-pick options. The user cannot see what the agent actually did — no file changes, no output summary, no way to browse the project directory. The "Vollständigen Bericht lesen" button only expands the planning consolidation text, not the actual work. The "View Report" button is missing entirely for `project_review_ready` items because `task_id` is always `null`.

## Solution

1. A new backend API endpoint for browsing task project directories with git status overlay.
2. A frontend File Browser component (split tree + viewer) embedded in the Decision Panel.
3. Fix `task_id` population for `project_review_ready` decision items.

---

## 1. Backend: File Browse API

### Endpoint

`GET /api/tasks/:taskId/browse`

### Query Parameters

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `path` | string | `/` | Relative path within the project directory |
| `content` | boolean | `false` | If `true`, return file content instead of directory listing |

### Directory Response

```json
{
  "ok": true,
  "basePath": "/home/user/workspaces/nefesh-stress",
  "branchName": "feature/nefesh-123",
  "relativePath": "src/",
  "entries": [
    { "name": "config.ts", "type": "file", "size": 2340, "gitStatus": "modified" },
    { "name": "utils", "type": "directory", "gitStatus": null },
    { "name": "stress.test.ts", "type": "file", "size": 890, "gitStatus": "added" }
  ]
}
```

Entries are sorted: directories first (alphabetical), then files (alphabetical).

### File Content Response

```json
{
  "ok": true,
  "relativePath": "src/config.ts",
  "content": "import { loadEnv }...",
  "size": 2340,
  "gitStatus": "modified",
  "language": "typescript"
}
```

### Path Resolution

The endpoint resolves the browsable root directory in this order:

1. **Worktree path** — if the task has an active worktree in the `taskWorktrees` Map, use `worktreePath`
2. **`task.project_path`** — the configured project path from the tasks table
3. **404** — if neither exists, return `{ ok: false, error: "no_project_path" }`

### Security

- Path traversal prevention: resolve the full path and verify it starts with the resolved root. Reject any request where the resolved path escapes the project directory (e.g. `../`).
- File content size limit: 500KB. Larger files return `{ ok: false, error: "file_too_large" }`.
- Binary/media files: the browse endpoint returns metadata + `streamUrl` instead of inline content. Only text-type files return inline `content`. Media files are served via the separate stream endpoint.

### Git Status

Run `git status --porcelain` on the project directory (or worktree) once per request, parse the output to build a map of `relativePath → status`. Status values: `"modified"`, `"added"`, `"deleted"`, `"renamed"`, `"untracked"`. For directory entries, propagate status if any child has a status (so a folder containing a modified file shows as having changes).

### Language / Type Detection

Map file extension to type and language for the frontend:

| Extension | `type` | `language` | `mimeType` |
|-----------|--------|-----------|------------|
| `.ts`, `.tsx` | `text` | `typescript` | `text/plain` |
| `.js`, `.jsx` | `text` | `javascript` | `text/plain` |
| `.json` | `text` | `json` | `text/plain` |
| `.md`, `.mdx` | `markdown` | `markdown` | `text/plain` |
| `.css` | `text` | `css` | `text/plain` |
| `.yaml`, `.yml` | `text` | `yaml` | `text/plain` |
| `.html` | `text` | `html` | `text/plain` |
| `.py` | `text` | `python` | `text/plain` |
| `.png` | `image` | — | `image/png` |
| `.jpg`, `.jpeg` | `image` | — | `image/jpeg` |
| `.gif` | `image` | — | `image/gif` |
| `.svg` | `image` | — | `image/svg+xml` |
| `.webp` | `image` | — | `image/webp` |
| `.mp4` | `video` | — | `video/mp4` |
| `.webm` | `video` | — | `video/webm` |
| `.mov` | `video` | — | `video/quicktime` |
| `.mp3` | `audio` | — | `audio/mpeg` |
| `.wav` | `audio` | — | `audio/wav` |
| `.ogg` | `audio` | — | `audio/ogg` |
| `.pdf` | `pdf` | — | `application/pdf` |
| other | `binary` | — | `application/octet-stream` |

The `type` field drives which viewer mode the frontend uses. The `mimeType` is used for the stream endpoint's `Content-Type` header.

### Stream Endpoint

`GET /api/tasks/:taskId/browse/stream?path=`

Serves raw file content with correct `Content-Type` and `Content-Length` headers. Same path-security rules as the browse endpoint. Supports HTTP range requests (`Accept-Ranges: bytes`) for video/audio seeking. Registered in the same route file as the browse endpoint.

### File Location

New file: `server/modules/routes/ops/task-browse.ts`

Register in the existing route registration flow alongside other ops routes.

---

## 2. Frontend: File Browser Component

### Component Structure

```
src/components/decision-inbox/
├── TaskFileBrowser.tsx      — main wrapper (header + split view + quick links)
├── FileTree.tsx             — recursive collapsible tree with lazy loading
└── FileViewer.tsx           — file content display with line numbers
```

API client: `src/api/task-browse.ts` — exports `browseTaskDirectory(taskId, path)` and `browseTaskFile(taskId, path)`.

### TaskFileBrowser Layout

```
┌─ Arbeitsergebnis ──────────────────────────────────────┐
│ 🤖 Alex Kim (claude)  ·  🌿 feature/nefesh-123       │
│ 📂 ~/workspaces/nefesh-stress                          │
│                                                         │
│ ┌─ File Tree ──────────┬─ File Viewer ────────────────┐│
│ │ 📂 src/              │ src/config.ts (modified)      ││
│ │   📄 config.ts  ●M   │ ─────────────────────────── ││
│ │   📂 utils/          │  1  import { loadEnv }...     ││
│ │ 📂 tests/            │  2  export const config = {   ││
│ │   📄 stress.test ●A  │  3    env: loadEnv(),         ││
│ │   📂 fixtures/       │  ...                          ││
│ │     📄 load.json ●A  │                               ││
│ │ 📄 package.json  ●M  │                               ││
│ └──────────────────────┴───────────────────────────────┘│
│                                                         │
│ [Diff anzeigen]  [Terminal-Log]                         │
└─────────────────────────────────────────────────────────┘
```

### Behavior

- **Collapsed by default.** Shows a summary line: "4 Dateien geändert, 2 neu". Click to expand.
- **Split view:** Tree ~35% width, Viewer ~65% width.
- **Lazy loading:** Each folder fetches its contents on expand via `browseTaskDirectory(taskId, relativePath)`.
- **File selection:** Click a file in the tree → loads content via `browseTaskFile(taskId, relativePath)` → displays in FileViewer.
- **Max height:** 400px with overflow scroll on both panes.
- **Git status markers** in the tree:
  - `●M` emerald/green — modified
  - `●A` blue — added
  - `●D` red — deleted
  - `●R` amber — renamed
  - `●U` gray — untracked
  - Directories with changed children show a subtle dot indicator.

### FileViewer (Media-Aware)

The FileViewer detects the file type and renders the appropriate viewer. Header always shows filename, git status, and file size.

**Render modes by file type:**

| File Type | Extensions | Render Mode |
|-----------|-----------|-------------|
| Code/Text | `.ts`, `.tsx`, `.js`, `.jsx`, `.json`, `.css`, `.yaml`, `.yml`, `.html`, `.py`, `.sh`, `.sql`, `.env`, `.txt` | Monospace text with line numbers (JetBrains Mono). Max 500 lines, "File truncated" indicator if longer. |
| Markdown | `.md`, `.mdx` | Rendered as formatted text (reuse existing `MessageContent` component or a lightweight markdown renderer). Toggle button to switch to raw source view. |
| Images | `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.webp`, `.ico` | Inline image preview, scaled to fit the viewer pane. Click to view full size in a lightbox overlay. |
| Video | `.mp4`, `.webm`, `.mov` | Native `<video>` player with controls (play/pause, seek, volume, fullscreen). Poster frame auto-generated from first frame. |
| Audio | `.mp3`, `.wav`, `.ogg`, `.m4a` | Native `<audio>` player with controls. Shows waveform-style progress bar. |
| PDF | `.pdf` | Embedded `<iframe>` or `<object>` viewer. Fallback: download link. |
| Binary/Unknown | everything else | File info card (name, size, type) with download link. No content preview. |

**Media file serving:**

For media files (images, video, audio, PDF), the browse API returns a streaming URL instead of inline content:

```json
{
  "ok": true,
  "relativePath": "output/final-video.mp4",
  "type": "video",
  "mimeType": "video/mp4",
  "size": 52428800,
  "streamUrl": "/api/tasks/:taskId/browse/stream?path=output/final-video.mp4",
  "gitStatus": "added"
}
```

New endpoint `GET /api/tasks/:taskId/browse/stream?path=` serves the raw file with correct `Content-Type` headers. This allows the browser's native `<video>`, `<img>`, and `<audio>` elements to load directly. Same path security rules as the browse endpoint (no traversal, project-path scoped). Supports range requests for video seeking.

**File size limits by type:**

| Type | Max size for inline/streaming |
|------|-------------------------------|
| Text/Code | 500KB (inline content) |
| Markdown | 500KB (inline content) |
| Images | 20MB (stream) |
| Video | 2GB (stream) |
| Audio | 100MB (stream) |
| PDF | 50MB (stream) |

Files exceeding these limits show a size warning + download link only.

**File tree icons:**

The tree uses type-appropriate icons alongside git status markers:
- Code files: `📄`
- Images: `🖼️`
- Video: `🎬`
- Audio: `🔊`
- Markdown: `📝`
- Other: `📄`

### Quick Links

Below the split view, two buttons:
- **"Diff anzeigen"** — opens the existing `DiffModal` for this task (reuse `getTaskDiff` API)
- **"Terminal-Log"** — opens the existing terminal view / log for this task

These use the existing infrastructure — no new implementation needed.

### Theming

Follow existing app theme variables:
- Backgrounds: `var(--th-bg-secondary)`, `var(--th-card-bg)`
- Borders: `var(--th-border)`
- Text: `var(--th-text-primary)`, `var(--th-text-secondary)`
- Accent for active file: `var(--accent)`
- Git status colors use the same palette as elsewhere in the app (emerald for success/modified, blue for added, red for deleted)

---

## 3. Fix: task_id for project_review_ready Items

### Current Problem

In `server/modules/routes/ops/messages/decision-inbox/project-timeout-items.ts`, lines 279 and 329, `project_review_ready` items always set `task_id: null`. This means the "View Report" button in `DecisionInboxModal.tsx:359` never renders for these items.

### Fix

When building `project_review_ready` items:
- **Single review task in project:** Set `task_id` to that task's ID directly.
- **Multiple review tasks:** Set `task_id` to the most recently updated review task. The user can navigate to other tasks via the Projects tab.

This also enables the File Browser to resolve the project path from the task.

Additionally: for the File Browser, we can fall back to `project_path` from the project itself (via `project_id`) if no single task_id is available. The browse API accepts a taskId but the component can also receive a `projectPath` prop directly.

---

## 4. Decision Panel Integration

### Where

In `DecisionInboxModal.tsx`, between the `requestContent` block (lines 392–436) and the options section (line 438+).

### Rendering Condition

Show `<TaskFileBrowser>` when the decision item has:
- A `taskId` (resolved per fix above), OR
- A `projectPath` (available on `project_review_ready` and `review_round_pick` items via the item's metadata)

If neither is available, the File Browser is not rendered — the Decision Panel looks the same as today.

### Props

```typescript
interface TaskFileBrowserProps {
  taskId: string | null;
  projectPath: string | null;
  branchName?: string | null;
  agentName?: string;
  providerName?: string;
  uiLanguage: UiLanguage;
  onOpenDiff?: (taskId: string) => void;
  onOpenTerminal?: (taskId: string) => void;
}
```

### Data Flow

1. Decision Panel renders `<TaskFileBrowser taskId={item.taskId} projectPath={item.projectPath} ... />`
2. On expand, TaskFileBrowser calls `browseTaskDirectory(taskId, "/")` to get root listing + branch info + git status
3. User clicks folders → lazy loads children
4. User clicks file → loads content in viewer
5. Quick links delegate to existing DiffModal / Terminal handlers passed via props

---

## 5. Scope Boundaries

### In scope

- Browse API endpoint with git status overlay
- Stream endpoint for media files (images, video, audio, PDF) with range request support
- File Browser component (Tree + Viewer, split view)
- Media-aware FileViewer (code, markdown, images, video, audio, PDF, binary)
- Git status markers on files and directories
- Type-appropriate file tree icons
- Integration in Decision Panel
- Fix `task_id` for `project_review_ready` items
- Quick links to existing Diff Modal and Terminal Log
- "View Report" button now visible for project review items

### Out of scope

- File editing from the browser
- Syntax highlighting with external library (monospace + line numbers only for code)
- File browser in other views (Projects Tab, TaskBoard) — future iteration
- Inline diff view per file (existing Diff Modal handles this)
- Search within files
- File browser for non-review decision items (timeout, agent_request)
- Video thumbnail generation (use browser's native poster frame)
- Audio waveform visualization (use native `<audio>` controls)
