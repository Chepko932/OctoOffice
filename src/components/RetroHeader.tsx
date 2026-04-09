import { useEffect, useState } from "react";
import type { UiLanguage } from "../i18n";
import type { WorkflowPackKey } from "../types";

type OfficePackOption = {
  key: WorkflowPackKey;
  label: string;
  summary: string;
  slug: string;
  accent: number;
};

interface RetroHeaderProps {
  language: UiLanguage;
  languageLabel: string;
  tasksPrimaryLabel: string;
  decisionLabel: string;
  decisionInboxLoading: boolean;
  decisionInboxCount: number;
  agentStatusLabel: string;
  reportLabel: string;
  roomManagerLabel: string;
  announcementLabel: string;
  officePackControl?: {
    label: string;
    value: WorkflowPackKey;
    options: OfficePackOption[];
    onChange: (packKey: WorkflowPackKey) => void;
  } | null;
  theme: "light" | "dark";
  onLanguageChange: (language: UiLanguage) => void;
  onOpenTasks: () => void;
  onOpenDecisionInbox: () => void;
  onOpenAgentStatus: () => void;
  onOpenReportHistory: () => void;
  onOpenRoomManager: () => void;
  onOpenAnnouncement: () => void;
  onToggleTheme: () => void;
}

export default function RetroHeader({
  language,
  languageLabel,
  tasksPrimaryLabel,
  decisionLabel,
  decisionInboxLoading,
  decisionInboxCount,
  agentStatusLabel,
  reportLabel,
  roomManagerLabel,
  announcementLabel,
  officePackControl,
  theme,
  onLanguageChange,
  onOpenTasks,
  onOpenDecisionInbox,
  onOpenAgentStatus,
  onOpenReportHistory,
  onOpenRoomManager,
  onOpenAnnouncement,
  onToggleTheme,
}: RetroHeaderProps) {
  const [time, setTime] = useState(new Date());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  };

  const ghostBtn =
    "inline-flex items-center justify-center rounded-full border-0 bg-transparent transition-colors duration-150" +
    " text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]";

  const ghostBtnSize: React.CSSProperties = {
    width: "32px",
    height: "32px",
    padding: 0,
    fontSize: "16px",
    lineHeight: 1,
    cursor: "pointer",
    outline: "none",
  };

  return (
    <header
      className="flex items-center px-4 shrink-0 z-20 relative"
      style={{
        height: "44px",
        background: "transparent",
      }}
    >
      {/* Subtle gradient line at the bottom */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "1px",
          background: "linear-gradient(90deg, transparent, rgba(52,211,153,0.15), transparent)",
          pointerEvents: "none",
        }}
      />

      {/* Left spacer — creates floating-right effect */}
      <div className="flex-1" />

      {/* Right-aligned controls */}
      <div className="flex items-center gap-1">
        {/* Tasks */}
        <button
          type="button"
          onClick={onOpenTasks}
          className={ghostBtn}
          style={ghostBtnSize}
          aria-label={tasksPrimaryLabel}
          title={tasksPrimaryLabel}
        >
          &#x1F4CB;
        </button>

        {/* Decision Inbox */}
        <div className="relative inline-flex">
          <button
            type="button"
            onClick={onOpenDecisionInbox}
            disabled={decisionInboxLoading}
            className={`${ghostBtn} disabled:cursor-wait disabled:opacity-60`}
            style={ghostBtnSize}
            aria-label={decisionLabel}
            title={decisionLabel}
          >
            {decisionInboxLoading ? "\u23F3" : "\u{1F9ED}"}
          </button>
          {decisionInboxCount > 0 && (
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                top: "5px",
                right: "5px",
                width: "5px",
                height: "5px",
                borderRadius: "50%",
                background: "var(--accent)",
                pointerEvents: "none",
              }}
            />
          )}
        </div>

        {/* Announcement */}
        <button
          type="button"
          onClick={onOpenAnnouncement}
          className={ghostBtn}
          style={ghostBtnSize}
          aria-label={announcementLabel}
          title={announcementLabel}
        >
          &#x1F4E2;
        </button>

        {/* Office Pack selector — desktop only */}
        {officePackControl && (
          <select
            value={officePackControl.value}
            onChange={(e) => officePackControl.onChange(e.target.value as WorkflowPackKey)}
            className="hidden xl:block"
            style={{
              height: "32px",
              fontSize: "12px",
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--text-muted)",
              cursor: "pointer",
              paddingRight: "4px",
              paddingLeft: "4px",
            }}
            aria-label={officePackControl.label}
            title={officePackControl.label}
          >
            {officePackControl.options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.slug} · {option.label}
              </option>
            ))}
          </select>
        )}

        {/* More actions */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className={ghostBtn}
            style={{ ...ghostBtnSize, fontSize: "18px", letterSpacing: "1px" }}
            aria-label="More actions"
            title="More actions"
          >
            &#x22EF;
          </button>
          {menuOpen && (
            <>
              <button className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-label="Close menu" />
              <div
                className="absolute right-0 top-full z-50 mt-1 min-w-[200px] py-1.5"
                style={{
                  background: "var(--bg-surface-solid)",
                  backdropFilter: "blur(20px)",
                  WebkitBackdropFilter: "blur(20px)",
                  border: "1px solid var(--border)",
                  borderRadius: "12px",
                  boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenTasks();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                  style={{ color: "var(--text-primary)" }}
                >
                  &#x1F4CB; {tasksPrimaryLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAgentStatus();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                  style={{ color: "var(--text-primary)" }}
                >
                  &#x1F6E0; {agentStatusLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenReportHistory();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                  style={{ color: "var(--text-primary)" }}
                >
                  &#x1F4C4; {reportLabel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenRoomManager();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                  style={{ color: "var(--text-primary)" }}
                >
                  &#x1F3E0; {roomManagerLabel}
                </button>
                {officePackControl && (
                  <div className="px-3.5 py-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <label
                      className="mb-1 block text-[10px]"
                      style={{ color: "var(--text-muted)", letterSpacing: "0.08em" }}
                    >
                      {officePackControl.label}
                    </label>
                    <select
                      value={officePackControl.value}
                      onChange={(e) => officePackControl.onChange(e.target.value as WorkflowPackKey)}
                      className="w-full"
                      style={{
                        height: "28px",
                        fontSize: "11px",
                        borderRadius: "6px",
                        background: "var(--border)",
                        border: "1px solid var(--bg-glow)",
                        color: "var(--text-primary)",
                        padding: "0 6px",
                        outline: "none",
                      }}
                      aria-label={officePackControl.label}
                    >
                      {officePackControl.options.map((option) => (
                        <option key={option.key} value={option.key}>
                          {option.slug} · {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onToggleTheme();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                  style={{ color: "var(--text-primary)", borderTop: "1px solid var(--border)" }}
                >
                  {theme === "dark" ? "\u2600 Light Mode" : "\uD83C\uDF19 Dark Mode"}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className={ghostBtn}
          style={ghostBtnSize}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? "\u2600\uFE0F" : "\uD83C\uDF19"}
        </button>

        {/* Language selector — ghost dropdown */}
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as UiLanguage)}
          className="hidden md:block"
          style={{
            height: "32px",
            fontSize: "12px",
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-muted)",
            cursor: "pointer",
            paddingRight: "4px",
            paddingLeft: "4px",
          }}
          aria-label={languageLabel}
          title={languageLabel}
        >
          <option value="ko">KO</option>
          <option value="en">EN</option>
          <option value="ja">JA</option>
          <option value="zh">ZH</option>
          <option value="de">DE</option>
        </select>

        {/* Time */}
        <span
          className="font-mono pl-1"
          style={{
            color: "var(--text-primary)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {formatTime(time)}
        </span>
      </div>
    </header>
  );
}
