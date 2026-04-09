import { useRef, useEffect } from "react";
import type { AutonomousActionEvent } from "../types";

interface AutonomousActivityFeedProps {
  actions: AutonomousActionEvent[];
  autonomousMode: boolean;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function actionIcon(action: string): string {
  switch (action) {
    case "task_scheduled":
      return "\u25B6"; // play
    case "task_chained":
      return "\u26A1"; // lightning
    case "ceo_decision":
      return "\u2605"; // star
    case "scheduler_skip":
      return "\u23F8"; // pause
    case "scheduled_task_fired":
      return "\u23F0"; // alarm clock
    default:
      return "\u2022"; // bullet
  }
}

function actionColor(action: string): string {
  switch (action) {
    case "task_scheduled":
    case "task_chained":
      return "var(--th-accent, #22c55e)";
    case "ceo_decision":
      return "var(--th-accent-secondary, #3b82f6)";
    case "scheduler_skip":
      return "var(--th-text-tertiary, #6b7280)";
    case "scheduled_task_fired":
      return "var(--th-accent, #22c55e)";
    default:
      return "var(--th-text-secondary)";
  }
}

export default function AutonomousActivityFeed({ actions, autonomousMode }: AutonomousActivityFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [actions.length]);

  return (
    <div
      className="rounded-xl p-4 space-y-3"
      style={{ background: "var(--th-card-bg)", border: "1px solid var(--th-card-border)" }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wider" style={{ color: "var(--th-text-primary)" }}>
          Autonomous Activity
        </h3>
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{
              background: autonomousMode ? "#22c55e" : "var(--th-text-tertiary)",
              boxShadow: autonomousMode ? "0 0 6px #22c55e80" : "none",
            }}
          />
          <span className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
            {autonomousMode ? "Active" : "Off"}
          </span>
        </div>
      </div>

      <div ref={scrollRef} className="overflow-y-auto space-y-1.5" style={{ maxHeight: 240, minHeight: 60 }}>
        {actions.length === 0 ? (
          <p className="text-xs italic" style={{ color: "var(--th-text-tertiary)" }}>
            No autonomous actions yet.
          </p>
        ) : (
          actions.map((a, i) => (
            <div
              key={`${a.timestamp}-${i}`}
              className="flex items-start gap-2 text-xs leading-relaxed"
              style={{ color: "var(--th-text-secondary)" }}
            >
              <span style={{ color: actionColor(a.action), flexShrink: 0 }}>{actionIcon(a.action)}</span>
              <span className="flex-1 break-words">{a.reason}</span>
              <span className="whitespace-nowrap" style={{ color: "var(--th-text-tertiary)", flexShrink: 0 }}>
                {formatTime(a.timestamp)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
