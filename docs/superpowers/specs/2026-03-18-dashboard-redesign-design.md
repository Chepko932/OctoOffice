# Dashboard Redesign — Operatives Stats-Dashboard

**Date:** 2026-03-18
**Status:** Approved (revised after spec review)

## Goal

Replace the current gamified Dashboard (XP rankings, podium, squad visualization, mission log) with a clean, operations-focused stats dashboard. Primary focus: token usage per provider, performance metrics per provider and agent.

## What Gets Removed

- XP, Ranking, Podium (DashboardRankingBoard)
- Squad visualization
- Mission Log (DashboardMissionLog)
- Department Workload Donut (DashboardDeptAndSquad)
- All gamification elements
- Hero Header CTA ("Start Mission" button)
- Server utilization HUD stat

## What Gets Kept

- Agent status counts (working/idle/offline)
- Active task counts
- Completion rate
- AutonomousActivityFeed (re-integrated as Sektion 4)
- Simplified Hero Header (company name, time, date — no CTA)

## Design

### Layout

Single scrollable flat dashboard, no sub-tabs. Four sections stacked vertically.

### Sektion 1: Operativer Überblick

5 compact metric cards in a responsive row:

| Card | Content |
|------|---------|
| **Agents** | Working / Idle / Offline counts + small status bar |
| **Tasks** | Active (in_progress) / Queue (inbox+planned) / Done (today) |
| **Completion Rate** | % successfully completed tasks today + sparkline (last 10 data points, daily) |
| **Error Rate** | % cancelled/failed tasks today + sparkline |
| **Avg Task Duration** | Average task completion time today + sparkline |

Sparklines: array of last 10 daily values, newest-last. Rendered as inline SVG `<polyline>`, no external charting library.

### Sektion 2: Token & Performance pro Provider

Table with one row per configured provider (Claude, GPT, Gemini, etc.):

| Column | Description |
|--------|-------------|
| **Provider** | Provider name + icon |
| **Tokens In** | Total input tokens (or "n/a" if provider doesn't report) |
| **Tokens Out** | Total output tokens (or "n/a") |
| **Success Rate** | % successful runs |
| **Error Rate** | % failed runs |
| **Avg Duration** | Average run duration |
| **Sparkline** | Token usage trend (last 10 daily values) |

**Drill-down (expandable rows, no page navigation):**

- **Provider → Agents:** Which agent consumed how many tokens with this provider. Same metrics per agent.
- **Provider → Tasks:** Token usage per task, sortable by consumption.

### Sektion 3: AutonomousActivityFeed

The existing `AutonomousActivityFeed` component, re-integrated into the new layout below the provider table. Shows real-time autonomous agent actions.

### Sektion 4: Queue Wait Time

Display average time tasks spend in inbox/planned before being picked up, broken down by provider. Helps identify bottlenecks.

## Token Usage Data Source

**Strategy: Parse CLI output (best-effort)**

- Parse token counts from CLI provider stdout where available. Known providers that report tokens:
  - **Claude Code:** Reports input/output tokens in JSON output
  - **Codex CLI:** Reports token usage in structured output
  - **Other providers:** May not report tokens — display "n/a" for these
- Token data is tracked globally (not session-scoped)
- The existing `cli_usage_cache` system (aggregate billing data from provider APIs) remains separate and unchanged
- Per-run usage is stored in a new `usage_logs` table

## Backend Changes Required

### New: usage_logs Table

```sql
CREATE TABLE usage_logs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  tokens_in INTEGER,          -- nullable: provider may not report
  tokens_out INTEGER,         -- nullable: provider may not report
  duration_ms INTEGER NOT NULL,
  success INTEGER NOT NULL DEFAULT 1,  -- 0 = failed, 1 = success
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_usage_logs_provider ON usage_logs(provider);
CREATE INDEX idx_usage_logs_agent ON usage_logs(agent_id);
CREATE INDEX idx_usage_logs_created ON usage_logs(created_at);
```

Migration file in `server/modules/bootstrap/schema/`.

### Modified: Stats Endpoint

Extend `/api/stats` (or add `/api/stats/usage`) to include:

- Token usage aggregated by provider (with agent and task drill-down)
- Daily aggregated values for sparklines (last 10 days)
- Per-provider success/error rates and avg duration

Response shape additions:

```typescript
interface UsageByProvider {
  provider: string;
  tokens_in: number | null;
  tokens_out: number | null;
  success_count: number;
  error_count: number;
  avg_duration_ms: number;
  sparkline: (number | null)[];  // last 10 daily token totals
}

interface UsageByAgent {
  agent_id: string;
  agent_name: string;
  provider: string;
  tokens_in: number | null;
  tokens_out: number | null;
  run_count: number;
  success_count: number;
  avg_duration_ms: number;
}

interface UsageByTask {
  task_id: string;
  task_title: string;
  provider: string;
  tokens_in: number | null;
  tokens_out: number | null;
  duration_ms: number;
  success: boolean;
}
```

## Frontend Changes

### Files to Modify

- `src/components/Dashboard.tsx` — rewrite render logic, keep AutonomousActivityFeed integration
- `src/components/dashboard/HeroSections.tsx` — simplify hero header (remove CTA), replace HUD cards with 5 new metric cards, remove ranking board
- `src/components/dashboard/OpsSections.tsx` — remove dept workload, squad, mission log; add provider table
- `src/components/dashboard/model.tsx` — remove rank tiers/gamification utilities, add provider/usage utilities
- `src/types/index.ts` — update CompanyStats interface with usage types

### New Components Needed

- Provider table with expandable drill-down rows (agents, tasks)
- Sparkline component (inline SVG `<polyline>`, no external lib)
- Queue wait time display

### Props Changes

Remove from DashboardProps: `servers`, `onPrimaryCtaClick` (no more CTA button).
Keep: `autonomousActions`, `autonomousMode` (for AutonomousActivityFeed).
Add: usage data props or fetch within Dashboard.

## Styling

- Keep existing empire palette and glass morphism aesthetic
- No gamification visuals (badges, podiums, rank icons)
- Clean, data-dense, scannable
- Responsive card grid for Sektion 1
- All UI labels must use `t()` i18n system (de, en, ko, ja, zh)

## Out of Scope (Future)

- Retry rate tracking (needs retry counting on task level first)
- Session-based usage grouping
- Cost estimation per provider
- Historical data export
