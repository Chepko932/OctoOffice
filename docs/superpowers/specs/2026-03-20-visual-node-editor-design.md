# Visual Node Editor for Workflow Packs

> A ComfyUI-inspired visual graph editor for creating, editing, and monitoring OctoOffice workflow packs — directly in the browser.

## Summary

This design adds a visual node editor to OctoOffice that replaces the text-based DAG display with a full interactive graph canvas. Users can visualize existing packs as node graphs, monitor running task execution in real-time, edit pack structure by drag-and-drop, and create new community packs entirely in the browser — without touching YAML.

The editor is built as a modular set of React components powered by React Flow (xyflow), integrated into the TaskBoard as a resizable split-view. It follows the Empire UI theme (glassmorphism, dark mode, empire palette).

## Motivation

- The current pack visualization is a text-based ASCII chain (`phase1 → phase2 → …`) that cannot show fan-out, conditionals, or data flow
- Creating community packs requires hand-writing YAML and guidance markdown — a high barrier for non-technical users
- Running tasks have no visual representation of pipeline progress — users see a flat subtask list without understanding phase dependencies
- The pack.yaml format was explicitly designed for a future visual editor (Stage 2 in the platform architecture spec)

## Use Cases

Three modes, built incrementally:

1. **Visualizer** — Render any pack.yaml as an interactive node graph with auto-layout
2. **Execution Monitor** — Overlay live task status on the graph (pending → in_progress → done/skipped)
3. **Pack Editor + Builder** — Full visual editing of pack structure, ports, and guidance

## Approach

**Modular Architecture** — Three independent modules (GraphCanvas, PropertyPanel, PreviewPanel) communicate through shared state via React Context + useReducer. Each module can be developed and tested independently.

**Library Choice: React Flow (xyflow v12)** — The de-facto standard for React node editors. Provides custom nodes, edges, handles (ports), drag-to-connect, zoom/pan, minimap, and background grid out of the box. MIT licensed, 20k+ GitHub stars, actively maintained.

Alternatives considered:
- Pixi.js (already installed): Too low-level — months of work for basic editor functionality, poor React integration
- D3.js + SVG: Good for visualization, but no editor framework; D3 + React DOM control conflicts are a known pain point

**Incremental Stages** — Four stages, each independently deployable with standalone value.

---

## 1. Component Structure

```
src/components/pack-editor/
├── PackEditorProvider.tsx      # Shared state (Context + useReducer)
├── GraphCanvas.tsx             # React Flow wrapper — nodes, edges, drag-to-connect
├── PropertyPanel.tsx           # Right sidebar — node properties, guidance editor
├── PreviewPanel.tsx            # YAML preview + validation status
├── ExecutionOverlay.tsx        # Live status overlay for Execution Monitor
├── nodes/                      # Custom React Flow node types
│   ├── PhaseNode.tsx           # Standard phase node
│   ├── FanOutGroup.tsx         # Grouped stack node (collapsible)
│   └── GateNode.tsx            # User-approval gate visual badge
├── edges/                      # Custom edge types
│   └── ArtifactEdge.tsx        # Typed connection (markdown/json/image/...)
├── panels/                     # Property panel sub-views
│   ├── PhaseProperties.tsx     # Phase config form (department, capability, gate, skip_when)
│   ├── InputOutputPorts.tsx    # Port editor (add/remove/configure)
│   ├── GuidanceEditor.tsx      # Full Markdown editor with template vars + i18n tabs
│   └── FanOutConfig.tsx        # Fan-out configuration (count_from expression)
└── hooks/
    ├── usePackEditorState.ts   # Reducer + actions (add/remove/connect nodes)
    ├── usePackSerializer.ts    # Graph state → pack.yaml serialization
    ├── usePackDeserializer.ts  # pack.yaml → Graph state (load existing packs)
    └── useExecutionSync.ts     # WebSocket subscription for live task status
```

## 2. State Model

The `usePackEditorState` reducer manages:

```typescript
interface PackEditorState {
  // Pack definition (maps to pack.yaml)
  packMeta: { key: string; name: Record<string, string>; version: string; schema_version: 1; description: Record<string, string>; icon?: string };
  inputSchema: { required: PackInputField[]; optional: PackInputField[] };
  phases: Phase[];                           // from pack-schema.ts Zod types
  costProfile?: CostProfile;
  qaRules?: QaRules;
  staff?: Staff;
  ui?: PackUiDefinition;

  // Editor-only state (not serialized to YAML)
  positions: Map<string, { x: number; y: number }>;  // node positions on canvas
  selectedNodeId: string | null;
  mode: "visualizer" | "monitor" | "editor" | "builder";
  dirty: boolean;
  validationErrors: ValidationError[];

  // Execution monitor state
  executionState?: {
    taskId: string;
    phaseStatus: Map<string, SubtaskStatus>;  // phaseId → status
    fanOutInstances: Map<string, { total: number; done: number }>;
  };
}
```

**Actions:**
- `LOAD_PACK` — Deserialize pack.yaml into state
- `ADD_PHASE` / `REMOVE_PHASE` — Add/remove nodes
- `UPDATE_PHASE` — Edit phase properties
- `CONNECT_PORTS` — Create input reference (edge)
- `DISCONNECT_PORTS` — Remove input reference
- `MOVE_NODE` — Update position
- `SELECT_NODE` — Set selected node
- `SET_MODE` — Switch between visualizer/monitor/editor/builder
- `SET_EXECUTION_STATE` — Update from WebSocket events
- `VALIDATE` — Run Zod + graph validation, populate errors

## 3. Node Design

### Standard Phase Node (PhaseNode.tsx)

Empire-themed glassmorphism nodes:

- **Header**: Phase icon + phase ID (monospace) + department badge (colored pill)
- **Body**: Property tags (gate, capability), then INPUTS section with colored dots + reference paths, then OUTPUTS section with colored dots + type labels
- **Ports**: React Flow Handles on left (inputs) and right (outputs), colored by output type:
  - `json` → purple (#a78bfa)
  - `markdown` → cyan (#22d3ee)
  - `image` → green (#34d399)
  - `video` → amber (#f59e0b)
  - `audio` → pink (#f472b6)
  - `document` → blue (#60a5fa)

### Fan-out Group (FanOutGroup.tsx)

Grouped stack visualization:
- Dashed amber border container with `fan-out: ×N` label
- Stacked node cards (3 layers, offset) representing template instances
- "Expand" toggle to show individual instances (Execution Monitor mode)
- In editor mode: single node with fan_out configuration in PropertyPanel

### Execution States

Nodes change appearance based on subtask status:
- **pending**: Dimmed (opacity 0.6), gray border
- **in_progress**: Full opacity, indigo border, pulsing glow animation, active dot
- **done**: Green border, checkmark icon, completion time shown
- **skipped**: Reduced opacity (0.4), strikethrough phase name, skip icon
- **awaiting_approval**: Amber border, pause icon, "awaiting approval" label
- **blocked**: Dimmed, gray border, "blocked" label

### Edges (ArtifactEdge.tsx)

Connections between output and input ports:
- Bezier curves (React Flow default) with empire color palette
- Color matches the output port type
- Animated dashes during execution (data flowing)
- Label on hover showing the full reference path (e.g., `planning.search_strategy`)

## 4. Layout Integration

### Split-View in TaskBoard

The TaskBoard gains a resizable split-view:

```
┌─ Top Bar ────────────────────────────────────────────┐
│ [Monitor|Editor|Builder] Pack: web_research  Task: #42│
│                                    [YAML ↗] [⛶]     │
├──────────────────────────┬───┬───────────────────────┤
│                          │ ↔ │                       │
│    Graph Canvas          │   │   Detail Panel        │
│    - Nodes + Edges       │   │   - Task info         │
│    - Minimap (BR)        │   │   - Phase progress    │
│    - Zoom controls (BL)  │   │   - Selected node     │
│    - Dot grid background │   │                       │
│                          │   │                       │
├──────────────────────────┴───┴───────────────────────┤
```

**Top Bar elements:**
- Mode toggle: Monitor / Editor / Builder (segmented control)
- Pack selector: Dropdown of loaded packs (from registry)
- Task selector: Dropdown of running tasks for this pack (Monitor mode only)
- YAML Preview button: Opens PreviewPanel as overlay/drawer
- Fullscreen toggle: Expands graph canvas to fill entire viewport

**Resize handle:** Draggable divider between graph and detail panel. Persisted in localStorage.

**Right Panel content by mode:**
- **Monitor**: Task info header, phase progress list with timings, selected node execution detail (agent, provider, output files)
- **Editor**: Phase properties form, input/output port editor, guidance editor
- **Builder**: Same as Editor, plus a collapsible node palette at the top for dragging new phase nodes onto the canvas

## 5. Data Flow & Serialization

### Deserialize: pack.yaml → Editor State

```
pack.yaml (YAML) → PackDefinitionSchema.parse() → EditorState
```

1. Pack loader returns the parsed `PackDefinition` object
2. Each phase becomes a React Flow node; `inputs[].from` references become edges
3. Node positions loaded from `.positions.json`:
   - Community packs: stored alongside pack.yaml (`server/packs/community/<key>/.positions.json`)
   - Built-in packs: stored in a user-data override path (`server/packs/community/<key>/.positions.json`) to avoid modifying tracked source files
4. If no positions file exists, dagre auto-layout is applied (top-to-bottom, grouped by department)

### Serialize: Editor State → pack.yaml

```
EditorState → packDefinitionToYaml() → YAML string → Preview → API PUT
```

1. React Flow nodes/edges converted back to `phases[]` with `inputs`/`outputs`
2. Frontend Zod validation (same `PackDefinitionSchema` as backend)
3. YAML string generated with `js-yaml` (already used by the backend pack-loader — using the same library avoids serialization divergence in key ordering and quoting style)
4. YAML Preview panel shows the generated output with syntax highlighting
5. On "Save": `PUT /api/ops/workflow-packs/:key/definition` sends the pack definition as JSON
6. Backend validates again via Zod, serializes to YAML, writes to `community/<key>/pack.yaml`
7. Positions saved separately via `PUT /api/ops/workflow-packs/:key/positions`

### Validation (live in editor)

Graph validation runs client-side using shared logic extracted from `graph-builder.ts`:
- **Cycle detection**: Three-color DFS (same as `assertAcyclic`)
- **Referential integrity**: Every input `from` reference points to an existing phase + output
- **Orphan detection**: BFS connectivity check
- **Zod schema validation**: Full `PackDefinitionSchema` parse

Validation errors appear as:
- Red badges on affected nodes
- Error list in the YAML Preview panel
- Inline highlights on invalid fields in PropertyPanel

### Guidance Files

Guidance markdown is loaded and saved via separate endpoints:
- Loaded on-demand when a node is selected (not at pack open time)
- Auto-save with 1-second debounce after editing stops
- Language tabs show one tab per existing `.md` file, plus an "Add Language" button

## 6. Guidance Markdown Editor

**Library:** CodeMirror 6 via `@uiw/react-codemirror` — lightweight, modular, excellent Markdown support.

Not a WYSIWYG editor: guidance files are agent prompts, users need to see and control the raw Markdown.

**Layout in PropertyPanel:**

```
┌─ Language Tabs ──────────────────┐
│ [en] [ko] [ja] [zh] [de] [+ Add]│
├──────────────────────────────────┤
│ Toolbar: B I ` Link │ Preview   │
├──────────────────────────────────┤
│                                  │
│  CodeMirror Editor               │
│  - Markdown syntax highlighting  │
│  - Template var highlighting     │
│    {{task.title}}  {{input.depth}}│
│  - Autocomplete for vars         │
│                                  │
├──────────────────────────────────┤
│ Rendered Preview (toggle)        │
└──────────────────────────────────┘
```

**Features:**
- **Language tabs**: One per existing guidance file, dirty indicator (dot) on unsaved tabs
- **Template variables**: `{{input.*}}`, `{{task.*}}`, `{{phase.*}}` highlighted in a distinct color; autocomplete suggestions derived from the pack's `input` schema
- **Toolbar**: Bold, italic, code, link formatting buttons + preview toggle
- **Lazy loading**: Guidance content fetched only when node is selected
- **Auto-save debounce**: Changes sent to API after 1 second of idle

**Not in scope:**
- Collaborative editing
- Diff view between languages
- AI-assisted translation

## 7. API Endpoints

### Pack CRUD

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/ops/workflow-packs/registry` | List all packs with UI metadata (exists) |
| `GET` | `/api/ops/workflow-packs/:key/definition` | Full pack definition as JSON |
| `PUT` | `/api/ops/workflow-packs/:key/definition` | Save pack definition (Zod validate + YAML write) |
| `POST` | `/api/ops/workflow-packs/create` | Create new pack (Builder mode) |
| `DELETE` | `/api/ops/workflow-packs/:key` | Delete pack (community/ only) |
| `POST` | `/api/ops/workflow-packs/validate` | Server-side validation without saving |

### Guidance CRUD

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/ops/workflow-packs/:key/guidance/:phaseId` | List available languages for a phase |
| `GET` | `/api/ops/workflow-packs/:key/guidance/:phaseId/:lang` | Read guidance markdown |
| `PUT` | `/api/ops/workflow-packs/:key/guidance/:phaseId/:lang` | Write guidance markdown |

### Positions

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/ops/workflow-packs/:key/positions` | Load node positions |
| `PUT` | `/api/ops/workflow-packs/:key/positions` | Save node positions |

### Execution Monitor

No new endpoints — uses existing WebSocket `subtask_update` events. The `useExecutionSync` hook subscribes to WS events and maps subtask status to phase node states.

**Subtask-to-Phase Mapping:** The WS payload contains the full subtask row. The `title` field encodes the phase identity:
- `[pipeline:<phaseId>]` — standard phase (e.g., `[pipeline:concept]`)
- `[pipeline:<phaseId>:<index>]` — fan-out instance (e.g., `[pipeline:crawl:2]`)
- `[pipeline:__input__]` — pack-level input metadata (ignored by the monitor)

The hook parses these titles to map subtask status updates to the correct graph node. Non-pipeline subtasks (no `[pipeline:]` prefix) are ignored.

### Write Protection

- `PUT`/`DELETE` on built-in packs returns `403` — only community packs are writable
- `POST /create` always writes to `community/` directory
- Guidance for built-in packs is read-only (editor shows content but disables save)

## 8. New Dependencies

| Package | Purpose | Size (gzipped) |
|---------|---------|----------------|
| `@xyflow/react` | React Flow v12 — node editor framework | ~50KB |
| `@dagrejs/dagre` | DAG auto-layout algorithm (maintained fork with TS typings) | ~10KB |
| `@uiw/react-codemirror` | CodeMirror 6 React wrapper | ~40KB |
| `@codemirror/lang-markdown` | Markdown language support | ~8KB |
| `@dagrejs/dagre` | Maintained dagre fork with modern TS typings | (replaces `dagre` above) |

Note: `js-yaml` is already installed (used by the backend pack-loader) — no new YAML dependency needed.

Total: ~150-180KB gzipped (conservative estimate). All MIT licensed.

## 9. Implementation Stages

### Stage 1: Graph Visualizer (read-only)

- Install React Flow, dagre
- `PackEditorProvider` with state reducer (read-only subset)
- `GraphCanvas` component with React Flow setup
- `PhaseNode` custom node with Empire theme
- `FanOutGroup` grouped stack node
- `ArtifactEdge` custom edge with type colors
- `usePackDeserializer` — pack.yaml → nodes/edges + dagre auto-layout
- Split-view integration in TaskBoard with mode toggle
- Minimap, zoom controls, dot-grid background
- Implement `GET /api/ops/workflow-packs/:key/definition` backend endpoint (reads full PackDefinition from registry, serializes to JSON including available guidance languages)
- Implement positions API endpoints (`GET`/`PUT /api/ops/workflow-packs/:key/positions`)
- Positions persistence (`.positions.json`)

_Deliverable: View any pack as an interactive graph._

### Stage 2: Execution Monitor

- `useExecutionSync` hook — WebSocket subscription for `subtask_update` events
- Execution state overlay on PhaseNode (6 visual states: pending, in_progress, done, skipped, awaiting_approval, blocked)
- Fan-out group live progress (e.g., "2/3 done")
- Task selector in top bar
- Right panel: phase progress list with timings + selected node execution detail
- Animated edge dashes for active data flow

_Deliverable: Watch running tasks as a live graph._

### Stage 3: Pack Editor

- Node selection → PropertyPanel with phase form
- `PhaseProperties` form (department, capability, gate, skip_when, on_review_fail, hooks)
- `InputOutputPorts` editor (add/remove/configure ports)
- Drag-to-connect between output and input handles
- Add/remove phase nodes (context menu or toolbar)
- Live Zod + graph validation with error badges on nodes
- Extract graph validation logic (`assertAcyclic`, `assertReferentialIntegrity`, `assertNoOrphans`, `parseInputRef`) from `graph-builder.ts` into a shared module under `shared/pack-validation.ts` importable by both frontend and backend
- `PreviewPanel` — YAML preview with syntax highlighting
- `usePackSerializer` — editor state → YAML
- API: `PUT definition`, `POST validate`
- `FanOutConfig` panel for count_from expressions

_Deliverable: Edit existing packs visually._

### Stage 4: Builder + Guidance Editor

- Builder mode: empty canvas + node palette sidebar
- Drag new phase nodes from palette onto canvas
- `POST /api/ops/workflow-packs/create` endpoint
- `DELETE /api/ops/workflow-packs/:key` endpoint
- Install CodeMirror 6
- `GuidanceEditor` with language tabs, template variable highlighting, autocomplete
- Guidance CRUD endpoints
- New phases get their `guidance` field set to `guidance/<phaseId>.{lang}.md` (matching the convention used by the pack-loader's `phase.guidance.replace("{lang}", lang)` template resolution)
- Markdown preview toggle
- Auto-save debounce (1s)

_Deliverable: Create new packs entirely in the browser._

## 10. Testing Strategy

- **Unit tests (Vitest)**: Serializer/deserializer roundtrip (pack.yaml → state → pack.yaml produces identical output), validation logic, state reducer actions
- **Component tests**: PhaseNode renders correct ports, FanOutGroup shows correct badge, execution states render correctly
- **Integration tests**: API endpoints (definition CRUD, guidance CRUD, validation)
- **E2E tests (Playwright)**: Load a pack in visualizer, verify nodes appear; open editor, add a node, save, verify YAML

## 11. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| React Flow bundle size (~50KB) | Already chunking Pixi.js separately; same approach for React Flow |
| Serialization roundtrip fidelity | Extensive unit tests comparing input/output YAML; preserve key ordering and comments where possible |
| Complex fan-out editing UX | Start with badge-only in editor; grouped stack visualization is read-only until monitor mode |
| CodeMirror + React Flow in same view | Lazy-load CodeMirror only when guidance tab is opened; React Flow and CodeMirror don't compete for focus |
| Graph validation divergence (client vs server) | Extract validation logic into a shared module importable by both frontend and backend |
| Phase ID validation in Builder | Enforce `^[a-z_]+$` regex on phase ID input field (matches `PhaseSchema.id` constraint) |

## 12. Out of Scope (Future Considerations)

- **Undo/redo**: The reducer actions are destructive. Undo/redo (state history stack) is a natural follow-up but not scoped for the initial four stages.
- **Keyboard shortcuts & accessibility**: Tab navigation between nodes, Enter to edit, Escape to deselect, Ctrl+Z undo. Important for an editor-class tool but deferred to a polish pass after the core is functional.
- **Collaborative editing**: Multiple users editing the same pack simultaneously.
- **AI-assisted guidance translation**: Auto-translate guidance to other languages.
