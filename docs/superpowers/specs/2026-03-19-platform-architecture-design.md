# Platform Architecture: Declarative Packs, Connectors & Adapters

> Turn OctoOffice from a vertical application into an extensible platform — while keeping batteries included.

## Summary

This design introduces three abstraction layers that decouple workflow definitions, external tool integrations, and CLI provider bindings from the core orchestration engine:

1. **Declarative Workflow Packs** — YAML-based, graph-structured workflow definitions with automatic dependency resolution, fan-out/fan-in, and artifact bridging
2. **Connectors** — A capability-based abstraction for external tools (ComfyUI, Kling, Veo3, Tavily, etc.) with server-side, agent-side, and hybrid execution modes
3. **Adapters** — A typed interface for CLI providers (Claude Code, Codex, Gemini, OpenClaw, etc.) replacing the current monolithic switch statement

All three layers support community extensions via local file directories scanned at server startup.

## Motivation

- Workflow logic (video pipeline phases, research fan-out, artifact bridging) is currently hardcoded in TypeScript across 7+ files. Adding a new workflow pack requires modifying core server code.
- The ComfyUI connector is tightly coupled to the video pipeline. Users who want to use Kling, Veo3, or Replicate instead cannot swap providers without code changes.
- CLI provider logic lives in a growing switch statement in `cli-tools.ts`. Adding a new provider means editing core orchestration code.
- This design makes all three extensible without touching core code, while migrating all existing functionality to the new system (clean break, not a wrapper).

## Approach

**Clean Break** — The existing hardcoded pipeline code is replaced entirely. All six built-in packs (video_preprod, web_research_report, design_studio, development, novel, report) are migrated to YAML. Old pipeline-specific files are deleted.

**Stage 1** (this spec): Declarative format, graph runner, connectors, adapters — all functional.
**Stage 2** (implemented): Visual node editor for pack creation/editing in the browser. See section 9.

---

## 1. Directory Structure

```
server/
├── packs/                              # Workflow Pack definitions
│   ├── built-in/                       # Ships with OctoOffice
│   │   ├── video-preprod/
│   │   │   ├── pack.yaml               # Pack definition with phase graph
│   │   │   ├── guidance/               # Phase-specific prompts per language
│   │   │   │   ├── concept.en.md
│   │   │   │   ├── concept.ko.md
│   │   │   │   ├── concept.ja.md
│   │   │   │   ├── concept.zh.md
│   │   │   │   ├── concept.de.md
│   │   │   │   ├── screenplay.en.md
│   │   │   │   └── ...
│   │   │   └── schemas/                # JSON Schemas for artifact validation
│   │   │       └── shot-list.schema.json
│   │   ├── web-research/
│   │   │   ├── pack.yaml
│   │   │   ├── guidance/
│   │   │   └── schemas/
│   │   ├── design-studio/
│   │   │   ├── pack.yaml
│   │   │   ├── guidance/
│   │   │   └── schemas/
│   │   ├── development/
│   │   │   └── pack.yaml
│   │   ├── novel/
│   │   │   └── pack.yaml
│   │   └── report/
│   │       └── pack.yaml
│   └── community/                      # User-created packs (scanned at startup)
│       └── .gitkeep
│
├── connectors/                         # External tool integrations
│   ├── connector-interface.ts          # Connector type definitions
│   ├── registry.ts                     # ConnectorRegistry + capability routing
│   ├── built-in/
│   │   ├── comfyui/
│   │   │   ├── connector.ts            # Existing comfyui-connector.ts, wrapped
│   │   │   └── types.ts
│   │   └── web-search/
│   │       └── connector.ts            # Placeholder for Tavily/Serper/Brave
│   └── community/                      # User-created connectors
│       └── .gitkeep
│
├── adapters/                           # CLI provider bindings
│   ├── adapter-interface.ts            # CliAdapter type definitions
│   ├── registry.ts                     # AdapterRegistry
│   ├── claude.ts                  # CLI
│   ├── codex.ts                   # CLI
│   ├── gemini.ts                  # CLI
│   ├── opencode.ts                # CLI
│   ├── openclaw.ts                # CLI
│   ├── copilot.ts                 # HTTP
│   └── antigravity.ts             # HTTP
│
└── modules/
    └── workflow/
        └── orchestration/
            ├── graph-runner.ts          # Generic phase graph runner
            ├── artifact-bridge.ts       # Generic artifact bridging
            └── run-complete-handler.ts  # Refactored: delegates to graph-runner
```

---

## 2. Pack YAML Format

Packs use a graph-based model inspired by ComfyUI nodes. Each phase is a node with typed inputs and outputs. Dependencies are implicit — a phase waits for all phases whose outputs it references as inputs.

### Example: Video Pre-Production Pack

```yaml
pack:
  key: video_preprod
  schema_version: 1
  name:
    en: "Video Pre-Production"
    ko: "영상 사전제작"
    ja: "映像プリプロダクション"
    zh: "视频预制作"
    de: "Video-Vorproduktion"
  version: 1.0.0
  description:
    en: "7-phase autonomous video production pipeline"
  icon: "\U0001F3AC"

input:
  required:
    - key: topic
      type: string
      label: { en: "Topic / Briefing", ko: "주제 / 브리핑" }
    - key: style
      type: string
      label: { en: "Visual Style", ko: "비주얼 스타일" }
  optional:
    - key: duration_seconds
      type: number
      default: 60
      label: { en: "Target Duration (s)" }

phases:
  - id: concept
    department: planning
    guidance: guidance/concept.{lang}.md
    gate: user_approval
    outputs:
      - name: concept_doc
        type: markdown
        path: video_output/concept.md
      - name: character_sheet
        type: json
        path: video_output/characters.json

  - id: screenplay
    department: planning
    guidance: guidance/screenplay.{lang}.md
    inputs:
      - name: concept
        from: concept.concept_doc
      - name: characters
        from: concept.character_sheet
    outputs:
      - name: shot_list
        type: json
        path: video_output/shot_list.json
        schema: schemas/shot-list.schema.json

  - id: image_generation
    department: dev
    guidance: guidance/image-gen.{lang}.md
    capability: text2img
    capability_mode: hybrid
    fan_out:
      count_from: screenplay.shot_list.scenes.length
    inputs:
      - name: scene
        from: screenplay.shot_list.scenes[{n}]
    outputs:
      - name: image
        type: image
        path: "video_output/images/scene_{n}.png"

  - id: image_review
    department: qa
    guidance: guidance/image-review.{lang}.md
    on_review_fail:
      rerun: image_generation
      max_passes: 2
      flag_output: regen_flags
    inputs:
      - name: all_images
        from: image_generation.image.*
      - name: shot_list
        from: screenplay.shot_list
    outputs:
      - name: review_result
        type: json
        path: video_output/image_review.json
      - name: regen_flags
        type: json
        path: video_output/regen_flags.json

  - id: video_generation
    department: dev
    guidance: guidance/video-gen.{lang}.md
    capability: img2video
    capability_mode: hybrid
    fan_out:
      count_from: screenplay.shot_list.scenes.length
    inputs:
      - name: image
        from: image_generation.image[{n}]
      - name: scene
        from: screenplay.shot_list.scenes[{n}]
    outputs:
      - name: clip
        type: video
        path: "video_output/clips/scene_{n}.mp4"

  # NOTE: voice_prep intentionally depends only on screenplay, not on image_review.
  # This means it runs in parallel with image_generation/review/video_generation.
  # This is a deliberate improvement over the old sequential pipeline.
  - id: voice_prep
    department: planning
    guidance: guidance/voice-prep.{lang}.md
    inputs:
      - name: shot_list
        from: screenplay.shot_list
    outputs:
      - name: voiceover_script
        type: json
        path: video_output/voiceover.json

  - id: assembly
    department: dev
    guidance: guidance/assembly.{lang}.md
    inputs:
      - name: all_clips
        from: video_generation.clip.*
      - name: voiceover
        from: voice_prep.voiceover_script
      - name: shot_list
        from: screenplay.shot_list
    outputs:
      - name: final_video
        type: video
        path: video_output/final.mp4

cost_profile:
  max_rounds: 5
  default_reasoning: medium

qa_rules:
  max_auto_fix_passes: 2

staff:
  name_pool:
    - { name: Vision, role: team_leader, department: planning }
    - { name: Script, role: agent, department: planning }
    - { name: Pixel, role: agent, department: dev }
    - { name: Clip, role: agent, department: dev }
    - { name: Lens, role: agent, department: qa }
  room_theme:
    floor1: "#1a1a2e"
    floor2: "#16213e"
    wall: "#0f3460"
    accent: "#e94560"
```

### Graph semantics

- **Dependency resolution**: A phase is blocked until all phases it references via `inputs[].from` are complete.
- **Fan-out**: `fan_out.count_from` references a JSON path in an upstream output or a pack input field (e.g., `input.crawler_count`). The count is resolved at activation time (not at seeding time), because the upstream output may not exist yet. N subtasks are created: `[pipeline:image_generation:0]` through `[pipeline:image_generation:N-1]`.
- **Fan-in**: An input with `.*` wildcard (e.g., `image_generation.image.*`) collects all fan-out outputs and waits for all of them to complete.
- **Indexed reference**: `image_generation.image[{n}]` maps 1:1 in a fan-out context — subtask N gets output N.
- **Root phases**: Phases with no inputs are roots. They are seeded as `pending`, all others as `blocked`.
- **Terminal phases**: Phases with no downstream consumers. When all terminal phases complete, the task is done.
- **Approval gates**: A phase with `gate: user_approval` pauses after completion. Downstream phases remain blocked until the user explicitly approves in the UI. This replaces the implicit CEO approval gate on the video concept phase.
- **Conditional phases**: A phase with `skip_when` is evaluated at activation time. If the expression is truthy, the phase is marked `skipped` (not `done`) and downstream phases treat it as complete. This enables depth-dependent phase inclusion (e.g., research `fact_check` skipped when `input.depth == 'quick'`).
- **Retry loops**: A phase with `on_review_fail` defines a backward edge to a prior phase. When the review phase produces a failure signal (via a designated output field), the graph-runner re-activates the target phase for the flagged items only, up to `max_passes` times. This replaces the hardcoded image re-generation loop.

### Phase control properties

```yaml
# Approval gate — pauses pipeline for human review
- id: concept
  gate: user_approval           # "auto" (default) | "user_approval"

# Conditional skip — phase is skipped based on expression
- id: fact_check
  skip_when: "input.depth == 'quick'"

# Retry loop — backward edge for QA/re-generation cycles
- id: image_review
  on_review_fail:
    rerun: image_generation      # which phase to re-activate
    max_passes: 2                # max retry iterations
    flag_output: regen_flags     # output that lists which items to redo
```

### Input reference syntax

| Pattern | Meaning |
|---|---|
| `concept.concept_doc` | Direct reference to a single output |
| `screenplay.shot_list.scenes.length` | JSON path into output content (for count_from) |
| `screenplay.shot_list.scenes[{n}]` | Indexed access (fan-out parallel mapping) |
| `image_generation.image.*` | Wildcard fan-in (collect all fan-out outputs) |
| `input.depth` | Reference to pack input field (for skip_when / count_from) |

### Language support and `{lang}` placeholder

Guidance paths use `{lang}` as a placeholder for the user's language code. Supported values: `en`, `ko`, `ja`, `zh`, `de`. At runtime, the pack loader resolves `guidance/concept.{lang}.md` to the matching file. If the requested language file is missing, it falls back to `en`.

---

## 3. Connector Interface

Connectors bind external tools to capabilities. Packs reference capabilities (e.g., `text2img`), not specific tools. Users configure which connector serves which capability in Settings.

### Interface

```typescript
interface ConnectorCapability {
  name: string;                          // "text2img", "img2video", "web_search"
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

interface ConnectorExecuteResult {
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

interface Connector {
  name: string;
  capabilities: ConnectorCapability[];

  // Server-side execution (standard path)
  execute(
    capability: string,
    input: Record<string, unknown>,
    config: Record<string, unknown>,
  ): Promise<ConnectorExecuteResult>;

  // Agent-side execution: returns guidance for the agent prompt
  getAgentGuidance?(
    capability: string,
    config: Record<string, unknown>,
    lang: string,
  ): string;

  // Verify connectivity
  testConnection(config: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
}
```

### Capability routing

```typescript
class ConnectorRegistry {
  private connectors: Map<string, Connector>;
  private capabilityBindings: Map<string, string>;  // capability -> connector name

  // Called by graph-runner when a phase has a capability
  async executeCapability(capability: string, input: Record<string, unknown>): Promise<ConnectorExecuteResult>;

  // For hybrid/agent mode: inject guidance into agent prompt
  getAgentGuidance(capability: string, lang: string): string | null;

  // For settings UI: list available connectors per capability
  getAvailableConnectors(capability: string): Connector[];
}
```

### Capability modes

Defined per phase in pack.yaml:

| Mode | Behavior |
|---|---|
| `server` | Graph-runner calls `connectorRegistry.executeCapability()`. Agent is not involved. |
| `agent` | Agent receives connector guidance in prompt and makes API calls itself. |
| `hybrid` (default) | Server attempts first. On failure, falls back to agent with guidance. |

### Connector execution config

Each capability binding includes optional timeout and retry settings:

```typescript
interface CapabilityBindingConfig {
  connector: string;               // "comfyui", "kling", etc.
  timeout_ms?: number;             // default: 300_000 (5 min)
  max_retries?: number;            // default: 0 (no retry)
  connector_config: Record<string, unknown>;  // connector-specific settings
}
```

### Capability binding (Settings)

Users configure bindings in Settings UI. Stored in the `settings` table:

```json
{
  "connector_bindings": {
    "text2img": { "connector": "comfyui", "timeout_ms": 300000, "max_retries": 1 },
    "img2video": { "connector": "kling", "timeout_ms": 600000 },
    "web_search": { "connector": "tavily" }
  }
}
```

### ComfyUI as first connector

The existing `comfyui-connector.ts` is wrapped in the new interface. Core functions (`submitWorkflow`, `pollJobCompletion`, `downloadOutput`, `injectParameters`) remain unchanged.

---

## 4. Adapter Interface

Adapters encapsulate provider specifics. Two transport types are supported: CLI-based (spawn a process) and HTTP-based (call an API). Both implement a common base interface with transport-specific extensions.

### Interface

```typescript
interface InvocationContext {
  prompt: string;
  workdir: string;
  model?: string;
  reasoningLevel?: string;
  profile?: string;
  maxTurns?: number;
  env?: Record<string, string>;
}

interface AdapterStreamEvent {
  type: "output" | "tool_use" | "subtask_created" | "subtask_done" | "error";
  content: string;
  metadata?: Record<string, unknown>;
}

// Base interface shared by CLI and HTTP adapters
interface ProviderAdapter {
  name: string;
  providerType: string;
  transport: "cli" | "http";

  // Parse raw output into structured events (may return multiple per chunk)
  parseStreamChunk(raw: string): AdapterStreamEvent[];

  // Subtask lifecycle detection from output
  detectSubtask?(raw: string): { title: string; description: string } | null;
  detectSubtaskDone?(raw: string): { id: string } | null;

  // Verify provider availability
  testEnvironment(): Promise<{ ok: boolean; version?: string; message: string }>;
}

// CLI adapter — spawns a local process
interface CliAdapter extends ProviderAdapter {
  transport: "cli";

  // Build CLI arguments
  buildArgs(context: InvocationContext): string[];

  // How is the prompt delivered?
  promptDelivery: "stdin" | "flag";
  promptFlag?: string;
}

// HTTP adapter — calls a remote API
interface HttpAdapter extends ProviderAdapter {
  transport: "http";

  // Build the HTTP request
  buildRequest(context: InvocationContext, config: Record<string, unknown>): {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
    stream?: boolean;
  };
}
```

### Registry

```typescript
class AdapterRegistry {
  private adapters: Map<string, ProviderAdapter>;

  register(adapter: ProviderAdapter): void;
  get(providerType: string): ProviderAdapter;
  listAvailable(): Promise<Array<{ name: string; providerType: string; transport: string; available: boolean }>>;
}
```

### Adapter files

| File | Transport | Provider |
|---|---|---|
| `claude.ts` | cli | Claude Code |
| `codex.ts` | cli | Codex CLI |
| `gemini.ts` | cli | Gemini CLI |
| `opencode.ts` | cli | OpenCode |
| `openclaw.ts` | cli | OpenClaw |
| `copilot.ts` | http | GitHub Copilot |
| `antigravity.ts` | http | Antigravity |

### Impact on cli-runtime.ts

The switch statement in `buildAgentArgs()` and the provider-specific stream parsing in `cli-runtime.ts` are replaced:

```typescript
// Before (cli-tools.ts):
switch (provider) {
  case "claude": /* 20 lines */ break;
  case "codex":  /* 15 lines */ break;
  // ...
}

// After:
const adapter = adapterRegistry.get(agent.cli_provider);
const args = adapter.buildArgs(context);
```

Stream parsing loop becomes provider-agnostic:

```typescript
process.stdout.on("data", (chunk) => {
  const event = adapter.parseStreamChunk(chunk.toString());
  if (event?.type === "subtask_created") { /* ... */ }
});
```

---

## 5. Graph Runner

The graph runner replaces all pack-specific seeding, phase advancement, and artifact bridging code with a single generic engine.

### Core types

```typescript
interface PackGraph {
  packKey: string;
  phases: PackPhase[];
  adjacency: Map<string, string[]>;         // phase -> downstream phases
  reverseAdjacency: Map<string, string[]>;   // phase -> upstream phases
}
```

### Three core operations

#### 5.1 seedSubtasks — Start a task

1. Topologically sort the phase graph
2. Root phases (no inputs) → `pending`
3. All other phases → `blocked`
4. Fan-out phases are created as single placeholder subtasks; actual fan-out (N subtasks) is resolved when the phase is activated (because upstream output with the count doesn't exist yet)
5. Pack-level `input` fields (required/optional) are injected into root phase subtask descriptions, so root agents receive the user's task input in their prompt

#### 5.2 onPhaseComplete — Advance the graph

1. Run `post_run` hook if defined on the completed phase (e.g., Remotion video probe, artifact validation)
2. If the phase has `gate: user_approval`, mark downstream as `awaiting_approval` and stop — user must approve in UI
3. If the phase has `on_review_fail` and the flag output indicates failures, re-activate the target phase for flagged items (up to `max_passes`)
4. Evaluate `skip_when` on downstream phases — skip if expression is truthy
5. Look up downstream phases from adjacency map
6. For each downstream phase, check if ALL upstream phases are complete (or skipped)
7. If yes:
   - Run `pre_run` hook if defined on the downstream phase
   - Resolve fan-out count (if applicable) and create N subtasks
   - Run artifact bridging for the phase
   - Unblock the phase (set status to `pending`)
8. If all terminal phases are complete, mark the task as `done`

#### Phase hooks

Hooks allow domain-specific logic (Remotion video probing, design asset sync, etc.) without polluting the graph-runner core. They are optional TypeScript functions referenced by path:

```yaml
- id: assembly
  hooks:
    post_run: "hooks/probe-video-artifact.ts"   # validates final.mp4 exists and is playable
```

The hook receives the phase context (taskId, subtaskId, pack, artifacts) and returns `{ ok: boolean; message?: string }`. On failure, the graph-runner treats it like a phase failure.

**Existing domain-specific logic migrated to hooks:**
- `video-render-engine-gate.ts` → `hooks/remotion-gate.ts` (pre_run hook on assembly phase)
- `video-artifact.ts` / `probeVideoArtifact()` → `hooks/probe-video-artifact.ts` (post_run hook on assembly)
- `design-asset.ts` / `syncDesignArtifactsFromWorktree()` → `hooks/sync-design-assets.ts` (post_run hook on design phases)

#### 5.3 bridgeArtifacts — Pass data between phases

1. For each input of the target phase, resolve the `from` reference:
   - Direct (`concept.concept_doc`) → read file, optionally validate against schema
   - Wildcard (`image_generation.image.*`) → glob all fan-out outputs, collect
   - Indexed (`shot_list.scenes[{n}]`) → read JSON, extract element at index
2. Inject resolved content into the subtask description so the agent receives it in its prompt

### What gets deleted

| File | Replacement |
|---|---|
| `video-pipeline-phases.ts` | `graphRunner.seedSubtasks()` + `video-preprod/pack.yaml` |
| `research-pipeline-phases.ts` | `graphRunner.seedSubtasks()` + `web-research/pack.yaml` |
| `video-pipeline-artifact-bridge.ts` | `graphRunner.bridgeArtifacts()` |
| `research-artifact-bridge.ts` | `graphRunner.bridgeArtifacts()` |
| `execution-guidance.ts` | Guidance markdown files per pack |
| `run-complete-video.ts` | `graphRunner.onPhaseComplete()` |
| `run-complete-research.ts` | `graphRunner.onPhaseComplete()` |
| `cli-tools.ts` | Individual adapter files |
| `video-render-engine-gate.ts` | Phase hook: `hooks/remotion-gate.ts` |
| `video-artifact.ts` | Phase hook: `hooks/probe-video-artifact.ts` |

### What gets refactored

| File | Change |
|---|---|
| `run-complete-handler.ts` | Delegates to `graphRunner.onPhaseComplete()` |
| `cli-runtime.ts` | Uses `adapterRegistry.get()` instead of switch |
| `definitions.ts` | Reads from pack-loader instead of hardcoded array |
| `office-workflow-pack.ts` | Reads `staff` from pack.yaml |
| `ComfyUiSettingsTab.tsx` | Becomes generic connector settings tab |
| `comfyui-workflows.ts` (routes) | Becomes generic connector routes |

---

## 6. Pack Loader & Validation

### Loading

```typescript
class PackLoader {
  async loadAll(): Promise<LoadedPack[]>;
  async loadPack(dir: string, source: "built-in" | "community"): Promise<LoadedPack>;
}
```

1. Scan `server/packs/built-in/` and `server/packs/community/`
2. Parse each `pack.yaml` with Zod schema
3. Build adjacency graph from input references
4. Validate graph (see below)
5. Pre-load guidance markdown files into cache
6. Pre-load JSON schemas for artifact validation
7. Community packs override built-in packs with the same key (matched by `pack.key` only, version is not compared). Override takes effect on next server restart or manual reload. In-flight tasks continue using the pack version that was active when the task was created (pack definition is snapshot into task metadata at creation time)

### Validation rules

- **Acyclic**: Graph must be a DAG (no circular dependencies)
- **Referential integrity**: Every `inputs[].from` references an existing phase and output
- **Fan-out consistency**: `count_from` references a valid upstream JSON path
- **Root existence**: At least one phase has no inputs
- **No orphans**: All phases are reachable from a root
- **Guidance files exist**: Referenced guidance paths resolve to actual files
- **Schema files exist**: Referenced schema paths resolve to actual files

### Zod schema for pack.yaml

```typescript
const PhaseOutputSchema = z.object({
  name: z.string(),
  type: z.enum(["markdown", "json", "image", "video", "audio", "document"]),
  path: z.string(),
  schema: z.string().optional(),
});

const PhaseInputSchema = z.object({
  name: z.string(),
  from: z.string(),
});

const OnReviewFailSchema = z.object({
  rerun: z.string(),
  max_passes: z.number().int().min(1).default(2),
  flag_output: z.string(),
});

const PhaseSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  department: z.string(),
  guidance: z.string(),
  capability: z.string().optional(),
  capability_mode: z.enum(["server", "agent", "hybrid"]).default("hybrid"),
  gate: z.enum(["auto", "user_approval"]).default("auto"),
  skip_when: z.string().optional(),              // expression evaluated at activation time
  on_review_fail: OnReviewFailSchema.optional(),
  fan_out: z.object({ count_from: z.string() }).optional(),
  inputs: z.array(PhaseInputSchema).default([]),
  outputs: z.array(PhaseOutputSchema).default([]),
  hooks: PhaseHooksSchema.optional(),
});

const PhaseHooksSchema = z.object({
  pre_run: z.string().optional(),   // TypeScript function path, called before phase execution
  post_run: z.string().optional(),  // TypeScript function path, called after phase completion
});

const PackInputFieldSchema = z.object({
  key: z.string(),
  type: z.enum(["string", "number", "boolean"]),
  label: z.record(z.string()),           // { en: "...", ko: "..." }
  default: z.unknown().optional(),
  enum: z.array(z.string()).optional(),  // allowed values (e.g., depth: ["quick", "standard", "deep"])
});

const CostProfileSchema = z.object({
  max_rounds: z.number().int().default(5),
  max_input_tokens: z.number().optional(),
  max_output_tokens: z.number().optional(),
  default_reasoning: z.enum(["low", "medium", "high"]).default("medium"),
});

const QaRulesSchema = z.object({
  require_test_evidence: z.boolean().default(false),
  max_auto_fix_passes: z.number().int().default(2),
});

const StaffMemberSchema = z.object({
  name: z.string(),
  role: z.enum(["team_leader", "agent"]),
  department: z.string(),
  name_ko: z.string().optional(),
  name_ja: z.string().optional(),
  name_zh: z.string().optional(),
  avatar_emoji: z.string().optional(),
  sprite_number: z.number().optional(),
  personality: z.string().optional(),
});

const StaffSchema = z.object({
  name_pool: z.array(StaffMemberSchema),
  room_theme: z.object({
    floor1: z.string(),
    floor2: z.string(),
    wall: z.string(),
    accent: z.string(),
  }).optional(),
});

const PackDefinitionSchema = z.object({
  pack: z.object({
    key: z.string().regex(/^[a-z_]+$/),
    name: z.record(z.string()),
    version: z.string(),
    schema_version: z.literal(1),           // pack format version, for future migrations
    description: z.record(z.string()),
    icon: z.string().optional(),
  }),
  input: z.object({
    required: z.array(PackInputFieldSchema).default([]),
    optional: z.array(PackInputFieldSchema).default([]),
  }),
  phases: z.array(PhaseSchema).min(1),
  cost_profile: CostProfileSchema.optional(),
  qa_rules: QaRulesSchema.optional(),
  staff: StaffSchema.optional(),
});
```

---

## 7. Settings UI Changes

### Connector Settings (replaces ComfyUI-specific tab)

```
Settings > Connectors
├── Capability Bindings
│   ├── text2img:    [ComfyUI ▾]   [Configure...]
│   ├── img2video:   [ComfyUI ▾]   [Configure...]
│   ├── web_search:  [None    ▾]   [Configure...]
│   └── tts:         [None    ▾]   [Configure...]
│
├── Installed Connectors
│   ├── ComfyUI     ✅ Connected    [Test] [Configure]
│   ├── Web Search  ⚠️ No API key   [Test] [Configure]
│   └── + Add connector from community/
```

### Workflow Pack Settings (new)

```
Settings > Workflow Packs
├── Built-in Packs
│   ├── Video Pre-Production  ✅ Enabled   [Configure] [View Graph]
│   ├── Web Research          ✅ Enabled   [Configure] [View Graph]
│   ├── Design Studio         ✅ Enabled   [Configure]
│   └── ...
│
├── Community Packs
│   ├── (none installed)
│   └── + Scan server/packs/community/
│
├── [Reload Packs]
```

---

## 8. No-Change Zones

These parts of the system are NOT affected by this design:

- **Database schema**: `tasks`, `subtasks`, `agents`, `departments` tables unchanged. Subtasks still use `[pipeline:phaseId]` naming convention.
- **Kanban board / task UI**: Reads from same DB tables, displays same data.
- **Pixel-art office view**: `RetroOfficeView.tsx`, Tiled map, agent positioning unchanged.
- **DepartmentDetail overlay**: Same agent status display.
- **WebSocket events**: Same event types and payloads.
- **OAuth / security**: Unchanged.
- **Messenger / chat**: Unchanged.

---

## 9. Visual Node Editor (Implemented)

The visual node editor is implemented in `src/components/pack-editor/`. It provides four modes accessible via the TaskBoard "Graph" button:

- **Visualizer** — Read-only graph rendering of any pack (React Flow + dagre auto-layout)
- **Execution Monitor** — Live task status overlay via WebSocket subtask_update events
- **Pack Editor** — Visual editing: drag-to-connect ports, PropertyPanel with phase form, YAML preview + validate + save
- **Builder** — Create new packs: node palette for adding phases, guidance editor with language tabs

Key components: `GraphCanvas.tsx`, `PhaseNode.tsx`, `FanOutGroup.tsx`, `ArtifactEdge.tsx`, `PropertyPanel.tsx`, `PreviewPanel.tsx`, `GuidanceEditor.tsx`, `NodePalette.tsx`.

API endpoints: `GET/PUT /:key/definition`, `GET/PUT /:key/positions`, `GET/PUT /:key/guidance/:phaseId/:lang`, `POST /validate`, `POST /create`, `DELETE /:key`.

Full design spec: `docs/superpowers/specs/2026-03-20-visual-node-editor-design.md`

---

## 10. Migration Checklist

1. Create directory structure (`server/packs/`, `server/connectors/`, `server/adapters/`)
2. Implement adapter interface + migrate all 6 providers
3. Implement connector interface + migrate ComfyUI connector
4. Implement pack schema + pack loader with validation
5. Write pack.yaml for all 6 built-in packs
6. Extract guidance text from `execution-guidance.ts` into per-pack markdown files
7. Extract artifact schemas into per-pack JSON schema files
8. Implement graph-runner (seed, advance, bridge)
9. Refactor `run-complete-handler.ts` to use graph-runner
10. Refactor `cli-runtime.ts` to use adapter registry
11. Build connector settings UI (replace ComfyUI-specific tab)
12. Build workflow pack settings UI
13. Delete old pipeline-specific files
14. Update `CLAUDE.md` with new architecture documentation
15. Update tests
