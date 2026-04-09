import { useState } from "react";
import type { Agent, Department } from "../../types";
import { useI18n } from "../../i18n";
import ProjectManagerContent from "../ProjectManagerContent";

interface MobileProjectsViewProps {
  agents: Agent[];
  departments: Department[];
}

type Tab = "projects" | "editor";

/**
 * Mobile-optimised Projects view with two tabs: "Projects" (sidebar list) and "Editor"
 * (detail/create panel). Selecting a project in the list auto-switches to the Editor tab.
 *
 * Implementation strategy: ProjectManagerContent already contains all the state
 * management and renders both the sidebar and content panes. On mobile we overlay
 * a tab bar and use CSS to show only the relevant pane per active tab, rather than
 * duplicating the complex state machine.
 *
 * The component wraps ProjectManagerContent inside a container that clips the visible
 * pane via overflow-hidden. The sidebar (left column, w-[280px]/[330px]) and content
 * (flex-1) are revealed by translating the inner flex row left/right.
 */
export function MobileProjectsView({ agents, departments }: MobileProjectsViewProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<Tab>("projects");

  const tabLabel = (tab: Tab) =>
    tab === "projects"
      ? t({ ko: "프로젝트", en: "Projects", ja: "プロジェクト", zh: "Projects", de: "Projekte" })
      : t({ ko: "편집기", en: "Editor", ja: "エディター", zh: "Editor", de: "Editor" });

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ background: "var(--th-bg-secondary)" }}>
      {/* Tab bar */}
      <div
        className="flex flex-shrink-0 items-center gap-1 px-3 pt-2 pb-0"
        style={{ borderBottom: "1px solid var(--th-border)" }}
      >
        {(["projects", "editor"] as Tab[]).map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className="relative rounded-t-lg px-4 py-2 text-xs font-semibold transition-colors"
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                color: isActive ? "var(--accent)" : "var(--th-text-secondary)",
                background: isActive ? "var(--th-bg-base, var(--bg-base))" : "transparent",
                borderBottom: isActive ? "2px solid var(--accent)" : "2px solid transparent",
              }}
            >
              {tabLabel(tab)}
            </button>
          );
        })}
      </div>

      {/*
       * Content area: renders ProjectManagerContent in embedded mode.
       * We override the internal sidebar/content visibility by injecting
       * CSS classes that force the correct pane to be visible based on
       * the active tab, overriding the component's own md: responsive classes.
       *
       * - "projects" tab: show sidebar (left pane), hide content (right pane)
       * - "editor" tab: hide sidebar (left pane), show content (right pane)
       *
       * We achieve this via a wrapper with data attributes and scoped CSS
       * applied via an inline <style> block that targets the internal structure.
       */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        data-mobile-projects-tab={activeTab}
      >
        {/*
         * Scoped style overrides for the two panes inside ProjectManagerContent.
         * The sidebar has class `w-full md:w-[280px]` and uses `hidden md:block`.
         * The content section uses `hidden md:flex` / `flex`.
         * We override visibility using the data attribute on the parent wrapper.
         */}
        <style>{`
          [data-mobile-projects-tab="projects"] > div > div:first-child {
            display: block !important;
            width: 100% !important;
          }
          [data-mobile-projects-tab="projects"] > div > section {
            display: none !important;
          }
          [data-mobile-projects-tab="editor"] > div > div:first-child {
            display: none !important;
          }
          [data-mobile-projects-tab="editor"] > div > section {
            display: flex !important;
            flex: 1 1 0% !important;
          }
          /* Hide the mobile "← List" back button since we have the tab bar */
          [data-mobile-projects-tab] > div > section > div.md\\:hidden {
            display: none !important;
          }
        `}</style>

        {/*
         * Intercept clicks on the project list to auto-switch to the Editor tab.
         * We use a capture-phase click listener on the sidebar portion only,
         * triggered when the user selects a project item. The sidebar renders
         * buttons with role or data attributes we can detect, but the simplest
         * approach is to listen for any click inside the sidebar while on the
         * "projects" tab and switch to "editor" after a short microtask delay
         * (to let ProjectManagerContent update its selectedProjectId state first).
         */}
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div
          className="h-full"
          onClick={(e) => {
            if (activeTab !== "projects") return;
            // Only switch if the click came from inside the sidebar (first child)
            const wrapper = e.currentTarget;
            const sidebar = wrapper.querySelector<HTMLElement>(":scope > div > div:first-child");
            if (sidebar?.contains(e.target as Node)) {
              // Delay so ProjectManagerContent can update selectedProjectId first
              setTimeout(() => setActiveTab("editor"), 0);
            }
          }}
        >
          <ProjectManagerContent agents={agents} departments={departments} embedded />
        </div>
      </div>
    </div>
  );
}

export default MobileProjectsView;
