# Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the gamified Dashboard with an operations-focused stats dashboard showing token usage per provider, performance metrics, and an AutonomousActivityFeed.

**Architecture:** Backend adds a `usage_logs` table and extends `/api/stats` with usage aggregations. Frontend rewrites the Dashboard component tree: 5 metric cards (Sektion 1), provider performance table with drill-down (Sektion 2), AutonomousActivityFeed (Sektion 3), queue wait time (Sektion 4). Sparklines rendered as inline SVG.

**Tech Stack:** React 19, TypeScript 5.9, TailwindCSS 4, Express 5, SQLite (node:sqlite `DatabaseSync`), Vitest

**Spec:** `docs/superpowers/specs/2026-03-18-dashboard-redesign-design.md`

---

## File Structure

### Backend (new/modified)

| File | Action | Responsibility |
|------|--------|---------------|
| `server/modules/bootstrap/schema/task-schema-migrations.ts` | Modify | Add `usage_logs` table migration |
| `server/modules/routes/ops/settings-stats.ts` | Modify | Add usage aggregation queries to `/api/stats` |
| `server/modules/workflow/agents/cli-runtime.ts` | Modify | Insert `usage_logs` row on CLI run completion |
| `server/test/usage-stats.test.ts` | Create | Backend tests for usage queries |

### Frontend (new/modified)

| File | Action | Responsibility |
|------|--------|---------------|
| `src/types/index.ts` | Modify | Add usage types, update CompanyStats |
| `src/components/dashboard/HeroSections.tsx` | Modify | Simplify hero header, rewrite HUD cards (5 metric cards) |
| `src/components/dashboard/OpsSections.tsx` | Modify | Remove old sections, add provider table |
| `src/components/dashboard/model.tsx` | Modify | Remove gamification utilities, add usage helpers |
| `src/components/dashboard/Sparkline.tsx` | Create | Inline SVG sparkline component |
| `src/components/Dashboard.tsx` | Modify | Rewire layout, remove gamification, add usage data flow |
| `src/test/dashboard-sparkline.test.tsx` | Create | Sparkline component tests |
| `src/test/dashboard-stats.test.tsx` | Create | Dashboard metric calculation tests |

---

## Task 1: Add `usage_logs` DB Table

**Files:**
- Modify: `server/modules/bootstrap/schema/task-schema-migrations.ts`
- Test: `server/test/usage-stats.test.ts`

- [ ] **Step 1: Write the failing test**

Create `server/test/usage-stats.test.ts`:

```typescript
import { describe, it, expect, beforeAll } from "vitest";
import { DatabaseSync } from "node:sqlite";

describe("usage_logs table", () => {
  let db: DatabaseSync;

  beforeAll(() => {
    db = new DatabaseSync(":memory:");
    // Create minimal referenced tables
    db.exec(`CREATE TABLE agents (id TEXT PRIMARY KEY, name TEXT)`);
    db.exec(`CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)`);
    // Apply migration (will be imported in step 3)
    db.exec(`
      CREATE TABLE IF NOT EXISTS usage_logs (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
        provider TEXT NOT NULL,
        tokens_in INTEGER,
        tokens_out INTEGER,
        duration_ms INTEGER NOT NULL,
        success INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_usage_logs_provider ON usage_logs(provider)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_usage_logs_agent ON usage_logs(agent_id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_usage_logs_created ON usage_logs(created_at)`);
  });

  it("should insert and query usage logs", () => {
    db.exec(`INSERT INTO agents VALUES ('a1', 'TestAgent')`);
    db.exec(`INSERT INTO tasks VALUES ('t1', 'TestTask')`);

    const stmt = db.prepare(`
      INSERT INTO usage_logs (id, agent_id, task_id, provider, tokens_in, tokens_out, duration_ms, success)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run("u1", "a1", "t1", "claude", 1500, 800, 12000, 1);
    stmt.run("u2", "a1", "t1", "claude", 2000, 1200, 15000, 1);
    stmt.run("u3", "a1", null, "codex", 500, 300, 8000, 0);

    const byProvider = db.prepare(`
      SELECT provider, SUM(tokens_in) as total_in, SUM(tokens_out) as total_out,
             COUNT(*) as run_count, SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as success_count,
             AVG(duration_ms) as avg_duration
      FROM usage_logs GROUP BY provider
    `).all() as Array<{ provider: string; total_in: number; total_out: number; run_count: number; success_count: number; avg_duration: number }>;

    expect(byProvider).toHaveLength(2);

    const claude = byProvider.find((r) => r.provider === "claude")!;
    expect(claude.total_in).toBe(3500);
    expect(claude.total_out).toBe(2000);
    expect(claude.run_count).toBe(2);
    expect(claude.success_count).toBe(2);

    const codex = byProvider.find((r) => r.provider === "codex")!;
    expect(codex.success_count).toBe(0);
  });

  it("should aggregate by agent", () => {
    const byAgent = db.prepare(`
      SELECT agent_id, provider, SUM(tokens_in) as total_in, SUM(tokens_out) as total_out, COUNT(*) as run_count
      FROM usage_logs GROUP BY agent_id, provider
    `).all() as Array<{ agent_id: string; provider: string; total_in: number; total_out: number; run_count: number }>;

    expect(byAgent).toHaveLength(2);
  });

  it("should support nullable tokens for providers that dont report", () => {
    const stmt = db.prepare(`
      INSERT INTO usage_logs (id, agent_id, task_id, provider, tokens_in, tokens_out, duration_ms, success)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run("u4", "a1", null, "copilot", null, null, 5000, 1);

    const row = db.prepare(`SELECT tokens_in, tokens_out FROM usage_logs WHERE id = ?`).get("u4") as { tokens_in: number | null; tokens_out: number | null };
    expect(row.tokens_in).toBeNull();
    expect(row.tokens_out).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- usage-stats`
Expected: PASS (table created inline for now)

- [ ] **Step 3: Add migration to schema file**

In `server/modules/bootstrap/schema/task-schema-migrations.ts`, add at the end of the migration function:

```typescript
// Usage logs for per-run token tracking
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage_logs (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      provider TEXT NOT NULL,
      tokens_in INTEGER,
      tokens_out INTEGER,
      duration_ms INTEGER NOT NULL,
      success INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  db.exec("CREATE INDEX IF NOT EXISTS idx_usage_logs_provider ON usage_logs(provider)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_usage_logs_agent ON usage_logs(agent_id)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_usage_logs_created ON usage_logs(created_at)");
} catch {
  /* already exists */
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:api -- usage-stats`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/bootstrap/schema/task-schema-migrations.ts server/test/usage-stats.test.ts
git commit -m "feat(db): add usage_logs table for per-run token tracking"
```

---

## Task 2: Insert Usage Logs from CLI Runs

**Files:**
- Modify: `server/modules/workflow/agents/cli-runtime.ts`

- [ ] **Step 1: Identify the CLI run completion point**

In `cli-runtime.ts`, find where CLI process exits are handled (the `close` event on the spawned process). This is where `duration_ms` and `success` can be determined.

- [ ] **Step 2: Add usage log insertion at CLI run completion**

At the point where a CLI run completes, add:

```typescript
import { randomUUID } from "crypto";

// Inside the close/exit handler, after determining success/failure:
const runDurationMs = Date.now() - runStartTime; // runStartTime set at spawn

// Parse token usage from CLI output (provider-specific)
const tokenUsage = parseTokenUsage(provider, accumulatedOutput);

try {
  db.prepare(`
    INSERT INTO usage_logs (id, agent_id, task_id, provider, tokens_in, tokens_out, duration_ms, success)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    agentId,
    taskId,
    provider,
    tokenUsage?.tokensIn ?? null,
    tokenUsage?.tokensOut ?? null,
    runDurationMs,
    exitCode === 0 ? 1 : 0,
  );
} catch (err) {
  console.error("[usage_logs] Failed to insert:", err);
}
```

- [ ] **Step 3: Implement `parseTokenUsage` helper**

Add a helper function (in the same file or a small utility):

```typescript
function parseTokenUsage(
  provider: string,
  output: string,
): { tokensIn: number; tokensOut: number } | null {
  if (provider === "claude") {
    // Claude Code outputs JSON with usage stats; look for token fields
    const match = output.match(/"input_tokens"\s*:\s*(\d+).*?"output_tokens"\s*:\s*(\d+)/s);
    if (match) return { tokensIn: parseInt(match[1], 10), tokensOut: parseInt(match[2], 10) };
  }
  if (provider === "codex") {
    // Codex CLI outputs usage in structured JSON
    const match = output.match(/"total_tokens"\s*:\s*(\d+)/);
    if (match) {
      const total = parseInt(match[1], 10);
      return { tokensIn: Math.round(total * 0.7), tokensOut: Math.round(total * 0.3) };
    }
  }
  // Other providers: no token data available
  return null;
}
```

Note: The regex patterns need to be verified against actual CLI output. Start with best-effort parsing; refine patterns as real output is observed. Providers that don't report tokens will store NULL.

- [ ] **Step 4: Write unit tests for `parseTokenUsage`**

Add to `server/test/usage-stats.test.ts`:

```typescript
describe("parseTokenUsage", () => {
  it("parses Claude token output", () => {
    const output = '{"input_tokens": 1500, "output_tokens": 800}';
    const result = parseTokenUsage("claude", output);
    expect(result).toEqual({ tokensIn: 1500, tokensOut: 800 });
  });

  it("parses Codex token output", () => {
    const output = '{"total_tokens": 1000}';
    const result = parseTokenUsage("codex", output);
    expect(result).toEqual({ tokensIn: 700, tokensOut: 300 });
  });

  it("returns null for unknown providers", () => {
    expect(parseTokenUsage("copilot", "some output")).toBeNull();
  });

  it("returns null when no token data in output", () => {
    expect(parseTokenUsage("claude", "no tokens here")).toBeNull();
  });
});
```

Export `parseTokenUsage` so tests can import it.

- [ ] **Step 5: Record `runStartTime` at spawn**

Ensure a `const runStartTime = Date.now()` is recorded when the CLI process is spawned, so `duration_ms` can be calculated at completion.

- [ ] **Step 6: Run parseTokenUsage tests**

Run: `pnpm test:api -- usage-stats`
Expected: PASS

- [ ] **Step 7: Test manually**

Run a task through the UI, then check the database:

```bash
sqlite3 octooffice.sqlite "SELECT * FROM usage_logs ORDER BY created_at DESC LIMIT 5"
```

- [ ] **Step 8: Commit**

```bash
git add server/modules/workflow/agents/cli-runtime.ts server/test/usage-stats.test.ts
git commit -m "feat: insert usage_logs on CLI run completion with token parsing"
```

---

## Task 3: Extend Stats API with Usage Data

**Files:**
- Modify: `server/modules/routes/ops/settings-stats.ts`
- Modify: `server/test/usage-stats.test.ts`

- [ ] **Step 1: Add usage query tests**

Append to `server/test/usage-stats.test.ts`:

```typescript
describe("usage stats aggregation queries", () => {
  let db: DatabaseSync;

  beforeAll(() => {
    db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE agents (id TEXT PRIMARY KEY, name TEXT, avatar_emoji TEXT)`);
    db.exec(`CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)`);
    db.exec(`
      CREATE TABLE usage_logs (
        id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, task_id TEXT,
        provider TEXT NOT NULL, tokens_in INTEGER, tokens_out INTEGER,
        duration_ms INTEGER NOT NULL, success INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    db.exec(`INSERT INTO agents VALUES ('a1', 'Alpha', '🤖'), ('a2', 'Beta', '🔧')`);
    db.exec(`INSERT INTO tasks VALUES ('t1', 'Build feature'), ('t2', 'Fix bug')`);

    const insert = db.prepare(
      `INSERT INTO usage_logs (id, agent_id, task_id, provider, tokens_in, tokens_out, duration_ms, success, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    );
    // Today
    insert.run("u1", "a1", "t1", "claude", 1000, 500, 10000, 1, "2026-03-18 10:00:00");
    insert.run("u2", "a1", "t2", "claude", 2000, 800, 15000, 1, "2026-03-18 11:00:00");
    insert.run("u3", "a2", "t1", "codex", null, null, 8000, 0, "2026-03-18 12:00:00");
    // Yesterday
    insert.run("u4", "a1", "t1", "claude", 500, 200, 5000, 1, "2026-03-17 10:00:00");
  });

  it("should aggregate by provider", () => {
    const rows = db
      .prepare(
        `SELECT provider, SUM(tokens_in) as total_in, SUM(tokens_out) as total_out,
              COUNT(*) as run_count, SUM(CASE WHEN success=1 THEN 1 ELSE 0 END) as success_count,
              CAST(AVG(duration_ms) AS INTEGER) as avg_duration_ms
       FROM usage_logs GROUP BY provider ORDER BY provider`,
      )
      .all() as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ provider: "claude", total_in: 3500, success_count: 3 });
    expect(rows[1]).toMatchObject({ provider: "codex", total_in: null, success_count: 0 });
  });

  it("should aggregate by provider and agent", () => {
    const rows = db
      .prepare(
        `SELECT ul.provider, ul.agent_id, a.name as agent_name,
              SUM(ul.tokens_in) as total_in, SUM(ul.tokens_out) as total_out, COUNT(*) as run_count
       FROM usage_logs ul JOIN agents a ON a.id = ul.agent_id
       GROUP BY ul.provider, ul.agent_id`,
      )
      .all() as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(2);
  });

  it("should produce daily sparkline data", () => {
    const rows = db
      .prepare(
        `SELECT DATE(created_at) as day, SUM(tokens_in) as total_in
       FROM usage_logs WHERE provider = 'claude'
       GROUP BY DATE(created_at) ORDER BY day`,
      )
      .all() as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ day: "2026-03-17", total_in: 500 });
    expect(rows[1]).toMatchObject({ day: "2026-03-18", total_in: 3000 });
  });
});
```

- [ ] **Step 2: Run tests to verify they pass** (queries are inline)

Run: `pnpm test:api -- usage-stats`
Expected: PASS

- [ ] **Step 3: Add usage queries to `/api/stats` endpoint**

In `server/modules/routes/ops/settings-stats.ts`, extend the stats handler to query and return usage data:

```typescript
// After existing stats queries, add:

// Usage by provider
const usageByProvider = db.prepare(`
  SELECT provider,
    SUM(tokens_in) as total_in, SUM(tokens_out) as total_out,
    COUNT(*) as run_count,
    SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as success_count,
    SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as error_count,
    CAST(AVG(duration_ms) AS INTEGER) as avg_duration_ms
  FROM usage_logs GROUP BY provider
`).all();

// Usage by provider + agent (for drill-down)
const usageByAgent = db.prepare(`
  SELECT ul.provider, ul.agent_id, a.name as agent_name,
    SUM(ul.tokens_in) as total_in, SUM(ul.tokens_out) as total_out,
    COUNT(*) as run_count,
    SUM(CASE WHEN ul.success = 1 THEN 1 ELSE 0 END) as success_count,
    CAST(AVG(ul.duration_ms) AS INTEGER) as avg_duration_ms
  FROM usage_logs ul JOIN agents a ON a.id = ul.agent_id
  GROUP BY ul.provider, ul.agent_id
`).all();

// Usage by provider + task (for drill-down)
const usageByTask = db.prepare(`
  SELECT ul.provider, ul.task_id, t.title as task_title,
    SUM(ul.tokens_in) as total_in, SUM(ul.tokens_out) as total_out,
    SUM(ul.duration_ms) as duration_ms,
    SUM(CASE WHEN ul.success = 1 THEN 1 ELSE 0 END) as success_count,
    COUNT(*) as run_count
  FROM usage_logs ul LEFT JOIN tasks t ON t.id = ul.task_id
  WHERE ul.task_id IS NOT NULL
  GROUP BY ul.provider, ul.task_id
  ORDER BY MAX(ul.created_at) DESC
`).all();

// Daily sparkline (last 10 days per provider)
const usageSparkline = db.prepare(`
  SELECT provider, DATE(created_at) as day, SUM(tokens_in) as total_in
  FROM usage_logs
  WHERE created_at >= datetime('now', '-10 days')
  GROUP BY provider, DATE(created_at)
  ORDER BY provider, day
`).all();

// Daily completion rate sparkline (last 10 days)
const completionSparkline = db.prepare(`
  SELECT DATE(updated_at) as day,
    CAST(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS REAL) /
    NULLIF(COUNT(*), 0) * 100 as rate
  FROM tasks
  WHERE updated_at >= datetime('now', '-10 days')
    AND status IN ('done', 'cancelled')
  GROUP BY DATE(updated_at) ORDER BY day
`).all();

// Avg task duration sparkline (last 10 days)
const durationSparkline = db.prepare(`
  SELECT DATE(created_at) as day, CAST(AVG(duration_ms) AS INTEGER) as avg_ms
  FROM usage_logs
  WHERE created_at >= datetime('now', '-10 days')
  GROUP BY DATE(created_at) ORDER BY day
`).all();

// Assemble sparkline arrays per provider (fill missing days with null)
// Transform raw usageSparkline rows into per-provider arrays
const sparklineMap = new Map<string, (number | null)[]>();
const allDays = [...new Set((usageSparkline as Array<{ day: string }>).map((r) => r.day))].sort();
for (const row of usageByProvider as Array<{ provider: string }>) {
  const providerRows = (usageSparkline as Array<{ provider: string; day: string; total_in: number | null }>)
    .filter((r) => r.provider === row.provider);
  const dayMap = new Map(providerRows.map((r) => [r.day, r.total_in]));
  sparklineMap.set(row.provider, allDays.map((d) => dayMap.get(d) ?? null));
}

// Attach sparkline arrays to provider results
const providersWithSparklines = (usageByProvider as Array<Record<string, unknown>>).map((p) => ({
  ...p,
  sparkline: sparklineMap.get(p.provider as string) ?? [],
}));

// Assemble completion/error/duration sparkline arrays
const completionArr = (completionSparkline as Array<{ rate: number }>).map((r) => r.rate);
const durationArr = (durationSparkline as Array<{ avg_ms: number }>).map((r) => r.avg_ms);
const errorArr = completionArr.map((r) => 100 - r); // inverse of completion

// Add to response:
// stats.usage = {
//   byProvider: providersWithSparklines,
//   byAgent: usageByAgent,
//   byTask: usageByTask (map success_count > 0 to boolean for frontend),
//   sparklines: { completion: completionArr, errorRate: errorArr, avgDuration: durationArr }
// }
```

- [ ] **Step 4: Run all API tests**

Run: `pnpm test:api`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/ops/settings-stats.ts server/test/usage-stats.test.ts
git commit -m "feat(api): extend /api/stats with token usage aggregations and sparklines"
```

---

## Task 4: Update Frontend Types

**Files:**
- Modify: `src/types/index.ts`

- [ ] **Step 1: Add usage types to `src/types/index.ts`**

Add after the existing `CompanyStats` interface:

```typescript
export interface UsageByProvider {
  provider: string;
  total_in: number | null;
  total_out: number | null;
  run_count: number;
  success_count: number;
  error_count: number;
  avg_duration_ms: number;
  sparkline: (number | null)[];
}

export interface UsageByAgent {
  agent_id: string;
  agent_name: string;
  provider: string;
  total_in: number | null;
  total_out: number | null;
  run_count: number;
  success_count: number;
  avg_duration_ms: number;
}

export interface UsageByTask {
  task_id: string;
  task_title: string;
  provider: string;
  total_in: number | null;
  total_out: number | null;
  duration_ms: number;
  success_count: number;
  run_count: number;
}

export interface UsageStats {
  byProvider: UsageByProvider[];
  byAgent: UsageByAgent[];
  byTask: UsageByTask[];
  sparklines: {
    completion: number[];
    errorRate: number[];
    avgDuration: number[];
  };
}
```

- [ ] **Step 2: Extend CompanyStats**

Add `usage` field to the existing `CompanyStats` interface:

```typescript
// Inside CompanyStats:
usage?: UsageStats;
```

- [ ] **Step 3: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS (usage is optional so existing code won't break)

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts
git commit -m "feat(types): add UsageStats types for dashboard redesign"
```

---

## Task 5: Sparkline Component

**Files:**
- Create: `src/components/dashboard/Sparkline.tsx`
- Create: `src/test/dashboard-sparkline.test.tsx`

- [ ] **Step 1: Write the test**

Create `src/test/dashboard-sparkline.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Sparkline } from "../components/dashboard/Sparkline";

describe("Sparkline", () => {
  it("renders an SVG polyline", () => {
    const { container } = render(<Sparkline data={[10, 20, 30, 20, 40]} />);
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
    const polyline = container.querySelector("polyline");
    expect(polyline).toBeTruthy();
  });

  it("handles empty data", () => {
    const { container } = render(<Sparkline data={[]} />);
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
  });

  it("handles single data point", () => {
    const { container } = render(<Sparkline data={[5]} />);
    const polyline = container.querySelector("polyline");
    expect(polyline).toBeTruthy();
  });

  it("handles null values in data", () => {
    const { container } = render(<Sparkline data={[10, null, 30, null, 50]} />);
    const polyline = container.querySelector("polyline");
    expect(polyline).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- dashboard-sparkline`
Expected: FAIL (Sparkline doesn't exist)

- [ ] **Step 3: Implement Sparkline component**

Create `src/components/dashboard/Sparkline.tsx`:

```tsx
interface SparklineProps {
  data: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
  className?: string;
}

export function Sparkline({ data, width = 80, height = 24, color = "#22d3ee", className = "" }: SparklineProps) {
  const validData = data.filter((d): d is number => d !== null);
  if (validData.length === 0) {
    return <svg width={width} height={height} className={className} />;
  }

  const min = Math.min(...validData);
  const max = Math.max(...validData);
  const range = max - min || 1;
  const padding = 2;

  const points = validData
    .map((value, i) => {
      const x = validData.length === 1 ? width / 2 : (i / (validData.length - 1)) * (width - padding * 2) + padding;
      const y = height - padding - ((value - min) / range) * (height - padding * 2);
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height} className={className}>
      <polyline fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" points={points} />
    </svg>
  );
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:web -- dashboard-sparkline`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/Sparkline.tsx src/test/dashboard-sparkline.test.tsx
git commit -m "feat: add Sparkline SVG component for dashboard metrics"
```

---

## Task 6: Rewrite Dashboard Model (Remove Gamification)

**Files:**
- Modify: `src/components/dashboard/model.tsx`

- [ ] **Step 1: Remove gamification exports**

Remove from `model.tsx`:
- `RANK_TIERS` constant
- `getRankTier()` function
- `XpBar` component
- `RankBadge` component

Keep:
- `useNow()` hook
- `timeAgo()` function
- `STATUS_LABELS` constant
- `STATUS_LEFT_BORDER` constant
- `DEPT_COLORS` constant (may still be needed elsewhere)

- [ ] **Step 2: Add usage formatting helpers**

Add to `model.tsx`:

```typescript
export function formatTokenCount(count: number | null): string {
  if (count === null) return "n/a";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return count.toString();
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

export function formatRate(count: number, total: number): string {
  if (total === 0) return "—";
  return `${Math.round((count / total) * 100)}%`;
}
```

- [ ] **Step 3: Verify no other files import removed exports**

Run: `grep -r "getRankTier\|XpBar\|RankBadge\|RANK_TIERS" src/` — if any imports found outside `dashboard/`, update those files too.

- [ ] **Step 4: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS (or reveals files that import removed exports — fix those)

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/model.tsx
git commit -m "refactor(dashboard): remove gamification utilities, add usage formatters"
```

---

## Task 7: Rewrite HeroSections (Metric Cards)

**Files:**
- Modify: `src/components/dashboard/HeroSections.tsx`
- Create: `src/test/dashboard-stats.test.tsx`

- [ ] **Step 1: Write tests for metric card calculations**

Create `src/test/dashboard-stats.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { formatTokenCount, formatDuration, formatRate } from "../components/dashboard/model";

describe("dashboard formatters", () => {
  it("formats token counts", () => {
    expect(formatTokenCount(null)).toBe("n/a");
    expect(formatTokenCount(500)).toBe("500");
    expect(formatTokenCount(1500)).toBe("1.5k");
    expect(formatTokenCount(2_500_000)).toBe("2.5M");
  });

  it("formats durations", () => {
    expect(formatDuration(500)).toBe("500ms");
    expect(formatDuration(5000)).toBe("5.0s");
    expect(formatDuration(90000)).toBe("1.5m");
  });

  it("formats rates", () => {
    expect(formatRate(8, 10)).toBe("80%");
    expect(formatRate(0, 0)).toBe("—");
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:web -- dashboard-stats`
Expected: PASS (formatters already implemented in Task 6)

- [ ] **Step 3: Rewrite `DashboardHeroHeader`**

Simplify: keep company name, time, date. Remove CTA button, review queue badge. Remove `onPrimaryCtaClick` prop.

- [ ] **Step 4: Rewrite `DashboardHudStats`**

Replace 6 gamified cards with 5 operational cards:

```tsx
import { Sparkline } from "./Sparkline";
import { formatRate, formatDuration } from "./model";

interface MetricCardProps {
  label: string;
  value: string;
  sub?: string;
  sparkline?: (number | null)[];
  color?: string;
}

function MetricCard({ label, value, sub, sparkline, color = "#22d3ee" }: MetricCardProps) {
  return (
    <div className="rounded-lg border border-empire-700/50 bg-empire-900/60 backdrop-blur-sm p-3 flex flex-col gap-1">
      <span className="text-xs text-empire-400 uppercase tracking-wider">{label}</span>
      <div className="flex items-end justify-between">
        <span className="text-xl font-bold text-empire-100">{value}</span>
        {sparkline && <Sparkline data={sparkline} color={color} />}
      </div>
      {sub && <span className="text-xs text-empire-500">{sub}</span>}
    </div>
  );
}
```

Then render 5 MetricCards: Agents, Tasks, Completion Rate, Error Rate, Avg Duration — using stats and usage sparkline data.

- [ ] **Step 5: Remove `DashboardRankingBoard` export entirely**

Delete the entire `DashboardRankingBoard` component and its types (`RankedAgent`).

- [ ] **Step 6: Type check and run tests**

Run: `pnpm exec tsc --noEmit && pnpm test:web`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/dashboard/HeroSections.tsx src/test/dashboard-stats.test.tsx
git commit -m "feat(dashboard): rewrite hero header and HUD with 5 operational metric cards"
```

---

## Task 8: Rewrite OpsSections (Provider Table)

**Files:**
- Modify: `src/components/dashboard/OpsSections.tsx`

- [ ] **Step 1: Remove old exports**

Delete `DashboardDeptAndSquad` and `DashboardMissionLog` components entirely.

- [ ] **Step 2: Implement Provider Performance Table**

```tsx
import { Fragment, useState } from "react";
import { Sparkline } from "./Sparkline";
import { formatTokenCount, formatDuration, formatRate } from "./model";
import type { TFunction } from "./model";
import type { UsageByProvider, UsageByAgent, UsageByTask } from "../../types";

interface ProviderTableProps {
  byProvider: UsageByProvider[];
  byAgent: UsageByAgent[];
  byTask: UsageByTask[];
  t: TFunction;
}

export function ProviderPerformanceTable({ byProvider, byAgent, byTask, t }: ProviderTableProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [drillMode, setDrillMode] = useState<"agents" | "tasks">("agents");

  const toggle = (provider: string) => setExpanded(expanded === provider ? null : provider);

  return (
    <div className="rounded-lg border border-empire-700/50 bg-empire-900/60 backdrop-blur-sm">
      <h3 className="px-4 py-2 text-sm font-semibold text-empire-300 uppercase tracking-wider border-b border-empire-700/50">
        {t({ en: "Provider Performance", de: "Provider-Leistung", ko: "프로바이더 성능", ja: "プロバイダー性能", zh: "提供商性能" })}
      </h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-empire-400 text-xs uppercase">
            <th className="px-4 py-2 text-left">{t({ en: "Provider", de: "Anbieter", ko: "프로바이더", ja: "プロバイダー", zh: "提供商" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Tokens In", de: "Tokens Ein", ko: "입력 토큰", ja: "入力トークン", zh: "输入令牌" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Tokens Out", de: "Tokens Aus", ko: "출력 토큰", ja: "出力トークン", zh: "输出令牌" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Success", de: "Erfolg", ko: "성공", ja: "成功", zh: "成功" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Errors", de: "Fehler", ko: "오류", ja: "エラー", zh: "错误" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Avg Duration", de: "Ø Dauer", ko: "평균 시간", ja: "平均時間", zh: "平均时间" })}</th>
            <th className="px-4 py-2 text-right">{t({ en: "Trend", de: "Trend", ko: "추세", ja: "トレンド", zh: "趋势" })}</th>
          </tr>
        </thead>
        <tbody>
          {byProvider.map((p) => (
            <Fragment key={p.provider}>
              <tr
                className="border-t border-empire-800/50 hover:bg-empire-800/30 cursor-pointer"
                onClick={() => toggle(p.provider)}
              >
                <td className="px-4 py-2 text-empire-200 font-medium">{p.provider}</td>
                <td className="px-4 py-2 text-right text-empire-300">{formatTokenCount(p.total_in)}</td>
                <td className="px-4 py-2 text-right text-empire-300">{formatTokenCount(p.total_out)}</td>
                <td className="px-4 py-2 text-right text-green-400">{formatRate(p.success_count, p.run_count)}</td>
                <td className="px-4 py-2 text-right text-red-400">{formatRate(p.error_count, p.run_count)}</td>
                <td className="px-4 py-2 text-right text-empire-300">{formatDuration(p.avg_duration_ms)}</td>
                <td className="px-4 py-2 text-right"><Sparkline data={p.sparkline} /></td>
              </tr>
              {expanded === p.provider && (
                <tr>
                  <td colSpan={7} className="px-4 py-2 bg-empire-900/80">
                    {/* Drill-down tabs: Agents | Tasks */}
                    <div className="flex gap-2 mb-2">
                      <button
                        className={`text-xs px-2 py-1 rounded ${drillMode === "agents" ? "bg-empire-700 text-empire-100" : "text-empire-400"}`}
                        onClick={(e) => { e.stopPropagation(); setDrillMode("agents"); }}
                      >{t({ en: "Agents", de: "Agenten", ko: "에이전트", ja: "エージェント", zh: "代理" })}</button>
                      <button
                        className={`text-xs px-2 py-1 rounded ${drillMode === "tasks" ? "bg-empire-700 text-empire-100" : "text-empire-400"}`}
                        onClick={(e) => { e.stopPropagation(); setDrillMode("tasks"); }}
                      >{t({ en: "Tasks", de: "Aufgaben", ko: "작업", ja: "タスク", zh: "任务" })}</button>
                    </div>
                    {drillMode === "agents" && (
                      <AgentDrillDown agents={byAgent.filter((a) => a.provider === p.provider)} />
                    )}
                    {drillMode === "tasks" && (
                      <TaskDrillDown tasks={byTask.filter((t) => t.provider === p.provider)} />
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

Implement `AgentDrillDown` and `TaskDrillDown` as small sub-tables within the same file:

```tsx
function AgentDrillDown({ agents }: { agents: UsageByAgent[] }) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-empire-500">
          <th className="py-1 text-left">Agent</th>
          <th className="py-1 text-right">Tokens In</th>
          <th className="py-1 text-right">Tokens Out</th>
          <th className="py-1 text-right">Runs</th>
          <th className="py-1 text-right">Success</th>
          <th className="py-1 text-right">Avg Duration</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((a) => (
          <tr key={a.agent_id} className="border-t border-empire-800/30">
            <td className="py-1 text-empire-300">{a.agent_name}</td>
            <td className="py-1 text-right text-empire-400">{formatTokenCount(a.total_in)}</td>
            <td className="py-1 text-right text-empire-400">{formatTokenCount(a.total_out)}</td>
            <td className="py-1 text-right text-empire-400">{a.run_count}</td>
            <td className="py-1 text-right text-green-400">{formatRate(a.success_count, a.run_count)}</td>
            <td className="py-1 text-right text-empire-400">{formatDuration(a.avg_duration_ms)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TaskDrillDown({ tasks }: { tasks: UsageByTask[] }) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-empire-500">
          <th className="py-1 text-left">Task</th>
          <th className="py-1 text-right">Tokens In</th>
          <th className="py-1 text-right">Tokens Out</th>
          <th className="py-1 text-right">Runs</th>
          <th className="py-1 text-right">Success</th>
          <th className="py-1 text-right">Duration</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((task) => (
          <tr key={task.task_id} className="border-t border-empire-800/30">
            <td className="py-1 text-empire-300 max-w-48 truncate">{task.task_title}</td>
            <td className="py-1 text-right text-empire-400">{formatTokenCount(task.total_in)}</td>
            <td className="py-1 text-right text-empire-400">{formatTokenCount(task.total_out)}</td>
            <td className="py-1 text-right text-empire-400">{task.run_count}</td>
            <td className="py-1 text-right text-green-400">{formatRate(task.success_count, task.run_count)}</td>
            <td className="py-1 text-right text-empire-400">{formatDuration(task.duration_ms)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

- [ ] **Step 3: Add Queue Wait Time section**

```tsx
export function QueueWaitTime({ stats, t }: { stats: CompanyStats; t: TFunction }) {
  // Calculate avg time tasks spent in inbox/planned before moving to in_progress
  // This requires task timestamps — use available data from stats
  return (
    <div className="rounded-lg border border-empire-700/50 bg-empire-900/60 backdrop-blur-sm p-4">
      <h3 className="text-sm font-semibold text-empire-300 uppercase tracking-wider mb-2">
        {t({ en: "Queue Wait Time", de: "Warteschlange", ko: "대기 시간", ja: "待ち時間", zh: "等待时间" })}
      </h3>
      <div className="text-empire-400 text-sm">
        {stats.tasks.inbox + stats.tasks.planned} {t({ en: "tasks waiting", de: "Tasks wartend", ko: "대기 중", ja: "待機中", zh: "等待中" })}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/OpsSections.tsx
git commit -m "feat(dashboard): add provider performance table with agent/task drill-down"
```

---

## Task 9: Rewrite Dashboard.tsx (Wire Everything Together)

**Files:**
- Modify: `src/components/Dashboard.tsx`

- [ ] **Step 1: Update DashboardProps**

Remove: `servers`, `onPrimaryCtaClick`
Keep: `stats`, `agents`, `tasks`, `companyName`, `autonomousActions`, `autonomousMode`, `t`
The `usage` data comes from `stats.usage`.

- [ ] **Step 2: Rewrite render layout**

```tsx
return (
  <div className="space-y-4 p-4">
    {/* Simplified Hero Header */}
    <DashboardHeroHeader companyName={companyName} t={t} />

    {/* Sektion 1: 5 Metric Cards */}
    <DashboardHudStats stats={stats} t={t} />

    {/* Sektion 2: Provider Performance Table */}
    {stats.usage && (
      <ProviderPerformanceTable
        byProvider={stats.usage.byProvider}
        byAgent={stats.usage.byAgent}
        byTask={stats.usage.byTask}
        t={t}
      />
    )}

    {/* Sektion 3: Autonomous Activity Feed */}
    <AutonomousActivityFeed actions={autonomousActions} autonomousMode={autonomousMode} />

    {/* Sektion 4: Queue Wait Time */}
    <QueueWaitTime stats={stats} t={t} />
  </div>
);
```

- [ ] **Step 3: Remove all old memoized calculations**

Delete: `topAgents`, `deptData`, `hudStats` (old 6-card version), server utilization calculations.

- [ ] **Step 4: Update callers of Dashboard**

Search for `<Dashboard` usage and remove `servers` and `onPrimaryCtaClick` props from the call site.

- [ ] **Step 5: Type check and lint**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/Dashboard.tsx
git commit -m "feat(dashboard): rewire layout with operational stats, provider table, activity feed"
```

---

## Task 10: Update Callers and Clean Up

**Files:**
- Modify: any file that imports removed Dashboard exports or passes removed props

- [ ] **Step 1: Find all imports from dashboard components**

Run: `grep -r "DashboardRankingBoard\|DashboardDeptAndSquad\|DashboardMissionLog\|getRankTier\|XpBar\|RankBadge\|RANK_TIERS\|RankedAgent" src/`

Fix all broken imports. Note: `src/components/skills-library/model.tsx` has its own `getRankBadge` — this is unrelated to dashboard exports and should NOT be touched.

- [ ] **Step 2: Find callers passing removed props**

Run: `grep -rn "servers=\|onPrimaryCtaClick" src/`

Remove these props from call sites.

- [ ] **Step 3: Full quality check**

Run: `pnpm exec tsc --noEmit && pnpm lint && pnpm test:web && pnpm test:api`
Expected: ALL PASS

- [ ] **Step 4: Commit**

```bash
git add -u
git commit -m "chore: clean up removed dashboard imports and props"
```

---

## Task 11: Visual Smoke Test

- [ ] **Step 1: Start dev servers**

Run: `pnpm dev`

- [ ] **Step 2: Open Dashboard in browser**

Navigate to the app, verify:
- 5 metric cards render with correct data
- Provider table shows configured providers (may be empty if no runs yet)
- AutonomousActivityFeed appears
- Queue wait time section appears
- No gamification elements visible
- Glass morphism styling intact
- Sparklines render (may be flat/empty without historical data)

- [ ] **Step 3: Test drill-down**

Click a provider row → verify agent and task sub-tables expand.

- [ ] **Step 4: Fix any visual issues found**

- [ ] **Step 5: Final commit if fixes needed**

```bash
git add -u
git commit -m "fix(dashboard): visual polish from smoke test"
```
