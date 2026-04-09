import { useState } from "react";
import type { View } from "../../app/types";
import { MobileBottomSheet } from "./MobileBottomSheet";

interface MobileBottomTabBarProps {
  activeView: View;
  onChangeView: (view: View) => void;
  onOpenChat?: () => void;
}

const PRIMARY_TABS: Array<{ key: View | "chat" | "more"; label: string; icon: string }> = [
  { key: "office", label: "Office", icon: "🏢" },
  { key: "tasks", label: "Tasks", icon: "📋" },
  { key: "chat", label: "Chat", icon: "💬" },
  { key: "operations", label: "Ops", icon: "⚙️" },
  { key: "more", label: "More", icon: "···" },
];

const MORE_ITEMS: Array<{ key: View; label: string; icon: string }> = [
  { key: "agents", label: "Roster", icon: "👥" },
  { key: "skills", label: "Library", icon: "📚" },
  { key: "projects", label: "Projects", icon: "📁" },
  { key: "schedules", label: "Schedules", icon: "📅" },
  { key: "settings", label: "Settings", icon: "⚙️" },
];

export function MobileBottomTabBar({ activeView, onChangeView, onOpenChat }: MobileBottomTabBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (key: string) => {
    if (key === "more") return MORE_ITEMS.some((item) => item.key === activeView);
    return key === activeView;
  };

  const handleTabPress = (key: string) => {
    if (key === "more") {
      setMoreOpen(true);
    } else if (key === "chat") {
      onOpenChat?.();
    } else {
      onChangeView(key as View);
    }
  };

  const handleMoreItemPress = (key: View) => {
    setMoreOpen(false);
    onChangeView(key);
  };

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-30"
        style={{
          background: "var(--th-bg-primary)",
          borderTop: "1px solid var(--th-border)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="grid grid-cols-5">
          {PRIMARY_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleTabPress(tab.key)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-wide ${
                isActive(tab.key) ? "bg-retro-green/15 text-retro-green" : ""
              }`}
              style={!isActive(tab.key) ? { color: "var(--th-text-secondary)" } : undefined}
            >
              <span className="text-base leading-none">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>

      <MobileBottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="flex flex-col gap-1 pb-4">
          {MORE_ITEMS.map((item) => (
            <button
              key={item.key}
              onClick={() => handleMoreItemPress(item.key)}
              className={`flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                activeView === item.key ? "bg-retro-green/15 text-retro-green" : ""
              }`}
              style={activeView !== item.key ? { color: "var(--th-text-primary)" } : undefined}
            >
              <span className="text-lg">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </MobileBottomSheet>
    </>
  );
}
