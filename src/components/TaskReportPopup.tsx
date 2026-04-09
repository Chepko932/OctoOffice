import { useMemo, useState, useEffect } from "react";
import type { Agent, Department } from "../types";
import type { TaskReportDetail, TaskReportDocument, TaskReportTeamSection } from "../api";
import { archiveTaskReport, getTaskReportDetail } from "../api";
import type { UiLanguage } from "../i18n";
import { pickLang } from "../i18n";
import AgentAvatar from "./AgentAvatar";

interface TaskReportPopupProps {
  report: TaskReportDetail;
  agents: Agent[];
  departments: Department[];
  uiLanguage: UiLanguage;
  onClose: () => void;
}

const DOCUMENTS_PER_PAGE = 3;

function fmtTime(ts: number | null | undefined): string {
  if (!ts) return "-";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function elapsed(start: number | null | undefined, end: number | null | undefined): string {
  if (!start || !end) return "-";
  const ms = end - start;
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  return `${(ms / 3_600_000).toFixed(1)}h`;
}

function projectNameFromPath(projectPath: string | null | undefined): string {
  if (!projectPath) return "General";
  const trimmed = projectPath.replace(/[\\/]+$/, "");
  const seg = trimmed.split(/[\\/]/).pop();
  return seg || "General";
}

function statusClass(status: string): string {
  if (status === "done") return "bg-emerald-500/15 text-emerald-300";
  if (status === "review") return "bg-blue-500/15 text-blue-300";
  if (status === "in_progress") return "bg-amber-500/15 text-amber-300";
  return "bg-[var(--th-bg-surface-hover)] text-[var(--th-text-secondary)]";
}

export default function TaskReportPopup({ report, agents, departments, uiLanguage, onClose }: TaskReportPopupProps) {
  const t = (text: { ko: string; en: string; ja?: string; zh?: string; de?: string }) => pickLang(uiLanguage, text);

  const [currentReport, setCurrentReport] = useState<TaskReportDetail>(report);
  const [refreshingArchive, setRefreshingArchive] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("planning");
  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});
  const [documentPages, setDocumentPages] = useState<Record<string, number>>({});

  useEffect(() => {
    setCurrentReport(report);
  }, [report]);

  const rootTaskId = currentReport.project?.root_task_id || currentReport.task.id;
  const teamReports = useMemo(() => currentReport.team_reports ?? [], [currentReport.team_reports]);
  const projectName = currentReport.project?.project_name || projectNameFromPath(currentReport.task.project_path);
  const projectPath = currentReport.project?.project_path || currentReport.task.project_path;
  const planningSummary = currentReport.planning_summary;

  const refreshArchive = async () => {
    if (!rootTaskId || refreshingArchive) return;
    setRefreshingArchive(true);
    try {
      await archiveTaskReport(rootTaskId);
      const refreshed = await getTaskReportDetail(rootTaskId);
      setCurrentReport(refreshed);
    } catch (err) {
      console.error("Failed to refresh planning archive:", err);
    } finally {
      setRefreshingArchive(false);
    }
  };

  useEffect(() => {
    setActiveTab("planning");
    setExpandedDocs({});
    setDocumentPages({});
  }, [currentReport.task.id, currentReport.requested_task_id, teamReports.length]);

  const taskAgent = agents.find((a) => a.id === currentReport.task.assigned_agent_id);
  const departmentById = useMemo(() => {
    const map = new Map<string, Department>();
    for (const department of departments) {
      map.set(department.id, department);
    }
    return map;
  }, [departments]);
  const taskDeptFromMap = currentReport.task.department_id
    ? departmentById.get(currentReport.task.department_id)
    : undefined;
  const taskAgentName =
    uiLanguage === "ko"
      ? currentReport.task.agent_name_ko || currentReport.task.agent_name
      : currentReport.task.agent_name;
  const taskDeptName =
    uiLanguage === "ko"
      ? taskDeptFromMap?.name_ko || currentReport.task.dept_name_ko || currentReport.task.dept_name
      : taskDeptFromMap?.name || currentReport.task.dept_name || currentReport.task.dept_name_ko;

  const selectedTeam = useMemo(() => {
    if (activeTab === "planning") return null;
    return teamReports.find((team) => team.id === activeTab || team.task_id === activeTab) ?? null;
  }, [activeTab, teamReports]);

  const planningDocs = planningSummary?.documents ?? [];

  const toggleDoc = (docId: string) => {
    setExpandedDocs((prev) => {
      const current = prev[docId] !== false;
      return { ...prev, [docId]: !current };
    });
  };

  const renderDocuments = (documents: TaskReportDocument[], scopeKey: string) => {
    if (!documents.length) {
      return (
        <p className="text-xs" style={{ color: "var(--th-text-muted)" }}>
          {t({
            ko: "문서가 없습니다",
            en: "No documents",
            ja: "ドキュメントなし",
            zh: "No documents",
            de: "Keine Dokumente",
          })}
        </p>
      );
    }

    const totalPages = Math.max(1, Math.ceil(documents.length / DOCUMENTS_PER_PAGE));
    const rawPage = documentPages[scopeKey] ?? 1;
    const currentPage = Math.min(Math.max(rawPage, 1), totalPages);
    const start = (currentPage - 1) * DOCUMENTS_PER_PAGE;
    const visibleDocs = documents.slice(start, start + DOCUMENTS_PER_PAGE);

    return (
      <div className="space-y-2">
        {visibleDocs.map((doc) => {
          const isExpanded = expandedDocs[doc.id] !== false;
          return (
            <div
              key={doc.id}
              className="rounded-lg border p-3"
              style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold" style={{ color: "var(--th-text-primary)" }}>
                    {doc.title}
                  </p>
                  <p className="truncate text-[11px]" style={{ color: "var(--th-text-muted)" }}>
                    {doc.source}
                    {doc.path ? ` · ${doc.path}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => toggleDoc(doc.id)}
                  className="rounded-md border px-2 py-1 text-[11px]"
                  style={{ borderColor: "var(--th-border-strong)", color: "var(--th-text-secondary)" }}
                >
                  {isExpanded
                    ? t({ ko: "접기", en: "Collapse", ja: "折りたたむ", zh: "Collapse", de: "Einklappen" })
                    : t({ ko: "확장", en: "Expand", ja: "展開", zh: "Expand", de: "Ausklappen" })}
                </button>
              </div>
              <pre
                className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2 text-[11px] leading-relaxed"
                style={{ color: "var(--th-text-secondary)" }}
              >
                {isExpanded ? doc.content : doc.text_preview}
              </pre>
            </div>
          );
        })}
        {totalPages > 1 && (
          <div
            className="mt-1 flex items-center justify-between rounded-lg border px-3 py-2"
            style={{ borderColor: "var(--th-border)", background: "var(--th-bg-secondary)" }}
          >
            <button
              type="button"
              onClick={() => setDocumentPages((prev) => ({ ...prev, [scopeKey]: Math.max(1, currentPage - 1) }))}
              disabled={currentPage <= 1}
              className={`rounded-md px-2 py-1 text-[11px] ${
                currentPage <= 1 ? "cursor-not-allowed opacity-40" : "hover:opacity-80"
              }`}
            >
              {t({ ko: "이전", en: "Prev", ja: "前へ", zh: "Prev", de: "Zurück" })}
            </button>
            <span className="text-[11px]" style={{ color: "var(--th-text-secondary)" }}>
              {t({
                ko: `페이지 ${currentPage}/${totalPages}`,
                en: `Page ${currentPage}/${totalPages}`,
                ja: `ページ ${currentPage}/${totalPages}`,
                zh: `Page ${currentPage}/${totalPages}`,
                de: `Seite ${currentPage}/${totalPages}`,
              })}
            </span>
            <button
              type="button"
              onClick={() =>
                setDocumentPages((prev) => ({ ...prev, [scopeKey]: Math.min(totalPages, currentPage + 1) }))
              }
              disabled={currentPage >= totalPages}
              className={`rounded-md px-2 py-1 text-[11px] ${
                currentPage >= totalPages ? "cursor-not-allowed opacity-40" : "hover:opacity-80"
              }`}
            >
              {t({ ko: "다음", en: "Next", ja: "次へ", zh: "Next", de: "Weiter" })}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderPlanningSummary = () => (
    <div className="space-y-3">
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-emerald-300">
            {t({
              ko: "기획팀장 최종 취합본",
              en: "Planning Lead Consolidated Summary",
              ja: "企画リード統合サマリー",
              zh: "Planning Lead Consolidated Summary",
              de: "Konsolidierte Zusammenfassung (Planungsleitung)",
            })}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={refreshArchive}
              disabled={refreshingArchive}
              className={`rounded-md border px-2 py-1 text-[11px] ${
                refreshingArchive
                  ? "cursor-not-allowed border-emerald-500/20 bg-emerald-500/10 text-emerald-300/70"
                  : "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
              }`}
            >
              {refreshingArchive
                ? t({
                    ko: "갱신 중...",
                    en: "Refreshing...",
                    ja: "更新中...",
                    zh: "Refreshing...",
                    de: "Aktualisieren...",
                  })
                : t({
                    ko: "취합 갱신",
                    en: "Refresh Consolidation",
                    ja: "統合更新",
                    zh: "Refresh Consolidation",
                    de: "Konsolidierung aktualisieren",
                  })}
            </button>
            <span className="text-[11px] text-emerald-400">{fmtTime(planningSummary?.generated_at)}</span>
          </div>
        </div>
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-emerald-100">
          {planningSummary?.content ||
            t({
              ko: "요약 내용이 없습니다",
              en: "No summary text",
              ja: "サマリーなし",
              zh: "No summary text",
              de: "Kein Zusammenfassungstext",
            })}
        </pre>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider" style={{ color: "var(--th-text-muted)" }}>
          {t({ ko: "문서 원문", en: "Source Documents", ja: "原本文書", zh: "Source Documents", de: "Quelldokumente" })}
        </p>
        {renderDocuments(planningDocs, "planning")}
      </div>
    </div>
  );

  const renderTeamReport = (team: TaskReportTeamSection) => {
    const teamDeptFromMap = team.department_id ? departmentById.get(team.department_id) : undefined;
    const teamName =
      uiLanguage === "ko"
        ? teamDeptFromMap?.name_ko || team.department_name_ko || team.department_name
        : teamDeptFromMap?.name || team.department_name || team.department_name_ko;
    const teamAgent = uiLanguage === "ko" ? team.agent_name_ko || team.agent_name : team.agent_name;
    const logs = team.logs ?? [];
    const keyLogs = logs.filter((lg) => lg.kind === "system" || lg.message.includes("Status")).slice(-20);

    return (
      <div className="space-y-3">
        <div
          className="rounded-lg border p-3"
          style={{ borderColor: "var(--th-border)", background: "var(--th-card-bg)" }}
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold" style={{ color: "var(--th-text-heading)" }}>
              {team.title}
            </p>
            <span className={`rounded px-2 py-0.5 text-[11px] ${statusClass(team.status)}`}>{team.status}</span>
          </div>
          <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
            {teamName} · {teamAgent || "-"}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--th-text-muted)" }}>
            {t({ ko: "완료", en: "Completed", ja: "完了", zh: "Completed", de: "Abgeschlossen" })}:{" "}
            {fmtTime(team.completed_at)}
          </p>
          <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed" style={{ color: "var(--th-text-secondary)" }}>
            {team.summary || "-"}
          </p>
        </div>

        {team.linked_subtasks.length > 0 && (
          <div
            className="rounded-lg border p-3"
            style={{ borderColor: "var(--th-border)", background: "var(--th-bg-secondary)" }}
          >
            <p className="mb-2 text-xs font-medium uppercase tracking-wider" style={{ color: "var(--th-text-muted)" }}>
              {t({
                ko: "연결된 서브태스크",
                en: "Linked Subtasks",
                ja: "関連サブタスク",
                zh: "Linked Subtasks",
                de: "Verknüpfte Unteraufgaben",
              })}
            </p>
            <div className="space-y-1.5">
              {team.linked_subtasks.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-[11px]"
                  style={{ background: "var(--th-card-bg)" }}
                >
                  <span className="min-w-0 flex-1 truncate" style={{ color: "var(--th-text-secondary)" }}>
                    {st.title}
                  </span>
                  <span className={`rounded px-1.5 py-0.5 ${statusClass(st.status)}`}>{st.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider" style={{ color: "var(--th-text-muted)" }}>
            {t({ ko: "팀 문서", en: "Team Documents", ja: "チーム文書", zh: "Team Documents", de: "Teamdokumente" })}
          </p>
          {renderDocuments(team.documents ?? [], `team:${team.id}`)}
        </div>

        {keyLogs.length > 0 && (
          <div
            className="rounded-lg border p-3"
            style={{ borderColor: "var(--th-border)", background: "var(--th-bg-secondary)" }}
          >
            <p className="mb-2 text-xs font-medium uppercase tracking-wider" style={{ color: "var(--th-text-muted)" }}>
              {t({
                ko: "진행 로그",
                en: "Progress Logs",
                ja: "進行ログ",
                zh: "Progress Logs",
                de: "Fortschrittsprotokolle",
              })}
            </p>
            <div className="space-y-1">
              {keyLogs.map((lg, idx) => (
                <div
                  key={`${lg.created_at}-${idx}`}
                  className="text-[11px]"
                  style={{ color: "var(--th-text-secondary)" }}
                >
                  <span className="mr-2" style={{ color: "var(--th-text-muted)" }}>
                    {fmtTime(lg.created_at)}
                  </span>
                  {lg.message}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="relative mx-4 w-full max-w-4xl border border-emerald-500/30 shadow-2xl shadow-emerald-500/10"
        style={{ background: "var(--th-bg-secondary)", borderRadius: "var(--radius-lg)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between border-b px-6 py-4"
          style={{ borderColor: "var(--th-border)" }}
        >
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xl">&#x1F4CB;</span>
              <h2 className="truncate text-lg font-bold" style={{ color: "var(--th-text-heading)" }}>
                {t({
                  ko: "작업 완료 보고서",
                  en: "Task Completion Report",
                  ja: "タスク完了レポート",
                  zh: "Task Completion Report",
                  de: "Aufgaben-Abschlussbericht",
                })}
              </h2>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-300">{projectName}</span>
            </div>
            <p className="truncate text-xs" style={{ color: "var(--th-text-secondary)" }}>
              {projectPath || "-"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:text-white"
            style={{ color: "var(--th-text-secondary)" }}
          >
            &#x2715;
          </button>
        </div>

        <div className="border-b px-6 py-3" style={{ borderColor: "var(--th-border)" }}>
          <div className="flex items-start gap-3">
            <AgentAvatar agent={taskAgent} agents={agents} size={40} rounded="xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" style={{ color: "var(--th-text-heading)" }}>
                {currentReport.task.title}
              </p>
              <div
                className="mt-1 flex flex-wrap items-center gap-2 text-xs"
                style={{ color: "var(--th-text-secondary)" }}
              >
                <span className="rounded px-1.5 py-0.5" style={{ background: "var(--th-bg-surface-hover)" }}>
                  {taskDeptName}
                </span>
                <span>
                  {taskAgentName} ({currentReport.task.agent_role})
                </span>
                <span>
                  {t({ ko: "완료", en: "Completed", ja: "完了", zh: "Completed", de: "Abgeschlossen" })}:{" "}
                  {fmtTime(currentReport.task.completed_at)}
                </span>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-400">
                  {elapsed(currentReport.task.created_at, currentReport.task.completed_at)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="border-b px-6 py-2.5" style={{ borderColor: "var(--th-border)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab("planning")}
              className={`rounded-lg px-3 py-1.5 text-xs ${
                activeTab === "planning" ? "bg-emerald-600 text-white" : "text-slate-300 hover:opacity-80"
              }`}
            >
              {t({
                ko: "기획팀장 취합본",
                en: "Planning Summary",
                ja: "企画サマリー",
                zh: "Planning Summary",
                de: "Planungszusammenfassung",
              })}
            </button>
            {teamReports.map((team) => {
              const label =
                uiLanguage === "ko"
                  ? team.department_name_ko || team.department_name || team.department_id || "팀"
                  : team.department_name || team.department_id || "Team";
              return (
                <button
                  key={team.id}
                  onClick={() => setActiveTab(team.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs ${
                    activeTab === team.id ? "bg-blue-600 text-white" : "text-slate-300 hover:opacity-80"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="max-h-[68vh] overflow-y-auto px-6 py-4">
          {activeTab === "planning" ? (
            renderPlanningSummary()
          ) : selectedTeam ? (
            renderTeamReport(selectedTeam)
          ) : (
            <p className="text-sm" style={{ color: "var(--th-text-muted)" }}>
              {t({
                ko: "표시할 보고서가 없습니다",
                en: "No report to display",
                ja: "表示するレポートがありません",
                zh: "No report to display",
                de: "Kein Bericht anzuzeigen",
              })}
            </p>
          )}
        </div>

        <div className="border-t px-6 py-3" style={{ borderColor: "var(--th-border)" }}>
          <div className="flex items-center justify-between">
            <span className="text-xs" style={{ color: "var(--th-text-muted)" }}>
              {t({
                ko: `팀 보고서 ${teamReports.length}개`,
                en: `${teamReports.length} team reports`,
                ja: `チームレポート ${teamReports.length}件`,
                zh: `${teamReports.length} team reports`,
                de: `${teamReports.length} Teamberichte`,
              })}
            </span>
            <button
              onClick={onClose}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-500"
            >
              {t({ ko: "확인", en: "OK", ja: "OK", zh: "OK", de: "OK" })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
