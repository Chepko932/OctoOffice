# OfficeView Redesign — Design Spec

**Date:** 2026-03-29
**Status:** Draft
**Approach:** Evolutionary Upgrade (existing Tiled Map + PixiJS architecture)

## Overview

The OfficeView transitions from a passive visualization to an interactive workspace. Three pillars:

1. **In-World Panels** — Agent/Department/Server details render directly in the PixiJS canvas
2. **Ambient Life** — Particle effects, department auras, and visual feedback make the office feel alive
3. **New Color Palette** — Light & warm aesthetic replacing the dark retro theme

The existing architecture (Tiled Map, hooks, pathfinding, collision grid) is preserved. Changes are additive.

## 1. In-World Panels

### Concept

Clicking an agent, department zone, or server in the canvas opens a floating panel directly next to the clicked element — inside the PixiJS world. This replaces the current behavior where clicks open full-screen overlays that obscure the office.

### Panel Types

**Agent Panel** (click on agent sprite):
- Header: Agent name + pulsing status indicator (green/yellow/gray)
- Body: Current task name + progress bar, CLI provider icon, elapsed time
- Actions: "Logs", "Chat", "Stop/Start" buttons
- Connection line: 1px `pixelLine` from panel to agent sprite

**Department Panel** (click on department zone):
- Header: Department name + agent count
- Body: List of agents with status badges, active task count, activity level indicator
- Replaces current `DepartmentDetail` overlay

**Server Panel** (click on server):
- Header: Server name + LED status
- Body: Allocated agent, current load, uptime
- Replaces current `ServerDetail` overlay

### Behavior

- Only one panel open at a time — clicking a second element closes the first
- Panel position follows the target element (updated in ticker loop)
- Panel auto-repositions to stay within canvas bounds (flip left/right if near edge)
- Close via: click on empty canvas area, ESC key, or click on another element
- Panel content updates in real-time via WebSocket-driven state changes

### Implementation (PixiJS v8)

- Each panel is a `Container` with child `Graphics` (background), `BitmapText` (labels), and interactive `Container` children (buttons)
- Use `Render Layers` to ensure panels render above all map content (furniture, walls) regardless of the agent's z-position
- Use `pixelLine` for the connection line — stays 1px at all zoom levels
- Use `BitmapText` for dynamic text (timer, status) — cheaper to update than canvas `Text`
- Buttons use `eventMode: "static"` with `cursor: "pointer"`
- Cache panel background via `cacheAsTexture()` — only re-render on data change, not every frame
- Action buttons ("Logs", "Chat") dispatch to existing overlay system as a conscious user action

### Panel Sizing

- Agent panel: ~160x120px (canvas pixels, scales with zoom)
- Department panel: ~200x160px
- Server panel: ~140x100px
- All sizes adapt based on content length

## 2. Ambient Life & Visual Effects

### Layer 1 — Agent Activity (per-agent)

| Agent Status | Visual Effect |
|-------------|--------------|
| Working | Typing particles: 3-4 small pixel dots rising from head, fading out over ~1s |
| Break | Coffee steam: sine-wave particles drifting upward, warm color (0xd4a574) |
| Idle | Subtle alpha oscillation on sprite (0.7 → 1.0, 2s period) |
| In meeting | Soft glow ring around meeting room border |

All agent particles use the `ParticleContainer` with lightweight `Particle` objects. Particle count per agent: 3-6 at any time.

### Layer 2 — Department Auras

Each department zone gets a visual indicator of its activity level:

- **High activity** (multiple agents working): Subtle warm `ColorMatrixFilter` (slight saturation boost). Radial gradient glow (PixiJS `Graphics` with alpha 0.1-0.15) around the department zone.
- **Low activity** (agents idle/on break): Slight desaturation via `ColorMatrixFilter`
- **No activity**: Neutral — no filter applied

Filters are recalculated only on agent status changes, not per frame. Applied via `container.filters` on each department zone container.

### Layer 3 — Ambient World Particles

Global `ParticleContainer` with ~50-100 particles for world ambiance:

- **Dust motes**: Slow-drifting semi-transparent dots through "light beams" (predefined areas)
- **Server LEDs**: Randomized alpha flicker on server indicator dots (0.6-1.0 range)
- **Desk screens**: Small rectangles on agent desks that cycle through 2-3 colors (simulating monitor activity)

### Performance Budget

- All ambient particles in a single `ParticleContainer` (GPU-batched, near-zero CPU cost)
- Department `ColorMatrixFilter` updates: only on status change events, not per frame
- Enable `CullerPlugin` with `cullable = true` on all department containers — off-screen effects are not rendered
- Tab not focused: `ticker.maxFPS = 30` to reduce GPU usage
- Total particle budget: <200 particles across the entire scene

## 3. Color Palette

### New Palette — Light & Warm

| Element | Old (Dark Retro) | New (Light & Warm) |
|---------|-----------------|-------------------|
| Canvas background | `0x1e1e1e` | Gradient: `0xe8edf5` → `0xd4dce8` (via `TilingSprite` or Graphics) |
| Room floors | `0x252540` | `0xFFFFFF` at alpha 0.45 |
| Room borders | `0x3b3b5c` | `0xFFFFFF` at alpha 0.6, 1px |
| Room labels | `#4ade80` (neon green) | Department color, muted (e.g., `#16a34a` for Dev) |
| Agent name tags | White on dark | `#1e293b` (dark gray) on light background |
| Status: working | `0x4ade80` (bright green) | `0x22c55e` (softer green) |
| Status: break | `0xfacc15` (bright yellow) | `0xeab308` (warmer yellow) |
| Status: idle | `0x94a3b8` (gray) | `0x94a3b8` (unchanged) |
| In-World Panel bg | n/a | `0xFFFFFF` at alpha 0.75 |
| Panel text | n/a | `#1e293b` (primary), `#64748b` (secondary) |
| Vignette overlay | `rgba(0,0,0,0.3)` inset shadow | Removed |

### Department Accent Colors

Colors shift from neon to muted/warm while retaining hue identity:

| Department | Old | New |
|-----------|-----|-----|
| Planning | `#3B82F6` | `#3B82F6` (blue stays) |
| Development | `#4ADE80` (neon) | `#16a34a` (forest green) |
| Design | `#A855F7` | `#9333ea` (deeper purple) |
| QA/QC | `#FACC15` (bright) | `#ca8a04` (warm amber) |
| Operations | `#EF4444` | `#dc2626` (slightly muted red) |
| CEO | `#FACC15` | `#d97706` (warm orange-amber) |

### What Stays

- Pixel-art agent sprites (16x24px character sheets) — unchanged
- Tiled map tilesets (Room_Builder, Modern_Office, MainTileMap)
- Pixel font for room labels ("Upheaval TT BRK")
- Retro aesthetic of the agents themselves — the contrast of pixel characters in a light, warm world is intentional

### What Changes

- `usePixiApp.ts`: `backgroundColor` replaced with gradient background
- All hardcoded color values in `usePixiApp.ts`, `useServerLayer.ts`, `useAgentLayer.ts` updated
- Vignette `box-shadow` in `AppMainLayout.tsx` removed
- Status indicator colors softened across all hooks

## 4. New Interactions

### Mouse/Touch Events

| Interaction | Target | Result |
|------------|--------|--------|
| Hover | Agent sprite | Name tag becomes prominent + status tooltip via `eventMode: "dynamic"` |
| Click | Agent sprite | Opens Agent In-World Panel |
| Click | Department zone | Opens Department In-World Panel |
| Click | Server | Opens Server In-World Panel |
| Click | Empty canvas | Closes any open panel |
| Right-click / Long-press | Agent sprite | Context menu (Assign Task, Move Department, Open Chat) |
| ESC key | Global | Closes any open panel |

### Context Menu

Right-click on an agent shows a small PixiJS-rendered menu:
- **Assign Task** — Opens task assignment flow
- **Open Chat** — Opens ChatPanel overlay for this agent
- **View Logs** — Opens log viewer overlay
- **Move to Department** — Reassign agent (submenu with department list)

### WebSocket-Driven Visual Feedback

Direct integration of WebSocket events into the canvas rendering loop:

| WS Event | Visual Effect |
|----------|--------------|
| Agent status change | Immediate particle start/stop, aura update |
| New task assigned | Brief glow pulse on assigned agent (~0.5s) |
| Task completed | Small confetti burst at agent position (~0.5s, 10-15 particles) |
| Agent started working | Typing particles begin |
| Agent went on break | Coffee steam particles replace typing |
| Meeting started | Meeting room border glow activates |

These events are consumed directly in the PixiJS ticker loop via a shared event queue, not through React re-renders. The `useWebSocket` hook pushes events to a ref-based queue that the ticker reads each frame.

## 5. Layout & Navigation

### What Stays

- **RetroSidebar** (left): 8 view tabs (Office, Ops, Stats, Tasks, Roster, Library, Projects, Config)
- **RetroHeader** (top): Pack selector, time display, language toggle, action buttons
- **AgentSidebar** (right): Collapsible agent list with status badges — stays as quick reference
- **Mobile layout**: Bottom nav, compact header, hidden sidebars
- **Overlay system**: ChatPanel, TaskPanel remain as overlays for complex interactions

### What's Removed

- `DepartmentDetail` overlay — replaced by Department In-World Panel
- `ServerDetail` overlay — replaced by Server In-World Panel
- `AgentDetail` overlay — partially replaced by Agent In-World Panel (deep detail still accessible via "More" action in panel)

### OfficeView Canvas Sizing

No change to current sizing logic:
- Desktop: Auto-fitted zoom (contain strategy), manual zoom control
- Mobile: 90-degree rotation, 1.15x zoom
- Responsive recalculation on window resize

## 6. Files Affected

### Modified

| File | Changes |
|------|---------|
| `src/components/office-view/usePixiApp.ts` | Background gradient, room rendering with new palette, CullerPlugin setup, panel close on empty click |
| `src/components/office-view/useAgentLayer.ts` | In-World Panel rendering, hover tooltips, click handlers, typing/break particles, context menu |
| `src/components/office-view/useServerLayer.ts` | Server In-World Panel, LED flicker effect, new color palette |
| `src/components/office-view/useAgentPositions.ts` | No functional changes, color constants updated |
| `src/components/office-view/agentSprites.ts` | Name tag styling updated for light palette |
| `src/components/RetroOfficeView.tsx` | ESC handler, event queue setup for WS events |
| `src/app/AppMainLayout.tsx` | Remove vignette overlay, remove DepartmentDetail/ServerDetail overlay wiring |

### New Files

| File | Purpose |
|------|---------|
| `src/components/office-view/useInWorldPanels.ts` | New hook: panel state management, rendering, positioning, action dispatch |
| `src/components/office-view/useAmbientEffects.ts` | New hook: ParticleContainer setup, ambient particles, department auras |
| `src/components/office-view/useCanvasEvents.ts` | New hook: WebSocket event queue, visual feedback triggers (glow, confetti) |
| `src/components/office-view/palette.ts` | Centralized color constants (replaces hardcoded values) |

### Dependencies

No new npm dependencies required. All features use existing PixiJS v8 APIs:
- `ParticleContainer` + `Particle` (particle effects)
- `ColorMatrixFilter` (department auras)
- `BitmapText` (performant dynamic text)
- `pixelLine` in Graphics (connection lines)
- `CullerPlugin` (viewport culling)
- `cacheAsTexture()` (panel caching)
- Render Layers (panel z-ordering)

## 7. Out of Scope

- Tiled Map replacement or redesign
- New tilesets or sprite sheets
- PixiJS → React migration
- LiquidGlass blur effects (explicitly descoped)
- Sound/audio effects
- Agent-agent collision avoidance
- Click-to-move player input
- Mobile-specific canvas interactions
