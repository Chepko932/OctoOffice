# LiveTaskView Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a real-time LiveTaskView panel next to the Office Map in MissionControl, showing agent activity timelines and terminal output.

**Architecture:** Five new components under `src/components/live-task-view/`. Data flows from existing WebSocket events (`cli_output`, `subtask_update`) through `useRealtimeSync` → `App.tsx` → `AppMainLayout` → `MissionControl` → `LiveTaskView`. No backend changes needed.

**Tech Stack:** React 19, TypeScript 5.9, CSS custom properties (design tokens), existing WebSocket infrastructure

**Spec:** `docs/superpowers/specs/2026-04-01-live-task-view-design.md`

---

### Task 1: Thread subtasks and streamTailRef through to MissionControl

**Files:**
- Modify: `src/app/AppMainLayout.tsx:69-120` (props interface)
- Modify: `src/app/AppMainLayout.tsx:397-414` (MissionControl render)
- Modify: `src/App.tsx:440-500` (AppMainLayout render)
- Modify: `src/components/mission-control/MissionControl.tsx:10-38` (props interface)

Currently `subtasks` reaches `AppMainLayout` but is NOT passed to `MissionControl`. `subAgentStreamTailRef` stays in `App.tsx` and isn't passed at all. We need to thread both through.

- [ ] **Step 1: Add `subAgentStreamTailRef` to AppMainLayout props**

In `src/app/AppMainLayout.tsx`, add to the `AppMainLayoutProps` interface (after line 81 `subAgents: SubAgent[];`):

```typescript
subAgentStreamTailRef: React.RefObject<Map<string, string>>;
```

Add the import for `React` if not already present (it uses `type ReactNode` from react already, so add `RefObject` or just use `React.RefObject`).

Destructure it in the component function alongside the existing props.

- [ ] **Step 2: Pass `subAgentStreamTailRef` from App.tsx to AppMainLayout**

In `src/App.tsx`, add to the `<AppMainLayout>` JSX (after line 453 `subAgents={subAgents}`):

```typescript
subAgentStreamTailRef={subAgentStreamTailRef}
```

- [ ] **Step 3: Add `subtasks` and `subAgentStreamTailRef` to MissionControlProps**

In `src/components/mission-control/MissionControl.tsx`, add to the `MissionControlProps` interface (after line 16 `activePackKey?`):

```typescript
subtasks: SubTask[];
subAgentStreamTailRef: React.RefObject<Map<string, string>>;
```

Add the `SubTask` import to the existing import from `../../types`:

```typescript
import type { Agent, Department, ServerAllocation, ServerNode, SubTask, Task, WorkflowPackKey } from "../../types";
```

Destructure both new props in the component function.

- [ ] **Step 4: Pass props from AppMainLayout to MissionControl**

In `src/app/AppMainLayout.tsx`, add to the `<MissionControl>` JSX (after the `activePackKey` prop around line 403):

```typescript
subtasks={subtasks}
subAgentStreamTailRef={subAgentStreamTailRef}
```

- [ ] **Step 5: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/App.tsx src/app/AppMainLayout.tsx src/components/mission-control/MissionControl.tsx
git commit -m "feat(live-task-view): thread subtasks and streamTailRef to MissionControl"
```

---

### Task 2: Create AgentTabs component

**Files:**
- Create: `src/components/live-task-view/AgentTabs.tsx`

- [ ] **Step 1: Create the AgentTabs component**

Create `src/components/live-task-view/AgentTabs.tsx`:

```tsx
import type { Agent } from "../../types";

interface AgentTabsProps {
  agents: Agent[];
  activeAgentId: string | null;
  onSelectAgent: (agentId: string) => void;
}

export default function AgentTabs({ agents, activeAgentId, onSelectAgent }: AgentTabsProps) {
  const workingAgents = agents.filter((a) => a.status === "working");

  if (workingAgents.length === 0) return null;

  return (
    <div
      style={{
        display: "flex",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
        overflowX: "auto",
      }}
    >
      {workingAgents.map((agent) => {
        const isActive = agent.id === activeAgentId;
        return (
          <button
            key={agent.id}
            onClick={() => onSelectAgent(agent.id)}
            style={{
              padding: "8px 12px",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 11,
              color: isActive ? "var(--accent)" : "var(--text-muted)",
              background: isActive ? "var(--bg-surface)" : "transparent",
              borderBottom: isActive ? "2px solid var(--accent)" : "2px solid transparent",
              border: "none",
              borderTop: "none",
              borderLeft: "none",
              borderRight: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              whiteSpace: "nowrap",
              transition: "color 0.15s",
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: "var(--accent)",
                display: "inline-block",
                boxShadow: isActive ? "0 0 6px var(--accent-glow)" : "none",
              }}
            />
            {agent.name}
          </button>
        );
      })}
      <div
        style={{
          marginLeft: "auto",
          padding: "8px 12px",
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 9,
          color: "var(--text-muted)",
          display: "flex",
          alignItems: "center",
          letterSpacing: "0.05em",
          opacity: 0.5,
        }}
      >
        LIVE
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/live-task-view/AgentTabs.tsx
git commit -m "feat(live-task-view): add AgentTabs component"
```

---

### Task 3: Create TaskContextBar component

**Files:**
- Create: `src/components/live-task-view/TaskContextBar.tsx`

- [ ] **Step 1: Create the TaskContextBar component**

Create `src/components/live-task-view/TaskContextBar.tsx`:

```tsx
import type { Task, SubTask } from "../../types";

interface TaskContextBarProps {
  task: Task | null;
  subtasks: SubTask[];
}

export default function TaskContextBar({ task, subtasks }: TaskContextBarProps) {
  if (!task) return null;

  const taskSubtasks = subtasks.filter((s) => s.task_id === task.id);
  const doneCount = taskSubtasks.filter((s) => s.status === "done").length;
  const totalCount = task.subtask_total ?? taskSubtasks.length;
  const progress = totalCount > 0 ? (doneCount / totalCount) * 100 : 0;

  // Extract pack phase from workflow_meta_json if available
  let phaseLabel: string | null = null;
  if (task.workflow_meta_json) {
    try {
      const meta = JSON.parse(task.workflow_meta_json);
      phaseLabel = meta.current_phase_label ?? meta.current_phase ?? null;
    } catch {
      // ignore parse errors
    }
  }

  return (
    <div
      style={{
        padding: "8px 12px",
        background: "var(--bg-elevated)",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 11,
          color: "var(--text-primary)",
          marginBottom: 2,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {task.title}
      </div>
      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 9,
          color: "var(--text-muted)",
          display: "flex",
          gap: 8,
        }}
      >
        {phaseLabel && <span>{phaseLabel}</span>}
        {totalCount > 0 && (
          <span>
            Subtask {doneCount}/{totalCount}
          </span>
        )}
      </div>
      {totalCount > 0 && (
        <div
          style={{
            marginTop: 6,
            height: 3,
            background: "var(--bg-surface)",
            borderRadius: 2,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: "100%",
              background: "linear-gradient(90deg, var(--accent), #10b981)",
              borderRadius: 2,
              transition: "width 0.3s ease",
            }}
          />
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/live-task-view/TaskContextBar.tsx
git commit -m "feat(live-task-view): add TaskContextBar component"
```

---

### Task 4: Create ActivityTimeline component

**Files:**
- Create: `src/components/live-task-view/ActivityTimeline.tsx`

This is the most complex component. It combines subtask events from `subtask_update` with parsed CLI output events.

- [ ] **Step 1: Create the ActivityTimeline component**

Create `src/components/live-task-view/ActivityTimeline.tsx`:

```tsx
import { useState, useMemo } from "react";
import type { SubTask } from "../../types";

interface TimelineEvent {
  id: string;
  type: "subtask" | "file" | "tool" | "test_pass" | "test_fail" | "command" | "commit";
  label: string;
  timestamp: number;
  isActive?: boolean;
}

const EVENT_STYLES: Record<TimelineEvent["type"], { color: string; icon: string }> = {
  subtask: { color: "#34d399", icon: "●" },
  file: { color: "#3b82f6", icon: "◆" },
  tool: { color: "#8b5cf6", icon: "◇" },
  test_pass: { color: "#34d399", icon: "✓" },
  test_fail: { color: "#ef4444", icon: "✗" },
  command: { color: "#eab308", icon: "▸" },
  commit: { color: "#34d399", icon: "◆" },
};

/** Parse raw CLI output into structured timeline events */
function parseCliEvents(streamTail: string): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const lines = streamTail.split("\n");
  const now = Date.now();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // File created/written
    const fileWrite = line.match(/(?:Write|Created?)\s+(?:file:?\s*)?(.+)/i);
    if (fileWrite) {
      events.push({ id: `cli-file-${i}`, type: "file", label: fileWrite[1].trim(), timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // File edited
    const fileEdit = line.match(/Edit\s+(?:file:?\s*)?(.+)/i);
    if (fileEdit) {
      events.push({ id: `cli-edit-${i}`, type: "file", label: `${fileEdit[1].trim()} (edited)`, timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // Test pass
    if (/[✓✔]|PASS|passed/i.test(line) && !/FAIL/i.test(line)) {
      const short = line.length > 60 ? line.slice(0, 57) + "..." : line;
      events.push({ id: `cli-pass-${i}`, type: "test_pass", label: short, timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // Test fail
    if (/[✗✘]|FAIL|failed/i.test(line)) {
      const short = line.length > 60 ? line.slice(0, 57) + "..." : line;
      events.push({ id: `cli-fail-${i}`, type: "test_fail", label: short, timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // Tool call
    if (/web_search|WebSearch|fetch\(|curl /i.test(line)) {
      const short = line.length > 60 ? line.slice(0, 57) + "..." : line;
      events.push({ id: `cli-tool-${i}`, type: "tool", label: short, timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // Git commit
    if (/commit(?:ted)?\s/i.test(line) && /[a-f0-9]{7}/i.test(line)) {
      const short = line.length > 60 ? line.slice(0, 57) + "..." : line;
      events.push({ id: `cli-commit-${i}`, type: "commit", label: short, timestamp: now - (lines.length - i) * 100 });
      continue;
    }

    // Command execution
    if (/^\$\s+/.test(line) || /^Running:?\s+/i.test(line)) {
      const cmd = line.replace(/^\$\s+/, "").replace(/^Running:?\s+/i, "");
      events.push({ id: `cli-cmd-${i}`, type: "command", label: cmd, timestamp: now - (lines.length - i) * 100 });
      continue;
    }
  }

  return events;
}

function formatRelativeTime(timestamp: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diff < 5) return "jetzt";
  if (diff < 60) return `vor ${diff}s`;
  if (diff < 3600) return `vor ${Math.floor(diff / 60)}m`;
  return `vor ${Math.floor(diff / 3600)}h`;
}

interface ActivityTimelineProps {
  subtasks: SubTask[];
  taskId: string | null;
  streamTail: string;
}

export default function ActivityTimeline({ subtasks, taskId, streamTail }: ActivityTimelineProps) {
  const [expanded, setExpanded] = useState(false);

  const subtaskEvents: TimelineEvent[] = useMemo(() => {
    return subtasks
      .filter((s) => s.task_id === taskId)
      .map((s) => ({
        id: `st-${s.id}`,
        type: "subtask" as const,
        label: `${s.title}${s.status === "done" ? " ✓" : s.status === "in_progress" ? "" : ` (${s.status})`}`,
        timestamp: s.completed_at ?? s.created_at,
        isActive: s.status === "in_progress",
      }));
  }, [subtasks, taskId]);

  const cliEvents = useMemo(() => parseCliEvents(streamTail), [streamTail]);

  // Compact: only subtask events + last active. Expanded: all events merged.
  const displayEvents = useMemo(() => {
    if (expanded) {
      return [...subtaskEvents, ...cliEvents].sort((a, b) => a.timestamp - b.timestamp);
    }
    // Compact: subtask events only, max 8
    return subtaskEvents.slice(-8);
  }, [expanded, subtaskEvents, cliEvents]);

  const hiddenCount = expanded ? 0 : cliEvents.length;

  return (
    <div
      style={{
        flex: 1,
        padding: "10px 12px",
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        gap: 4,
        minHeight: 0,
      }}
    >
      <div
        style={{
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 9,
          color: "var(--text-muted)",
          letterSpacing: "0.08em",
          marginBottom: 4,
          flexShrink: 0,
        }}
      >
        ACTIVITY
      </div>

      {displayEvents.length === 0 && (
        <div
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 10,
            color: "var(--text-muted)",
            opacity: 0.5,
            padding: "16px 0",
            textAlign: "center",
          }}
        >
          Waiting for output...
        </div>
      )}

      {displayEvents.map((event) => {
        const style = EVENT_STYLES[event.type];
        return (
          <div key={event.id} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div
              style={{
                width: 16,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                flexShrink: 0,
                paddingTop: 2,
              }}
            >
              <span
                style={{
                  color: style.color,
                  fontSize: 10,
                  lineHeight: 1,
                  ...(event.isActive ? { textShadow: `0 0 6px ${style.color}66` } : {}),
                }}
              >
                {style.icon}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: 10,
                  color: event.isActive ? "var(--accent)" : "var(--text-secondary)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {event.label}
              </div>
            </div>
            <div
              style={{
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 9,
                color: "var(--text-muted)",
                opacity: 0.5,
                flexShrink: 0,
                whiteSpace: "nowrap",
              }}
            >
              {formatRelativeTime(event.timestamp)}
            </div>
          </div>
        );
      })}

      {hiddenCount > 0 && (
        <button
          onClick={() => setExpanded(true)}
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 9,
            color: "var(--text-muted)",
            background: "var(--bg-surface)",
            border: "1px solid var(--border)",
            borderRadius: 4,
            padding: "4px 8px",
            cursor: "pointer",
            textAlign: "center",
            marginTop: 4,
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-surface-hover)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-surface)";
          }}
        >
          ▸ {hiddenCount} weitere Details anzeigen
        </button>
      )}

      {expanded && cliEvents.length > 0 && (
        <button
          onClick={() => setExpanded(false)}
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 9,
            color: "var(--text-muted)",
            background: "none",
            border: "none",
            cursor: "pointer",
            textAlign: "center",
            padding: "2px 0",
          }}
        >
          ▾ Kompakt anzeigen
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/live-task-view/ActivityTimeline.tsx
git commit -m "feat(live-task-view): add ActivityTimeline with CLI output parser"
```

---

### Task 5: Create TerminalPanel component

**Files:**
- Create: `src/components/live-task-view/TerminalPanel.tsx`

- [ ] **Step 1: Create the TerminalPanel component**

Create `src/components/live-task-view/TerminalPanel.tsx`:

```tsx
import { useEffect, useRef, useState } from "react";

interface TerminalPanelProps {
  streamTail: string;
}

export default function TerminalPanel({ streamTail }: TerminalPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new output
  useEffect(() => {
    if (!collapsed && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [streamTail, collapsed]);

  return (
    <div
      style={{
        borderTop: "1px solid var(--border)",
        background: "var(--bg-base)",
        flexShrink: 0,
      }}
    >
      <button
        onClick={() => setCollapsed((c) => !c)}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          width: "100%",
          padding: "6px 12px",
          cursor: "pointer",
          background: "none",
          border: "none",
          color: "var(--text-muted)",
        }}
      >
        <span
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 9,
            letterSpacing: "0.08em",
          }}
        >
          TERMINAL OUTPUT
        </span>
        <span style={{ fontSize: 10 }}>{collapsed ? "▸" : "▾"}</span>
      </button>

      {!collapsed && (
        <div
          ref={scrollRef}
          style={{
            padding: "0 12px 10px",
            maxHeight: 120,
            overflowY: "auto",
          }}
        >
          <pre
            style={{
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 10,
              lineHeight: 1.6,
              color: "#4ade80",
              background: "var(--bg-surface)",
              padding: 8,
              borderRadius: 4,
              margin: 0,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {streamTail || "No output yet..."}
          </pre>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/live-task-view/TerminalPanel.tsx
git commit -m "feat(live-task-view): add collapsible TerminalPanel component"
```

---

### Task 6: Create LiveTaskView container component

**Files:**
- Create: `src/components/live-task-view/LiveTaskView.tsx`

This is the main container that composes AgentTabs, TaskContextBar, ActivityTimeline, and TerminalPanel.

- [ ] **Step 1: Create the LiveTaskView component**

Create `src/components/live-task-view/LiveTaskView.tsx`:

```tsx
import { useState, useMemo } from "react";
import type { Agent, SubTask, Task } from "../../types";
import AgentTabs from "./AgentTabs";
import TaskContextBar from "./TaskContextBar";
import ActivityTimeline from "./ActivityTimeline";
import TerminalPanel from "./TerminalPanel";

interface LiveTaskViewProps {
  agents: Agent[];
  tasks: Task[];
  subtasks: SubTask[];
  subAgentStreamTailRef: React.RefObject<Map<string, string>>;
}

export default function LiveTaskView({ agents, tasks, subtasks, subAgentStreamTailRef }: LiveTaskViewProps) {
  const workingAgents = useMemo(() => agents.filter((a) => a.status === "working"), [agents]);

  // Auto-select first working agent if none selected
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const activeAgentId = useMemo(() => {
    if (selectedAgentId && workingAgents.some((a) => a.id === selectedAgentId)) {
      return selectedAgentId;
    }
    return workingAgents[0]?.id ?? null;
  }, [selectedAgentId, workingAgents]);

  const activeAgent = useMemo(() => agents.find((a) => a.id === activeAgentId) ?? null, [agents, activeAgentId]);

  const activeTask = useMemo(() => {
    if (!activeAgent?.current_task_id) return null;
    return tasks.find((t) => t.id === activeAgent.current_task_id) ?? null;
  }, [activeAgent, tasks]);

  const streamTail = useMemo(() => {
    if (!activeTask) return "";
    return subAgentStreamTailRef.current?.get(activeTask.id) ?? "";
  }, [activeTask, subAgentStreamTailRef]);

  // Empty state: no working agents
  if (workingAgents.length === 0) {
    return (
      <div
        style={{
          width: 380,
          flexShrink: 0,
          background: "var(--bg-surface-solid)",
          borderRadius: 8,
          border: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <span
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 10,
            color: "var(--text-muted)",
            opacity: 0.5,
          }}
        >
          No active agents
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        width: 380,
        flexShrink: 0,
        background: "var(--bg-surface-solid)",
        borderRadius: 8,
        border: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <AgentTabs agents={agents} activeAgentId={activeAgentId} onSelectAgent={setSelectedAgentId} />
      <TaskContextBar task={activeTask} subtasks={subtasks} />
      <ActivityTimeline subtasks={subtasks} taskId={activeTask?.id ?? null} streamTail={streamTail} />
      <TerminalPanel streamTail={streamTail} />
    </div>
  );
}
```

- [ ] **Step 2: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/live-task-view/LiveTaskView.tsx
git commit -m "feat(live-task-view): add LiveTaskView container component"
```

---

### Task 7: Integrate LiveTaskView into MissionControl layout

**Files:**
- Modify: `src/components/mission-control/MissionControl.tsx:2,66-164`

This is the layout change: Office Map and LiveTaskView side-by-side in a flex row.

- [ ] **Step 1: Add LiveTaskView import**

In `src/components/mission-control/MissionControl.tsx`, add after line 8 (`import CreateTaskModal`):

```typescript
import LiveTaskView from "../live-task-view/LiveTaskView";
```

- [ ] **Step 2: Change Office View area to flex row with LiveTaskView**

Replace the Office View section (lines 76-164, the `<div>` with `flex: 1, minHeight: 260`) with:

```tsx
{/* Office View + LiveTaskView side by side */}
<div
  style={{
    flex: 1,
    minHeight: 260,
    display: "flex",
    gap: 0,
    flexShrink: 0,
  }}
>
  {/* Office Map — fills remaining space */}
  <div
    style={{
      flex: 1,
      minWidth: 0,
      position: "relative",
      background: "linear-gradient(180deg, var(--bg-elevated) 0%, var(--bg-base) 100%)",
      borderBottom: "1px solid var(--border)",
    }}
  >
    {/* MEDUSA label + live pulse dot */}
    <div
      style={{
        position: "absolute",
        top: 10,
        left: 14,
        zIndex: 2,
        display: "flex",
        alignItems: "center",
        gap: 8,
        pointerEvents: "none",
      }}
    >
      <span
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 8,
          color: "var(--text-secondary)",
          letterSpacing: "0.06em",
          textTransform: "uppercase",
        }}
      >
        OctoOffice
      </span>
      <div
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: "var(--accent)",
          boxShadow: "0 0 8px var(--accent-glow)",
          animation: "pulse 2s infinite",
        }}
      />
    </div>

    {/* Expand button */}
    <button
      onClick={onExpandOffice}
      style={{
        position: "absolute",
        top: 8,
        right: 12,
        zIndex: 2,
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 10,
        color: "var(--text-muted)",
        background: "var(--bg-surface)",
        border: "1px solid var(--border)",
        padding: "5px 12px",
        borderRadius: 6,
        cursor: "pointer",
        transition: "all 0.15s",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-glow)";
        (e.currentTarget as HTMLButtonElement).style.color = "var(--text-primary)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-surface)";
        (e.currentTarget as HTMLButtonElement).style.color = "var(--text-muted)";
      }}
    >
      ↗ Expand
    </button>

    {/* Pixi.js canvas fills the full office area */}
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <RetroOfficeView
        agents={agents}
        departments={departments}
        servers={servers}
        serverAllocations={serverAllocations}
        onSelectAgent={onAgentClick}
        onSelectServer={onSelectServer}
        onSelectDepartment={onSelectDepartment}
      />
    </div>
  </div>

  {/* LiveTaskView — fixed width, hidden on small screens */}
  <div className="hidden lg:flex" style={{ borderBottom: "1px solid var(--border)" }}>
    <LiveTaskView
      agents={agents}
      tasks={tasks}
      subtasks={subtasks}
      subAgentStreamTailRef={subAgentStreamTailRef}
    />
  </div>
</div>
```

- [ ] **Step 3: Verify type check passes**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Visual test — start dev server**

Run: `pnpm dev`

Open the app in browser. Verify:
1. Office Map renders on the left (no dead space between sidebar and map)
2. LiveTaskView appears to the right of the map (380px wide)
3. "No active agents" shows when nothing is running
4. Task Board and MetricsStrip render below at full width
5. On narrow screens (< 1024px), LiveTaskView is hidden

- [ ] **Step 5: Commit**

```bash
git add src/components/mission-control/MissionControl.tsx
git commit -m "feat(live-task-view): integrate LiveTaskView into MissionControl layout"
```

---

### Task 8: Format and lint

**Files:**
- All new and modified files

- [ ] **Step 1: Run Prettier**

Run: `pnpm format`
Expected: Files formatted

- [ ] **Step 2: Run ESLint**

Run: `pnpm lint:fix`
Expected: No errors (or auto-fixed)

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Run build**

Run: `pnpm build`
Expected: Build succeeds

- [ ] **Step 5: Commit any formatting changes**

```bash
git add -u
git commit -m "style: format and lint LiveTaskView components"
```
