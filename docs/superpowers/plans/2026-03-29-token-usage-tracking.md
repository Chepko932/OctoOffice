# Token Usage Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track token consumption per task/agent/provider, enforce per-task budgets (80% warning, 100% hard stop), and expose usage data via API endpoints.

**Architecture:** Adapter-level parsing via new `"token_usage"` event type in `AdapterStreamEvent`. In-memory accumulator in `cli-runtime.ts` persists events to new `token_usage` SQLite table and checks against pack-defined budgets. Three read-only API endpoints for querying usage.

**Tech Stack:** TypeScript, SQLite, Express, Vitest

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `server/adapters/adapter-interface.ts` | Modify | Add `"token_usage"` event type + `supportsTokenTracking` flag |
| `server/adapters/claude.ts` | Modify | Parse `result` events for token data |
| `server/adapters/openclaw.ts` | Modify | Same token parsing as Claude |
| `server/adapters/codex.ts` | Modify | Add `supportsTokenTracking: false` |
| `server/adapters/gemini.ts` | Modify | Add `supportsTokenTracking: false` |
| `server/adapters/opencode.ts` | Modify | Add `supportsTokenTracking: false` |
| `server/adapters/copilot.ts` | Modify | Add `supportsTokenTracking: false` |
| `server/adapters/antigravity.ts` | Modify | Add `supportsTokenTracking: false` |
| `server/modules/bootstrap/schema/token-usage-schema.ts` | Create | Migration for `token_usage` table |
| `server/modules/workflow/agents/token-accumulator.ts` | Create | TokenAccumulator class + DB write + budget check |
| `server/modules/workflow/agents/cli-runtime.ts` | Modify | Wire TokenAccumulator into stdout listener + close handler |
| `server/modules/routes/ops/token-usage.ts` | Create | Three GET endpoints for usage queries |
| `server/modules/routes/ops.ts` | Modify | Register token-usage routes |
| `server/test/adapters/claude-adapter.test.ts` | Modify | Add token_usage event tests |
| `server/test/adapters/openclaw-adapter.test.ts` | Modify | Add token_usage event tests |
| `server/test/workflow/token-accumulator.test.ts` | Create | Unit tests for accumulator + budget logic |
| `server/test/routes/ops/token-usage.test.ts` | Create | Route handler tests |

---

### Task 1: Database Migration — `token_usage` Table

**Files:**
- Create: `server/modules/bootstrap/schema/token-usage-schema.ts`
- Modify: `server/modules/bootstrap/schema/base-schema.ts` (import + call)

- [ ] **Step 1: Write the migration file**

Create `server/modules/bootstrap/schema/token-usage-schema.ts`:

```typescript
import type { DatabaseSync } from "node:sqlite";

type DbLike = Pick<DatabaseSync, "exec">;

export function applyTokenUsageSchemaMigration(db: DbLike): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS token_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL REFERENCES tasks(id),
      subtask_id TEXT REFERENCES subtasks(id),
      agent_id TEXT REFERENCES agents(id),
      provider TEXT NOT NULL,
      model TEXT,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER DEFAULT 0,
      cache_write_tokens INTEGER DEFAULT 0,
      recorded_at INTEGER DEFAULT (unixepoch()*1000)
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_token_usage_task ON token_usage(task_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_token_usage_provider ON token_usage(provider)`);
}
```

- [ ] **Step 2: Wire migration into base-schema.ts**

In `server/modules/bootstrap/schema/base-schema.ts`, add the import at the top with the other schema imports:

```typescript
import { applyTokenUsageSchemaMigration } from "./token-usage-schema.ts";
```

Then call `applyTokenUsageSchemaMigration(db);` at the end of the `applyBaseSchema` function (or wherever the other migration functions are called — follow the existing pattern).

- [ ] **Step 3: Verify migration runs**

Run: `pnpm dev` — server should start without errors and the table should exist.

Verify with a quick SQLite check:

```bash
sqlite3 octooffice.sqlite ".schema token_usage"
```

Expected: The CREATE TABLE statement from Step 1.

- [ ] **Step 4: Commit**

```bash
git add server/modules/bootstrap/schema/token-usage-schema.ts server/modules/bootstrap/schema/base-schema.ts
git commit -m "feat(schema): add token_usage table migration"
```

---

### Task 2: Extend Adapter Interface

**Files:**
- Modify: `server/adapters/adapter-interface.ts`
- Test: `server/test/adapters/adapter-registry.test.ts` (verify existing tests still pass)

- [ ] **Step 1: Add `"token_usage"` to `AdapterStreamEvent.type`**

In `server/adapters/adapter-interface.ts`, change line 12:

```typescript
// Before:
export interface AdapterStreamEvent {
  type: "output" | "tool_use" | "subtask_created" | "subtask_done" | "error";
  content: string;
  metadata?: Record<string, unknown>;
}

// After:
export interface AdapterStreamEvent {
  type: "output" | "tool_use" | "subtask_created" | "subtask_done" | "error" | "token_usage";
  content: string;
  metadata?: Record<string, unknown>;
}
```

- [ ] **Step 2: Add `supportsTokenTracking` to `ProviderAdapter`**

In the same file, add the field to the `ProviderAdapter` interface (after `transport`):

```typescript
export interface ProviderAdapter {
  name: string;
  providerType: string;
  transport: "cli" | "http";
  supportsTokenTracking: boolean;
  parseStreamChunk(raw: string): AdapterStreamEvent[];
  detectSubtask?(raw: string): { title: string; description: string } | null;
  detectSubtaskDone?(raw: string): { id: string } | null;
  testEnvironment(): Promise<{ ok: boolean; version?: string; message: string }>;
}
```

- [ ] **Step 3: Run type check to see all adapters that need updating**

Run: `pnpm exec tsc --noEmit 2>&1 | head -40`

Expected: Type errors in every adapter file because `supportsTokenTracking` is missing. This confirms all adapters need the field.

- [ ] **Step 4: Add `supportsTokenTracking: false` to all adapters**

Add `supportsTokenTracking: false,` to each of these files, right after the `transport` field:

- `server/adapters/codex.ts`
- `server/adapters/gemini.ts`
- `server/adapters/opencode.ts`
- `server/adapters/copilot.ts`
- `server/adapters/antigravity.ts`
- `server/adapters/openclaw.ts` (temporarily `false`, will change to `true` in Task 4)
- `server/adapters/claude.ts` (temporarily `false`, will change to `true` in Task 3)

Example for each file — add after the `transport: "cli",` (or `transport: "http",`) line:

```typescript
supportsTokenTracking: false,
```

- [ ] **Step 5: Run type check and tests**

Run: `pnpm exec tsc --noEmit && pnpm test:api -- server/test/adapters/`

Expected: All type checks pass, all existing adapter tests pass.

- [ ] **Step 6: Commit**

```bash
git add server/adapters/adapter-interface.ts server/adapters/claude.ts server/adapters/openclaw.ts server/adapters/codex.ts server/adapters/gemini.ts server/adapters/opencode.ts server/adapters/copilot.ts server/adapters/antigravity.ts
git commit -m "feat(adapters): add token_usage event type and supportsTokenTracking flag"
```

---

### Task 3: Claude Adapter — Token Usage Parsing

**Files:**
- Modify: `server/adapters/claude.ts`
- Test: `server/test/adapters/claude-adapter.test.ts`

- [ ] **Step 1: Write failing tests for token_usage event parsing**

Add to `server/test/adapters/claude-adapter.test.ts`, inside the `describe("parseStreamChunk()")` block:

```typescript
it("emits token_usage event for result message with token data", () => {
  const line = JSON.stringify({
    type: "result",
    subtype: "success",
    cost_usd: 0.05,
    is_error: false,
    duration_ms: 12345,
    duration_api_ms: 10000,
    num_turns: 3,
    result: "Task completed",
    session_id: "sess_001",
    total_cost_usd: 0.15,
    usage: {
      input_tokens: 1500,
      output_tokens: 800,
      cache_read_input_tokens: 200,
      cache_creation_input_tokens: 50,
    },
  });
  const events = claudeAdapter.parseStreamChunk(line + "\n");
  const tokenEvent = events.find((e) => e.type === "token_usage");
  expect(tokenEvent).toBeDefined();
  expect(tokenEvent!.metadata).toEqual({
    input_tokens: 1500,
    output_tokens: 800,
    cache_read_tokens: 200,
    cache_write_tokens: 50,
    model: undefined,
  });
});

it("emits token_usage event with model when present in result", () => {
  const line = JSON.stringify({
    type: "result",
    model: "claude-opus-4-5",
    usage: {
      input_tokens: 500,
      output_tokens: 300,
    },
  });
  const events = claudeAdapter.parseStreamChunk(line + "\n");
  const tokenEvent = events.find((e) => e.type === "token_usage");
  expect(tokenEvent).toBeDefined();
  expect(tokenEvent!.metadata?.model).toBe("claude-opus-4-5");
  expect(tokenEvent!.metadata?.input_tokens).toBe(500);
  expect(tokenEvent!.metadata?.output_tokens).toBe(300);
  expect(tokenEvent!.metadata?.cache_read_tokens).toBe(0);
  expect(tokenEvent!.metadata?.cache_write_tokens).toBe(0);
});

it("does not emit token_usage for result without usage field", () => {
  const line = JSON.stringify({
    type: "result",
    subtype: "success",
    result: "done",
  });
  const events = claudeAdapter.parseStreamChunk(line + "\n");
  expect(events.find((e) => e.type === "token_usage")).toBeUndefined();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/adapters/claude-adapter.test.ts`

Expected: The three new tests fail (no `token_usage` events emitted).

- [ ] **Step 3: Implement token parsing in Claude adapter**

In `server/adapters/claude.ts`, in the `parseStreamChunk()` method, add a new `else if` branch after the `assistant`/`text` check (after line 88, before the closing `}`):

```typescript
      } else if (j.type === "result" && j.usage) {
        const usage = j.usage as Record<string, unknown>;
        events.push({
          type: "token_usage",
          content: "",
          metadata: {
            input_tokens: (usage.input_tokens as number) ?? 0,
            output_tokens: (usage.output_tokens as number) ?? 0,
            cache_read_tokens: (usage.cache_read_input_tokens as number) ?? 0,
            cache_write_tokens: (usage.cache_creation_input_tokens as number) ?? 0,
            model: j.model as string | undefined,
          },
        });
```

Also change `supportsTokenTracking` from `false` to `true`:

```typescript
supportsTokenTracking: true,
```

- [ ] **Step 4: Add supportsTokenTracking test**

Add to the test file, in the top-level `describe("claudeAdapter")` block:

```typescript
it("supports token tracking", () => {
  expect(claudeAdapter.supportsTokenTracking).toBe(true);
});
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/adapters/claude-adapter.test.ts`

Expected: All tests pass, including the three new token_usage tests.

- [ ] **Step 6: Commit**

```bash
git add server/adapters/claude.ts server/test/adapters/claude-adapter.test.ts
git commit -m "feat(claude-adapter): parse token usage from result events"
```

---

### Task 4: OpenClaw Adapter — Token Usage Parsing

**Files:**
- Modify: `server/adapters/openclaw.ts`
- Test: `server/test/adapters/openclaw-adapter.test.ts`

- [ ] **Step 1: Write failing tests**

Add to `server/test/adapters/openclaw-adapter.test.ts`, inside the `parseStreamChunk()` describe block (create one if it doesn't exist):

```typescript
describe("parseStreamChunk()", () => {
  it("emits token_usage event for result message with usage data", () => {
    const line = JSON.stringify({
      type: "result",
      usage: {
        input_tokens: 1000,
        output_tokens: 500,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 25,
      },
      model: "claude-sonnet-4-5",
    });
    const events = openclawAdapter.parseStreamChunk(line + "\n");
    const tokenEvent = events.find((e) => e.type === "token_usage");
    expect(tokenEvent).toBeDefined();
    expect(tokenEvent!.metadata).toEqual({
      input_tokens: 1000,
      output_tokens: 500,
      cache_read_tokens: 100,
      cache_write_tokens: 25,
      model: "claude-sonnet-4-5",
    });
  });

  it("does not emit token_usage for result without usage", () => {
    const line = JSON.stringify({ type: "result", result: "done" });
    const events = openclawAdapter.parseStreamChunk(line + "\n");
    expect(events.find((e) => e.type === "token_usage")).toBeUndefined();
  });
});

it("supports token tracking", () => {
  expect(openclawAdapter.supportsTokenTracking).toBe(true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/adapters/openclaw-adapter.test.ts`

Expected: New tests fail.

- [ ] **Step 3: Implement token parsing in OpenClaw adapter**

In `server/adapters/openclaw.ts`, in the `parseStreamChunk()` method, add a `result`/`usage` check similar to the Claude adapter. Also change `supportsTokenTracking` to `true`.

The OpenClaw adapter's `parseStreamChunk()` parses JSON line-by-line. Add after the existing content extraction logic:

```typescript
      if (j.type === "result" && j.usage) {
        const usage = j.usage as Record<string, unknown>;
        events.push({
          type: "token_usage",
          content: "",
          metadata: {
            input_tokens: (usage.input_tokens as number) ?? 0,
            output_tokens: (usage.output_tokens as number) ?? 0,
            cache_read_tokens: (usage.cache_read_input_tokens as number) ?? 0,
            cache_write_tokens: (usage.cache_creation_input_tokens as number) ?? 0,
            model: j.model as string | undefined,
          },
        });
      }
```

And set:
```typescript
supportsTokenTracking: true,
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/adapters/openclaw-adapter.test.ts`

Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add server/adapters/openclaw.ts server/test/adapters/openclaw-adapter.test.ts
git commit -m "feat(openclaw-adapter): parse token usage from result events"
```

---

### Task 5: TokenAccumulator — Core Logic

**Files:**
- Create: `server/modules/workflow/agents/token-accumulator.ts`
- Create: `server/test/workflow/token-accumulator.test.ts`

- [ ] **Step 1: Write failing tests for TokenAccumulator**

Create `server/test/workflow/token-accumulator.test.ts`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { TokenAccumulator } from "../../modules/workflow/agents/token-accumulator.ts";

function createMockDeps(budget?: { maxInput?: number; maxOutput?: number }) {
  const dbRuns: Array<Record<string, unknown>> = [];
  const logs: Array<{ kind: string; message: string }> = [];
  const broadcasts: Array<{ event: string; payload: unknown }> = [];

  return {
    deps: {
      db: {
        prepare: () => ({
          run: (...args: unknown[]) => {
            dbRuns.push({ args });
          },
        }),
      },
      appendTaskLog: (_taskId: string, kind: string, message: string) => {
        logs.push({ kind, message });
      },
      broadcast: (event: string, payload: unknown) => {
        broadcasts.push({ event, payload });
      },
      nowMs: () => 1000000,
    },
    budget: budget
      ? {
          maxInput: budget.maxInput ?? Infinity,
          maxOutput: budget.maxOutput ?? Infinity,
        }
      : null,
    dbRuns,
    logs,
    broadcasts,
  };
}

describe("TokenAccumulator", () => {
  it("records token usage to the database", () => {
    const { deps, budget, dbRuns } = createMockDeps();
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, budget);

    acc.record({ input_tokens: 100, output_tokens: 50 });

    expect(dbRuns).toHaveLength(1);
    expect(acc.totalInput).toBe(100);
    expect(acc.totalOutput).toBe(50);
  });

  it("accumulates totals across multiple records", () => {
    const { deps, budget } = createMockDeps();
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, budget);

    acc.record({ input_tokens: 100, output_tokens: 50 });
    acc.record({ input_tokens: 200, output_tokens: 100 });

    expect(acc.totalInput).toBe(300);
    expect(acc.totalOutput).toBe(150);
  });

  it("returns 'ok' when no budget is set", () => {
    const { deps } = createMockDeps();
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, null);

    const result = acc.record({ input_tokens: 999999, output_tokens: 999999 });

    expect(result).toBe("ok");
  });

  it("returns 'warning' at 80% of input budget", () => {
    const { deps, logs, broadcasts } = createMockDeps({ maxInput: 1000 });
    const budget = { maxInput: 1000, maxOutput: Infinity };
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, budget);

    const result = acc.record({ input_tokens: 800, output_tokens: 0 });

    expect(result).toBe("warning");
    expect(logs).toHaveLength(1);
    expect(logs[0].kind).toBe("token_budget_warning");
    expect(broadcasts).toHaveLength(1);
    expect(broadcasts[0].event).toBe("token_budget_warning");
  });

  it("returns 'exceeded' at 100% of output budget", () => {
    const { deps, logs } = createMockDeps({ maxOutput: 500 });
    const budget = { maxInput: Infinity, maxOutput: 500 };
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, budget);

    const result = acc.record({ input_tokens: 0, output_tokens: 500 });

    expect(result).toBe("exceeded");
    expect(logs.some((l) => l.kind === "token_budget_exceeded")).toBe(true);
  });

  it("does not emit warning twice", () => {
    const { deps, logs } = createMockDeps();
    const budget = { maxInput: 1000, maxOutput: Infinity };
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, budget);

    acc.record({ input_tokens: 800, output_tokens: 0 });
    acc.record({ input_tokens: 50, output_tokens: 0 });

    expect(logs.filter((l) => l.kind === "token_budget_warning")).toHaveLength(1);
  });

  it("getSummary returns current totals", () => {
    const { deps } = createMockDeps();
    const acc = new TokenAccumulator("task-1", "agent-1", "claude", deps, null);

    acc.record({ input_tokens: 100, output_tokens: 50, cache_read_tokens: 10, cache_write_tokens: 5 });

    expect(acc.getSummary()).toEqual({
      input_tokens: 100,
      output_tokens: 50,
      cache_read_tokens: 10,
      cache_write_tokens: 5,
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/workflow/token-accumulator.test.ts`

Expected: Fails because the module doesn't exist.

- [ ] **Step 3: Implement TokenAccumulator**

Create `server/modules/workflow/agents/token-accumulator.ts`:

```typescript
import { logger } from "../../../observability/logger.ts";

const log = logger.child({ module: "token-accumulator" });

interface TokenUsageEvent {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  model?: string;
  subtask_id?: string;
}

interface TokenBudget {
  maxInput: number;
  maxOutput: number;
}

interface TokenAccumulatorDeps {
  db: {
    prepare: (sql: string) => {
      run: (...args: unknown[]) => unknown;
    };
  };
  appendTaskLog: (taskId: string, kind: string, message: string) => void;
  broadcast: (event: string, payload: unknown) => void;
  nowMs: () => number;
}

export type BudgetCheckResult = "ok" | "warning" | "exceeded";

export class TokenAccumulator {
  totalInput = 0;
  totalOutput = 0;
  private totalCacheRead = 0;
  private totalCacheWrite = 0;
  private warningEmitted = false;

  constructor(
    private readonly taskId: string,
    private readonly agentId: string | null,
    private readonly provider: string,
    private readonly deps: TokenAccumulatorDeps,
    private readonly budget: TokenBudget | null,
  ) {}

  record(event: TokenUsageEvent): BudgetCheckResult {
    this.totalInput += event.input_tokens;
    this.totalOutput += event.output_tokens;
    this.totalCacheRead += event.cache_read_tokens ?? 0;
    this.totalCacheWrite += event.cache_write_tokens ?? 0;

    // Persist to DB
    try {
      this.deps.db
        .prepare(
          `INSERT INTO token_usage (task_id, subtask_id, agent_id, provider, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, recorded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.taskId,
          event.subtask_id ?? null,
          this.agentId,
          this.provider,
          event.model ?? null,
          event.input_tokens,
          event.output_tokens,
          event.cache_read_tokens ?? 0,
          event.cache_write_tokens ?? 0,
          this.deps.nowMs(),
        );
    } catch (err) {
      log.error({ err, taskId: this.taskId }, "failed to persist token usage");
    }

    return this.checkBudget();
  }

  getSummary() {
    return {
      input_tokens: this.totalInput,
      output_tokens: this.totalOutput,
      cache_read_tokens: this.totalCacheRead,
      cache_write_tokens: this.totalCacheWrite,
    };
  }

  private checkBudget(): BudgetCheckResult {
    if (!this.budget) return "ok";

    const inputRatio = this.budget.maxInput === Infinity ? 0 : this.totalInput / this.budget.maxInput;
    const outputRatio = this.budget.maxOutput === Infinity ? 0 : this.totalOutput / this.budget.maxOutput;
    const maxRatio = Math.max(inputRatio, outputRatio);

    if (maxRatio >= 1) {
      this.deps.appendTaskLog(
        this.taskId,
        "token_budget_exceeded",
        `Token budget exceeded: ${this.totalInput} input / ${this.totalOutput} output tokens (limit: ${this.budget.maxInput} / ${this.budget.maxOutput})`,
      );
      return "exceeded";
    }

    if (maxRatio >= 0.8 && !this.warningEmitted) {
      this.warningEmitted = true;
      const msg = `Token usage at ${Math.round(maxRatio * 100)}%: ${this.totalInput} input / ${this.totalOutput} output tokens (limit: ${this.budget.maxInput} / ${this.budget.maxOutput})`;
      this.deps.appendTaskLog(this.taskId, "token_budget_warning", msg);
      this.deps.broadcast("token_budget_warning", { task_id: this.taskId, message: msg, ratio: maxRatio });
      return "warning";
    }

    return "ok";
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/workflow/token-accumulator.test.ts`

Expected: All 7 tests pass.

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/agents/token-accumulator.ts server/test/workflow/token-accumulator.test.ts
git commit -m "feat: add TokenAccumulator with budget enforcement"
```

---

### Task 6: Wire TokenAccumulator into cli-runtime.ts

**Files:**
- Modify: `server/modules/workflow/agents/cli-runtime.ts`

- [ ] **Step 1: Add imports**

At the top of `server/modules/workflow/agents/cli-runtime.ts`, add:

```typescript
import { TokenAccumulator } from "./token-accumulator.ts";
```

- [ ] **Step 2: Extend CliRuntimeDeps type**

Add `nowMs` to the `CliRuntimeDeps` type (after `metrics?`):

```typescript
type CliRuntimeDeps = {
  // ... existing fields ...
  nowMs: () => number;
};
```

Also destructure it in `createCliRuntimeTools`:

```typescript
const { /* ... existing ... */, nowMs } = deps;
```

**Important:** The caller that creates `CliRuntimeDeps` (likely in `server/modules/workflow/agents.ts` or similar) must also pass `nowMs` from the runtime context. Search for `createCliRuntimeTools(` to find the call site and add `nowMs` to the deps object.

- [ ] **Step 3: Create TokenAccumulator in spawnCliAgent**

Inside `spawnCliAgent()`, after line 260 (`const agentStartTime = Date.now();`), add:

```typescript
    // --- Token tracking ---
    // Load budget from pack cost profile (if available)
    let tokenBudget: { maxInput: number; maxOutput: number } | null = null;
    try {
      const row = db
        .prepare(
          `SELECT wp.cost_profile_json FROM tasks t
           JOIN workflow_packs wp ON wp.key = t.workflow_pack_key
           WHERE t.id = ?`,
        )
        .get(taskId) as { cost_profile_json?: string } | undefined;
      if (row?.cost_profile_json) {
        const profile = JSON.parse(row.cost_profile_json);
        if (profile.max_input_tokens || profile.max_output_tokens) {
          tokenBudget = {
            maxInput: profile.max_input_tokens ?? Infinity,
            maxOutput: profile.max_output_tokens ?? Infinity,
          };
        }
      }
    } catch {
      // no budget — tracking still works, just no enforcement
    }

    // Look up assigned agent ID for the token_usage record
    let agentId: string | null = null;
    try {
      const taskRow = db.prepare("SELECT assigned_agent_id FROM tasks WHERE id = ?").get(taskId) as
        | { assigned_agent_id?: string }
        | undefined;
      agentId = taskRow?.assigned_agent_id ?? null;
    } catch {
      // ignore
    }

    const supportsTracking = adapter.supportsTokenTracking;
    const tokenAccumulator = new TokenAccumulator(taskId, agentId, provider, { db, appendTaskLog, broadcast, nowMs }, tokenBudget);

    if (!supportsTracking) {
      appendTaskLog(taskId, "token_tracking_unavailable", `Provider "${provider}" does not support token tracking`);
    }
```

- [ ] **Step 4: Handle token_usage events in stdoutListener**

In the `stdoutListener` callback (around line 349), after the `parseAndCreateSubtasks(taskId, provider, text);` call, add token event handling:

```typescript
      // Process token usage events
      if (supportsTracking) {
        const adapterObj = adapterRegistry.get(provider);
        const events = adapterObj.parseStreamChunk(text);
        for (const evt of events) {
          if (evt.type === "token_usage" && evt.metadata) {
            const result = tokenAccumulator.record({
              input_tokens: (evt.metadata.input_tokens as number) ?? 0,
              output_tokens: (evt.metadata.output_tokens as number) ?? 0,
              cache_read_tokens: evt.metadata.cache_read_tokens as number | undefined,
              cache_write_tokens: evt.metadata.cache_write_tokens as number | undefined,
              model: evt.metadata.model as string | undefined,
            });
            if (result === "exceeded") {
              log.warn({ taskId, provider }, "token budget exceeded — killing agent");
              finished = true;
              clearRunTimers();
              try {
                if (child.pid && child.pid > 0) {
                  killPidTree(child.pid);
                } else {
                  child.kill("SIGTERM");
                }
              } catch {
                // ignore kill race
              }
              // Update task status to paused
              try {
                db.prepare("UPDATE tasks SET status = 'paused' WHERE id = ?").run(taskId);
                broadcast("task_update", { id: taskId, status: "paused" });
              } catch {
                // ignore
              }
            }
          }
        }
      }
```

**Note:** This calls `parseStreamChunk` a second time (it's already called inside `parseAndCreateSubtasks`). This is intentional — the two calls serve different purposes and the function is pure (no side effects). An alternative would be to refactor `parseAndCreateSubtasks` to return events, but that's a larger change. The double-parse is cheap since it's just JSON parsing of the same chunk.

- [ ] **Step 5: Log summary on process close**

In the `child.on("close")` handler (around line 369), after the metrics calls and before `safeEnd()`, add:

```typescript
      const summary = tokenAccumulator.getSummary();
      if (summary.input_tokens > 0 || summary.output_tokens > 0) {
        appendTaskLog(
          taskId,
          "token_usage_summary",
          `Tokens: ${summary.input_tokens} input, ${summary.output_tokens} output, ${summary.cache_read_tokens} cache-read, ${summary.cache_write_tokens} cache-write`,
        );
      }
```

- [ ] **Step 6: Run type check and tests**

Run: `pnpm exec tsc --noEmit && pnpm test:api`

Expected: Type check passes, all tests pass. (If `nowMs` is not currently passed into `CliRuntimeDeps` from the caller, the type check will reveal where to wire it in — follow the error.)

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/agents/cli-runtime.ts
git commit -m "feat: wire TokenAccumulator into CLI agent runtime"
```

---

### Task 7: API Endpoints for Token Usage

**Files:**
- Create: `server/modules/routes/ops/token-usage.ts`
- Modify: `server/modules/routes/ops.ts`
- Create: `server/test/routes/ops/token-usage.test.ts`

- [ ] **Step 1: Write failing route tests**

Create `server/test/routes/ops/token-usage.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  queryTokenUsageByTask,
  queryTokenUsageByProvider,
  queryTokenUsageByAgent,
} from "../../../modules/routes/ops/token-usage.ts";

function createMockDb(rows: Record<string, unknown>[]) {
  return {
    prepare: () => ({
      all: () => rows,
    }),
  };
}

describe("queryTokenUsageByTask", () => {
  it("returns entries and aggregated totals", () => {
    const rows = [
      { id: 1, task_id: "t1", provider: "claude", input_tokens: 100, output_tokens: 50, cache_read_tokens: 10, cache_write_tokens: 5 },
      { id: 2, task_id: "t1", provider: "claude", input_tokens: 200, output_tokens: 100, cache_read_tokens: 20, cache_write_tokens: 10 },
    ];
    const result = queryTokenUsageByTask(createMockDb(rows) as any, "t1");
    expect(result.entries).toHaveLength(2);
    expect(result.totals.input_tokens).toBe(300);
    expect(result.totals.output_tokens).toBe(150);
    expect(result.totals.cache_read_tokens).toBe(30);
    expect(result.totals.cache_write_tokens).toBe(15);
  });
});

describe("queryTokenUsageByProvider", () => {
  it("returns aggregated provider rows", () => {
    const rows = [
      { provider: "claude", model: "opus-4", total_input: 1000, total_output: 500, task_count: 3 },
    ];
    const result = queryTokenUsageByProvider(createMockDb(rows) as any);
    expect(result.providers).toHaveLength(1);
    expect(result.providers[0].provider).toBe("claude");
    expect(result.providers[0].total_input).toBe(1000);
  });
});

describe("queryTokenUsageByAgent", () => {
  it("returns tasks and totals for an agent", () => {
    const rows = [
      { task_id: "t1", provider: "claude", model: "opus-4", input_tokens: 500, output_tokens: 200, recorded_at: 1000 },
    ];
    const result = queryTokenUsageByAgent(createMockDb(rows) as any, "agent-1");
    expect(result.tasks).toHaveLength(1);
    expect(result.totals.input_tokens).toBe(500);
    expect(result.totals.output_tokens).toBe(200);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- server/test/routes/ops/token-usage.test.ts`

Expected: Fails because the module doesn't exist.

- [ ] **Step 3: Implement route module**

Create `server/modules/routes/ops/token-usage.ts`:

```typescript
import type { RuntimeContext } from "../../../types/runtime-context.ts";

type DbLike = {
  prepare: (sql: string) => {
    all: (...args: unknown[]) => Record<string, unknown>[];
  };
};

export function queryTokenUsageByTask(db: DbLike, taskId: string) {
  const entries = db
    .prepare("SELECT * FROM token_usage WHERE task_id = ? ORDER BY recorded_at ASC")
    .all(taskId);

  const totals = entries.reduce(
    (acc, row) => ({
      input_tokens: acc.input_tokens + ((row.input_tokens as number) ?? 0),
      output_tokens: acc.output_tokens + ((row.output_tokens as number) ?? 0),
      cache_read_tokens: acc.cache_read_tokens + ((row.cache_read_tokens as number) ?? 0),
      cache_write_tokens: acc.cache_write_tokens + ((row.cache_write_tokens as number) ?? 0),
    }),
    { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 },
  );

  return { entries, totals };
}

export function queryTokenUsageByProvider(db: DbLike, from?: number, to?: number) {
  let sql = `
    SELECT provider, model,
           SUM(input_tokens) AS total_input,
           SUM(output_tokens) AS total_output,
           COUNT(DISTINCT task_id) AS task_count
    FROM token_usage
  `;
  const params: unknown[] = [];
  const conditions: string[] = [];
  if (from) {
    conditions.push("recorded_at >= ?");
    params.push(from);
  }
  if (to) {
    conditions.push("recorded_at <= ?");
    params.push(to);
  }
  if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
  sql += " GROUP BY provider, model ORDER BY total_input DESC";

  const rows = db.prepare(sql).all(...params);
  return { providers: rows };
}

export function queryTokenUsageByAgent(db: DbLike, agentId: string) {
  const tasks = db
    .prepare(
      `SELECT task_id, provider, model,
              SUM(input_tokens) AS input_tokens,
              SUM(output_tokens) AS output_tokens,
              MAX(recorded_at) AS recorded_at
       FROM token_usage
       WHERE agent_id = ?
       GROUP BY task_id, provider, model
       ORDER BY recorded_at DESC`,
    )
    .all(agentId);

  const totals = tasks.reduce(
    (acc, row) => ({
      input_tokens: acc.input_tokens + ((row.input_tokens as number) ?? 0),
      output_tokens: acc.output_tokens + ((row.output_tokens as number) ?? 0),
    }),
    { input_tokens: 0, output_tokens: 0 },
  );

  return { tasks, totals };
}

export function registerTokenUsageRoutes(ctx: RuntimeContext): void {
  const { app, db, adapterRegistry } = ctx;

  app.get("/api/ops/token-usage/by-task/:taskId", (req, res) => {
    try {
      const result = queryTokenUsageByTask(db as unknown as DbLike, req.params.taskId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: "query_failed", message: String(err) });
    }
  });

  app.get("/api/ops/token-usage/by-provider", (req, res) => {
    try {
      const from = req.query.from ? Number(req.query.from) : undefined;
      const to = req.query.to ? Number(req.query.to) : undefined;
      const result = queryTokenUsageByProvider(db as unknown as DbLike, from, to);

      // Enrich with tracking_supported flag
      const providers = (result.providers as Record<string, unknown>[]).map((row) => {
        const providerName = row.provider as string;
        let trackingSupported = false;
        try {
          const adapter = adapterRegistry.get(providerName);
          trackingSupported = adapter.supportsTokenTracking;
        } catch {
          // unknown provider
        }
        return { ...row, tracking_supported: trackingSupported };
      });

      res.json({ providers });
    } catch (err) {
      res.status(500).json({ error: "query_failed", message: String(err) });
    }
  });

  app.get("/api/ops/token-usage/by-agent/:agentId", (req, res) => {
    try {
      const result = queryTokenUsageByAgent(db as unknown as DbLike, req.params.agentId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: "query_failed", message: String(err) });
    }
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- server/test/routes/ops/token-usage.test.ts`

Expected: All 3 tests pass.

- [ ] **Step 5: Register routes in ops.ts**

In `server/modules/routes/ops.ts`, add the import at the top:

```typescript
import { registerTokenUsageRoutes } from "./ops/token-usage.ts";
```

And add the registration call inside `registerRoutesPartC`, after the `registerObservabilityRoutes` call (around line 102):

```typescript
  registerTokenUsageRoutes(__ctx);
```

- [ ] **Step 6: Run full type check and test suite**

Run: `pnpm exec tsc --noEmit && pnpm test:api`

Expected: All pass.

- [ ] **Step 7: Commit**

```bash
git add server/modules/routes/ops/token-usage.ts server/modules/routes/ops.ts server/test/routes/ops/token-usage.test.ts
git commit -m "feat: add token usage API endpoints"
```

---

### Task 8: Integration Verification

**Files:**
- No new files — verify the full system works end-to-end

- [ ] **Step 1: Run the complete test suite**

Run: `pnpm test`

Expected: All unit tests (frontend + backend) pass.

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`

Expected: No type errors.

- [ ] **Step 3: Run lint**

Run: `pnpm lint`

Expected: No lint errors (fix any that appear).

- [ ] **Step 4: Start dev server and verify endpoints**

Run: `pnpm dev` and then in another terminal:

```bash
curl -s http://localhost:8790/api/ops/token-usage/by-provider | jq .
```

Expected: `{ "providers": [] }` (empty because no tasks have run yet).

```bash
curl -s http://localhost:8790/api/ops/token-usage/by-task/nonexistent | jq .
```

Expected: `{ "entries": [], "totals": { "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0, "cache_write_tokens": 0 } }`

- [ ] **Step 5: Verify database table exists**

```bash
sqlite3 octooffice.sqlite ".schema token_usage"
```

Expected: The full CREATE TABLE statement.

- [ ] **Step 6: Commit any fixes**

If any fixes were needed, commit them:

```bash
git add -A
git commit -m "fix: address integration issues in token tracking"
```
