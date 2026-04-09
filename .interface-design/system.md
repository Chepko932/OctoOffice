# Office Zero Design System

Extracted from active stylesheets (part01-05) on 2026-03-30.

## Direction

Retro pixel-art office simulator. Dense, information-rich UI with a dark indigo-navy base. Depth comes from hard offset shadows and borders — not glassmorphism or blur (except modal overlays). Typography mixes pixel display fonts with Inter for readability.

## Color Palette

### CSS Custom Properties (source of truth: `src/styles/index.part01.css`)

#### Dark Theme (`:root` / `[data-theme="dark"]`)

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#181830` | Page background |
| `--bg-surface` | `rgba(255,255,255,0.04)` | Card/panel surfaces |
| `--bg-surface-solid` | `#212145` | Opaque surface variant |
| `--bg-surface-hover` | `rgba(255,255,255,0.07)` | Hover state |
| `--bg-active` | `rgba(255,255,255,0.09)` | Active/pressed state |
| `--bg-glow` | `rgba(255,255,255,0.12)` | Emphasis glow |
| `--border` | `rgba(255,255,255,0.1)` | Default border |
| `--border-strong` | `rgba(255,255,255,0.18)` | Emphasized border |
| `--text-primary` | `#eeeef2` | Primary text |
| `--text-secondary` | `rgba(255,255,255,0.55)` | Secondary text |
| `--text-muted` | `rgba(255,255,255,0.32)` | Muted/disabled text |
| `--text-dim` | `rgba(255,255,255,0.18)` | Dimmest text |
| `--accent` | `#8b6cff` | Primary accent (purple) |
| `--accent-dim` | `rgba(139,108,255,0.14)` | Accent background tint |
| `--accent-glow` | `rgba(139,108,255,0.22)` | Accent glow |
| `--accent-subtle` | `rgba(139,108,255,0.08)` | Subtle accent hint |
| `--status-working` | `#10b981` | Active/working status |
| `--status-idle` | `rgba(255,255,255,0.15)` | Idle status |

#### Light Theme (`[data-theme="light"]`)

| Token | Value | Usage |
|-------|-------|-------|
| `--bg-base` | `#f8f7f4` | Page background (warm off-white) |
| `--bg-surface-solid` | `#ffffff` | Card surfaces |
| `--text-primary` | `#1a1a2e` | Primary text |
| `--accent` | `#6d4adb` | Accent (deeper purple) |
| `--status-working` | `#059669` | Active status |

#### Tailwind Retro Tokens (`@theme` block)

| Token | Value | Usage |
|-------|-------|-------|
| `retro-dark` | `#181830` | Base dark |
| `retro-border` | `#2e2e54` | Retro border |
| `retro-green` | `#4ade80` | Success/positive |
| `retro-yellow` | `#facc15` | Warning/caution |
| `retro-red` | `#ef4444` | Error/danger |
| `retro-blue` | `#3b82f6` | Info/links |
| `retro-text` | `#e2e8f0` | Default text |

## Spacing

- **Base**: 4px (standard Tailwind grid)
- **Scale**: 0.5 (2px), 1 (4px), 1.5 (6px), 2 (8px), 2.5 (10px), 3 (12px), 3.5 (14px), 4 (16px), 5 (20px), 6 (24px), 8 (32px)
- **Common body padding**: `p-3` / `p-4` / `p-5`
- **Common gaps**: `gap-1`, `gap-1.5`, `gap-2`, `gap-3`, `gap-4`
- Half-steps (1.5, 2.5, 3.5) are acceptable and frequently used

## Border Radius

| Token | Value | Usage | Frequency |
|-------|-------|-------|-----------|
| `rounded-lg` | 8px | **Primary** — buttons, cards, inputs, panels | 307x |
| `rounded-md` | 6px | Secondary — small elements, badges | 131x |
| `rounded-full` | 9999px | Pill — status dots, avatars, filter pills | 92x |
| `rounded-xl` | 12px | Large — modals, large cards | 66x |
| `rounded-sm` | 4px | Rare — avoid | 1x |

CSS custom property scale: `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 10px`, `--radius-full: 9999px`

## Depth

**Strategy: Hard shadows + borders**

No glassmorphism on components. Backdrop blur only on modal overlays.

| Token | Value | Usage |
|-------|-------|-------|
| `--shadow-hard-sm` | `1px 1px 0px` | Subtle retro depth |
| `--shadow-hard` | `2px 2px 0px` | Default card/panel shadow |
| `--shadow-hard-lg` | `3px 3px 0px` | Hover lift |
| `--shadow-hard-xl` | `4px 4px 0px` | Emphasis |
| `--shadow-card` | `0 1px 2px rgba(0,0,0,0.25)` | Standard card shadow |
| `--shadow-modal` | `0 8px 32px rgba(0,0,0,0.5)` | Modal overlay shadow |
| `--shadow-retro` | `2px 2px 0px rgba(0,0,0,0.3)` | Pixel-art accent shadow |

**Borders are primary depth cue**: `border-1px` + `var(--border)` or `var(--th-card-border)` on every card/panel.

**Modal overlays only**: `backdrop-blur-sm` + `bg-black/50`

## Typography

### Font Families

| Token | Stack | Usage |
|-------|-------|-------|
| `--font-pixel` / `--font-retro` | `"Upheaval TT BRK", "Press Start 2P", system-ui` | Section headers, badges, brand labels |
| `--font-sans` | `"Inter", system-ui, sans-serif` | All body text |
| `--font-mono` | `"JetBrains Mono", monospace` | Code, terminal output, stats |

### Text Sizes

| Class | Size | Usage | Frequency |
|-------|------|-------|-----------|
| `text-[10px]` | 10px | Micro-labels, badge text | 220x |
| `text-xs` | 12px | **Primary body text** | 701x |
| `text-sm` | 14px | Secondary/larger body | 267x |
| `text-base` | 16px | Occasional headers | 19x |
| `text-lg` | 18px | Section titles | 20x |

This is an extremely dense UI. `text-xs` is the workhorse, not a de-emphasis size.

### Font Weights

| Class | Weight | Usage | Frequency |
|-------|--------|-------|-----------|
| `font-medium` | 500 | **Primary weight** — labels, body | 238x |
| `font-semibold` | 600 | Emphasis — headers, active states | 148x |
| `font-bold` | 700 | Strong emphasis — rare | 34x |

## Component Patterns

### Buttons

```
Primary:    rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white
            shadow transition hover:bg-blue-500 active:scale-95
Action:     min-h-10 rounded-lg bg-{color}-700 px-2 py-2 text-xs font-medium
            text-white transition hover:bg-{color}-600
Secondary:  rounded-lg border px-3 py-2 text-xs transition hover:text-white
            (border/color from CSS variables)
Tiny:       px-2 py-1.5 text-[10px] font-medium
```

- **Min height**: `min-h-10` (40px) for standard touch targets
- **Design system class**: `.ao-btn` uses pixel font, uppercase, `tracking-[0.1em]`

### Cards

```
Standard:   rounded-xl border p-3.5 shadow-sm transition hover:shadow-md
            background: var(--th-card-bg)
            border: var(--th-card-border)
```

- **Design system class**: `.ao-card` uses `--shadow-hard`, `--radius-lg`
- Always use CSS variable theming for bg/border, not raw Tailwind color classes

### Modals

```
Overlay:    fixed inset-0 z-50 flex items-center justify-center
            bg-black/50 backdrop-blur-sm
Body:       rounded-lg border p-5 shadow-xl
            max-w-sm to max-w-[480px]
            max-h-[85vh] overflow-hidden
            background: var(--th-card-bg)
```

### Inputs

```
Standard:   rounded-lg border px-2 py-1.5 text-xs outline-none transition
            focus:border-blue-500
            min-h-10
            background: var(--th-input-bg)
            border: var(--th-input-border)
```

### Badges

```
Standard:   rounded-full px-2 py-0.5 text-xs font-medium
            bg-{color}-900/60 text-{color}-200
Micro:      rounded px-1.5 py-0.5 text-[10px] font-semibold
```

- **Design system class**: `.ao-badge` uses pixel font, uppercase, `tracking-[0.05em]`

### Tabs / Toggles

```
Tab:        flex-1 py-2.5 text-sm font-medium transition-colors
Active:     text-blue-400 border-b-2 border-blue-400
Toggle:     flex flex-1 items-center justify-center gap-1 rounded-lg
            px-2 py-1.5 text-xs font-medium transition-colors
```

### Section Headers

```
Standard:   text-xs font-semibold uppercase tracking-wider
            color: var(--text-secondary)
```

## Animation

- **Interactive elements**: `transition` or `transition-colors` on virtually all interactive elements
- **Hover**: color shift (`hover:bg-*`), lift (`translateY(-1px)`), shadow increase
- **Press**: `active:scale-95` on primary buttons
- **Retro animations**: `agent-bounce`, `kpi-pop`, `crown-wiggle`, `sparkle-spin` (defined in part03/04)
- **Loading**: `shimmer`, `typing-dots`, `pulse-ring`

## Rules

1. **Use CSS custom properties for theming** — never hardcode colors that should respond to light/dark toggle
2. **`text-xs` is body text** — this UI is dense by design, don't upsize
3. **Hard shadows for depth** — no soft shadows or blur on components (modal overlays excepted)
4. **`rounded-lg` is default** — use `rounded-xl` only for modals/large containers
5. **Borders are primary depth** — every card/panel gets `border-1px` + CSS variable color
6. **Pixel font for brand** — section headers, badges, nav labels; Inter for everything else
7. **Light mode via part02** — light theme overrides live in `index.part02.css`; always verify changes in both themes
