# Node-Type-System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a TypeScript plugin system for reusable workflow node types that the graph-runner can dispatch to — the foundation for built-in Meeting, Cross-Dept, and Connector nodes.

**Architecture:** A `NodeTypeRegistry` (analog to `ConnectorRegistry`) holds `NodeTypeDefinition` instances. The `GraphRunner` gets a new optional constructor param for this registry and dispatches phases with `node_type` set to it. Built-in node types are registered in `server-main.ts`; community types are loaded from `server/node-types/community/` via dynamic import.

**Tech Stack:** Node.js 22+, TypeScript 5.9 strict, Vitest, Express 5, existing `graph-runner.ts` / `pack-schema.ts` / `server-main.ts` patterns.

---

## File Map

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `server/node-types/node-type-interface.ts` | All shared types: `NodeTypeDefinition`, `NodeConfigField`, `NodePortSchema`, `NodeExecuteContext`, `NodeExecuteResult` |
| Create | `server/node-types/node-type-registry.ts` | `NodeTypeRegistry` class (register / get / list) |
| Create | `server/node-types/node-type-loader.ts` | Scans `built-in/` and `community/` dirs, dynamic-imports each `index.ts` |
| Create | `server/node-types/built-in/echo/index.ts` | Minimal stub node type that passes inputs through as outputs — proves the pipeline |
| Create | `server/test/node-types/node-type-registry.test.ts` | Unit tests for registry |
| Create | `server/test/node-types/node-type-loader.test.ts` | Unit tests for loader |
| Modify | `server/packs/pack-schema.ts` | Add `node_type?: string` and `node_config?: Record<string,unknown>` to `PhaseSchema` |
| Modify | `server/modules/workflow/orchestration/graph-runner.ts` | Export `Database` type; add `nodeTypeRegistry` constructor param; add `executeNodeTypePhase()` method; dispatch in `_onPhaseComplete` |
| Modify | `server/server-main.ts` | Initialize `NodeTypeRegistry`, load built-in node types, pass to `GraphRunner` |
| Modify | `server/modules/routes/ops/workflow-packs.ts` | Add `GET /api/ops/node-types` endpoint |

---

### Task 1: Node-type interface file

**Files:**
- Create: `server/node-types/node-type-interface.ts`

- [ ] **Step 1: Create the interface file**

```typescript
// server/node-types/node-type-interface.ts

/**
 * The database interface used by GraphRunner — node types receive the same
 * interface so they can read task/subtask state if needed.
 */
export interface NodeDatabase {
  run(sql: string, ...params: unknown[]): unknown;
  get(sql: string, ...params: unknown[]): unknown;
  all(sql: string, ...params: unknown[]): unknown;
  exec?(sql: string): void;
}

/**
 * Context passed to NodeTypeDefinition.execute().
 * All values are fully resolved — no need to look up pack refs yourself.
 */
export interface NodeExecuteContext {
  /** ID of the parent task */
  taskId: string;

  /** ID of the current phase (e.g. "planning", "image_generation") */
  phaseId: string;

  /**
   * Resolved input values. Keys match the `name` fields from the node's
   * `inputs` schema. Values were loaded from prior-phase artifacts by
   * the graph-runner before this function is called.
   */
  inputs: Record<string, unknown>;

  /**
   * Static config values from `node_config` in pack.yaml.
   * Keys match the `key` fields in `configSchema`. Missing fields
   * are filled with their `default` value from the schema.
   */
  config: Record<string, unknown>;

  /** Database access for reading/writing task and subtask state */
  db: NodeDatabase;

  /**
   * WebSocket broadcast — send real-time updates to the dashboard.
   * Example: broadcast("subtask_update", { taskId, phaseId, status: "in_progress" })
   * Optional — not all environments provide this.
   */
  broadcast?: (type: string, payload: unknown) => void;

  /** ISO 639-1 language code of the user session (e.g. "en", "de", "ko") */
  lang: string;
}

/**
 * What execute() must return.
 */
export interface NodeExecuteResult {
  /**
   * - "success"           → phase done, downstream phases unblocked
   * - "error"             → phase failed, workflow stops
   * - "awaiting_approval" → phase paused, user must approve before continuing
   *                         (same as `gate: "user_approval"` on a normal phase)
   */
  status: "success" | "error" | "awaiting_approval";

  /**
   * Output values. Keys match the `name` fields in the node's `outputs` schema.
   * These are saved as artifacts and available to downstream phases via `from:`.
   */
  outputs: Record<string, unknown>;

  /**
   * Short human-readable description of what happened.
   * Appears in the Task Log in the dashboard.
   * Example: "Planning meeting completed — 4 action items generated"
   */
  summary?: string;

  /** Error message. Required when status is "error". */
  error?: string;
}

/**
 * One field in the node's static configuration (node_config in pack.yaml).
 * Every field MUST have a description — this text appears in the Graph Editor
 * directly under the field label so users know what to enter.
 */
export interface NodeConfigField {
  /** Key as used in node_config (snake_case, e.g. "max_rounds") */
  key: string;

  /** The data type of this field */
  type: "string" | "number" | "boolean" | "select";

  /** Human-readable label shown in the Graph Editor (e.g. "Maximum Meeting Rounds") */
  label: string;

  /**
   * Explanation shown directly under the label in the Graph Editor.
   * Tell the user WHAT this field does and give a hint about good values.
   * Example: "How many discussion rounds the planning meeting runs (recommended: 3–5)"
   */
  description: string;

  /** Default value used when node_config does not include this key */
  default?: string | number | boolean;

  /** For type "select" only — the list of allowed values */
  options?: Array<{ value: string; label: string }>;

  /** For type "number" only — minimum allowed value */
  min?: number;

  /** For type "number" only — maximum allowed value */
  max?: number;

  /** When true, the workflow will not start if this field is missing or empty */
  required?: boolean;
}

/**
 * One input or output port on a node.
 * Ports are the connection points in the Graph Editor.
 */
export interface NodePortSchema {
  /**
   * Internal name — used in `from:` references in pack.yaml.
   * Example: if outputs has name "plan_items", a downstream phase
   * can use `from: "planning.plan_items"`.
   */
  name: string;

  /**
   * Data type — determines the color of the connection line in the editor:
   * string/number/boolean → grey  |  json → purple  |  markdown → cyan
   * image → green  |  video → amber  |  audio → pink  |  document → blue
   */
  type:
    | "string"
    | "number"
    | "boolean"
    | "markdown"
    | "json"
    | "image"
    | "video"
    | "audio"
    | "document";

  /** Human-readable name shown on the port in the editor (e.g. "Planning Result") */
  label: string;

  /** Whether this port must be connected for the workflow to run */
  required: boolean;

  /** What data this port contains or expects. Shown as a tooltip in the editor. */
  description?: string;
}

/**
 * The full definition of a node type. Export a value that satisfies this
 * interface as the default export of your index.ts file.
 *
 * @example
 * ```ts
 * // server/node-types/community/my-node/index.ts
 * import type { NodeTypeDefinition } from "../../node-type-interface";
 *
 * const MyNode: NodeTypeDefinition = {
 *   key: "my_node",
 *   meta: { label: "My Node", description: "...", icon: "🔧", color: "#aaa", category: "custom" },
 *   configSchema: [],
 *   inputs: [],
 *   outputs: [],
 *   async execute(ctx) {
 *     return { status: "success", outputs: {}, summary: "done" };
 *   },
 * };
 *
 * export default MyNode;
 * ```
 */
export interface NodeTypeDefinition {
  /**
   * Unique key for this node type — referenced in pack.yaml as `node_type: <key>`.
   * Format: snake_case, e.g. "planning_meeting", "comfyui_generate"
   * Must be unique across built-in and community node types.
   * Community node types with the same key as a built-in override the built-in.
   */
  key: string;

  /** Display metadata for the Graph Editor and documentation */
  meta: {
    /** Short name shown in the editor node palette (e.g. "Planning Meeting") */
    label: string;

    /** One sentence describing what this node type does */
    description: string;

    /** Emoji or path to an SVG file used as the node icon */
    icon: string;

    /** Hex colour used for the node border and header in the editor */
    color: string;

    /**
     * Category determines which group this node appears under in the palette:
     * - "collaboration": multi-agent orchestration (meetings, cross-dept handoffs)
     * - "connector":     external service integrations (ComfyUI, web search, APIs)
     * - "control":       flow control (gates, conditions, fan-out)
     * - "custom":        everything else (community nodes)
     */
    category: "collaboration" | "connector" | "control" | "custom";

    /** URL to the detailed documentation page for this node type */
    docsUrl?: string;
  };

  /**
   * Configuration fields that can be set in node_config in pack.yaml.
   * These appear as a form in the Property Panel of the Graph Editor.
   * Every field MUST have a `description` — see NodeConfigField.
   */
  configSchema: NodeConfigField[];

  /** Inputs this node receives from earlier phases or from the pack input */
  inputs: NodePortSchema[];

  /** Outputs this node produces for downstream phases */
  outputs: NodePortSchema[];

  /**
   * The execution logic. Called by the graph-runner when this phase is reached.
   * Run any async work here — call external APIs, spawn sub-processes, etc.
   * The graph-runner waits for this promise before advancing the workflow.
   */
  execute(context: NodeExecuteContext): Promise<NodeExecuteResult>;

  /**
   * Optional: returns text injected into the agent prompt.
   * Only relevant for "hybrid" nodes where an agent works alongside the node.
   */
  getAgentGuidance?(context: NodeExecuteContext, lang: string): string;

  /**
   * Optional: verifies that the external service this node talks to is reachable.
   * Called from the Settings UI when a user configures a connector-based node.
   */
  testConnection?(config: Record<string, unknown>): Promise<{
    ok: boolean;
    message: string;
  }>;
}
```

- [ ] **Step 2: Verify TypeScript compiles (no code to run yet, just check)**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -20
```

Expected: no errors from the new file (it's pure types, nothing to import yet).

- [ ] **Step 3: Commit**

```bash
git add server/node-types/node-type-interface.ts
git commit -m "feat: add NodeTypeDefinition interface and related types"
```

---

### Task 2: NodeTypeRegistry

**Files:**
- Create: `server/node-types/node-type-registry.ts`
- Create: `server/test/node-types/node-type-registry.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// server/test/node-types/node-type-registry.test.ts
import { describe, it, expect } from "vitest";
import { NodeTypeRegistry } from "../../node-types/node-type-registry.ts";
import type { NodeTypeDefinition } from "../../node-types/node-type-interface.ts";

function makeNode(key: string): NodeTypeDefinition {
  return {
    key,
    meta: {
      label: `Test Node ${key}`,
      description: "A test node",
      icon: "🔧",
      color: "#aaa",
      category: "custom",
    },
    configSchema: [],
    inputs: [],
    outputs: [],
    async execute() {
      return { status: "success", outputs: {}, summary: "ok" };
    },
  };
}

describe("NodeTypeRegistry", () => {
  it("registers and retrieves a node type by key", () => {
    const registry = new NodeTypeRegistry();
    registry.register(makeNode("echo"));
    expect(registry.get("echo")).toBeDefined();
    expect(registry.get("echo")!.key).toBe("echo");
  });

  it("returns undefined for unknown key", () => {
    const registry = new NodeTypeRegistry();
    expect(registry.get("nonexistent")).toBeUndefined();
  });

  it("lists all registered node types", () => {
    const registry = new NodeTypeRegistry();
    registry.register(makeNode("alpha"));
    registry.register(makeNode("beta"));
    const list = registry.list();
    expect(list).toHaveLength(2);
    expect(list.map((n) => n.key)).toEqual(expect.arrayContaining(["alpha", "beta"]));
  });

  it("community node overrides built-in with same key", () => {
    const registry = new NodeTypeRegistry();
    const original = makeNode("my_node");
    const override = { ...makeNode("my_node"), meta: { ...makeNode("my_node").meta, label: "Overridden" } };
    registry.register(original);
    registry.register(override);
    expect(registry.get("my_node")!.meta.label).toBe("Overridden");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/node-types/node-type-registry.test.ts
```

Expected: FAIL with "Cannot find module '../../node-types/node-type-registry.ts'"

- [ ] **Step 3: Create the registry**

```typescript
// server/node-types/node-type-registry.ts
import type { NodeTypeDefinition } from "./node-type-interface.ts";

/**
 * Registry of all available node types. Built-in node types are registered
 * at server startup in server-main.ts. Community node types are loaded from
 * server/node-types/community/ and override built-in types with the same key.
 */
export class NodeTypeRegistry {
  private types = new Map<string, NodeTypeDefinition>();

  /**
   * Register a node type. If a node type with the same key already exists
   * it is replaced — this is how community node types override built-in ones.
   */
  register(def: NodeTypeDefinition): void {
    this.types.set(def.key, def);
  }

  /**
   * Look up a node type by its key (as used in `node_type:` in pack.yaml).
   * Returns undefined if the key is not registered.
   */
  get(key: string): NodeTypeDefinition | undefined {
    return this.types.get(key);
  }

  /**
   * List all registered node types.
   * Used by GET /api/ops/node-types and the Graph Editor palette.
   */
  list(): NodeTypeDefinition[] {
    return Array.from(this.types.values());
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/node-types/node-type-registry.test.ts
```

Expected: all 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server/node-types/node-type-registry.ts server/test/node-types/node-type-registry.test.ts
git commit -m "feat: add NodeTypeRegistry with register/get/list"
```

---

### Task 3: NodeTypeLoader

**Files:**
- Create: `server/node-types/node-type-loader.ts`
- Create: `server/node-types/built-in/echo/index.ts` (stub node — needed by loader test)
- Create: `server/test/node-types/node-type-loader.test.ts`

- [ ] **Step 1: Create the echo stub node (needed by loader to have something to load)**

```typescript
// server/node-types/built-in/echo/index.ts
import type { NodeTypeDefinition } from "../../node-type-interface.ts";

/**
 * Echo node — passes every input through as an output unchanged.
 * Used as a minimal example and for testing the node-type pipeline.
 */
const EchoNode: NodeTypeDefinition = {
  key: "echo",

  meta: {
    label: "Echo",
    description: "Passes all inputs through to outputs unchanged. Useful for testing and debugging workflows.",
    icon: "🔁",
    color: "#6b7280",
    category: "control",
    docsUrl: "docs/node-types/echo.md",
  },

  configSchema: [
    {
      key: "label",
      type: "string",
      label: "Log Label",
      description: "Optional label that appears in the task log when this node runs (e.g. 'Step 1 complete')",
      default: "",
      required: false,
    },
  ],

  inputs: [
    {
      name: "data",
      type: "json",
      label: "Input Data",
      required: false,
      description: "Any data to pass through. If not connected, outputs an empty object.",
    },
  ],

  outputs: [
    {
      name: "data",
      type: "json",
      label: "Output Data",
      required: true,
      description: "The same data that was received on the input port.",
    },
  ],

  async execute(ctx) {
    const label = (ctx.config.label as string) || "echo";
    return {
      status: "success",
      outputs: { data: ctx.inputs.data ?? {} },
      summary: label,
    };
  },
};

export default EchoNode;
```

- [ ] **Step 2: Write the failing loader test**

```typescript
// server/test/node-types/node-type-loader.test.ts
import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadNodeTypes } from "../../node-types/node-type-loader.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const builtInDir = path.resolve(__dirname, "../../node-types/built-in");
const communityDir = path.resolve(__dirname, "../../node-types/community");

describe("loadNodeTypes", () => {
  it("loads built-in node types", async () => {
    const registry = await loadNodeTypes(builtInDir, communityDir);
    expect(registry.list().length).toBeGreaterThan(0);
  });

  it("loads the echo built-in node type", async () => {
    const registry = await loadNodeTypes(builtInDir, communityDir);
    expect(registry.get("echo")).toBeDefined();
    expect(registry.get("echo")!.meta.label).toBe("Echo");
  });

  it("does not throw when community dir is empty or missing", async () => {
    const registry = await loadNodeTypes(builtInDir, "/nonexistent/community/dir");
    expect(registry.list().length).toBeGreaterThan(0); // built-ins still loaded
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/node-types/node-type-loader.test.ts
```

Expected: FAIL with "Cannot find module '../../node-types/node-type-loader.ts'"

- [ ] **Step 4: Create the loader**

```typescript
// server/node-types/node-type-loader.ts
import fs from "node:fs/promises";
import path from "node:path";
import { NodeTypeRegistry } from "./node-type-registry.ts";
import type { NodeTypeDefinition } from "./node-type-interface.ts";

/**
 * Scan a directory for subdirectories that contain an index.ts (or index.js
 * in production builds). Each subdirectory is treated as one node type.
 * Returns the absolute path to each found index file.
 */
async function scanNodeTypeDir(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const results: string[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const tsPath = path.join(dir, entry.name, "index.ts");
      const jsPath = path.join(dir, entry.name, "index.js");
      // Prefer .ts (dev), fall back to .js (production build)
      try {
        await fs.access(tsPath);
        results.push(tsPath);
      } catch {
        try {
          await fs.access(jsPath);
          results.push(jsPath);
        } catch {
          // Neither exists — skip this subdirectory
        }
      }
    }
    return results;
  } catch {
    // Directory doesn't exist — return empty list silently
    return [];
  }
}

/**
 * Load all node types from built-in and community directories.
 * Community node types override built-in ones with the same key.
 *
 * @param builtInDir  Absolute path to server/node-types/built-in/
 * @param communityDir Absolute path to server/node-types/community/
 */
export async function loadNodeTypes(builtInDir: string, communityDir: string): Promise<NodeTypeRegistry> {
  const registry = new NodeTypeRegistry();

  // Load built-in node types first
  for (const indexPath of await scanNodeTypeDir(builtInDir)) {
    try {
      const mod = await import(indexPath);
      const def = mod.default as NodeTypeDefinition;
      if (def?.key) {
        registry.register(def);
      }
    } catch (err) {
      console.error(`[node-types] Failed to load built-in node type from ${indexPath}:`, err);
    }
  }

  // Load community node types second — same key overrides built-in
  for (const indexPath of await scanNodeTypeDir(communityDir)) {
    try {
      const mod = await import(indexPath);
      const def = mod.default as NodeTypeDefinition;
      if (def?.key) {
        registry.register(def);
      }
    } catch (err) {
      console.error(`[node-types] Failed to load community node type from ${indexPath}:`, err);
    }
  }

  return registry;
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/node-types/node-type-loader.test.ts
```

Expected: all 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add server/node-types/node-type-loader.ts server/node-types/built-in/echo/index.ts server/test/node-types/node-type-loader.test.ts
git commit -m "feat: add NodeTypeLoader and echo built-in node type"
```

---

### Task 4: Pack Schema Extension

**Files:**
- Modify: `server/packs/pack-schema.ts` (lines 34–52, the `PhaseSchema` object)
- Modify (test): `server/test/packs/pack-schema.test.ts`

- [ ] **Step 1: Read existing pack schema tests to understand the pattern**

```bash
head -60 /home/adminis/Projects/claw-empire/server/test/packs/pack-schema.test.ts
```

- [ ] **Step 2: Write the failing test — add to existing pack-schema.test.ts**

Open `server/test/packs/pack-schema.test.ts` and add these test cases inside the existing `describe` block:

```typescript
// Add inside the existing describe block in pack-schema.test.ts:

it("accepts a phase with node_type and node_config", () => {
  const phase = {
    id: "planning",
    department: "planning",
    guidance: "guidance/planning.en.md",
    node_type: "planning_meeting",
    node_config: { max_rounds: 4, require_approval: false },
    inputs: [],
    outputs: [],
  };
  expect(() => PhaseSchema.parse(phase)).not.toThrow();
  const parsed = PhaseSchema.parse(phase);
  expect(parsed.node_type).toBe("planning_meeting");
  expect(parsed.node_config).toEqual({ max_rounds: 4, require_approval: false });
});

it("accepts a phase without node_type (existing packs still work)", () => {
  const phase = {
    id: "dev",
    department: "development",
    guidance: "guidance/dev.en.md",
    inputs: [],
    outputs: [],
  };
  expect(() => PhaseSchema.parse(phase)).not.toThrow();
  const parsed = PhaseSchema.parse(phase);
  expect(parsed.node_type).toBeUndefined();
  expect(parsed.node_config).toBeUndefined();
});
```

- [ ] **Step 3: Run to verify the new tests fail**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/packs/pack-schema.test.ts
```

Expected: the two new tests FAIL because `node_type` is not in the schema yet.

- [ ] **Step 4: Add node_type and node_config to PhaseSchema**

In `server/packs/pack-schema.ts`, the `PhaseSchema` starts at line 34. Add two new optional fields after the existing `hooks` field:

```typescript
// In PhaseSchema — add after the hooks field (currently the last field):
node_type: z.string().optional(),
node_config: z.record(z.string(), z.unknown()).optional(),
```

The full updated `PhaseSchema` object becomes:

```typescript
export const PhaseSchema = z.object({
  id: z
    .string()
    .regex(
      /^[a-z][a-z0-9_]*$/,
      "Phase ID must start with a letter and contain only lowercase letters, digits, and underscores",
    ),
  department: z.string(),
  guidance: z.string(),
  capability: z.string().optional(),
  capability_mode: z.enum(["server", "agent", "hybrid"]).default("agent"),
  gate: z.enum(["auto", "user_approval"]).default("auto"),
  skip_when: z.string().optional(),
  on_review_fail: OnReviewFailSchema.optional(),
  fan_out: z.object({ count_from: z.string() }).optional(),
  inputs: z.array(PhaseInputSchema).default([]),
  outputs: z.array(PhaseOutputSchema).default([]),
  hooks: PhaseHooksSchema.optional(),
  /** Key of the NodeTypeDefinition to execute for this phase (e.g. "planning_meeting"). */
  node_type: z.string().optional(),
  /** Static configuration values passed to the node type's execute() as ctx.config. */
  node_config: z.record(z.string(), z.unknown()).optional(),
});
```

- [ ] **Step 5: Run tests to verify all pass**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:api -- server/test/packs/pack-schema.test.ts
```

Expected: all tests (existing + new) PASS.

- [ ] **Step 6: Commit**

```bash
git add server/packs/pack-schema.ts server/test/packs/pack-schema.test.ts
git commit -m "feat: add node_type and node_config fields to PhaseSchema"
```

---

### Task 5: Graph-Runner Integration

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts`

The changes are:
1. Export the `Database` interface (currently unexported, line 47)
2. Add `nodeTypeRegistry` as an optional 4th constructor parameter
3. Add `executeNodeTypePhase()` private method (modeled on `executeConnectorPhase`)
4. Dispatch to it in `_onPhaseComplete` before the connector check (line 403)

- [ ] **Step 1: Export the Database interface**

In `graph-runner.ts` at line 47, change:

```typescript
interface Database {
```

to:

```typescript
export interface Database {
```

This allows node type implementations (and tests) to import the same `Database` type without redefining it.

- [ ] **Step 2: Add nodeTypeRegistry constructor parameter**

At line 117-121, update the constructor:

```typescript
constructor(
  private connectorRegistry?: ConnectorRegistry,
  private tracer?: Tracer,
  private metrics?: MetricsCollector,
  private nodeTypeRegistry?: NodeTypeRegistry,
) {}
```

Add the import at the top of the file (with the other imports):

```typescript
import type { NodeTypeRegistry } from "../../../node-types/node-type-registry.ts";
import type { NodeExecuteContext } from "../../../node-types/node-type-interface.ts";
```

- [ ] **Step 3: Add executeNodeTypePhase() method**

Add this private method directly after `executeConnectorPhase()` (after line 898):

```typescript
/**
 * Execute a phase that has a `node_type` set.
 * Marks the subtask in_progress, calls node.execute(), marks it done or
 * awaiting_approval, and returns whether execution was handled.
 */
private async executeNodeTypePhase(
  db: Database,
  taskId: string,
  phaseId: string,
  phase: Phase,
  pack: LoadedPack,
  rootDir: string,
): Promise<{ executed: boolean; status?: "success" | "error" | "awaiting_approval"; error?: string }> {
  if (!phase.node_type || !this.nodeTypeRegistry) {
    return { executed: false };
  }

  const nodeDef = this.nodeTypeRegistry.get(phase.node_type);
  if (!nodeDef) {
    return {
      executed: false,
      error: `Node type "${phase.node_type}" is not registered. ` +
        `Available types: ${this.nodeTypeRegistry.list().map((n) => n.key).join(", ")}`,
    };
  }

  // Mark subtask as in_progress
  db.run(
    "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ?",
    "in_progress",
    taskId,
    `[pipeline:${phaseId}]`,
  );

  try {
    // Resolve config: merge node_config from pack.yaml over defaults from configSchema
    const config: Record<string, unknown> = {};
    for (const field of nodeDef.configSchema) {
      config[field.key] = field.default;
    }
    if (phase.node_config) {
      Object.assign(config, phase.node_config);
    }

    // Resolve inputs from artifacts (same pattern as executeConnectorPhase)
    const inputs: Record<string, unknown> = {};
    for (const input of phase.inputs) {
      const ref = parseInputRef(input.from);
      if (ref) {
        const outputPhase = pack.graph.phases.find((p) => p.id === ref.sourcePhaseId);
        const outputDef = outputPhase?.outputs.find((o) => o.name === ref.outputName);
        if (outputDef?.path) {
          const resolvedPath = join(rootDir, outputDef.path.replace(/\{n\}/g, "*"));
          try {
            const { readFile } = await import("node:fs/promises");
            const content = await readFile(resolvedPath, "utf-8");
            inputs[input.name] = outputDef.type === "json" ? JSON.parse(content) : content;
          } catch {
            inputs[input.name] = resolvedPath;
          }
        }
      }
    }

    const ctx: NodeExecuteContext = {
      taskId,
      phaseId,
      inputs,
      config,
      db,
      lang: "en", // TODO: derive from task/user setting in a future pass
    };

    const result = await nodeDef.execute(ctx);

    if (result.status === "success") {
      db.run(
        "UPDATE subtasks SET status = ?, completed_at = ? WHERE task_id = ? AND title = ?",
        "done",
        Date.now(),
        taskId,
        `[pipeline:${phaseId}]`,
      );
      return { executed: true, status: "success" };
    }

    if (result.status === "awaiting_approval") {
      db.run(
        "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ?",
        "awaiting_approval",
        taskId,
        `[pipeline:${phaseId}]`,
      );
      return { executed: true, status: "awaiting_approval" };
    }

    // status === "error"
    db.run(
      "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ?",
      "pending",
      taskId,
      `[pipeline:${phaseId}]`,
    );
    return { executed: false, status: "error", error: result.error ?? "node type execution failed" };
  } catch (err) {
    db.run(
      "UPDATE subtasks SET status = ? WHERE task_id = ? AND title = ?",
      "pending",
      taskId,
      `[pipeline:${phaseId}]`,
    );
    return { executed: false, status: "error", error: err instanceof Error ? err.message : String(err) };
  }
}
```

- [ ] **Step 4: Add dispatch in _onPhaseComplete**

In `_onPhaseComplete`, at line 403, BEFORE the existing connector check block, add the node type check:

```typescript
// Auto-dispatch: if phase has node_type, execute via NodeTypeRegistry.
if (dsPhase.node_type && this.nodeTypeRegistry) {
  const nodeResult = await this.executeNodeTypePhase(db, taskId, dsId, dsPhase, pack, rootDir);
  if (nodeResult.executed) {
    if (nodeResult.status === "success") {
      const recursiveResult = await this._onPhaseComplete(db, taskId, dsId, pack, rootDir);
      nextPhases.push(...recursiveResult.nextPhases);
    }
    // awaiting_approval: stop here, user must approve
    // error: already reset to pending for manual retry
    continue;
  }
  // nodeResult.executed === false means node type not found — log and fall through to agent
  console.error(`[graph-runner] ${nodeResult.error}`);
}

// Auto-dispatch: if phase has capability_mode "server" and a connector is bound,
// execute the connector directly without spawning an agent.
if (dsPhase.capability_mode === "server" && dsPhase.capability && this.connectorRegistry) {
```

- [ ] **Step 5: Type-check the modified file**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | grep "graph-runner\|node-type"
```

Expected: no errors related to these files.

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts
git commit -m "feat: add node type dispatch to GraphRunner (_onPhaseComplete)"
```

---

### Task 6: Server-main Wiring

**Files:**
- Modify: `server/server-main.ts`

- [ ] **Step 1: Add imports at the top of server-main.ts**

Find the block where connectors are imported (around line 1-30) and add:

```typescript
import { loadNodeTypes } from "./node-types/node-type-loader.ts";
```

- [ ] **Step 2: Initialize NodeTypeRegistry after the pack system block**

After line 164 (`packRegistry.load(packs);`) and before the `graphRunner` construction on line 166, add:

```typescript
// ── Node type system initialization ──
const __nodeTypesDir = path.join(__dirname, "node-types");
const nodeTypeRegistry = await loadNodeTypes(
  path.join(__nodeTypesDir, "built-in"),
  path.join(__nodeTypesDir, "community"),
);
```

- [ ] **Step 3: Pass nodeTypeRegistry to GraphRunner**

Change line 166 from:

```typescript
const graphRunner = new GraphRunner(connectorRegistry, tracer, metricsCollector);
```

to:

```typescript
const graphRunner = new GraphRunner(connectorRegistry, tracer, metricsCollector, nodeTypeRegistry);
```

- [ ] **Step 4: Add nodeTypeRegistry to runtimeContext**

In the `runtimeContext` object (around line 170-200), after the `graphRunner` line, add:

```typescript
nodeTypeRegistry,
```

- [ ] **Step 5: Verify the server starts without errors**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -20
```

Expected: no TypeScript errors.

- [ ] **Step 6: Commit**

```bash
git add server/server-main.ts
git commit -m "feat: initialize NodeTypeRegistry and pass to GraphRunner in server-main"
```

---

### Task 7: API Endpoint GET /api/ops/node-types

**Files:**
- Modify: `server/modules/routes/ops/workflow-packs.ts`

The endpoint returns the serializable parts of each registered node type
(everything except the `execute` function, which can't be JSON-serialized).

- [ ] **Step 1: Find where to add the route**

The `workflow-packs.ts` file exports a `registerRoutes` function. The new endpoint goes at the end of the existing routes, before the closing brace. Look for a natural grouping point — add after the `GET /api/ops/workflow-packs/registry` handler (around line 513).

- [ ] **Step 2: Add the runtimeContext type for nodeTypeRegistry**

Check `server/types/` or the runtime context type definition to see where `nodeTypeRegistry` should be added. Find the file that defines `BaseRuntimeContext` or the route context type:

```bash
grep -rn "BaseRuntimeContext\|packRegistry.*:" /home/adminis/Projects/claw-empire/server/types/ | head -10
grep -rn "packRegistry" /home/adminis/Projects/claw-empire/server/modules/routes/ops/workflow-packs.ts | head -5
```

Add `nodeTypeRegistry?: NodeTypeRegistry` to the context type where `packRegistry` is defined.

- [ ] **Step 3: Add the route handler to workflow-packs.ts**

Inside the existing `registerWorkflowPackRoutes` (or equivalent) function, add:

```typescript
// GET /api/ops/node-types — list all registered node types for the Graph Editor palette
app.get("/api/ops/node-types", (_req, res) => {
  if (!nodeTypeRegistry) {
    return res.json([]);
  }
  const types = nodeTypeRegistry.list().map((def) => ({
    key: def.key,
    meta: def.meta,
    configSchema: def.configSchema,
    inputs: def.inputs,
    outputs: def.outputs,
    // execute() is a function — not serializable, intentionally excluded
  }));
  res.json(types);
});
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -20
```

Expected: no errors.

- [ ] **Step 5: Start the dev server and test the endpoint manually**

```bash
cd /home/adminis/Projects/claw-empire && curl -s http://localhost:8790/api/ops/node-types | head -40
```

Expected: JSON array with at least the `echo` node type:
```json
[{"key":"echo","meta":{"label":"Echo","description":"...","icon":"🔁","color":"#6b7280","category":"control"},"configSchema":[...],"inputs":[...],"outputs":[...]}]
```

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/workflow-packs.ts
git commit -m "feat: add GET /api/ops/node-types endpoint"
```

---

### Task 8: End-to-End Smoke Test

Verify the full pipeline works: a pack with `node_type: "echo"` runs through the graph-runner and the echo node executes.

- [ ] **Step 1: Create a test pack with an echo node phase**

```bash
mkdir -p /home/adminis/Projects/claw-empire/server/packs/community/echo-test
```

```yaml
# server/packs/community/echo-test/pack.yaml
pack:
  key: echo_test
  schema_version: 1
  name:
    en: Echo Test
  version: 0.1.0
  description:
    en: Minimal test pack that runs a single echo node phase.
  icon: 🔁

input:
  required:
    - key: message
      type: string
      label:
        en: Message

phases:
  - id: pass_through
    department: development
    guidance: ""
    node_type: echo
    node_config:
      label: "Echo test complete"
    inputs:
      - name: data
        from: input.message
    outputs:
      - name: data
        type: json
        path: output/echo.json

cost_profile:
  max_rounds: 1

qa_rules:
  require_test_evidence: false
  max_auto_fix_passes: 0

staff:
  name_pool:
    - name: Tester
      role: agent
      department: development
      personality: Methodical
  room_theme:
    floor1: "#1a1a1a"
    floor2: "#222"
    wall: "#333"
    accent: "#34d399"
  default_workspace: workspaces/echo-test

ui:
  slug: echo
  label:
    en: Echo Test
  summary:
    en: Test pack for the node type system
  departments:
    development:
      name: Development
      icon: 💻
      color: "#34d399"
```

- [ ] **Step 2: Restart dev server and verify pack loads**

```bash
curl -s http://localhost:8790/api/ops/workflow-packs/registry | grep echo_test
```

Expected: the `echo_test` pack appears in the registry response.

- [ ] **Step 3: Delete the test pack (it was only for manual verification)**

```bash
rm -rf /home/adminis/Projects/claw-empire/server/packs/community/echo-test
```

- [ ] **Step 4: Full typecheck and unit test run**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit && pnpm test:api
```

Expected: no TypeScript errors, all unit tests pass.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: node-type-system foundation complete (Baustein 1)"
```

---

## Self-Review Checklist

**Spec coverage:**
- [x] `NodeTypeDefinition` interface — Task 1
- [x] `NodeConfigField` with required `description` — Task 1
- [x] `NodePortSchema` — Task 1
- [x] `NodeExecuteContext` (taskId, phaseId, inputs, config, db, broadcast?, lang) — Task 1
- [x] `NodeExecuteResult` (status, outputs, summary, error) — Task 1
- [x] `NodeTypeRegistry` (register, get, list) — Task 2
- [x] Community overrides built-in by key — Task 2 (test), Task 3 (loader)
- [x] `loadNodeTypes(builtInDir, communityDir)` — Task 3
- [x] Echo built-in node type as example — Task 3
- [x] `node_type` and `node_config` in PhaseSchema — Task 4
- [x] Backward compatibility (phases without node_type unchanged) — Task 4 (test)
- [x] `Database` type exported from graph-runner — Task 5
- [x] `GraphRunner` dispatches to node type before connector check — Task 5
- [x] Config defaults merged from `configSchema` — Task 5
- [x] `awaiting_approval` status handled — Task 5
- [x] Server-main initialization — Task 6
- [x] `GET /api/ops/node-types` endpoint — Task 7
- [x] End-to-end smoke test — Task 8

**Gap:** `broadcast` is wired as optional (`broadcast?: ...`) in `NodeExecuteContext` but not yet passed from `GraphRunner`. This is intentional for Baustein 1 — the graph-runner does not currently have access to the WS broadcast function. Baustein 4 (Feedback Loop) will resolve this when broadcast is threaded through the runtime context to the graph-runner.
