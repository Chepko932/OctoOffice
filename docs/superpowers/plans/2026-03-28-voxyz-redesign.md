# voxyz-Inspired Full UI Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign Office Zero's full UI with voxyz.space-inspired chunky borders, hard offset shadows, Upheaval TT pixel font, subtle asymmetric radii, and dual dark/light theme.

**Architecture:** Pure CSS-layer and inline-style update — no component structure changes. Update CSS custom properties (colors, shadows, radii, fonts) in `src/styles/index.part01.css`, then update each component's styling to use the new design tokens. Font self-hosted in `public/fonts/`.

**Tech Stack:** CSS Custom Properties, Upheaval TT BRK font (self-hosted .ttf), Tailwind CSS v4, React inline styles.

**Spec:** `docs/superpowers/specs/2026-03-28-voxyz-redesign-design.md`

---

## File Structure

| File | Action | Responsibility |
|------|--------|---------------|
| `public/fonts/upheaval-tt-brk.ttf` | Create | Upheaval TT font asset |
| `index.html` | Modify | Font preload hint |
| `src/styles/index.part01.css` | Modify | @font-face, CSS custom properties (colors, shadows, radii, fonts), design system classes |
| `src/styles/index.part02.css` | Modify | Light mode palette update |
| `src/components/RetroSidebar.tsx` | Modify | Upheaval font on logo/nav, chunky borders, hard shadows |
| `src/components/RetroHeader.tsx` | Modify | Upheaval font on tabs/badges, chunky borders |
| `src/components/AgentSidebar.tsx` | Modify | Upheaval font on agent names/status, card styling |
| `src/app/AppLoadingScreen.tsx` | Modify | Upheaval logo, new animation |
| `src/components/agent-manager/AgentCard.tsx` | Modify | New card styling with asymmetric radii |
| `src/components/DepartmentDetail.tsx` | Modify | Updated card/badge styles |

---

### Task 1: Add Upheaval TT Font Asset

**Files:**
- Create: `public/fonts/upheaval-tt-brk.ttf`

- [ ] **Step 1: Create fonts directory and download Upheaval TT**

```bash
mkdir -p public/fonts
# Download Upheaval TT BRK from dafont (freeware)
curl -L "https://dl.dafont.com/dl/?f=upheaval" -o /tmp/upheaval.zip
unzip -o /tmp/upheaval.zip -d /tmp/upheaval
cp /tmp/upheaval/upheavtt.ttf public/fonts/upheaval-tt-brk.ttf
rm -rf /tmp/upheaval /tmp/upheaval.zip
```

If the download fails, manually place the `.ttf` file at `public/fonts/upheaval-tt-brk.ttf`. The font is freeware and available from dafont.com under "Upheaval".

- [ ] **Step 2: Verify font file exists**

```bash
ls -la public/fonts/upheaval-tt-brk.ttf
```

Expected: File exists, ~30-60KB in size.

- [ ] **Step 3: Commit**

```bash
git add public/fonts/upheaval-tt-brk.ttf
git commit -m "chore: add Upheaval TT BRK pixel font asset"
```

---

### Task 2: Update CSS Custom Properties and Design System (Dark Mode)

**Files:**
- Modify: `src/styles/index.part01.css:1-101` (font import, @theme, :root variables, design system classes)
- Modify: `index.html:8-10` (font preload)

- [ ] **Step 1: Add @font-face and update @theme font import**

In `src/styles/index.part01.css`, replace line 1 (the Google Fonts import) and lines 4-16 (the @theme block):

```css
@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Press+Start+2P&family=JetBrains+Mono:wght@400;700&display=swap");
@import "tailwindcss";

@font-face {
  font-family: "Upheaval TT BRK";
  src: url("/fonts/upheaval-tt-brk.ttf") format("truetype");
  font-display: swap;
}

@theme {
  --font-pixel: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --font-retro: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --font-mono: "JetBrains Mono", monospace;
  --font-sans: "Inter", system-ui, sans-serif;

  --color-retro-dark: #1a1a2e;
  --color-retro-border: #2d3047;
  --color-retro-green: #4ade80;
  --color-retro-yellow: #facc15;
  --color-retro-red: #ef4444;
  --color-retro-blue: #3b82f6;
  --color-retro-text: #e2e8f0;
}
```

- [ ] **Step 2: Update dark mode CSS custom properties**

Replace the `:root, [data-theme="dark"]` block (lines 18-85) with new voxyz-inspired tokens:

```css
:root,
[data-theme="dark"] {
  /* ── voxyz Design Tokens ── */
  --bg-base: #1a1a2e;
  --bg-surface: rgba(255, 255, 255, 0.04);
  --bg-surface-solid: #222236;
  --bg-surface-hover: rgba(255, 255, 255, 0.07);
  --bg-active: rgba(255, 255, 255, 0.09);
  --bg-glow: rgba(255, 255, 255, 0.12);
  --border: rgba(255, 255, 255, 0.12);
  --border-strong: rgba(255, 255, 255, 0.18);
  --text-primary: #f0f0f0;
  --text-secondary: rgba(255, 255, 255, 0.55);
  --text-muted: rgba(255, 255, 255, 0.3);
  --text-dim: rgba(255, 255, 255, 0.2);
  --accent: #8b5cf6;
  --accent-dim: rgba(139, 92, 246, 0.15);
  --accent-glow: rgba(139, 92, 246, 0.25);
  --accent-subtle: rgba(139, 92, 246, 0.08);
  --status-working: #10b981;
  --status-working-glow: rgba(16, 185, 129, 0.3);
  --status-working-bg: rgba(16, 185, 129, 0.1);
  --status-idle: rgba(255, 255, 255, 0.2);

  /* ── Asymmetric border radii (subtle 10-16px variance) ── */
  --radius-asym-1: 10px 14px 10px 12px / 12px 10px 14px 10px;
  --radius-asym-2: 12px 10px 14px 10px / 10px 14px 10px 12px;
  --radius-asym-3: 14px 10px 12px 10px / 10px 12px 10px 14px;
  --radius-asym-4: 10px 12px 10px 14px / 14px 10px 12px 10px;
  --radius-asym-sm-1: 6px 8px 6px 7px;
  --radius-asym-sm-2: 7px 6px 8px 6px;
  --radius-asym-sm-3: 8px 6px 7px 6px;

  /* ── Hard offset shadows (voxyz signature) ── */
  --shadow-hard-color: rgba(0, 0, 0, 0.4);
  --shadow-hard-sm: 3px 3px 0px var(--shadow-hard-color);
  --shadow-hard: 4px 4px 0px var(--shadow-hard-color);
  --shadow-hard-lg: 6px 6px 0px var(--shadow-hard-color);
  --shadow-hard-xl: 8px 8px 0px var(--shadow-hard-color);

  /* ���─ Backward-compatible aliases ── */
  --th-bg-primary: var(--bg-base);
  --th-bg-secondary: var(--bg-base);
  --th-bg-surface: var(--bg-surface-solid);
  --th-bg-surface-hover: var(--bg-surface-hover);
  --th-bg-header: var(--bg-surface-solid);
  --th-bg-sidebar: var(--bg-surface-solid);
  --th-border: var(--border);
  --th-border-strong: var(--border-strong);
  --th-text-primary: var(--text-primary);
  --th-text-secondary: var(--text-secondary);
  --th-text-muted: var(--text-muted);
  --th-text-heading: var(--text-primary);
  --th-card-bg: var(--bg-surface-solid);
  --th-card-bg-hover: var(--bg-surface-hover);
  --th-card-border: var(--border);
  --th-panel-bg: var(--bg-surface-solid);
  --th-input-bg: var(--bg-base);
  --th-input-border: var(--border);
  --th-input-focus-border: var(--accent);
  --th-label-color: var(--text-secondary);
  --th-accent-glow: var(--accent-subtle);
  --th-focus-ring: var(--accent);
  --th-scrollbar-thumb: var(--border-strong);
  --th-scrollbar-thumb-hover: rgba(255, 255, 255, 0.2);
  --th-danger-bg: #ef4444;
  --th-danger-text: #ffffff;

  /* ── Fonts ─��� */
  --th-font-display: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --th-font-pixel: "Upheaval TT BRK", "Press Start 2P", system-ui;
  --th-font-body: "Inter", system-ui, sans-serif;
  --th-font-mono: "JetBrains Mono", monospace;

  /* ── Radii (keep standard for inputs/tooltips) ── */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-full: 9999px;

  /* ── Legacy soft shadows (keep for charts/graphs) ── */
  --shadow-card: 0 1px 3px rgba(0, 0, 0, 0.3), 0 1px 2px rgba(0, 0, 0, 0.2);
  --shadow-card-hover: 0 4px 12px rgba(0, 0, 0, 0.35);
  --shadow-panel: 0 2px 8px rgba(0, 0, 0, 0.25);
  --shadow-modal: 0 8px 32px rgba(0, 0, 0, 0.5);
  --shadow-retro: 3px 3px 0px rgba(0, 0, 0, 0.5);

  image-rendering: pixelated;
}
```

- [ ] **Step 3: Update design system component classes**

Replace the `.ao-card`, `.ao-panel`, `.ao-modal`, `.ao-badge`, `.ao-btn`, and legacy classes (lines 175-324) with voxyz-styled versions:

```css
@layer components {
  .ao-card {
    background: var(--th-card-bg);
    border: 2px solid var(--th-card-border);
    border-radius: var(--radius-asym-1);
    padding: 1.25rem;
    box-shadow: var(--shadow-hard);
    transition:
      box-shadow 0.2s ease,
      transform 0.15s ease,
      border-color 0.15s ease;
  }
  .ao-card:hover {
    box-shadow: var(--shadow-hard-lg);
    transform: translateY(-2px);
    border-color: var(--th-border-strong);
  }
  .ao-card:nth-child(4n + 2) { border-radius: var(--radius-asym-2); }
  .ao-card:nth-child(4n + 3) { border-radius: var(--radius-asym-3); }
  .ao-card:nth-child(4n + 4) { border-radius: var(--radius-asym-4); }
  .ao-card--flat {
    box-shadow: none;
  }
  .ao-card--flat:hover {
    box-shadow: none;
    transform: none;
  }

  .ao-panel {
    background: var(--th-panel-bg);
    border: 2px solid var(--th-card-border);
    border-radius: var(--radius-asym-1);
    padding: 1.25rem;
    box-shadow: var(--shadow-hard-sm);
  }

  .ao-modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .ao-modal {
    background: var(--th-card-bg);
    border: 2px solid var(--th-card-border);
    border-radius: var(--radius-asym-1);
    box-shadow: var(--shadow-hard-xl);
    max-height: 90vh;
    overflow-y: auto;
  }

  .ao-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    font-size: 0.6875rem;
    font-weight: 600;
    font-family: var(--th-font-pixel);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    border-radius: var(--radius-asym-sm-1);
    border: 1px solid;
  }

  .ao-input {
    background: var(--th-input-bg);
    border: 2px solid var(--th-input-border);
    border-radius: var(--radius-sm);
    padding: 0.5rem 0.75rem;
    color: var(--th-text-primary);
    font-size: 0.875rem;
    font-family: var(--th-font-body);
    transition: border-color 0.15s ease;
    width: 100%;
  }
  .ao-input:focus {
    border-color: var(--th-input-focus-border);
    outline: none;
  }
  .ao-input::placeholder {
    color: var(--th-text-muted);
  }

  .ao-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-asym-sm-1);
    font-size: 0.75rem;
    font-weight: 600;
    font-family: var(--th-font-pixel);
    text-transform: uppercase;
    letter-spacing: 0.1em;
    transition: all 0.2s ease;
    cursor: pointer;
    border: 2px solid transparent;
  }
  .ao-btn--primary {
    background: var(--accent);
    color: #ffffff;
    border-color: var(--accent);
    box-shadow: var(--shadow-hard);
  }
  .ao-btn--primary:hover {
    transform: translateY(-1.5px);
    box-shadow: var(--shadow-hard-lg);
  }
  .ao-btn--primary:active {
    transform: translateY(1px);
    box-shadow: var(--shadow-hard-sm);
  }
  .ao-btn--secondary {
    background: transparent;
    border-color: var(--th-border);
    color: var(--th-text-secondary);
  }
  .ao-btn--secondary:hover {
    background: var(--th-bg-surface-hover);
    border-color: var(--th-border-strong);
    color: var(--th-text-primary);
    transform: translateY(-1.5px);
    box-shadow: var(--shadow-hard);
  }
  .ao-btn--secondary:active {
    transform: translateY(1px);
    box-shadow: none;
  }

  /* ── Legacy aliases ── */
  .retro-panel {
    background: var(--th-card-bg);
    border: 2px solid var(--th-card-border);
    border-radius: var(--radius-asym-1);
    box-shadow: var(--shadow-hard);
  }

  .retro-badge {
    @apply px-2 py-1 text-[10px] font-bold uppercase tracking-wider;
    font-family: var(--th-font-pixel);
    border-radius: var(--radius-asym-sm-1);
  }

  .retro-badge-working {
    @apply px-2 py-1 text-[10px] font-bold uppercase tracking-wider;
    font-family: var(--th-font-pixel);
    background: var(--status-working-bg);
    color: var(--status-working);
    border: 1px solid rgba(16, 185, 129, 0.2);
    border-radius: var(--radius-asym-sm-1);
  }

  .retro-badge-idle {
    @apply px-2 py-1 text-[10px] font-bold uppercase tracking-wider;
    font-family: var(--th-font-pixel);
    background: rgba(255, 255, 255, 0.06);
    color: var(--text-muted);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: var(--radius-asym-sm-2);
  }

  .retro-progress-bg {
    @apply h-3 w-full relative overflow-hidden;
    background: var(--th-card-border);
    border: 2px solid rgba(45, 48, 71, 0.5);
    border-radius: var(--radius-sm);
  }

  .retro-progress-fill {
    @apply h-full bg-retro-green transition-all duration-500;
    border-radius: var(--radius-sm);
    box-shadow: inset -2px 0 0 rgba(0, 0, 0, 0.3);
  }
}
```

- [ ] **Step 4: Add font preload to index.html**

In `index.html`, add a preload link after line 7 (the favicon link):

```html
    <link rel="preload" href="/fonts/upheaval-tt-brk.ttf" as="font" type="font/ttf" crossorigin />
```

- [ ] **Step 5: Verify build compiles**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit
```

Expected: No type errors.

- [ ] **Step 6: Commit**

```bash
git add src/styles/index.part01.css index.html
git commit -m "feat: update CSS design system with voxyz-inspired tokens, hard shadows, asymmetric radii, and Upheaval font"
```

---

### Task 3: Update Light Mode Palette

**Files:**
- Modify: `src/styles/index.part01.css:103-157` (light mode token block)

- [ ] **Step 1: Update the `[data-theme="light"]` block**

Replace the `[data-theme="light"]` CSS custom properties block with the new voxyz light palette:

```css
[data-theme="light"] {
  /* ── voxyz Light Design Tokens ── */
  --bg-base: #f5f0e8;
  --bg-surface: rgba(0, 0, 0, 0.03);
  --bg-surface-solid: #faf7f2;
  --bg-surface-hover: rgba(0, 0, 0, 0.04);
  --bg-active: rgba(0, 0, 0, 0.07);
  --bg-glow: rgba(0, 0, 0, 0.09);
  --border: rgba(0, 0, 0, 0.12);
  --border-strong: rgba(0, 0, 0, 0.18);
  --text-primary: #2d2d2d;
  --text-secondary: rgba(0, 0, 0, 0.55);
  --text-muted: rgba(0, 0, 0, 0.35);
  --text-dim: rgba(0, 0, 0, 0.16);
  --accent: #8b6e4e;
  --accent-dim: rgba(139, 110, 78, 0.12);
  --accent-glow: rgba(139, 110, 78, 0.25);
  --accent-subtle: rgba(139, 110, 78, 0.07);
  --status-working: #059669;
  --status-working-glow: rgba(5, 150, 105, 0.25);
  --status-working-bg: rgba(5, 150, 105, 0.1);
  --status-idle: rgba(0, 0, 0, 0.15);

  /* ── Hard shadow for light mode ── */
  --shadow-hard-color: rgba(0, 0, 0, 0.15);

  /* ── Aliases auto-resolve via var() inheritance ── */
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
  --th-card-bg-hover: rgba(255, 255, 255, 0.5);
  --th-card-border: var(--border);
  --th-panel-bg: var(--bg-surface-solid);
  --th-input-bg: rgba(255, 255, 255, 0.4);
  --th-input-border: var(--border);
  --th-input-focus-border: var(--accent);
  --th-label-color: var(--text-secondary);
  --th-accent-glow: var(--accent-subtle);
  --th-focus-ring: var(--accent);
  --th-scrollbar-thumb: var(--border-strong);
  --th-scrollbar-thumb-hover: rgba(0, 0, 0, 0.2);
  --th-danger-bg: #dc2626;
  --th-danger-text: #ffffff;

  --shadow-card: 0 1px 3px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-card-hover: 0 4px 12px rgba(0, 0, 0, 0.1);
  --shadow-panel: 0 2px 8px rgba(0, 0, 0, 0.06);
  --shadow-modal: 0 8px 32px rgba(0, 0, 0, 0.15);
  --shadow-retro: 3px 3px 0px rgba(0, 0, 0, 0.1);
}
```

- [ ] **Step 2: Verify the app renders in light mode**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/styles/index.part01.css
git commit -m "feat: update light mode palette with voxyz warm beige theme"
```

---

### Task 4: Update RetroSidebar Component

**Files:**
- Modify: `src/components/RetroSidebar.tsx`

- [ ] **Step 1: Update sidebar container styling**

In `RetroSidebar.tsx`, update the `<nav>` element's style prop (around line 143-148). Change `borderRight` from `1px` to `2px`:

```tsx
style={{
  width: 210,
  background: "var(--bg-surface-solid)",
  borderRight: "2px solid var(--border)",
  padding: "14px 0",
}}
```

- [ ] **Step 2: Update logo text to use pixel font**

Update the logo `<h1>` element (around line 156-161). Change `font-retro` class styling and size:

```tsx
<h1
  className="font-pixel leading-none"
  style={{ fontSize: 14, letterSpacing: "3px", color: "var(--text-primary)" }}
>
  OFFICE
</h1>
<span
  className="font-pixel block mt-1.5"
  style={{ fontSize: 10, color: "var(--accent)", opacity: 0.7, letterSpacing: "3px" }}
>
  ZERO
</span>
```

- [ ] **Step 3: Update nav item styling to pixel font**

Update the nav button style prop (around line 178-186):

```tsx
style={{
  fontSize: 11,
  fontWeight: 600,
  fontFamily: "var(--th-font-pixel)",
  textTransform: "uppercase" as const,
  padding: "10px 12px",
  letterSpacing: "1.5px",
  color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
  background: isActive ? "var(--accent-subtle)" : "transparent",
  borderLeft: "3px solid " + (isActive ? "var(--accent)" : "transparent"),
  boxShadow: isActive ? "0 0 16px rgba(139,92,246,0.06)" : "none",
}}
```

- [ ] **Step 4: Update logo section bottom border**

Update the logo container div's `borderBottom` (around line 153):

```tsx
style={{ borderBottom: "2px solid var(--border)" }}
```

- [ ] **Step 5: Update connection status border**

Update the connection status container's `borderTop` (around line 202):

```tsx
style={{ borderTop: "2px solid var(--border)" }}
```

- [ ] **Step 6: Verify app renders correctly**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add src/components/RetroSidebar.tsx
git commit -m "feat: update RetroSidebar with Upheaval pixel font and voxyz styling"
```

---

### Task 5: Update RetroHeader Component

**Files:**
- Modify: `src/components/RetroHeader.tsx`

- [ ] **Step 1: Update button base class**

Replace the `btnBase` string (around line 74-77) with voxyz-styled version:

```tsx
const btnBase =
  "inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-all duration-200" +
  " border-2 border-[var(--border)]" +
  " bg-[var(--bg-surface-solid)] text-[var(--text-secondary)]" +
  " hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] hover:-translate-y-0.5";
```

Add a `style` prop on each button using `btnBase` to set the pixel font and asymmetric radius:

```tsx
style={{ borderRadius: "6px 8px 6px 7px", fontFamily: "var(--th-font-pixel)", textTransform: "uppercase", letterSpacing: "1px", fontSize: "9px" }}
```

- [ ] **Step 2: Update header container styling**

Update the `<header>` element's style (around line 81-82). Change border to `2px`:

```tsx
style={{
  background: "var(--bg-surface-solid)",
  borderColor: "var(--border)",
  borderBottomWidth: "2px",
}}
```

- [ ] **Step 3: Update dropdown menu styling**

Update the dropdown div's style (around line 123-124) to use voxyz shadows and borders:

```tsx
style={{
  background: "var(--bg-surface-solid)",
  border: "2px solid var(--border)",
  borderRadius: "var(--radius-asym-sm-1)",
  boxShadow: "var(--shadow-hard-lg)",
}}
```

- [ ] **Step 4: Update time display to pixel font**

Update the time `<span>` (around line 161):

```tsx
<span
  className="text-xs font-bold"
  style={{ color: "var(--accent)", fontFamily: "var(--th-font-pixel)", letterSpacing: "1px" }}
>
  {formatTime(time)}
</span>
```

- [ ] **Step 5: Verify build**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add src/components/RetroHeader.tsx
git commit -m "feat: update RetroHeader with Upheaval pixel font and voxyz button styling"
```

---

### Task 6: Update AgentSidebar Component

**Files:**
- Modify: `src/components/AgentSidebar.tsx`

- [ ] **Step 1: Update sidebar container border**

Update the `<aside>` element style (around line 25-26). Change `borderLeft` to `2px`:

```tsx
style={{
  width: collapsed ? 32 : 220,
  background: "var(--bg-surface-solid)",
  borderLeft: "2px solid var(--border)",
  padding: collapsed ? "14px 6px" : "14px 10px",
  transition: "width 200ms ease, padding 200ms ease",
}}
```

- [ ] **Step 2: Update "TEAM STATUS" header to pixel font**

Update the header label (around line 28-30):

```tsx
<span
  style={{
    fontSize: 10,
    color: "var(--text-muted)",
    letterSpacing: "2px",
    whiteSpace: "nowrap",
    fontFamily: "var(--th-font-pixel)",
    textTransform: "uppercase",
  }}
>
  TEAM STATUS
</span>
```

Remove the `className="font-retro"` and use inline `fontFamily` instead.

- [ ] **Step 3: Update header bottom border**

Update the header container's `borderBottom` (around line 27):

```tsx
style={{ borderBottom: collapsed ? "none" : "2px solid var(--border)" }}
```

- [ ] **Step 4: Update agent card styling**

Update the agent card div style (around line 39-40) to use asymmetric radii and 2px borders:

```tsx
style={{
  background: "var(--bg-surface)",
  border: `2px solid ${isWorking ? "rgba(16,185,129,0.15)" : "var(--border)"}`,
  borderRadius: "var(--radius-asym-sm-1)",
  padding: 10,
  boxShadow: "var(--shadow-hard-sm)",
  transition: "all 0.2s ease",
}}
```

- [ ] **Step 5: Find and update agent name styling to pixel font**

Search for agent name rendering in the component (likely an element displaying `agent.name`). Add pixel font:

```tsx
style={{
  fontFamily: "var(--th-font-pixel)",
  fontSize: 9,
  textTransform: "uppercase",
  letterSpacing: "1px",
  color: "var(--text-primary)",
}}
```

- [ ] **Step 6: Verify build**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add src/components/AgentSidebar.tsx
git commit -m "feat: update AgentSidebar with Upheaval font and voxyz card styling"
```

---

### Task 7: Update AppLoadingScreen

**Files:**
- Modify: `src/app/AppLoadingScreen.tsx`

- [ ] **Step 1: Replace the loading screen content**

Replace the entire component body in `AppLoadingScreen.tsx`:

```tsx
import { I18nProvider } from "../i18n";

interface AppLoadingScreenProps {
  language: string;
  title: string;
  subtitle: string;
}

export default function AppLoadingScreen({ language, title, subtitle }: AppLoadingScreenProps) {
  return (
    <I18nProvider language={language}>
      <div className="h-screen flex items-center justify-center" style={{ background: "var(--th-bg-primary)" }}>
        <div className="text-center">
          <div
            className="mb-6 animate-agent-bounce"
            style={{
              fontFamily: "var(--th-font-pixel)",
              fontSize: 28,
              letterSpacing: "4px",
              color: "var(--accent)",
              textShadow: "4px 4px 0px var(--shadow-hard-color, rgba(0,0,0,0.4))",
            }}
          >
            OFFICE ZERO
          </div>
          <div
            className="text-sm font-medium"
            style={{ color: "var(--th-text-secondary)", fontFamily: "var(--th-font-body)" }}
          >
            {title}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--th-text-muted)" }}>
            {subtitle}
          </div>
        </div>
      </div>
    </I18nProvider>
  );
}
```

- [ ] **Step 2: Verify build**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/app/AppLoadingScreen.tsx
git commit -m "feat: update loading screen with Upheaval pixel logo and voxyz text shadow"
```

---

### Task 8: Update AgentCard Component

**Files:**
- Modify: `src/components/agent-manager/AgentCard.tsx`

- [ ] **Step 1: Read AgentCard.tsx to understand current styling**

```bash
# Read the component to understand its structure
```

Read `src/components/agent-manager/AgentCard.tsx` — identify all inline `style` props and className values related to borders, shadows, border-radius, and font.

- [ ] **Step 2: Update card container**

Find the main card wrapper (likely a `div` with `style={{ background: "var(--th-card-bg)", border: "1px solid var(--th-card-border)" }}`). Update to:

```tsx
style={{
  background: "var(--th-card-bg)",
  border: "2px solid var(--th-card-border)",
  borderRadius: "var(--radius-asym-1)",
  boxShadow: "var(--shadow-hard)",
  transition: "all 0.2s ease",
}}
```

Add hover behavior via onMouseEnter/onMouseLeave or CSS class if the component already uses one.

- [ ] **Step 3: Update agent name to pixel font**

Find the agent name element and add pixel font styling:

```tsx
style={{
  fontFamily: "var(--th-font-pixel)",
  fontSize: 11,
  textTransform: "uppercase",
  letterSpacing: "1.5px",
}}
```

- [ ] **Step 4: Update role/status badges**

Find badge elements and update to use the pixel font and asymmetric radii:

```tsx
style={{
  fontFamily: "var(--th-font-pixel)",
  fontSize: 8,
  textTransform: "uppercase",
  letterSpacing: "1px",
  borderRadius: "6px 8px 6px 7px",
  border: "1px solid",
}}
```

- [ ] **Step 5: Verify build**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add src/components/agent-manager/AgentCard.tsx
git commit -m "feat: update AgentCard with voxyz hard shadows, asymmetric radii, and pixel font"
```

---

### Task 9: Update DepartmentDetail Component

**Files:**
- Modify: `src/components/DepartmentDetail.tsx`

- [ ] **Step 1: Read DepartmentDetail.tsx**

```bash
# Read the component
```

Read `src/components/DepartmentDetail.tsx` — identify card/badge/title styling.

- [ ] **Step 2: Update department title to pixel font**

Find the department name heading and update:

```tsx
style={{
  fontFamily: "var(--th-font-pixel)",
  fontSize: 14,
  textTransform: "uppercase",
  letterSpacing: "2px",
  color: "var(--accent)",
}}
```

- [ ] **Step 3: Update agent cards within the department view**

Update card borders to `2px`, add hard shadows and asymmetric radii matching Task 8.

- [ ] **Step 4: Update close button styling**

If there's a close/back button, update to pixel font with hard shadow:

```tsx
style={{
  fontFamily: "var(--th-font-pixel)",
  borderRadius: "6px 8px 6px 7px",
  border: "2px solid var(--border)",
  boxShadow: "var(--shadow-hard-sm)",
}}
```

- [ ] **Step 5: Verify build**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add src/components/DepartmentDetail.tsx
git commit -m "feat: update DepartmentDetail with voxyz styling"
```

---

### Task 10: Visual QA and Final Adjustments

**Files:**
- Potentially any previously modified file

- [ ] **Step 1: Start the dev server**

```bash
pnpm dev
```

- [ ] **Step 2: Visual check — Dark Mode**

Open `http://localhost:8800` in a browser. Check each view:
- Sidebar: Upheaval font on logo and nav items, 2px borders, active glow
- Header: Pixel font on tabs, 2px borders, hard shadows on buttons
- TaskBoard: Asymmetric card radii cycling, hard shadows, hover effects
- Agent Sidebar: Pixel font on agent names, 2px card borders
- Loading Screen: Upheaval "OFFICE ZERO" with text shadow
- Modals: 2px borders, asymmetric radii, large hard shadow
- Settings: Section titles in pixel font

- [ ] **Step 3: Visual check — Light Mode**

Toggle to light mode. Verify:
- Warm beige (`#f5f0e8`) base background
- Brown (`#8b6e4e`) accent color
- Softer hard shadows (`rgba(0,0,0,0.15)`)
- Readable text contrast

- [ ] **Step 4: Fix any visual issues found**

Common issues to look for:
- Text overflow due to wider pixel font
- Badge/button sizing needs padding adjustment
- Shadow clipping on cards near edges
- Color contrast failing in light mode

- [ ] **Step 5: Run linting and type check**

```bash
pnpm lint && pnpm exec tsc --noEmit
```

- [ ] **Step 6: Run unit tests**

```bash
pnpm test
```

- [ ] **Step 7: Final commit**

```bash
git add -A
git commit -m "fix: visual polish and adjustments for voxyz redesign"
```
