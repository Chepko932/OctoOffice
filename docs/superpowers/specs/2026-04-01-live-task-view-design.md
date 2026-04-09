# LiveTaskView — Design Spec

## Summary

A real-time LiveTaskView panel displayed side-by-side with the Office Map in MissionControl. Shows what agents are actively doing on tasks through a structured Activity Timeline (compact by default, expandable) and a collapsible raw Terminal Output panel. Agent switching via tabs.

## Layout Integration

### MissionControl Changes

The top row of the center column changes from a single `RetroOfficeView` block to a flex row with two children:

- **Office Map** (`flex: 1`): Takes available space, naturally pushes left against the Agent Sidebar (eliminates current dead space)
- **LiveTaskView** (`width: 380px`, `flex-shrink: 0`): Fixed-width panel to the right of the map

Below `lg` breakpoint (< 1024px), LiveTaskView is hidden and the map gets full width.

Task Board and MetricsStrip below remain unchanged at full width.

No changes to: RetroOfficeView, AgentSidebarPanel, ChatPanel, MiniKanban, MetricsStrip.

### LiveTaskView Internal Layout (top to bottom)

1. **Agent Tabs** — One tab per working agent, green dot indicator, click to switch
2. **Task Context Bar** — Task name, pack phase, subtask progress (e.g. "2/4"), progress bar
3. **Activity Timeline** — Chronological event list, adaptive detail (compact default, expandable)
4. **Terminal Panel** — Collapsible raw CLI output, monospace, auto-scroll

## Components

All new components in `src/components/live-task-view/`:

| Component | Responsibility |
|---|---|
| `LiveTaskView.tsx` | Container, manages active tab/agent, receives data from MissionControl props |
| `AgentTabs.tsx` | Tab bar with working agents, green dot = working, click switches view |
| `TaskContextBar.tsx` | Task name, pack phase label, subtask progress counter, progress bar |
| `ActivityTimeline.tsx` | Chronological event list with color-coded icons, compact/expanded toggle |
| `TerminalPanel.tsx` | Collapsible raw output from `subAgentStreamTail`, auto-scroll, monospace |

## Data Flow

### No Backend Changes Required

All data sources already exist:

| WebSocket Event | Batch Window | Used By |
|---|---|---|
| `cli_output` | 250ms | TerminalPanel (raw display), ActivityTimeline (parsed events) |
| `subtask_update` | 150ms | ActivityTimeline (subtask start/end), TaskContextBar (progress) |
| `agent_status` | immediate | AgentTabs (which agents are working) |
| `task_update` | immediate | TaskContextBar (task name, phase) |

### State Management

No new stores or hooks. `LiveTaskView` receives props from `MissionControl`:

- `agents: Agent[]` — for tabs (filter to `status === "working"`)
- `subtasks: SubTask[]` — for timeline subtask events and progress counter
- `subAgentStreamTail: Map<string, string>` — for terminal output (already capped at 4000 chars)
- `tasks: Task[]` — for task context bar

All of these are already managed by `useRealtimeSync` in the existing MissionControl flow.

## Activity Timeline

### Event Types

| Event | Color | Icon | Source |
|---|---|---|---|
| Subtask start/end | Green `#34d399` | ● | `subtask_update` WS event |
| File created/edited | Blue `#3b82f6` | ◆ | `cli_output` regex parse |
| Tool call (web_search, etc.) | Purple `#8b5cf6` | ◇ | `cli_output` regex parse |
| Test pass | Green `#34d399` | ✓ | `cli_output` regex parse |
| Test fail | Red `#ef4444` | ✗ | `cli_output` regex parse |
| Git commit | Green `#34d399` | ◆ | `cli_output` regex parse |
| Active action | Yellow `#eab308` | ● (glow) | Last unfinished event |

### CLI Output Parsing (Frontend-side)

Lightweight regex parser in `ActivityTimeline` extracts structured events from raw `cli_output` stream:

| Pattern | Event Type |
|---|---|
| `Created\|Write file:? (.+)` | File created |
| `Edit file:? (.+)` | File edited |
| `Running:? (.+)` / `\$ (.+)` | Command executed |
| `✓\|PASS\|passed` | Test passed |
| `✗\|FAIL\|failed` | Test failed |
| `web_search\|WebSearch\|fetch` | Tool call |
| `commit\|Committed` | Git commit |

Patterns are best-effort and provider-agnostic. Non-matches are silently skipped — the raw output is always visible in the Terminal Panel.

### Adaptive Detail Levels

- **Compact (default):** Only subtask events (from `subtask_update`) + last active event. Max 5-8 visible entries.
- **Expanded ("Show more" toggle):** All parsed CLI events included. Scrollable. Relative timestamps on each entry (e.g. "vor 32s", "jetzt").

## Terminal Panel

- Collapsible via header click (▾/▸ toggle)
- Displays last ~4000 chars from `subAgentStreamTail` for the selected agent's active task
- Monospace font (`JetBrains Mono`), green-on-dark theme matching existing terminal aesthetics
- Auto-scrolls to bottom on new output
- Default state: expanded (collapsed would hide useful context)

## Responsive Behavior

- `>= lg` (1024px+): LiveTaskView visible at 380px, map fills remaining space
- `< lg`: LiveTaskView hidden, map gets full center column width
- Agent Tabs overflow: horizontal scroll if more than ~4 working agents

## Empty States

- **No working agents:** LiveTaskView shows "No active agents" with muted text, no tabs
- **Agent working but no output yet:** Timeline shows "Waiting for output..." with pulsing indicator
- **Terminal collapsed:** Only the header row visible ("TERMINAL OUTPUT ▸")

## Styling

Follows existing design system:

- Background: `#0d0d11` (slightly blue-tinted dark, distinct from map's green-tinted `#0a1a0a`)
- Border: `1px solid #1e1e28`
- Border radius: `8px` (outer), `4px` (inner elements)
- Font: `JetBrains Mono` for terminal, system font for timeline
- Pixel header font: `Press Start 2P` not used here (it's a data panel, not a decorative element)
- Active tab: bottom border `2px solid #34d399`, background `#12121a`
- Consistent with existing AgentSidebarPanel and MiniKanban card styling
