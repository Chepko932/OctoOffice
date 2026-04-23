import type { WorkflowPackKey } from "../types";
import type { View } from "./types";
import type { UiLanguage } from "../i18n";

// viewTitle labels arrive with an emoji prefix for the desktop top bar
// (e.g. "⚡ Operations"). On the narrow mobile header those prefixes make the
// title truncate to "OPERAT..." — strip them so truncation only happens when
// genuinely needed.
function stripEmojiPrefix(s: string): string {
  return s.replace(/^[^\p{L}\p{N}]+/u, "").trim();
}

interface MobileHeaderLabels {
  viewTitle: string;
  announcementLabel: string;
  roomManagerLabel: string;
  reportLabel: string;
  tasksPrimaryLabel: string;
  agentStatusLabel: string;
  decisionLabel: string;
}

interface MobileHeaderProps {
  labels: MobileHeaderLabels;
  connected: boolean;
  uiLanguage: string;
  officePackKey: WorkflowPackKey;
  officePackLabel: string;
  officePackOptions: Array<{ key: WorkflowPackKey; label: string; slug: string }>;
  languageLabel: string;
  theme: "light" | "dark";
  decisionInboxLoading: boolean;
  decisionInboxCount: number;
  mobileHeaderMenuOpen: boolean;
  setMobileHeaderMenuOpen: (open: boolean) => void;
  onChangeView: (view: View) => void;
  onChangeOfficeWorkflowPack: (key: WorkflowPackKey) => void;
  onLanguageChange: (lang: UiLanguage) => void;
  onOpenDecisionInbox: () => void;
  onOpenAnnouncement: () => void;
  onOpenAgentStatus: () => void;
  onOpenReportHistory: () => void;
  onOpenRoomManager: () => void;
  toggleTheme: () => void;
  setMobileNavOpen: (open: boolean) => void;
}

export default function MobileHeader({
  labels,
  connected,
  uiLanguage,
  officePackKey,
  officePackLabel,
  officePackOptions,
  languageLabel,
  theme,
  decisionInboxLoading,
  decisionInboxCount,
  mobileHeaderMenuOpen,
  setMobileHeaderMenuOpen,
  onChangeView,
  onChangeOfficeWorkflowPack,
  onLanguageChange,
  onOpenDecisionInbox,
  onOpenAnnouncement,
  onOpenAgentStatus,
  onOpenReportHistory,
  onOpenRoomManager,
  toggleTheme,
  setMobileNavOpen: _setMobileNavOpen,
}: MobileHeaderProps) {
  return (
    <header
      className="sticky top-0 z-30 flex h-14 items-center justify-between px-3 lg:hidden"
      style={{ background: "var(--th-bg-header)", borderBottom: "1px solid var(--th-border)" }}
    >
      <div className="flex h-11 w-11 items-center justify-center">
        <span className="text-sm font-bold" style={{ color: "var(--th-accent)", fontFamily: "'Press Start 2P'" }}>
          M
        </span>
      </div>
      <div className="min-w-0 flex-1 px-2 text-center">
        <p
          className="truncate"
          style={{
            color: "var(--th-text-primary)",
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 10,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {stripEmojiPrefix(labels.viewTitle)}
        </p>
      </div>
      <div
        className="relative inline-flex items-center gap-1.5 text-[10px]"
        style={{ color: "var(--th-text-secondary)" }}
      >
        <button
          type="button"
          onClick={onOpenDecisionInbox}
          disabled={decisionInboxLoading}
          className="inline-flex h-11 w-11 items-center justify-center rounded border border-retro-border bg-retro-dark/40 px-2 text-retro-text disabled:cursor-wait disabled:opacity-60"
          aria-label={labels.decisionLabel}
          title={labels.decisionLabel}
        >
          {decisionInboxLoading ? "\u23F3" : "\uD83E\uDDED"}
          {decisionInboxCount > 0 ? (
            <span className="ml-1 inline-flex min-w-[1rem] items-center justify-center rounded-full border border-retro-yellow px-1 text-[9px] leading-none text-retro-yellow">
              {decisionInboxCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={onOpenAnnouncement}
          className="inline-flex h-11 w-11 items-center justify-center rounded border border-retro-border bg-retro-dark/40 px-2 text-retro-text"
          aria-label={labels.announcementLabel}
          title={labels.announcementLabel}
        >
          {"\uD83D\uDCE2"}
        </button>
        <button
          type="button"
          onClick={() => onChangeView("tasks")}
          className="inline-flex h-11 w-11 items-center justify-center rounded border border-retro-border bg-retro-dark/40 px-2 text-retro-text"
          aria-label={labels.tasksPrimaryLabel}
          title={labels.tasksPrimaryLabel}
        >
          {"\uD83D\uDCCB"}
        </button>
        <select
          value={uiLanguage}
          onChange={(e) => onLanguageChange(e.target.value as UiLanguage)}
          className="hidden h-8 rounded border border-[var(--th-border)] px-1.5 text-xs outline-none sm:block"
          style={{ background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
          aria-label={languageLabel}
        >
          <option value="ko">KO</option>
          <option value="en">EN</option>
          <option value="ja">JA</option>
          <option value="zh">ZH</option>
          <option value="de">DE</option>
        </select>
        <span className={`h-2.5 w-2.5 ${connected ? "bg-retro-green" : "bg-retro-red"}`} />
        <span>{connected ? "LIVE" : "OFF"}</span>
        <button
          type="button"
          onClick={() => setMobileHeaderMenuOpen(!mobileHeaderMenuOpen)}
          className="inline-flex h-11 w-11 items-center justify-center rounded border border-[var(--th-border)] bg-[var(--th-bg-surface)] text-[var(--th-text-secondary)]"
          aria-label="More actions"
        >
          {"\u22EF"}
        </button>
        {mobileHeaderMenuOpen && (
          <>
            <button
              className="fixed inset-0 z-40"
              onClick={() => setMobileHeaderMenuOpen(false)}
              aria-label="Close menu"
            />
            <div
              className="absolute right-0 top-full z-50 mt-1 min-w-[190px] rounded py-1"
              style={{
                background: "var(--th-card-bg)",
                border: "1px solid var(--th-card-border)",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-modal)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  onChangeView("tasks");
                  setMobileHeaderMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--th-bg-surface-hover)]"
                style={{ color: "var(--th-text-primary)" }}
              >
                {"\uD83D\uDCCB"} {labels.tasksPrimaryLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenAgentStatus();
                  setMobileHeaderMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--th-bg-surface-hover)]"
                style={{ color: "var(--th-text-primary)" }}
              >
                {"\uD83D\uDEE0"} {labels.agentStatusLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenReportHistory();
                  setMobileHeaderMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--th-bg-surface-hover)]"
                style={{ color: "var(--th-text-primary)" }}
              >
                {labels.reportLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenRoomManager();
                  setMobileHeaderMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--th-bg-surface-hover)]"
                style={{ color: "var(--th-text-primary)" }}
              >
                {labels.roomManagerLabel}
              </button>
              <div className="px-3 py-2" style={{ borderTop: "1px solid var(--th-border)" }}>
                <label className="mb-1 block text-[10px] font-medium" style={{ color: "var(--th-text-muted)" }}>
                  {officePackLabel}
                </label>
                <select
                  value={officePackKey}
                  onChange={(e) => {
                    onChangeOfficeWorkflowPack(e.target.value as WorkflowPackKey);
                    setMobileHeaderMenuOpen(false);
                  }}
                  className="h-8 w-full rounded border border-[var(--th-border)] px-1.5 text-xs outline-none"
                  style={{ background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
                  aria-label={officePackLabel}
                >
                  {officePackOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.slug} · {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setMobileHeaderMenuOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--th-bg-surface-hover)]"
                style={{ borderTop: "1px solid var(--th-border)", color: "var(--th-text-primary)" }}
              >
                {theme === "dark" ? "\u2600 Light Mode" : "\uD83C\uDF19 Dark Mode"}
              </button>
              <div className="px-3 py-2" style={{ borderTop: "1px solid var(--th-border)" }}>
                <label className="mb-1 block text-[10px] font-medium" style={{ color: "var(--th-text-muted)" }}>
                  {languageLabel}
                </label>
                <select
                  value={uiLanguage}
                  onChange={(e) => {
                    onLanguageChange(e.target.value as UiLanguage);
                    setMobileHeaderMenuOpen(false);
                  }}
                  className="h-8 w-full rounded border border-[var(--th-border)] px-1.5 text-xs outline-none"
                  style={{ background: "var(--th-input-bg)", color: "var(--th-text-primary)" }}
                  aria-label={languageLabel}
                >
                  <option value="ko">KO</option>
                  <option value="en">EN</option>
                  <option value="ja">JA</option>
                  <option value="zh">ZH</option>
                  <option value="de">DE</option>
                </select>
              </div>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
