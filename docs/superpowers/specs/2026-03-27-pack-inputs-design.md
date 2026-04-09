# Pack-Specific Inputs Design

> **Scope:** Two connected features — (1) dynamic pack input fields in the task creation modal, and (2) editable pack input schema in the Graph Editor.

---

## Feature 1: Dynamic Pack Inputs in CreateTaskModal

### Problem

When a workflow pack is selected in the task creation dialog, users have no way to configure optional pack-level settings (e.g. `depth` for web research, `style` for video). These values go into `workflow_meta_json` which the graph-runner reads, but there is no UI to set them. As a result, packs always run with defaults — the research task only gets 1 crawler when `standard` depth would give 3.

Additionally, `CreateTaskModal` has a hardcoded `sceneCount` state for the video pack, which is a hack that needs to be removed.

### Approach

When `activePackKey` is set, fetch the pack definition and render a "Pack Settings" section below the description field. Each `input.optional[]` entry becomes a form field. Values are merged flat into `workflow_meta_json` at submit time.

### Data Flow

```
activePackKey → fetchPackDefinition(packKey)
  → definition.input.optional[]
  → PackInputsSection renders per-field controls
  → packInputValues: Record<string, string>
  → submitTask() merges flat: { ...meta, ...packInputValues }
  → workflow_meta_json = JSON.stringify(meta)
```

The graph-runner already reads these values as `task.workflow_meta_json.<key>` (e.g. `input.depth`), so no backend changes are needed.

### Component: `PackInputsSection`

New file: `src/components/taskboard/create-modal/PackInputsSection.tsx`

Props:
```ts
interface PackInputsSectionProps {
  packKey: string;
  locale: string;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}
```

Behavior:
- Fetches pack definition on mount (via `fetchPackDefinition`)
- If `input.optional` is empty or fetch fails: renders nothing
- Renders a labeled section: "Pack Settings" / "Pack-Einstellungen" / etc.
- Per field:
  - Label: `field.label[locale]` with `field.label.en` fallback
  - `enum` present → `<select>` with enum values as options
  - No `enum` → `<input type="text">`
  - Pre-filled with `field.default ?? ""`
- Loading state: subtle spinner or skeleton

### Changes to CreateTaskModal

- Add state: `packInputValues: Record<string, string>` (replaces `sceneCount`)
- Remove `sceneCount` and `onSceneCountChange` from state, props, and `submitTask()`
- In `submitTask()`: `Object.assign(meta, packInputValues)` (keys go flat into meta)
- Pass `packInputValues` and `setPackInputValues` to view

### Changes to CreateTaskModalView

- Remove `sceneCount` / `onSceneCountChange` props
- Add `packInputValues` / `onPackInputChange` props
- Render `<PackInputsSection>` below the description field when `workflowPackKey` is set
- No changes to form layout or existing sections

---

## Feature 2: Editable Pack Inputs in Graph Editor

### Problem

The "Inputs" tab in `PackMetaPanel` shows the pack's `input.required[]` and `input.optional[]` fields as read-only text. In Editor and Builder modes, this should be editable: users should be able to add, remove, and modify input field definitions without hand-editing YAML.

### Approach

Add an `UPDATE_INPUT` action to the `usePackEditorState` reducer. When `!readOnly`, the inputs tab renders editable rows with add/remove controls. Changes flow into serialized YAML via the existing `serializePackDefinition` which already includes `input: state.input`.

### Reducer Change

New action in `usePackEditorState.ts`:
```ts
| { type: "UPDATE_INPUT"; input: { required: PackInputField[]; optional: PackInputField[] } }
```

Reducer case:
```ts
case "UPDATE_INPUT":
  return { ...state, input: action.input, dirty: true };
```

`UPDATE_PACK_META` already covers general pack fields; `UPDATE_INPUT` covers the input schema separately to keep the action granular.

### PackMetaPanel — Inputs Tab

When `readOnly` is true: keep the current display-only list (no change).

When `readOnly` is false (Editor / Builder mode): replace each field row with an editable row:

```
[ key: text ] [ type: select ] [ label EN: text ] [ default: text ] [ enum: text ] [✕]
```

- **key**: text input, lowercase, no spaces enforced by `replace(/\s+/g, '_')`
- **type**: `<select>` with options: `string`, `number`, `boolean`
- **label EN**: text input (only EN label for simplicity — other locales via YAML)
- **default**: text input (optional)
- **enum**: comma-separated text input (e.g. `quick, standard, deep`), stored as `string[]`; hidden when type is not `string`
- **✕**: removes the field from the list

Below each list, a "+ Add" button appends a new blank field (key: `""`, type: `"string"`).

Two separate sections: Required Inputs and Optional Inputs, each with their own "+ Add" button.

The section calls `onUpdate` on every field change by dispatching the updated full input object.

### `onUpdate` in PackMetaPanel

`PackMetaPanel` currently receives `onUpdate: (updates: Partial<Pick<PackEditorState, "packMeta" | "costProfile" | "qaRules">>) => void`.

Extend the prop type to also accept `input`:
```ts
onUpdate: (updates: Partial<Pick<PackEditorState, "packMeta" | "costProfile" | "qaRules" | "input">>) => void
```

And in `TaskBoard.tsx` (where `PackMetaPanel` is rendered), dispatch `UPDATE_INPUT` instead of `UPDATE_PACK_META` when the `input` key is present in the updates object.

---

## Shared: No Backend Changes Required

- `fetchPackDefinition(packKey)` already returns the full pack YAML as JSON including `input.required` and `input.optional`
- `savePackDefinition(packKey, definition)` already accepts the full definition including `input`
- `serializePackDefinition` already includes `input: state.input` in output
- `workflow_meta_json` is already passed through to the graph-runner which reads pack input values from it

---

## File Map

| File | Change |
|------|--------|
| `src/components/taskboard/create-modal/PackInputsSection.tsx` | **New** — dynamic form for optional pack inputs |
| `src/components/taskboard/create-modal/CreateTaskModalView.tsx` | Replace `sceneCount` with `packInputValues`; render `PackInputsSection` |
| `src/components/taskboard/CreateTaskModal.tsx` | Replace `sceneCount` state with `packInputValues`; merge into meta |
| `src/components/pack-editor/hooks/usePackEditorState.ts` | Add `UPDATE_INPUT` action |
| `src/components/pack-editor/PackMetaPanel.tsx` | Make inputs tab editable when `!readOnly`; extend `onUpdate` prop |
| `src/components/TaskBoard.tsx` | Wire updated `onUpdate` to dispatch `UPDATE_INPUT` |

No server changes. No new API endpoints.

---

## Out of Scope

- Required pack inputs as form fields (title + description already captures these)
- Multilingual label editing in the Graph Editor (EN label only; other locales stay in YAML)
- Input validation beyond basic type enforcement
- Cron/scheduled tasks (separate TODO item)
