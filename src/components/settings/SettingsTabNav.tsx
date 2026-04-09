import type { SettingsTab, TFunction } from "./types";

interface SettingsTabNavProps {
  tab: SettingsTab;
  setTab: (tab: SettingsTab) => void;
  t: TFunction;
}

const TAB_ITEMS: Array<{ key: SettingsTab; icon: string; label: (t: TFunction) => string }> = [
  {
    key: "general",
    icon: "⚙️",
    label: (t) => t({ ko: "일반 설정", en: "General", ja: "一般設定", zh: "General", de: "Allgemein" }),
  },
  {
    key: "cli",
    icon: "🔧",
    label: (t) => t({ ko: "CLI 도구", en: "CLI Tools", ja: "CLI ツール", zh: "CLI Tools", de: "CLI-Tools" }),
  },
  {
    key: "oauth",
    icon: "🔑",
    label: (t) => t({ ko: "OAuth 인증", en: "OAuth", ja: "OAuth 認証", zh: "OAuth", de: "OAuth" }),
  },
  { key: "api", icon: "🔌", label: (t) => t({ ko: "API 연동", en: "API", ja: "API 連携", zh: "API", de: "API" }) },
  {
    key: "gateway",
    icon: "📡",
    label: (t) => t({ ko: "채널 메시지", en: "Channel", ja: "チャネル", zh: "Channel", de: "Kanal" }),
  },
  {
    key: "knowledge",
    icon: "📚",
    label: (t) => t({ ko: "지식 베이스", en: "Knowledge", ja: "ナレッジ", zh: "Knowledge", de: "Wissen" }),
  },
  {
    key: "comfyui",
    icon: "🎬",
    label: (t) => t({ ko: "ComfyUI", en: "ComfyUI", ja: "ComfyUI", zh: "ComfyUI", de: "ComfyUI" }),
  },
  {
    key: "connectors",
    icon: "🔗",
    label: (t) => t({ ko: "커넥터", en: "Connectors", ja: "コネクター", zh: "Connectors", de: "Connectors" }),
  },
  {
    key: "mcp",
    icon: "🧩",
    label: (t) => t({ ko: "MCP", en: "MCP", ja: "MCP", zh: "MCP", de: "MCP" }),
  },
  {
    key: "servers",
    icon: "🖥️",
    label: (t) => t({ ko: "서버", en: "Servers", ja: "サーバー", zh: "Servers", de: "Server" }),
  },
  {
    key: "workflow_packs",
    icon: "📦",
    label: (t) =>
      t({
        ko: "워크플로우 팩",
        en: "Workflow Packs",
        ja: "ワークフロー パック",
        zh: "Workflow Packs",
        de: "Workflow-Packs",
      }),
  },
  {
    key: "observability",
    icon: "📊",
    label: (t) =>
      t({
        ko: "관찰 가능성",
        en: "Observability",
        ja: "オブザーバビリティ",
        zh: "Observability",
        de: "Observability",
      }),
  },
];

export default function SettingsTabNav({ tab, setTab, t }: SettingsTabNavProps) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b pb-1 no-scrollbar" style={{ borderColor: "var(--th-border)" }}>
      {TAB_ITEMS.map((item) => (
        <button
          key={item.key}
          onClick={() => setTab(item.key)}
          className={`flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-medium transition-colors sm:px-4 sm:py-2.5 sm:text-sm ${
            tab === item.key ? "text-blue-400 border-b-2 border-blue-400" : "hover:opacity-80"
          }`}
          style={tab === item.key ? undefined : { color: "var(--th-text-secondary)" }}
        >
          <span>{item.icon}</span>
          <span>{item.label(t)}</span>
        </button>
      ))}
    </div>
  );
}
