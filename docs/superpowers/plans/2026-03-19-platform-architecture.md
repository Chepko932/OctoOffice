# Platform Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hardcoded workflow pipelines, CLI provider logic, and ComfyUI coupling with a declarative, graph-based pack system, typed adapter interface, and capability-routed connectors.

**Architecture:** Three abstraction layers — Packs (YAML graph definitions), Connectors (capability-based external tool bindings), Adapters (typed CLI/HTTP provider interfaces) — all loaded from disk at startup, validated with Zod, and executed by a generic graph-runner that replaces all pack-specific orchestration code.

**Tech Stack:** TypeScript 5.9, Zod 4 (validation), js-yaml (YAML parsing), Vitest (testing), Express 5 (routes)

**Spec:** `docs/superpowers/specs/2026-03-19-platform-architecture-design.md`

---

## File Structure

### New Files

| Path | Responsibility |
|---|---|
| `server/adapters/adapter-interface.ts` | `ProviderAdapter`, `CliAdapter`, `HttpAdapter` interfaces, `InvocationContext`, `AdapterStreamEvent` types |
| `server/adapters/registry.ts` | `AdapterRegistry` class — register, get, listAvailable |
| `server/adapters/claude.ts` | Claude Code CLI adapter |
| `server/adapters/codex.ts` | Codex CLI adapter |
| `server/adapters/gemini.ts` | Gemini CLI adapter |
| `server/adapters/opencode.ts` | OpenCode CLI adapter |
| `server/adapters/openclaw.ts` | OpenClaw CLI adapter |
| `server/adapters/copilot.ts` | GitHub Copilot HTTP adapter |
| `server/adapters/antigravity.ts` | Antigravity HTTP adapter |
| `server/connectors/connector-interface.ts` | `Connector`, `ConnectorCapability`, `ConnectorExecuteResult`, `CapabilityBindingConfig` types |
| `server/connectors/registry.ts` | `ConnectorRegistry` class — capability routing, binding management |
| `server/connectors/built-in/comfyui/connector.ts` | ComfyUI connector wrapping existing `comfyui-connector.ts` |
| `server/connectors/built-in/comfyui/types.ts` | Re-export existing ComfyUI types |
| `server/connectors/built-in/web-search/connector.ts` | Web search connector stub (Tavily/Serper placeholder) |
| `server/packs/pack-schema.ts` | All Zod schemas for pack.yaml validation |
| `server/packs/pack-loader.ts` | `PackLoader` class — scan, parse, validate, cache guidance |
| `server/packs/pack-registry.ts` | `PackRegistry` — loaded packs access, get by key |
| `server/modules/workflow/orchestration/graph-runner.ts` | `GraphRunner` — seedSubtasks, onPhaseComplete, bridgeArtifacts |
| `server/modules/workflow/orchestration/artifact-bridge.ts` | Generic artifact bridging — resolve refs, read, validate, inject |
| `server/modules/workflow/orchestration/graph-builder.ts` | Build adjacency maps from phase definitions, topo-sort |
| `server/packs/built-in/video-preprod/pack.yaml` | Video pipeline pack definition |
| `server/packs/built-in/video-preprod/guidance/*.md` | Per-phase guidance files (7 phases x 5 languages = 35 files) |
| `server/packs/built-in/video-preprod/schemas/*.json` | Artifact validation schemas |
| `server/packs/built-in/web-research/pack.yaml` | Research pipeline pack definition |
| `server/packs/built-in/web-research/guidance/*.md` | Per-phase guidance files (5 phases x 5 languages = 25 files) |
| `server/packs/built-in/web-research/schemas/*.json` | Artifact validation schemas |
| `server/packs/built-in/design-studio/pack.yaml` | Design studio pack definition |
| `server/packs/built-in/design-studio/guidance/*.md` | Guidance files |
| `server/packs/built-in/development/pack.yaml` | Development pack definition |
| `server/packs/built-in/novel/pack.yaml` | Novel pack definition |
| `server/packs/built-in/report/pack.yaml` | Report pack definition |
| `server/packs/built-in/video-preprod/hooks/remotion-gate.ts` | Pre-run hook for assembly (from video-render-engine-gate.ts) |
| `server/packs/built-in/video-preprod/hooks/probe-video-artifact.ts` | Post-run hook for assembly (from video-artifact.ts) |
| `server/packs/built-in/design-studio/hooks/sync-design-assets.ts` | Post-run hook (from design-asset.ts) |

### Test Files

| Path | Tests |
|---|---|
| `server/test/adapters/adapter-registry.test.ts` | Registry registration, get, listAvailable |
| `server/test/adapters/claude-adapter.test.ts` | buildArgs, parseStreamChunk, detectSubtask |
| `server/test/adapters/codex-adapter.test.ts` | buildArgs, parseStreamChunk, spawn_agent detection |
| `server/test/adapters/gemini-adapter.test.ts` | buildArgs, parseStreamChunk, plan JSON parsing |
| `server/test/adapters/openclaw-adapter.test.ts` | buildArgs with profile, flag delivery |
| `server/test/connectors/connector-registry.test.ts` | Capability routing, binding, fallback |
| `server/test/connectors/comfyui-connector.test.ts` | Wraps existing connector, execute/testConnection |
| `server/test/packs/pack-schema.test.ts` | Zod schema validation — valid, invalid, defaults |
| `server/test/packs/pack-loader.test.ts` | Scan directories, validate graphs, guidance loading |
| `server/test/workflow/orchestration/graph-runner.test.ts` | Seed, advance sequential, fan-out, fan-in, gates, skip_when, retry |
| `server/test/workflow/orchestration/artifact-bridge.test.ts` | Direct ref, wildcard, indexed, schema validation |
| `server/test/workflow/orchestration/graph-builder.test.ts` | Adjacency, topo-sort, cycle detection, orphan detection |

### Files to Delete (after migration complete)

| Path | Replaced By |
|---|---|
| `server/modules/workflow/packs/video-pipeline-phases.ts` | `graph-runner.ts` + `video-preprod/pack.yaml` |
| `server/modules/workflow/packs/research-pipeline-phases.ts` | `graph-runner.ts` + `web-research/pack.yaml` |
| `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts` | `artifact-bridge.ts` |
| `server/modules/workflow/packs/research-artifact-bridge.ts` | `artifact-bridge.ts` |
| `server/modules/workflow/packs/execution-guidance.ts` | Per-pack guidance markdown files |
| `server/modules/workflow/orchestration/run-complete-video.ts` | `graph-runner.onPhaseComplete()` |
| `server/modules/workflow/orchestration/run-complete-research.ts` | `graph-runner.onPhaseComplete()` |
| `server/modules/workflow/core/cli-tools.ts` | Individual adapter files |
| `server/modules/workflow/orchestration/video-render-engine-gate.ts` | Phase hook: `hooks/remotion-gate.ts` |
| `server/modules/workflow/orchestration/video-artifact.ts` | Phase hook: `hooks/probe-video-artifact.ts` |
| `server/modules/workflow/packs/design-asset.ts` | Phase hook: `hooks/sync-design-assets.ts` |

### Files to Modify

| Path | Change |
|---|---|
| `server/modules/workflow/orchestration/run-complete-handler.ts` | Delegate to `graphRunner.onPhaseComplete()` |
| `server/modules/workflow/agents/cli-runtime.ts` | Use `adapterRegistry.get()` instead of switch |
| `server/modules/workflow/packs/definitions.ts` | Read from pack-loader instead of hardcoded array |
| `src/app/office-workflow-pack.ts` | Read `staff` from pack.yaml definitions |
| `src/components/settings/ComfyUiSettingsTab.tsx` | Become generic `ConnectorSettingsTab` |
| `server/modules/routes/ops/comfyui-workflows.ts` | Become generic connector routes |
| `server/modules/routes/core/tasks/execution-run.ts` | Use graph-runner for seeding, pack-loader for guidance |
| `server/server-main.ts` | Initialize pack-loader, adapter-registry, connector-registry at startup |
| `CLAUDE.md` | Document new architecture |

---

## Task 1: Adapter Interface & Registry

**Files:**
- Create: `server/adapters/adapter-interface.ts`
- Create: `server/adapters/registry.ts`
- Test: `server/test/adapters/adapter-registry.test.ts`

- [ ] **Step 1: Write adapter interface types**

```typescript
// server/adapters/adapter-interface.ts
export interface InvocationContext {
  prompt: string;
  workdir: string;
  model?: string;
  reasoningLevel?: string;
  profile?: string;
  maxTurns?: number;
  env?: Record<string, string>;
}

export interface AdapterStreamEvent {
  type: "output" | "tool_use" | "subtask_created" | "subtask_done" | "error";
  content: string;
  metadata?: Record<string, unknown>;
}

export interface ProviderAdapter {
  name: string;
  providerType: string;
  transport: "cli" | "http";
  parseStreamChunk(raw: string): AdapterStreamEvent[];
  detectSubtask?(raw: string): { title: string; description: string } | null;
  detectSubtaskDone?(raw: string): { id: string } | null;
  testEnvironment(): Promise<{ ok: boolean; version?: string; message: string }>;
}

export interface CliAdapter extends ProviderAdapter {
  transport: "cli";
  buildArgs(context: InvocationContext): string[];
  promptDelivery: "stdin" | "flag";
  promptFlag?: string;
}

export interface HttpAdapter extends ProviderAdapter {
  transport: "http";
  buildRequest(
    context: InvocationContext,
    config: Record<string, unknown>,
  ): {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
    stream?: boolean;
  };
}

export function isCliAdapter(adapter: ProviderAdapter): adapter is CliAdapter {
  return adapter.transport === "cli";
}

export function isHttpAdapter(adapter: ProviderAdapter): adapter is HttpAdapter {
  return adapter.transport === "http";
}
```

- [ ] **Step 2: Write failing registry tests**

```typescript
// server/test/adapters/adapter-registry.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { AdapterRegistry } from "../../adapters/registry.js";
import type { CliAdapter, AdapterStreamEvent } from "../../adapters/adapter-interface.js";

function createMockCliAdapter(providerType: string): CliAdapter {
  return {
    name: `Mock ${providerType}`,
    providerType,
    transport: "cli" as const,
    promptDelivery: "stdin" as const,
    buildArgs: () => [providerType, "--test"],
    parseStreamChunk: () => [],
    testEnvironment: async () => ({ ok: true, message: "mock" }),
  };
}

describe("AdapterRegistry", () => {
  let registry: AdapterRegistry;

  beforeEach(() => {
    registry = new AdapterRegistry();
  });

  it("registers and retrieves an adapter", () => {
    const adapter = createMockCliAdapter("claude");
    registry.register(adapter);
    expect(registry.get("claude")).toBe(adapter);
  });

  it("throws on unknown provider", () => {
    expect(() => registry.get("unknown")).toThrow("No adapter registered for provider: unknown");
  });

  it("lists registered adapters", () => {
    registry.register(createMockCliAdapter("claude"));
    registry.register(createMockCliAdapter("codex"));
    const list = registry.list();
    expect(list).toHaveLength(2);
    expect(list.map((a) => a.providerType)).toEqual(["claude", "codex"]);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/adapters/adapter-registry.test.ts`
Expected: FAIL — module not found

- [ ] **Step 4: Implement AdapterRegistry**

```typescript
// server/adapters/registry.ts
import type { ProviderAdapter } from "./adapter-interface.js";

export class AdapterRegistry {
  private adapters = new Map<string, ProviderAdapter>();

  register(adapter: ProviderAdapter): void {
    this.adapters.set(adapter.providerType, adapter);
  }

  get(providerType: string): ProviderAdapter {
    const adapter = this.adapters.get(providerType);
    if (!adapter) {
      throw new Error(`No adapter registered for provider: ${providerType}`);
    }
    return adapter;
  }

  list(): ProviderAdapter[] {
    return [...this.adapters.values()];
  }

  async listAvailable(): Promise<Array<{ name: string; providerType: string; transport: string; available: boolean }>> {
    const results = [];
    for (const adapter of this.adapters.values()) {
      const env = await adapter.testEnvironment();
      results.push({
        name: adapter.name,
        providerType: adapter.providerType,
        transport: adapter.transport,
        available: env.ok,
      });
    }
    return results;
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/adapters/adapter-registry.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/adapters/adapter-interface.ts server/adapters/registry.ts server/test/adapters/adapter-registry.test.ts
git commit -m "feat: add adapter interface and registry"
```

---

## Task 2: CLI Adapters — Claude, Codex, Gemini, OpenCode, OpenClaw

**Files:**
- Create: `server/adapters/claude.ts`
- Create: `server/adapters/codex.ts`
- Create: `server/adapters/gemini.ts`
- Create: `server/adapters/opencode.ts`
- Create: `server/adapters/openclaw.ts`
- Reference: `server/modules/workflow/core/cli-tools.ts:49-112` (buildAgentArgs cases)
- Reference: `server/modules/workflow/agents/cli-runtime.ts:49-154` (stream parsing)
- Test: `server/test/adapters/claude-adapter.test.ts`
- Test: `server/test/adapters/codex-adapter.test.ts`
- Test: `server/test/adapters/gemini-adapter.test.ts`
- Test: `server/test/adapters/openclaw-adapter.test.ts`

- [ ] **Step 1: Write failing Claude adapter test**

```typescript
// server/test/adapters/claude-adapter.test.ts
import { describe, it, expect } from "vitest";
import { claudeAdapter } from "../../adapters/claude.js";

describe("claudeAdapter", () => {
  it("has correct provider type", () => {
    expect(claudeAdapter.providerType).toBe("claude");
    expect(claudeAdapter.transport).toBe("cli");
    expect(claudeAdapter.promptDelivery).toBe("stdin");
  });

  it("builds correct args with model", () => {
    const args = claudeAdapter.buildArgs({
      prompt: "test",
      workdir: "/tmp",
      model: "claude-sonnet-4-6",
      maxTurns: 100,
    });
    expect(args).toContain("claude");
    expect(args).toContain("--dangerously-skip-permissions");
    expect(args).toContain("--print");
    expect(args).toContain("--output-format");
    expect(args).toContain("stream-json");
    expect(args).toContain("--model");
    expect(args).toContain("claude-sonnet-4-6");
    expect(args).toContain("--max-turns");
    expect(args).toContain("100");
  });

  it("builds args without model", () => {
    const args = claudeAdapter.buildArgs({ prompt: "test", workdir: "/tmp" });
    expect(args).not.toContain("--model");
  });

  it("parses stream-json output line", () => {
    const events = claudeAdapter.parseStreamChunk('{"type":"assistant","content":"hello"}');
    expect(events.length).toBeGreaterThanOrEqual(0); // Implementation-specific
  });

  it("detects Task tool use as subtask", () => {
    const raw = JSON.stringify({
      type: "tool_use",
      tool: "Task",
      input: { title: "Fix bug", description: "Fix the login bug" },
    });
    const result = claudeAdapter.detectSubtask?.(raw);
    expect(result).toEqual({ title: "Fix bug", description: "Fix the login bug" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/adapters/claude-adapter.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement Claude adapter**

Extract logic from `cli-tools.ts:67-82` and `cli-runtime.ts` Claude-specific parsing into `server/adapters/claude.ts`. Reference the existing code for exact arg construction and stream parsing patterns.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/adapters/claude-adapter.test.ts`
Expected: PASS

- [ ] **Step 5: Implement remaining CLI adapters**

For each adapter, extract the corresponding case from `cli-tools.ts:buildAgentArgs()`:
- `codex.ts` — from lines 57-66 (multi_agent, yolo, model via -m, reasoning via -c)
- `gemini.ts` — from lines 83-92 (yolo/approval-mode, stream-json)
- `opencode.ts` — from lines 93-98 (run subcommand, -m, json format)
- `openclaw.ts` — from lines 99-105 (profile isolation, --message flag, promptDelivery: "flag")

- [ ] **Step 6: Write and run tests for Codex, Gemini, OpenClaw adapters**

Run: `pnpm exec vitest run server/test/adapters/`
Expected: ALL PASS

- [ ] **Step 7: Commit**

```bash
git add server/adapters/claude.ts server/adapters/codex.ts server/adapters/gemini.ts server/adapters/opencode.ts server/adapters/openclaw.ts server/test/adapters/
git commit -m "feat: implement CLI adapters for all 5 providers"
```

---

## Task 3: HTTP Adapters — Copilot, Antigravity

**Files:**
- Create: `server/adapters/copilot.ts`
- Create: `server/adapters/antigravity.ts`
- Reference: `server/modules/workflow/core/cli-tools.ts:106-108` (HTTP agent throw)

- [ ] **Step 1: Write failing HTTP adapter tests**

```typescript
// server/test/adapters/copilot-adapter.test.ts
import { describe, it, expect } from "vitest";
import { copilotAdapter } from "../../adapters/copilot.js";

describe("copilotAdapter", () => {
  it("has correct transport type", () => {
    expect(copilotAdapter.transport).toBe("http");
    expect(copilotAdapter.providerType).toBe("copilot");
  });

  it("builds a valid HTTP request", () => {
    const req = copilotAdapter.buildRequest(
      { prompt: "test", workdir: "/tmp" },
      { apiUrl: "http://localhost:3000" },
    );
    expect(req.url).toBeDefined();
    expect(req.method).toBe("POST");
    expect(req.headers).toBeDefined();
  });
});
```

Same pattern for `antigravity-adapter.test.ts`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm exec vitest run server/test/adapters/copilot-adapter.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement Copilot HTTP adapter**

Stub implementation — the existing code throws for these providers. The adapter wraps the existing HTTP agent launch path.

- [ ] **Step 4: Implement Antigravity HTTP adapter**

Same pattern as Copilot.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm exec vitest run server/test/adapters/`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/adapters/copilot.ts server/adapters/antigravity.ts server/test/adapters/copilot-adapter.test.ts server/test/adapters/antigravity-adapter.test.ts
git commit -m "feat: add HTTP adapters for Copilot and Antigravity"
```

---

## Task 4: Connector Interface & Registry

**Files:**
- Create: `server/connectors/connector-interface.ts`
- Create: `server/connectors/registry.ts`
- Test: `server/test/connectors/connector-registry.test.ts`

- [ ] **Step 1: Write connector interface types**

```typescript
// server/connectors/connector-interface.ts
export interface ConnectorCapability {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

export interface ConnectorExecuteResult {
  status: "success" | "error" | "timeout";
  artifacts: Array<{
    path: string;
    type: string;
    metadata?: Record<string, unknown>;
  }>;
  costInfo?: {
    tokens?: number;
    credits?: number;
    durationMs: number;
  };
  error?: string;
}

export interface CapabilityBindingConfig {
  connector: string;
  timeout_ms?: number;
  max_retries?: number;
  connector_config: Record<string, unknown>;
}

export interface Connector {
  name: string;
  capabilities: ConnectorCapability[];
  execute(
    capability: string,
    input: Record<string, unknown>,
    config: Record<string, unknown>,
  ): Promise<ConnectorExecuteResult>;
  getAgentGuidance?(capability: string, config: Record<string, unknown>, lang: string): string;
  testConnection(config: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
}
```

- [ ] **Step 2: Write failing registry tests**

Test: register connector, bind capability, execute capability, handle missing binding, list available connectors per capability.

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/connectors/connector-registry.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement ConnectorRegistry**

```typescript
// server/connectors/registry.ts
export class ConnectorRegistry {
  private connectors = new Map<string, Connector>();
  private bindings = new Map<string, CapabilityBindingConfig>();

  registerConnector(connector: Connector): void;
  setBinding(capability: string, config: CapabilityBindingConfig): void;
  async executeCapability(capability: string, input: Record<string, unknown>): Promise<ConnectorExecuteResult>;
  getAgentGuidance(capability: string, lang: string): string | null;
  getAvailableConnectors(capability: string): Connector[];
}
```

Include timeout enforcement and retry logic in `executeCapability()`.

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/connectors/connector-registry.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/connectors/connector-interface.ts server/connectors/registry.ts server/test/connectors/
git commit -m "feat: add connector interface and capability-routing registry"
```

---

## Task 5: ComfyUI Connector Wrapper

**Files:**
- Create: `server/connectors/built-in/comfyui/connector.ts`
- Create: `server/connectors/built-in/comfyui/types.ts`
- Reference: `server/modules/workflow/comfyui/comfyui-connector.ts` (existing code to wrap)
- Reference: `server/modules/workflow/comfyui/types.ts` (existing types)
- Test: `server/test/connectors/comfyui-connector.test.ts`

- [ ] **Step 1: Write failing test for ComfyUI connector wrapper**

Test: connector exposes text2img and img2video capabilities, getAgentGuidance returns ComfyUI-specific instructions, testConnection checks server availability.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/connectors/comfyui-connector.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement ComfyUI connector**

Wrap existing functions from `server/modules/workflow/comfyui/comfyui-connector.ts`:
- `execute("text2img", ...)` → calls `submitWorkflow()` + `pollJobCompletion()` + `downloadOutput()`
- `execute("img2video", ...)` → same flow with different workflow config
- `getAgentGuidance()` → returns ComfyUI URL, workflow node info, parameter hints
- `testConnection()` → GET `/system_stats` on configured server

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/connectors/comfyui-connector.test.ts`
Expected: PASS

- [ ] **Step 5: Create community directory**

```bash
mkdir -p server/connectors/community
touch server/connectors/community/.gitkeep
```

- [ ] **Step 6: Create web-search connector stub**

```typescript
// server/connectors/built-in/web-search/connector.ts
// Placeholder — capabilities: ["web_search"]
// execute() throws "No web search provider configured"
// getAgentGuidance() returns instructions for agent to use built-in tools
```

- [ ] **Step 7: Commit**

```bash
git add server/connectors/
git commit -m "feat: wrap ComfyUI as connector, add web-search stub"
```

---

## Task 6: Pack Schema & Validation

**Files:**
- Create: `server/packs/pack-schema.ts`
- Test: `server/test/packs/pack-schema.test.ts`

- [ ] **Step 1: Write failing schema validation tests**

Test cases:
- Valid minimal pack (single phase, no inputs)
- Valid complex pack (fan-out, fan-in, capabilities, gates, skip_when, on_review_fail)
- Invalid: missing required fields (pack.key, phases)
- Invalid: phase id with uppercase letters
- Defaults: capability_mode defaults to "hybrid", gate defaults to "auto"
- All sub-schemas: PackInputFieldSchema, CostProfileSchema, QaRulesSchema, StaffSchema, PhaseHooksSchema

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/packs/pack-schema.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement all Zod schemas**

Implement exactly as defined in the spec, Section 6. All schemas from the spec:
`PhaseOutputSchema`, `PhaseInputSchema`, `OnReviewFailSchema`, `PhaseSchema`, `PhaseHooksSchema`, `PackInputFieldSchema`, `CostProfileSchema`, `QaRulesSchema`, `StaffMemberSchema`, `StaffSchema`, `PackDefinitionSchema`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/packs/pack-schema.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/packs/pack-schema.ts server/test/packs/pack-schema.test.ts
git commit -m "feat: add Zod schemas for pack.yaml validation"
```

---

## Task 7: Graph Builder — Adjacency Maps & Topo-Sort

**Files:**
- Create: `server/modules/workflow/orchestration/graph-builder.ts`
- Test: `server/test/workflow/orchestration/graph-builder.test.ts`

- [ ] **Step 1: Write failing graph builder tests**

Test cases:
- Linear chain (A → B → C): correct adjacency, topo-sort order
- Fan-out (A → B[0..N]): adjacency from A to B
- Fan-in (B.* → C): adjacency from B to C
- Diamond (A → B, A → C, B → C): correct merge
- Cycle detection: A → B → A throws PackValidationError
- Orphan detection: disconnected phase throws
- Root identification: phases with no inputs
- Terminal identification: phases with no downstream consumers

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/workflow/orchestration/graph-builder.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement graph-builder**

```typescript
// server/modules/workflow/orchestration/graph-builder.ts
import type { PackPhase, PackGraph } from "./graph-runner.js"; // types imported from shared location

export function buildGraph(phases: PackPhase[]): PackGraph;
export function topoSort(phases: PackPhase[], adjacency: Map<string, string[]>): string[];
export function findRoots(phases: PackPhase[]): string[];
export function findTerminals(packKey: string, phases: PackPhase[], adjacency: Map<string, string[]>): string[];
export function assertAcyclic(adjacency: Map<string, string[]>): void;
export function assertNoOrphans(phases: PackPhase[], adjacency: Map<string, string[]>, roots: string[]): void;
export function parseInputRef(ref: string): {
  sourcePhaseId: string;
  outputName: string;
  isWildcard: boolean;
  index: string | undefined; // "{n}" or undefined
  jsonPath: string | undefined; // sub-path into JSON content
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/workflow/orchestration/graph-builder.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/graph-builder.ts server/test/workflow/orchestration/graph-builder.test.ts
git commit -m "feat: graph builder with adjacency maps, topo-sort, cycle detection"
```

---

## Task 8: Pack Loader

**Files:**
- Create: `server/packs/pack-loader.ts`
- Create: `server/packs/pack-registry.ts`
- Test: `server/test/packs/pack-loader.test.ts`
- Dependency: `server/packs/pack-schema.ts` (Task 6)
- Dependency: `server/modules/workflow/orchestration/graph-builder.ts` (Task 7)

- [ ] **Step 1: Write failing pack loader tests**

Test cases (use temp directories with test YAML files):
- Loads a valid pack.yaml and builds graph
- Pre-loads guidance files into cache
- Falls back to `en` when requested language file is missing
- Rejects invalid YAML (Zod validation error)
- Rejects cyclic graph
- Rejects broken input references
- Community pack overrides built-in with same key
- Reports clear error with pack key + file path on failure

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/packs/pack-loader.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement PackLoader**

```typescript
// server/packs/pack-loader.ts
export interface LoadedPack {
  key: string;
  source: "built-in" | "community";
  definition: PackDefinition;
  graph: PackGraph;
  guidanceCache: Map<string, string>; // "concept.en" → markdown content
}

export class PackLoader {
  async loadAll(builtInDir: string, communityDir: string): Promise<LoadedPack[]>;
  async loadPack(dir: string, source: "built-in" | "community"): Promise<LoadedPack>;
  private validateGraph(graph: PackGraph): void;
  private loadGuidanceFiles(packDir: string, phases: PackPhase[]): Promise<Map<string, string>>;
  getGuidance(pack: LoadedPack, phaseId: string, lang: string): string; // with en fallback
}
```

- [ ] **Step 4: Implement PackRegistry**

```typescript
// server/packs/pack-registry.ts
export class PackRegistry {
  private packs = new Map<string, LoadedPack>();
  load(packs: LoadedPack[]): void;
  get(packKey: string): LoadedPack;
  list(): LoadedPack[];
  listEnabled(): LoadedPack[];
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/packs/pack-loader.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server/packs/pack-loader.ts server/packs/pack-registry.ts server/test/packs/pack-loader.test.ts
git commit -m "feat: pack loader with YAML parsing, graph validation, guidance caching"
```

---

## Task 9: Write Built-in Pack YAML Files

**Files:**
- Create: `server/packs/built-in/video-preprod/pack.yaml`
- Create: `server/packs/built-in/web-research/pack.yaml`
- Create: `server/packs/built-in/design-studio/pack.yaml`
- Create: `server/packs/built-in/development/pack.yaml`
- Create: `server/packs/built-in/novel/pack.yaml`
- Create: `server/packs/built-in/report/pack.yaml`
- Create: `server/packs/community/.gitkeep`
- Reference: `server/modules/workflow/packs/definitions.ts` (existing pack seeds)
- Reference: `server/modules/workflow/packs/video-pipeline-phases.ts` (phase definitions)
- Reference: `server/modules/workflow/packs/research-pipeline-phases.ts` (phase definitions)

- [ ] **Step 1: Write video-preprod/pack.yaml**

Translate from `definitions.ts:177-220` + `video-pipeline-phases.ts` into YAML format as shown in the spec. Include all 7 phases with inputs/outputs, capabilities, gate on concept, on_review_fail on image_review, staff pool, room theme.

- [ ] **Step 2: Write web-research/pack.yaml**

Translate from `definitions.ts:221-248` + `research-pipeline-phases.ts`. Include depth input field with enum, fan-out on crawl with count_from, skip_when on fact_check, fan-in on synthesis.

- [ ] **Step 3: Write design-studio/pack.yaml**

Single-phase pack from `definitions.ts:62-127`. Include capability references, hooks for design asset sync.

- [ ] **Step 4: Write development, novel, report pack.yaml files**

Simpler packs — single or dual phase, no pipelines. Translate from `definitions.ts`.

- [ ] **Step 5: Validate all packs load correctly**

```typescript
// Quick validation script or test
const loader = new PackLoader();
const packs = await loader.loadAll("server/packs/built-in", "server/packs/community");
assert(packs.length === 6);
```

Run: `pnpm exec vitest run server/test/packs/pack-loader.test.ts`
Expected: PASS (with integration test that loads built-in packs)

- [ ] **Step 6: Commit**

```bash
git add server/packs/built-in/ server/packs/community/.gitkeep
git commit -m "feat: write all 6 built-in pack YAML definitions"
```

---

## Task 10: Extract Guidance Files

**Files:**
- Create: `server/packs/built-in/video-preprod/guidance/*.md` (35 files: 7 phases x 5 langs)
- Create: `server/packs/built-in/web-research/guidance/*.md` (25 files: 5 phases x 5 langs)
- Create: `server/packs/built-in/design-studio/guidance/*.md`
- Reference: `server/modules/workflow/packs/execution-guidance.ts:1-1453` (source text)

- [ ] **Step 1: Extract video pipeline guidance**

Extract from `execution-guidance.ts:300-1453` (`buildVideoPipelinePhasePrompt`). Each phase has multi-language text blocks. Create one `.md` file per phase per language:
- `concept.en.md`, `concept.ko.md`, `concept.ja.md`, `concept.zh.md`, `concept.de.md`
- Same for: screenplay, image-gen, image-review, video-gen, voice-prep, assembly

The guidance text includes ComfyUI instructions, prompt structure rules, output format requirements. Preserve all of this verbatim.

- [ ] **Step 2: Extract research pipeline guidance**

Extract from `execution-guidance.ts` (`buildResearchPipelinePhasePrompt` and `buildResearchPipelineGuidance`). Create files for: planning, crawl, synthesis, fact-check, final-report.

- [ ] **Step 3: Extract design studio guidance**

Extract from `execution-guidance.ts:29-88`. Design rules, skill doc references, handoff JSON format, accessibility checklist.

- [ ] **Step 4: Verify pack loader reads all guidance files**

Run: `pnpm exec vitest run server/test/packs/pack-loader.test.ts`
Expected: PASS — guidance cache populated for all phases and languages

- [ ] **Step 5: Commit**

```bash
git add server/packs/built-in/*/guidance/
git commit -m "feat: extract guidance markdown files from execution-guidance.ts"
```

---

## Task 11: Extract Artifact Schemas

**Files:**
- Create: `server/packs/built-in/video-preprod/schemas/shot-list.schema.json`
- Create: `server/packs/built-in/web-research/schemas/search-strategy.schema.json`
- Create: `server/packs/built-in/web-research/schemas/fact-check-result.schema.json`
- Reference: `server/modules/workflow/packs/research-artifact-bridge.ts` (SearchStrategySchema, FactCheckResultSchema)

- [ ] **Step 1: Convert Zod schemas to JSON Schema**

Extract `SearchStrategySchema` and `FactCheckResultSchema` from `research-artifact-bridge.ts` and convert to JSON Schema format. Create `shot-list.schema.json` from the video pipeline's expected format.

- [ ] **Step 2: Commit**

```bash
git add server/packs/built-in/*/schemas/
git commit -m "feat: extract artifact validation schemas as JSON Schema files"
```

---

## Task 12: Generic Artifact Bridge

**Files:**
- Create: `server/modules/workflow/orchestration/artifact-bridge.ts`
- Test: `server/test/workflow/orchestration/artifact-bridge.test.ts`
- Dependency: `server/modules/workflow/orchestration/graph-builder.ts` (parseInputRef)

- [ ] **Step 1: Write failing artifact bridge tests**

Test cases (use temp dirs with mock artifact files):
- Direct reference: reads file, returns content
- Direct reference with schema: validates content against JSON schema
- Wildcard reference: globs all matching files, returns array
- Indexed reference: reads JSON, extracts element at index
- Injects resolved content into subtask description string
- Schema validation failure: returns content with warning (non-blocking)
- Missing file: returns null with warning

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/workflow/orchestration/artifact-bridge.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement artifact bridge**

```typescript
// server/modules/workflow/orchestration/artifact-bridge.ts
export interface ArtifactBridgeContext {
  taskId: string;
  rootDir: string;
  pack: LoadedPack;
}

export async function bridgeArtifactsForPhase(
  db: Database,
  ctx: ArtifactBridgeContext,
  targetPhaseId: string,
  fanOutIndex?: number,
): Promise<void>;

export async function resolveArtifactRef(
  rootDir: string,
  ref: string,
  outputDef: PhaseOutput,
  fanOutIndex?: number,
): Promise<{ content: string | null; warning?: string }>;

export async function validateArtifact(
  content: string,
  schemaPath: string,
  packDir: string,
): Promise<{ valid: boolean; error?: string }>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run server/test/workflow/orchestration/artifact-bridge.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/artifact-bridge.ts server/test/workflow/orchestration/artifact-bridge.test.ts
git commit -m "feat: generic artifact bridge with ref resolution and schema validation"
```

---

## Task 13: Graph Runner

**Files:**
- Create: `server/modules/workflow/orchestration/graph-runner.ts`
- Test: `server/test/workflow/orchestration/graph-runner.test.ts`
- Dependency: `server/modules/workflow/orchestration/graph-builder.ts` (Task 7)
- Dependency: `server/modules/workflow/orchestration/artifact-bridge.ts` (Task 12)
- Dependency: `server/packs/pack-loader.ts` (Task 8)
- Dependency: `server/connectors/registry.ts` (Task 4)

- [ ] **Step 1: Write failing graph runner tests**

Test cases (use in-memory SQLite for DB):
- **seedSubtasks**: Linear pack → creates subtasks, root=pending, rest=blocked
- **seedSubtasks**: Fan-out pack → creates placeholder for fan-out phase
- **seedSubtasks**: Root phases get pack input injected into description
- **onPhaseComplete — sequential**: Completing phase A unblocks phase B
- **onPhaseComplete — fan-out**: Completing planning phase resolves count, creates N crawl subtasks
- **onPhaseComplete — fan-in**: Completing last crawler unblocks synthesis
- **onPhaseComplete — diamond**: Both B and C must complete before D unblocks
- **onPhaseComplete — gate**: Phase with `gate: user_approval` sets `awaiting_approval`, does NOT unblock
- **onPhaseComplete — skip_when**: Phase with truthy skip_when is marked `skipped`, downstream unblocks
- **onPhaseComplete — on_review_fail**: Review phase with failures re-activates target phase
- **onPhaseComplete — terminal**: Last phase completing marks task as done
- **Capability execution**: Phase with `capability_mode: server` calls connectorRegistry
- **Capability execution**: Phase with `capability_mode: agent` injects guidance into prompt
- **Capability execution**: Phase with `capability_mode: hybrid` tries server, falls back to agent
- **Phase hooks**: pre_run and post_run hooks are called at correct times

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run server/test/workflow/orchestration/graph-runner.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement GraphRunner**

```typescript
// server/modules/workflow/orchestration/graph-runner.ts
export class GraphRunner {
  constructor(
    private db: Database,
    private connectorRegistry: ConnectorRegistry,
    private packRegistry: PackRegistry,
  ) {}

  async seedSubtasks(taskId: string, pack: LoadedPack, taskInput: Record<string, unknown>): Promise<void>;

  async onPhaseComplete(taskId: string, completedPhaseId: string, pack: LoadedPack): Promise<{
    advanced: boolean;
    nextPhases: string[];
    taskDone: boolean;
  }>;

  async buildPhasePrompt(pack: LoadedPack, phaseId: string, lang: string, taskId: string): Promise<string>;

  private async executeCapability(phase: PackPhase, input: Record<string, unknown>, lang: string): Promise<ConnectorExecuteResult | null>;
  /**
   * Evaluates skip_when expressions. Uses a simple, safe dot-path equality parser.
   * Supported syntax: "input.field == 'value'" and "input.field != 'value'"
   * NO eval() or new Function() — parse the expression string directly:
   * 1. Split on " == " or " != "
   * 2. Resolve left side as dot-path into taskInput (e.g., "input.depth" → taskInput.depth)
   * 3. Compare with right side (strip quotes)
   * This covers all current use cases (depth-based skipping) without security risk.
   */
  private evaluateSkipWhen(expression: string, taskInput: Record<string, unknown>): boolean;
  private async runHook(hookPath: string, context: HookContext): Promise<{ ok: boolean; message?: string }>;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm exec vitest run server/test/workflow/orchestration/graph-runner.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts server/test/workflow/orchestration/graph-runner.test.ts
git commit -m "feat: graph runner with seeding, phase advancement, capability execution"
```

---

## Task 14: Integrate Adapters into CLI Runtime

**Files:**
- Modify: `server/modules/workflow/agents/cli-runtime.ts`
- Modify: `server/server-main.ts` (initialize adapter registry)
- Reference: `server/adapters/registry.ts` (Task 1)

- [ ] **Step 1: Initialize adapter registry in server-main.ts**

Import all adapters and register them at server startup. Pass registry to CLI runtime factory.

- [ ] **Step 2: Refactor cli-runtime.ts to use adapter registry**

Replace the provider switch in `spawnCliAgent()`:
- `buildAgentArgs()` call → `adapter.buildArgs(context)`
- Provider-specific stdin vs flag logic → `adapter.promptDelivery`
- Provider-specific stream parsing → `adapter.parseStreamChunk()`
- Subtask detection → `adapter.detectSubtask()` / `adapter.detectSubtaskDone()`

Keep the process management (spawn, timeout, kill, log streaming) — only replace the provider-specific parts.

- [ ] **Step 3: Run existing tests to verify no regression**

Run: `pnpm test:api`
Expected: PASS — existing tests still work

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/agents/cli-runtime.ts server/server-main.ts
git commit -m "refactor: use adapter registry in CLI runtime"
```

---

## Task 15: Integrate Graph Runner into Execution Flow

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts`
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts`
- Modify: `server/server-main.ts` (initialize pack-loader, graph-runner)

- [ ] **Step 1: Initialize pack-loader and graph-runner at server startup**

In `server-main.ts`:
- Load all packs via `PackLoader.loadAll("server/packs/built-in", "server/packs/community")`
- Initialize `PackRegistry` with loaded packs
- Initialize `GraphRunner` with db, connectorRegistry, packRegistry
- Pass to route handlers and run-complete handler

- [ ] **Step 2: Refactor execution-run.ts**

Replace pack-specific seeding and guidance:
- `seedVideoPipelineSubtasks()` → `graphRunner.seedSubtasks(taskId, pack, taskInput)`
- `seedResearchPipelineSubtasks()` → same
- `buildVideoPipelinePhasePrompt()` → `graphRunner.buildPhasePrompt(pack, phaseId, lang, taskId)`
- `buildWorkflowPackExecutionGuidance()` → `packRegistry.get(packKey)` + guidance from cache

- [ ] **Step 3: Refactor run-complete-handler.ts**

Replace pack-specific handlers:
- `handleVideoPhaseAdvancement()` → `graphRunner.onPhaseComplete(taskId, phaseId, pack)`
- `handleResearchPhaseAdvancement()` → same
- Keep the common logic: agent status update, XP, scheduling, failure handling

- [ ] **Step 4: Run all tests**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/core/tasks/execution-run.ts server/modules/workflow/orchestration/run-complete-handler.ts server/server-main.ts
git commit -m "refactor: integrate graph-runner into execution flow and run-complete handler"
```

---

## Task 16: Migrate Phase Hooks

**Files:**
- Create: `server/packs/built-in/video-preprod/hooks/remotion-gate.ts`
- Create: `server/packs/built-in/video-preprod/hooks/probe-video-artifact.ts`
- Create: `server/packs/built-in/design-studio/hooks/sync-design-assets.ts`
- Reference: `server/modules/workflow/orchestration/run-complete-video.ts:454-586` (video artifact gating)
- Reference: `server/modules/workflow/packs/design-asset.ts` (design asset sync)

- [ ] **Step 1: Extract Remotion gate hook**

Extract `evaluateRemotionOnlyGateFromLogFiles` logic from `run-complete-video.ts` into a standalone hook function that receives `HookContext` and returns `{ ok: boolean; message?: string }`.

- [ ] **Step 2: Extract video artifact probe hook**

Extract `probeVideoArtifact` logic into a post_run hook for the assembly phase.

- [ ] **Step 3: Extract design asset sync hook**

Wrap `syncDesignArtifactsFromWorktree` from `design-asset.ts` as a post_run hook.

- [ ] **Step 4: Run tests**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/packs/built-in/*/hooks/
git commit -m "feat: migrate Remotion gate, video probe, design asset sync to phase hooks"
```

---

## Task 17: Migrate office-workflow-pack.ts to Read from Pack YAML

**Files:**
- Modify: `src/app/office-workflow-pack.ts`
- Reference: Pack YAML files (Task 9) — staff sections

- [ ] **Step 1: Add API endpoint to serve pack metadata**

Create or extend route to return pack definitions (name, staff pool, room theme) from the pack registry. The frontend needs this data for office rendering.

- [ ] **Step 2: Refactor office-workflow-pack.ts**

Replace hardcoded `VIDEO_PREPROD_NAME_POOL`, `WEB_RESEARCH_NAME_POOL`, etc. with data fetched from the pack registry API. Keep the `buildOfficePackStarterAgents()` function but have it read from pack metadata instead of hardcoded arrays.

- [ ] **Step 3: Run frontend tests**

Run: `pnpm test:web`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/office-workflow-pack.ts
git commit -m "refactor: read staff pools and room themes from pack YAML definitions"
```

---

## Task 18: Connector Settings UI

**Files:**
- Modify: `src/components/settings/ComfyUiSettingsTab.tsx` → rename to `ConnectorSettingsTab.tsx`
- Modify: `server/modules/routes/ops/comfyui-workflows.ts` → extend to generic connector routes

- [ ] **Step 1: Extend backend routes for generic connector management**

Add routes:
- `GET /api/ops/connectors` — list registered connectors with their capabilities
- `GET /api/ops/connector-bindings` — get current capability bindings from settings
- `PUT /api/ops/connector-bindings` — update capability bindings
- `POST /api/ops/connectors/:name/test` — test connector connection

Keep existing ComfyUI workflow routes working (they're used by the ComfyUI connector internally).

- [ ] **Step 2: Refactor settings tab to show all connectors**

Replace ComfyUI-specific UI with:
- Capability bindings section (dropdown per capability)
- Installed connectors list with status
- Per-connector configuration form
- Test connection button

- [ ] **Step 3: Run frontend tests**

Run: `pnpm test:web`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/settings/ server/modules/routes/ops/
git commit -m "feat: generic connector settings UI replacing ComfyUI-specific tab"
```

---

## Task 18b: Workflow Pack Settings UI

**Files:**
- Create: `src/components/settings/WorkflowPackSettingsTab.tsx`
- Modify: Settings parent component to include new tab

- [ ] **Step 1: Add backend endpoint for pack management**

Add routes:
- `GET /api/ops/workflow-packs/loaded` — list loaded packs from PackRegistry (key, name, version, source, enabled, phase count)
- `POST /api/ops/workflow-packs/reload` — re-scan directories and reload all packs

- [ ] **Step 2: Build WorkflowPackSettingsTab component**

UI layout:
```
Settings > Workflow Packs
├── Built-in Packs
│   ├── Video Pre-Production  ✅ Enabled   [Configure] [View Graph]
│   ├── Web Research          ✅ Enabled   [Configure]
│   └── ...
├── Community Packs
│   ├── (none installed)
│   └── + Scan server/packs/community/
├── [Reload Packs]
```

- "View Graph" opens a read-only visualization of phase connections (can be simple text DAG for now, visual node editor is Stage 2)
- "Reload Packs" calls the reload endpoint
- Enable/disable toggles update the `workflow_packs` table `enabled` column

- [ ] **Step 3: Run frontend tests**

Run: `pnpm test:web`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/settings/WorkflowPackSettingsTab.tsx server/modules/routes/ops/
git commit -m "feat: workflow pack settings UI with reload and enable/disable"
```

---

## Task 18c: Gate Approval UI & Backend Endpoint

**Files:**
- Modify: `src/components/` (subtask display — add approval button when status is `awaiting_approval`)
- Create: Backend endpoint for gate approval

- [ ] **Step 1: Add backend approval endpoint**

Add route:
- `POST /api/core/tasks/:taskId/phases/:phaseId/approve` — approves a gated phase

Implementation:
1. Verify the subtask matching `[pipeline:{phaseId}]` has status `awaiting_approval`
2. Call `graphRunner.onPhaseComplete()` to trigger downstream unblocking
3. Return updated task state

- [ ] **Step 2: Add approval button to subtask UI**

When a subtask has status `awaiting_approval`:
- Show a prominent "Approve & Continue" button
- Show the phase outputs for user review (e.g., concept document)
- On click: call the approval endpoint, refresh task state

- [ ] **Step 3: Update GraphRunner to set `awaiting_approval` status**

In `onPhaseComplete()`, when a completed phase has `gate: user_approval`:
- Set the completed subtask status to `awaiting_approval` instead of `done`
- Do NOT unblock downstream phases
- When the approval endpoint is called, set status to `done` and proceed with normal downstream unblocking

Note: this requires a new subtask status value `awaiting_approval` in the DB. Add it to the status enum.

- [ ] **Step 4: Run tests**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/ server/modules/routes/core/
git commit -m "feat: gate approval UI and backend endpoint for user_approval phases"
```

---

## Task 19: Delete Old Pipeline Code

**Files to delete:**
- `server/modules/workflow/packs/video-pipeline-phases.ts`
- `server/modules/workflow/packs/research-pipeline-phases.ts`
- `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts`
- `server/modules/workflow/packs/research-artifact-bridge.ts`
- `server/modules/workflow/packs/execution-guidance.ts`
- `server/modules/workflow/orchestration/run-complete-video.ts`
- `server/modules/workflow/orchestration/run-complete-research.ts`
- `server/modules/workflow/core/cli-tools.ts`
- `server/modules/workflow/packs/design-asset.ts` (moved to hook)
- `server/modules/workflow/orchestration/video-render-engine-gate.ts` (moved to hook)
- `server/modules/workflow/orchestration/video-artifact.ts` (moved to hook)

- [ ] **Step 1: Verify no remaining imports**

Search for imports of each file to be deleted. Fix any remaining references.

Run: `pnpm exec tsc --noEmit`
Expected: No errors referencing deleted files

- [ ] **Step 2: Delete old files**

Remove all files listed above.

- [ ] **Step 3: Remove old tests**

Delete or update test files that reference the deleted modules:
- `server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts`
- `server/test/workflow/packs/video-pipeline-schemas.test.ts`

- [ ] **Step 4: Run full test suite**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git rm server/modules/workflow/packs/video-pipeline-phases.ts server/modules/workflow/packs/research-pipeline-phases.ts server/modules/workflow/packs/video-pipeline-artifact-bridge.ts server/modules/workflow/packs/research-artifact-bridge.ts server/modules/workflow/packs/execution-guidance.ts server/modules/workflow/orchestration/run-complete-video.ts server/modules/workflow/orchestration/run-complete-research.ts server/modules/workflow/core/cli-tools.ts server/modules/workflow/packs/design-asset.ts server/modules/workflow/orchestration/video-render-engine-gate.ts server/modules/workflow/orchestration/video-artifact.ts
git rm server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts server/test/workflow/packs/video-pipeline-schemas.test.ts
git commit -m "chore: delete old hardcoded pipeline code replaced by graph-runner"
```

---

## Task 20: Update definitions.ts to Read from Pack Loader

**Files:**
- Modify: `server/modules/workflow/packs/definitions.ts`

- [ ] **Step 1: Replace hardcoded pack seeds**

Replace `DEFAULT_WORKFLOW_PACK_SEEDS` with a function that reads from the pack registry and converts to the `WorkflowPackSeed` format for backward compatibility with any remaining consumers.

- [ ] **Step 2: Run tests**

Run: `pnpm test`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add server/modules/workflow/packs/definitions.ts
git commit -m "refactor: definitions.ts reads from pack-loader instead of hardcoded seeds"
```

---

## Task 21: Update CLAUDE.md

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Update project structure section**

Add `server/packs/`, `server/connectors/`, `server/adapters/` to the project structure tree. Remove references to deleted files.

- [ ] **Step 2: Update architecture notes**

Replace the pipeline-specific sections with the new three-layer architecture description:
- Pack system (YAML, graph-based, guidance files)
- Connector system (capability routing, ComfyUI as first connector)
- Adapter system (CLI + HTTP providers)
- Graph-runner (generic orchestration)

- [ ] **Step 3: Update common pitfalls**

Add notes about:
- Community packs go in `server/packs/community/`
- New connectors implement the `Connector` interface in `server/connectors/`
- New CLI providers implement `CliAdapter` in `server/adapters/`
- Pack YAML changes require server restart (or reload via settings)

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md with new platform architecture"
```

---

## Task 22: Final Integration Test & Type Check

- [ ] **Step 1: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: No errors (run `pnpm lint:fix` if needed)

- [ ] **Step 3: Format**

Run: `pnpm format:check`
Expected: No errors (run `pnpm format` if needed)

- [ ] **Step 4: Full test suite**

Run: `pnpm test`
Expected: ALL PASS

- [ ] **Step 5: Dev server smoke test**

Run: `pnpm dev`
Verify:
- Server starts without errors
- All 6 packs load successfully (check server logs)
- Creating a task with video_preprod pack seeds correct subtasks
- Kanban board shows subtasks as before
- Settings > Connectors tab works
- Office view renders correctly

- [ ] **Step 6: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: final integration fixes for platform architecture"
```
