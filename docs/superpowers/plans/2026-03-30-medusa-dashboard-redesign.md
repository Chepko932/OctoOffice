# OctoOffice Dashboard Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand from Office Zero to OctoOffice, replace the purple/indigo palette with a dark-neutral + emerald accent color system, restructure navigation from left sidebar to top bar, redesign the Office View (home tab) into a 3-column MissionControl layout with embedded Pixi canvas + Kanban + Token Usage + Chat (fullscreen canvas accessible via "↗ Expand"), and restyle all existing views and overlays — zero features lost.

**Architecture:** CSS variable swap handles ~80% of color changes globally. A new `OctoOfficeTopBar` replaces both `RetroSidebar` (left nav) and `RetroHeader` (top buttons), unifying navigation into a single 46px top bar. The Office view (`view === "office"`) switches from fullscreen-only Pixi canvas to a `MissionControl` 3-column layout, with `officeExpanded` state toggling to fullscreen. Token usage fetched via existing API endpoints. All 10 overlays, all views, and mobile nav are preserved and restyled.

**Tech Stack:** React 19, TailwindCSS 4, Pixi.js 8, CSS custom properties, existing Express API

**Spec:** `docs/superpowers/specs/2026-03-30-octooffice-dashboard-redesign.md`
**Mockup:** `.superpowers/brainstorm/369681-1774879050/content/10-new-palette.html`

---

## File Structure

### New Files
- `public/assets/octooffice-logo.png` — Pixel-art OctoOffice head (64×64, frontal)
- `src/components/OctoOfficeTopBar.tsx` — Unified top bar: logo + tabs + action buttons + clock
- `src/components/mission-control/MissionControl.tsx` — Main Mission tab layout (3-column shell)
- `src/components/mission-control/AgentSidebarPanel.tsx` — Left column: scrollable agent cards with token bars
- `src/components/mission-control/MiniKanban.tsx` — Center: compact 5-column kanban board
- `src/components/mission-control/MetricsStrip.tsx` — Center bottom: token donut + stats cards
- `src/components/mission-control/TokenDonut.tsx` — SVG donut chart for token budget
- `src/components/mission-control/TokenBars.tsx` — IN/OUT token bars reusable component
- `src/components/mission-control/MissionChat.tsx` — Right column: chat wrapper for Mission view
- `src/hooks/useTokenUsage.ts` — Hooks to fetch token usage from API

### Modified Files
- `src/styles/index.part01.css` — Dark theme CSS variables (lines 11-24 `@theme`, lines 26-114 `:root`)
- `src/styles/index.part01.css` — Light theme CSS variables (lines 128-185 `[data-theme="light"]`)
- `src/app/AppMainLayout.tsx` — Replace sidebar+header with topbar, office view renders MissionControl with officeExpanded toggle
- `src/App.tsx` — Thread messages/chat handlers to AppMainLayout
- `src/components/RetroHeader.tsx` — Remove purple gradient line, update hardcoded colors
- `src/app/MobileHeader.tsx` — Update branding references
- `src/app/AppLoadingScreen.tsx` — "OFFICE ZERO" → "MEDUSA"
- `src/ThemeContext.tsx` — Keep storage key (breaking change if renamed)
- `src/app/useAppLabels.ts` — "Office Zero" → "OctoOffice" in loading strings
- `src/types/index.ts` — Default companyName: "OctoOffice"
- `src/components/settings/GitHubOAuthAppConfig.tsx` — "Office Zero" → "OctoOffice"
- `src/components/settings/OAuthConnectedProvidersSection.tsx` — "Office Zero" → "OctoOffice"
- `src/components/dashboard/model.tsx` — Remove XP/rank system, keep status helpers
- `index.html` — Title + favicon reference

### Deleted Files (after migration)
- `src/components/dashboard/HeroSections.tsx` — Replaced by MissionControl
- `src/components/dashboard/OpsSections.tsx` — Replaced by MissionControl

### Files NOT Deleted (kept but no longer imported in main layout)
- `src/components/RetroSidebar.tsx` — Left sidebar nav removed from layout but file kept (mobile overlay reuse possible)
- `src/components/AgentSidebar.tsx` — Office view right sidebar kept as-is for full Office view

---

## Task 1: CSS Variable Swap — Dark Theme + @theme

**Files:**
- Modify: `src/styles/index.part01.css:11-114`

- [ ] **Step 1: Update the Tailwind `@theme` block (lines 11-24)**

Replace the retro color tokens to match the new palette:

```css
@theme {
  --font-pixel: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --font-retro: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --font-mono: "JetBrains Mono", monospace;
  --font-sans: "Inter", system-ui, sans-serif;

  --color-retro-dark: #0d0d0f;
  --color-retro-border: rgba(255, 255, 255, 0.06);
  --color-retro-green: #34D399;
  --color-retro-yellow: #FBBF24;
  --color-retro-red: #EF4444;
  --color-retro-blue: #60a5fa;
  --color-retro-text: #e4e4e7;
}
```

- [ ] **Step 2: Update dark theme core variables (lines 26-48)**

Replace the color variables inside `:root, [data-theme="dark"]`. Keep all non-color variables (radii, shadows, fonts, aliases) unchanged.

```css
:root,
[data-theme="dark"] {
  /* ── Core Palette — near-black neutral ── */
  --bg-base: #0d0d0f;
  --bg-surface: rgba(255, 255, 255, 0.02);
  --bg-surface-solid: #0f0f11;
  --bg-surface-hover: rgba(255, 255, 255, 0.04);
  --bg-active: rgba(255, 255, 255, 0.06);
  --bg-glow: rgba(255, 255, 255, 0.08);
  --bg-elevated: #111113;
  --border: rgba(255, 255, 255, 0.06);
  --border-strong: rgba(255, 255, 255, 0.1);
  --text-primary: #e4e4e7;
  --text-secondary: #a1a1aa;
  --text-muted: #71717a;
  --text-dim: rgba(255, 255, 255, 0.18);
  --accent: #34D399;
  --accent-dim: rgba(52, 211, 153, 0.14);
  --accent-glow: rgba(52, 211, 153, 0.22);
  --accent-subtle: rgba(52, 211, 153, 0.08);
  --accent-warning: #FBBF24;
  --accent-alert: #F97316;
  --accent-critical: #EF4444;
  --accent-info: #60a5fa;
  --accent-review: #a855f7;
  --status-working: #34D399;
  --status-working-glow: rgba(52, 211, 153, 0.25);
  --status-working-bg: rgba(52, 211, 153, 0.08);
  --status-idle: rgba(255, 255, 255, 0.12);
```

Keep ALL lines from 50 onwards (radii, shadows, aliases, fonts) exactly as they are. The `--th-*` aliases reference the core tokens, so they cascade automatically.

- [ ] **Step 3: Verify the app loads with new colors**

Run: `pnpm dev`
Expected: App renders with near-black background (#0d0d0f), emerald accents instead of purple. No CSS errors in console.

- [ ] **Step 4: Commit**

```bash
git add src/styles/index.part01.css
git commit -m "$(cat <<'EOF'
feat: update dark theme palette — near-black base, emerald/amber/orange/red accents

Replaces purple/indigo (#8b6cff, #181830) with neutral-dark base (#0d0d0f)
and emerald primary accent (#34D399). Adds status accent tokens for warning,
alert, critical, info, and review states.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: CSS Variable Swap — Light Theme

**Files:**
- Modify: `src/styles/index.part01.css:128-185`

- [ ] **Step 1: Update light theme overrides**

Replace color variables in the `[data-theme="light"]` block (lines 128-185):

```css
[data-theme="light"] {
  /* ── Light Palette ── */
  --bg-base: #fafafa;
  --bg-surface: rgba(0, 0, 0, 0.02);
  --bg-surface-solid: #ffffff;
  --bg-surface-hover: rgba(0, 0, 0, 0.03);
  --bg-active: rgba(0, 0, 0, 0.05);
  --bg-glow: rgba(0, 0, 0, 0.07);
  --bg-elevated: #f4f4f5;
  --border: rgba(0, 0, 0, 0.08);
  --border-strong: rgba(0, 0, 0, 0.14);
  --text-primary: #18181b;
  --text-secondary: #3f3f46;
  --text-muted: #71717a;
  --text-dim: rgba(0, 0, 0, 0.14);
  --accent: #10B981;
  --accent-dim: rgba(16, 185, 129, 0.1);
  --accent-glow: rgba(16, 185, 129, 0.15);
  --accent-subtle: rgba(16, 185, 129, 0.05);
  --accent-warning: #D97706;
  --accent-alert: #EA580C;
  --accent-critical: #DC2626;
  --accent-info: #2563EB;
  --accent-review: #7C3AED;
  --status-working: #059669;
  --status-working-glow: rgba(5, 150, 105, 0.2);
  --status-working-bg: rgba(5, 150, 105, 0.08);
  --status-idle: rgba(0, 0, 0, 0.1);

  --shadow-hard-color: rgba(0, 0, 0, 0.06);

  --th-bg-primary: var(--bg-base);
  --th-bg-secondary: var(--bg-base);
  --th-bg-surface: var(--bg-surface-solid);
  --th-bg-surface-hover: var(--bg-surface-hover);
  --th-bg-header: var(--bg-surface-solid);
  --th-bg-surface-solid: var(--bg-surface-solid);
  --th-border: var(--border);
  --th-border-strong: var(--border-strong);
  --th-text-primary: var(--text-primary);
  --th-text-secondary: var(--text-secondary);
  --th-text-muted: var(--text-muted);
  --th-text-heading: var(--text-primary);
  --th-card-bg: var(--bg-surface-solid);
  --th-card-bg-hover: rgba(255, 255, 255, 0.6);
  --th-card-border: var(--border);
  --th-panel-bg: var(--bg-surface-solid);
  --th-input-bg: rgba(255, 255, 255, 0.5);
  --th-input-border: var(--border);
  --th-input-focus-border: var(--accent);
  --th-label-color: var(--text-secondary);
  --th-accent-glow: var(--accent-subtle);
  --th-focus-ring: var(--accent);
  --th-scrollbar-thumb: rgba(0, 0, 0, 0.1);
  --th-scrollbar-thumb-hover: rgba(0, 0, 0, 0.18);
  --th-danger-bg: #dc2626;
  --th-danger-text: #ffffff;

  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-card-hover: 0 4px 12px rgba(0, 0, 0, 0.08);
  --shadow-panel: 0 2px 6px rgba(0, 0, 0, 0.04);
  --shadow-modal: 0 8px 32px rgba(0, 0, 0, 0.12);
  --shadow-retro: 2px 2px 0px rgba(0, 0, 0, 0.06);
}
```

- [ ] **Step 2: Toggle light mode and verify**

Run: `pnpm dev`, toggle theme in UI.
Expected: Light background, emerald accents, readable text. No invisible or white-on-white elements.

- [ ] **Step 3: Commit**

```bash
git add src/styles/index.part01.css
git commit -m "$(cat <<'EOF'
feat: update light theme palette to match new OctoOffice color system

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Hardcoded Color Replacement Pass

**Files:**
- Modify: `src/components/RetroSidebar.tsx`
- Modify: `src/components/RetroHeader.tsx`
- Modify: `src/components/dashboard/HeroSections.tsx`
- Modify: Any other files found by grep

- [ ] **Step 1: Find all hardcoded purple/indigo colors in src/**

Run: `grep -rn "#8b6cff\|#7c5cfc\|#5b3fd4\|#181830\|#212145\|#6d4adb\|rgb(124,92,252)\|rgba(124,92,252" src/`

- [ ] **Step 2: Replace each occurrence**

For each match found:

| Old Value | Replacement |
|-----------|-------------|
| `#8b6cff` | `var(--accent)` or `#34D399` (inline styles) |
| `#7c5cfc` | `var(--accent)` or `#34D399` (inline styles) |
| `#5b3fd4` | `var(--accent-dim)` or `#10B981` (inline styles) |
| `#181830` | `var(--bg-base)` or `#0d0d0f` (inline styles) |
| `#212145` | `var(--bg-surface-solid)` or `#0f0f11` (inline styles) |
| `#6d4adb` | `var(--accent)` (only in light theme, already handled by CSS vars) |
| `rgb(124,92,252)` | `var(--accent)` or `#34D399` |
| `rgba(124,92,252,0.15)` | `rgba(52,211,153,0.15)` |
| `rgba(124,92,252,0.3)` | `rgba(52,211,153,0.3)` |
| `rgba(124,92,252,0.2)` | `rgba(52,211,153,0.2)` |

Specific known locations:
- `src/components/RetroSidebar.tsx:265` — `rgba(124,92,252,0.15)` → `rgba(52,211,153,0.15)`
- `src/components/RetroSidebar.tsx:349` — `linear-gradient(135deg, #7c5cfc, #5b3fd4)` → `linear-gradient(135deg, #34D399, #10B981)`
- `src/components/RetroSidebar.tsx:350` — `rgba(124,92,252,0.3)...rgba(124,92,252,0.2)` → `rgba(52,211,153,0.3)...rgba(52,211,153,0.2)`
- `src/components/RetroHeader.tsx:106` — `rgba(124,92,252,0.15)` → `rgba(52,211,153,0.15)`
- `src/components/RetroHeader.tsx:152` — `rgb(124,92,252)` → `#34D399`
- `src/components/dashboard/HeroSections.tsx:75` — `#7c5cfc` → `#34D399`
- `src/components/dashboard/HeroSections.tsx:104` — `#7c5cfc` → `#34D399`

- [ ] **Step 3: Verify no purple remnants**

Run: `grep -rn "#8b6cff\|#7c5cfc\|#5b3fd4\|#6d4adb\|rgb(124,92,252)" src/`
Expected: No matches (except CSS variable definitions).

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
fix: replace all hardcoded purple/indigo colors with new palette values

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Branding — Logo Asset + Text Replacement

**Files:**
- Create: `public/assets/octooffice-logo.png`
- Modify: `index.html`
- Modify: `src/app/AppLoadingScreen.tsx`
- Modify: `src/app/useAppLabels.ts`
- Modify: `src/types/index.ts`
- Modify: `src/components/RetroSidebar.tsx`
- Modify: `src/components/settings/GitHubOAuthAppConfig.tsx`
- Modify: `src/components/settings/OAuthConnectedProvidersSection.tsx`

- [ ] **Step 1: Create pixel-art OctoOffice logo**

Create a 64×64 pixel-art PNG of a OctoOffice head (frontal view, snakes for hair). Style: retro pixel art using `#34D399` greens on transparent background. Save to `public/assets/octooffice-logo.png`.

If generating programmatically, create a placeholder that is clearly recognizable as a OctoOffice/snake motif.

- [ ] **Step 2: Update index.html**

```html
<title>OctoOffice - AI Agent Company Simulation</title>
<link rel="icon" type="image/svg+xml" href="/assets/octooffice-logo.png" />
```

Note: Keep the `officezero_theme` localStorage key in the inline script unchanged — renaming it would break existing users' theme preference.

- [ ] **Step 3: Replace "Office Zero" text in all source files**

Run: `grep -rn "Office Zero\|OFFICE ZERO" src/`

Replace each occurrence:

**`src/app/AppLoadingScreen.tsx:23`:**
```
OFFICE ZERO → MEDUSA
```

**`src/app/useAppLabels.ts:30-34`:**
```tsx
ko: "OctoOffice 로딩 중...",
en: "Loading OctoOffice...",
ja: "OctoOfficeを読み込み中...",
zh: "Loading OctoOffice...",
de: "OctoOffice wird geladen...",
```

**`src/types/index.ts:592`:**
```tsx
companyName: "OctoOffice",
```

**`src/components/RetroSidebar.tsx:283`:**
```
OFFICE ZERO → MEDUSA
```

**`src/components/RetroSidebar.tsx:181-208` — Replace LogoIcon:**
```tsx
function LogoIcon() {
  return (
    <img
      src="/assets/octooffice-logo.png"
      alt="OctoOffice"
      style={{
        width: 28,
        height: 28,
        imageRendering: "pixelated",
        flexShrink: 0,
      }}
    />
  );
}
```

**`src/components/settings/GitHubOAuthAppConfig.tsx:76-80`:**
Replace all "My Office Zero" → "My OctoOffice"

**`src/components/settings/OAuthConnectedProvidersSection.tsx:184-188`:**
Replace all "Office Zero" → "OctoOffice"

- [ ] **Step 4: Update officezero.svg reference in ClassroomOverlay**

In `src/components/skills-library/ClassroomOverlay.tsx:27`, keep the SVG reference for now (it's a teacher image, not branding). If it shows "Office Zero" text, update the SVG or replace with OctoOffice logo.

- [ ] **Step 5: Verify all branding is updated**

Run: `grep -rn "Office Zero\|OFFICE ZERO" src/`
Expected: No matches.

Run: `pnpm dev` — check loading screen, sidebar, browser tab title.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
feat: rebrand — replace all Office Zero references with OctoOffice

Includes pixel-art logo, updated page title, loading screen,
sidebar, settings, and i18n strings.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: OctoOfficeTopBar — New Navigation Component

**Files:**
- Create: `src/components/OctoOfficeTopBar.tsx`

This replaces both `RetroSidebar` (tab navigation) and `RetroHeader` (action buttons) with a single unified top bar matching the mockup.

- [ ] **Step 1: Create the OctoOfficeTopBar component**

```tsx
import { useEffect, useState } from "react";
import type { View } from "../app/types";
import type { UiLanguage } from "../i18n";
import type { WorkflowPackKey } from "../types";

type OfficePackOption = {
  key: WorkflowPackKey;
  label: string;
  summary: string;
  slug: string;
  accent: number;
};

interface OctoOfficeTopBarProps {
  view: View;
  onChangeView: (view: View) => void;
  language: UiLanguage;
  languageLabel: string;
  theme: "light" | "dark";
  decisionInboxLoading: boolean;
  decisionInboxCount: number;
  officePackControl?: {
    label: string;
    value: WorkflowPackKey;
    options: OfficePackOption[];
    onChange: (packKey: WorkflowPackKey) => void;
  } | null;
  onLanguageChange: (language: UiLanguage) => void;
  onToggleTheme: () => void;
  onOpenDecisionInbox: () => void;
  onOpenAnnouncement: () => void;
  onOpenAgentStatus: () => void;
  onOpenReportHistory: () => void;
  onOpenRoomManager: () => void;
  onNewTask: () => void;
  tasksPrimaryLabel?: string;
  agentStatusLabel?: string;
  reportLabel?: string;
  roomManagerLabel?: string;
}

const TABS: Array<{ id: View; label: string }> = [
  { id: "office", label: "Office" },
  { id: "tasks", label: "Tasks" },
  { id: "operations", label: "Ops" },
  { id: "agents", label: "Roster" },
  { id: "skills", label: "Library" },
  { id: "projects", label: "Projects" },
  { id: "settings", label: "Settings" },
];

export default function OctoOfficeTopBar({
  view,
  onChangeView,
  language,
  theme,
  decisionInboxLoading,
  decisionInboxCount,
  officePackControl,
  onLanguageChange,
  onToggleTheme,
  onOpenDecisionInbox,
  onOpenAnnouncement,
  onNewTask,
}: OctoOfficeTopBarProps) {
  const [time, setTime] = useState("");

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }));
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <header
      style={{
        height: 46,
        flexShrink: 0,
        background: "var(--bg-elevated, #111113)",
        borderBottom: "1px solid var(--border)",
        display: "flex",
        alignItems: "center",
        padding: "0 16px",
        gap: 8,
      }}
    >
      {/* Logo */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginRight: 24,
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 11,
          color: "var(--text-primary)",
          letterSpacing: "0.02em",
        }}
      >
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "var(--accent)",
            boxShadow: "0 0 10px rgba(52,211,153,0.5)",
          }}
        />
        <img
          src="/assets/octooffice-logo.png"
          alt=""
          style={{ width: 22, height: 22, imageRendering: "pixelated" }}
        />
        MEDUSA
      </div>

      {/* Tabs */}
      {TABS.map((tab) => {
        const isActive = view === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChangeView(tab.id)}
            style={{
              padding: "7px 16px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              fontFamily: "'JetBrains Mono', monospace",
              color: isActive ? "var(--text-primary)" : "var(--text-muted)",
              background: isActive ? "rgba(255,255,255,0.06)" : "transparent",
              border: "none",
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            {tab.label}
          </button>
        );
      })}

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* + New Mission button */}
      <button
        onClick={onNewTask}
        style={{
          padding: "7px 18px",
          borderRadius: 8,
          background: "rgba(255,255,255,0.1)",
          color: "var(--text-primary)",
          fontSize: 11,
          fontWeight: 800,
          fontFamily: "'JetBrains Mono', monospace",
          border: "1px solid rgba(255,255,255,0.15)",
          cursor: "pointer",
          transition: "all 0.15s",
        }}
      >
        + NEW MISSION
      </button>

      {/* Divider */}
      <div style={{ width: 1, height: 22, background: "var(--border)", margin: "0 8px" }} />

      {/* Action buttons */}
      <TopBarButton emoji="📢" onClick={onOpenAnnouncement} />
      <TopBarButton
        emoji={decisionInboxLoading ? "⏳" : "🧭"}
        onClick={onOpenDecisionInbox}
        badge={decisionInboxCount > 0 ? decisionInboxCount : undefined}
      />
      {officePackControl && (
        <TopBarButton emoji="📦" onClick={() => {/* pack selector — handled via dropdown */}} />
      )}

      {/* More Actions menu (⋯) — preserves Agent Status, Report History, Room Manager access */}
      {/* Implementation note: Add a dropdown menu here similar to RetroHeader's menuOpen pattern.
         Menu items: Agent Status (onOpenAgentStatus), Report History (onOpenReportHistory),
         Room Manager (onOpenRoomManager). Use the same ghostBtn + backdrop-close pattern
         from the existing RetroHeader component. */}

      {/* Divider */}
      <div style={{ width: 1, height: 22, background: "var(--border)", margin: "0 8px" }} />

      {/* Theme toggle */}
      <TopBarButton emoji={theme === "dark" ? "🌙" : "☀️"} onClick={onToggleTheme} />

      {/* Language */}
      <button
        onClick={() => {
          const langs: UiLanguage[] = ["en", "ko", "ja", "zh", "de"];
          const idx = langs.indexOf(language);
          onLanguageChange(langs[(idx + 1) % langs.length]);
        }}
        style={{
          width: "auto",
          height: 34,
          padding: "0 10px",
          borderRadius: 8,
          background: "rgba(255,255,255,0.03)",
          border: "1px solid var(--border)",
          fontSize: 10,
          fontWeight: 700,
          fontFamily: "'JetBrains Mono', monospace",
          color: "var(--text-muted)",
          cursor: "pointer",
          transition: "all 0.15s",
        }}
      >
        {language.toUpperCase()}
      </button>

      {/* Clock */}
      <span
        style={{
          fontSize: 11,
          fontFamily: "'JetBrains Mono', monospace",
          color: "var(--text-muted)",
          marginLeft: 8,
        }}
      >
        {time}
      </span>
    </header>
  );
}

function TopBarButton({
  emoji,
  onClick,
  badge,
}: {
  emoji: string;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width: 34,
        height: 34,
        borderRadius: 8,
        background: "rgba(255,255,255,0.03)",
        border: "1px solid var(--border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 14,
        cursor: "pointer",
        color: "var(--text-muted)",
        transition: "all 0.15s",
        position: "relative",
      }}
    >
      {emoji}
      {badge != null && (
        <span
          style={{
            position: "absolute",
            top: -3,
            right: -3,
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            background: "#dc2626",
            color: "#fff",
            fontSize: 9,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "2px solid var(--bg-base)",
            padding: "0 3px",
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/OctoOfficeTopBar.tsx
git commit -m "$(cat <<'EOF'
feat: add OctoOfficeTopBar — unified navigation replacing sidebar + header

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Replace Sidebar + Header with TopBar in AppMainLayout

**Files:**
- Modify: `src/app/AppMainLayout.tsx`

This is the structural change: remove the left `RetroSidebar`, remove `RetroHeader`, insert `OctoOfficeTopBar` at top. The **Office view** becomes the MissionControl 3-column layout (with embedded Pixi canvas), with an `officeExpanded` state for fullscreen toggle.

- [ ] **Step 1: Update imports**

At the top of `AppMainLayout.tsx`, replace:

```tsx
// Remove these:
import RetroSidebar from "../components/RetroSidebar";
import RetroHeader from "../components/RetroHeader";
// Remove this (no longer a separate view):
import Dashboard from "../components/Dashboard";

// Add these:
import OctoOfficeTopBar from "../components/OctoOfficeTopBar";
import MissionControl from "../components/mission-control/MissionControl";
```

- [ ] **Step 2: Add officeExpanded state**

Inside the component function, add a state for toggling between the 3-column layout and fullscreen Pixi canvas:

```tsx
const [officeExpanded, setOfficeExpanded] = useState(false);
```

- [ ] **Step 3: Replace the layout structure**

Replace the layout JSX (starting at the return statement, line ~262). The new structure:

```tsx
return (
  <I18nProvider language={labels.uiLanguage}>
    <div
      className="app-shell flex flex-col h-dvh overflow-hidden"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)" }}
    >
      {/* Desktop: OctoOfficeTopBar (hidden on mobile, hidden when office expanded) */}
      {!officeExpanded && (
        <div className="hidden md:block">
          <OctoOfficeTopBar
            view={view}
            onChangeView={handleChangeView}
            language={uiLanguage}
            languageLabel={pack.languageLabel}
            theme={theme}
            decisionInboxLoading={decisionInboxLoading}
            decisionInboxCount={decisionInboxCount}
            officePackControl={{
              label: pack.officePackLabel,
              value: pack.officePackKey,
              options: pack.officePackOptions,
              onChange: onChangeOfficeWorkflowPack,
            }}
            onLanguageChange={handleLanguageChange}
            onToggleTheme={toggleTheme}
            onOpenDecisionInbox={onOpenDecisionInbox}
            onOpenAnnouncement={onOpenAnnouncement}
            onOpenAgentStatus={onOpenAgentStatus}
            onOpenReportHistory={onOpenReportHistory}
            onOpenRoomManager={onOpenRoomManager}
            onNewTask={() => handleChangeView("tasks")}
          />
        </div>
      )}

      {/* Mobile header (unchanged, hidden when expanded) */}
      {!officeExpanded && (
        <MobileHeader
          labels={labels}
          connected={connected}
          uiLanguage={uiLanguage}
          officePackKey={pack.officePackKey}
          officePackLabel={pack.officePackLabel}
          officePackOptions={pack.officePackOptions}
          languageLabel={pack.languageLabel}
          theme={theme}
          decisionInboxLoading={decisionInboxLoading}
          decisionInboxCount={decisionInboxCount}
          mobileHeaderMenuOpen={mobileHeaderMenuOpen}
          setMobileHeaderMenuOpen={setMobileHeaderMenuOpen}
          onChangeView={handleChangeView}
          onChangeOfficeWorkflowPack={onChangeOfficeWorkflowPack}
          onLanguageChange={handleLanguageChange}
          onOpenDecisionInbox={onOpenDecisionInbox}
          onOpenAnnouncement={onOpenAnnouncement}
          onOpenAgentStatus={onOpenAgentStatus}
          onOpenReportHistory={onOpenReportHistory}
          onOpenRoomManager={onOpenRoomManager}
          toggleTheme={toggleTheme}
          setMobileNavOpen={setMobileNavOpen}
        />
      )}

      {/* Mobile: Sidebar overlay (keep for mobile nav) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setMobileNavOpen(false)} />
      )}
      {mobileNavOpen && (
        <aside
          className="fixed inset-y-0 left-0 z-50 w-72 md:hidden"
          style={{ background: "var(--bg-surface-solid)" }}
        >
          <RetroSidebar
            view={view}
            onChangeView={(v) => {
              handleChangeView(v);
              setMobileNavOpen(false);
            }}
            connected={connected}
          />
        </aside>
      )}

      {/* Content area */}
      <div className="relative flex flex-1 overflow-hidden">
        <main
          className="flex-1 overflow-y-auto overflow-x-hidden pb-20 md:pb-0"
          style={{ background: "var(--bg-base)" }}
        >
          {/* OFFICE VIEW — 3-column MissionControl OR fullscreen Pixi canvas */}
          {view === "office" && !officeExpanded && (
            <MissionControl
              agents={pack.officePresentation.agents}
              tasks={tasks}
              departments={pack.officePresentation.departments}
              servers={servers}
              serverAllocations={serverAllocations}
              messages={[]}  /* Wire from App.tsx chat state */
              onAgentClick={onSelectAgent}
              onSelectDepartment={onSelectDepartment}
              onSelectServer={onSelectServer}
              onTaskClick={(task) => onOpenTerminal(task.id)}
              onNewTask={() => handleChangeView("tasks")}
              onFullBoard={() => handleChangeView("tasks")}
              onExpandOffice={() => setOfficeExpanded(true)}
              onSendMessage={() => {/* Wire from App.tsx */}}
            />
          )}

          {/* OFFICE EXPANDED — fullscreen Pixi canvas with close button */}
          {view === "office" && officeExpanded && (
            <div className="relative h-full">
              <RetroOfficeView
                departments={pack.officePresentation.departments}
                agents={pack.officePresentation.agents}
                servers={servers}
                serverAllocations={serverAllocations}
                onSelectAgent={onSelectAgent}
                onSelectServer={onSelectServer}
                onSelectDepartment={onSelectDepartment}
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{ boxShadow: "inset 0 0 60px 20px rgba(0,0,0,0.3)" }}
              />
              {/* Close/collapse button */}
              <button
                onClick={() => setOfficeExpanded(false)}
                style={{
                  position: "absolute", top: 12, right: 16, zIndex: 20,
                  fontSize: 10, color: "var(--text-muted)",
                  background: "rgba(0,0,0,0.5)", backdropFilter: "blur(8px)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  padding: "6px 14px", borderRadius: 6, cursor: "pointer",
                }}
              >
                ↙ Collapse
              </button>
            </div>
          )}

          {/* All other views: padded content */}
          {view !== "office" && (
            <div className="p-3 sm:p-4 md:p-6">
              {view === "operations" && <OperationsCenter socketOn={socketOn} />}
              {view === "tasks" && (
                <TaskBoard
                  activePackKey={pack.officePackKey}
                  tasks={pack.tasksForActivePack}
                  agents={pack.officePresentation.agents}
                  departments={pack.officePresentation.departments}
                  subtasks={subtasks}
                  onCreateTask={pack.handleCreateTaskForActivePack}
                  onUpdateTask={onUpdateTask}
                  onDeleteTask={onDeleteTask}
                  onAssignTask={onAssignTask}
                  onRunTask={onRunTask}
                  onStopTask={onStopTask}
                  onPauseTask={onPauseTask}
                  onResumeTask={onResumeTask}
                  onOpenTerminal={onOpenTerminal}
                  onOpenMeetingMinutes={onOpenMeetingMinutes}
                />
              )}
              {view === "agents" && (
                <AgentManager
                  agents={pack.managerAgents}
                  departments={pack.orderedManagerDepartments}
                  onAgentsChange={onAgentsChange}
                  activeOfficeWorkflowPack={pack.officePackKey}
                  dbBackedOfficePack={false}
                  departmentRoomAssignments={pack.activeRoomAssignments}
                  onSaveDepartmentRoomAssignments={async (assignments) => {
                    await onSaveSettings({
                      ...settings,
                      departmentRoomAssignments: {
                        ...(settings.departmentRoomAssignments ?? {}),
                        [pack.officePackKey]: assignments,
                      },
                    });
                  }}
                  onSaveOfficePackProfile={async (packKey, profile) => {
                    if (packKey === "development") return;
                    await onSaveSettings({
                      ...settings,
                      officePackProfiles: {
                        ...(settings.officePackProfiles ?? {}),
                        [packKey]: profile,
                      },
                    });
                  }}
                />
              )}
              {view === "skills" && <SkillsLibrary agents={agents} />}
              {view === "projects" && (
                <ProjectsView agents={agents} departments={pack.officePresentation.departments} />
              )}
              {view === "settings" && (
                <SettingsPanel
                  settings={settings}
                  cliStatus={cliStatus}
                  agents={agents}
                  onSave={(nextSettings) => { void onSaveSettings(nextSettings); }}
                  onRefreshCli={() => { void onRefreshCli(); }}
                  oauthResult={oauthResult}
                  onOauthResultClear={onOauthResultClear}
                />
              )}
              {view === "dashboard" && (
                <Dashboard
                  stats={stats}
                  agents={agents}
                  tasks={tasks}
                  servers={servers}
                  companyName={settings.companyName}
                  onPrimaryCtaClick={() => setView("tasks")}
                  autonomousActions={autonomousActions}
                  autonomousMode={settings.autonomousMode}
                />
              )}
            </div>
          )}
        </main>

        {/* Right sidebar: only on expanded office view, desktop only */}
        {view === "office" && officeExpanded && (
          <div className="hidden md:block absolute right-0 top-0 bottom-0 z-10" style={{ pointerEvents: "auto" }}>
            <AgentSidebar
              agents={pack.officePresentation.agents}
              departments={pack.officePresentation.departments}
              collapsed={!agentSidebarOpen}
              onToggleCollapse={onToggleAgentSidebar}
              onSelectAgent={onSelectAgent}
            />
          </div>
        )}
      </div>

      {/* Mobile bottom nav (hidden when expanded) */}
      {!officeExpanded && (
        <nav
          className="fixed inset-x-0 bottom-0 z-30 md:hidden"
          style={{ background: "var(--th-bg-primary)", borderTop: "1px solid var(--th-border)" }}
        >
          <div className="grid grid-cols-4 sm:grid-cols-7">
            {[
              { id: "office" as View, label: "OFFICE" },
              { id: "tasks" as View, label: "TASKS" },
              { id: "operations" as View, label: "OPS" },
              { id: "agents" as View, label: "ROSTER" },
              { id: "skills" as View, label: "LIBRARY" },
              { id: "projects" as View, label: "PROJECTS" },
              { id: "settings" as View, label: "CONFIG" },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => handleChangeView(item.id)}
                className={`min-h-14 px-2 py-2 text-[10px] font-semibold tracking-wide ${
                  view === item.id ? "bg-retro-green/15 text-retro-green" : ""
                }`}
                style={{
                  borderRight: "1px solid var(--th-border)",
                  ...(view !== item.id ? { color: "var(--th-text-secondary)" } : {}),
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </nav>
      )}

      {children}
    </div>
  </I18nProvider>
);
```

Key changes:
- `flex` → `flex flex-col` on the app shell (vertical instead of horizontal)
- Left sidebar removed from desktop layout (only kept for mobile overlay)
- `OctoOfficeTopBar` inserted at top
- `RetroHeader` removed entirely
- **Office view has TWO modes**: normal (MissionControl 3-column) and expanded (fullscreen Pixi canvas)
- `officeExpanded` state controls the toggle, "↗ Expand" / "↙ Collapse" buttons switch between modes
- When expanded: topbar, mobile header, and bottom nav all hide for immersive fullscreen
- AgentSidebar overlay only shows in expanded mode (MissionControl has its own AgentSidebarPanel)
- `Dashboard` component kept under `view === "dashboard"` as fallback (can be removed after migration)
- Mobile bottom nav: "OFFICE" is first, 7 tabs total

- [ ] **Step 3: Keep RetroSidebar import for mobile overlay**

The import for `RetroSidebar` stays because mobile still uses it for the hamburger menu overlay. This is intentional — the topbar is desktop-only.

- [ ] **Step 4: Verify desktop and mobile layouts**

Run: `pnpm dev`
- Desktop: Top bar with "Office" as first/active tab. 3-column MissionControl layout renders.
- Click "↗ Expand": Pixi canvas goes fullscreen, topbar hides. "↙ Collapse" returns to 3-column.
- Mobile: Hamburger → sidebar overlay still works. Bottom nav has "OFFICE" first.

- [ ] **Step 5: Commit**

```bash
git add src/app/AppMainLayout.tsx
git commit -m "$(cat <<'EOF'
feat: replace sidebar+header with OctoOfficeTopBar, office view becomes MissionControl

Office tab now renders MissionControl 3-column layout (agents, office canvas +
kanban + metrics, chat). "↗ Expand" toggles to fullscreen Pixi canvas.
Desktop nav moves from left sidebar to top bar.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Token Usage Hook

**Files:**
- Create: `src/hooks/useTokenUsage.ts`

- [ ] **Step 1: Create the hooks**

```tsx
import { useEffect, useState, useCallback } from "react";

interface TokenTotals {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

interface AgentTokenData {
  tasks: Array<{
    task_id: string;
    provider: string;
    model: string;
    input_tokens: number;
    output_tokens: number;
    recorded_at: number;
  }>;
  totals: TokenTotals;
}

interface ProviderTokenData {
  providers: Array<{
    provider: string;
    model: string;
    total_input: number;
    total_output: number;
    task_count: number;
  }>;
}

export function useAgentTokenUsage(agentId: string | null) {
  const [data, setData] = useState<AgentTokenData | null>(null);

  const refresh = useCallback(() => {
    if (!agentId) {
      setData(null);
      return;
    }
    fetch(`/api/ops/token-usage/by-agent/${agentId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [agentId]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 15_000);
    return () => clearInterval(interval);
  }, [refresh]);

  return data;
}

export function useProviderTokenUsage() {
  const [data, setData] = useState<ProviderTokenData | null>(null);

  const refresh = useCallback(() => {
    fetch("/api/ops/token-usage/by-provider")
      .then((res) => (res.ok ? res.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30_000);
    return () => clearInterval(interval);
  }, [refresh]);

  return data;
}

export function useBulkAgentTokenUsage(agentIds: string[]) {
  const [dataMap, setDataMap] = useState<Map<string, TokenTotals>>(new Map());

  useEffect(() => {
    if (agentIds.length === 0) return;

    const fetchAll = () => {
      Promise.all(
        agentIds.map((id) =>
          fetch(`/api/ops/token-usage/by-agent/${id}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((d: AgentTokenData | null) => [id, d?.totals ?? null] as const)
            .catch(() => [id, null] as const),
        ),
      ).then((results) => {
        const map = new Map<string, TokenTotals>();
        for (const [id, totals] of results) {
          if (totals) map.set(id, totals);
        }
        setDataMap(map);
      });
    };

    fetchAll();
    const interval = setInterval(fetchAll, 15_000);
    return () => clearInterval(interval);
  }, [agentIds.join(",")]);

  return dataMap;
}

export type { TokenTotals, AgentTokenData, ProviderTokenData };
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useTokenUsage.ts
git commit -m "$(cat <<'EOF'
feat: add useTokenUsage hooks for agent, provider, and bulk token data

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: TokenDonut + TokenBars Components

**Files:**
- Create: `src/components/mission-control/TokenDonut.tsx`
- Create: `src/components/mission-control/TokenBars.tsx`

- [ ] **Step 1: Create TokenDonut**

```tsx
interface TokenDonutProps {
  inputTokens: number;
  outputTokens: number;
  cacheTokens: number;
  budgetTotal?: number;
  size?: number;
}

export default function TokenDonut({
  inputTokens,
  outputTokens,
  cacheTokens,
  budgetTotal,
  size = 58,
}: TokenDonutProps) {
  const total = inputTokens + outputTokens + cacheTokens;
  const budget = budgetTotal ?? total;
  const pct = budget > 0 ? Math.min(100, Math.round((total / budget) * 100)) : 0;

  const r = 26;
  const C = 2 * Math.PI * r;
  const inputArc = budget > 0 ? (inputTokens / budget) * C : 0;
  const outputArc = budget > 0 ? (outputTokens / budget) * C : 0;
  const cacheArc = budget > 0 ? (cacheTokens / budget) * C : 0;

  // Offset so arcs start at 12 o'clock
  const startOffset = C * 0.25;

  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      {/* Background ring */}
      <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="5" />
      {/* Input (green) */}
      <circle
        cx="32" cy="32" r={r} fill="none"
        stroke="#34D399" strokeWidth="5"
        strokeDasharray={`${inputArc} ${C}`}
        strokeDashoffset={startOffset}
        strokeLinecap="round"
      />
      {/* Output (amber) */}
      <circle
        cx="32" cy="32" r={r} fill="none"
        stroke="#FBBF24" strokeWidth="5"
        strokeDasharray={`${outputArc} ${C}`}
        strokeDashoffset={startOffset - inputArc}
        strokeLinecap="round"
      />
      {/* Cache (gray) */}
      {cacheArc > 0 && (
        <circle
          cx="32" cy="32" r={r} fill="none"
          stroke="#3f3f46" strokeWidth="5"
          strokeDasharray={`${cacheArc} ${C}`}
          strokeDashoffset={startOffset - inputArc - outputArc}
          strokeLinecap="round"
        />
      )}
      {/* Center text */}
      <text x="32" y="29" textAnchor="middle" fill="var(--text-primary, #e4e4e7)"
        fontFamily="JetBrains Mono, monospace" fontSize="12" fontWeight="800">
        {pct}%
      </text>
      <text x="32" y="40" textAnchor="middle" fill="var(--text-muted, #71717a)"
        fontFamily="JetBrains Mono, monospace" fontSize="7" fontWeight="600">
        BUDGET
      </text>
    </svg>
  );
}
```

- [ ] **Step 2: Create TokenBars**

```tsx
interface TokenBarsProps {
  inputTokens: number;
  outputTokens: number;
  maxInput?: number;
  maxOutput?: number;
  budgetPct?: number;
}

export function formatTokens(n: number): string {
  if (n === 0) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export default function TokenBars({
  inputTokens,
  outputTokens,
  maxInput = 0,
  maxOutput = 0,
  budgetPct,
}: TokenBarsProps) {
  const inPct = maxInput > 0 ? Math.min(100, (inputTokens / maxInput) * 100) : (inputTokens > 0 ? 50 : 0);
  const outPct = maxOutput > 0 ? Math.min(100, (outputTokens / maxOutput) * 100) : (outputTokens > 0 ? 50 : 0);
  const isWarning = budgetPct != null && budgetPct >= 80;
  const isCritical = budgetPct != null && budgetPct >= 100;

  const barGradient = isCritical
    ? "linear-gradient(90deg, #EF4444, #F87171)"
    : isWarning
      ? "linear-gradient(90deg, #F97316, #FB923C)"
      : "linear-gradient(90deg, #10B981, #34D399)";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {/* IN bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "var(--text-muted)", width: 24, fontWeight: 700 }}>IN</span>
        <div style={{ flex: 1, height: 4, background: "rgba(255,255,255,0.04)", borderRadius: 2, overflow: "hidden" }}>
          <div style={{ width: `${inPct}%`, height: "100%", borderRadius: 2, background: barGradient, transition: "width 0.5s ease" }} />
        </div>
        <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "var(--text-secondary)", width: 36, textAlign: "right" as const, fontWeight: 600 }}>
          {formatTokens(inputTokens)}
        </span>
      </div>
      {/* OUT bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 9, color: "var(--text-muted)", width: 24, fontWeight: 700 }}>OUT</span>
        <div style={{ flex: 1, height: 4, background: "rgba(255,255,255,0.04)", borderRadius: 2, overflow: "hidden" }}>
          <div style={{ width: `${outPct}%`, height: "100%", borderRadius: 2, background: barGradient, transition: "width 0.5s ease" }} />
        </div>
        <span style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 10, color: "var(--text-secondary)", width: 36, textAlign: "right" as const, fontWeight: 600 }}>
          {formatTokens(outputTokens)}
        </span>
      </div>
      {/* Budget warning */}
      {isWarning && (
        <div style={{
          marginTop: 4, fontSize: 10, fontWeight: 600,
          fontFamily: "JetBrains Mono, monospace",
          color: isCritical ? "#EF4444" : "#F97316",
          background: isCritical ? "rgba(239,68,68,0.1)" : "rgba(249,115,22,0.1)",
          border: `1px solid ${isCritical ? "rgba(239,68,68,0.2)" : "rgba(249,115,22,0.2)"}`,
          borderRadius: 6, padding: "4px 8px",
        }}>
          {isCritical ? "🛑" : "⚠"} {budgetPct}% budget
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Verify both compile**

Run: `pnpm exec tsc --noEmit`
Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add src/components/mission-control/TokenDonut.tsx src/components/mission-control/TokenBars.tsx
git commit -m "$(cat <<'EOF'
feat: add TokenDonut and TokenBars components for token usage display

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: AgentSidebarPanel (Mission Left Column)

**Files:**
- Create: `src/components/mission-control/AgentSidebarPanel.tsx`

- [ ] **Step 1: Create the agent sidebar panel**

```tsx
import { useMemo } from "react";
import type { Agent } from "../../types";
import type { TokenTotals } from "../../hooks/useTokenUsage";
import TokenBars from "./TokenBars";
import AgentAvatar from "../AgentAvatar";

interface AgentSidebarPanelProps {
  agents: Agent[];
  tokenMap: Map<string, TokenTotals>;
  onAgentClick: (agent: Agent) => void;
}

const STATUS_ORDER: Record<string, number> = { working: 0, break: 1, idle: 2 };

export default function AgentSidebarPanel({ agents, tokenMap, onAgentClick }: AgentSidebarPanelProps) {
  const sorted = useMemo(
    () => [...agents].sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)),
    [agents],
  );

  const workingCount = agents.filter((a) => a.status === "working").length;

  return (
    <div
      style={{
        width: 270,
        flexShrink: 0,
        borderRight: "1px solid var(--border)",
        overflowY: "auto",
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: "var(--bg-surface-solid)",
      }}
    >
      {/* Header */}
      <div
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 8,
          color: "var(--text-muted)",
          letterSpacing: "0.08em",
          textTransform: "uppercase" as const,
          padding: "4px 4px 10px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        AGENTS
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            background: "rgba(52,211,153,0.12)",
            color: "#34D399",
            padding: "3px 10px",
            borderRadius: 10,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          {workingCount}/{agents.length}
        </span>
      </div>

      {/* Agent cards */}
      {sorted.map((agent) => {
        const isWorking = agent.status === "working";
        const isBreak = agent.status === "break";
        const tokens = tokenMap.get(agent.id);
        const statusColor = isWorking ? "#34D399" : isBreak ? "#FBBF24" : "var(--text-muted)";
        const statusLabel = isWorking ? "WORKING" : isBreak ? "BREAK" : "IDLE";

        return (
          <div
            key={agent.id}
            onClick={() => onAgentClick(agent)}
            style={{
              background: isWorking ? "rgba(52,211,153,0.03)" : "rgba(255,255,255,0.02)",
              border: `1px solid ${isWorking ? "rgba(52,211,153,0.18)" : "rgba(255,255,255,0.05)"}`,
              borderRadius: 10,
              padding: 12,
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            {/* Top row: avatar + name + provider */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <AgentAvatar agent={agent} size={32} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text-primary)" }}>{agent.name}</div>
                <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>{agent.role}</div>
              </div>
              <span
                style={{
                  marginLeft: "auto",
                  fontSize: 9,
                  color: "var(--text-secondary)",
                  background: "rgba(255,255,255,0.04)",
                  padding: "3px 8px",
                  borderRadius: 4,
                  border: "1px solid var(--border)",
                }}
              >
                {agent.cli_provider ?? "—"}
              </span>
            </div>

            {/* Status row */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <div
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: statusColor,
                  boxShadow: isWorking ? "0 0 8px rgba(52,211,153,0.5)" : "none",
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: "uppercase" as const,
                  letterSpacing: "0.04em",
                  color: statusColor,
                }}
              >
                {statusLabel}
              </span>
              {/* current_task_id exists on Agent — to show task title,
                 look it up from the tasks array passed via props or just show the ID */}
            </div>

            {/* Token bars */}
            <TokenBars
              inputTokens={tokens?.input_tokens ?? 0}
              outputTokens={tokens?.output_tokens ?? 0}
            />
          </div>
        );
      })}
    </div>
  );
}
```

Note: `AgentAvatar` is an existing component. Check that it exists at `src/components/AgentAvatar.tsx` or similar. If it doesn't exist as a standalone component, extract the avatar rendering from the existing sidebar or use a simple emoji fallback:

```tsx
// Fallback if AgentAvatar doesn't exist:
<div style={{
  width: 32, height: 32, borderRadius: 6, imageRendering: "pixelated" as const,
  display: "flex", alignItems: "center", justifyContent: "center",
  fontSize: 16, flexShrink: 0, border: "1px solid var(--border)",
  background: isWorking ? "rgba(52,211,153,0.08)" : "rgba(255,255,255,0.03)",
}}>
  {agent.avatar_emoji ?? "🤖"}
</div>
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
If `AgentAvatar` import fails, use the emoji fallback above.

- [ ] **Step 3: Commit**

```bash
git add src/components/mission-control/AgentSidebarPanel.tsx
git commit -m "$(cat <<'EOF'
feat: add AgentSidebarPanel with token bars for Mission view

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: MiniKanban (Mission Center — Board)

**Files:**
- Create: `src/components/mission-control/MiniKanban.tsx`

- [ ] **Step 1: Create the compact kanban component**

```tsx
import type { Agent, Task } from "../../types";
import { formatTokens } from "./TokenBars";

interface MiniKanbanProps {
  tasks: Task[];
  agents: Agent[];
  onTaskClick: (task: Task) => void;
  onFullBoard: () => void;
  onNewTask: () => void;
}

const COLUMNS = [
  { key: "inbox", label: "Inbox", color: "#71717a", bg: "rgba(161,161,170,0.06)" },
  { key: "planned", label: "Planned", color: "#60a5fa", bg: "rgba(59,130,246,0.06)" },
  { key: "in_progress", label: "In Progress", color: "#FBBF24", bg: "rgba(251,191,36,0.06)" },
  { key: "review", label: "Review", color: "#a855f7", bg: "rgba(168,85,247,0.06)" },
  { key: "done", label: "Done", color: "#34D399", bg: "rgba(52,211,153,0.06)" },
] as const;

export default function MiniKanban({ tasks, agents, onTaskClick, onFullBoard, onNewTask }: MiniKanbanProps) {
  const agentMap = new Map(agents.map((a) => [a.id, a]));
  const columnTasks = COLUMNS.map((col) => ({
    ...col,
    tasks: tasks.filter((t) => t.status === col.key).slice(0, col.key === "done" ? 2 : 5),
    count: tasks.filter((t) => t.status === col.key).length,
  }));

  return (
    <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--border)" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <span style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 8, color: "var(--text-muted)",
          letterSpacing: "0.08em", textTransform: "uppercase" as const,
        }}>
          Task Board
        </span>
        <span
          onClick={onFullBoard}
          style={{ fontSize: 10, color: "var(--text-muted)", cursor: "pointer", transition: "color 0.15s" }}
        >
          ↗ Full Board
        </span>
        <button
          onClick={onNewTask}
          style={{
            marginLeft: "auto",
            fontSize: 11,
            padding: "5px 14px",
            borderRadius: 6,
            background: "rgba(255,255,255,0.05)",
            color: "var(--text-secondary)",
            border: "1px solid rgba(255,255,255,0.08)",
            cursor: "pointer",
            fontWeight: 700,
            fontFamily: "'JetBrains Mono', monospace",
            transition: "all 0.15s",
          }}
        >
          + New Task
        </button>
      </div>

      {/* Columns */}
      <div style={{ display: "flex", gap: 10 }}>
        {columnTasks.map((col) => (
          <div key={col.key} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            {/* Column header */}
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.04em",
                textTransform: "uppercase" as const,
                padding: "6px 10px",
                borderRadius: 6,
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: col.bg,
                color: col.color,
              }}
            >
              {col.label}
              <span style={{ marginLeft: "auto", color: "var(--text-muted)", fontWeight: 600 }}>{col.count}</span>
            </div>
            {/* Cards */}
            {col.tasks.map((task) => {
              const agent = task.assigned_agent_id ? agentMap.get(task.assigned_agent_id) : null;
              const isActive = task.status === "in_progress" || task.status === "review";
              return (
                <div
                  key={task.id}
                  onClick={() => onTaskClick(task)}
                  style={{
                    background: "rgba(255,255,255,0.02)",
                    border: `1px solid ${isActive ? `${col.color}20` : "rgba(255,255,255,0.05)"}`,
                    borderRadius: 8,
                    padding: "10px 12px",
                    cursor: "pointer",
                    transition: "all 0.15s",
                    opacity: task.status === "done" ? 0.5 : 1,
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--text-primary)", fontWeight: 700, marginBottom: 4 }}>
                    {task.title}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>
                    {agent ? `${agent.avatar_emoji ?? "🤖"} ${agent.name}` : "Unassigned"}
                    {/* Note: Task type does not have token_usage_total.
                       To show per-task tokens, fetch via /api/ops/token-usage/by-task/:id
                       or skip token display in kanban cards for v1. */}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
```

Note: If `Task` type doesn't have `token_usage_total` or `avatar_emoji` fields, skip those parts or use fallback data. The task card token display is informational — gracefully degrade to not showing it if the data isn't available.

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Adjust any type mismatches (e.g., if `agent.avatar_emoji` doesn't exist on the `Agent` type, use `"🤖"` as default).

- [ ] **Step 3: Commit**

```bash
git add src/components/mission-control/MiniKanban.tsx
git commit -m "$(cat <<'EOF'
feat: add MiniKanban compact board for Mission view

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 11: MetricsStrip (Mission Center — Bottom)

**Files:**
- Create: `src/components/mission-control/MetricsStrip.tsx`

- [ ] **Step 1: Create the metrics strip**

```tsx
import type { Agent, Task, Department } from "../../types";
import type { ProviderTokenData } from "../../hooks/useTokenUsage";
import TokenDonut from "./TokenDonut";

interface MetricsStripProps {
  tasks: Task[];
  agents: Agent[];
  departments: Department[];
  providerData: ProviderTokenData | null;
}

export default function MetricsStrip({ tasks, agents, departments, providerData }: MetricsStripProps) {
  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const completedToday = tasks.filter(
    (t) => t.status === "done" && t.completed_at != null && nowMs - t.completed_at < dayMs,
  ).length;
  const completedWeek = tasks.filter(
    (t) => t.status === "done" && t.completed_at != null && nowMs - t.completed_at < dayMs * 7,
  ).length;

  const recent = [...tasks]
    .filter((t) => t.status === "done" || t.status === "cancelled")
    .sort((a, b) => (b.completed_at ?? b.updated_at) - (a.completed_at ?? a.updated_at))
    .slice(0, 25);
  const successRate = recent.length > 0
    ? Math.round((recent.filter((t) => t.status === "done").length / recent.length) * 100)
    : 0;

  const totalInput = providerData?.providers.reduce((s, p) => s + (p.total_input ?? 0), 0) ?? 0;
  const totalOutput = providerData?.providers.reduce((s, p) => s + (p.total_output ?? 0), 0) ?? 0;

  const deptCounts = departments.map((d) => ({
    name: d.name,
    count: agents.filter((a) => a.department_id === d.id && a.status === "working").length,
  }));

  const DEPT_COLORS = ["#34D399", "#FBBF24", "#F97316", "#EF4444", "#60a5fa", "#a855f7", "#ec4899", "#14b8a6"];

  const mc: React.CSSProperties = {
    flex: 1,
    background: "rgba(255,255,255,0.02)",
    border: "1px solid rgba(255,255,255,0.05)",
    borderRadius: 10,
    padding: 14,
  };
  const mcLabel: React.CSSProperties = {
    fontFamily: "'Press Start 2P', monospace",
    fontSize: 7,
    color: "var(--text-muted)",
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    marginBottom: 10,
  };

  return (
    <div style={{ padding: "16px 18px", display: "flex", gap: 12 }}>
      {/* Token Usage (wide) */}
      <div style={{ ...mc, flex: 2.5 }}>
        <div style={mcLabel}>Token Usage</div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <TokenDonut inputTokens={totalInput} outputTokens={totalOutput} cacheTokens={0} />
          <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 2 }}>
            <div><span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: "#34D399", marginRight: 6 }} />Input <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>{fmtK(totalInput)}</span></div>
            <div><span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: "#FBBF24", marginRight: 6 }} />Output <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>{fmtK(totalOutput)}</span></div>
          </div>
          {/* Provider breakdown */}
          {providerData && providerData.providers.length > 0 && (
            <div style={{ borderLeft: "1px solid var(--border)", paddingLeft: 14, marginLeft: 6, display: "flex", flexDirection: "column", gap: 5 }}>
              {providerData.providers.slice(0, 3).map((p) => (
                <div key={p.provider} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "var(--text-muted)" }}>
                  <span style={{ width: 48, fontWeight: 600 }}>{p.provider}</span>
                  <div style={{ flex: 1, height: 4, background: "rgba(255,255,255,0.04)", borderRadius: 2, overflow: "hidden", minWidth: 40 }}>
                    <div style={{ width: `${Math.min(100, totalInput > 0 ? (p.total_input / totalInput) * 100 : 0)}%`, height: "100%", borderRadius: 2, background: "linear-gradient(90deg, #34D399, #6EE7B7)" }} />
                  </div>
                  <span style={{ width: 36, textAlign: "right" as const, color: "var(--text-primary)", fontWeight: 700 }}>{fmtK(p.total_input + p.total_output)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Today */}
      <div style={mc}>
        <div style={mcLabel}>Today</div>
        <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1, color: "#34D399" }}>{completedToday}</div>
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>{completedWeek} this week</div>
      </div>

      {/* Success */}
      <div style={mc}>
        <div style={mcLabel}>Success</div>
        <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1, color: "var(--text-secondary)" }}>{successRate}%</div>
        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>last {recent.length} tasks</div>
      </div>

      {/* Departments */}
      <div style={mc}>
        <div style={mcLabel}>Departments</div>
        <div style={{ marginTop: 6 }}>
          {deptCounts.slice(0, 4).map((d, i) => (
            <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-secondary)", padding: "3px 0" }}>
              <span style={{ width: 64, fontWeight: 600 }}>{d.name}</span>
              <div style={{ flex: 1, height: 4, background: "rgba(255,255,255,0.04)", borderRadius: 2, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, d.count * 25)}%`, height: "100%", borderRadius: 2, background: DEPT_COLORS[i % DEPT_COLORS.length] }} />
              </div>
              <span style={{ width: 20, textAlign: "right" as const, color: "var(--text-primary)", fontWeight: 700 }}>{d.count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/mission-control/MetricsStrip.tsx
git commit -m "$(cat <<'EOF'
feat: add MetricsStrip with token donut, stats, and department bars

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 12: MissionChat (Right Column Wrapper)

**Files:**
- Create: `src/components/mission-control/MissionChat.tsx`

This wraps the existing chat infrastructure into the right column of the Mission view. It renders a simplified chat panel with Global/per-agent tabs.

- [ ] **Step 1: Create MissionChat**

```tsx
import { useState, useRef, useEffect } from "react";
import type { Agent, Message } from "../../types";

interface MissionChatProps {
  agents: Agent[];
  messages: Message[];
  onSendMessage: (text: string) => void;
}

export default function MissionChat({ agents, messages, onSendMessage }: MissionChatProps) {
  const [activeTab, setActiveTab] = useState("global");
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const filteredMessages = activeTab === "global"
    ? messages
    : messages.filter((m) => m.agent_id === activeTab || m.sender === "user");

  const workingAgents = agents.filter((a) => a.status === "working").slice(0, 3);
  const tabs = [
    { id: "global", label: "Global" },
    ...workingAgents.map((a) => ({ id: a.id, label: a.name })),
  ];

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInput("");
  };

  return (
    <div
      style={{
        width: 290,
        flexShrink: 0,
        borderLeft: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg-surface-solid)",
      }}
    >
      {/* Header */}
      <div style={{
        padding: "12px 14px",
        borderBottom: "1px solid var(--border)",
        display: "flex",
        alignItems: "center",
        gap: 6,
        flexShrink: 0,
      }}>
        <span style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 8, color: "var(--text-muted)",
          letterSpacing: "0.08em", textTransform: "uppercase" as const,
        }}>
          Team Chat
        </span>
        <div style={{ display: "flex", gap: 3, marginLeft: "auto" }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                fontSize: 10,
                padding: "4px 8px",
                borderRadius: 5,
                color: activeTab === tab.id ? "var(--text-primary)" : "var(--text-muted)",
                background: activeTab === tab.id ? "rgba(255,255,255,0.06)" : "transparent",
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
                fontFamily: "'JetBrains Mono', monospace",
                transition: "all 0.15s",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {filteredMessages.slice(-50).map((msg, i) => {
          const isUser = msg.sender === "user";
          return (
            <div
              key={msg.id ?? i}
              style={{
                maxWidth: "90%",
                padding: "8px 12px",
                borderRadius: 10,
                fontSize: 12,
                lineHeight: 1.5,
                alignSelf: isUser ? "flex-end" : "flex-start",
                background: isUser ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.04)",
                border: `1px solid ${isUser ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.06)"}`,
                color: isUser ? "var(--text-primary)" : "var(--text-secondary)",
                borderBottomRightRadius: isUser ? 3 : 10,
                borderBottomLeftRadius: isUser ? 10 : 3,
              }}
            >
              {!isUser && msg.agent_name && (
                <div style={{
                  fontSize: 9, fontWeight: 800, color: "var(--text-secondary)",
                  marginBottom: 3, textTransform: "uppercase" as const, letterSpacing: "0.04em",
                }}>
                  {msg.agent_name}
                </div>
              )}
              {msg.content}
            </div>
          );
        })}
      </div>

      {/* Input */}
      <div style={{ padding: 12, borderTop: "1px solid var(--border)", display: "flex", gap: 8, flexShrink: 0 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
          placeholder="Message agents..."
          style={{
            flex: 1,
            height: 38,
            background: "rgba(255,255,255,0.03)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "0 12px",
            fontSize: 12,
            color: "var(--text-primary)",
            outline: "none",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        />
        <button
          onClick={handleSend}
          style={{
            width: 38,
            height: 38,
            borderRadius: 8,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.1)",
            color: "var(--text-secondary)",
            fontSize: 15,
            fontWeight: 800,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "all 0.15s",
          }}
        >
          →
        </button>
      </div>
    </div>
  );
}
```

Note: The `Message` type may differ from what's shown here. Adjust field names (`sender`, `agent_name`, `content`, `agent_id`, etc.) to match the actual `Message` type in `src/types/index.ts`. If the existing chat infrastructure uses different patterns, this component can be adapted to wrap the existing `ChatPanel` component instead.

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Fix any type mismatches with the actual `Message` type.

- [ ] **Step 3: Commit**

```bash
git add src/components/mission-control/MissionChat.tsx
git commit -m "$(cat <<'EOF'
feat: add MissionChat wrapper for Mission view right column

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 13: MissionControl Layout (3-Column Shell)

**Files:**
- Create: `src/components/mission-control/MissionControl.tsx`

- [ ] **Step 1: Create the 3-column layout**

```tsx
import { useMemo } from "react";
import type { Agent, Department, Message, ServerAllocation, ServerNode, Task } from "../../types";
import { useBulkAgentTokenUsage, useProviderTokenUsage } from "../../hooks/useTokenUsage";
import AgentSidebarPanel from "./AgentSidebarPanel";
import MiniKanban from "./MiniKanban";
import MetricsStrip from "./MetricsStrip";
import MissionChat from "./MissionChat";
import RetroOfficeView from "../RetroOfficeView";

interface MissionControlProps {
  agents: Agent[];
  tasks: Task[];
  departments: Department[];
  servers: ServerNode[];
  serverAllocations: ServerAllocation[];
  messages: Message[];
  onAgentClick: (agent: Agent) => void;
  onSelectDepartment: (dept: Department) => void;
  onSelectServer: (server: ServerNode) => void;
  onTaskClick: (task: Task) => void;
  onNewTask: () => void;
  onFullBoard: () => void;
  onExpandOffice: () => void;  // Toggles to fullscreen Pixi canvas (officeExpanded state in AppMainLayout)
  onSendMessage: (text: string) => void;
}

export default function MissionControl({
  agents,
  tasks,
  departments,
  servers,
  serverAllocations,
  messages,
  onAgentClick,
  onSelectDepartment,
  onSelectServer,
  onTaskClick,
  onNewTask,
  onFullBoard,
  onExpandOffice,
  onSendMessage,
}: MissionControlProps) {
  const workingAgentIds = useMemo(
    () => agents.filter((a) => a.status === "working").map((a) => a.id),
    [agents],
  );
  const tokenMap = useBulkAgentTokenUsage(workingAgentIds);
  const providerData = useProviderTokenUsage();

  return (
    <div style={{ display: "flex", height: "100%" }}>
      {/* Left: Agent Sidebar (hidden on mobile) */}
      <div className="hidden lg:flex">
        <AgentSidebarPanel
          agents={agents}
          tokenMap={tokenMap}
          onAgentClick={onAgentClick}
        />
      </div>

      {/* Center: scrollable */}
      <div style={{ flex: 1, overflowY: "auto", minWidth: 0 }}>
        {/* Office View (260px) */}
        <div
          style={{
            height: 260,
            position: "relative",
            background: "linear-gradient(180deg, var(--bg-elevated) 0%, var(--bg-base) 100%)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          {/* Office label + pulse */}
          <div style={{
            position: "absolute", top: 10, left: 14, zIndex: 2,
            display: "flex", alignItems: "center", gap: 8,
          }}>
            <span style={{
              fontFamily: "'Press Start 2P', monospace",
              fontSize: 8, color: "var(--text-secondary)",
              letterSpacing: "0.06em", textTransform: "uppercase" as const,
            }}>
              OctoOffice
            </span>
            <div style={{
              width: 6, height: 6, borderRadius: "50%",
              background: "#34D399",
              boxShadow: "0 0 8px rgba(52,211,153,0.6)",
              animation: "pulse 2s infinite",
            }} />
          </div>

          {/* Expand button */}
          <button
            onClick={onExpandOffice}
            style={{
              position: "absolute", top: 8, right: 12, zIndex: 2,
              fontSize: 10, color: "var(--text-muted)",
              background: "rgba(255,255,255,0.03)",
              border: "1px solid var(--border)",
              padding: "5px 12px", borderRadius: 6, cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            ↗ Expand
          </button>

          {/* Pixi.js canvas */}
          <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <RetroOfficeView
              departments={departments}
              agents={agents}
              servers={servers}
              serverAllocations={serverAllocations}
              onSelectAgent={onAgentClick}
              onSelectServer={onSelectServer}
              onSelectDepartment={onSelectDepartment}
            />
          </div>
        </div>

        {/* Kanban */}
        <MiniKanban
          tasks={tasks}
          agents={agents}
          onTaskClick={onTaskClick}
          onFullBoard={onFullBoard}
          onNewTask={onNewTask}
        />

        {/* Metrics */}
        <MetricsStrip
          tasks={tasks}
          agents={agents}
          departments={departments}
          providerData={providerData}
        />
      </div>

      {/* Right: Chat (hidden on mobile) */}
      <div className="hidden xl:flex">
        <MissionChat
          agents={agents}
          messages={messages}
          onSendMessage={onSendMessage}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `pnpm exec tsc --noEmit`
Fix any type mismatches. The `RetroOfficeView` props must match its actual interface.

- [ ] **Step 3: Commit**

```bash
git add src/components/mission-control/MissionControl.tsx
git commit -m "$(cat <<'EOF'
feat: add MissionControl 3-column layout with office, kanban, metrics, chat

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 14: Wire Chat Messages into MissionControl

**Files:**
- Modify: `src/app/AppMainLayout.tsx`
- Modify: `src/App.tsx` (if needed to thread `messages` prop)

The MissionControl is already rendered in the office view (Task 6) but with `messages={[]}` and `onSendMessage={() => {}}` as placeholders. This task wires the real chat data.

- [ ] **Step 1: Thread messages and onSendMessage to AppMainLayout**

Check `App.tsx` for how `messages` and chat handlers are managed. They're currently passed to `AppOverlays` for the ChatPanel overlay. Add `messages` and a send handler to `AppMainLayoutProps`:

```tsx
// Add to AppMainLayoutProps interface:
messages: Message[];
onSendChatMessage: (content: string) => void;
```

- [ ] **Step 2: Pass real data to MissionControl in AppMainLayout**

Replace the placeholder props in the office view's MissionControl render:

```tsx
messages={messages}
onSendMessage={(text) => onSendChatMessage(text)}
```

- [ ] **Step 3: Update App.tsx to pass messages to AppMainLayout**

In `App.tsx`, add `messages` and a send handler to the `AppMainLayout` props. The messages state likely already exists — just thread it through.

- [ ] **Step 4: Verify chat works in Mission view**

Run: `pnpm dev`, check the right-column chat in the office view.
Expected: Messages appear in the chat panel. Sending a message works.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx src/app/AppMainLayout.tsx
git commit -m "$(cat <<'EOF'
feat: wire real chat messages into MissionControl right column

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 15: Remove XP System + Move Status Helpers

**Files:**
- Modify: `src/components/dashboard/model.tsx`

- [ ] **Step 1: Read model.tsx and identify what to keep**

Run: `cat src/components/dashboard/model.tsx`

Keep: `timeAgo()`, `STATUS_LABELS`, `DEPT_COLORS`, `taskStatusLabel()` and any other utility functions used elsewhere.

Remove: `RANK_TIERS`, `getRankTier()`, `XpBar`, `RankBadge`, any XP-related exports.

- [ ] **Step 2: Update STATUS_LABELS colors**

If STATUS_LABELS uses old purple accent colors, update to match new palette:

```tsx
export const STATUS_LABELS: Record<string, { color: string; dot: string }> = {
  inbox: { color: "bg-zinc-500/20 text-zinc-300 border-zinc-400/30", dot: "bg-zinc-400" },
  planned: { color: "bg-blue-500/15 text-blue-300 border-blue-400/30", dot: "bg-blue-400" },
  in_progress: { color: "bg-amber-500/15 text-amber-300 border-amber-400/30", dot: "bg-amber-400" },
  review: { color: "bg-purple-500/15 text-purple-300 border-purple-400/30", dot: "bg-purple-400" },
  done: { color: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30", dot: "bg-emerald-400" },
  pending: { color: "bg-orange-500/15 text-orange-300 border-orange-400/30", dot: "bg-orange-400" },
  cancelled: { color: "bg-red-500/15 text-red-300 border-red-400/30", dot: "bg-red-400" },
};
```

- [ ] **Step 3: Verify no broken imports**

Run: `grep -rn "RANK_TIERS\|getRankTier\|XpBar\|RankBadge" src/`
If any imports remain, remove them.

Run: `pnpm exec tsc --noEmit`
Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
refactor: remove XP/rank system, update status label colors

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 16: Delete Old Dashboard Components

**Files:**
- Delete: `src/components/dashboard/HeroSections.tsx`
- Delete: `src/components/dashboard/OpsSections.tsx`

- [ ] **Step 1: Verify no remaining imports**

Run: `grep -rn "DashboardHero\|DashboardStatsStrip\|DashboardLeaderboard\|DashboardLiveFeed\|DashboardDepartments\|AutonomousActivityFeed" src/`

If Dashboard.tsx (now the thin MissionControl wrapper) still imports these, remove those imports.

Check if `AutonomousActivityFeed` is used elsewhere. If it's only used in the old Dashboard, it can be removed. If it's also referenced from Ops tab or elsewhere, keep it.

- [ ] **Step 2: Delete unused files**

```bash
rm src/components/dashboard/HeroSections.tsx
rm src/components/dashboard/OpsSections.tsx
```

- [ ] **Step 3: Verify build passes**

Run: `pnpm exec tsc --noEmit && pnpm build`
Expected: Clean build, no errors.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
chore: remove old dashboard components (HeroSections, OpsSections)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 17: Restyle Overlays — Fix Remaining Color References

**Files:**
- Multiple overlay/modal components

The CSS variable swap (Tasks 1-2) handles most overlay restyling automatically because overlays use `var(--th-card-bg)`, `var(--border)`, etc. This task catches any hardcoded colors that slipped through.

- [ ] **Step 1: Search for remaining hardcoded colors in overlays**

Run: `grep -rn "#8b6cff\|#7c5cfc\|#5b3fd4\|#6d4adb\|#181830\|#212145\|rgb(124,92,252)" src/components/`

For each match:
- Replace purple hex values with `var(--accent)` or `#34D399`
- Replace old background colors with `var(--bg-base)` or `var(--bg-surface-solid)`

- [ ] **Step 2: Check notification dot colors**

In `RetroHeader.tsx:152`, the decision inbox notification dot uses `rgb(124,92,252)`. This was already fixed in Task 3, but verify:

```tsx
background: "var(--accent)",
```

- [ ] **Step 3: Verify all overlays render correctly**

Run: `pnpm dev` and open each overlay:
- [ ] ChatPanel
- [ ] DecisionInboxModal
- [ ] AgentDetail
- [ ] DepartmentDetail
- [ ] ServerConfigPanel
- [ ] TerminalPanel
- [ ] TaskReportPopup
- [ ] ReportHistory
- [ ] AgentStatusPanel
- [ ] OfficeRoomManager

Expected: Dark backgrounds, correct accent colors, all buttons functional.

- [ ] **Step 4: Commit if changes were made**

```bash
git add -A
git commit -m "$(cat <<'EOF'
fix: remove remaining hardcoded purple colors from overlay components

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 18: Restyle ChatPanel + Chat Sub-Components

**Files:**
- Modify: `src/components/chat-panel/model.ts`
- Modify: `src/components/ChatPanel.tsx`
- Modify: `src/components/chat-panel/ChatPanelHeader.tsx`
- Modify: `src/components/chat-panel/ChatMessageList.tsx`
- Modify: `src/components/chat-panel/ChatComposer.tsx`

The ChatPanel overlay is a heavily-used component. Most colors cascade via CSS vars, but it has its own `STATUS_COLORS` map and hardcoded styles that need manual fixing.

- [ ] **Step 1: Update STATUS_COLORS in chat-panel/model.ts**

Replace the `STATUS_COLORS` map (line 27-32):

```tsx
// Before:
export const STATUS_COLORS: Record<string, string> = {
  idle: "bg-green-400",
  working: "bg-blue-400",
  break: "bg-yellow-400",
  offline: "bg-gray-500",
};

// After:
export const STATUS_COLORS: Record<string, string> = {
  idle: "bg-zinc-400",
  working: "bg-emerald-400",
  break: "bg-amber-400",
  offline: "bg-zinc-500",
};
```

This matches the spec: working = green (#34D399/emerald), idle = muted gray, break = amber.

- [ ] **Step 2: Search for hardcoded colors in chat components**

Run: `grep -rn "#8b6cff\|#7c5cfc\|#181830\|#212145\|rgb(124,92,252)" src/components/chat-panel/ src/components/ChatPanel.tsx`

Replace any found with CSS variable equivalents.

- [ ] **Step 3: Verify ChatPanel styling matches new design**

Run: `pnpm dev`, open any agent chat.
Check:
- [ ] Header: agent name, status dot color correct (green=working, amber=break, gray=idle)
- [ ] Messages: neutral backgrounds (rgba whites), no purple accents
- [ ] Composer: input field + mode buttons use neutral styling
- [ ] Decision request rendering: option buttons use new accent colors
- [ ] Close button and backdrop use correct colors

- [ ] **Step 4: Restyle ChatPanel backgrounds to match MissionChat aesthetic**

The ChatPanel overlay should use the same visual language as the MissionChat component (Task 12):
- Background: `var(--bg-surface-solid)` / `#0f0f11`
- Message bubbles: `rgba(255,255,255,0.04)` (agent) / `rgba(255,255,255,0.06)` (user)
- Agent name in messages: `var(--text-secondary)` (muted gray, not accent-colored)
- Input: `rgba(255,255,255,0.03)` bg, `var(--border)` border
- Send button: neutral `rgba(255,255,255,0.08)` bg

If the ChatPanel already uses CSS variables for these, they'll cascade automatically. Only fix hardcoded values.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
fix: restyle ChatPanel and sub-components for new OctoOffice palette

Updates STATUS_COLORS mapping (working=emerald, idle=zinc, break=amber),
removes hardcoded purple accents, aligns with MissionChat visual language.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 19: Light Theme Fixes for index.part02.css Overrides

**Files:**
- Modify: `src/styles/index.part02.css`

The part02 file has many `[data-theme="light"]` overrides using `!important` for Tailwind utility classes. These reference old colors like `bg-purple-800 → #7c3aed`. Verify these still work with the new palette.

- [ ] **Step 1: Check part02 color overrides**

Read through `src/styles/index.part02.css` and verify all light theme overrides make sense with the new palette. The overrides for green, red, blue, amber, cyan status buttons should still be correct. The purple overrides should match the new `--accent-review` color.

- [ ] **Step 2: Test light mode across all views**

Run: `pnpm dev`, toggle to light mode. Check:
- [ ] Mission tab
- [ ] Tasks tab (kanban headers, status badges)
- [ ] Roster tab
- [ ] Settings tab
- [ ] All overlays

Expected: Readable text, correct contrast, no invisible elements, emerald accents visible.

- [ ] **Step 3: Fix any issues found and commit**

```bash
git add -A
git commit -m "$(cat <<'EOF'
fix: update light theme overrides for new color palette

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Task 20: Final Verification

- [ ] **Step 1: Run linter**

Run: `pnpm lint`
Fix any issues.

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Fix any type errors.

- [ ] **Step 3: Run all tests**

Run: `pnpm test`
All must pass. If tests reference removed components (DashboardHero, DashboardLeaderboard, etc.), update or remove those tests.

- [ ] **Step 4: Build**

Run: `pnpm build`
Must succeed.

- [ ] **Step 5: Manual smoke test — every view**

Check every view and overlay:
- [ ] Office tab (home): 3-column layout — agents sidebar, office canvas + kanban + metrics, chat panel
- [ ] "↗ Expand" in office → fullscreen Pixi canvas with AgentSidebar + "↙ Collapse" button
- [ ] "↙ Collapse" → returns to 3-column layout, topbar reappears
- [ ] Click department in embedded office canvas → DepartmentDetail overlay
- [ ] Click agent in left sidebar → AgentDetail overlay
- [ ] Tasks tab: kanban board, graph editor (all 4 modes), filters, create task modal
- [ ] Ops tab: OperationsCenter renders with new colors
- [ ] Roster tab: add/edit/delete agents, departments
- [ ] Library tab: skills browser
- [ ] Projects tab: project list
- [ ] Settings tab: all 11+ sub-tabs
- [ ] Topbar buttons: announcements, decision inbox, pack selector (via dropdown), theme toggle, language cycle
- [ ] Mobile: hamburger nav, bottom nav, responsive layout (Mission stacks vertically)
- [ ] Light/dark theme toggle — every view checked in both modes
- [ ] No "Office Zero" text visible anywhere
- [ ] No purple (#8b6cff, #7c5cfc) colors visible anywhere

- [ ] **Step 6: Commit any final fixes**

```bash
git add -A
git commit -m "$(cat <<'EOF'
feat: complete OctoOffice rebrand and dashboard redesign

Full visual redesign: near-black dark theme, emerald accent system,
topbar navigation, 3-column Mission Control with embedded office view,
kanban board, token usage metrics, and team chat.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>
EOF
)"
```
