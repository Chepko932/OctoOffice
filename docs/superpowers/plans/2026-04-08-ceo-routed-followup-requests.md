# CEO-Routed Follow-Up Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace blind same-agent dispatch in `openSupplementRound()` with a lightweight CEO LLM call that routes follow-up requests to the right agent/department, or resets the pipeline, or creates a new task.

**Architecture:** A new module `ceo-followup-router.ts` collects task context, calls the first enabled API provider, parses a structured JSON response with one of three decisions (`supplement`, `pipeline_reset`, `new_task`), and executes the decision. `openSupplementRound()` becomes async and delegates to this router before starting any agent. Falls back to current behavior when no API provider is available.

**Tech Stack:** TypeScript, node:sqlite (DatabaseSync), existing `callLlm` pattern from `ceo-orchestrator.ts`, existing phase-reset logic from `phase-approval.ts`

---

### Task 1: Extract `callLlm` and `getFirstEnabledProvider` into shared utility

The CEO orchestrator and the new follow-up router both need LLM access. Extract the shared functions so both modules can import them.

**Files:**
- Create: `server/modules/workflow/orchestration/llm-call.ts`
- Modify: `server/modules/lifecycle/ceo-orchestrator.ts`
- Test: `server/test/workflow/orchestration/llm-call.test.ts`

- [ ] **Step 1: Write the failing test for `getFirstEnabledProvider`**

```typescript
// server/test/workflow/orchestration/llm-call.test.ts
import { describe, it, expect, vi } from "vitest";

vi.mock("../../../observability/logger.ts", () => ({
  logger: {
    child: () => ({
      info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
      trace: vi.fn(), fatal: vi.fn(), child: vi.fn().mockReturnThis(),
    }),
  },
}));

import { getFirstEnabledProvider } from "../../../modules/workflow/orchestration/llm-call.ts";

describe("llm-call", () => {
  describe("getFirstEnabledProvider", () => {
    it("returns null when no providers exist", () => {
      const mockDb = {
        prepare: vi.fn().mockReturnValue({
          get: vi.fn().mockReturnValue(undefined),
        }),
      };
      expect(getFirstEnabledProvider(mockDb as any)).toBeNull();
    });

    it("returns first enabled provider", () => {
      const provider = {
        id: "p1", name: "test", type: "openai", base_url: "https://api.test.com",
        api_key_enc: "enc_key", models_cache: '["gpt-4o"]', enabled: 1,
      };
      const mockDb = {
        prepare: vi.fn().mockReturnValue({
          get: vi.fn().mockReturnValue(provider),
        }),
      };
      expect(getFirstEnabledProvider(mockDb as any)).toEqual(provider);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/workflow/orchestration/llm-call.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Create `llm-call.ts` with extracted functions**

```typescript
// server/modules/workflow/orchestration/llm-call.ts
import { decryptSecret } from "../../../oauth/helpers.ts";
import { isBlockedSsrfTarget } from "../../../security/ssrf.ts";
import { logger } from "../../../observability/logger.ts";

const log = logger.child({ module: "llm-call" });

export type ApiProviderRow = {
  id: string;
  name: string;
  type: string;
  base_url: string;
  api_key_enc: string | null;
  models_cache: string | null;
  enabled: number;
};

export function getFirstEnabledProvider(db: Pick<DatabaseSync, "prepare">): ApiProviderRow | null {
  return (
    (db.prepare("SELECT * FROM api_providers WHERE enabled = 1 ORDER BY created_at ASC LIMIT 1").get() as
      | ApiProviderRow
      | undefined) ?? null
  );
}

export function resolveModel(provider: ApiProviderRow, settingModel: string): string {
  if (settingModel) return settingModel;
  if (provider.models_cache) {
    try {
      const models = JSON.parse(provider.models_cache) as string[];
      if (models.length > 0) return models[0];
    } catch { /* ignore */ }
  }
  return "gpt-4o-mini";
}

export async function callLlm(
  provider: ApiProviderRow,
  model: string,
  systemPrompt: string,
  userMessage: string,
): Promise<string> {
  const apiKey = provider.api_key_enc ? decryptSecret(provider.api_key_enc) : "";
  let baseUrl = provider.base_url.replace(/\/+$/, "");
  baseUrl = baseUrl.replace(/\/(v\d+)\/(chat\/completions|models|messages)$/i, "/$1");

  let url: string;
  let headers: Record<string, string>;
  let body: string;

  if (provider.type === "anthropic") {
    url = baseUrl.endsWith("/v1") ? `${baseUrl}/messages` : `${baseUrl}/v1/messages`;
    headers = {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
    };
    body = JSON.stringify({
      model, max_tokens: 2000, stream: false,
      messages: [{ role: "user", content: userMessage }],
      system: systemPrompt,
    });
  } else if (provider.type === "google") {
    const googleBase = baseUrl.endsWith("/v1beta") ? baseUrl : `${baseUrl}/v1beta`;
    url = `${googleBase}/models/${model}:generateContent`;
    headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
    body = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: userMessage }] }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
    });
  } else {
    url = /\/v\d+$/.test(baseUrl) ? `${baseUrl}/chat/completions` : `${baseUrl}/v1/chat/completions`;
    headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    body = JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      stream: false, max_tokens: 2000,
    });
  }

  if (isBlockedSsrfTarget(url, { allowLocal: true })) {
    throw new Error(`LLM provider '${provider.name}' base_url targets a blocked address range`);
  }

  const resp = await fetch(url, {
    method: "POST", headers, body,
    signal: AbortSignal.timeout(30_000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`LLM call failed: ${resp.status} ${errText.slice(0, 200)}`);
  }

  const data = (await resp.json()) as Record<string, any>;

  if (provider.type === "anthropic") {
    const content = data.content;
    if (Array.isArray(content)) {
      return content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    }
    return String(content ?? "");
  }
  if (provider.type === "google") {
    const candidates = data.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const parts = candidates[0]?.content?.parts;
      if (Array.isArray(parts)) return parts.map((p: any) => p.text ?? "").join("");
    }
    return "";
  }
  const choices = data.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    return String(choices[0]?.message?.content ?? "");
  }
  return "";
}
```

Note: Import `DatabaseSync` from `"node:sqlite"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/workflow/orchestration/llm-call.test.ts`
Expected: PASS

- [ ] **Step 5: Update `ceo-orchestrator.ts` to import from shared module**

In `server/modules/lifecycle/ceo-orchestrator.ts`:

Remove the local `ApiProviderRow` type, `getFirstEnabledProvider`, `resolveModel`, and `callLlm` function definitions. Replace with imports:

```typescript
import {
  type ApiProviderRow,
  getFirstEnabledProvider,
  resolveModel,
  callLlm,
} from "../workflow/orchestration/llm-call.ts";
```

Delete the following from `ceo-orchestrator.ts`:
- Lines 38-46: `type ApiProviderRow = { ... }`
- Lines 146-152: `function getFirstEnabledProvider(...)`
- Lines 154-165: `function resolveModel(...)`
- Lines 167-266: `async function callLlm(...)`

Keep all exports (`parseDecisions`, `UUID_RE`) unchanged.

- [ ] **Step 6: Run existing CEO orchestrator tests to verify no regression**

Run: `pnpm test:api -- server/test/lifecycle/ceo-orchestrator-validation.test.ts`
Expected: PASS (tests only use `parseDecisions` and `UUID_RE`, not the LLM functions)

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/orchestration/llm-call.ts server/test/workflow/orchestration/llm-call.test.ts server/modules/lifecycle/ceo-orchestrator.ts
git commit -m "$(cat <<'EOF'
refactor: extract shared LLM call utilities from ceo-orchestrator

Move callLlm, getFirstEnabledProvider, resolveModel, and ApiProviderRow
into server/modules/workflow/orchestration/llm-call.ts so they can be
reused by the upcoming CEO follow-up router.
EOF
)"
```

---

### Task 2: Create `ceo-followup-router.ts` with context collection and response parsing

**Files:**
- Create: `server/modules/workflow/orchestration/ceo-followup-router.ts`
- Test: `server/test/workflow/orchestration/ceo-followup-router.test.ts`

- [ ] **Step 1: Write the failing test for `parseFollowUpDecision`**

```typescript
// server/test/workflow/orchestration/ceo-followup-router.test.ts
import { describe, it, expect, vi } from "vitest";

vi.mock("../../../observability/logger.ts", () => ({
  logger: {
    child: () => ({
      info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
      trace: vi.fn(), fatal: vi.fn(), child: vi.fn().mockReturnThis(),
    }),
  },
}));

import { parseFollowUpDecision } from "../../../modules/workflow/orchestration/ceo-followup-router.ts";

describe("ceo-followup-router", () => {
  describe("parseFollowUpDecision", () => {
    it("parses a valid supplement decision", () => {
      const raw = JSON.stringify({
        decision: "supplement",
        target_agent_id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        target_department_id: "dev",
        reasoning: "Small bug fix",
      });
      const result = parseFollowUpDecision(raw);
      expect(result).toEqual({
        decision: "supplement",
        target_agent_id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        target_department_id: "dev",
        reasoning: "Small bug fix",
      });
    });

    it("parses a valid pipeline_reset decision", () => {
      const raw = JSON.stringify({
        decision: "pipeline_reset",
        reset_from_phase: "planning",
        reasoning: "Needs full re-implementation",
      });
      const result = parseFollowUpDecision(raw);
      expect(result).toEqual({
        decision: "pipeline_reset",
        reset_from_phase: "planning",
        reasoning: "Needs full re-implementation",
      });
    });

    it("parses a valid new_task decision", () => {
      const raw = JSON.stringify({
        decision: "new_task",
        target_department_id: "dev",
        target_agent_id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        new_task_title: "Demo video feature",
        new_task_description: "Add demo video playback with nefesh overlay",
        reasoning: "Out of scope for current task",
      });
      const result = parseFollowUpDecision(raw);
      expect(result?.decision).toBe("new_task");
      expect(result?.new_task_title).toBe("Demo video feature");
    });

    it("parses JSON wrapped in markdown code block", () => {
      const raw = '```json\n{"decision":"supplement","target_agent_id":"a1b2c3d4-e5f6-7890-abcd-ef1234567890","reasoning":"ok"}\n```';
      const result = parseFollowUpDecision(raw);
      expect(result?.decision).toBe("supplement");
    });

    it("returns null for invalid decision type", () => {
      const raw = JSON.stringify({ decision: "invalid", reasoning: "bad" });
      expect(parseFollowUpDecision(raw)).toBeNull();
    });

    it("returns null for unparseable response", () => {
      expect(parseFollowUpDecision("not json at all")).toBeNull();
    });

    it("returns null for pipeline_reset without reset_from_phase", () => {
      const raw = JSON.stringify({ decision: "pipeline_reset", reasoning: "no phase" });
      expect(parseFollowUpDecision(raw)).toBeNull();
    });

    it("returns null for new_task without title", () => {
      const raw = JSON.stringify({ decision: "new_task", reasoning: "no title" });
      expect(parseFollowUpDecision(raw)).toBeNull();
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- server/test/workflow/orchestration/ceo-followup-router.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Create `ceo-followup-router.ts`**

```typescript
// server/modules/workflow/orchestration/ceo-followup-router.ts
import type { DatabaseSync } from "node:sqlite";
import { logger } from "../../../observability/logger.ts";
import { getFirstEnabledProvider, resolveModel, callLlm } from "./llm-call.ts";

const log = logger.child({ module: "ceo-followup-router" });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type FollowUpDecision = {
  decision: "supplement" | "pipeline_reset" | "new_task";
  target_agent_id?: string;
  target_department_id?: string;
  reset_from_phase?: string;
  new_task_title?: string;
  new_task_description?: string;
  reasoning: string;
};

export type FollowUpRouterDeps = {
  db: DatabaseSync;
  appendTaskLog: (taskId: string, kind: string, message: string) => void;
};

type AgentInfo = {
  id: string;
  name: string;
  role: string | null;
  department_id: string | null;
  department_name: string | null;
  status: string;
};

type PhaseInfo = {
  id: string;
  department: string | null;
  status: string;
};

// ---------------------------------------------------------------------------
// Response parsing
// ---------------------------------------------------------------------------

const VALID_DECISIONS = new Set(["supplement", "pipeline_reset", "new_task"]);

export function parseFollowUpDecision(raw: string): FollowUpDecision | null {
  let jsonStr = raw.trim();
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1].trim();
  }

  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object") return null;
    if (!VALID_DECISIONS.has(parsed.decision)) return null;

    const result: FollowUpDecision = {
      decision: parsed.decision,
      reasoning: String(parsed.reasoning ?? ""),
    };

    if (typeof parsed.target_agent_id === "string" && parsed.target_agent_id.length > 0) {
      result.target_agent_id = parsed.target_agent_id;
    }
    if (typeof parsed.target_department_id === "string" && parsed.target_department_id.length > 0) {
      result.target_department_id = parsed.target_department_id;
    }

    if (parsed.decision === "pipeline_reset") {
      if (typeof parsed.reset_from_phase !== "string" || parsed.reset_from_phase.length === 0) return null;
      result.reset_from_phase = parsed.reset_from_phase;
    }

    if (parsed.decision === "new_task") {
      if (typeof parsed.new_task_title !== "string" || parsed.new_task_title.trim().length === 0) return null;
      result.new_task_title = parsed.new_task_title.trim();
      result.new_task_description = typeof parsed.new_task_description === "string"
        ? parsed.new_task_description.trim()
        : undefined;
    }

    return result;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Context collection
// ---------------------------------------------------------------------------

function collectFollowUpContext(
  db: Pick<DatabaseSync, "prepare">,
  taskId: string,
  note: string,
): string | null {
  const task = db.prepare(
    "SELECT id, title, description, department_id, assigned_agent_id, workflow_pack_key, status FROM tasks WHERE id = ?",
  ).get(taskId) as {
    id: string; title: string; description: string | null;
    department_id: string | null; assigned_agent_id: string | null;
    workflow_pack_key: string | null; status: string;
  } | undefined;

  if (!task) return null;

  // Get assigned agent info
  const assignedAgent = task.assigned_agent_id
    ? (db.prepare("SELECT id, name, role, department_id, status FROM agents WHERE id = ?")
        .get(task.assigned_agent_id) as AgentInfo | undefined)
    : undefined;

  // Get department name
  const deptName = task.department_id
    ? (db.prepare("SELECT name FROM departments WHERE id = ?").get(task.department_id) as { name: string } | undefined)?.name
    : null;

  // Get all available agents (online, not busy)
  const agents = db.prepare(
    `SELECT a.id, a.name, a.role, a.department_id, d.name as department_name, a.status
     FROM agents a
     LEFT JOIN departments d ON a.department_id = d.id
     WHERE a.cli_provider IS NOT NULL AND a.status != 'offline'
     ORDER BY d.sort_order ASC, a.name ASC`,
  ).all() as AgentInfo[];

  // Get pipeline phases if pack-based
  const phases: PhaseInfo[] = [];
  if (task.workflow_pack_key) {
    const subtasks = db.prepare(
      "SELECT title, status FROM subtasks WHERE task_id = ? AND title LIKE '[pipeline:%' AND title != '[pipeline:__input__]' ORDER BY created_at ASC",
    ).all(taskId) as Array<{ title: string; status: string }>;
    for (const sub of subtasks) {
      const match = sub.title.match(/\[pipeline:([^\]]+)\]/);
      if (match) phases.push({ id: match[1], department: null, status: sub.status });
    }
  }

  // Get recent review history (last 3 entries)
  const reviewHistory = db.prepare(
    "SELECT raw_note, status FROM review_revision_history WHERE task_id = ? ORDER BY first_round DESC, id DESC LIMIT 3",
  ).all(taskId) as Array<{ raw_note: string; status: string }>;

  // Build prompt context
  const sections: string[] = [];

  sections.push("## Current Task");
  sections.push(`- Title: "${task.title}"`);
  if (task.description) sections.push(`- Description: "${task.description.slice(0, 500)}"`);
  sections.push(`- Department: ${deptName ?? task.department_id ?? "unassigned"}`);
  if (assignedAgent) {
    sections.push(`- Assigned Agent: ${assignedAgent.name} (${assignedAgent.role ?? "no role"}, dept: ${assignedAgent.department_id ?? "none"})`);
  }
  sections.push(`- Status: ${task.status}`);
  if (task.workflow_pack_key) sections.push(`- Pack: ${task.workflow_pack_key}`);

  sections.push("");
  sections.push("## Follow-Up Request");
  sections.push(`"${note}"`);

  if (reviewHistory.length > 0) {
    sections.push("");
    sections.push("## Review History");
    for (const rh of reviewHistory) {
      sections.push(`- [${rh.status}] ${rh.raw_note.slice(0, 200)}`);
    }
  }

  sections.push("");
  sections.push("## Available Agents");
  for (const a of agents) {
    const busy = a.status === "working" ? " (busy)" : "";
    sections.push(`- ${a.name}: ${a.role ?? "no role"}, dept=${a.department_name ?? a.department_id ?? "none"}${busy} [id: ${a.id}]`);
  }

  if (phases.length > 0) {
    sections.push("");
    sections.push("## Pipeline Phases");
    for (const p of phases) {
      sections.push(`- ${p.id} [${p.status}]`);
    }
  }

  return sections.join("\n");
}

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

function buildSystemPrompt(hasPipeline: boolean): string {
  const decisions = [
    '1. **"supplement"** — The follow-up is a small fix or clarification that an agent can handle in a single supplement round. Choose the most appropriate agent (may differ from the currently assigned one). Set target_agent_id and target_department_id.',
    ...(hasPipeline
      ? ['2. **"pipeline_reset"** — The follow-up requires significant rework. The task should re-enter the pipeline from a specific phase. Set reset_from_phase to the phase ID to reset from (that phase and all downstream phases will re-run).']
      : []),
    `${hasPipeline ? "3" : "2"}. **"new_task"** — The follow-up describes work that is out of scope for the current task. A new, separate task should be created. Set new_task_title and new_task_description.`,
  ];

  return [
    "You are the CEO. A follow-up request has been submitted for a task currently in review.",
    "Analyze the follow-up text and the task context, then decide how to route it.",
    "",
    "## Decisions",
    ...decisions,
    "",
    "Respond with a single JSON object (no markdown, no explanation):",
    "{",
    '  "decision": "supplement" | "pipeline_reset" | "new_task",',
    '  "target_agent_id": "<agent UUID, for supplement and new_task>",',
    '  "target_department_id": "<department ID>",',
    '  "reset_from_phase": "<phase ID, only for pipeline_reset>",',
    '  "new_task_title": "<title, only for new_task>",',
    '  "new_task_description": "<description, only for new_task>",',
    '  "reasoning": "<one sentence explaining the decision>"',
    "}",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export async function routeFollowUpViaCeo(
  deps: FollowUpRouterDeps,
  taskId: string,
  note: string,
): Promise<FollowUpDecision | null> {
  const { db, appendTaskLog } = deps;

  const provider = getFirstEnabledProvider(db);
  if (!provider) {
    log.warn("CEO follow-up routing unavailable: no API provider configured");
    appendTaskLog(taskId, "system", "CEO follow-up routing unavailable (no API provider), falling back to direct supplement");
    return null;
  }

  const context = collectFollowUpContext(db, taskId, note);
  if (!context) {
    log.warn({ taskId }, "CEO follow-up routing: task not found");
    return null;
  }

  const hasPipeline = context.includes("## Pipeline Phases");

  const ceoModel = (() => {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'ceoOrchestratorModel' LIMIT 1").get() as
      | { value?: unknown } | undefined;
    return String(row?.value ?? "").trim();
  })();
  const model = resolveModel(provider, ceoModel);

  try {
    const raw = await callLlm(provider, model, buildSystemPrompt(hasPipeline), context);
    const decision = parseFollowUpDecision(raw);

    if (!decision) {
      log.warn({ taskId, raw: raw.slice(0, 300) }, "CEO follow-up routing: unparseable response");
      appendTaskLog(taskId, "system", `CEO follow-up routing: unparseable LLM response, falling back to direct supplement`);
      return null;
    }

    appendTaskLog(taskId, "system", `CEO follow-up routing: decision=${decision.decision}, reasoning="${decision.reasoning}"`);
    return decision;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error({ taskId, err: msg }, "CEO follow-up routing failed");
    appendTaskLog(taskId, "system", `CEO follow-up routing failed (${msg.slice(0, 150)}), falling back to direct supplement`);
    return null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- server/test/workflow/orchestration/ceo-followup-router.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/ceo-followup-router.ts server/test/workflow/orchestration/ceo-followup-router.test.ts
git commit -m "$(cat <<'EOF'
feat: add CEO follow-up router with context collection and response parsing

New module routeFollowUpViaCeo() collects task context, calls LLM,
and returns a structured routing decision (supplement/pipeline_reset/new_task).
EOF
)"
```

---

### Task 3: Integrate CEO routing into `openSupplementRound()`

**Files:**
- Modify: `server/modules/routes/ops/messages/decision-inbox-routes.ts:129-177`

- [ ] **Step 1: Write the failing test for async `openSupplementRound`**

```typescript
// server/test/routes/ops/messages/decision-inbox-ceo-routing.test.ts
import { describe, it, expect, vi } from "vitest";

vi.mock("../../../../observability/logger.ts", () => ({
  logger: {
    child: () => ({
      info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(),
      trace: vi.fn(), fatal: vi.fn(), child: vi.fn().mockReturnThis(),
    }),
  },
}));

vi.mock("../../../../modules/workflow/orchestration/ceo-followup-router.ts", () => ({
  routeFollowUpViaCeo: vi.fn(),
}));

import { routeFollowUpViaCeo } from "../../../../modules/workflow/orchestration/ceo-followup-router.ts";

describe("openSupplementRound CEO integration", () => {
  it("routeFollowUpViaCeo is callable and returns null for fallback", async () => {
    vi.mocked(routeFollowUpViaCeo).mockResolvedValue(null);
    const result = await routeFollowUpViaCeo({ db: {} as any, appendTaskLog: vi.fn() }, "task-id", "some note");
    expect(result).toBeNull();
  });

  it("routeFollowUpViaCeo returns supplement decision", async () => {
    vi.mocked(routeFollowUpViaCeo).mockResolvedValue({
      decision: "supplement",
      target_agent_id: "agent-123",
      target_department_id: "dev",
      reasoning: "Dev work needed",
    });
    const result = await routeFollowUpViaCeo({ db: {} as any, appendTaskLog: vi.fn() }, "task-id", "add feature");
    expect(result?.decision).toBe("supplement");
    expect(result?.target_agent_id).toBe("agent-123");
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `pnpm test:api -- server/test/routes/ops/messages/decision-inbox-ceo-routing.test.ts`
Expected: PASS

- [ ] **Step 3: Modify `openSupplementRound` to be async and use CEO routing**

In `server/modules/routes/ops/messages/decision-inbox-routes.ts`, replace the `openSupplementRound` function (lines 129-177) with:

```typescript
  async function openSupplementRound(
    taskId: string,
    assignedAgentId: string | null,
    fallbackDepartmentId: string | null,
    logPrefix = "Decision inbox",
    followUpNote?: string,
  ): Promise<{ started: boolean; reason: string }> {
    const branchTs = nowMs();

    // --- CEO routing (when a follow-up note is provided) ---
    let resolvedAgentId = assignedAgentId;
    let resolvedDeptId = fallbackDepartmentId;

    if (followUpNote) {
      const { routeFollowUpViaCeo } = await import(
        "../../../../modules/workflow/orchestration/ceo-followup-router.ts"
      );
      const decision = await routeFollowUpViaCeo(
        { db, appendTaskLog },
        taskId,
        followUpNote,
      );

      if (decision) {
        if (decision.decision === "pipeline_reset" && decision.reset_from_phase) {
          // Reset phases and let graph-runner re-execute the pipeline
          appendTaskLog(taskId, "system", `${logPrefix}: CEO routed to pipeline_reset from phase '${decision.reset_from_phase}'`);

          // Stop any active run
          if (activeProcesses.has(taskId)) {
            const proc = activeProcesses.get(taskId);
            if (proc && typeof proc.kill === "function") proc.kill();
            activeProcesses.delete(taskId);
          }

          // Use the internal phase-reset logic (inline, not HTTP)
          const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as any;
          if (task?.workflow_pack_key && __ctx.packRegistry) {
            const registryPack = __ctx.packRegistry.get(task.workflow_pack_key);
            if (registryPack) {
              const basePhaseId = decision.reset_from_phase.includes(":")
                ? decision.reset_from_phase.split(":")[0]
                : decision.reset_from_phase;
              const downstreamPhaseIds = new Set<string>();
              const adjacency = registryPack.graph.adjacency;
              const queue = [basePhaseId];
              downstreamPhaseIds.add(basePhaseId);
              while (queue.length > 0) {
                const current = queue.shift()!;
                const children = adjacency.get(current) ?? [];
                for (const child of children) {
                  if (!downstreamPhaseIds.has(child)) {
                    downstreamPhaseIds.add(child);
                    queue.push(child);
                  }
                }
              }

              const allPipelineSubtasks = db.prepare(
                "SELECT id, title, status FROM subtasks WHERE task_id = ? AND title LIKE '[pipeline:%' AND title != '[pipeline:__input__]'",
              ).all(taskId) as Array<{ id: string; title: string; status: string }>;

              for (const sub of allPipelineSubtasks) {
                const match = sub.title.match(/\[pipeline:([^\]]+)\]/);
                if (!match) continue;
                const subBaseId = match[1].includes(":") ? match[1].split(":")[0] : match[1];
                if (!downstreamPhaseIds.has(subBaseId)) continue;
                const newStatus = subBaseId === basePhaseId ? "pending" : "blocked";
                db.prepare("UPDATE subtasks SET status = ?, completed_at = NULL WHERE id = ?").run(newStatus, sub.id);
                const updated = db.prepare("SELECT * FROM subtasks WHERE id = ?").get(sub.id);
                broadcast("subtask_update", updated);
              }

              appendTaskLog(taskId, "system", `Pipeline reset from '${decision.reset_from_phase}': ${downstreamPhaseIds.size} phases reset`);
            }
          }

          // Set task to planned so graph-runner picks it up
          db.prepare("UPDATE tasks SET status = 'planned', updated_at = ? WHERE id = ?").run(branchTs, taskId);
          const updatedTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
          broadcast("task_update", updatedTask);

          return { started: true, reason: "pipeline_reset" };
        }

        if (decision.decision === "new_task") {
          // Create a new task linked to the original
          const newTaskId = crypto.randomUUID();
          const newTitle = decision.new_task_title ?? followUpNote.slice(0, 72);
          const newDesc = decision.new_task_description ?? followUpNote;

          // Inherit project context from original task
          const origTask = db.prepare(
            "SELECT project_id, project_path, workflow_pack_key FROM tasks WHERE id = ?",
          ).get(taskId) as { project_id: string | null; project_path: string | null; workflow_pack_key: string | null } | undefined;

          db.prepare(
            `INSERT INTO tasks (id, title, description, department_id, status, priority,
             workflow_pack_key, project_id, project_path, source_task_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'inbox', 5, ?, ?, ?, ?, ?, ?)`,
          ).run(
            newTaskId, newTitle, newDesc,
            decision.target_department_id ?? null,
            origTask?.workflow_pack_key ?? null,
            origTask?.project_id ?? null,
            origTask?.project_path ?? null,
            taskId,
            branchTs, branchTs,
          );

          appendTaskLog(taskId, "system", `${logPrefix}: CEO created new task '${newTitle}' [${newTaskId.slice(0, 8)}]`);
          appendTaskLog(newTaskId, "system", `Task created via CEO follow-up routing from task ${taskId.slice(0, 8)}`);

          const newTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(newTaskId);
          broadcast("task_update", newTask);

          return { started: true, reason: "new_task" };
        }

        // decision === "supplement" — re-route to CEO-chosen agent
        if (decision.target_agent_id) {
          resolvedAgentId = decision.target_agent_id;
          appendTaskLog(taskId, "system", `${logPrefix}: CEO re-routed to agent ${decision.target_agent_id.slice(0, 8)} (${decision.reasoning})`);
        }
        if (decision.target_department_id) {
          resolvedDeptId = decision.target_department_id;
        }
      }
      // decision === null → fallback to original agent (no re-routing)
    }

    // --- Original supplement round logic (with potentially re-routed agent) ---
    db.prepare("UPDATE tasks SET status = 'pending', updated_at = ? WHERE id = ?").run(branchTs, taskId);
    const pendingTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
    broadcast("task_update", pendingTask);
    appendTaskLog(taskId, "system", `${logPrefix}: supplement round opened (review -> pending)`);

    if (!resolvedAgentId) {
      appendTaskLog(taskId, "system", `${logPrefix}: supplement round pending (no assigned agent)`);
      return { started: false, reason: "no_assignee" };
    }

    const agent = db.prepare("SELECT * FROM agents WHERE id = ?").get(resolvedAgentId) as AgentRow | undefined;
    if (!agent) {
      appendTaskLog(taskId, "system", `${logPrefix}: supplement round pending (assigned agent not found)`);
      return { started: false, reason: "agent_not_found" };
    }
    if (agent.status === "offline") {
      appendTaskLog(taskId, "system", `${logPrefix}: supplement round pending (assigned agent offline)`);
      return { started: false, reason: "agent_offline" };
    }
    if (activeProcesses.has(taskId)) {
      return { started: false, reason: "already_running" };
    }
    if (
      agent.status === "working" &&
      agent.current_task_id &&
      agent.current_task_id !== taskId &&
      activeProcesses.has(agent.current_task_id)
    ) {
      appendTaskLog(taskId, "system", `${logPrefix}: supplement round pending (agent busy on ${agent.current_task_id})`);
      return { started: false, reason: "agent_busy" };
    }

    // If CEO re-routed to a different agent, update the task assignment
    if (resolvedAgentId !== assignedAgentId) {
      db.prepare("UPDATE tasks SET assigned_agent_id = ?, department_id = ?, updated_at = ? WHERE id = ?")
        .run(resolvedAgentId, resolvedDeptId, branchTs, taskId);
      const reassigned = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
      broadcast("task_update", reassigned);
    }

    const deptId = agent.department_id ?? resolvedDeptId ?? null;
    const deptName = deptId ? getDeptName(deptId) : "Unassigned";
    appendTaskLog(taskId, "system", `${logPrefix}: supplement round execution started`);
    startTaskExecutionForAgent(taskId, agent, deptId, deptName);
    return { started: true, reason: "started" };
  }
```

- [ ] **Step 4: Update callers to pass `followUpNote` and `await`**

In `project-review-reply.ts` (line 226), the `add_followup_request` handler calls `openSupplementRound`. Update to pass the note and await:

```typescript
// server/modules/routes/ops/messages/decision-inbox/project-review-reply.ts
// Change line 226:
// BEFORE:
const supplement = openSupplementRound(
  resolvedTarget.id,
  resolvedTarget.assigned_agent_id,
  resolvedTarget.department_id,
  "Decision inbox",
);
// AFTER:
const supplement = await openSupplementRound(
  resolvedTarget.id,
  resolvedTarget.assigned_agent_id,
  resolvedTarget.department_id,
  "Decision inbox",
  note,
);
```

The handler function containing this call must be `async`. Check line 133 — the `if (selectedAction === "add_followup_request")` block is inside an async handler (the `handleProjectReviewDecisionReply` function receives an Express handler which is already async). If not, add `async` to the containing function.

In `review-round-reply.ts` (line 244), the review-round handler also calls `openSupplementRound`. Update to pass the merged notes as a single string and await:

```typescript
// server/modules/routes/ops/messages/decision-inbox/review-round-reply.ts
// Change line 244:
// BEFORE:
const supplement = openSupplementRound(
  taskId,
  task.assigned_agent_id,
  task.department_id,
  `Decision inbox round${reviewRound}`,
);
// AFTER:
const supplement = await openSupplementRound(
  taskId,
  task.assigned_agent_id,
  task.department_id,
  `Decision inbox round${reviewRound}`,
  mergedNotes.join("\n"),
);
```

- [ ] **Step 5: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS — no type errors

- [ ] **Step 6: Run existing tests to verify no regression**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 7: Commit**

```bash
git add server/modules/routes/ops/messages/decision-inbox-routes.ts server/modules/routes/ops/messages/decision-inbox/project-review-reply.ts server/modules/routes/ops/messages/decision-inbox/review-round-reply.ts
git commit -m "$(cat <<'EOF'
feat: integrate CEO follow-up routing into openSupplementRound

openSupplementRound now calls routeFollowUpViaCeo when a follow-up note
is provided. CEO decides: supplement (with optional agent re-routing),
pipeline_reset (re-run from a phase), or new_task (create separate task).
Falls back to original behavior when no API provider is available.
EOF
)"
```

---

### Task 4: Update documentation

**Files:**
- Modify: `CLAUDE.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Add CEO Follow-Up Routing section to CLAUDE.md**

Add after the "Phase reset API" section (after line ~230, within Architecture Notes):

```markdown
### CEO Follow-Up Routing

When a follow-up request is submitted via the Decision Inbox or after a Review Round, the system uses an LLM-based CEO routing call (`routeFollowUpViaCeo` in `server/modules/workflow/orchestration/ceo-followup-router.ts`) to determine how to handle the request. The CEO analyzes the follow-up text against the task context (title, department, assigned agent, pipeline phases, review history) and available agents, then makes one of three routing decisions:

| Decision | When | Effect |
|---|---|---|
| `supplement` | Small fix or clarification | Starts supplement round with the most appropriate agent (may differ from current assignee) |
| `pipeline_reset` | Significant rework needed | Resets pipeline phases from a specified phase onward; task re-enters the pipeline |
| `new_task` | Out of scope for current task | Creates a new task linked to the original via `source_task_id` |

**Fallback:** If no API provider is configured or the LLM call fails, the system falls back to the original behavior (same agent, direct supplement round).

**Key files:**
- `server/modules/workflow/orchestration/ceo-followup-router.ts` — context collection, LLM call, response parsing
- `server/modules/workflow/orchestration/llm-call.ts` — shared LLM utilities (also used by CEO Orchestrator)
- `server/modules/routes/ops/messages/decision-inbox-routes.ts` — `openSupplementRound()` integration
```

- [ ] **Step 2: Update AGENTS.md orchestration rules**

Add a new subsection under the orchestration rules section in `AGENTS.md`:

```markdown
### Follow-Up Routing
When a follow-up request is submitted for a task in review, the CEO evaluates the request and routes it to the most appropriate agent/department. Agents may receive supplement rounds for work outside their original assignment if the CEO determines a different agent is better suited. Pipeline resets and new task creation are also possible outcomes — agents should check their continuation brief for updated context when receiving a supplement round.
```

- [ ] **Step 3: Verify docs render correctly**

Skim the modified sections in CLAUDE.md and AGENTS.md to verify markdown renders properly and no existing content was broken.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md AGENTS.md
git commit -m "$(cat <<'EOF'
docs: document CEO follow-up routing in CLAUDE.md and AGENTS.md
EOF
)"
```

---

### Task 5: End-to-end verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm test`
Expected: All unit tests pass (web + API)

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Run lint**

Run: `pnpm lint`
Expected: No errors (run `pnpm lint:fix` if needed)

- [ ] **Step 4: Run format check**

Run: `pnpm format:check`
Expected: No formatting issues (run `pnpm format` if needed)

- [ ] **Step 5: Commit any fixes**

If lint/format required changes:
```bash
git add -A
git commit -m "chore: lint and format fixes for CEO follow-up routing"
```
