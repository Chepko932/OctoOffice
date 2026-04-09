# Pack-Specific Inputs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show pack-specific optional input fields in the task creation modal, and make those fields editable in the Graph Editor's PackMetaPanel.

**Architecture:** Feature 1 adds a `PackInputsSection` component that fetches the pack definition when a pack is selected and renders its `input.optional[]` as form fields; values are merged flat into `workflow_meta_json`. Feature 2 replaces the read-only inputs display in `PackMetaPanel` with an add/remove/edit UI and wires it through a new `updateInput` action in the editor state reducer.

**Tech Stack:** React 19, TypeScript 5.9 strict, TailwindCSS 4, existing `fetchPackDefinition` API client, `usePackEditorState` reducer pattern.

---

## File Map

| File | Action |
|------|--------|
| `src/components/taskboard/create-modal/PackInputsSection.tsx` | **Create** — fetches pack def, renders optional input fields |
| `src/components/taskboard/create-modal/CreateTaskModalView.tsx` | **Modify** — remove sceneCount props, add packInputValues props, render PackInputsSection |
| `src/components/taskboard/CreateTaskModal.tsx` | **Modify** — remove sceneCount state, add packInputValues state, merge into meta |
| `src/components/pack-editor/hooks/usePackEditorState.ts` | **Modify** — add UPDATE_INPUT action + updateInput callback |
| `src/components/pack-editor/PackMetaPanel.tsx` | **Modify** — make inputs tab editable when !readOnly |
| `src/components/TaskBoard.tsx` | **Modify** — pass updateInput via onUpdate when input key is present |

---

### Task 1: PackInputsSection component

**Files:**
- Create: `src/components/taskboard/create-modal/PackInputsSection.tsx`

This component fetches the pack definition for the selected pack and renders each `input.optional[]` field as either a `<select>` (enum) or `<input type="text">` (string).

- [ ] **Step 1: Create the file**

```tsx
// src/components/taskboard/create-modal/PackInputsSection.tsx
import { useEffect, useState } from "react";
import { fetchPackDefinition } from "../../../api/workflow-packs";
import type { PackInputField } from "../../pack-editor/types";

interface PackInputsSectionProps {
  packKey: string;
  locale: string;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

const inputCls =
  "w-full rounded-lg border px-3 py-2 text-sm placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const inputStyle = {
  background: "var(--th-input-bg)",
  borderColor: "var(--th-input-border)",
  color: "var(--th-text-primary)",
};

function fieldLabel(field: PackInputField, locale: string): string {
  return field.label[locale] ?? field.label["en"] ?? field.key;
}

export default function PackInputsSection({ packKey, locale, values, onChange }: PackInputsSectionProps) {
  const [fields, setFields] = useState<PackInputField[]>([]);

  useEffect(() => {
    if (!packKey) {
      setFields([]);
      return;
    }
    fetchPackDefinition(packKey)
      .then((def) => {
        const optional = (def as { input?: { optional?: PackInputField[] } }).input?.optional ?? [];
        setFields(optional);
        // Pre-fill defaults for any field not yet in values
        for (const f of optional) {
          if (f.default !== undefined && values[f.key] === undefined) {
            onChange(f.key, String(f.default));
          }
        }
      })
      .catch(() => setFields([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packKey]);

  if (fields.length === 0) return null;

  const sectionLabel =
    locale === "ko"
      ? "팩 설정"
      : locale === "ja"
        ? "パック設定"
        : locale === "de"
          ? "Pack-Einstellungen"
          : "Pack Settings";

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium" style={{ color: "var(--th-text-secondary)" }}>
        {sectionLabel}
      </label>
      {fields.map((field) => (
        <div key={field.key}>
          <label className="mb-1 block text-xs font-medium" style={{ color: "var(--th-text-secondary)" }}>
            {fieldLabel(field, locale)}
          </label>
          {field.enum ? (
            <select
              value={values[field.key] ?? String(field.default ?? "")}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={inputCls}
              style={inputStyle}
            >
              {field.enum.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={values[field.key] ?? String(field.default ?? "")}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={inputCls}
              style={inputStyle}
            />
          )}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -30
```

Expected: no errors related to `PackInputsSection.tsx`.

- [ ] **Step 3: Commit**

```bash
git add src/components/taskboard/create-modal/PackInputsSection.tsx
git commit -m "feat: add PackInputsSection for dynamic pack optional inputs"
```

---

### Task 2: Wire PackInputsSection into CreateTaskModal

**Files:**
- Modify: `src/components/taskboard/CreateTaskModal.tsx`
- Modify: `src/components/taskboard/create-modal/CreateTaskModalView.tsx`

Remove the `sceneCount` hardcode and replace it with `packInputValues: Record<string, string>`. Values are merged flat into `workflow_meta_json` on submit.

- [ ] **Step 1: Update CreateTaskModal.tsx**

Replace the `sceneCount` state and prop with `packInputValues`. Find and replace these sections:

**Remove** (around line 47):
```tsx
const [sceneCount, setSceneCount] = useState<number | null>(null);
```
**Add in its place:**
```tsx
const [packInputValues, setPackInputValues] = useState<Record<string, string>>({});
```

**In `submitTask()`, replace** the sceneCount block (around lines 124–126):
```tsx
    if (sceneCount && sceneCount > 0) {
      meta.scene_count = sceneCount;
    }
```
**With:**
```tsx
    Object.assign(meta, packInputValues);
```

**In the `<CreateTaskModalView>` render (around lines 329–330), replace:**
```tsx
      sceneCount={sceneCount}
      onSceneCountChange={setSceneCount}
```
**With:**
```tsx
      packInputValues={packInputValues}
      onPackInputChange={(key, value) => setPackInputValues((prev) => ({ ...prev, [key]: value }))}
```

- [ ] **Step 2: Update CreateTaskModalView.tsx**

**In the props interface (around lines 45–46), replace:**
```tsx
  sceneCount: number | null;
  onSceneCountChange: (count: number | null) => void;
```
**With:**
```tsx
  packInputValues: Record<string, string>;
  onPackInputChange: (key: string, value: string) => void;
```

**In the destructured parameters (around lines 82–83), replace:**
```tsx
  sceneCount,
  onSceneCountChange,
```
**With:**
```tsx
  packInputValues,
  onPackInputChange,
```

**Add the import** at the top of the file (after the `PipelineSection` import):
```tsx
import PackInputsSection from "./PackInputsSection";
```

**Replace the entire sceneCount `<div>` block** (lines 275–308, the div containing "Scene Count (Video Pipeline)" label and number input) **with:**
```tsx
              {workflowPackKey && (
                <PackInputsSection
                  packKey={workflowPackKey}
                  locale={locale}
                  values={packInputValues}
                  onChange={onPackInputChange}
                />
              )}
```

- [ ] **Step 3: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 4: Manual smoke test**

Start dev server (`pnpm dev`), open the task creation modal, select the "Web Research" pack. Confirm a "Pack Settings" section appears with a "Research Depth" dropdown defaulting to `standard`. Select `deep`, create a task, then check the DB or task detail for `workflow_meta_json` containing `{"depth":"deep"}`.

- [ ] **Step 5: Commit**

```bash
git add src/components/taskboard/CreateTaskModal.tsx \
        src/components/taskboard/create-modal/CreateTaskModalView.tsx
git commit -m "feat: replace sceneCount hardcode with dynamic PackInputsSection"
```

---

### Task 3: Add UPDATE_INPUT action to usePackEditorState

**Files:**
- Modify: `src/components/pack-editor/hooks/usePackEditorState.ts`

Add a new action type and a `updateInput` callback so `PackMetaPanel` can mutate the input schema.

- [ ] **Step 1: Add action type**

In the `Action` union type (around line 25–36), add after `UPDATE_PACK_META`:
```ts
  | { type: "UPDATE_INPUT"; input: { required: PackInputField[]; optional: PackInputField[] } }
```

Also add the import for `PackInputField` at the top if not already imported:
```ts
import type { PhaseDefinition, PackDefinitionResponse, PackInputField } from "../types";
```
(It is already imported — no change needed there.)

- [ ] **Step 2: Add reducer case**

In the `reducer` switch, after the `UPDATE_PACK_META` case (around line 137) and before `SET_DIRTY`, add:
```ts
    case "UPDATE_INPUT":
      return { ...state, input: action.input, dirty: true };
```

- [ ] **Step 3: Add updateInput callback**

In `usePackEditorState()`, after the `updatePackMeta` callback (around line 196–201), add:
```ts
  const updateInput = useCallback(
    (input: { required: PackInputField[]; optional: PackInputField[] }) => {
      dispatch({ type: "UPDATE_INPUT", input });
    },
    [],
  );
```

**In the return object** (around line 207–219), add `updateInput`:
```ts
  return {
    state,
    dispatch,
    loadPack,
    selectNode,
    addPhase,
    removePhase,
    updatePhase,
    connectPorts,
    disconnectPorts,
    updatePackMeta,
    updateInput,
    setDirty,
  };
```

- [ ] **Step 4: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/hooks/usePackEditorState.ts
git commit -m "feat: add UPDATE_INPUT action to pack editor state"
```

---

### Task 4: Make PackMetaPanel inputs tab editable

**Files:**
- Modify: `src/components/pack-editor/PackMetaPanel.tsx`

Replace the read-only input list with an editable table when `!readOnly`. Each field row has text inputs for key, label (EN), default, enum; a type select; and a remove button. Two "+ Add" buttons append blank entries.

- [ ] **Step 1: Extend onUpdate prop type**

In the `PackMetaPanelProps` interface (around line 27–31):
```ts
interface PackMetaPanelProps {
  state: PackEditorState;
  readOnly: boolean;
  onUpdate: (updates: Partial<Pick<PackEditorState, "packMeta" | "costProfile" | "qaRules" | "input">>) => void;
  onClose: () => void;
}
```

- [ ] **Step 2: Replace the inputs tab content**

Find the `{tab === "inputs" && (` block (lines 143–182) and replace its entire content with:

```tsx
        {tab === "inputs" && (
          <>
            <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
              Required and optional input fields for this pack. These define what users provide when creating a task.
            </div>

            {/* Required inputs */}
            <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
              Required ({state.input.required.length})
            </div>
            {state.input.required.map((f, i) =>
              readOnly ? (
                <div
                  key={i}
                  className="mb-1 rounded px-2 py-1 font-mono text-[10px]"
                  style={{ background: "var(--bg-surface-hover)", color: "var(--text-secondary)" }}
                >
                  {f.key} ({f.type}) — {f.label?.en ?? ""}
                </div>
              ) : (
                <InputFieldRow
                  key={i}
                  field={f}
                  onChange={(updated) => {
                    const next = state.input.required.map((x, idx) => (idx === i ? updated : x));
                    onUpdate({ input: { ...state.input, required: next } });
                  }}
                  onRemove={() => {
                    onUpdate({ input: { ...state.input, required: state.input.required.filter((_, idx) => idx !== i) } });
                  }}
                  inputStyle={inputStyle(readOnly)}
                />
              ),
            )}
            {!readOnly && (
              <button
                onClick={() =>
                  onUpdate({
                    input: {
                      ...state.input,
                      required: [...state.input.required, { key: "", type: "string", label: { en: "" } }],
                    },
                  })
                }
                className="w-full rounded border border-dashed py-1 text-[10px] hover:opacity-80"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                + Add Required
              </button>
            )}
            {state.input.required.length === 0 && readOnly && (
              <div className="text-[10px]" style={{ color: "var(--text-dim)" }}>No required inputs</div>
            )}

            {/* Optional inputs */}
            <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-secondary)" }}>
              Optional ({state.input.optional.length})
            </div>
            {state.input.optional.map((f, i) =>
              readOnly ? (
                <div
                  key={i}
                  className="mb-1 rounded px-2 py-1 font-mono text-[10px]"
                  style={{ background: "var(--bg-surface-hover)", color: "var(--text-secondary)" }}
                >
                  {f.key} ({f.type}){f.default !== undefined ? ` = ${String(f.default)}` : ""}
                  {f.enum ? ` [${f.enum.join(", ")}]` : ""} — {f.label?.en ?? ""}
                </div>
              ) : (
                <InputFieldRow
                  key={i}
                  field={f}
                  onChange={(updated) => {
                    const next = state.input.optional.map((x, idx) => (idx === i ? updated : x));
                    onUpdate({ input: { ...state.input, optional: next } });
                  }}
                  onRemove={() => {
                    onUpdate({ input: { ...state.input, optional: state.input.optional.filter((_, idx) => idx !== i) } });
                  }}
                  inputStyle={inputStyle(readOnly)}
                />
              ),
            )}
            {!readOnly && (
              <button
                onClick={() =>
                  onUpdate({
                    input: {
                      ...state.input,
                      optional: [...state.input.optional, { key: "", type: "string", label: { en: "" } }],
                    },
                  })
                }
                className="w-full rounded border border-dashed py-1 text-[10px] hover:opacity-80"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                + Add Optional
              </button>
            )}
            {state.input.optional.length === 0 && readOnly && (
              <div className="text-[10px]" style={{ color: "var(--text-dim)" }}>No optional inputs</div>
            )}
          </>
        )}
```

- [ ] **Step 3: Add InputFieldRow helper component**

Add this before the `PackMetaPanel` function definition (after the imports and interfaces):

```tsx
interface InputFieldRowProps {
  field: PackInputField;
  onChange: (updated: PackInputField) => void;
  onRemove: () => void;
  inputStyle: React.CSSProperties;
}

function InputFieldRow({ field, onChange, onRemove, inputStyle }: InputFieldRowProps) {
  return (
    <div className="flex flex-col gap-1 rounded border p-2" style={{ borderColor: "var(--border)" }}>
      <div className="flex gap-1">
        <input
          className="min-w-0 flex-1 rounded border px-1.5 py-0.5 font-mono text-[10px]"
          style={inputStyle}
          placeholder="key"
          value={field.key}
          onChange={(e) => onChange({ ...field, key: e.target.value.replace(/\s+/g, "_") })}
        />
        <select
          className="rounded border px-1 py-0.5 text-[10px]"
          style={inputStyle}
          value={field.type}
          onChange={(e) => onChange({ ...field, type: e.target.value as PackInputField["type"] })}
        >
          <option value="string">string</option>
          <option value="number">number</option>
          <option value="boolean">boolean</option>
        </select>
        <button onClick={onRemove} className="rounded px-1.5 text-[10px] hover:opacity-80" style={{ color: "var(--text-muted)" }}>
          ✕
        </button>
      </div>
      <input
        className="w-full rounded border px-1.5 py-0.5 text-[10px]"
        style={inputStyle}
        placeholder="label (EN)"
        value={field.label?.en ?? ""}
        onChange={(e) => onChange({ ...field, label: { ...field.label, en: e.target.value } })}
      />
      <input
        className="w-full rounded border px-1.5 py-0.5 text-[10px]"
        style={inputStyle}
        placeholder="default value"
        value={field.default !== undefined ? String(field.default) : ""}
        onChange={(e) => {
          const val = e.target.value;
          onChange({ ...field, default: val === "" ? undefined : val });
        }}
      />
      {field.type === "string" && (
        <input
          className="w-full rounded border px-1.5 py-0.5 text-[10px]"
          style={inputStyle}
          placeholder="enum values (comma-separated)"
          value={field.enum?.join(", ") ?? ""}
          onChange={(e) => {
            const raw = e.target.value.trim();
            const enums = raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
            onChange({ ...field, enum: enums });
          }}
        />
      )}
    </div>
  );
}
```

Also add the `PackInputField` import at the top of `PackMetaPanel.tsx`:
```tsx
import type { PackInputField } from "./types";
```

- [ ] **Step 4: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/PackMetaPanel.tsx
git commit -m "feat: make PackMetaPanel inputs tab editable in editor/builder mode"
```

---

### Task 5: Wire updateInput through TaskBoard

**Files:**
- Modify: `src/components/TaskBoard.tsx`

The `PackMetaPanel.onUpdate` prop now accepts `input` as a key, but the current handler calls `editor.updatePackMeta` which doesn't handle it. Update the wiring to dispatch `updateInput` when the `input` key is present.

- [ ] **Step 1: Update the onUpdate handler in TaskBoard.tsx**

Find the `PackMetaPanel` usage (around line 496–501):
```tsx
            <PackMetaPanel
              state={editor.state}
              readOnly={false}
              onUpdate={editor.updatePackMeta}
              onClose={() => setShowPackMeta(false)}
            />
```

Replace with:
```tsx
            <PackMetaPanel
              state={editor.state}
              readOnly={false}
              onUpdate={(updates) => {
                if (updates.input !== undefined) {
                  editor.updateInput(updates.input);
                } else {
                  editor.updatePackMeta(updates as Parameters<typeof editor.updatePackMeta>[0]);
                }
              }}
              onClose={() => setShowPackMeta(false)}
            />
```

- [ ] **Step 2: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -30
```

Expected: no errors.

- [ ] **Step 3: Manual smoke test**

1. Open the Graph Editor in Editor or Builder mode
2. Click "Pack Settings" to open PackMetaPanel → go to "inputs" tab
3. Confirm editable rows appear (not read-only text)
4. Add an optional input field: key `foo`, type `string`, label `Foo`, default `bar`, enum `a, b, c`
5. Open the YAML preview — confirm `input.optional` contains the new field
6. Save the pack and verify the server roundtrip persists the input schema

- [ ] **Step 4: Commit**

```bash
git add src/components/TaskBoard.tsx
git commit -m "feat: wire PackMetaPanel input updates through updateInput action"
```

---

## Self-Review

**Spec coverage check:**
- ✅ PackInputsSection: Task 1
- ✅ Remove sceneCount hardcode: Task 2
- ✅ Values flat in workflow_meta_json: Task 2 (Object.assign)
- ✅ Pre-fill with defaults: Task 1 (useEffect)
- ✅ UPDATE_INPUT reducer action: Task 3
- ✅ updateInput callback exported: Task 3
- ✅ PackMetaPanel inputs tab editable: Task 4
- ✅ InputFieldRow with key/type/label/default/enum: Task 4
- ✅ TaskBoard wiring: Task 5
- ✅ No backend changes needed: confirmed — serializer already includes `input: state.input`

**Placeholder scan:** None found.

**Type consistency:**
- `PackInputField` type used consistently from `src/components/pack-editor/types.ts` across all files
- `updateInput` named identically in reducer callback and TaskBoard call site
- `onUpdate` prop extended to `Partial<Pick<..., "input">>` in both PackMetaPanel interface and TaskBoard usage
