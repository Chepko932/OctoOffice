# voxyz-Inspired Full UI Redesign

**Date:** 2026-03-28
**Status:** Approved
**Inspiration:** [voxyz.space](https://www.voxyz.space/)

## Summary

Full visual redesign of Office Zero's UI inspired by voxyz.space's playful, chunky aesthetic — adapted with the Upheaval TT pixel font and subtle asymmetric border radii. Covers all components: sidebar, header, cards, buttons, modals, task board, dashboard, settings, loading screen. Dual-mode (dark + light) with theme toggle preserved.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Scope | Full redesign | All components get the new style |
| Color mode | Dual (dark + light) | Preserves existing theme toggle, both in voxyz style |
| Border asymmetry | Subtle (10-16px variance) | Gives voxyz personality without visual noise on dense views |
| Pixel font | Upheaval TT (BRK) | Blocky uppercase pixel font, good readability, strong character |
| Font usage | Headlines + UI controls | Upheaval for logo, titles, tabs, buttons, badges, status labels; Inter for body text |
| Shadows | Hard offset shadows | 4-6px solid offset, voxyz signature element |
| Border width | 2-3px solid | Chunky feel matching voxyz |

## Color Palette

### Dark Mode

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#1a1a2e` | Page background |
| `--bg-surface` | `rgba(255,255,255,0.04)` | Card/panel backgrounds |
| `--bg-surface-solid` | `#222236` | Sidebar, header, agent panel |
| `--border` | `rgba(255,255,255,0.12)` | Default borders |
| `--border-strong` | `rgba(255,255,255,0.18)` | Hover/active borders |
| `--text-primary` | `#f0f0f0` | Primary text |
| `--text-secondary` | `rgba(255,255,255,0.55)` | Body text, descriptions |
| `--text-muted` | `rgba(255,255,255,0.3)` | Meta info, timestamps |
| `--accent` | `#8b5cf6` | Primary accent (periwinkle) |
| `--shadow-hard` | `rgba(0,0,0,0.4)` | Hard shadow color |

### Light Mode

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#f5f0e8` | Page background (warm beige) |
| `--bg-surface` | `rgba(0,0,0,0.03)` | Card/panel backgrounds |
| `--bg-surface-solid` | `#faf7f2` | Sidebar, header, agent panel |
| `--border` | `rgba(0,0,0,0.12)` | Default borders |
| `--border-strong` | `rgba(0,0,0,0.18)` | Hover/active borders |
| `--text-primary` | `#2d2d2d` | Primary text (ink black) |
| `--text-secondary` | `rgba(0,0,0,0.55)` | Body text |
| `--text-muted` | `rgba(0,0,0,0.35)` | Meta info |
| `--accent` | `#8b6e4e` | Primary accent (warm brown) |
| `--shadow-hard` | `rgba(0,0,0,0.15)` | Hard shadow color |

### Agent Colors (shared across themes)

| Agent Role | Color | Usage |
|-----------|-------|-------|
| Development | `#10b981` (emerald) | Dev tasks, active status |
| QA/Review | `#f59e0b` (amber) | Review tasks, warnings |
| Design | `#8b5cf6` (violet) | Design tasks, accent |
| DevSecOps | `#f43f5e` (rose) | Security, errors |
| Knowledge | `#0ea5e9` (sky) | Docs, knowledge tasks |

## Typography

### Font Stack

```
--font-pixel: "Upheaval TT BRK", "Press Start 2P", system-ui;  /* Display/UI */
--font-sans: "Inter", system-ui, sans-serif;                      /* Body */
--font-mono: "JetBrains Mono", monospace;                          /* Code */
```

### Font Loading

Upheaval TT is freeware but not on Google Fonts. Self-host the `.ttf` file:
- Download from a trusted font source (e.g., dafont.com)
- Place at `public/fonts/upheaval-tt-brk.ttf`
- Define `@font-face` in CSS with `font-display: swap`
- Fallback chain: Upheaval -> Press Start 2P (already loaded) -> system-ui

### Usage Map

| Element | Font | Size | Weight | Transform |
|---------|------|------|--------|-----------|
| Logo | Upheaval | 13-14px | - | uppercase |
| Section titles | Upheaval | 12-14px | - | uppercase, letter-spacing: 2px |
| Card titles | Upheaval | 10-11px | - | uppercase, letter-spacing: 1.5px |
| Nav items | Upheaval | 10px | - | uppercase, letter-spacing: 1px |
| Tab labels | Upheaval | 9-10px | - | uppercase, letter-spacing: 1.5px |
| Badges/status | Upheaval | 8-9px | - | uppercase, letter-spacing: 1px |
| Buttons | Upheaval | 10px | - | uppercase, letter-spacing: 2px |
| Body text | Inter | 11-13px | 400/500 | normal |
| Meta/timestamps | Inter | 10px | 400 | normal |
| Code blocks | JetBrains Mono | 12px | 400 | normal |

## Border System

### Asymmetric Radii

Each card/panel gets a subtly different border-radius using a set of predefined variants. This avoids visual monotony while keeping the variance controlled.

```css
/* Subtle asymmetric radius variants (10-16px variance) */
--radius-asym-1: 10px 14px 10px 12px / 12px 10px 14px 10px;
--radius-asym-2: 12px 10px 14px 10px / 10px 14px 10px 12px;
--radius-asym-3: 14px 10px 12px 10px / 10px 12px 10px 14px;
--radius-asym-4: 10px 12px 10px 14px / 14px 10px 12px 10px;

/* Smaller elements (badges, small buttons) */
--radius-asym-sm-1: 6px 8px 6px 7px;
--radius-asym-sm-2: 7px 6px 8px 6px;
--radius-asym-sm-3: 8px 6px 7px 6px;

/* Standard radii (for inputs, tooltips - keep symmetric) */
--radius-sm: 4px;
--radius-md: 6px;
--radius-lg: 8px;
```

### Application Strategy

- **Cards/panels:** Cycle through `--radius-asym-1` to `--radius-asym-4` using CSS `:nth-child()` selectors
- **Sidebar items, small buttons:** Use `--radius-asym-sm-*` variants
- **Inputs, tooltips, dropdowns:** Keep standard symmetric radii for usability
- **Modals:** Use a single asymmetric radius (e.g., `--radius-asym-1`)

### Border Width

- Cards, panels, sidebar: `2px solid`
- Active/hover cards: `2px solid` with stronger border color
- Buttons (primary): `2px solid`
- Inputs: `2px solid`

## Shadow System

```css
/* Hard offset shadows (voxyz signature) */
--shadow-hard-sm: 3px 3px 0px var(--shadow-hard);   /* Badges, small elements */
--shadow-hard: 4px 4px 0px var(--shadow-hard);       /* Cards, buttons */
--shadow-hard-lg: 6px 6px 0px var(--shadow-hard);    /* Hover state, modals */
--shadow-hard-xl: 8px 8px 0px var(--shadow-hard);    /* Elevated modals, dropdowns */
```

### Hover Behavior

```css
.card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-hard-lg);       /* 4px -> 6px on hover */
  border-color: var(--border-strong);
}

.button:hover {
  transform: translateY(-1.5px);
  box-shadow: var(--shadow-hard-lg);
}

.button:active {
  transform: translateY(1px);
  box-shadow: var(--shadow-hard-sm);       /* Press-down effect */
}
```

## Component Specifications

### Sidebar (`RetroSidebar.tsx`)

- Width: 190-210px (keep current)
- Background: `--bg-surface-solid`
- Border right: `2px solid var(--border)`
- Logo: Upheaval font, 13px, uppercase, letter-spacing 3px
- Nav items: Upheaval 10px, uppercase, letter-spacing 1px
- Active item: Left border glow (`3px solid var(--accent)`), accent color text
- Nav item border-radius: `--radius-asym-sm-*` cycling

### Header (`RetroHeader.tsx`)

- Height: 48-56px (keep current)
- Background: `--bg-surface-solid`
- Border bottom: `2px solid var(--border)`
- Tab labels: Upheaval 9px, uppercase
- Active tab: `background: var(--accent)`, hard shadow `3px 3px`
- Badges: Upheaval 8px, uppercase, colored borders

### Task Cards

- Background: `--bg-surface`
- Border: `2px solid var(--border)`
- Border-radius: Cycle `--radius-asym-1` through `--radius-asym-4` via `:nth-child(4n+X)`
- Shadow: `--shadow-hard` (4px 4px)
- Hover: `translateY(-2px)`, shadow grows to 6px 6px
- Title: Upheaval, agent-role color
- Body: Inter 11px
- Badge: Upheaval 8px in colored pill

### Buttons

- Font: Upheaval 10px, uppercase, letter-spacing 2px
- Border: `2px solid`
- Border-radius: `--radius-asym-sm-1`
- Primary: `background: var(--accent)`, white text, hard shadow
- Secondary: transparent, accent border, accent text
- Hover: translateY(-1.5px), shadow grows
- Active: translateY(1px), shadow shrinks (press effect)

### Modals

- Backdrop: `rgba(0,0,0,0.6)` with `backdrop-filter: blur(8px)`
- Modal: `--bg-surface-solid`, `--radius-asym-1`, `--shadow-hard-xl`
- Title: Upheaval
- Close button: Upheaval "X"

### Agent Sidebar (`AgentSidebar.tsx`)

- Width: 180-220px (keep current collapsible behavior)
- Agent names: Upheaval 9px, uppercase
- Status dots: Keep current pulse-glow animation
- Row hover: `background: var(--surface)`

### Loading Screen (`AppLoadingScreen.tsx`)

- Full screen, `--bg-base`
- Logo: Upheaval, large (20-24px), uppercase, centered
- Subtitle: Inter, muted
- Animation: Keep bounce, add subtle hard-shadow pulse

### Dashboard / Stats

- KPI cards: Asymmetric borders, hard shadows, Upheaval labels
- Charts: Keep current, adjust border/background colors to new palette

### Settings Panel

- Tab labels: Upheaval
- Form inputs: `2px solid var(--border)`, symmetric radius, Inter font
- Section titles: Upheaval, accent color

## Migration Strategy

This is a CSS-layer change, not a structural refactoring. The approach:

1. **Update CSS custom properties** in `src/index.css` (part01) — new palette, shadows, radii, font vars
2. **Add Upheaval font** — `@font-face` declaration, `.ttf` file in `public/fonts/`
3. **Update design system classes** — `.ao-card`, `.ao-panel`, `.ao-btn`, `.ao-badge`, `.ao-modal`, `.retro-panel`
4. **Update component inline styles** — Replace hardcoded values with CSS variable references where they use inline styles
5. **Add asymmetric radius cycling** — CSS `:nth-child` rules for cards
6. **Update light mode overrides** — New light palette in `index.part02.css`
7. **Test both themes** — Verify all views in dark and light mode

### Files to Modify

| File | Changes |
|------|---------|
| `public/fonts/upheaval-tt-brk.ttf` | New file: font asset |
| `src/index.css` | Import font, update CSS vars |
| `src/styles/index.part01.css` | Design system classes, shadow system, radius system |
| `src/styles/index.part02.css` | Light mode overrides with new palette |
| `index.html` | Add font preload hint |
| `src/components/RetroSidebar.tsx` | Upheaval font on nav items/logo |
| `src/components/RetroHeader.tsx` | Upheaval font on tabs/badges |
| `src/components/AgentSidebar.tsx` | Upheaval font on agent names |
| `src/app/AppLoadingScreen.tsx` | Upheaval logo, new animation |
| `src/components/agent-manager/AgentCard.tsx` | New card styles |
| `src/components/TaskBoard.tsx` | Card asymmetric radii |
| `src/components/DepartmentDetail.tsx` | Updated card/badge styles |
| `src/components/settings/` | Tab labels, section titles |
| `src/components/Dashboard.tsx` | KPI cards with new style |

### What Stays the Same

- Component structure and React logic — untouched
- Pixi.js office view — untouched (already pixel-art)
- WebSocket/API layer — untouched
- Animation keyframes — keep existing, add shadow pulse variants
- `image-rendering: pixelated` — stays globally

## Testing

- Visual regression: Check every view in both themes
- Responsive: Verify mobile header/nav still works
- Accessibility: Ensure contrast ratios meet WCAG AA in both modes
- Font loading: Verify Upheaval loads with fallback chain
- Pixi.js: Confirm office view unaffected
