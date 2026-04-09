# Visual Node Editor — Stage 1: Graph Visualizer (Read-Only)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render any workflow pack as an interactive node graph with Empire-themed custom nodes, auto-layout, and a split-view in the TaskBoard.

**Architecture:** A new `src/components/pack-editor/` module uses React Flow (xyflow) to render pack phases as custom nodes with typed input/output ports. A backend endpoint serves the full pack definition as JSON. The graph appears in a resizable split-view within the TaskBoard, toggled by a button. dagre provides automatic top-to-bottom layout.

**Tech Stack:** React Flow (`@xyflow/react`), dagre (`@dagrejs/dagre`), TypeScript, Vitest, React 19

**Spec:** `docs/superpowers/specs/2026-03-20-visual-node-editor-design.md`

---

## File Structure

| File | Responsibility |
|------|---------------|
| `src/components/pack-editor/GraphCanvas.tsx` | React Flow wrapper — renders nodes, edges, minimap, controls |
| `src/components/pack-editor/nodes/PhaseNode.tsx` | Custom React Flow node — Empire-themed phase with ports |
| `src/components/pack-editor/nodes/FanOutGroup.tsx` | Grouped stack node for fan-out phases |
| `src/components/pack-editor/edges/ArtifactEdge.tsx` | Custom edge colored by output type |
| `src/components/pack-editor/pack-deserializer.ts` | pack definition → React Flow nodes/edges + dagre layout |
| `src/components/pack-editor/types.ts` | PackDefinitionResponse, PhaseDefinition, port color map |
| `src/components/pack-editor/index.ts` | Public exports |
| `src/api/workflow-packs.ts` | Add `fetchPackDefinition()`, `fetchPackPositions()`, `savePackPositions()` |
| `src/components/TaskBoard.tsx` | Add graph toggle button + split-view wrapper |
| `server/modules/routes/ops/workflow-packs.ts` | Add `GET /:key/definition`, `GET/PUT /:key/positions` endpoints |
| `vite.config.ts` | Add React Flow chunk splitting |
| `src/components/pack-editor/__tests__/pack-deserializer.test.ts` | Deserializer unit tests |
| `server/test/routes/workflow-pack-definition.test.ts` | Backend endpoint test |

**Note:** `PackEditorProvider` and `usePackEditorState` are deferred to Stage 2. In Stage 1 the `GraphCanvas` manages its own state via React Flow's `useNodesState`/`useEdgesState` — no shared state coordination is needed for a read-only visualizer.

---

### Task 1: Install dependencies and configure Vite chunking

**Files:**
- Modify: `package.json`
- Modify: `vite.config.ts:38-55`

- [ ] **Step 1: Install React Flow and dagre**

Run: `pnpm add @xyflow/react @dagrejs/dagre`

Note: `@dagrejs/dagre` ships its own TypeScript declarations — no `@types/dagre` needed.

- [ ] **Step 2: Add React Flow chunk splitting to Vite config**

In `vite.config.ts`, add after the pixi.js chunk rule (after line 44):

```typescript
  if (id.includes("/node_modules/@xyflow/")) return "vendor-xyflow";
```

- [ ] **Step 3: Verify build succeeds**

Run: `pnpm build`
Expected: Build passes, `vendor-xyflow` chunk appears in output.

- [ ] **Step 4: Commit**

```bash
git add package.json pnpm-lock.yaml vite.config.ts
git commit -m "chore: install @xyflow/react and @dagrejs/dagre, add Vite chunk splitting"
```

---

### Task 2: Add backend GET /api/ops/workflow-packs/:key/definition endpoint

**Files:**
- Modify: `server/modules/routes/ops/workflow-packs.ts:490-491` (insert between registry endpoint and workflow/route endpoint)
- Test: `server/test/routes/workflow-pack-definition.test.ts` (create)

- [ ] **Step 1: Write the test**

Create `server/test/routes/workflow-pack-definition.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { registerWorkflowPackRoutes } from "../../modules/routes/ops/workflow-packs.ts";

function createMockDb() {
  return {
    prepare: vi.fn().mockReturnValue({
      all: vi.fn().mockReturnValue([]),
      get: vi.fn().mockReturnValue(undefined),
      run: vi.fn(),
    }),
  } as unknown as import("node:sqlite").DatabaseSync;
}

function createMockPackRegistry() {
  const mockDefinition = {
    pack: { key: "development", name: { en: "Development" }, version: "1.0.0", schema_version: 1, description: { en: "Dev pack" } },
    input: { required: [], optional: [] },
    phases: [
      {
        id: "implementation",
        department: "dev",
        guidance: "guidance/implementation.{lang}.md",
        capability_mode: "hybrid",
        gate: "auto",
        inputs: [],
        outputs: [{ name: "summary", type: "markdown", path: "dev_output/summary.md" }],
      },
    ],
    cost_profile: { max_rounds: 3, default_reasoning: "high" },
    qa_rules: { require_test_evidence: true, max_auto_fix_passes: 1 },
  };

  return {
    get: vi.fn().mockImplementation((key: string) => {
      if (key === "development") {
        return {
          key: "development",
          source: "built-in",
          definition: mockDefinition,
          graph: { packKey: "development", phases: [], adjacency: new Map(), reverseAdjacency: new Map(), roots: ["implementation"], terminals: ["implementation"] },
          guidanceCache: new Map([["implementation.en", "# Implementation Guide"]]),
        };
      }
      throw new Error(`Pack not found: "${key}"`);
    }),
    list: vi.fn().mockReturnValue([]),
    listEnabled: vi.fn().mockReturnValue([]),
    load: vi.fn(),
  };
}

describe("GET /api/ops/workflow-packs/:key/definition", () => {
  let app: express.Express;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    registerWorkflowPackRoutes({
      app,
      db: createMockDb(),
      nowMs: () => Date.now(),
      normalizeTextField: (v: unknown) => (typeof v === "string" ? v : null),
      packRegistry: createMockPackRegistry() as never,
    });
  });

  it("returns full pack definition for a valid key", async () => {
    const res = await request(app).get("/api/ops/workflow-packs/development/definition");
    expect(res.status).toBe(200);
    expect(res.body.key).toBe("development");
    expect(res.body.source).toBe("built-in");
    expect(res.body.definition.pack.key).toBe("development");
    expect(res.body.definition.phases).toHaveLength(1);
    expect(res.body.definition.phases[0].id).toBe("implementation");
    expect(res.body.guidanceLanguages).toEqual({ implementation: ["en"] });
  });

  it("returns 404 for unknown pack key", async () => {
    const res = await request(app).get("/api/ops/workflow-packs/nonexistent/definition");
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test -- server/test/routes/workflow-pack-definition.test.ts`
Expected: FAIL — endpoint does not exist yet.

- [ ] **Step 3: Implement the endpoint**

In `server/modules/routes/ops/workflow-packs.ts`, add after line 490 (after the `/registry` endpoint's closing `});`, before the `app.post("/api/workflow/route"` line):

```typescript
  app.get("/api/ops/workflow-packs/:key/definition", (req, res) => {
    if (!packRegistry) {
      return res.status(503).json({ error: "Pack registry not available" });
    }

    const { key } = req.params;
    try {
      const pack = packRegistry.get(key);

      // Build guidance language map: { phaseId: ["en", "ko", ...] }
      const guidanceLanguages: Record<string, string[]> = {};
      for (const phase of pack.definition.phases) {
        const langs: string[] = [];
        for (const [cacheKey] of pack.guidanceCache) {
          const [phaseId, lang] = cacheKey.split(".");
          if (phaseId === phase.id && lang) langs.push(lang);
        }
        guidanceLanguages[phase.id] = langs.sort();
      }

      res.json({
        key: pack.key,
        source: pack.source,
        definition: pack.definition,
        guidanceLanguages,
      });
    } catch {
      res.status(404).json({ error: `Pack not found: "${key}"` });
    }
  });
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm test -- server/test/routes/workflow-pack-definition.test.ts`
Expected: PASS — both tests green.

- [ ] **Step 5: Run full backend test suite**

Run: `pnpm test:api`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/workflow-packs.ts server/test/routes/workflow-pack-definition.test.ts
git commit -m "feat: add GET /api/ops/workflow-packs/:key/definition endpoint"
```

---

### Task 3: Add frontend types and API client

**Files:**
- Create: `src/components/pack-editor/types.ts`
- Modify: `src/api/workflow-packs.ts:70` (append)

- [ ] **Step 1: Create pack editor types**

Create `src/components/pack-editor/types.ts`:

```typescript
/** Response from GET /api/ops/workflow-packs/:key/definition */
export interface PackDefinitionResponse {
  key: string;
  source: "built-in" | "community";
  definition: {
    pack: {
      key: string;
      name: Record<string, string>;
      version: string;
      schema_version: number;
      description: Record<string, string>;
      icon?: string;
    };
    input: {
      required: PackInputField[];
      optional: PackInputField[];
    };
    phases: PhaseDefinition[];
    cost_profile?: { max_rounds: number; default_reasoning: string };
    qa_rules?: { require_test_evidence: boolean; max_auto_fix_passes: number };
    staff?: {
      name_pool: Array<{ name: string; role: string; department: string }>;
      room_theme?: { floor1: string; floor2: string; wall: string; accent: string };
    };
    ui?: {
      slug?: string;
      label?: Record<string, string>;
      summary?: Record<string, string>;
      departments?: Record<string, unknown>;
      room_themes?: Record<string, unknown>;
      staff_cycle?: string[];
    };
  };
  guidanceLanguages: Record<string, string[]>;
}

export interface PackInputField {
  key: string;
  type: "string" | "number" | "boolean";
  label: Record<string, string>;
  default?: unknown;
  enum?: string[];
}

export interface PhaseDefinition {
  id: string;
  department: string;
  guidance: string;
  capability?: string;
  capability_mode?: "server" | "agent" | "hybrid";
  gate?: "auto" | "user_approval";
  skip_when?: string;
  on_review_fail?: { rerun: string; max_passes: number; flag_output: string };
  fan_out?: { count_from: string };
  inputs: Array<{ name: string; from: string }>;
  outputs: Array<{ name: string; type: string; path: string; schema?: string }>;
  hooks?: { pre_run?: string; post_run?: string };
}

/** Output type → port color mapping */
export const OUTPUT_TYPE_COLORS: Record<string, string> = {
  json: "#a78bfa",
  markdown: "#22d3ee",
  image: "#34d399",
  video: "#f59e0b",
  audio: "#f472b6",
  document: "#60a5fa",
};

export type EditorMode = "visualizer" | "monitor" | "editor" | "builder";
```

- [ ] **Step 2: Add fetchPackDefinition to API client**

In `src/api/workflow-packs.ts`, add the import at the top of the file (after line 1):

```typescript
import type { PackDefinitionResponse } from "../components/pack-editor/types";
```

Then append the function at the end of the file (after line 70):

```typescript
export async function fetchPackDefinition(packKey: string): Promise<PackDefinitionResponse> {
  const res = await fetch(`${BASE}/${encodeURIComponent(packKey)}/definition`);
  if (!res.ok) throw new Error(`Failed to fetch pack definition: ${res.status}`);
  return (await res.json()) as PackDefinitionResponse;
}

export async function fetchPackPositions(packKey: string): Promise<Record<string, { x: number; y: number }> | null> {
  const res = await fetch(`${BASE}/${encodeURIComponent(packKey)}/positions`);
  if (!res.ok) return null;
  return (await res.json()) as Record<string, { x: number; y: number }>;
}

export async function savePackPositions(packKey: string, positions: Record<string, { x: number; y: number }>): Promise<void> {
  await fetch(`${BASE}/${encodeURIComponent(packKey)}/positions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(positions),
  });
}
```

- [ ] **Step 3: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/components/pack-editor/types.ts src/api/workflow-packs.ts
git commit -m "feat: add PackDefinitionResponse types and fetchPackDefinition API client"
```

---

### Task 4: Implement pack-deserializer hook (pack definition → React Flow nodes/edges)

**Files:**
- Create: `src/components/pack-editor/pack-deserializer.ts`
- Test: `src/components/pack-editor/__tests__/pack-deserializer.test.ts` (create)

- [ ] **Step 1: Write the test**

Create `src/components/pack-editor/__tests__/pack-deserializer.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { deserializePack } from "../pack-deserializer";
import type { PackDefinitionResponse } from "../types";

const SIMPLE_PACK: PackDefinitionResponse = {
  key: "development",
  source: "built-in",
  definition: {
    pack: { key: "development", name: { en: "Development" }, version: "1.0.0", schema_version: 1, description: { en: "Dev" } },
    input: { required: [], optional: [] },
    phases: [
      {
        id: "implementation",
        department: "dev",
        guidance: "guidance/implementation.{lang}.md",
        inputs: [],
        outputs: [{ name: "summary", type: "markdown", path: "dev_output/summary.md" }],
      },
    ],
  },
  guidanceLanguages: { implementation: ["en"] },
};

const MULTI_PHASE_PACK: PackDefinitionResponse = {
  key: "web_research_report",
  source: "built-in",
  definition: {
    pack: { key: "web_research_report", name: { en: "Web Research" }, version: "1.0.0", schema_version: 1, description: { en: "Research" } },
    input: { required: [], optional: [] },
    phases: [
      {
        id: "planning",
        department: "planning",
        guidance: "guidance/planning.{lang}.md",
        inputs: [],
        outputs: [{ name: "search_strategy", type: "json", path: "research_output/search_strategy.json" }],
      },
      {
        id: "crawl",
        department: "dev",
        guidance: "guidance/crawl.{lang}.md",
        fan_out: { count_from: "planning.search_strategy.sub_questions.length" },
        inputs: [{ name: "strategy", from: "planning.search_strategy" }],
        outputs: [{ name: "findings", type: "markdown", path: "research_output/findings/crawler_{n}.md" }],
      },
      {
        id: "synthesis",
        department: "planning",
        guidance: "guidance/synthesis.{lang}.md",
        inputs: [
          { name: "findings", from: "crawl.findings" },
          { name: "strategy", from: "planning.search_strategy" },
        ],
        outputs: [{ name: "draft_report", type: "markdown", path: "research_output/draft_report.md" }],
      },
    ],
  },
  guidanceLanguages: { planning: ["en"], crawl: ["en"], synthesis: ["en"] },
};

describe("deserializePack", () => {
  it("creates one node for a single-phase pack", () => {
    const { nodes, edges } = deserializePack(SIMPLE_PACK);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe("implementation");
    expect(nodes[0].type).toBe("phaseNode");
    expect(nodes[0].data.phase.id).toBe("implementation");
    expect(edges).toHaveLength(0);
  });

  it("creates nodes and edges for a multi-phase pack", () => {
    const { nodes, edges } = deserializePack(MULTI_PHASE_PACK);
    expect(nodes).toHaveLength(3);
    expect(nodes.map((n) => n.id)).toEqual(["planning", "crawl", "synthesis"]);

    // crawl.strategy ← planning.search_strategy
    const edge1 = edges.find((e) => e.target === "crawl" && e.source === "planning");
    expect(edge1).toBeDefined();
    expect(edge1!.sourceHandle).toBe("output-search_strategy");
    expect(edge1!.targetHandle).toBe("input-strategy");

    // synthesis.findings ← crawl.findings
    const edge2 = edges.find((e) => e.target === "synthesis" && e.source === "crawl");
    expect(edge2).toBeDefined();

    // synthesis.strategy ← planning.search_strategy
    const edge3 = edges.find((e) => e.target === "synthesis" && e.source === "planning" && e.targetHandle === "input-strategy");
    expect(edge3).toBeDefined();
  });

  it("marks fan-out nodes with isFanOut flag", () => {
    const { nodes } = deserializePack(MULTI_PHASE_PACK);
    const crawlNode = nodes.find((n) => n.id === "crawl");
    expect(crawlNode!.type).toBe("fanOutGroup");
    expect(crawlNode!.data.phase.fan_out).toBeDefined();
  });

  it("assigns dagre-computed positions", () => {
    const { nodes } = deserializePack(MULTI_PHASE_PACK);
    // Positions should be numbers (dagre assigns them)
    for (const node of nodes) {
      expect(typeof node.position.x).toBe("number");
      expect(typeof node.position.y).toBe("number");
    }
    // planning (root) should be above crawl and synthesis
    const planning = nodes.find((n) => n.id === "planning")!;
    const crawl = nodes.find((n) => n.id === "crawl")!;
    expect(planning.position.y).toBeLessThan(crawl.position.y);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm test -- src/components/pack-editor/__tests__/pack-deserializer.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the deserializer**

Create `src/components/pack-editor/pack-deserializer.ts`:

```typescript
import dagre from "@dagrejs/dagre";
import type { Node, Edge } from "@xyflow/react";
import type { PackDefinitionResponse, PhaseDefinition } from "../types";

export interface PhaseNodeData {
  phase: PhaseDefinition;
  packKey: string;
  guidanceLanguages: string[];
}

const NODE_WIDTH = 280;
const NODE_HEIGHT = 160;

/**
 * Parse an input reference to extract source phase ID.
 * Input references follow the pattern: "phaseId.outputName" or "phaseId.outputName.path"
 */
function parseInputSource(from: string): { phaseId: string; outputName: string } {
  const parts = from.split(".");
  return { phaseId: parts[0], outputName: parts[1] ?? parts[0] };
}

/**
 * Apply dagre auto-layout to nodes and edges (top-to-bottom).
 */
function applyDagreLayout(nodes: Node[], edges: Edge[]): Node[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 60, ranksep: 80 });

  for (const node of nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    g.setEdge(edge.source, edge.target);
  }

  dagre.layout(g);

  return nodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      position: {
        x: pos.x - NODE_WIDTH / 2,
        y: pos.y - NODE_HEIGHT / 2,
      },
    };
  });
}

/**
 * Determine the output type color for an edge based on the source phase output.
 */
function resolveEdgeOutputType(phases: PhaseDefinition[], sourcePhaseId: string, outputName: string): string {
  const phase = phases.find((p) => p.id === sourcePhaseId);
  if (!phase) return "markdown";
  const output = phase.outputs.find((o) => o.name === outputName);
  return output?.type ?? "markdown";
}

/**
 * Convert a PackDefinitionResponse into React Flow nodes and edges with auto-layout.
 */
export function deserializePack(pack: PackDefinitionResponse): { nodes: Node[]; edges: Edge[] } {
  const { definition, guidanceLanguages } = pack;
  const phases = definition.phases;

  // Create nodes
  const nodes: Node[] = phases.map((phase) => ({
    id: phase.id,
    type: phase.fan_out ? "fanOutGroup" : "phaseNode",
    position: { x: 0, y: 0 }, // dagre will overwrite
    data: {
      phase,
      packKey: pack.key,
      guidanceLanguages: guidanceLanguages[phase.id] ?? [],
    } satisfies PhaseNodeData,
  }));

  // Create edges from input references
  const edges: Edge[] = [];
  for (const phase of phases) {
    for (const input of phase.inputs) {
      const { phaseId: sourcePhaseId, outputName } = parseInputSource(input.from);
      // Only create edge if source phase exists
      if (phases.some((p) => p.id === sourcePhaseId)) {
        const outputType = resolveEdgeOutputType(phases, sourcePhaseId, outputName);
        edges.push({
          id: `${sourcePhaseId}-${outputName}-to-${phase.id}-${input.name}`,
          source: sourcePhaseId,
          target: phase.id,
          sourceHandle: `output-${outputName}`,
          targetHandle: `input-${input.name}`,
          type: "artifactEdge",
          data: { outputType, from: input.from },
        });
      }
    }
  }

  // Apply auto-layout
  const layoutedNodes = applyDagreLayout(nodes, edges);

  return { nodes: layoutedNodes, edges };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm test -- src/components/pack-editor/__tests__/pack-deserializer.test.ts`
Expected: PASS — all 4 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/components/pack-editor/pack-deserializer.ts src/components/pack-editor/__tests__/pack-deserializer.test.ts
git commit -m "feat: implement pack deserializer — converts pack definition to React Flow nodes/edges"
```

---

### Task 5: Implement PhaseNode custom React Flow node

**Files:**
- Create: `src/components/pack-editor/nodes/PhaseNode.tsx`

- [ ] **Step 1: Create the PhaseNode component**

Create `src/components/pack-editor/nodes/PhaseNode.tsx`:

```typescript
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { PhaseNodeData } from "../pack-deserializer";
import { OUTPUT_TYPE_COLORS } from "../types";

export function PhaseNode({ data, selected }: NodeProps) {
  const { phase } = data as PhaseNodeData;

  return (
    <div
      className={`rounded-[10px] border overflow-hidden transition-shadow ${
        selected ? "shadow-[0_0_16px_rgba(99,102,241,0.3)]" : "shadow-[0_4px_24px_rgba(0,0,0,0.4)]"
      }`}
      style={{
        background: "rgba(30,30,60,0.85)",
        backdropFilter: "blur(12px)",
        borderColor: selected ? "rgba(99,102,241,0.6)" : "rgba(99,102,241,0.4)",
        width: 260,
      }}
    >
      {/* Input handles */}
      {phase.inputs.map((input, i) => (
        <Handle
          key={`in-${input.name}`}
          type="target"
          position={Position.Left}
          id={`input-${input.name}`}
          style={{
            top: `${56 + i * 22}px`,
            width: 12,
            height: 12,
            background: "#6366f1",
            border: "2px solid #818cf8",
          }}
        />
      ))}

      {/* Header */}
      <div
        className="flex items-center gap-2 px-3 py-2"
        style={{
          background: "linear-gradient(135deg, rgba(99,102,241,0.25), rgba(99,102,241,0.1))",
          borderBottom: "1px solid rgba(99,102,241,0.2)",
        }}
      >
        <span className="font-mono text-xs font-semibold text-slate-200">{phase.id}</span>
        <span
          className="ml-auto rounded px-1.5 py-0.5 text-[9px]"
          style={{ background: "rgba(99,102,241,0.15)", color: "#818cf8" }}
        >
          {phase.department}
        </span>
      </div>

      {/* Body */}
      <div className="px-3 py-2">
        {/* Property tags */}
        <div className="mb-2 flex flex-wrap gap-1">
          {phase.gate && phase.gate !== "auto" && (
            <span className="rounded bg-amber-900/30 px-1.5 py-0.5 text-[9px] text-amber-400">
              gate: {phase.gate}
            </span>
          )}
          {phase.capability && (
            <span className="rounded bg-purple-900/30 px-1.5 py-0.5 text-[9px] text-purple-400">
              {phase.capability}
            </span>
          )}
          {phase.skip_when && (
            <span className="rounded bg-gray-700/50 px-1.5 py-0.5 text-[9px] text-gray-400">conditional</span>
          )}
        </div>

        {/* Inputs */}
        {phase.inputs.length > 0 && (
          <>
            <div className="mb-1 text-[9px] uppercase text-slate-500">Inputs</div>
            <div className="mb-2 flex flex-col gap-1">
              {phase.inputs.map((input) => (
                <div key={input.name} className="flex items-center gap-1.5 text-[10px]">
                  <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-indigo-400" />
                  <span className="font-mono text-slate-400">{input.name}</span>
                  <span className="text-slate-600">← {input.from}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Outputs */}
        {phase.outputs.length > 0 && (
          <>
            <div className="mb-1 text-[9px] uppercase text-slate-500">Outputs</div>
            <div className="flex flex-col gap-1">
              {phase.outputs.map((output) => (
                <div key={output.name} className="flex items-center gap-1.5 text-[10px]">
                  <span
                    className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                    style={{ background: OUTPUT_TYPE_COLORS[output.type] ?? "#60a5fa" }}
                  />
                  <span className="font-mono text-slate-400">{output.name}</span>
                  <span className="text-slate-600">{output.type}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Output handles */}
      {phase.outputs.map((output, i) => (
        <Handle
          key={`out-${output.name}`}
          type="source"
          position={Position.Right}
          id={`output-${output.name}`}
          style={{
            top: `${56 + (phase.inputs.length * 22) + 20 + i * 22}px`,
            width: 12,
            height: 12,
            background: OUTPUT_TYPE_COLORS[output.type] ?? "#60a5fa",
            border: `2px solid ${OUTPUT_TYPE_COLORS[output.type] ?? "#60a5fa"}`,
            opacity: 0.8,
          }}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/nodes/PhaseNode.tsx
git commit -m "feat: add PhaseNode custom React Flow node with Empire theme"
```

---

### Task 6: Implement FanOutGroup custom node

**Files:**
- Create: `src/components/pack-editor/nodes/FanOutGroup.tsx`

- [ ] **Step 1: Create the FanOutGroup component**

Create `src/components/pack-editor/nodes/FanOutGroup.tsx`:

```typescript
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { PhaseNodeData } from "../pack-deserializer";
import { OUTPUT_TYPE_COLORS } from "../types";

export function FanOutGroup({ data, selected }: NodeProps) {
  const { phase } = data as PhaseNodeData;

  return (
    <div
      className="rounded-xl p-3"
      style={{
        border: "1px dashed rgba(245,158,11,0.4)",
        background: "rgba(245,158,11,0.04)",
      }}
    >
      {/* Input handles */}
      {phase.inputs.map((input, i) => (
        <Handle
          key={`in-${input.name}`}
          type="target"
          position={Position.Left}
          id={`input-${input.name}`}
          style={{
            top: `${48 + i * 22}px`,
            width: 12,
            height: 12,
            background: "#6366f1",
            border: "2px solid #818cf8",
          }}
        />
      ))}

      {/* Fan-out label */}
      <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] text-amber-500">
        <span>fan-out</span>
        <span className="rounded bg-amber-500/20 px-1.5 py-0.5">×N</span>
      </div>

      {/* Stacked card effect */}
      <div className="relative" style={{ height: 52, width: 220 }}>
        <div
          className="absolute rounded-lg border"
          style={{
            left: 8, top: 8, width: 212, height: 42,
            background: "rgba(30,30,60,0.6)",
            borderColor: "rgba(245,158,11,0.2)",
          }}
        />
        <div
          className="absolute rounded-lg border"
          style={{
            left: 4, top: 4, width: 216, height: 42,
            background: "rgba(30,30,60,0.75)",
            borderColor: "rgba(245,158,11,0.3)",
          }}
        />
        <div
          className={`absolute flex items-center gap-2 rounded-lg border px-3 ${
            selected ? "shadow-[0_0_12px_rgba(245,158,11,0.2)]" : ""
          }`}
          style={{
            left: 0, top: 0, width: 220, height: 42,
            background: "rgba(30,30,60,0.9)",
            borderColor: selected ? "rgba(245,158,11,0.6)" : "rgba(245,158,11,0.5)",
          }}
        >
          <span className="font-mono text-xs font-semibold text-slate-200">{phase.id}</span>
          <span
            className="ml-auto rounded px-1.5 py-0.5 text-[9px]"
            style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}
          >
            {phase.department}
          </span>
        </div>
      </div>

      {/* Output handles */}
      {phase.outputs.map((output, i) => (
        <Handle
          key={`out-${output.name}`}
          type="source"
          position={Position.Right}
          id={`output-${output.name}`}
          style={{
            top: `${48 + i * 22}px`,
            width: 12,
            height: 12,
            background: OUTPUT_TYPE_COLORS[output.type] ?? "#60a5fa",
            border: `2px solid ${OUTPUT_TYPE_COLORS[output.type] ?? "#60a5fa"}`,
            opacity: 0.8,
          }}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/nodes/FanOutGroup.tsx
git commit -m "feat: add FanOutGroup custom node with stacked card effect"
```

---

### Task 7: Implement ArtifactEdge custom edge

**Files:**
- Create: `src/components/pack-editor/edges/ArtifactEdge.tsx`

- [ ] **Step 1: Create the ArtifactEdge component**

Create `src/components/pack-editor/edges/ArtifactEdge.tsx`:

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
  const color = OUTPUT_TYPE_COLORS[outputType] ?? "#60a5fa";

  return (
    <BaseEdge
      path={edgePath}
      markerEnd={markerEnd}
      style={{
        stroke: color,
        strokeWidth: 1.5,
        strokeOpacity: 0.6,
      }}
    />
  );
}
```

- [ ] **Step 2: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 3: Commit**

```bash
git add src/components/pack-editor/edges/ArtifactEdge.tsx
git commit -m "feat: add ArtifactEdge with output-type color coding"
```

---

### Task 8: Implement GraphCanvas component

**Files:**
- Create: `src/components/pack-editor/GraphCanvas.tsx`
- Create: `src/components/pack-editor/index.ts`

- [ ] **Step 1: Create GraphCanvas**

Create `src/components/pack-editor/GraphCanvas.tsx`:

```typescript
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { PhaseNode } from "./nodes/PhaseNode";
import { FanOutGroup } from "./nodes/FanOutGroup";
import { ArtifactEdge } from "./edges/ArtifactEdge";
import { deserializePack } from "./pack-deserializer";
import { fetchPackDefinition } from "../../api/workflow-packs";
import type { PackDefinitionResponse } from "./types";

const nodeTypes: NodeTypes = {
  phaseNode: PhaseNode,
  fanOutGroup: FanOutGroup,
};

const edgeTypes: EdgeTypes = {
  artifactEdge: ArtifactEdge,
};

interface GraphCanvasProps {
  packKey: string;
}

export function GraphCanvas({ packKey }: GraphCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPack = useCallback(async (key: string) => {
    setLoading(true);
    setError(null);
    try {
      const pack = await fetchPackDefinition(key);
      const { nodes: newNodes, edges: newEdges } = deserializePack(pack);
      setNodes(newNodes);
      setEdges(newEdges);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [setNodes, setEdges]);

  useEffect(() => {
    void loadPack(packKey);
  }, [packKey, loadPack]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center" style={{ color: "var(--th-text-muted)" }}>
        <span className="text-xs">Loading graph...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <span className="text-xs text-red-400">{error}</span>
      </div>
    );
  }

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.2 }}
      nodesDraggable={true}
      nodesConnectable={false}
      elementsSelectable={true}
      minZoom={0.2}
      maxZoom={2}
      defaultEdgeOptions={{ animated: false }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="rgba(99,102,241,0.08)" />
      <Controls
        showInteractive={false}
        style={{
          background: "rgba(20,20,40,0.9)",
          border: "1px solid rgba(99,102,241,0.2)",
          borderRadius: 6,
        }}
      />
      <MiniMap
        nodeColor={() => "rgba(99,102,241,0.5)"}
        maskColor="rgba(10,10,25,0.7)"
        style={{
          background: "rgba(20,20,40,0.9)",
          border: "1px solid rgba(99,102,241,0.2)",
          borderRadius: 6,
        }}
      />
    </ReactFlow>
  );
}
```

- [ ] **Step 2: Create index.ts barrel export**

Create `src/components/pack-editor/index.ts`:

```typescript
export { GraphCanvas } from "./GraphCanvas";
export type { PackDefinitionResponse, PhaseDefinition, EditorMode } from "./types";
```

- [ ] **Step 3: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 4: Commit**

```bash
git add src/components/pack-editor/GraphCanvas.tsx src/components/pack-editor/index.ts
git commit -m "feat: add GraphCanvas component with React Flow, minimap, and controls"
```

---

### Task 9: Add split-view toggle to TaskBoard

**Files:**
- Modify: `src/components/TaskBoard.tsx:1-10,276`

- [ ] **Step 1: Add graph toggle state and lazy import**

In `src/components/TaskBoard.tsx`, modify the existing React import at line 1 to include `lazy` and `Suspense`:

```typescript
import { lazy, Suspense, useCallback, useMemo, useState } from "react";
```

Add the lazy import after the existing imports (after line 10):

```typescript
const GraphCanvas = lazy(() =>
  import("./pack-editor/GraphCanvas").then((m) => ({ default: m.GraphCanvas })),
);
```

Inside the `TaskBoard` component, add state for the graph toggle (after the existing useState declarations, around line 62):

```typescript
const [showGraph, setShowGraph] = useState(false);
```

- [ ] **Step 2: Add the toggle button to the header bar**

Find the existing header area with the "New Task" button. Add a graph toggle button next to it. Locate the header div (around line 240) and add before the "New Task" button:

```typescript
<button
  onClick={() => setShowGraph((v) => !v)}
  className="rounded border px-2.5 py-1.5 text-xs font-medium transition-colors"
  style={{
    borderColor: showGraph ? "rgba(99,102,241,0.5)" : "var(--th-border)",
    background: showGraph ? "rgba(99,102,241,0.15)" : "transparent",
    color: showGraph ? "#818cf8" : "var(--th-text-secondary)",
  }}
  title={t({ ko: "그래프 보기", en: "View Graph", ja: "グラフを表示", zh: "View Graph", de: "Graph anzeigen" })}
>
  {t({ ko: "그래프", en: "Graph", ja: "グラフ", zh: "Graph", de: "Graph" })}
</button>
```

- [ ] **Step 3: Wrap the columns area in a split-view**

Replace the kanban columns div at line 276. Wrap it in a conditional split layout:

```typescript
<div className="flex min-h-0 flex-1 gap-0 overflow-hidden">
  {showGraph && activePackKey && (
    <>
      <div className="flex min-h-0 flex-1" style={{ background: "radial-gradient(circle at 50% 50%, rgba(20,20,45,1), rgba(10,10,25,1))" }}>
        <Suspense fallback={<div className="flex h-full w-full items-center justify-center text-xs text-slate-500">Loading...</div>}>
          <GraphCanvas packKey={activePackKey} />
        </Suspense>
      </div>
      <div
        className="w-[3px] flex-shrink-0 cursor-col-resize"
        style={{ background: "rgba(99,102,241,0.15)" }}
      />
    </>
  )}
  <div className={`flex ${showGraph ? "w-[380px] flex-shrink-0" : "flex-1"} min-h-0 gap-3 overflow-x-auto overflow-y-hidden pb-2 snap-x snap-mandatory`}>
    {COLUMNS.map((column) => {
```

Close the wrapper div after the COLUMNS map closing (after existing line 333):

```typescript
    })}
  </div>
</div>
```

- [ ] **Step 4: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass.

- [ ] **Step 5: Visual verification**

Run: `pnpm dev`
Open http://localhost:8800, navigate to Tasks tab. Verify:
1. "Graph" button appears in the header
2. Clicking it opens the split-view with the graph canvas on the left
3. The graph loads and shows nodes for the active pack
4. Nodes are draggable, zoom/pan works, minimap appears

- [ ] **Step 6: Commit**

```bash
git add src/components/TaskBoard.tsx
git commit -m "feat: add graph split-view toggle to TaskBoard with lazy-loaded GraphCanvas"
```

---

### Task 10: Add positions persistence (backend + frontend)

**Files:**
- Modify: `server/modules/routes/ops/workflow-packs.ts` (add after the definition endpoint)
- Modify: `src/components/pack-editor/GraphCanvas.tsx` (load/save positions)
- Modify: `src/components/pack-editor/pack-deserializer.ts` (accept saved positions)

- [ ] **Step 1: Add positions endpoints to the backend**

In `server/modules/routes/ops/workflow-packs.ts`, add after the `/:key/definition` endpoint:

```typescript
  app.get("/api/ops/workflow-packs/:key/positions", (req, res) => {
    if (!packRegistry) return res.status(503).json({ error: "Pack registry not available" });

    const { key } = req.params;
    try {
      packRegistry.get(key); // validate pack exists
    } catch {
      return res.status(404).json({ error: `Pack not found: "${key}"` });
    }

    // Positions stored in community/<key>/.positions.json (even for built-in packs)
    const posPath = path.join(process.cwd(), "server", "packs", "community", key, ".positions.json");
    if (fs.existsSync(posPath)) {
      try {
        const data = JSON.parse(fs.readFileSync(posPath, "utf-8"));
        return res.json(data);
      } catch {
        return res.json(null);
      }
    }
    res.json(null);
  });

  app.put("/api/ops/workflow-packs/:key/positions", (req, res) => {
    if (!packRegistry) return res.status(503).json({ error: "Pack registry not available" });

    const { key } = req.params;
    try {
      packRegistry.get(key); // validate pack exists
    } catch {
      return res.status(404).json({ error: `Pack not found: "${key}"` });
    }

    const posDir = path.join(process.cwd(), "server", "packs", "community", key);
    if (!fs.existsSync(posDir)) fs.mkdirSync(posDir, { recursive: true });

    const posPath = path.join(posDir, ".positions.json");
    fs.writeFileSync(posPath, JSON.stringify(req.body, null, 2));
    res.json({ ok: true });
  });
```

Ensure `fs` and `path` are imported at the top of the file (add if not present):
```typescript
import fs from "fs";
import path from "path";
```

- [ ] **Step 2: Update deserializePack to accept saved positions**

In `src/components/pack-editor/pack-deserializer.ts`, update the function signature:

```typescript
export function deserializePack(
  pack: PackDefinitionResponse,
  savedPositions?: Record<string, { x: number; y: number }> | null,
): { nodes: Node[]; edges: Edge[] } {
```

After creating nodes and edges, replace the dagre layout call:

```typescript
  // Use saved positions if available, otherwise auto-layout with dagre
  if (savedPositions && Object.keys(savedPositions).length > 0) {
    const layoutedNodes = nodes.map((node) => ({
      ...node,
      position: savedPositions[node.id] ?? { x: 0, y: 0 },
    }));
    return { nodes: layoutedNodes, edges };
  }

  const layoutedNodes = applyDagreLayout(nodes, edges);
  return { nodes: layoutedNodes, edges };
```

- [ ] **Step 3: Update GraphCanvas to load/save positions**

In `src/components/pack-editor/GraphCanvas.tsx`, import the position API functions:

```typescript
import { fetchPackDefinition, fetchPackPositions, savePackPositions } from "../../api/workflow-packs";
```

Update `loadPack` to also fetch positions:

```typescript
  const loadPack = useCallback(async (key: string) => {
    setLoading(true);
    setError(null);
    try {
      const [pack, positions] = await Promise.all([
        fetchPackDefinition(key),
        fetchPackPositions(key),
      ]);
      const { nodes: newNodes, edges: newEdges } = deserializePack(pack, positions);
      setNodes(newNodes);
      setEdges(newEdges);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [setNodes, setEdges]);
```

Add an `onNodeDragStop` handler to save positions:

```typescript
  const onNodeDragStop = useCallback(() => {
    // Debounce: save after drag ends
    const posMap: Record<string, { x: number; y: number }> = {};
    for (const node of nodes) {
      posMap[node.id] = node.position;
    }
    void savePackPositions(packKey, posMap);
  }, [nodes, packKey]);
```

Pass it to `ReactFlow`:

```typescript
  <ReactFlow
    ...
    onNodeDragStop={onNodeDragStop}
  >
```

- [ ] **Step 4: Update deserializer tests**

Add a test to `src/components/pack-editor/__tests__/pack-deserializer.test.ts`:

```typescript
  it("uses saved positions when provided", () => {
    const saved = { implementation: { x: 100, y: 200 } };
    const { nodes } = deserializePack(SIMPLE_PACK, saved);
    expect(nodes[0].position).toEqual({ x: 100, y: 200 });
  });

  it("falls back to dagre when saved positions are null", () => {
    const { nodes: withNull } = deserializePack(MULTI_PHASE_PACK, null);
    const { nodes: withoutArg } = deserializePack(MULTI_PHASE_PACK);
    // Both should produce dagre-computed positions (not {0,0})
    expect(withNull[0].position.x).toBe(withoutArg[0].position.x);
  });
```

- [ ] **Step 5: Type check and run tests**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: Pass.

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/workflow-packs.ts src/components/pack-editor/pack-deserializer.ts src/components/pack-editor/GraphCanvas.tsx src/api/workflow-packs.ts src/components/pack-editor/__tests__/pack-deserializer.test.ts
git commit -m "feat: add positions persistence — save/load node positions via API"
```

---

### Task 11: Run full test suite and type check

**Files:**
- No new files — verification only

- [ ] **Step 1: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass — zero errors.

- [ ] **Step 2: Run all unit tests**

Run: `pnpm test`
Expected: All tests pass (including new deserializer and endpoint tests).

- [ ] **Step 3: Run lint**

Run: `pnpm lint`
Expected: Pass — no lint errors.

- [ ] **Step 4: Run build**

Run: `pnpm build`
Expected: Build succeeds. Check output for `vendor-xyflow` chunk in the asset list.

- [ ] **Step 5: Fix any issues found and commit**

If any issues found, fix them and commit:

```bash
git add -A
git commit -m "fix: address lint/type/test issues from stage 1 integration"
```
