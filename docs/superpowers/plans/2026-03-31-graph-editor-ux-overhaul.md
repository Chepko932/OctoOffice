# Graph Editor UX Overhaul

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the Graph system from a developer-facing YAML visualization tool into an intuitive visual workflow builder that any user can understand and operate without reading documentation.

**Architecture:** Extract the graph editor from TaskBoard into its own top-level route. Collapse the 4 confusing modes (Visualizer/Monitor/Editor/Builder) into 2 clear modes (View/Edit). Add inline port editing, real-time validation, undo/redo, and an improved phase palette with templates. The editing UX shifts from "fill out forms in a side panel" to "click-to-edit directly on nodes + drag-to-connect."

**Tech Stack:** React 19, React Flow (`@xyflow/react`), TypeScript, Vitest, TailwindCSS 4

---

## Current Pain Points (Diagnosis)

1. **4 modes with unclear boundaries** — Users must understand Visualizer vs Monitor vs Editor vs Builder. Monitor is only useful during execution. Builder is identical to Editor but with NodePalette. This creates confusion.
2. **Graph editor is buried inside TaskBoard** — ~200 lines of graph UI mixed into a 650-line Kanban component. No dedicated entry point.
3. **Inputs/outputs are read-only in PropertyPanel** — Users see ports but can't add/remove/edit them. Must use JSON export.
4. **No validation feedback while editing** — Save to find errors. No inline warnings.
5. **No undo/redo** — Every edit is permanent until you reload.
6. **NodePalette is a single button** — "+ Phase" creates a blank phase with timestamp ID. No templates, no guidance.
7. **Connection UX is opaque** — Drag from output handle to input handle works, but users don't know this. No visual hint.
8. **PackMetaPanel is 489 lines of deeply nested forms** — Hard to maintain, hard to extend.

## Design Decisions

- **2 modes instead of 4:** "View" (read-only graph + optional live execution overlay) and "Edit" (full editing with palette, panels, connections). Monitor is a toggle within View mode.
- **Graph gets its own tab** — "Workflows" tab in OctoOfficeTopBar, separate from Tasks. This gives it room to breathe and makes it discoverable.
- **Inline port editing** — PropertyPanel gets add/remove/reorder buttons for inputs and outputs.
- **Undo/redo via state history** — Simple array-based history in usePackEditorState. Ctrl+Z/Ctrl+Shift+Z.
- **Validation runs on every state change** — Red indicators on nodes with issues, error summary in toolbar.
- **Phase templates in palette** — Common patterns: "Agent Phase", "Server Phase", "QA Gate", "Fan-out Crawler". Pre-filled with typical ports.

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `src/components/workflow-editor/WorkflowEditorPage.tsx` | Create | Top-level page: pack selector, mode toggle, graph + panels |
| `src/components/workflow-editor/WorkflowToolbar.tsx` | Create | Toolbar: mode toggle, undo/redo, validation status, save |
| `src/components/workflow-editor/WorkflowPackSelector.tsx` | Create | Dropdown to select/create packs |
| `src/components/pack-editor/PropertyPanel.tsx` | Modify | Add inline input/output CRUD (add, remove, edit from-ref) |
| `src/components/pack-editor/hooks/usePackEditorState.ts` | Modify | Add undo/redo history stack |
| `src/components/pack-editor/hooks/usePackValidator.ts` | Create | Real-time validation hook (ref integrity, cycles, orphans) |
| `src/components/pack-editor/NodePalette.tsx` | Modify | Template gallery instead of single button |
| `src/components/pack-editor/nodes/PhaseNode.tsx` | Modify | Add validation error indicator |
| `src/components/pack-editor/GraphCanvas.tsx` | Modify | Accept validation state, show error overlays |
| `src/components/pack-editor/types.ts` | Modify | Add ValidationError type |
| `src/components/TaskBoard.tsx` | Modify | Remove graph UI, keep only Kanban board |
| `src/components/OctoOfficeTopBar.tsx` | Modify | Add "Workflows" tab |
| `src/components/pack-editor/__tests__/usePackValidator.test.ts` | Create | Validation logic tests |
| `src/components/pack-editor/__tests__/usePackEditorState.test.ts` | Create | Undo/redo tests |

---

### Task 1: Add validation types and usePackValidator hook

**Files:**
- Modify: `src/components/pack-editor/types.ts`
- Create: `src/components/pack-editor/hooks/usePackValidator.ts`
- Create: `src/components/pack-editor/__tests__/usePackValidator.test.ts`

- [ ] **Step 1: Write the failing test for validation**

Create `src/components/pack-editor/__tests__/usePackValidator.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { validatePack, type ValidationError } from "../hooks/usePackValidator";
import type { PhaseDefinition } from "../types";

function makePhase(overrides: Partial<PhaseDefinition> & { id: string }): PhaseDefinition {
  return {
    department: "dev",
    guidance: `guidance/${overrides.id}.{lang}.md`,
    inputs: [],
    outputs: [],
    ...overrides,
  };
}

describe("validatePack", () => {
  it("returns no errors for a valid linear pipeline", () => {
    const phases: PhaseDefinition[] = [
      makePhase({ id: "plan", outputs: [{ name: "strategy", type: "json", path: "out/s.json" }] }),
      makePhase({
        id: "execute",
        inputs: [{ name: "strategy", from: "plan.strategy" }],
        outputs: [{ name: "result", type: "markdown", path: "out/r.md" }],
      }),
    ];
    const errors = validatePack(phases);
    expect(errors).toEqual([]);
  });

  it("detects broken input reference (missing source phase)", () => {
    const phases: PhaseDefinition[] = [
      makePhase({
        id: "execute",
        inputs: [{ name: "data", from: "nonexistent.output" }],
      }),
    ];
    const errors = validatePack(phases);
    expect(errors).toHaveLength(1);
    expect(errors[0].type).toBe("broken_ref");
    expect(errors[0].phaseId).toBe("execute");
  });

  it("detects broken input reference (missing output name)", () => {
    const phases: PhaseDefinition[] = [
      makePhase({ id: "plan", outputs: [{ name: "strategy", type: "json", path: "out/s.json" }] }),
      makePhase({
        id: "execute",
        inputs: [{ name: "data", from: "plan.wrong_output" }],
      }),
    ];
    const errors = validatePack(phases);
    expect(errors).toHaveLength(1);
    expect(errors[0].type).toBe("broken_ref");
  });

  it("detects cycles", () => {
    const phases: PhaseDefinition[] = [
      makePhase({
        id: "a",
        inputs: [{ name: "x", from: "b.out" }],
        outputs: [{ name: "out", type: "json", path: "a.json" }],
      }),
      makePhase({
        id: "b",
        inputs: [{ name: "y", from: "a.out" }],
        outputs: [{ name: "out", type: "json", path: "b.json" }],
      }),
    ];
    const errors = validatePack(phases);
    expect(errors.some((e) => e.type === "cycle")).toBe(true);
  });

  it("detects orphan phases (disconnected from graph)", () => {
    const phases: PhaseDefinition[] = [
      makePhase({ id: "a", outputs: [{ name: "out", type: "json", path: "a.json" }] }),
      makePhase({
        id: "b",
        inputs: [{ name: "x", from: "a.out" }],
        outputs: [{ name: "out", type: "json", path: "b.json" }],
      }),
      makePhase({ id: "orphan", outputs: [{ name: "out", type: "json", path: "o.json" }] }),
    ];
    const errors = validatePack(phases);
    // orphan has no inputs AND nothing references its outputs — warn if >1 root
    expect(errors.some((e) => e.type === "orphan" && e.phaseId === "orphan")).toBe(true);
  });

  it("detects duplicate phase IDs", () => {
    const phases: PhaseDefinition[] = [
      makePhase({ id: "plan" }),
      makePhase({ id: "plan" }),
    ];
    const errors = validatePack(phases);
    expect(errors.some((e) => e.type === "duplicate_id")).toBe(true);
  });

  it("detects phase with no outputs and no downstream", () => {
    // A terminal phase with no outputs is fine (it's a leaf)
    const phases: PhaseDefinition[] = [
      makePhase({ id: "plan", outputs: [{ name: "out", type: "json", path: "p.json" }] }),
      makePhase({ id: "execute", inputs: [{ name: "x", from: "plan.out" }] }),
    ];
    const errors = validatePack(phases);
    expect(errors).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/pack-editor/__tests__/usePackValidator.test.ts`
Expected: FAIL — `usePackValidator` module not found

- [ ] **Step 3: Add ValidationError type**

Add to `src/components/pack-editor/types.ts`:

```typescript
export interface ValidationError {
  type: "broken_ref" | "cycle" | "orphan" | "duplicate_id" | "missing_output" | "empty_phase_id";
  phaseId: string;
  message: string;
  /** Which input caused the error (for broken_ref) */
  inputName?: string;
}
```

- [ ] **Step 4: Implement validatePack**

Create `src/components/pack-editor/hooks/usePackValidator.ts`:

```typescript
import { useMemo } from "react";
import type { PhaseDefinition, ValidationError } from "../types";

/**
 * Parse "phaseId.outputName" or "phaseId.outputName.path" into source phase + output.
 * Skips input refs that start with "input." (pack-level inputs).
 */
function parseRef(from: string): { phaseId: string; outputName: string } | null {
  if (from.startsWith("input.")) return null;
  const parts = from.split(".");
  if (parts.length < 2) return null;
  return { phaseId: parts[0], outputName: parts[1] };
}

/**
 * Validate pack phases for structural issues.
 * Pure function — no React dependency, easy to test.
 */
export function validatePack(phases: PhaseDefinition[]): ValidationError[] {
  const errors: ValidationError[] = [];
  const phaseMap = new Map<string, PhaseDefinition>();

  // Check duplicate IDs
  for (const phase of phases) {
    if (!phase.id || phase.id.trim() === "") {
      errors.push({ type: "empty_phase_id", phaseId: phase.id || "(empty)", message: "Phase has no ID" });
      continue;
    }
    if (phaseMap.has(phase.id)) {
      errors.push({ type: "duplicate_id", phaseId: phase.id, message: `Duplicate phase ID: "${phase.id}"` });
    }
    phaseMap.set(phase.id, phase);
  }

  // Check broken input references
  const adjacency = new Map<string, Set<string>>(); // source -> targets
  for (const phase of phases) {
    for (const input of phase.inputs) {
      const ref = parseRef(input.from);
      if (!ref) continue;

      const sourcePhase = phaseMap.get(ref.phaseId);
      if (!sourcePhase) {
        errors.push({
          type: "broken_ref",
          phaseId: phase.id,
          inputName: input.name,
          message: `Input "${input.name}" references non-existent phase "${ref.phaseId}"`,
        });
        continue;
      }

      if (!sourcePhase.outputs.some((o) => o.name === ref.outputName)) {
        errors.push({
          type: "broken_ref",
          phaseId: phase.id,
          inputName: input.name,
          message: `Input "${input.name}" references non-existent output "${ref.phaseId}.${ref.outputName}"`,
        });
        continue;
      }

      // Build adjacency for cycle detection
      if (!adjacency.has(ref.phaseId)) adjacency.set(ref.phaseId, new Set());
      adjacency.get(ref.phaseId)!.add(phase.id);
    }
  }

  // Cycle detection (DFS three-color)
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  for (const phase of phases) color.set(phase.id, WHITE);

  function dfs(nodeId: string): boolean {
    color.set(nodeId, GRAY);
    for (const neighbor of adjacency.get(nodeId) ?? []) {
      const c = color.get(neighbor);
      if (c === GRAY) return true; // cycle found
      if (c === WHITE && dfs(neighbor)) return true;
    }
    color.set(nodeId, BLACK);
    return false;
  }

  for (const phase of phases) {
    if (color.get(phase.id) === WHITE && dfs(phase.id)) {
      errors.push({ type: "cycle", phaseId: phase.id, message: `Phase "${phase.id}" is part of a cycle` });
    }
  }

  // Orphan detection: phases with no inputs AND no phase references their outputs
  // Only flag if there are >1 such "root" phases (single root is fine)
  const hasIncomingEdge = new Set<string>();
  const hasOutgoingEdge = new Set<string>();
  for (const phase of phases) {
    for (const input of phase.inputs) {
      const ref = parseRef(input.from);
      if (ref && phaseMap.has(ref.phaseId)) {
        hasIncomingEdge.add(phase.id);
        hasOutgoingEdge.add(ref.phaseId);
      }
    }
  }

  const roots = phases.filter((p) => !hasIncomingEdge.has(p.id));
  if (roots.length > 1) {
    // Multiple roots — flag any that also have no outgoing edges (truly disconnected)
    for (const root of roots) {
      if (!hasOutgoingEdge.has(root.id) && phases.length > 1) {
        errors.push({
          type: "orphan",
          phaseId: root.id,
          message: `Phase "${root.id}" is disconnected from the workflow`,
        });
      }
    }
  }

  return errors;
}

/**
 * React hook: validates phases on every change, returns errors grouped by phase.
 */
export function usePackValidator(phases: PhaseDefinition[]) {
  const errors = useMemo(() => validatePack(phases), [phases]);

  const errorsByPhase = useMemo(() => {
    const map = new Map<string, ValidationError[]>();
    for (const error of errors) {
      if (!map.has(error.phaseId)) map.set(error.phaseId, []);
      map.get(error.phaseId)!.push(error);
    }
    return map;
  }, [errors]);

  return { errors, errorsByPhase, hasErrors: errors.length > 0 };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test:web -- src/components/pack-editor/__tests__/usePackValidator.test.ts`
Expected: ALL PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/pack-editor/types.ts src/components/pack-editor/hooks/usePackValidator.ts src/components/pack-editor/__tests__/usePackValidator.test.ts
git commit -m "feat(graph): add real-time pack validation with usePackValidator hook"
```

---

### Task 2: Add undo/redo to usePackEditorState

**Files:**
- Modify: `src/components/pack-editor/hooks/usePackEditorState.ts`
- Create: `src/components/pack-editor/__tests__/usePackEditorState.test.ts`

- [ ] **Step 1: Write failing tests for undo/redo**

Create `src/components/pack-editor/__tests__/usePackEditorState.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePackEditorState } from "../hooks/usePackEditorState";
import type { PackDefinitionResponse } from "../types";

const MOCK_PACK: PackDefinitionResponse = {
  key: "test_pack",
  source: "community",
  definition: {
    pack: { key: "test_pack", name: { en: "Test" }, version: "1.0.0", schema_version: 1, description: { en: "" } },
    input: { required: [], optional: [] },
    phases: [
      {
        id: "phase_a",
        department: "dev",
        guidance: "guidance/phase_a.{lang}.md",
        inputs: [],
        outputs: [{ name: "result", type: "markdown", path: "out/result.md" }],
      },
    ],
  },
  guidanceLanguages: {},
};

describe("usePackEditorState undo/redo", () => {
  it("can undo a phase addition", () => {
    const { result } = renderHook(() => usePackEditorState());
    act(() => result.current.loadPack(MOCK_PACK));

    expect(result.current.state.phases).toHaveLength(1);

    act(() =>
      result.current.addPhase({
        id: "new_phase",
        department: "dev",
        guidance: "guidance/new_phase.{lang}.md",
        inputs: [],
        outputs: [],
      }),
    );
    expect(result.current.state.phases).toHaveLength(2);

    act(() => result.current.undo());
    expect(result.current.state.phases).toHaveLength(1);
  });

  it("can redo after undo", () => {
    const { result } = renderHook(() => usePackEditorState());
    act(() => result.current.loadPack(MOCK_PACK));
    act(() =>
      result.current.addPhase({
        id: "new_phase",
        department: "dev",
        guidance: "guidance/new_phase.{lang}.md",
        inputs: [],
        outputs: [],
      }),
    );
    act(() => result.current.undo());
    expect(result.current.state.phases).toHaveLength(1);

    act(() => result.current.redo());
    expect(result.current.state.phases).toHaveLength(2);
  });

  it("redo stack clears on new action after undo", () => {
    const { result } = renderHook(() => usePackEditorState());
    act(() => result.current.loadPack(MOCK_PACK));
    act(() =>
      result.current.addPhase({
        id: "phase_b",
        department: "dev",
        guidance: "guidance/phase_b.{lang}.md",
        inputs: [],
        outputs: [],
      }),
    );
    act(() => result.current.undo());

    // New action should clear redo
    act(() =>
      result.current.addPhase({
        id: "phase_c",
        department: "qa",
        guidance: "guidance/phase_c.{lang}.md",
        inputs: [],
        outputs: [],
      }),
    );
    act(() => result.current.redo());
    // redo should be a no-op — still 2 phases
    expect(result.current.state.phases).toHaveLength(2);
    expect(result.current.state.phases[1].id).toBe("phase_c");
  });

  it("canUndo and canRedo reflect state", () => {
    const { result } = renderHook(() => usePackEditorState());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    act(() => result.current.loadPack(MOCK_PACK));
    expect(result.current.canUndo).toBe(false);

    act(() =>
      result.current.addPhase({
        id: "x",
        department: "dev",
        guidance: "guidance/x.{lang}.md",
        inputs: [],
        outputs: [],
      }),
    );
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/pack-editor/__tests__/usePackEditorState.test.ts`
Expected: FAIL — `undo`, `redo`, `canUndo`, `canRedo` not exported

- [ ] **Step 3: Add undo/redo to usePackEditorState**

Modify `src/components/pack-editor/hooks/usePackEditorState.ts`. Replace the `useReducer` with a wrapper that maintains a history stack:

```typescript
// Add these at module level, after the existing reducer:
const MAX_HISTORY = 50;

interface HistoryState {
  current: PackEditorState;
  past: PackEditorState[];
  future: PackEditorState[];
}

type HistoryAction =
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "PUSH"; action: Action };

function historyReducer(state: HistoryState, historyAction: HistoryAction): HistoryState {
  switch (historyAction.type) {
    case "UNDO": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        current: previous,
        past: state.past.slice(0, -1),
        future: [state.current, ...state.future],
      };
    }
    case "REDO": {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        current: next,
        past: [...state.past, state.current],
        future: state.future.slice(1),
      };
    }
    case "PUSH": {
      const next = reducer(state.current, historyAction.action);
      if (next === state.current) return state; // no change
      // LOAD_PACK resets history, SELECT_NODE and SET_DIRTY don't record history
      const isNonHistoric =
        historyAction.action.type === "SELECT_NODE" || historyAction.action.type === "SET_DIRTY";
      if (historyAction.action.type === "LOAD_PACK") {
        return { current: next, past: [], future: [] };
      }
      if (isNonHistoric) {
        return { ...state, current: next };
      }
      return {
        current: next,
        past: [...state.past.slice(-MAX_HISTORY), state.current],
        future: [], // new action clears redo
      };
    }
  }
}
```

Then update the `usePackEditorState` hook to use `historyReducer`:

```typescript
export function usePackEditorState() {
  const [historyState, historyDispatch] = useReducer(historyReducer, {
    current: INITIAL_STATE,
    past: [],
    future: [],
  });

  const state = historyState.current;

  const dispatch = useCallback(
    (action: Action) => historyDispatch({ type: "PUSH", action }),
    [],
  );

  const undo = useCallback(() => historyDispatch({ type: "UNDO" }), []);
  const redo = useCallback(() => historyDispatch({ type: "REDO" }), []);

  // ... all existing callbacks stay the same, using dispatch ...

  return {
    state,
    dispatch,
    // ... all existing callbacks ...
    undo,
    redo,
    canUndo: historyState.past.length > 0,
    canRedo: historyState.future.length > 0,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:web -- src/components/pack-editor/__tests__/usePackEditorState.test.ts`
Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/hooks/usePackEditorState.ts src/components/pack-editor/__tests__/usePackEditorState.test.ts
git commit -m "feat(graph): add undo/redo history to pack editor state"
```

---

### Task 3: Add inline input/output CRUD to PropertyPanel

**Files:**
- Modify: `src/components/pack-editor/PropertyPanel.tsx`

This is the single most impactful usability fix: users can currently see inputs/outputs but not edit them.

- [ ] **Step 1: Add output editing section to PropertyPanel**

In `src/components/pack-editor/PropertyPanel.tsx`, replace the read-only outputs section (lines 250-266) with an interactive version:

```typescript
{/* Outputs — Editable */}
<Field label={`Outputs (${phase.outputs.length})`}>
  <div className="flex flex-col gap-1">
    {phase.outputs.map((output, i) => (
      <div
        key={`out-${output.name}-${i}`}
        className="flex items-center gap-1 rounded px-2 py-1"
        style={{ background: "var(--bg-surface-hover)" }}
      >
        {readOnly ? (
          <>
            <span className="flex-1 font-mono text-[10px]" style={{ color: "var(--text-secondary)" }}>
              {output.name}
            </span>
            <span className="text-[9px]" style={{ color: "var(--text-muted)" }}>{output.type}</span>
          </>
        ) : (
          <>
            <input
              value={output.name}
              onChange={(e) => {
                const updated = [...phase.outputs];
                updated[i] = { ...output, name: e.target.value.replace(/\s+/g, "_") };
                update({ outputs: updated });
              }}
              className="min-w-0 flex-1 rounded border px-1 py-0.5 font-mono text-[10px]"
              style={selectStyle(false)}
              placeholder="name"
            />
            <select
              value={output.type}
              onChange={(e) => {
                const updated = [...phase.outputs];
                updated[i] = { ...output, type: e.target.value };
                update({ outputs: updated });
              }}
              className="rounded border px-1 py-0.5 text-[9px]"
              style={selectStyle(false)}
            >
              {["markdown", "json", "image", "video", "audio", "document"].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <button
              onClick={() => update({ outputs: phase.outputs.filter((_, idx) => idx !== i) })}
              className="rounded px-1 text-[10px] hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
            >
              x
            </button>
          </>
        )}
      </div>
    ))}
    {!readOnly && (
      <button
        onClick={() =>
          update({
            outputs: [
              ...phase.outputs,
              { name: "new_output", type: "markdown", path: `output/${phase.id}/new_output.md` },
            ],
          })
        }
        className="w-full rounded border border-dashed py-1 text-[10px] hover:opacity-80"
        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
      >
        + Add Output
      </button>
    )}
  </div>
</Field>
```

- [ ] **Step 2: Add input editing section to PropertyPanel**

Replace the read-only inputs section (lines 233-248) with an interactive version:

```typescript
{/* Inputs — Editable */}
<Field label={`Inputs (${phase.inputs.length})`}>
  <div className="flex flex-col gap-1">
    {phase.inputs.map((input, i) => (
      <div
        key={`in-${input.name}-${i}`}
        className="flex items-center gap-1 rounded px-2 py-1"
        style={{ background: "var(--bg-surface-hover)" }}
      >
        {readOnly ? (
          <>
            <span className="flex-1 font-mono text-[10px]" style={{ color: "var(--text-secondary)" }}>
              {input.name}
            </span>
            <span className="text-[9px]" style={{ color: "var(--text-muted)" }}>
              &larr; {input.from}
            </span>
          </>
        ) : (
          <>
            <input
              value={input.name}
              onChange={(e) => {
                const updated = [...phase.inputs];
                updated[i] = { ...input, name: e.target.value.replace(/\s+/g, "_") };
                update({ inputs: updated });
              }}
              className="min-w-0 flex-1 rounded border px-1 py-0.5 font-mono text-[10px]"
              style={selectStyle(false)}
              placeholder="name"
            />
            <input
              value={input.from}
              onChange={(e) => {
                const updated = [...phase.inputs];
                updated[i] = { ...input, from: e.target.value };
                update({ inputs: updated });
              }}
              className="min-w-0 flex-1 rounded border px-1 py-0.5 font-mono text-[10px]"
              style={selectStyle(false)}
              placeholder="phase.output"
            />
            <button
              onClick={() => update({ inputs: phase.inputs.filter((_, idx) => idx !== i) })}
              className="rounded px-1 text-[10px] hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
            >
              x
            </button>
          </>
        )}
      </div>
    ))}
    {!readOnly && (
      <button
        onClick={() =>
          update({
            inputs: [...phase.inputs, { name: "new_input", from: "" }],
          })
        }
        className="w-full rounded border border-dashed py-1 text-[10px] hover:opacity-80"
        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
      >
        + Add Input
      </button>
    )}
  </div>
</Field>
```

- [ ] **Step 3: Verify visually**

Run: `pnpm dev`
1. Navigate to Tasks tab, open Graph, switch to Edit mode
2. Click a phase node
3. Verify inputs and outputs show editable fields with name, type/from, and remove button
4. Verify "+ Add Output" and "+ Add Input" buttons work
5. Verify removing an output works

- [ ] **Step 4: Commit**

```bash
git add src/components/pack-editor/PropertyPanel.tsx
git commit -m "feat(graph): add inline input/output CRUD to PropertyPanel"
```

---

### Task 4: Upgrade NodePalette with phase templates

**Files:**
- Modify: `src/components/pack-editor/NodePalette.tsx`

- [ ] **Step 1: Replace minimal NodePalette with template gallery**

Replace `src/components/pack-editor/NodePalette.tsx` entirely:

```typescript
import type { PhaseDefinition } from "./types";

interface Template {
  label: string;
  icon: string;
  description: string;
  phase: Omit<PhaseDefinition, "id">;
}

const TEMPLATES: Template[] = [
  {
    label: "Agent Phase",
    icon: "🤖",
    description: "Standard agent-executed phase",
    phase: {
      department: "dev",
      guidance: "",
      inputs: [],
      outputs: [{ name: "result", type: "markdown", path: "" }],
    },
  },
  {
    label: "Planning Phase",
    icon: "📋",
    description: "Produces a JSON strategy/plan",
    phase: {
      department: "planning",
      guidance: "",
      inputs: [],
      outputs: [{ name: "plan", type: "json", path: "" }],
    },
  },
  {
    label: "QA Gate",
    icon: "✅",
    description: "Review phase with approval gate",
    phase: {
      department: "qa",
      guidance: "",
      gate: "user_approval",
      inputs: [{ name: "artifact", from: "" }],
      outputs: [{ name: "review", type: "json", path: "" }],
    },
  },
  {
    label: "Server Phase",
    icon: "⚡",
    description: "Connector-executed (no agent)",
    phase: {
      department: "dev",
      guidance: "",
      capability_mode: "server",
      inputs: [{ name: "input", from: "" }],
      outputs: [{ name: "output", type: "json", path: "" }],
    },
  },
  {
    label: "Fan-out Crawler",
    icon: "🕸",
    description: "Parallel execution from array",
    phase: {
      department: "dev",
      guidance: "",
      fan_out: { count_from: "" },
      inputs: [{ name: "strategy", from: "" }],
      outputs: [{ name: "findings", type: "markdown", path: "" }],
    },
  },
  {
    label: "Blank Phase",
    icon: "○",
    description: "Empty phase, configure manually",
    phase: {
      department: "dev",
      guidance: "",
      inputs: [],
      outputs: [],
    },
  },
];

function generateId(label: string): string {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `${base}_${Date.now().toString(36).slice(-4)}`;
}

interface NodePaletteProps {
  onAddPhase: (phase: PhaseDefinition) => void;
}

export function NodePalette({ onAddPhase }: NodePaletteProps) {
  return (
    <div
      className="flex w-[180px] flex-col gap-1 rounded-lg border p-2"
      style={{
        background: "var(--bg-surface-solid)",
        borderColor: "var(--border-strong)",
        boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
      }}
    >
      <div
        className="mb-1 text-[9px] font-semibold uppercase tracking-wider"
        style={{ color: "var(--text-muted)" }}
      >
        Add Phase
      </div>
      {TEMPLATES.map((template) => (
        <button
          key={template.label}
          onClick={() => {
            const id = generateId(template.label);
            onAddPhase({
              id,
              ...template.phase,
              guidance: `guidance/${id}.{lang}.md`,
              outputs: template.phase.outputs.map((o) => ({
                ...o,
                path: o.path || `output/${id}/${o.name}.${o.type === "json" ? "json" : "md"}`,
              })),
            });
          }}
          className="flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors hover:brightness-110"
          style={{ background: "var(--bg-surface-hover)" }}
        >
          <span className="text-sm">{template.icon}</span>
          <div className="min-w-0">
            <div className="text-[10px] font-medium" style={{ color: "var(--text-primary)" }}>
              {template.label}
            </div>
            <div className="truncate text-[8px]" style={{ color: "var(--text-muted)" }}>
              {template.description}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Verify visually**

Run: `pnpm dev`
1. Navigate to Tasks tab, open Graph, switch to Builder mode
2. Verify the palette shows 6 templates instead of a single "+ Phase" button
3. Click "QA Gate" — verify a new phase appears with `gate: "user_approval"` and an input
4. Click "Fan-out Crawler" — verify it creates a phase with `fan_out` config

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/NodePalette.tsx
git commit -m "feat(graph): replace NodePalette button with template gallery"
```

---

### Task 5: Add validation indicators to PhaseNode

**Files:**
- Modify: `src/components/pack-editor/nodes/PhaseNode.tsx`
- Modify: `src/components/pack-editor/GraphCanvas.tsx`
- Modify: `src/components/pack-editor/types.ts`

- [ ] **Step 1: Extend PhaseNodeData to include validation errors**

In `src/components/pack-editor/pack-deserializer.ts`, add to the `PhaseNodeData` interface:

```typescript
export interface PhaseNodeData {
  phase: PhaseDefinition;
  packKey: string;
  guidanceLanguages: string[];
  validationErrors?: ValidationError[];
}
```

Import `ValidationError` from `./types`.

- [ ] **Step 2: Inject validation state in GraphCanvas**

In `src/components/pack-editor/GraphCanvas.tsx`, add a new prop and merge validation into nodes:

```typescript
interface GraphCanvasProps {
  packKey: string;
  executionState?: ExecutionState | null;
  editorMode?: boolean;
  validationErrors?: Map<string, ValidationError[]>;
  onNodeSelect?: (nodeId: string | null) => void;
  onConnect?: (sourcePhaseId: string, outputName: string, targetPhaseId: string, inputName: string) => void;
}
```

In the `nodesWithExecution` memo, also inject validation:

```typescript
const nodesWithState = useMemo(() => {
  let result = nodes;
  if (executionState) {
    result = result.map((node) => {
      const phaseExec = executionState.phases.get(node.id);
      if (!phaseExec) return node;
      return { ...node, data: { ...node.data, executionState: phaseExec } };
    });
  }
  if (validationErrors) {
    result = result.map((node) => {
      const errors = validationErrors.get(node.id);
      if (!errors || errors.length === 0) return node;
      return { ...node, data: { ...node.data, validationErrors: errors } };
    });
  }
  return result;
}, [nodes, executionState, validationErrors]);
```

- [ ] **Step 3: Add error indicator to PhaseNode**

In `src/components/pack-editor/nodes/PhaseNode.tsx`, after extracting `exec`, also extract validation:

```typescript
const validationErrors = (data as Record<string, unknown>).validationErrors as ValidationError[] | undefined;
const hasErrors = validationErrors && validationErrors.length > 0;
```

Add a red border override when there are errors (after the existing `borderColor` logic):

```typescript
const borderColor = hasErrors
  ? "#ef4444"
  : exec
    ? (STATUS_BORDER[exec.status] ?? "var(--border-strong)")
    : /* ... existing logic ... */;

const boxShadow = hasErrors
  ? "0 0 12px rgba(239,68,68,0.3)"
  : /* ... existing logic ... */;
```

Add an error badge in the header, after the department badge:

```typescript
{hasErrors && (
  <span
    className="rounded px-1 py-0.5 text-[7px] font-semibold"
    style={{
      background: "rgba(239, 68, 68, 0.15)",
      color: "#ef4444",
      border: "1px solid rgba(239, 68, 68, 0.3)",
    }}
    title={validationErrors.map((e) => e.message).join("\n")}
  >
    {validationErrors.length} error{validationErrors.length > 1 ? "s" : ""}
  </span>
)}
```

- [ ] **Step 4: Verify visually**

Run: `pnpm dev`
1. Open Graph in Edit mode
2. Add a phase with an input referencing `nonexistent.output`
3. Verify the phase node shows a red border and error badge

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/nodes/PhaseNode.tsx src/components/pack-editor/GraphCanvas.tsx src/components/pack-editor/pack-deserializer.ts
git commit -m "feat(graph): add validation error indicators to phase nodes"
```

---

### Task 6: Create standalone WorkflowEditorPage

**Files:**
- Create: `src/components/workflow-editor/WorkflowEditorPage.tsx`
- Create: `src/components/workflow-editor/WorkflowToolbar.tsx`
- Create: `src/components/workflow-editor/WorkflowPackSelector.tsx`
- Modify: `src/components/OctoOfficeTopBar.tsx` (add Workflows tab)

This is the largest task: extracting the graph UI from TaskBoard into its own dedicated page with a proper layout.

- [ ] **Step 1: Create WorkflowPackSelector**

Create `src/components/workflow-editor/WorkflowPackSelector.tsx`:

```typescript
import { useEffect, useState } from "react";

interface PackEntry {
  key: string;
  name: string;
  source: "built-in" | "community";
  icon?: string;
}

interface WorkflowPackSelectorProps {
  activePackKey: string | null;
  onSelect: (key: string) => void;
}

export function WorkflowPackSelector({ activePackKey, onSelect }: WorkflowPackSelectorProps) {
  const [packs, setPacks] = useState<PackEntry[]>([]);

  useEffect(() => {
    fetch("/api/ops/workflow-packs/registry")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setPacks(
            data.map((p: Record<string, unknown>) => ({
              key: String(p.key ?? ""),
              name: String((p.name as Record<string, string>)?.en ?? p.key ?? ""),
              source: (p.source as "built-in" | "community") ?? "built-in",
              icon: typeof p.icon === "string" ? p.icon : undefined,
            })),
          );
        }
      })
      .catch(() => {});
  }, []);

  return (
    <select
      value={activePackKey ?? ""}
      onChange={(e) => onSelect(e.target.value)}
      className="rounded-lg border px-3 py-1.5 text-xs font-medium"
      style={{
        borderColor: "var(--border-strong)",
        background: "var(--bg-surface-solid)",
        color: "var(--text-primary)",
      }}
    >
      <option value="" disabled>
        Select Workflow Pack...
      </option>
      {packs.map((p) => (
        <option key={p.key} value={p.key}>
          {p.icon ? `${p.icon} ` : ""}{p.name} ({p.source})
        </option>
      ))}
    </select>
  );
}
```

- [ ] **Step 2: Create WorkflowToolbar**

Create `src/components/workflow-editor/WorkflowToolbar.tsx`:

```typescript
import type { ValidationError } from "../pack-editor/types";

type Mode = "view" | "edit";

interface WorkflowToolbarProps {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isDirty: boolean;
  onSave: () => void;
  onPreview: () => void;
  errors: ValidationError[];
  monitorEnabled: boolean;
  onMonitorToggle: () => void;
}

export function WorkflowToolbar({
  mode,
  onModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isDirty,
  onSave,
  onPreview,
  errors,
  monitorEnabled,
  onMonitorToggle,
}: WorkflowToolbarProps) {
  return (
    <div
      className="flex items-center gap-2 border-b px-3 py-1.5"
      style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}
    >
      {/* Mode toggle */}
      <div className="flex overflow-hidden rounded-lg border" style={{ borderColor: "var(--border-strong)" }}>
        {(["view", "edit"] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => onModeChange(m)}
            className="px-3 py-1 text-[10px] font-medium capitalize"
            style={{
              background: mode === m ? "var(--accent-dim)" : "var(--bg-surface-solid)",
              color: mode === m ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {m === "view" ? "View" : "Edit"}
          </button>
        ))}
      </div>

      {/* View mode: monitor toggle */}
      {mode === "view" && (
        <button
          onClick={onMonitorToggle}
          className="rounded-lg border px-2 py-1 text-[10px] font-medium"
          style={{
            borderColor: monitorEnabled ? "var(--accent)" : "var(--border-strong)",
            background: monitorEnabled ? "var(--accent-dim)" : "var(--bg-surface-solid)",
            color: monitorEnabled ? "var(--accent)" : "var(--text-muted)",
          }}
        >
          Live Monitor
        </button>
      )}

      {/* Edit mode: undo/redo + save */}
      {mode === "edit" && (
        <>
          <div className="flex gap-0.5">
            <button
              onClick={onUndo}
              disabled={!canUndo}
              className="rounded px-2 py-1 text-xs disabled:opacity-30"
              style={{ color: "var(--text-secondary)" }}
              title="Undo (Ctrl+Z)"
            >
              ↶
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              className="rounded px-2 py-1 text-xs disabled:opacity-30"
              style={{ color: "var(--text-secondary)" }}
              title="Redo (Ctrl+Shift+Z)"
            >
              ↷
            </button>
          </div>

          <button
            onClick={onPreview}
            className="rounded-lg border px-2 py-1 text-[10px] font-medium"
            style={{
              borderColor: "var(--border-strong)",
              background: "var(--bg-surface-solid)",
              color: "var(--text-muted)",
            }}
          >
            JSON
          </button>

          <button
            onClick={onSave}
            disabled={!isDirty}
            className="rounded-lg border px-3 py-1 text-[10px] font-medium disabled:opacity-30"
            style={{
              borderColor: isDirty ? "var(--accent)" : "var(--border-strong)",
              background: isDirty ? "var(--accent-dim)" : "var(--bg-surface-solid)",
              color: isDirty ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            Save
          </button>
        </>
      )}

      {/* Validation status */}
      {mode === "edit" && errors.length > 0 && (
        <span
          className="ml-auto rounded-full px-2 py-0.5 text-[9px] font-medium"
          style={{ background: "rgba(239,68,68,0.15)", color: "#ef4444" }}
          title={errors.map((e) => e.message).join("\n")}
        >
          {errors.length} issue{errors.length > 1 ? "s" : ""}
        </span>
      )}

      {mode === "edit" && errors.length === 0 && (
        <span
          className="ml-auto rounded-full px-2 py-0.5 text-[9px] font-medium"
          style={{ background: "rgba(52,211,153,0.15)", color: "var(--accent)" }}
        >
          Valid
        </span>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Create WorkflowEditorPage**

Create `src/components/workflow-editor/WorkflowEditorPage.tsx`:

```typescript
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { fetchPackDefinition, savePackDefinition } from "../../api/workflow-packs";
import { usePackEditorState } from "../pack-editor/hooks/usePackEditorState";
import { usePackSerializer } from "../pack-editor/hooks/usePackSerializer";
import { usePackValidator } from "../pack-editor/hooks/usePackValidator";
import { useExecutionSync } from "../pack-editor/hooks/useExecutionSync";
import { PropertyPanel } from "../pack-editor/PropertyPanel";
import { PreviewPanel } from "../pack-editor/PreviewPanel";
import { NodePalette } from "../pack-editor/NodePalette";
import { PackMetaPanel } from "../pack-editor/PackMetaPanel";
import type { PackDefinitionResponse } from "../pack-editor/types";
import type { SubTask } from "../../types";
import { WorkflowToolbar } from "./WorkflowToolbar";
import { WorkflowPackSelector } from "./WorkflowPackSelector";

const GraphCanvas = lazy(() =>
  import("../pack-editor/GraphCanvas").then((m) => ({ default: m.GraphCanvas })),
);

type Mode = "view" | "edit";

interface WorkflowEditorPageProps {
  subtasks: SubTask[];
  activePackKey?: string;
}

export function WorkflowEditorPage({ subtasks, activePackKey: initialPackKey }: WorkflowEditorPageProps) {
  const [packKey, setPackKey] = useState<string>(initialPackKey ?? "");
  const [mode, setMode] = useState<Mode>("view");
  const [showPreview, setShowPreview] = useState(false);
  const [showPackMeta, setShowPackMeta] = useState(false);
  const [monitorEnabled, setMonitorEnabled] = useState(false);

  const editor = usePackEditorState();
  const serialized = usePackSerializer(editor.state);
  const { errors, errorsByPhase, hasErrors } = usePackValidator(editor.state.phases);
  const executionState = useExecutionSync(monitorEnabled ? null : null, subtasks); // TODO: wire task selector

  // Load pack when selected or switching to edit mode
  useEffect(() => {
    if (packKey && (mode === "edit" || mode === "view")) {
      if (editor.state.packKey !== packKey) {
        fetchPackDefinition(packKey)
          .then((data) => editor.loadPack(data as unknown as PackDefinitionResponse))
          .catch((err) => console.warn("Failed to load pack:", err));
      }
    }
  }, [packKey, mode, editor.state.packKey, editor.loadPack]);

  const selectedPhase = editor.state.selectedNodeId
    ? editor.state.phases.find((p) => p.id === editor.state.selectedNodeId)
    : null;

  const isEditing = mode === "edit";

  const handleSave = useCallback(() => {
    if (!packKey || !serialized) return;
    savePackDefinition(packKey, serialized)
      .then(() => editor.setDirty(false))
      .catch((err) => console.error("Save failed:", err));
  }, [packKey, serialized, editor.setDirty]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isEditing) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        editor.undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && e.shiftKey) {
        e.preventDefault();
        editor.redo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isEditing, editor.undo, editor.redo, handleSave]);

  if (!packKey) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4" style={{ background: "var(--bg-base)" }}>
        <div
          className="text-xs font-medium uppercase tracking-wider"
          style={{ color: "var(--text-muted)", fontFamily: "'Press Start 2P', monospace", fontSize: 10 }}
        >
          Workflow Editor
        </div>
        <div className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Select a workflow pack to get started
        </div>
        <WorkflowPackSelector activePackKey={null} onSelect={setPackKey} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--bg-base)" }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }}>
        <div
          className="text-[10px] font-medium uppercase tracking-wider"
          style={{ color: "var(--text-muted)", fontFamily: "'Press Start 2P', monospace" }}
        >
          Workflows
        </div>
        <WorkflowPackSelector activePackKey={packKey} onSelect={setPackKey} />
        {isEditing && (
          <button
            onClick={() => setShowPackMeta((v) => !v)}
            className="rounded-lg border px-2 py-1 text-[10px] font-medium"
            style={{
              borderColor: showPackMeta ? "var(--accent)" : "var(--border-strong)",
              background: showPackMeta ? "var(--accent-dim)" : "var(--bg-surface-solid)",
              color: showPackMeta ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            Pack Settings
          </button>
        )}
      </div>

      {/* Toolbar */}
      <WorkflowToolbar
        mode={mode}
        onModeChange={setMode}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onUndo={editor.undo}
        onRedo={editor.redo}
        isDirty={editor.state.dirty}
        onSave={handleSave}
        onPreview={() => setShowPreview((v) => !v)}
        errors={errors}
        monitorEnabled={monitorEnabled}
        onMonitorToggle={() => setMonitorEnabled((v) => !v)}
      />

      {/* Main content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Graph canvas */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div className="absolute inset-0">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-xs" style={{ color: "var(--text-muted)" }}>
                  Loading graph...
                </div>
              }
            >
              <GraphCanvas
                packKey={packKey}
                executionState={monitorEnabled ? executionState : undefined}
                editorMode={isEditing}
                validationErrors={isEditing ? errorsByPhase : undefined}
                onNodeSelect={editor.selectNode}
                onConnect={isEditing ? (src, out, tgt, inp) => editor.connectPorts(tgt, inp, `${src}.${out}`) : undefined}
              />
            </Suspense>
          </div>

          {/* Phase palette (edit mode) */}
          {isEditing && (
            <div className="absolute left-2 top-2 z-10">
              <NodePalette onAddPhase={editor.addPhase} />
            </div>
          )}

          {/* Preview overlay */}
          {showPreview && isEditing && (
            <PreviewPanel
              packKey={packKey}
              definition={serialized}
              readOnly={false}
              onSaved={() => editor.setDirty(false)}
              onClose={() => setShowPreview(false)}
            />
          )}
        </div>

        {/* Side panels */}
        {isEditing && showPackMeta && (
          <PackMetaPanel
            state={editor.state}
            readOnly={false}
            onUpdate={(updates) => {
              if (updates.input !== undefined) {
                editor.updateInput(updates.input);
              } else {
                const { packMeta, costProfile, qaRules } = updates;
                editor.updatePackMeta({ packMeta, costProfile, qaRules });
              }
            }}
            onClose={() => setShowPackMeta(false)}
          />
        )}
        {isEditing && !showPackMeta && selectedPhase && (
          <PropertyPanel
            packKey={packKey}
            phase={selectedPhase}
            readOnly={false}
            onUpdate={editor.updatePhase}
            onClose={() => editor.selectNode(null)}
          />
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify the component renders**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 5: Commit**

```bash
git add src/components/workflow-editor/
git commit -m "feat(graph): create standalone WorkflowEditorPage with toolbar, pack selector, undo/redo, and validation"
```

---

### Task 7: Wire WorkflowEditorPage into OctoOfficeTopBar navigation

**Files:**
- Modify: `src/components/OctoOfficeTopBar.tsx` (add Workflows tab)
- Modify: app-level routing to render WorkflowEditorPage for the Workflows tab

- [ ] **Step 1: Find where navigation tabs are defined in OctoOfficeTopBar**

Read `src/components/OctoOfficeTopBar.tsx` and locate the tab definitions array. The current tabs are: Office, Tasks, Ops, Roster, Library, Projects, Settings.

- [ ] **Step 2: Add "Workflows" tab after "Tasks"**

In the tabs array, add a new entry:

```typescript
{ id: "workflows", label: { en: "Workflows", ko: "워크플로우", ja: "ワークフロー", zh: "Workflows", de: "Workflows" }, icon: "◇" },
```

- [ ] **Step 3: Wire the tab to render WorkflowEditorPage**

In the app-level component that switches on active tab (likely `src/app/App.tsx` or similar), add a case for the `"workflows"` tab that renders `<WorkflowEditorPage />` with the current subtasks and activePackKey from app state.

- [ ] **Step 4: Verify navigation works**

Run: `pnpm dev`
1. Verify "Workflows" tab appears in the top bar after "Tasks"
2. Click it — should show the pack selector empty state
3. Select a pack — graph should render
4. Switch to Edit mode — toolbar, palette, and panels should appear
5. Ctrl+Z/Ctrl+Shift+Z should undo/redo

- [ ] **Step 5: Commit**

```bash
git add src/components/OctoOfficeTopBar.tsx src/app/
git commit -m "feat(graph): add Workflows tab to OctoOfficeTopBar navigation"
```

---

### Task 8: Clean up TaskBoard — remove graph UI

**Files:**
- Modify: `src/components/TaskBoard.tsx`

- [ ] **Step 1: Remove graph-related imports and state from TaskBoard**

Remove these imports:
- `useExecutionSync`
- `usePackEditorState`
- `usePackSerializer`
- `PropertyPanel`
- `PreviewPanel`
- `NodePalette`
- `PackMetaPanel`
- `CreatePackDialog`
- `GraphCanvas` lazy import
- `EditorMode`, `PackDefinitionResponse` types

Remove these state variables:
- `showGraph`, `monitorTaskId`
- `graphMode`, `showPreview`, `showPackMeta`, `showCreatePack`
- `editor`, `serialized`, `isEditorMode`, `selectedPhase`
- `pipelineTasks`, `executionState`

- [ ] **Step 2: Remove all graph-related JSX**

Remove:
- The "Graph" toggle button
- The pipeline task selector dropdown
- The mode toggle (visualizer/monitor/editor/builder)
- The "Pack" and "JSON" buttons
- The "+ New Pack" button
- The entire `{showGraph && activePackKey ? (...)` conditional block
- The `CreatePackDialog` component at the bottom

Keep only the Kanban board (the `else` branch of the showGraph conditional becomes the only rendering path).

- [ ] **Step 3: Verify TaskBoard still works**

Run: `pnpm dev`
1. Navigate to Tasks tab
2. Verify the Kanban board renders correctly without graph UI
3. Verify no console errors

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 4: Commit**

```bash
git add src/components/TaskBoard.tsx
git commit -m "refactor(tasks): remove graph UI from TaskBoard, now in dedicated Workflows tab"
```

---

### Task 9: Collapse Editor/Builder modes in the new Workflows page

**Files:**
- Modify: `src/components/workflow-editor/WorkflowEditorPage.tsx`

The old system had "Editor" (edit existing) and "Builder" (create new) as separate modes. In the new system, "Edit" mode always shows the NodePalette — there's no reason to hide it when editing an existing pack. The palette is now a template gallery (Task 4), not just a "+ Phase" button.

- [ ] **Step 1: Verify Edit mode shows NodePalette by default**

In `WorkflowEditorPage.tsx`, confirm the palette renders whenever `isEditing` is true (no separate "builder" condition). This should already be the case from Task 6.

- [ ] **Step 2: Add "New Pack" button to header**

In the header section of `WorkflowEditorPage.tsx`, add a button next to the pack selector:

```typescript
<button
  onClick={() => {/* TODO: CreatePackDialog */}}
  className="rounded-lg border px-2 py-1 text-[10px] font-medium"
  style={{
    borderColor: "var(--status-working)",
    background: "var(--status-working-bg)",
    color: "var(--status-working)",
  }}
>
  + New Pack
</button>
```

- [ ] **Step 3: Add built-in pack read-only enforcement**

In `WorkflowEditorPage.tsx`, check `editor.state.source` — if `"built-in"`, make the PropertyPanel and PackMetaPanel read-only and show a hint:

```typescript
const isReadOnly = editor.state.source === "built-in";
```

Pass `readOnly={isReadOnly}` to PropertyPanel and PackMetaPanel. Add a subtle banner when read-only:

```typescript
{isEditing && isReadOnly && (
  <div
    className="px-3 py-1 text-center text-[9px]"
    style={{ background: "rgba(250,204,21,0.1)", color: "#facc15", borderBottom: "1px solid rgba(250,204,21,0.2)" }}
  >
    Built-in pack (read-only). Duplicate to community to edit.
  </div>
)}
```

- [ ] **Step 4: Verify**

Run: `pnpm dev`
1. Select a built-in pack, switch to Edit — should show read-only banner
2. Verify palette is visible in Edit mode for community packs

- [ ] **Step 5: Commit**

```bash
git add src/components/workflow-editor/WorkflowEditorPage.tsx
git commit -m "feat(graph): enforce read-only for built-in packs, always show palette in edit mode"
```

---

### Task 10: End-to-end verification

- [ ] **Step 1: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Run linter**

Run: `pnpm lint`
Expected: No errors (or only pre-existing ones)

- [ ] **Step 3: Run all unit tests**

Run: `pnpm test`
Expected: All pass

- [ ] **Step 4: Manual smoke test**

1. Start dev server: `pnpm dev`
2. Click "Workflows" tab — see empty state with pack selector
3. Select "development" pack — graph renders in View mode
4. Toggle "Live Monitor" — no crash (may not show data without running task)
5. Switch to Edit mode:
   - NodePalette with 6 templates appears
   - Click "QA Gate" template — new node appears
   - Click the new node — PropertyPanel opens
   - Add an output — appears in panel and on node
   - Connect nodes by dragging
   - Press Ctrl+Z — undo works
   - Press Ctrl+Shift+Z — redo works
   - Make a broken ref — node shows red error border
   - Click "Save" — saves successfully
6. Select a built-in pack — read-only banner appears, editing blocked
7. Switch back to Tasks tab — Kanban board works without graph UI

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "test: verify graph editor overhaul end-to-end"
```
