# Visual Node Editor — Stage 3: Pack Editor

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable visual editing of workflow pack structure — drag-to-connect ports, add/remove phases, edit properties in a side panel, validate in real-time, preview YAML, and save via API.

**Architecture:** The existing read-only GraphCanvas gains an editor mode where `nodesConnectable={true}` and an `onConnect` handler creates input references. A PropertyPanel slides in on the right when a node is selected, showing a form for all phase properties. A YAML PreviewPanel shows the serialized output with live validation. The backend gets a `PUT /api/ops/workflow-packs/:key/definition` endpoint that validates via Zod + graph-builder and writes to `community/`. Only community packs are editable.

**Tech Stack:** React 19, React Flow, js-yaml, Zod 4, TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-03-20-visual-node-editor-design.md` — Stage 3

---

## File Structure

| File | Responsibility |
|------|---------------|
| `server/modules/routes/ops/workflow-packs.ts` | Add `PUT /:key/definition` and `POST /validate` endpoints |
| `src/components/pack-editor/hooks/usePackEditorState.ts` | Reducer for editor state (add/remove/update phases, connect/disconnect) |
| `src/components/pack-editor/hooks/usePackSerializer.ts` | Editor state → PackDefinition object (for YAML and API) |
| `src/components/pack-editor/PropertyPanel.tsx` | Right slide-over panel with phase form |
| `src/components/pack-editor/PreviewPanel.tsx` | YAML preview overlay with validation status |
| `src/components/pack-editor/GraphCanvas.tsx` | Add editor mode (onConnect, node add/remove, context menu) |
| `src/components/pack-editor/TaskBoard.tsx` | Add Editor mode toggle, wire PropertyPanel + PreviewPanel |
| `src/api/workflow-packs.ts` | Add `savePackDefinition()`, `validatePackDefinition()` |

---

### Task 1: Backend PUT definition + POST validate endpoints

### Task 2: Frontend API client for save/validate

### Task 3: usePackEditorState reducer

### Task 4: usePackSerializer (state → PackDefinition)

### Task 5: PropertyPanel component

### Task 6: PreviewPanel with YAML preview

### Task 7: GraphCanvas editor mode (onConnect, add/remove nodes)

### Task 8: Wire editor into TaskBoard with mode toggle

### Task 9: Full verification
