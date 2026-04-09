# OfficeView Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the OfficeView from a passive visualization into an interactive workspace with In-World Panels, ambient life effects, and a light/warm color palette.

**Architecture:** Evolutionary upgrade of the existing Tiled Map + PixiJS v8 hook architecture. Four new hooks are added alongside the existing five. All hardcoded colors are centralized into a palette module. No new npm dependencies — all features use existing PixiJS v8 APIs.

**Tech Stack:** PixiJS 8.6.6, React 19, TypeScript 5.9, Vitest

**Spec:** `docs/superpowers/specs/2026-03-29-officeview-redesign-design.md`

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `src/components/office-view/palette.ts` | Centralized color constants, status color helpers, department color map |
| `src/components/office-view/useInWorldPanels.ts` | Panel state machine, rendering (agent/dept/server panels), positioning, action dispatch |
| `src/components/office-view/useAmbientEffects.ts` | ParticleContainer setup, typing/break/dust particles, department aura filters |
| `src/components/office-view/useCanvasEvents.ts` | WebSocket event queue consumed by ticker, visual feedback triggers (glow pulse, confetti) |
| `src/components/office-view/__tests__/palette.test.ts` | Tests for palette helpers |
| `src/components/office-view/__tests__/useInWorldPanels.test.ts` | Tests for panel positioning logic |
| `src/components/office-view/__tests__/useAmbientEffects.test.ts` | Tests for particle lifecycle |
| `src/components/office-view/__tests__/useCanvasEvents.test.ts` | Tests for event queue |

### Modified Files

| File | Changes |
|------|---------|
| `src/components/office-view/usePixiApp.ts` | Replace hardcoded colors with palette imports, add gradient background, CullerPlugin, empty-click handler |
| `src/components/office-view/useAgentLayer.ts` | Replace colors with palette, add hover tooltip via eventMode "dynamic", wire click to panel system |
| `src/components/office-view/useServerLayer.ts` | Replace colors with palette, wire click to panel system |
| `src/components/office-view/agentSprites.ts` | No changes (sprite loading is color-independent) |
| `src/components/office-view/useAgentPositions.ts` | No changes |
| `src/components/RetroOfficeView.tsx` | ESC handler, integrate new hooks, pass WebSocket event queue |
| `src/app/AppMainLayout.tsx` | Remove vignette overlay, remove DepartmentDetail/ServerDetail overlay dispatch from office view |

---

## Task 1: Create Centralized Color Palette

**Files:**
- Create: `src/components/office-view/palette.ts`
- Create: `src/components/office-view/__tests__/palette.test.ts`

- [ ] **Step 1: Write palette test**

```typescript
// src/components/office-view/__tests__/palette.test.ts
import { describe, it, expect } from "vitest";
import {
  PALETTE,
  agentStatusColor,
  serverStatusColor,
  departmentColor,
} from "../palette";

describe("palette", () => {
  it("exports canvas background color", () => {
    expect(PALETTE.canvasBg).toBe(0xe8edf5);
  });

  it("exports canvas background gradient end", () => {
    expect(PALETTE.canvasBgEnd).toBe(0xd4dce8);
  });

  it("returns correct agent status colors", () => {
    expect(agentStatusColor("working")).toBe(0x22c55e);
    expect(agentStatusColor("break")).toBe(0xeab308);
    expect(agentStatusColor("idle")).toBe(0x94a3b8);
    expect(agentStatusColor("offline")).toBe(0x94a3b8);
  });

  it("returns correct server status colors", () => {
    expect(serverStatusColor("online")).toBe(0x22c55e);
    expect(serverStatusColor("busy")).toBe(0xf59e0b);
    expect(serverStatusColor("idle")).toBe(0x22d3ee);
    expect(serverStatusColor("offline")).toBe(0x64748b);
  });

  it("returns department accent colors", () => {
    expect(departmentColor("planning")).toBe(0x3b82f6);
    expect(departmentColor("development")).toBe(0x16a34a);
    expect(departmentColor("design")).toBe(0x9333ea);
    expect(departmentColor("qa")).toBe(0xca8a04);
    expect(departmentColor("operations")).toBe(0xdc2626);
    expect(departmentColor("ceo")).toBe(0xd97706);
  });

  it("returns fallback color for unknown department", () => {
    expect(departmentColor("unknown")).toBe(0x64748b);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/office-view/__tests__/palette.test.ts`
Expected: FAIL — module `../palette` does not exist

- [ ] **Step 3: Implement palette module**

```typescript
// src/components/office-view/palette.ts

/** Centralized color palette for the OfficeView canvas. */
export const PALETTE = {
  // Canvas
  canvasBg: 0xe8edf5,
  canvasBgEnd: 0xd4dce8,

  // Rooms
  roomFill: 0xffffff,
  roomFillAlpha: 0.45,
  roomBorder: 0xffffff,
  roomBorderAlpha: 0.6,
  roomHoverFill: 0x4ade80,
  roomHoverStroke: 0x4ade80,

  // Text
  textPrimary: 0x1e293b,
  textSecondary: 0x64748b,
  textLight: 0xe2e8f0,
  textStroke: 0x000000,

  // In-World Panels
  panelBg: 0xffffff,
  panelBgAlpha: 0.75,
  panelBorder: 0xd1d5db,
  panelBorderAlpha: 0.8,

  // Status (Agent)
  statusWorking: 0x22c55e,
  statusBreak: 0xeab308,
  statusIdle: 0x94a3b8,

  // Status (Server)
  serverOnline: 0x22c55e,
  serverBusy: 0xf59e0b,
  serverIdle: 0x22d3ee,
  serverOffline: 0x64748b,

  // Server frame
  serverFrame: 0x1e293b,
  serverFrameAlpha: 0.7,

  // Ambient
  coffeeParticle: 0xd4a574,
  confettiColors: [0x22c55e, 0x3b82f6, 0xeab308, 0x9333ea] as readonly number[],

  // Misc
  teamLeaderBadge: 0xd97706,
} as const;

/** Department name → accent color. Case-insensitive matching on common substrings. */
const DEPARTMENT_COLORS: Record<string, number> = {
  planning: 0x3b82f6,
  development: 0x16a34a,
  dev: 0x16a34a,
  design: 0x9333ea,
  qa: 0xca8a04,
  qc: 0xca8a04,
  operations: 0xdc2626,
  ops: 0xdc2626,
  devsecops: 0xdc2626,
  ceo: 0xd97706,
  chief: 0xd97706,
  executive: 0xd97706,
  knowledge: 0x0ea5e9,
};

export function agentStatusColor(status: string): number {
  if (status === "working") return PALETTE.statusWorking;
  if (status === "break") return PALETTE.statusBreak;
  return PALETTE.statusIdle;
}

export function serverStatusColor(status: string): number {
  if (status === "online") return PALETTE.serverOnline;
  if (status === "busy") return PALETTE.serverBusy;
  if (status === "idle") return PALETTE.serverIdle;
  return PALETTE.serverOffline;
}

export function departmentColor(name: string): number {
  const key = name.toLowerCase().trim();
  if (DEPARTMENT_COLORS[key]) return DEPARTMENT_COLORS[key];
  // Substring match for composite names like "QA/QC"
  for (const [k, v] of Object.entries(DEPARTMENT_COLORS)) {
    if (key.includes(k)) return v;
  }
  return 0x64748b;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:web -- src/components/office-view/__tests__/palette.test.ts`
Expected: All 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/office-view/palette.ts src/components/office-view/__tests__/palette.test.ts
git commit -m "feat(office): add centralized color palette module"
```

---

## Task 2: Migrate usePixiApp to New Palette + Light Background

**Files:**
- Modify: `src/components/office-view/usePixiApp.ts`

- [ ] **Step 1: Add palette import at top of usePixiApp.ts**

Add after existing imports (line 7):

```typescript
import { PALETTE, agentStatusColor, serverStatusColor } from "./palette";
```

- [ ] **Step 2: Replace canvas background color**

In the `app.init()` call (~line 59), replace:

```typescript
backgroundColor: 0x1e1e1e,
```

with:

```typescript
backgroundColor: PALETTE.canvasBg,
```

- [ ] **Step 3: Replace team area zone colors**

In the team area hover/click section (~lines 164-175), replace the color values:

Replace `0xffffff` fill for default state with `PALETTE.roomFill` and alpha with `PALETTE.roomFillAlpha`.
Replace `0x4ade80` in hover state with `PALETTE.roomHoverFill` / `PALETTE.roomHoverStroke`.

Find the default zone drawing (pointerout handler and initial draw):
```typescript
zone.clear().rect(x, y, width, height).fill({ color: 0xffffff, alpha: 0 });
```
Replace with:
```typescript
zone.clear().rect(x, y, width, height).fill({ color: PALETTE.roomFill, alpha: PALETTE.roomFillAlpha });
```

Find the hover zone drawing (pointerover handler):
```typescript
zone.clear().rect(x, y, width, height).fill({ color: 0x4ade80, alpha: 0.10 }).stroke({ color: 0x4ade80, alpha: 0.5, width: 1 });
```
Replace with:
```typescript
zone.clear().rect(x, y, width, height).fill({ color: PALETTE.roomHoverFill, alpha: 0.15 }).stroke({ color: PALETTE.roomHoverStroke, alpha: 0.5, width: 1 });
```

- [ ] **Step 4: Replace room label colors**

Find room label text styles (~lines 207-260). Replace fill colors:

- `0xfacc15` (Meeting Room, CEO Office labels) → `PALETTE.textPrimary`
- `0x38bdf8` (Balkony label) → `PALETTE.textPrimary`
- `0x3b82f6` (Server Room label) → `PALETTE.textPrimary`
- Text stroke `0x000000` → remove stroke entirely (not needed on light background)

For label background `Graphics` fills, replace:
```typescript
.fill({ color: 0x000000, alpha: 0.55 })
```
with:
```typescript
.fill({ color: PALETTE.panelBg, alpha: 0.6 })
```

- [ ] **Step 5: Replace agent status colors in ticker**

In the ticker animation loop (~line 398), find the status indicator color logic:
```typescript
const statusColor = agent.status === "working" ? 0x4ade80 : agent.status === "break" ? 0xfacc15 : 0x94a3b8;
```
Replace with:
```typescript
const statusColor = agentStatusColor(agent.status);
```

- [ ] **Step 6: Replace server status colors in ticker**

In the ticker server update section (~lines 405-408), find:
```typescript
if (status === "online") return 0x4ade80;
if (status === "busy") return 0xf59e0b;
if (status === "idle") return 0x22d3ee;
return 0x64748b;
```
Replace with calls to `serverStatusColor(status)` — or if this is inline in the ticker, replace the entire block with:
```typescript
const sColor = serverStatusColor(server.status);
```

- [ ] **Step 7: Run tests and verify app compiles**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All tests pass, no type errors

- [ ] **Step 8: Commit**

```bash
git add src/components/office-view/usePixiApp.ts
git commit -m "refactor(office): migrate usePixiApp to centralized palette with light theme"
```

---

## Task 3: Migrate useAgentLayer to New Palette + Add Hover Tooltips

**Files:**
- Modify: `src/components/office-view/useAgentLayer.ts`

- [ ] **Step 1: Add palette import**

Add after existing imports:

```typescript
import { PALETTE, agentStatusColor } from "./palette";
```

- [ ] **Step 2: Replace hardcoded colors**

Replace these values throughout the file:

- `0x4ade80` (fallback circle, indicator) → `PALETTE.statusWorking`
- `0xfacc15` (team leader badge) → `PALETTE.teamLeaderBadge`
- `0xffffff` (name text fill) → `PALETTE.textPrimary`
- `0x000000` (text stroke) → remove stroke, or use very light stroke: `{ color: PALETTE.panelBg, width: 2 }`

For the name tag text style (~line 56), replace:
```typescript
style: { fontFamily: '"Upheaval TT BRK", "Press Start 2P", monospace', fontSize: 12, fill: 0xffffff, stroke: { color: 0x000000, width: 2 } }
```
with:
```typescript
style: { fontFamily: '"Upheaval TT BRK", "Press Start 2P", monospace', fontSize: 12, fill: PALETTE.textPrimary, stroke: { color: PALETTE.panelBg, width: 2 } }
```

- [ ] **Step 3: Add hover tooltip via eventMode "dynamic"**

After the click handler setup (~line 85), add hover behavior:

```typescript
agentCont.eventMode = "dynamic";
agentCont.cursor = "pointer";

agentCont.on("pointerover", () => {
  const nameText = agentCont.getChildByLabel("name") as Text | null;
  if (nameText) {
    nameText.alpha = 1;
    nameText.scale.set(1.1);
  }
  const indicator = agentCont.getChildByLabel("indicator") as Graphics | null;
  if (indicator) {
    indicator.scale.set(1.4);
  }
});

agentCont.on("pointerout", () => {
  const nameText = agentCont.getChildByLabel("name") as Text | null;
  if (nameText) {
    nameText.alpha = 0.8;
    nameText.scale.set(1);
  }
  const indicator = agentCont.getChildByLabel("indicator") as Graphics | null;
  if (indicator) {
    indicator.scale.set(1);
  }
});
```

Also set initial name tag alpha to 0.8 (subtle until hovered):
```typescript
nameText.alpha = 0.8;
```

- [ ] **Step 4: Replace the existing click handler**

Replace:
```typescript
agentCont.on("pointerdown", () => onSelectAgentRef.current(agent));
```
with:
```typescript
agentCont.on("pointerdown", () => onSelectAgentRef.current(agent));
```

Keep this unchanged for now — Task 5 (In-World Panels) will intercept this to open the panel instead.

- [ ] **Step 5: Run tests**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add src/components/office-view/useAgentLayer.ts
git commit -m "refactor(office): migrate useAgentLayer to palette, add hover tooltips"
```

---

## Task 4: Migrate useServerLayer to New Palette

**Files:**
- Modify: `src/components/office-view/useServerLayer.ts`

- [ ] **Step 1: Add palette import**

Add after existing imports:

```typescript
import { PALETTE, serverStatusColor as paletteServerStatusColor } from "./palette";
```

- [ ] **Step 2: Replace the local statusColor function**

Remove the existing helper (~lines 28-33):
```typescript
const statusColor = (status: ServerNode["status"]) => {
  if (status === "online") return 0x4ade80;
  if (status === "busy") return 0xf59e0b;
  if (status === "idle") return 0x22d3ee;
  return 0x64748b;
};
```

Replace all calls to `statusColor(...)` with `paletteServerStatusColor(...)`.

- [ ] **Step 3: Replace frame and text colors**

Server frame background (~line 57):
```typescript
.fill({ color: 0x0f172a, alpha: 0.9 })
```
→
```typescript
.fill({ color: PALETTE.serverFrame, alpha: PALETTE.serverFrameAlpha })
```

Server frame stroke (~line 58):
```typescript
.stroke({ color: 0x64748b, width: 1, alpha: 0.9 })
```
→
```typescript
.stroke({ color: PALETTE.panelBorder, width: 1, alpha: PALETTE.panelBorderAlpha })
```

Server name text (~line 73):
```typescript
fill: 0xe2e8f0
```
→
```typescript
fill: PALETTE.textPrimary
```

Binding text (~line 86):
```typescript
fill: 0x93c5fd
```
→
```typescript
fill: PALETTE.textSecondary
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 5: Commit**

```bash
git add src/components/office-view/useServerLayer.ts
git commit -m "refactor(office): migrate useServerLayer to centralized palette"
```

---

## Task 5: Implement In-World Panels

**Files:**
- Create: `src/components/office-view/useInWorldPanels.ts`
- Create: `src/components/office-view/__tests__/useInWorldPanels.test.ts`
- Modify: `src/components/RetroOfficeView.tsx`

- [ ] **Step 1: Write panel positioning test**

```typescript
// src/components/office-view/__tests__/useInWorldPanels.test.ts
import { describe, it, expect } from "vitest";
import { computePanelPosition } from "../useInWorldPanels";

describe("computePanelPosition", () => {
  const canvasW = 800;
  const canvasH = 480;

  it("positions panel to the right of the target by default", () => {
    const pos = computePanelPosition(200, 200, 160, 120, canvasW, canvasH);
    expect(pos.x).toBeGreaterThan(200);
    expect(pos.y).toBeLessThanOrEqual(200);
  });

  it("flips panel to the left when target is near right edge", () => {
    const pos = computePanelPosition(720, 200, 160, 120, canvasW, canvasH);
    expect(pos.x).toBeLessThan(720);
  });

  it("shifts panel up when target is near bottom edge", () => {
    const pos = computePanelPosition(200, 440, 160, 120, canvasW, canvasH);
    expect(pos.y).toBeLessThan(440);
    expect(pos.y + 120).toBeLessThanOrEqual(canvasH);
  });

  it("handles target at top-left corner", () => {
    const pos = computePanelPosition(10, 10, 160, 120, canvasW, canvasH);
    expect(pos.x).toBeGreaterThanOrEqual(0);
    expect(pos.y).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/office-view/__tests__/useInWorldPanels.test.ts`
Expected: FAIL — module does not exist

- [ ] **Step 3: Implement useInWorldPanels hook**

```typescript
// src/components/office-view/useInWorldPanels.ts
import { useEffect, useCallback, type MutableRefObject } from "react";
import { Container, Graphics, Text } from "pixi.js";
import { PALETTE, agentStatusColor, serverStatusColor, departmentColor } from "./palette";
import type { Agent, Department, ServerNode } from "../../types";

const PANEL_GAP = 12;
const AGENT_PANEL_W = 160;
const AGENT_PANEL_H = 120;
const DEPT_PANEL_W = 200;
const DEPT_PANEL_H = 160;
const SERVER_PANEL_W = 140;
const SERVER_PANEL_H = 100;
const CORNER_RADIUS = 6;
const FONT = '"Upheaval TT BRK", "Press Start 2P", monospace';

export interface PanelState {
  type: "agent" | "department" | "server";
  targetId: string;
  container: Container;
}

/** Compute panel position ensuring it stays within canvas bounds. */
export function computePanelPosition(
  targetX: number,
  targetY: number,
  panelW: number,
  panelH: number,
  canvasW: number,
  canvasH: number,
): { x: number; y: number } {
  let x = targetX + PANEL_GAP;
  let y = targetY - panelH / 2;

  // Flip left if overflows right
  if (x + panelW > canvasW) {
    x = targetX - panelW - PANEL_GAP;
  }
  // Clamp to left edge
  if (x < 0) x = 4;

  // Clamp to vertical bounds
  if (y < 0) y = 4;
  if (y + panelH > canvasH) y = canvasH - panelH - 4;

  return { x, y };
}

function createPanelBackground(w: number, h: number): Graphics {
  const bg = new Graphics();
  bg.roundRect(0, 0, w, h, CORNER_RADIUS);
  bg.fill({ color: PALETTE.panelBg, alpha: PALETTE.panelBgAlpha });
  bg.roundRect(0, 0, w, h, CORNER_RADIUS);
  bg.stroke({ color: PALETTE.panelBorder, width: 1, alpha: PALETTE.panelBorderAlpha });
  // Inner light reflex (top edge)
  bg.rect(4, 1, w - 8, 1);
  bg.fill({ color: 0xffffff, alpha: 0.5 });
  return bg;
}

function createConnectionLine(fromX: number, fromY: number, toX: number, toY: number): Graphics {
  const line = new Graphics();
  line.moveTo(fromX, fromY);
  line.lineTo(toX, toY);
  line.stroke({ color: PALETTE.panelBorder, width: 1, alpha: 0.6, pixelLine: true });
  return line;
}

function createTextLabel(text: string, fontSize: number, color: number, x: number, y: number): Text {
  const t = new Text({
    text,
    style: { fontFamily: FONT, fontSize, fill: color },
  });
  t.x = x;
  t.y = y;
  t.resolution = 2;
  return t;
}

function buildAgentPanel(agent: Agent): Container {
  const panel = new Container();
  panel.label = "in-world-panel";

  const bg = createPanelBackground(AGENT_PANEL_W, AGENT_PANEL_H);
  panel.addChild(bg);

  // Status dot
  const dot = new Graphics();
  dot.circle(12, 16, 4);
  dot.fill(agentStatusColor(agent.status));
  panel.addChild(dot);

  // Agent name
  panel.addChild(createTextLabel(agent.name, 11, PALETTE.textPrimary, 22, 10));

  // Status text
  const statusText = agent.status.charAt(0).toUpperCase() + agent.status.slice(1);
  panel.addChild(createTextLabel(statusText, 9, agentStatusColor(agent.status), 22, 26));

  // Provider
  if (agent.cli_provider) {
    panel.addChild(createTextLabel(agent.cli_provider, 8, PALETTE.textSecondary, 8, 44));
  }

  // Action buttons
  const buttonY = AGENT_PANEL_H - 28;
  const buttons = ["Logs", "Chat", "Stop"];
  const buttonColors = [0x3b82f6, 0x16a34a, 0xdc2626];
  buttons.forEach((label, i) => {
    const btn = new Container();
    btn.label = `btn-${label.toLowerCase()}`;
    const btnBg = new Graphics();
    btnBg.roundRect(0, 0, 42, 18, 3);
    btnBg.fill({ color: buttonColors[i], alpha: 0.12 });
    btnBg.roundRect(0, 0, 42, 18, 3);
    btnBg.stroke({ color: buttonColors[i], width: 1, alpha: 0.3 });
    btn.addChild(btnBg);
    btn.addChild(createTextLabel(label, 7, buttonColors[i], 6, 4));
    btn.x = 8 + i * 50;
    btn.y = buttonY;
    btn.eventMode = "static";
    btn.cursor = "pointer";
    panel.addChild(btn);
  });

  return panel;
}

function buildDepartmentPanel(dept: Department, agents: Agent[]): Container {
  const panel = new Container();
  panel.label = "in-world-panel";

  const bg = createPanelBackground(DEPT_PANEL_W, DEPT_PANEL_H);
  panel.addChild(bg);

  // Department name
  const color = departmentColor(dept.name);
  panel.addChild(createTextLabel(dept.name, 11, color, 8, 8));

  // Agent count
  const deptAgents = agents.filter((a) => a.department_id === dept.id);
  const working = deptAgents.filter((a) => a.status === "working").length;
  panel.addChild(createTextLabel(`${deptAgents.length} agents · ${working} working`, 8, PALETTE.textSecondary, 8, 26));

  // Agent list (max 5)
  deptAgents.slice(0, 5).forEach((a, i) => {
    const y = 44 + i * 18;
    const statusDot = new Graphics();
    statusDot.circle(14, y + 6, 3);
    statusDot.fill(agentStatusColor(a.status));
    panel.addChild(statusDot);
    panel.addChild(createTextLabel(a.name, 8, PALETTE.textPrimary, 22, y));
  });

  return panel;
}

function buildServerPanel(server: ServerNode, allocatedAgentName?: string): Container {
  const panel = new Container();
  panel.label = "in-world-panel";

  const bg = createPanelBackground(SERVER_PANEL_W, SERVER_PANEL_H);
  panel.addChild(bg);

  // LED + name
  const led = new Graphics();
  led.circle(12, 16, 4);
  led.fill(serverStatusColor(server.status));
  panel.addChild(led);

  panel.addChild(createTextLabel(server.name, 11, PALETTE.textPrimary, 22, 10));
  panel.addChild(createTextLabel(server.status, 9, serverStatusColor(server.status), 22, 26));

  if (allocatedAgentName) {
    panel.addChild(createTextLabel(allocatedAgentName, 8, PALETTE.textSecondary, 8, 48));
  } else {
    panel.addChild(createTextLabel("No agent assigned", 8, PALETTE.textSecondary, 8, 48));
  }

  return panel;
}

export function useInWorldPanels(
  appRef: MutableRefObject<import("pixi.js").Application | null>,
  worldRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  serverSpritesRef: MutableRefObject<Map<string, Container>>,
  agentsRef: MutableRefObject<Agent[]>,
  departmentsRef: MutableRefObject<Department[]>,
  serversRef: MutableRefObject<ServerNode[]>,
  serverAllocationsRef: MutableRefObject<Array<{ server_id: string; agent_name?: string }>>,
  onSelectAgentRef: MutableRefObject<(agent: Agent) => void>,
  onSelectDepartmentRef: MutableRefObject<(dept: Department) => void>,
  onSelectServerRef: MutableRefObject<(server: ServerNode) => void>,
  panelRef: MutableRefObject<PanelState | null>,
): {
  openAgentPanel: (agent: Agent) => void;
  openDepartmentPanel: (dept: Department) => void;
  openServerPanel: (server: ServerNode) => void;
  closePanel: () => void;
  updatePanelPosition: () => void;
} {
  const closePanel = useCallback(() => {
    if (panelRef.current) {
      panelRef.current.container.parent?.removeChild(panelRef.current.container);
      panelRef.current.container.destroy({ children: true });
      panelRef.current = null;
    }
  }, [panelRef]);

  const openAgentPanel = useCallback(
    (agent: Agent) => {
      closePanel();
      const world = worldRef.current;
      const app = appRef.current;
      if (!world || !app) return;

      const sprite = agentSpritesRef.current.get(agent.id);
      if (!sprite) return;

      const panel = buildAgentPanel(agent);
      const pos = computePanelPosition(
        sprite.x,
        sprite.y,
        AGENT_PANEL_W,
        AGENT_PANEL_H,
        app.renderer.width / world.scale.x,
        app.renderer.height / world.scale.y,
      );
      panel.x = pos.x;
      panel.y = pos.y;

      // Wire button actions
      const logsBtn = panel.getChildByLabel("btn-logs", true);
      if (logsBtn) {
        logsBtn.on("pointerdown", (e) => {
          e.stopPropagation();
          onSelectAgentRef.current(agent);
        });
      }
      const chatBtn = panel.getChildByLabel("btn-chat", true);
      if (chatBtn) {
        chatBtn.on("pointerdown", (e) => {
          e.stopPropagation();
          onSelectAgentRef.current(agent);
        });
      }

      // Connection line
      const line = createConnectionLine(sprite.x, sprite.y - 10, pos.x, pos.y + AGENT_PANEL_H / 2);
      panel.addChild(line);

      world.addChild(panel);
      panelRef.current = { type: "agent", targetId: agent.id, container: panel };
    },
    [closePanel, worldRef, appRef, agentSpritesRef, onSelectAgentRef, panelRef],
  );

  const openDepartmentPanel = useCallback(
    (dept: Department) => {
      closePanel();
      const world = worldRef.current;
      const app = appRef.current;
      if (!world || !app) return;

      const panel = buildDepartmentPanel(dept, agentsRef.current);

      // Position at center of department zone (approximate)
      const canvasW = app.renderer.width / world.scale.x;
      const canvasH = app.renderer.height / world.scale.y;
      const pos = computePanelPosition(canvasW / 2, canvasH / 2, DEPT_PANEL_W, DEPT_PANEL_H, canvasW, canvasH);
      panel.x = pos.x;
      panel.y = pos.y;

      world.addChild(panel);
      panelRef.current = { type: "department", targetId: dept.id, container: panel };
    },
    [closePanel, worldRef, appRef, agentsRef, panelRef],
  );

  const openServerPanel = useCallback(
    (server: ServerNode) => {
      closePanel();
      const world = worldRef.current;
      const app = appRef.current;
      if (!world || !app) return;

      const sprite = serverSpritesRef.current.get(server.id);
      if (!sprite) return;

      const alloc = serverAllocationsRef.current.find((a) => a.server_id === server.id);
      const panel = buildServerPanel(server, alloc?.agent_name);
      const pos = computePanelPosition(
        sprite.x,
        sprite.y,
        SERVER_PANEL_W,
        SERVER_PANEL_H,
        app.renderer.width / world.scale.x,
        app.renderer.height / world.scale.y,
      );
      panel.x = pos.x;
      panel.y = pos.y;

      const line = createConnectionLine(sprite.x, sprite.y - 10, pos.x, pos.y + SERVER_PANEL_H / 2);
      panel.addChild(line);

      world.addChild(panel);
      panelRef.current = { type: "server", targetId: server.id, container: panel };
    },
    [closePanel, worldRef, appRef, serverSpritesRef, serverAllocationsRef, panelRef],
  );

  const updatePanelPosition = useCallback(() => {
    const panel = panelRef.current;
    const world = worldRef.current;
    const app = appRef.current;
    if (!panel || !world || !app) return;

    if (panel.type === "agent") {
      const sprite = agentSpritesRef.current.get(panel.targetId);
      if (!sprite) return;
      const canvasW = app.renderer.width / world.scale.x;
      const canvasH = app.renderer.height / world.scale.y;
      const pos = computePanelPosition(sprite.x, sprite.y, AGENT_PANEL_W, AGENT_PANEL_H, canvasW, canvasH);
      panel.container.x = pos.x;
      panel.container.y = pos.y;
    }
    // Server and department panels don't follow moving targets
  }, [panelRef, worldRef, appRef, agentSpritesRef]);

  return { openAgentPanel, openDepartmentPanel, openServerPanel, closePanel, updatePanelPosition };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:web -- src/components/office-view/__tests__/useInWorldPanels.test.ts`
Expected: All 4 tests PASS

- [ ] **Step 5: Integrate hook into RetroOfficeView**

In `src/components/RetroOfficeView.tsx`:

Add import:
```typescript
import { useInWorldPanels, type PanelState } from "./office-view/useInWorldPanels";
```

Add ref after existing refs (~line 50):
```typescript
const panelRef = useRef<PanelState | null>(null);
```

Add hook call after `useServerLayer` (~line 118):
```typescript
const { openAgentPanel, openDepartmentPanel, openServerPanel, closePanel, updatePanelPosition } = useInWorldPanels(
  appRef, worldRef, agentSpritesRef, serverSpritesRef,
  agentsRef, departmentsRef, serversRef, serverAllocationsRef,
  onSelectAgentRef, onSelectDepartmentRef, onSelectServerRef, panelRef,
);
```

Store panel functions in refs so the ticker and handlers can use them:
```typescript
const openAgentPanelRef = useRef(openAgentPanel);
openAgentPanelRef.current = openAgentPanel;
const closePanelRef = useRef(closePanel);
closePanelRef.current = closePanel;
const updatePanelPositionRef = useRef(updatePanelPosition);
updatePanelPositionRef.current = updatePanelPosition;
```

Override the `onSelectAgent` ref to open panel instead of overlay:
```typescript
const originalOnSelectAgent = onSelectAgentRef.current;
onSelectAgentRef.current = (agent: Agent) => {
  openAgentPanelRef.current(agent);
};
```

Similarly for department and server:
```typescript
const originalOnSelectDepartment = onSelectDepartmentRef.current;
onSelectDepartmentRef.current = (dept: Department) => {
  openDepartmentPanel(dept);
};

const originalOnSelectServer = onSelectServerRef.current;
onSelectServerRef.current = (server: ServerNode) => {
  openServerPanel(server);
};
```

Add ESC key handler:
```typescript
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") closePanelRef.current();
  };
  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}, []);
```

- [ ] **Step 6: Add empty-click-to-close in usePixiApp**

In `usePixiApp.ts`, after the team area zones are set up, add a background click handler on the world container:

```typescript
world.eventMode = "static";
world.on("pointerdown", (e) => {
  // Only close if the click target is the world itself (not a child)
  if (e.target === world) {
    closePanelRef.current?.();
  }
});
```

Pass `closePanelRef` as a new parameter to `usePixiApp`, or access it via a ref stored on `worldRef.current`.

The simpler approach: store `closePanel` on a well-known ref that `usePixiApp` can access. Add to `RetroOfficeView.tsx`:
```typescript
const closePanelCallbackRef = useRef<(() => void) | null>(null);
closePanelCallbackRef.current = closePanel;
```
Pass `closePanelCallbackRef` to `usePixiApp` as an additional parameter.

- [ ] **Step 7: Add panel position update to ticker**

In `usePixiApp.ts`, inside the `app.ticker.add()` callback, add at the end of each frame:

```typescript
// Update in-world panel position (follows agent)
if (closePanelCallbackRef?.current) {
  updatePanelPositionRef?.current?.();
}
```

This requires passing `updatePanelPositionRef` to `usePixiApp` as well. Both refs are lightweight additions.

- [ ] **Step 8: Run tests and type check**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 9: Commit**

```bash
git add src/components/office-view/useInWorldPanels.ts src/components/office-view/__tests__/useInWorldPanels.test.ts src/components/RetroOfficeView.tsx src/components/office-view/usePixiApp.ts
git commit -m "feat(office): add In-World Panels for agents, departments, and servers"
```

---

## Task 6: Implement Ambient Effects

**Files:**
- Create: `src/components/office-view/useAmbientEffects.ts`
- Create: `src/components/office-view/__tests__/useAmbientEffects.test.ts`

- [ ] **Step 1: Write test for particle lifecycle**

```typescript
// src/components/office-view/__tests__/useAmbientEffects.test.ts
import { describe, it, expect } from "vitest";
import { shouldEmitParticle, computeParticleVelocity } from "../useAmbientEffects";

describe("ambient effects", () => {
  it("emits particles for working agents", () => {
    expect(shouldEmitParticle("working")).toBe(true);
  });

  it("emits particles for break agents", () => {
    expect(shouldEmitParticle("break")).toBe(true);
  });

  it("does not emit particles for idle agents", () => {
    expect(shouldEmitParticle("idle")).toBe(false);
  });

  it("typing particles move upward", () => {
    const vel = computeParticleVelocity("working");
    expect(vel.vy).toBeLessThan(0); // negative Y = upward
    expect(Math.abs(vel.vx)).toBeLessThan(1); // mostly vertical
  });

  it("coffee particles drift with sine wave", () => {
    const vel = computeParticleVelocity("break");
    expect(vel.vy).toBeLessThan(0); // upward
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/office-view/__tests__/useAmbientEffects.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement useAmbientEffects hook**

```typescript
// src/components/office-view/useAmbientEffects.ts
import { useEffect, type MutableRefObject } from "react";
import { Container, Graphics } from "pixi.js";
import { PALETTE, agentStatusColor } from "./palette";
import type { Agent } from "../../types";

interface AmbientParticle {
  graphic: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  type: "typing" | "coffee" | "dust";
  startX: number;
}

const MAX_PARTICLES = 200;
const PARTICLE_SPAWN_INTERVAL = 300; // ms per agent

export function shouldEmitParticle(status: string): boolean {
  return status === "working" || status === "break";
}

export function computeParticleVelocity(status: string): { vx: number; vy: number } {
  if (status === "working") {
    return { vx: (Math.random() - 0.5) * 0.4, vy: -(0.3 + Math.random() * 0.3) };
  }
  // break = coffee steam
  return { vx: (Math.random() - 0.5) * 0.2, vy: -(0.2 + Math.random() * 0.2) };
}

export function useAmbientEffects(
  appRef: MutableRefObject<import("pixi.js").Application | null>,
  worldRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  agentsRef: MutableRefObject<Agent[]>,
  loading: boolean,
): void {
  useEffect(() => {
    const app = appRef.current;
    const world = worldRef.current;
    if (!app || !world || loading) return;

    const particleLayer = new Container();
    particleLayer.label = "ambient-particles";
    world.addChild(particleLayer);

    const particles: AmbientParticle[] = [];
    let spawnTimer = 0;

    const tickerFn = (ticker: import("pixi.js").Ticker) => {
      const dt = ticker.deltaMS;
      spawnTimer += dt;

      // Spawn particles for active agents
      if (spawnTimer >= PARTICLE_SPAWN_INTERVAL && particles.length < MAX_PARTICLES) {
        spawnTimer = 0;
        for (const agent of agentsRef.current) {
          if (!shouldEmitParticle(agent.status)) continue;
          const sprite = agentSpritesRef.current.get(agent.id);
          if (!sprite) continue;

          const vel = computeParticleVelocity(agent.status);
          const g = new Graphics();
          const size = agent.status === "working" ? 1.5 : 2;
          const color = agent.status === "working" ? PALETTE.statusWorking : PALETTE.coffeeParticle;
          g.circle(0, 0, size);
          g.fill({ color, alpha: 0.7 });
          g.x = sprite.x + (Math.random() - 0.5) * 8;
          g.y = sprite.y - 20;

          particleLayer.addChild(g);
          particles.push({
            graphic: g,
            vx: vel.vx,
            vy: vel.vy,
            life: 0,
            maxLife: 800 + Math.random() * 400,
            type: agent.status === "working" ? "typing" : "coffee",
            startX: g.x,
          });
        }
      }

      // Update particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;

        if (p.life >= p.maxLife) {
          particleLayer.removeChild(p.graphic);
          p.graphic.destroy();
          particles.splice(i, 1);
          continue;
        }

        const progress = p.life / p.maxLife;
        p.graphic.alpha = 0.7 * (1 - progress);

        if (p.type === "coffee") {
          // Sine wave drift
          p.graphic.x = p.startX + Math.sin(p.life * 0.005) * 4;
        } else {
          p.graphic.x += p.vx;
        }
        p.graphic.y += p.vy;
      }

      // Idle agent alpha oscillation
      for (const agent of agentsRef.current) {
        if (agent.status !== "idle") continue;
        const sprite = agentSpritesRef.current.get(agent.id);
        if (!sprite) continue;
        const body = sprite.getChildByLabel("body");
        if (body) {
          body.alpha = 0.7 + 0.3 * Math.sin(Date.now() * 0.002);
        }
      }
    };

    app.ticker.add(tickerFn);

    return () => {
      app.ticker.remove(tickerFn);
      world.removeChild(particleLayer);
      particleLayer.destroy({ children: true });
    };
  }, [appRef, worldRef, agentSpritesRef, agentsRef, loading]);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:web -- src/components/office-view/__tests__/useAmbientEffects.test.ts`
Expected: All 5 tests PASS

- [ ] **Step 5: Integrate into RetroOfficeView**

In `src/components/RetroOfficeView.tsx`, add import:
```typescript
import { useAmbientEffects } from "./office-view/useAmbientEffects";
```

Add hook call after `useInWorldPanels`:
```typescript
useAmbientEffects(appRef, worldRef, agentSpritesRef, agentsRef, loading);
```

- [ ] **Step 6: Run tests and type check**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 7: Commit**

```bash
git add src/components/office-view/useAmbientEffects.ts src/components/office-view/__tests__/useAmbientEffects.test.ts src/components/RetroOfficeView.tsx
git commit -m "feat(office): add ambient particle effects for working and break agents"
```

---

## Task 7: Implement WebSocket Canvas Events

**Files:**
- Create: `src/components/office-view/useCanvasEvents.ts`
- Create: `src/components/office-view/__tests__/useCanvasEvents.test.ts`

- [ ] **Step 1: Write test for event queue**

```typescript
// src/components/office-view/__tests__/useCanvasEvents.test.ts
import { describe, it, expect } from "vitest";
import { CanvasEventQueue } from "../useCanvasEvents";

describe("CanvasEventQueue", () => {
  it("enqueues and drains events", () => {
    const queue = new CanvasEventQueue();
    queue.push({ type: "glow", targetId: "agent-1", duration: 500 });
    queue.push({ type: "confetti", targetId: "agent-2", duration: 500 });

    const events = queue.drain();
    expect(events).toHaveLength(2);
    expect(events[0].type).toBe("glow");
    expect(events[1].type).toBe("confetti");
  });

  it("returns empty array when drained twice", () => {
    const queue = new CanvasEventQueue();
    queue.push({ type: "glow", targetId: "agent-1", duration: 500 });
    queue.drain();
    expect(queue.drain()).toHaveLength(0);
  });

  it("caps queue size at 50", () => {
    const queue = new CanvasEventQueue();
    for (let i = 0; i < 100; i++) {
      queue.push({ type: "glow", targetId: `agent-${i}`, duration: 500 });
    }
    expect(queue.drain()).toHaveLength(50);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/office-view/__tests__/useCanvasEvents.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement useCanvasEvents hook**

```typescript
// src/components/office-view/useCanvasEvents.ts
import { useEffect, type MutableRefObject } from "react";
import { Container, Graphics } from "pixi.js";
import { PALETTE } from "./palette";

export interface CanvasEvent {
  type: "glow" | "confetti";
  targetId: string;
  duration: number; // ms
}

interface ActiveEffect {
  type: "glow" | "confetti";
  targetId: string;
  elapsed: number;
  duration: number;
  graphics: Graphics[];
}

const MAX_QUEUE = 50;

export class CanvasEventQueue {
  private events: CanvasEvent[] = [];

  push(event: CanvasEvent): void {
    if (this.events.length < MAX_QUEUE) {
      this.events.push(event);
    }
  }

  drain(): CanvasEvent[] {
    const copy = this.events.slice();
    this.events.length = 0;
    return copy;
  }
}

export function useCanvasEvents(
  appRef: MutableRefObject<import("pixi.js").Application | null>,
  worldRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  queueRef: MutableRefObject<CanvasEventQueue>,
  loading: boolean,
): void {
  useEffect(() => {
    const app = appRef.current;
    const world = worldRef.current;
    if (!app || !world || loading) return;

    const effectLayer = new Container();
    effectLayer.label = "canvas-events";
    world.addChild(effectLayer);

    const activeEffects: ActiveEffect[] = [];

    const tickerFn = (ticker: import("pixi.js").Ticker) => {
      const dt = ticker.deltaMS;

      // Drain queue and spawn effects
      const events = queueRef.current.drain();
      for (const event of events) {
        const sprite = agentSpritesRef.current.get(event.targetId);
        if (!sprite) continue;

        if (event.type === "glow") {
          const glow = new Graphics();
          glow.circle(0, 0, 16);
          glow.fill({ color: PALETTE.statusWorking, alpha: 0.3 });
          glow.x = sprite.x;
          glow.y = sprite.y - 10;
          effectLayer.addChild(glow);
          activeEffects.push({ type: "glow", targetId: event.targetId, elapsed: 0, duration: event.duration, graphics: [glow] });
        }

        if (event.type === "confetti") {
          const particles: Graphics[] = [];
          for (let i = 0; i < 12; i++) {
            const p = new Graphics();
            const color = PALETTE.confettiColors[i % PALETTE.confettiColors.length];
            p.rect(0, 0, 2, 2);
            p.fill(color);
            p.x = sprite.x + (Math.random() - 0.5) * 4;
            p.y = sprite.y - 15;
            effectLayer.addChild(p);
            particles.push(p);
          }
          activeEffects.push({ type: "confetti", targetId: event.targetId, elapsed: 0, duration: event.duration, graphics: particles });
        }
      }

      // Update active effects
      for (let i = activeEffects.length - 1; i >= 0; i--) {
        const eff = activeEffects[i];
        eff.elapsed += dt;
        const progress = eff.elapsed / eff.duration;

        if (progress >= 1) {
          for (const g of eff.graphics) {
            effectLayer.removeChild(g);
            g.destroy();
          }
          activeEffects.splice(i, 1);
          continue;
        }

        if (eff.type === "glow") {
          const g = eff.graphics[0];
          g.alpha = 0.3 * (1 - progress);
          g.scale.set(1 + progress * 0.5);
        }

        if (eff.type === "confetti") {
          eff.graphics.forEach((p, j) => {
            const angle = (j / eff.graphics.length) * Math.PI * 2;
            const radius = progress * 20;
            p.x += Math.cos(angle) * 0.5;
            p.y += -1 + progress * 2; // rise then fall
            p.alpha = 1 - progress;
          });
        }
      }
    };

    app.ticker.add(tickerFn);

    return () => {
      app.ticker.remove(tickerFn);
      world.removeChild(effectLayer);
      effectLayer.destroy({ children: true });
    };
  }, [appRef, worldRef, agentSpritesRef, queueRef, loading]);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:web -- src/components/office-view/__tests__/useCanvasEvents.test.ts`
Expected: All 3 tests PASS

- [ ] **Step 5: Integrate into RetroOfficeView with WebSocket wiring**

In `src/components/RetroOfficeView.tsx`, add imports:
```typescript
import { useCanvasEvents, CanvasEventQueue } from "./office-view/useCanvasEvents";
```

Add ref:
```typescript
const canvasEventQueueRef = useRef(new CanvasEventQueue());
```

Add hook call:
```typescript
useCanvasEvents(appRef, worldRef, agentSpritesRef, canvasEventQueueRef, loading);
```

Add a prop for the WebSocket `on` function. Update `RetroOfficeViewProps`:
```typescript
interface RetroOfficeViewProps {
  // ... existing props
  wsOn?: (type: string, fn: (payload: unknown) => void) => () => void;
}
```

Wire up WebSocket events to push to the queue:
```typescript
useEffect(() => {
  if (!wsOn) return;
  const unsubs = [
    wsOn("task_assigned", (payload: unknown) => {
      const p = payload as { agent_id?: string };
      if (p.agent_id) canvasEventQueueRef.current.push({ type: "glow", targetId: p.agent_id, duration: 500 });
    }),
    wsOn("task_completed", (payload: unknown) => {
      const p = payload as { agent_id?: string };
      if (p.agent_id) canvasEventQueueRef.current.push({ type: "confetti", targetId: p.agent_id, duration: 600 });
    }),
  ];
  return () => unsubs.forEach((u) => u());
}, [wsOn]);
```

Pass `wsOn` from `AppMainLayout.tsx` when rendering `RetroOfficeView`.

- [ ] **Step 6: Run tests and type check**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 7: Commit**

```bash
git add src/components/office-view/useCanvasEvents.ts src/components/office-view/__tests__/useCanvasEvents.test.ts src/components/RetroOfficeView.tsx
git commit -m "feat(office): add WebSocket-driven canvas events (glow pulse, confetti)"
```

---

## Task 8: Add Department Auras and CullerPlugin

**Files:**
- Modify: `src/components/office-view/useAmbientEffects.ts`
- Modify: `src/components/office-view/usePixiApp.ts`

- [ ] **Step 1: Add department aura rendering to useAmbientEffects**

At the end of the ticker function in `useAmbientEffects.ts`, after the idle oscillation loop, add department aura logic. This uses a `Graphics` overlay per department zone that shows activity level as a subtle radial glow:

```typescript
// Department aura — update only when agent statuses change, not every frame
// Track last known status hash to avoid unnecessary redraws
```

Add a `Map<string, Graphics>` for department auras, created once. In the ticker, every 2 seconds (not every frame), count working agents per department and update the aura alpha:

```typescript
let auraTimer = 0;
// Inside ticker:
auraTimer += dt;
if (auraTimer > 2000) {
  auraTimer = 0;
  // For each department, count working agents
  // Set aura graphics alpha: 0 (no activity) to 0.15 (high activity)
}
```

This is a lightweight alternative to `ColorMatrixFilter` — a simple semi-transparent colored circle behind each department zone. Avoids the GPU cost of per-department filters.

- [ ] **Step 2: Enable CullerPlugin in usePixiApp**

At the top of `usePixiApp.ts`, add import:
```typescript
import { extensions } from "pixi.js";
import { CullerPlugin } from "pixi.js";
```

After app initialization, enable culling:
```typescript
extensions.add(CullerPlugin);
```

On the world container and each major child container, set:
```typescript
container.cullable = true;
container.cullableChildren = true;
```

- [ ] **Step 3: Add background tab throttling**

In the ticker setup in `usePixiApp.ts`, add:
```typescript
document.addEventListener("visibilitychange", () => {
  if (app.ticker) {
    app.ticker.maxFPS = document.hidden ? 30 : 0; // 0 = unlimited
  }
});
```

- [ ] **Step 4: Run tests**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 5: Commit**

```bash
git add src/components/office-view/useAmbientEffects.ts src/components/office-view/usePixiApp.ts
git commit -m "feat(office): add department auras, CullerPlugin, and background throttling"
```

---

## Task 9: Add Context Menu (Right-Click on Agent)

**Files:**
- Modify: `src/components/office-view/useInWorldPanels.ts`
- Modify: `src/components/office-view/useAgentLayer.ts`

- [ ] **Step 1: Add context menu builder to useInWorldPanels**

Add a new exported function `buildContextMenu` that creates a small PixiJS Container with 4 menu items:

```typescript
export function buildContextMenu(
  agent: Agent,
  x: number,
  y: number,
  callbacks: {
    onAssignTask: (agent: Agent) => void;
    onOpenChat: (agent: Agent) => void;
    onViewLogs: (agent: Agent) => void;
  },
): Container {
  const menu = new Container();
  menu.label = "context-menu";
  menu.x = x;
  menu.y = y;

  const items = [
    { label: "Assign Task", cb: () => callbacks.onAssignTask(agent) },
    { label: "Open Chat", cb: () => callbacks.onOpenChat(agent) },
    { label: "View Logs", cb: () => callbacks.onViewLogs(agent) },
  ];

  const itemH = 22;
  const menuW = 110;
  const menuH = items.length * itemH + 8;

  const bg = new Graphics();
  bg.roundRect(0, 0, menuW, menuH, 4);
  bg.fill({ color: PALETTE.panelBg, alpha: 0.9 });
  bg.roundRect(0, 0, menuW, menuH, 4);
  bg.stroke({ color: PALETTE.panelBorder, width: 1, alpha: 0.8 });
  menu.addChild(bg);

  items.forEach((item, i) => {
    const row = new Container();
    row.y = 4 + i * itemH;
    row.eventMode = "static";
    row.cursor = "pointer";

    const hoverBg = new Graphics();
    hoverBg.rect(2, 0, menuW - 4, itemH);
    hoverBg.fill({ color: PALETTE.roomHoverFill, alpha: 0 });
    row.addChild(hoverBg);

    const text = new Text({
      text: item.label,
      style: { fontFamily: FONT, fontSize: 8, fill: PALETTE.textPrimary },
    });
    text.x = 8;
    text.y = 4;
    text.resolution = 2;
    row.addChild(text);

    row.on("pointerover", () => { hoverBg.clear().rect(2, 0, menuW - 4, itemH).fill({ color: PALETTE.roomHoverFill, alpha: 0.1 }); });
    row.on("pointerout", () => { hoverBg.clear().rect(2, 0, menuW - 4, itemH).fill({ color: PALETTE.roomHoverFill, alpha: 0 }); });
    row.on("pointerdown", (e) => { e.stopPropagation(); item.cb(); });

    menu.addChild(row);
  });

  return menu;
}
```

- [ ] **Step 2: Wire right-click in useAgentLayer**

In the agent container event setup in `useAgentLayer.ts`, add right-click handler:

```typescript
agentCont.on("rightclick", (e) => {
  e.stopPropagation();
  // Close existing panel/menu
  closePanelRef.current?.();
  // Build and show context menu at click position
  const menu = buildContextMenu(agent, agentCont.x + 16, agentCont.y - 10, {
    onAssignTask: (a) => onSelectAgentRef.current(a),
    onOpenChat: (a) => onSelectAgentRef.current(a),
    onViewLogs: (a) => onSelectAgentRef.current(a),
  });
  worldRef.current?.addChild(menu);
  // Store menu reference for cleanup on next click
});
```

This requires passing `closePanelRef`, `worldRef`, and `buildContextMenu` to `useAgentLayer` — or exposing a ref-based callback pattern similar to the panel system.

- [ ] **Step 3: Run tests**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 4: Commit**

```bash
git add src/components/office-view/useInWorldPanels.ts src/components/office-view/useAgentLayer.ts
git commit -m "feat(office): add right-click context menu on agents"
```

---

## Task 10: Remove Vignette Overlay and Clean Up AppMainLayout

**Files:**
- Modify: `src/app/AppMainLayout.tsx`

- [ ] **Step 1: Remove the vignette overlay div**

In `AppMainLayout.tsx` (~lines 371-377), remove:
```tsx
{/* Vignette overlay */}
<div
  className="pointer-events-none absolute inset-0"
  style={{
    boxShadow: "inset 0 0 60px 20px rgba(0,0,0,0.3)",
    borderRadius: 0,
  }}
/>
```

- [ ] **Step 2: Pass wsOn prop to RetroOfficeView**

Find the `RetroOfficeView` rendering (~line 360) and add the `wsOn` prop. The WebSocket `on` function should be available from the App component — check how it's passed down. If `AppMainLayout` receives it as a prop, pass it through:

```tsx
<RetroOfficeView
  departments={pack.officePresentation.departments}
  agents={pack.officePresentation.agents}
  servers={servers}
  serverAllocations={serverAllocations}
  onSelectAgent={onSelectAgent}
  onSelectServer={onSelectServer}
  onSelectDepartment={onSelectDepartment}
  wsOn={wsOn}
/>
```

If `wsOn` is not yet available in `AppMainLayout`, check how `useWebSocket` is used in `App.tsx` and thread the `on` function down through props.

- [ ] **Step 3: Run full test suite**

Run: `pnpm test:web && pnpm exec tsc --noEmit`
Expected: All pass

- [ ] **Step 4: Commit**

```bash
git add src/app/AppMainLayout.tsx
git commit -m "refactor(office): remove vignette overlay, wire WebSocket to OfficeView"
```

---

## Task 11: Integration Testing and Polish

**Files:**
- All modified files

- [ ] **Step 1: Run full unit test suite**

Run: `pnpm test`
Expected: All tests pass (web + API)

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Run lint and format**

Run: `pnpm lint:fix && pnpm format`
Expected: Clean

- [ ] **Step 4: Run format check**

Run: `pnpm format:check && pnpm lint`
Expected: No issues

- [ ] **Step 5: Manual smoke test**

Run: `pnpm dev`

Verify in browser at `http://localhost:8800`:
1. Office view loads with light background (no dark theme)
2. Agent sprites render with updated colors (softer green/yellow indicators)
3. Clicking an agent opens an In-World Panel next to the sprite
4. Panel shows name, status, provider, action buttons
5. Clicking a second agent closes the first panel, opens the new one
6. ESC key closes the panel
7. Hovering an agent makes name tag more prominent
8. Working agents emit small typing particles
9. Break agents emit coffee steam particles
10. AgentSidebar on the right still works
11. No vignette shadow around edges
12. Zoom control still works
13. Mobile layout still works (if testable)

- [ ] **Step 6: Commit any polish fixes**

```bash
git add -u
git commit -m "chore(office): integration polish and fixes"
```
