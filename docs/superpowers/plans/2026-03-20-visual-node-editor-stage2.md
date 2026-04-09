# Visual Node Editor — Stage 2: Execution Monitor

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overlay live task execution status on the graph — nodes change appearance as phases progress through pending → in_progress → done/skipped/blocked, with a task selector and animated edges.

**Architecture:** A new `useExecutionSync` hook subscribes to the existing `subtask_update` WebSocket events via the `useWebSocket` hook already available in the app. Pipeline subtask titles (`[pipeline:phaseId]`) are parsed to map status updates to graph nodes. The existing `GraphCanvas` gets an optional `executionState` prop that triggers visual state changes on PhaseNode and FanOutGroup. A task selector dropdown in the TaskBoard header lets users pick which running task to monitor.

**Tech Stack:** React 19, React Flow (`@xyflow/react`), WebSocket (existing `useWebSocket` hook), TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-03-20-visual-node-editor-design.md` — Stage 2

**Builds on:** Stage 1 code in `src/components/pack-editor/`

---

## File Structure

| File | Responsibility |
|------|---------------|
| `src/components/pack-editor/hooks/useExecutionSync.ts` | Parse subtasks into phase execution state map |
| `src/components/pack-editor/execution-types.ts` | PhaseExecutionState, ExecutionState types |
| `src/components/pack-editor/nodes/PhaseNode.tsx` | Add execution state visual overlay (6 states) |
| `src/components/pack-editor/nodes/FanOutGroup.tsx` | Add fan-out progress (e.g. "2/3 done") |
| `src/components/pack-editor/edges/ArtifactEdge.tsx` | Animated dashes for active edges |
| `src/components/pack-editor/GraphCanvas.tsx` | Accept executionState prop, pass to nodes/edges |
| `src/components/TaskBoard.tsx` | Add task selector dropdown, wire execution state |
| `src/components/pack-editor/__tests__/useExecutionSync.test.ts` | Unit tests for subtask→phase mapping |

---

### Task 1: Add execution types

**Files:**
- Create: `src/components/pack-editor/execution-types.ts`

- [ ] **Step 1: Create execution type definitions**

Create `src/components/pack-editor/execution-types.ts`:

```typescript
import type { SubTaskStatus } from "../../types";

export interface PhaseExecutionState {
  phaseId: string;
  status: SubTaskStatus;
  /** For fan-out phases: individual instance statuses */
  instances?: Array<{ index: number; status: SubTaskStatus; agentId?: string | null }>;
  /** Total fan-out instances */
  totalInstances?: number;
  /** Completed fan-out instances */
  doneInstances?: number;
  /** Agent assigned to this phase */
  agentId?: string | null;
  /** When the phase started (ms timestamp) */
  startedAt?: number | null;
  /** When the phase completed (ms timestamp) */
  completedAt?: number | null;
}

export interface ExecutionState {
  taskId: string;
  phases: Map<string, PhaseExecutionState>;
}

/**
 * Parse a pipeline subtask title to extract phase ID and optional fan-out index.
 * Returns null for non-pipeline subtasks.
 *
 * Examples:
 *   "[pipeline:concept]" → { phaseId: "concept", index: undefined }
 *   "[pipeline:crawl:2]" → { phaseId: "crawl", index: 2 }
 *   "[pipeline:__input__]" → null (metadata, ignored)
 *   "Regular subtask" → null
 */
export function parsePipelineTitle(
  title: string,
): { phaseId: string; index?: number } | null {
  const match = title.match(/^\[pipeline:([^\]]+)\]$/);
  if (!match) return null;

  const raw = match[1];
  if (raw === "__input__") return null;

  const colonIdx = raw.indexOf(":");
  if (colonIdx === -1) return { phaseId: raw };

  const phaseId = raw.slice(0, colonIdx);
  const index = parseInt(raw.slice(colonIdx + 1), 10);
  return { phaseId, index: isNaN(index) ? undefined : index };
}
```

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/execution-types.ts
git commit -m "feat: add execution monitor types and pipeline title parser"
```

---

### Task 2: Implement useExecutionSync hook with tests

**Files:**
- Create: `src/components/pack-editor/hooks/useExecutionSync.ts`
- Test: `src/components/pack-editor/__tests__/useExecutionSync.test.ts`

- [ ] **Step 1: Write the test**

Create `src/components/pack-editor/__tests__/useExecutionSync.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { parsePipelineTitle, buildExecutionState } from "../hooks/useExecutionSync";
import type { SubTask } from "../../../types";

describe("parsePipelineTitle", () => {
  it("parses simple phase title", () => {
    expect(parsePipelineTitle("[pipeline:concept]")).toEqual({ phaseId: "concept" });
  });

  it("parses fan-out instance title", () => {
    expect(parsePipelineTitle("[pipeline:crawl:2]")).toEqual({ phaseId: "crawl", index: 2 });
  });

  it("ignores __input__ metadata", () => {
    expect(parsePipelineTitle("[pipeline:__input__]")).toBeNull();
  });

  it("ignores non-pipeline subtasks", () => {
    expect(parsePipelineTitle("Regular subtask")).toBeNull();
  });
});

function makeSub(title: string, status: string, agentId?: string | null, completedAt?: number | null): SubTask {
  return {
    id: Math.random().toString(),
    task_id: "task-1",
    title,
    description: null,
    status: status as SubTask["status"],
    assigned_agent_id: agentId ?? null,
    blocked_reason: null,
    cli_tool_use_id: null,
    created_at: 1000,
    completed_at: completedAt ?? null,
  };
}

describe("buildExecutionState", () => {
  it("maps simple subtasks to phase states", () => {
    const subtasks = [
      makeSub("[pipeline:__input__]", "done"),
      makeSub("[pipeline:planning]", "done", "agent-1", 2000),
      makeSub("[pipeline:crawl]", "in_progress", "agent-2"),
      makeSub("[pipeline:synthesis]", "blocked"),
    ];

    const state = buildExecutionState("task-1", subtasks);
    expect(state.taskId).toBe("task-1");
    expect(state.phases.get("planning")?.status).toBe("done");
    expect(state.phases.get("planning")?.completedAt).toBe(2000);
    expect(state.phases.get("crawl")?.status).toBe("in_progress");
    expect(state.phases.get("crawl")?.agentId).toBe("agent-2");
    expect(state.phases.get("synthesis")?.status).toBe("blocked");
    expect(state.phases.has("__input__")).toBe(false);
  });

  it("aggregates fan-out instances", () => {
    const subtasks = [
      makeSub("[pipeline:crawl]", "done"),
      makeSub("[pipeline:crawl:1]", "done"),
      makeSub("[pipeline:crawl:2]", "in_progress"),
    ];

    const state = buildExecutionState("task-1", subtasks);
    const crawl = state.phases.get("crawl")!;
    expect(crawl.totalInstances).toBe(3);
    expect(crawl.doneInstances).toBe(2);
    expect(crawl.status).toBe("in_progress"); // not all done yet
  });

  it("marks fan-out as done when all instances complete", () => {
    const subtasks = [
      makeSub("[pipeline:crawl]", "done"),
      makeSub("[pipeline:crawl:1]", "done"),
      makeSub("[pipeline:crawl:2]", "done"),
    ];

    const state = buildExecutionState("task-1", subtasks);
    expect(state.phases.get("crawl")?.status).toBe("done");
    expect(state.phases.get("crawl")?.doneInstances).toBe(3);
  });

  it("filters subtasks by task ID", () => {
    const subtasks = [
      makeSub("[pipeline:planning]", "done"),
      { ...makeSub("[pipeline:crawl]", "in_progress"), task_id: "other-task" },
    ];

    const state = buildExecutionState("task-1", subtasks);
    expect(state.phases.has("planning")).toBe(true);
    expect(state.phases.has("crawl")).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test -- src/components/pack-editor/__tests__/useExecutionSync.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the hook**

Create `src/components/pack-editor/hooks/useExecutionSync.ts`:

```typescript
import { useMemo } from "react";
import type { SubTask, SubTaskStatus } from "../../../types";
import { parsePipelineTitle, type ExecutionState, type PhaseExecutionState } from "../execution-types";

// Re-export for test convenience
export { parsePipelineTitle };

/**
 * Build execution state from a list of subtasks for a specific task.
 * Pure function — no hooks, testable directly.
 */
export function buildExecutionState(taskId: string, subtasks: SubTask[]): ExecutionState {
  const phases = new Map<string, PhaseExecutionState>();

  // Collect fan-out instances grouped by phaseId
  const fanOutInstances = new Map<string, Array<{ index: number; status: SubTaskStatus; agentId?: string | null }>>();

  for (const sub of subtasks) {
    if (sub.task_id !== taskId) continue;

    const parsed = parsePipelineTitle(sub.title);
    if (!parsed) continue;

    const { phaseId, index } = parsed;

    if (index !== undefined) {
      // Fan-out instance
      if (!fanOutInstances.has(phaseId)) fanOutInstances.set(phaseId, []);
      fanOutInstances.get(phaseId)!.push({ index, status: sub.status, agentId: sub.assigned_agent_id });
    }

    // For the base subtask (no index) or the first encounter, set the phase state
    if (index === undefined || !phases.has(phaseId)) {
      phases.set(phaseId, {
        phaseId,
        status: sub.status,
        agentId: sub.assigned_agent_id,
        startedAt: sub.status !== "pending" && sub.status !== "blocked" ? sub.created_at : null,
        completedAt: sub.completed_at,
      });
    }
  }

  // Merge fan-out instances into phase states
  for (const [phaseId, instances] of fanOutInstances) {
    const base = phases.get(phaseId);
    if (!base) continue;

    // Include the base subtask (index 0) as an instance too
    const allInstances = [
      { index: 0, status: base.status, agentId: base.agentId },
      ...instances,
    ];

    const total = allInstances.length;
    const doneCount = allInstances.filter((i) => i.status === "done" || i.status === "skipped").length;

    // Aggregate status: all done → done, any in_progress → in_progress, else pending/blocked
    let aggregateStatus: SubTaskStatus = "blocked";
    if (doneCount === total) {
      aggregateStatus = "done";
    } else if (allInstances.some((i) => i.status === "in_progress")) {
      aggregateStatus = "in_progress";
    } else if (allInstances.some((i) => i.status === "pending")) {
      aggregateStatus = "pending";
    }

    phases.set(phaseId, {
      ...base,
      status: aggregateStatus,
      instances: allInstances,
      totalInstances: total,
      doneInstances: doneCount,
    });
  }

  return { taskId, phases };
}

/**
 * Hook that derives execution state from subtasks for a given task.
 * Recomputes when subtasks change (driven by WS updates via useRealtimeSync).
 */
export function useExecutionSync(
  taskId: string | null,
  subtasks: SubTask[],
): ExecutionState | null {
  return useMemo(() => {
    if (!taskId) return null;
    return buildExecutionState(taskId, subtasks);
  }, [taskId, subtasks]);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm test -- src/components/pack-editor/__tests__/useExecutionSync.test.ts`
Expected: PASS — all tests green.

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/hooks/useExecutionSync.ts src/components/pack-editor/__tests__/useExecutionSync.test.ts
git commit -m "feat: add useExecutionSync hook — maps subtasks to phase execution state"
```

---

### Task 3: Add execution state visuals to PhaseNode

**Files:**
- Modify: `src/components/pack-editor/nodes/PhaseNode.tsx`

- [ ] **Step 1: Update PhaseNode to accept and render execution state**

In `src/components/pack-editor/nodes/PhaseNode.tsx`, update `PhaseNodeData` import and add execution state rendering.

Add import at top:
```typescript
import type { PhaseExecutionState } from "../execution-types";
```

Update the `PhaseNodeData` usage — the execution state will be passed via `data.executionState`:

After the header div, before the tags section, add the execution state indicator. Replace the entire component with:

```typescript
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { PhaseNodeData } from "../pack-deserializer";
import type { PhaseExecutionState } from "../execution-types";
import { OUTPUT_TYPE_COLORS } from "../types";

function humanize(name: string): string {
  return name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const TYPE_ICONS: Record<string, string> = {
  json: "{ }",
  markdown: "doc",
  image: "img",
  video: "vid",
  audio: "aud",
  document: "doc",
};

const HEADER_HEIGHT = 28;
const PORT_SPACING = 18;

/** Status → border color */
const STATUS_BORDER: Record<string, string> = {
  pending: "var(--border-strong)",
  blocked: "var(--border)",
  in_progress: "var(--accent)",
  done: "var(--status-working)",
  skipped: "var(--border)",
  awaiting_approval: "#facc15",
};

/** Status → glow shadow */
const STATUS_GLOW: Record<string, string> = {
  in_progress: "0 0 12px var(--accent-glow)",
  done: "0 0 8px var(--status-working-glow)",
  awaiting_approval: "0 0 8px rgba(250,204,21,0.2)",
};

/** Status → header badge */
function StatusBadge({ exec }: { exec?: PhaseExecutionState }) {
  if (!exec || exec.status === "pending" || exec.status === "blocked") return null;

  const labels: Record<string, string> = {
    in_progress: "Running...",
    done: "Done",
    skipped: "Skipped",
    awaiting_approval: "Awaiting Approval",
  };

  const colors: Record<string, string> = {
    in_progress: "var(--accent)",
    done: "var(--status-working)",
    skipped: "var(--text-muted)",
    awaiting_approval: "#facc15",
  };

  return (
    <span
      className="rounded px-1 py-0.5 text-[7px] font-medium"
      style={{
        background: `color-mix(in srgb, ${colors[exec.status] ?? "var(--text-muted)"} 15%, transparent)`,
        color: colors[exec.status] ?? "var(--text-muted)",
        animation: exec.status === "in_progress" ? "pulse-opacity 1.5s ease-in-out infinite" : undefined,
      }}
    >
      {labels[exec.status] ?? exec.status}
    </span>
  );
}

export function PhaseNode({ data, selected }: NodeProps) {
  const { phase } = data as unknown as PhaseNodeData;
  const exec = (data as Record<string, unknown>).executionState as PhaseExecutionState | undefined;

  const inputCount = phase.inputs.length;
  const outputCount = phase.outputs.length;
  const maxPorts = Math.max(inputCount, outputCount, 1);
  const hasTags = phase.gate === "user_approval" || phase.capability || phase.skip_when;
  const tagsHeight = hasTags ? 20 : 0;
  const portsHeight = maxPorts * PORT_SPACING + 8;
  const totalHeight = HEADER_HEIGHT + tagsHeight + portsHeight + 4;

  const borderColor = exec
    ? STATUS_BORDER[exec.status] ?? "var(--border-strong)"
    : selected
      ? "var(--accent)"
      : "var(--border-strong)";

  const boxShadow = exec
    ? STATUS_GLOW[exec.status] ?? "0 2px 8px rgba(0,0,0,0.3)"
    : selected
      ? "0 0 12px var(--accent-glow)"
      : "0 2px 8px rgba(0,0,0,0.3)";

  const opacity = exec?.status === "skipped" ? 0.4 : exec?.status === "blocked" || exec?.status === "pending" ? 0.6 : 1;

  return (
    <div
      className="overflow-visible rounded-lg border transition-all"
      style={{
        background: "var(--bg-surface-solid)",
        borderColor,
        boxShadow,
        width: 220,
        height: totalHeight,
        opacity,
      }}
    >
      {/* Input handles + labels (left side) */}
      {phase.inputs.map((input, i) => {
        const top = HEADER_HEIGHT + tagsHeight + 8 + i * PORT_SPACING;
        return (
          <div key={`in-${input.name}`}>
            <Handle
              type="target"
              position={Position.Left}
              id={`input-${input.name}`}
              style={{
                top,
                width: 8,
                height: 8,
                background: "var(--accent)",
                border: "2px solid var(--bg-surface-solid)",
              }}
            />
            <div
              className="absolute text-[8px] leading-none"
              style={{ top: top - 4, left: 10, color: "var(--text-muted)" }}
            >
              {humanize(input.name)}
            </div>
          </div>
        );
      })}

      {/* Output handles + labels (right side) */}
      {phase.outputs.map((output, i) => {
        const top = HEADER_HEIGHT + tagsHeight + 8 + i * PORT_SPACING;
        const color = OUTPUT_TYPE_COLORS[output.type] ?? "var(--accent)";
        return (
          <div key={`out-${output.name}`}>
            <Handle
              type="source"
              position={Position.Right}
              id={`output-${output.name}`}
              style={{
                top,
                width: 8,
                height: 8,
                background: color,
                border: "2px solid var(--bg-surface-solid)",
              }}
            />
            <div
              className="absolute flex items-center gap-1 text-[8px] leading-none"
              style={{ top: top - 4, right: 10, color: "var(--text-muted)" }}
            >
              {humanize(output.name)}
              <span style={{ color: "var(--text-dim)", fontSize: 7 }}>
                {TYPE_ICONS[output.type] ?? output.type}
              </span>
            </div>
          </div>
        );
      })}

      {/* Header */}
      <div
        className="flex items-center gap-1.5 px-2.5"
        style={{
          height: HEADER_HEIGHT,
          background: "var(--accent-dim)",
          borderBottom: "1px solid var(--border)",
          borderRadius: "7px 7px 0 0",
        }}
      >
        {exec?.status === "done" && (
          <span style={{ color: "var(--status-working)", fontSize: 10 }}>✓</span>
        )}
        {exec?.status === "in_progress" && (
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: "var(--accent)", animation: "pulse-opacity 1.5s ease-in-out infinite" }}
          />
        )}
        {exec?.status === "skipped" && (
          <span style={{ color: "var(--text-muted)", fontSize: 9 }}>⊘</span>
        )}
        {exec?.status === "awaiting_approval" && (
          <span style={{ color: "#facc15", fontSize: 9 }}>⏸</span>
        )}
        <span
          className="text-[10px] font-semibold"
          style={{
            color: "var(--text-primary)",
            textDecoration: exec?.status === "skipped" ? "line-through" : undefined,
          }}
        >
          {humanize(phase.id)}
        </span>
        <StatusBadge exec={exec} />
        <span
          className="ml-auto rounded px-1 py-0.5 text-[8px] font-medium"
          style={{ background: "var(--bg-surface-hover)", color: "var(--text-secondary)" }}
        >
          {phase.department}
        </span>
      </div>

      {/* Tags */}
      {hasTags && !exec && (
        <div className="flex flex-wrap gap-1 px-2.5 py-1">
          {phase.gate === "user_approval" && (
            <span
              className="rounded px-1 py-0.5 text-[7px]"
              style={{ background: "rgba(250,204,21,0.12)", color: "#facc15" }}
            >
              Approval
            </span>
          )}
          {phase.capability && (
            <span
              className="rounded px-1 py-0.5 text-[7px]"
              style={{ background: "var(--accent-subtle)", color: "var(--accent)" }}
            >
              {humanize(phase.capability)}
            </span>
          )}
          {phase.skip_when && (
            <span
              className="rounded px-1 py-0.5 text-[7px]"
              style={{ background: "var(--bg-surface-hover)", color: "var(--text-muted)" }}
            >
              Conditional
            </span>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add the pulse animation to graph-overrides.css**

Append to `src/components/pack-editor/graph-overrides.css`:

```css
@keyframes pulse-opacity {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}
```

- [ ] **Step 3: Type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/components/pack-editor/nodes/PhaseNode.tsx src/components/pack-editor/graph-overrides.css
git commit -m "feat: add execution state visuals to PhaseNode — 6 status states with colors and animations"
```

---

### Task 4: Add fan-out progress to FanOutGroup

**Files:**
- Modify: `src/components/pack-editor/nodes/FanOutGroup.tsx`

- [ ] **Step 1: Update FanOutGroup to show execution progress**

Add import and read execution state from data. Update the fan-out label to show progress. The `×N` badge should show `2/3` when execution is active:

In `FanOutGroup.tsx`, add import:
```typescript
import type { PhaseExecutionState } from "../execution-types";
```

Read execution state:
```typescript
const exec = (data as Record<string, unknown>).executionState as PhaseExecutionState | undefined;
```

Replace the fan-out label section:
```typescript
{/* Fan-out label */}
<div className="mb-1.5 flex items-center gap-1.5 font-mono text-[9px]" style={{ color: "#facc15" }}>
  <span>fan-out</span>
  {exec?.totalInstances ? (
    <span className="rounded px-1 py-0.5" style={{ background: "rgba(250,204,21,0.12)" }}>
      {exec.doneInstances}/{exec.totalInstances}
    </span>
  ) : (
    <span className="rounded px-1 py-0.5" style={{ background: "rgba(250,204,21,0.12)" }}>
      ×N
    </span>
  )}
</div>
```

Add the same opacity/border logic as PhaseNode based on `exec?.status`.

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/nodes/FanOutGroup.tsx
git commit -m "feat: add fan-out execution progress to FanOutGroup node"
```

---

### Task 5: Add animated edges for active data flow

**Files:**
- Modify: `src/components/pack-editor/edges/ArtifactEdge.tsx`

- [ ] **Step 1: Update ArtifactEdge to animate when source phase is active**

The edge should show animated dashes when its source phase is `in_progress`. The execution state is passed via `data.sourcePhaseStatus`.

Update `ArtifactEdge.tsx`:

```typescript
import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";
import { OUTPUT_TYPE_COLORS } from "../types";

export function ArtifactEdge(props: EdgeProps) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd } = props;

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const outputType = (data as { outputType?: string })?.outputType ?? "markdown";
  const sourceStatus = (data as { sourcePhaseStatus?: string })?.sourcePhaseStatus;
  const color = OUTPUT_TYPE_COLORS[outputType] ?? "#60a5fa";
  const isActive = sourceStatus === "in_progress";
  const isDone = sourceStatus === "done";

  return (
    <BaseEdge
      path={edgePath}
      markerEnd={markerEnd}
      style={{
        stroke: isDone ? "var(--status-working)" : color,
        strokeWidth: isActive ? 2 : 1.5,
        strokeOpacity: isDone ? 0.5 : isActive ? 0.8 : 0.4,
        strokeDasharray: isActive ? "6 3" : undefined,
        animation: isActive ? "dash-flow 0.8s linear infinite" : undefined,
      }}
    />
  );
}
```

- [ ] **Step 2: Add dash animation to graph-overrides.css**

Append to `src/components/pack-editor/graph-overrides.css`:

```css
@keyframes dash-flow {
  to { stroke-dashoffset: -9; }
}
```

- [ ] **Step 3: Type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/components/pack-editor/edges/ArtifactEdge.tsx src/components/pack-editor/graph-overrides.css
git commit -m "feat: add animated edge dashes for active data flow"
```

---

### Task 6: Wire execution state into GraphCanvas

**Files:**
- Modify: `src/components/pack-editor/GraphCanvas.tsx`

- [ ] **Step 1: Accept executionState prop and inject into node/edge data**

Update `GraphCanvasProps`:
```typescript
interface GraphCanvasProps {
  packKey: string;
  executionState?: ExecutionState | null;
}
```

Import `ExecutionState`:
```typescript
import type { ExecutionState } from "./execution-types";
```

Add a `useMemo` that merges execution state into node data:
```typescript
const nodesWithExecution = useMemo(() => {
  if (!executionState) return nodes;
  return nodes.map((node) => {
    const phaseExec = executionState.phases.get(node.id);
    if (!phaseExec) return node;
    return {
      ...node,
      data: { ...node.data, executionState: phaseExec },
    };
  });
}, [nodes, executionState]);
```

And for edges — inject source phase status:
```typescript
const edgesWithExecution = useMemo(() => {
  if (!executionState) return edges;
  return edges.map((edge) => {
    const sourcePhase = executionState.phases.get(edge.source);
    if (!sourcePhase) return edge;
    return {
      ...edge,
      data: { ...edge.data, sourcePhaseStatus: sourcePhase.status },
    };
  });
}, [edges, executionState]);
```

Pass `nodesWithExecution` and `edgesWithExecution` to `ReactFlow` instead of `nodes`/`edges`.

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/GraphCanvas.tsx
git commit -m "feat: wire execution state into GraphCanvas nodes and edges"
```

---

### Task 7: Add task selector to TaskBoard and wire everything together

**Files:**
- Modify: `src/components/TaskBoard.tsx`

- [ ] **Step 1: Add task selector state and execution hook**

In `TaskBoard.tsx`, add imports:
```typescript
import { useExecutionSync } from "./pack-editor/hooks/useExecutionSync";
```

Add state for the monitored task:
```typescript
const [monitorTaskId, setMonitorTaskId] = useState<string | null>(null);
```

Derive pipeline tasks (tasks that have pipeline subtasks):
```typescript
const pipelineTasks = useMemo(() => {
  return tasks.filter((t) =>
    subtasks.some((s) => s.task_id === t.id && s.title.startsWith("[pipeline:"))
  );
}, [tasks, subtasks]);
```

Auto-select the first in_progress pipeline task:
```typescript
useEffect(() => {
  if (showGraph && !monitorTaskId) {
    const running = pipelineTasks.find((t) => t.status === "in_progress");
    if (running) setMonitorTaskId(running.id);
    else if (pipelineTasks.length > 0) setMonitorTaskId(pipelineTasks[0].id);
  }
}, [showGraph, monitorTaskId, pipelineTasks]);
```

Build execution state:
```typescript
const executionState = useExecutionSync(showGraph ? monitorTaskId : null, subtasks);
```

- [ ] **Step 2: Add task selector dropdown next to Graph button**

In the header area, after the Graph button, add a task selector when graph is shown:

```typescript
{showGraph && pipelineTasks.length > 0 && (
  <select
    value={monitorTaskId ?? ""}
    onChange={(e) => setMonitorTaskId(e.target.value || null)}
    className="min-h-11 rounded-lg border px-2 py-1.5 text-xs"
    style={{
      borderColor: "var(--border-strong)",
      background: "var(--bg-surface-solid)",
      color: "var(--text-primary)",
    }}
  >
    <option value="">
      {t({ ko: "태스크 선택", en: "Select Task", ja: "タスク選択", zh: "Select Task", de: "Task wählen" })}
    </option>
    {pipelineTasks.map((task) => (
      <option key={task.id} value={task.id}>
        {task.title?.slice(0, 40) ?? task.id}
      </option>
    ))}
  </select>
)}
```

- [ ] **Step 3: Pass executionState to GraphCanvas**

Update the GraphCanvas usage:
```typescript
<GraphCanvas packKey={activePackKey} executionState={executionState} />
```

- [ ] **Step 4: Type check and run tests**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json && pnpm test:web`
Expected: Pass.

- [ ] **Step 5: Commit**

```bash
git add src/components/TaskBoard.tsx
git commit -m "feat: add task selector and wire execution monitor into TaskBoard"
```

---

### Task 8: Run full test suite and verify

**Files:**
- No new files — verification only

- [ ] **Step 1: Run type check**

Run: `pnpm exec tsc --noEmit --project tsconfig.app.json`
Expected: Pass.

- [ ] **Step 2: Run all tests**

Run: `pnpm test`
Expected: All tests pass.

- [ ] **Step 3: Run lint**

Run: `pnpm lint`
Expected: 0 errors.

- [ ] **Step 4: Run build**

Run: `pnpm build`
Expected: Build succeeds.

- [ ] **Step 5: Fix any issues and commit**

```bash
git add -A
git commit -m "fix: address lint/type/test issues from stage 2 integration"
```
