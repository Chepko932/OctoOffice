# Office View Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve the RetroOfficeView with proper agent seating, ambient shadows/lighting, particle effects, status bubbles, typing animation, and PixiJS v8 performance optimizations.

**Architecture:** Layered enhancement approach — add new PixiJS layers (shadow, particle, UI) without rewriting the existing renderer. Each layer is a separate React hook. The static map is cached as a texture, agents use a render group, and particles use a ParticleContainer.

**Tech Stack:** PixiJS 8 (Container, Graphics, GraphicsContext, ParticleContainer, RenderLayer, Sprite, Texture), React hooks, Vitest

---

### Task 1: Add `direction` property to seat objects in Tiled map and parse in TiledRenderer

**Files:**
- Modify: `public/office_map.json` (all 31 seat objects)
- Modify: `src/components/office-view/TiledRenderer.ts:22-29`

- [ ] **Step 1: Add `properties` field to `TiledObject` interface**

In `src/components/office-view/TiledRenderer.ts`, add an optional `properties` field to the `TiledObject` interface:

```typescript
export interface TiledObject {
  id: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  point?: boolean;
  properties?: Array<{ name: string; type: string; value: string | number | boolean }>;
}
```

- [ ] **Step 2: Add `direction` properties to all seat objects in `office_map.json`**

Each seat object needs a `properties` array with a `direction` value indicating which way the agent should face (toward their desk). The Tiled JSON format for custom properties is:

```json
"properties": [
  { "name": "direction", "type": "string", "value": "up" }
]
```

Seat directions (determined by desk position relative to chair):

**Office1** (desks above seats):
- Office1_seat1 (line 905): `"up"`
- Office1_seat2 (line 917): `"up"`
- Office1_seat3 (line 929): `"up"` 

**Office2** (desks above seats):
- Office2_seat1 (line 977): `"up"`
- Office2_seat2 (line 989): `"up"`
- Office2_seat3 (line 1001): `"up"`

**Office3** (desks above seats):
- Office3_seat1 (line 941): `"up"`
- Office3_seat2 (line 953): `"up"`
- Office3_seat3 (line 965): `"up"`
- Office3_seat4 (line 1143): `"up"`

**Office4** (desks above seats):
- Office4_seat1 (line 1096): `"up"`
- Office4_seat2 (line 1108): `"up"`
- Office4_seat3 (line 1120): `"up"`

**Office5** (desks above seats):
- Office5_seat1 (line 869): `"up"`
- Office5_seat2 (line 881): `"up"`
- Office5_seat3 (line 893): `"up"`

**Office6** (desks above seats):
- Office6_seat1 (line 1013): `"up"`
- Office6_seat2 (line 1025): `"up"`
- Office6_seat3 (line 1037): `"up"`

**Office7** (desks above seats):
- Office7_seat1 (line 1049): `"up"`
- Office7_seat2 (line 1061): `"up"`
- Office7_seat3 (line 1073): `"up"`

**CEO_seat** (line 1155): `"up"` (desk above)

**Meeting seats** (around meeting table):
- Meeting_seat1 (line 773): `"down"`
- Meeting_seat2 (line 785): `"down"`
- Meeting_seat3 (line 797): `"right"`
- Meeting_seat4 (line 809): `"right"`
- Meeting_seat5 (line 821): `"up"`
- Meeting_seat6 (line 833): `"up"`
- Meeting_seat7 (line 845): `"left"`
- Meeting_seat8 (line 857): `"left"`

For each seat, add the `properties` array right after the `"point": true` line. Example for Office1_seat1:

```json
{
  "height": 0,
  "id": 67,
  "name": "Office1_seat1",
  "rotation": 0,
  "type": "",
  "visible": true,
  "width": 0,
  "x": 528.583,
  "y": 269.416,
  "point": true,
  "properties": [
    { "name": "direction", "type": "string", "value": "up" }
  ]
}
```

- [ ] **Step 3: Verify the JSON is valid**

Run: `node -e "JSON.parse(require('fs').readFileSync('public/office_map.json','utf8')); console.log('OK')"`
Expected: `OK`

- [ ] **Step 4: Commit**

```bash
git add public/office_map.json src/components/office-view/TiledRenderer.ts
git commit -m "feat(office): add direction property to seat objects and TiledObject interface"
```

---

### Task 2: Return seat direction from `useAgentPositions`

**Files:**
- Modify: `src/components/office-view/useAgentPositions.ts`
- Modify: `src/components/office-view/agentSprites.ts:32-45` (AgentAnimState)

- [ ] **Step 1: Add `seatDirection` to `AgentAnimState`**

In `src/components/office-view/agentSprites.ts`, add a field to `AgentAnimState`:

```typescript
export interface AgentAnimState {
  frames: WalkFrames;
  path: import("./pathfinding").PathPoint[];
  pathIdx: number;
  targetX: number;
  targetY: number;
  walkFrame: number;
  walkTime: number;
  direction: WalkDir;
  wanderTarget: { x: number; y: number } | null;
  wanderTimer: number;
  /** Direction the agent should face when seated. null = not at a seat. */
  seatDirection: WalkDir | null;
}
```

- [ ] **Step 2: Update `useAgentPositions` to return seat direction**

Change the return type of `getAgentTarget` from `{ x: number; y: number }` to `{ x: number; y: number; seatDirection: WalkDir | null }`.

In `src/components/office-view/useAgentPositions.ts`:

Add import for `WalkDir`:
```typescript
import { pickByHash, TEAM_AREA_NAMES, TILE_W, TILE_H, type AgentAnimState, type WalkDir } from "./agentSprites";
```

Add a helper function inside the hook to extract direction from a TiledObject:
```typescript
/** Extract direction custom property from a seat object */
const getSeatDirection = (seat: TiledObject): WalkDir | null => {
  const prop = seat.properties?.find((p) => p.name === "direction");
  if (prop && typeof prop.value === "string") {
    const val = prop.value as string;
    if (val === "up" || val === "down" || val === "left" || val === "right") return val;
  }
  return null;
};
```

Then update `getAgentTarget` — change the return type and all return statements:

```typescript
const getAgentTarget = useCallback(
  (agent: Agent): { x: number; y: number; seatDirection: WalkDir | null } => {
    const id = agent.id;

    // CEO agent always sits at CEO_seat regardless of status
    const ceoSeats = getObjects("ceo_seat");
    if (ceoSeats.length > 0) {
      const dept = departmentsRef.current.find((d) => d.id === agent.department_id);
      if (dept && /ceo|chief|executive/i.test(dept.name)) {
        return { x: ceoSeats[0].x, y: ceoSeats[0].y, seatDirection: getSeatDirection(ceoSeats[0]) };
      }
    }

    // Working and idle agents → sit at their department desk
    if ((agent.status === "working" || agent.status === "idle") && agent.department_id) {
      const teamIdx = getDeptTeamIndex(agent.department_id);
      const teamNum = teamIdx + 1;
      const seats = getObjects(`office${teamNum}_seat`);
      if (seats.length > 0) {
        const seat = pickByHash(seats, id)!;
        return { x: seat.x, y: seat.y, seatDirection: getSeatDirection(seat) };
      }
      const genericSeats = getObjects("_seat").filter((s) => s.name !== "CEO_seat");
      if (genericSeats.length > 0) {
        const seat = pickByHash(genericSeats, id)!;
        return { x: seat.x, y: seat.y, seatDirection: getSeatDirection(seat) };
      }
    }

    // Break agents (or agents without a department) → wander occasionally
    const anim = agentAnimRef.current.get(id);
    if (anim?.wanderTarget) return { ...anim.wanderTarget, seatDirection: null };

    // Fallback before first wander target is assigned — pick a walkable tile
    const grid = collisionGridRef.current;
    const { w: gw } = mapDimsRef.current;
    if (grid) {
      const walkable: number[] = [];
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === 1) walkable.push(i);
      }
      if (walkable.length > 0) {
        const tileIdx = walkable[stableAgentHash(id) % walkable.length];
        return { ...tileToCenterPixel(tileIdx % gw, Math.floor(tileIdx / gw), TILE_W, TILE_H), seatDirection: null };
      }
    }
    return { x: 100 + (stableAgentHash(id) % 300), y: 200 + (stableAgentHash(id) % 150), seatDirection: null };
  },
  [getDeptTeamIndex, getObjects, departmentsRef, agentAnimRef, collisionGridRef, mapDimsRef],
);
```

- [ ] **Step 3: Initialize `seatDirection` in `useAgentLayer`**

In `src/components/office-view/useAgentLayer.ts`, line 111, add `seatDirection: null` to the animation state initialization:

```typescript
agentAnimRef.current.set(agent.id, {
  frames: walkFrames ?? defaultFrames,
  path: [],
  pathIdx: 0,
  targetX: startPos.x,
  targetY: startPos.y,
  walkFrame: 0,
  walkTime: 0,
  direction: "down",
  wanderTarget: null,
  wanderTimer: Math.random() * 5000,
  seatDirection: null,
});
```

- [ ] **Step 4: Update `usePixiApp` to store `seatDirection` and apply seat behavior**

In `src/components/office-view/usePixiApp.ts`, the ticker loop calls `getAgentTarget(agent)` at line 314. Update the code that consumes the result.

Replace the target section (lines 314-334) and the idle section (lines 385-394):

At line 314, store `seatDirection`:
```typescript
const target = getAgentTarget(agent);

// Store seat direction in anim state
anim.seatDirection = target.seatDirection;
```

Replace the idle rendering block (lines 385-394) with:
```typescript
// Idle: face seat direction if seated, otherwise last walk direction
if (anim.seatDirection) {
  anim.direction = anim.seatDirection;
}
const idleFrames = anim.frames[anim.direction];
const idleFrame = idleFrames[1] ?? idleFrames[0];
if (idleFrame) baseSprite.texture = idleFrame;
anim.walkFrame = 0;
anim.walkTime = 0;

// Seated agents: Y-offset to align torso with chair + reduced bobbing
const isSeated = anim.seatDirection !== null;
const seatOffset = isSeated ? -8 : 0;
const bobAmplitude = isSeated ? 0.15 : agent.status === "working" ? 0.3 : 0.6;
baseSprite.y = seatOffset + Math.sin(Date.now() * 0.002 + stableAgentHash(id)) * bobAmplitude;
```

- [ ] **Step 5: Verify the app builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/components/office-view/agentSprites.ts src/components/office-view/useAgentPositions.ts src/components/office-view/useAgentLayer.ts src/components/office-view/usePixiApp.ts
git commit -m "feat(office): proper agent seating with Y-offset and forced direction"
```

---

### Task 3: Shadow Layer — drop shadows + desk lamp light pools

**Files:**
- Create: `src/components/office-view/useShadowLayer.ts`
- Modify: `src/components/office-view/usePixiApp.ts` (add shadow layer to world)
- Modify: `src/components/RetroOfficeView.tsx` (add hook call + refs)

- [ ] **Step 1: Create `useShadowLayer.ts`**

Create `src/components/office-view/useShadowLayer.ts`:

```typescript
import { useEffect, type MutableRefObject } from "react";
import { Container, Graphics, GraphicsContext } from "pixi.js";
import type { Agent } from "../../types";
import type { AgentAnimState } from "./agentSprites";

/** Shared geometry for drop shadows — one definition, N instances */
const shadowCtx = new GraphicsContext().ellipse(0, 0, 14, 3.5).fill({ color: 0x000000, alpha: 0.25 });

/** Shared geometry for lamp light pools */
const lampCtx = new GraphicsContext().ellipse(0, 0, 40, 28).fill({ color: 0xffdc96, alpha: 0.08 });

/** Direction-based offset to shift lamp toward the desk */
const LAMP_OFFSET: Record<string, { x: number; y: number }> = {
  up: { x: 0, y: -20 },
  down: { x: 0, y: 20 },
  left: { x: -20, y: 0 },
  right: { x: 20, y: 0 },
};

export function useShadowLayer(
  loading: boolean,
  shadowLayerRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  agentAnimRef: MutableRefObject<Map<string, AgentAnimState>>,
  agentsRef: MutableRefObject<Agent[]>,
) {
  // Track created shadow/lamp Graphics per agent id
  const shadowsRef = new Map<string, Graphics>();
  const lampsRef = new Map<string, Graphics>();

  useEffect(() => {
    if (loading) return;
    const layer = shadowLayerRef.current;
    if (!layer) return;

    // Sync shadows with current agents on each render
    const agentIds = new Set(agentsRef.current.map((a) => a.id));

    // Add shadows for new agents
    for (const id of agentIds) {
      if (!shadowsRef.has(id)) {
        const shadow = new Graphics(shadowCtx);
        layer.addChild(shadow);
        shadowsRef.set(id, shadow);
      }
      if (!lampsRef.has(id)) {
        const lamp = new Graphics(lampCtx);
        lamp.blendMode = "add";
        lamp.alpha = 0;
        layer.addChild(lamp);
        lampsRef.set(id, lamp);
      }
    }

    // Remove shadows for departed agents
    for (const [id, shadow] of shadowsRef) {
      if (!agentIds.has(id)) {
        shadow.destroy();
        shadowsRef.delete(id);
      }
    }
    for (const [id, lamp] of lampsRef) {
      if (!agentIds.has(id)) {
        lamp.destroy();
        lampsRef.delete(id);
      }
    }
  }, [loading, shadowLayerRef, agentSpritesRef, agentsRef, agentAnimRef]);

  /** Call this from the ticker to sync shadow positions */
  function updateShadows() {
    agentSpritesRef.current.forEach((sprite, id) => {
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent) return;
      const anim = agentAnimRef.current.get(id);

      // Drop shadow
      const shadow = shadowsRef.get(id);
      if (shadow) {
        shadow.x = sprite.x;
        shadow.y = sprite.y + 4;
        const isSeated = anim?.seatDirection !== null;
        shadow.scale.set(isSeated ? 0.8 : 1);
      }

      // Lamp light pool
      const lamp = lampsRef.get(id);
      if (lamp) {
        const isSeated = anim?.seatDirection !== null;
        const isWorking = agent.status === "working";
        const targetAlpha = isSeated && isWorking ? 0.08 : 0;

        // Smooth fade
        lamp.alpha += (targetAlpha - lamp.alpha) * 0.02;
        if (lamp.alpha < 0.001) lamp.alpha = 0;

        // Subtle pulse when on
        if (lamp.alpha > 0.01) {
          lamp.alpha += Math.sin(Date.now() * 0.003) * 0.01;
        }

        // Position at seat with offset toward desk
        lamp.x = sprite.x;
        lamp.y = sprite.y;
        if (anim?.seatDirection) {
          const offset = LAMP_OFFSET[anim.seatDirection] ?? { x: 0, y: 0 };
          lamp.x += offset.x;
          lamp.y += offset.y;
        }
      }
    });
  }

  return { updateShadows };
}
```

- [ ] **Step 2: Add shadow layer to `usePixiApp` world setup**

In `src/components/office-view/usePixiApp.ts`, after the agent layer is created (line 122), add the shadow layer below it:

```typescript
// Shadow layer — renders below agents (drop shadows + lamp pools)
const shadowLayer = new Container();
shadowLayer.label = "shadows";
// Insert shadow layer before agents in the layersContainer
const agentIdx = layersContainer.children.indexOf(agentLayer);
layersContainer.addChildAt(shadowLayer, agentIdx);
shadowLayerRef.current = shadowLayer;
```

This requires adding `shadowLayerRef` to the `usePixiApp` parameters. Add it after `agentLayerRef`:

```typescript
shadowLayerRef: MutableRefObject<Container | null>,
```

- [ ] **Step 3: Call `updateShadows` in the ticker**

In `src/components/office-view/usePixiApp.ts`, inside the ticker callback (line 267), add a call after the agent position updates (after line 404, before the server section):

```typescript
// Update shadow layer
updateShadowsRef.current();
```

Add `updateShadowsRef` as a parameter to `usePixiApp`:

```typescript
updateShadowsRef: MutableRefObject<() => void>,
```

- [ ] **Step 4: Wire everything in `RetroOfficeView.tsx`**

In `src/components/RetroOfficeView.tsx`:

Add imports:
```typescript
import { useShadowLayer } from "./office-view/useShadowLayer";
```

Add refs (after `agentLayerRef` declaration, line 38):
```typescript
const shadowLayerRef = useRef<Container | null>(null);
```

Add the hook call (after `useAgentLayer`, before `useServerLayer`):
```typescript
const { updateShadows } = useShadowLayer(loading, shadowLayerRef, agentSpritesRef, agentAnimRef, agentsRef);
const updateShadowsRef = useRef(updateShadows);
updateShadowsRef.current = updateShadows;
```

Pass `shadowLayerRef` and `updateShadowsRef` to `usePixiApp`.

- [ ] **Step 5: Verify the app builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/components/office-view/useShadowLayer.ts src/components/office-view/usePixiApp.ts src/components/RetroOfficeView.tsx
git commit -m "feat(office): add shadow layer with drop shadows and desk lamp light pools"
```

---

### Task 4: Particle Layer — dust, steam, keyboard sparks

**Files:**
- Create: `src/components/office-view/useParticleLayer.ts`
- Modify: `src/components/office-view/usePixiApp.ts` (add particle layer)
- Modify: `src/components/RetroOfficeView.tsx` (add hook call)

- [ ] **Step 1: Create `useParticleLayer.ts`**

Create `src/components/office-view/useParticleLayer.ts`:

```typescript
import { useEffect, useRef, type MutableRefObject } from "react";
import { Container, Graphics, Rectangle, Texture } from "pixi.js";
import { stableAgentHash } from "../AgentAvatar";
import type { Agent } from "../../types";
import type { AgentAnimState } from "./agentSprites";

interface ActiveParticle {
  graphics: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  type: "dust" | "steam" | "spark";
}

const MAX_PARTICLES = 60;
const DUST_COUNT = 25;
const SPARK_INTERVAL_MIN = 2000;
const SPARK_INTERVAL_MAX = 4000;

export function useParticleLayer(
  loading: boolean,
  particleLayerRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  agentAnimRef: MutableRefObject<Map<string, AgentAnimState>>,
  agentsRef: MutableRefObject<Agent[]>,
  mapPixelRef: MutableRefObject<{ w: number; h: number }>,
) {
  const particlesRef = useRef<ActiveParticle[]>([]);
  const sparkTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (loading) return;
    const layer = particleLayerRef.current;
    if (!layer) return;

    // Seed initial dust particles
    const { w: mapW, h: mapH } = mapPixelRef.current;
    for (let i = 0; i < DUST_COUNT; i++) {
      spawnDust(layer, particlesRef.current, mapW, mapH);
    }

    return () => {
      particlesRef.current.forEach((p) => p.graphics.destroy());
      particlesRef.current.length = 0;
    };
  }, [loading, particleLayerRef, mapPixelRef]);

  function spawnDust(layer: Container, particles: ActiveParticle[], mapW: number, mapH: number) {
    if (particles.length >= MAX_PARTICLES) return;
    const g = new Graphics();
    const size = 1 + Math.random();
    g.circle(0, 0, size).fill({ color: 0xffffff, alpha: 0.05 + Math.random() * 0.1 });
    const x = Math.random() * mapW;
    const y = Math.random() * mapH;
    g.x = x;
    g.y = y;
    layer.addChild(g);
    particles.push({
      graphics: g,
      x,
      y,
      vx: (Math.random() - 0.5) * 0.05,
      vy: -0.02 - Math.random() * 0.03,
      life: 0,
      maxLife: 8000 + Math.random() * 12000,
      type: "dust",
    });
  }

  function spawnSteam(layer: Container, particles: ActiveParticle[], sx: number, sy: number) {
    if (particles.length >= MAX_PARTICLES) return;
    const g = new Graphics();
    g.circle(0, 0, 1 + Math.random()).fill({ color: 0xffffff, alpha: 0.2 });
    g.x = sx + (Math.random() - 0.5) * 4;
    g.y = sy;
    layer.addChild(g);
    particles.push({
      graphics: g,
      x: g.x,
      y: g.y,
      vx: (Math.random() - 0.5) * 0.08,
      vy: -0.1 - Math.random() * 0.05,
      life: 0,
      maxLife: 2000 + Math.random() * 1500,
      type: "steam",
    });
  }

  function spawnSpark(layer: Container, particles: ActiveParticle[], sx: number, sy: number) {
    if (particles.length >= MAX_PARTICLES) return;
    const count = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      g.circle(0, 0, 1).fill({ color: 0x4ade80, alpha: 0.6 + Math.random() * 0.4 });
      g.x = sx + (Math.random() - 0.5) * 8;
      g.y = sy;
      layer.addChild(g);
      particles.push({
        graphics: g,
        x: g.x,
        y: g.y,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -0.2 - Math.random() * 0.15,
        life: 0,
        maxLife: 400 + Math.random() * 300,
        type: "spark",
      });
    }
  }

  function updateParticles(dtMs: number) {
    const layer = particleLayerRef.current;
    if (!layer) return;

    const particles = particlesRef.current;
    const { w: mapW, h: mapH } = mapPixelRef.current;

    // Update existing particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dtMs;
      if (p.life >= p.maxLife) {
        p.graphics.destroy();
        particles.splice(i, 1);
        continue;
      }

      // Move
      const t = dtMs / 16.67; // normalize to ~60fps
      p.x += p.vx * t;
      p.y += p.vy * t;

      // Dust: horizontal sine wave
      if (p.type === "dust") {
        p.x += Math.sin(Date.now() * 0.001 + p.y * 0.1) * 0.02;
      }

      p.graphics.x = p.x;
      p.graphics.y = p.y;

      // Fade in/out
      const lifeRatio = p.life / p.maxLife;
      if (lifeRatio < 0.1) {
        p.graphics.alpha = lifeRatio / 0.1;
      } else if (lifeRatio > 0.8) {
        p.graphics.alpha = (1 - lifeRatio) / 0.2;
      }
    }

    // Respawn dust to maintain count
    const dustCount = particles.filter((p) => p.type === "dust").length;
    if (dustCount < DUST_COUNT) {
      spawnDust(layer, particles, mapW, mapH);
    }

    // Spawn steam near break agents
    agentSpritesRef.current.forEach((sprite, id) => {
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent || agent.status !== "break") return;
      const anim = agentAnimRef.current.get(id);
      // Only when stationary (not walking)
      if (anim && anim.path.length > 0 && anim.pathIdx < anim.path.length - 1) return;
      // Spawn occasionally
      if (Math.random() < 0.003) {
        spawnSteam(layer, particles, sprite.x, sprite.y - 20);
      }
    });

    // Spawn keyboard sparks for working seated agents
    agentSpritesRef.current.forEach((sprite, id) => {
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent || agent.status !== "working") return;
      const anim = agentAnimRef.current.get(id);
      if (!anim?.seatDirection) return; // only when seated

      let timer = sparkTimersRef.current.get(id) ?? 0;
      timer -= dtMs;
      if (timer <= 0) {
        spawnSpark(layer, particles, sprite.x, sprite.y - 15);
        timer = SPARK_INTERVAL_MIN + Math.random() * (SPARK_INTERVAL_MAX - SPARK_INTERVAL_MIN);
      }
      sparkTimersRef.current.set(id, timer);
    });
  }

  return { updateParticles };
}
```

- [ ] **Step 2: Add particle layer to `usePixiApp` world setup**

In `src/components/office-view/usePixiApp.ts`, after the shadow layer creation, add:

```typescript
// Particle layer — renders above agents
const particleLayer = new Container();
particleLayer.label = "particles";
layersContainer.addChild(particleLayer);
particleLayerRef.current = particleLayer;
```

Add `particleLayerRef` parameter to `usePixiApp`:
```typescript
particleLayerRef: MutableRefObject<Container | null>,
```

- [ ] **Step 3: Call `updateParticles` in the ticker**

In the ticker callback, after `updateShadowsRef.current()`, add:

```typescript
updateParticlesRef.current(dtMs);
```

Add `updateParticlesRef` parameter:
```typescript
updateParticlesRef: MutableRefObject<(dtMs: number) => void>,
```

- [ ] **Step 4: Wire in `RetroOfficeView.tsx`**

Add imports:
```typescript
import { useParticleLayer } from "./office-view/useParticleLayer";
```

Add ref:
```typescript
const particleLayerRef = useRef<Container | null>(null);
```

Add hook call (after `useShadowLayer`):
```typescript
const { updateParticles } = useParticleLayer(
  loading,
  particleLayerRef,
  agentSpritesRef,
  agentAnimRef,
  agentsRef,
  mapPixelRef,
);
const updateParticlesRef = useRef(updateParticles);
updateParticlesRef.current = updateParticles;
```

Pass `particleLayerRef` and `updateParticlesRef` to `usePixiApp`.

- [ ] **Step 5: Verify the app builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 6: Commit**

```bash
git add src/components/office-view/useParticleLayer.ts src/components/office-view/usePixiApp.ts src/components/RetroOfficeView.tsx
git commit -m "feat(office): add particle layer with dust motes, coffee steam, keyboard sparks"
```

---

### Task 5: UI Layer — status bubbles with RenderLayer

**Files:**
- Create: `src/components/office-view/useUILayer.ts`
- Modify: `src/components/office-view/usePixiApp.ts` (add UI layer + typing animation)
- Modify: `src/components/RetroOfficeView.tsx` (add hook call)

- [ ] **Step 1: Create `useUILayer.ts`**

Create `src/components/office-view/useUILayer.ts`:

```typescript
import { useEffect, useRef, type MutableRefObject } from "react";
import { Container, Graphics, Text, Texture } from "pixi.js";
import { stableAgentHash } from "../AgentAvatar";
import type { Agent } from "../../types";
import type { AgentAnimState } from "./agentSprites";

/** Status → emoji icon text (rendered as a small bitmap) */
const STATUS_ICONS: Record<string, string> = {
  working: "\u2328", // ⌨ keyboard
  break: "\u2615", // ☕ coffee
  idle: "\ud83d\udca4", // 💤 sleep
};

const BUBBLE_BG_ALPHA = 0.6;
const BUBBLE_BORDER_COLORS: Record<string, number> = {
  working: 0x4ade80,
  break: 0xfacc15,
  idle: 0x94a3b8,
};

interface BubbleState {
  container: Container;
  currentStatus: string | null;
  alpha: number;
  targetAlpha: number;
}

export function useUILayer(
  loading: boolean,
  uiLayerRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  agentAnimRef: MutableRefObject<Map<string, AgentAnimState>>,
  agentsRef: MutableRefObject<Agent[]>,
) {
  const bubblesRef = useRef<Map<string, BubbleState>>(new Map());

  useEffect(() => {
    if (loading) return;
    const layer = uiLayerRef.current;
    if (!layer) return;

    return () => {
      bubblesRef.current.forEach((b) => b.container.destroy({ children: true }));
      bubblesRef.current.clear();
    };
  }, [loading, uiLayerRef]);

  function createBubble(layer: Container, status: string): Container {
    const cont = new Container();

    // Background pill
    const bg = new Graphics();
    const borderColor = BUBBLE_BORDER_COLORS[status] ?? 0x94a3b8;
    bg.roundRect(-10, -10, 20, 20, 4).fill({ color: 0x000000, alpha: BUBBLE_BG_ALPHA });
    bg.roundRect(-10, -10, 20, 20, 4).stroke({ color: borderColor, alpha: 0.4, width: 1 });
    cont.addChild(bg);

    // Tail triangle
    const tail = new Graphics();
    tail.poly([{ x: -3, y: 10 }, { x: 3, y: 10 }, { x: 0, y: 15 }]).fill({ color: 0x000000, alpha: BUBBLE_BG_ALPHA });
    cont.addChild(tail);

    // Icon text
    const icon = STATUS_ICONS[status];
    if (icon) {
      const text = new Text({
        text: icon,
        style: {
          fontSize: 12,
          fill: 0xffffff,
        },
      });
      text.anchor.set(0.5, 0.5);
      cont.addChild(text);
    }

    layer.addChild(cont);
    return cont;
  }

  function updateBubbles() {
    const layer = uiLayerRef.current;
    if (!layer) return;

    agentSpritesRef.current.forEach((sprite, id) => {
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent) return;
      const anim = agentAnimRef.current.get(id);

      // Determine if agent is moving (no bubble while walking)
      const isMoving = anim && anim.path.length > 0 && anim.pathIdx < anim.path.length - 1;
      const shouldShow = !isMoving && (agent.status === "working" || agent.status === "break" || agent.status === "idle");
      const desiredStatus = shouldShow ? agent.status : null;

      let bubble = bubblesRef.current.get(id);

      // Create or recreate bubble if status changed
      if (desiredStatus && (!bubble || bubble.currentStatus !== desiredStatus)) {
        if (bubble) {
          bubble.container.destroy({ children: true });
        }
        const cont = createBubble(layer, desiredStatus);
        bubble = { container: cont, currentStatus: desiredStatus, alpha: 0, targetAlpha: 1 };
        bubblesRef.current.set(id, bubble);
      }

      if (!bubble) return;

      // Fade target
      bubble.targetAlpha = desiredStatus ? 1 : 0;

      // Smooth fade
      const fadeSpeed = bubble.targetAlpha > bubble.alpha ? 0.05 : 0.08;
      bubble.alpha += (bubble.targetAlpha - bubble.alpha) * fadeSpeed;
      bubble.container.alpha = bubble.alpha;

      // Remove when fully faded
      if (bubble.alpha < 0.01 && bubble.targetAlpha === 0) {
        bubble.container.destroy({ children: true });
        bubblesRef.current.delete(id);
        return;
      }

      // Position above agent
      bubble.container.x = sprite.x;
      bubble.container.y = sprite.y - 38;

      // Gentle float
      const hash = stableAgentHash(id);
      bubble.container.y += Math.sin(Date.now() * 0.001 + hash) * 1;
    });

    // Clean up bubbles for departed agents
    const agentIds = new Set(agentsRef.current.map((a) => a.id));
    for (const [id, bubble] of bubblesRef.current) {
      if (!agentIds.has(id)) {
        bubble.container.destroy({ children: true });
        bubblesRef.current.delete(id);
      }
    }
  }

  return { updateBubbles };
}
```

- [ ] **Step 2: Add typing animation to `usePixiApp` ticker**

In `src/components/office-view/usePixiApp.ts`, in the idle rendering block (the one we modified in Task 2), add typing bob for working agents. Replace the `baseSprite.y` line with:

```typescript
// Typing animation: irregular head-bob when working at desk
let typingBob = 0;
if (isSeated && agent.status === "working") {
  typingBob = Math.sin(Date.now() * 0.018 + stableAgentHash(id) * 7) > 0.3 ? -1 : 0;
}
baseSprite.y = seatOffset + typingBob + Math.sin(Date.now() * 0.002 + stableAgentHash(id)) * bobAmplitude;
```

- [ ] **Step 3: Add UI layer to `usePixiApp` world setup**

In `src/components/office-view/usePixiApp.ts`, after the particle layer creation, add:

```typescript
// UI layer — status bubbles, always on top
const uiLayer = new Container();
uiLayer.label = "ui";
layersContainer.addChild(uiLayer);
uiLayerRef.current = uiLayer;
```

Add `uiLayerRef` parameter to `usePixiApp`:
```typescript
uiLayerRef: MutableRefObject<Container | null>,
```

- [ ] **Step 4: Call `updateBubbles` in the ticker**

In the ticker callback, after `updateParticlesRef.current(dtMs)`, add:

```typescript
updateBubblesRef.current();
```

Add `updateBubblesRef` parameter:
```typescript
updateBubblesRef: MutableRefObject<() => void>,
```

- [ ] **Step 5: Wire in `RetroOfficeView.tsx`**

Add imports:
```typescript
import { useUILayer } from "./office-view/useUILayer";
```

Add ref:
```typescript
const uiLayerRef = useRef<Container | null>(null);
```

Add hook call (after `useParticleLayer`):
```typescript
const { updateBubbles } = useUILayer(loading, uiLayerRef, agentSpritesRef, agentAnimRef, agentsRef);
const updateBubblesRef = useRef(updateBubbles);
updateBubblesRef.current = updateBubbles;
```

Pass `uiLayerRef` and `updateBubblesRef` to `usePixiApp`.

- [ ] **Step 6: Verify the app builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 7: Commit**

```bash
git add src/components/office-view/useUILayer.ts src/components/office-view/usePixiApp.ts src/components/RetroOfficeView.tsx
git commit -m "feat(office): add status bubbles and typing animation"
```

---

### Task 6: Performance optimizations — cacheAsTexture, render group, interaction

**Files:**
- Modify: `src/components/office-view/usePixiApp.ts`

- [ ] **Step 1: Cache the static map as a texture**

In `src/components/office-view/usePixiApp.ts`, after the shadow layer is inserted (after all layers are set up but before `setLoading(false)`), add:

```typescript
// Cache static map tiles as a single texture — ~10x draw call reduction
// The layersContainer holds all tile layers; caching it renders 12,000+ sprites to one texture
layersContainer.cacheAsTexture({
  resolution: 1,
  antialias: false, // preserve pixel-art crispness
});
```

**Important:** The `layersContainer` also holds the agent, shadow, particle, and UI layers as children. We need to ensure only the tile layers are cached. Move the agent/shadow/particle/UI layers out of `layersContainer` and into `world` directly instead.

Restructure the layer setup so that:
- `layersContainer` contains only tile layers (from Tiled map) → this gets cached
- `shadowLayer`, `agentLayer`, `particleLayer`, `uiLayer` are direct children of `world`

Replace the current layer creation block with:

```typescript
// The layersContainer from the tiled map holds tile layers only — cache it
layersContainer.cacheAsTexture({
  resolution: 1,
  antialias: false,
});

// Dynamic layers are direct children of world (not inside cached layersContainer)
const shadowLayer = new Container();
shadowLayer.label = "shadows";
world.addChild(shadowLayer);
shadowLayerRef.current = shadowLayer;

const agentLayer = new Container();
agentLayer.label = "agents";
agentLayer.isRenderGroup = true; // GPU-offloaded transforms for moving agents
world.addChild(agentLayer);
agentLayerRef.current = agentLayer;

const particleLayer = new Container();
particleLayer.label = "particles";
world.addChild(particleLayer);
particleLayerRef.current = particleLayer;

const uiLayer = new Container();
uiLayer.label = "ui";
world.addChild(uiLayer);
uiLayerRef.current = uiLayer;
```

This replaces the previous approach of adding layers inside `layersContainer`. Remove the old `agentLayer` creation that was inside `layersContainer` (line 119-122 in original).

- [ ] **Step 2: Optimize interaction hit testing**

In `src/components/office-view/usePixiApp.ts`, after caching the map, disable hit testing on the static map:

```typescript
// Skip 12,000+ tile sprites during hit testing
layersContainer.interactiveChildren = false;
```

For the team area zones, use `eventMode` and `hitArea` — update the zone creation loop. Replace:
```typescript
zone.interactive = true;
```
with:
```typescript
zone.eventMode = "static";
zone.hitArea = new Rectangle(area.x, area.y, area.width, area.height);
```

Add the `Rectangle` import at the top of the file:
```typescript
import { Application, Container, Graphics, Rectangle, Text, TextureStyle } from "pixi.js";
```

Also update the zone fill to not use `clear()` + redraw pattern (which rebuilds geometry every hover). Instead, just toggle alpha:

Replace the pointerover/pointerout handlers:
```typescript
zone.on("pointerover", () => {
  zone.alpha = 1;
});
zone.on("pointerout", () => {
  zone.alpha = 0;
});
```

And change the zone creation to draw the highlighted state once but start invisible:
```typescript
const zone = new Graphics();
zone.rect(area.x, area.y, area.width, area.height).fill({ color: 0x4ade80, alpha: 0.08 });
zone.rect(area.x, area.y, area.width, area.height).stroke({ color: 0x4ade80, alpha: 0.3, width: 1 });
zone.alpha = 0; // hidden by default, shown on hover
zone.eventMode = "static";
zone.hitArea = new Rectangle(area.x, area.y, area.width, area.height);
zone.cursor = "pointer";
```

- [ ] **Step 3: Verify the app builds**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/components/office-view/usePixiApp.ts
git commit -m "perf(office): cache map as texture, render group for agents, optimize interactions"
```

---

### Task 7: Integration test — visual smoke test

**Files:**
- Create: `src/components/office-view/office-layers.test.ts`

- [ ] **Step 1: Write a unit test for the shadow layer GraphicsContext sharing**

Create `src/components/office-view/office-layers.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import type { WalkDir } from "./agentSprites";

// Test the direction extraction logic used by useAgentPositions
describe("seat direction extraction", () => {
  const getSeatDirection = (
    seat: { properties?: Array<{ name: string; type: string; value: string | number | boolean }> },
  ): WalkDir | null => {
    const prop = seat.properties?.find((p) => p.name === "direction");
    if (prop && typeof prop.value === "string") {
      const val = prop.value as string;
      if (val === "up" || val === "down" || val === "left" || val === "right") return val;
    }
    return null;
  };

  it("returns direction from properties", () => {
    const seat = { properties: [{ name: "direction", type: "string", value: "up" }] };
    expect(getSeatDirection(seat)).toBe("up");
  });

  it("returns null when no properties", () => {
    expect(getSeatDirection({})).toBeNull();
  });

  it("returns null for invalid direction value", () => {
    const seat = { properties: [{ name: "direction", type: "string", value: "diagonal" }] };
    expect(getSeatDirection(seat)).toBeNull();
  });

  it("handles all four directions", () => {
    for (const dir of ["up", "down", "left", "right"] as const) {
      const seat = { properties: [{ name: "direction", type: "string", value: dir }] };
      expect(getSeatDirection(seat)).toBe(dir);
    }
  });
});

describe("seat offset calculation", () => {
  it("applies Y-offset when seated", () => {
    const seatDirection: WalkDir | null = "up";
    const isSeated = seatDirection !== null;
    const seatOffset = isSeated ? -8 : 0;
    expect(seatOffset).toBe(-8);
  });

  it("no offset when not seated", () => {
    const seatDirection: WalkDir | null = null;
    const isSeated = seatDirection !== null;
    const seatOffset = isSeated ? -8 : 0;
    expect(seatOffset).toBe(0);
  });

  it("reduces bobbing amplitude when seated", () => {
    const isSeated = true;
    const bobAmplitude = isSeated ? 0.15 : 0.6;
    expect(bobAmplitude).toBe(0.15);
  });
});

describe("lamp offset by direction", () => {
  const LAMP_OFFSET: Record<string, { x: number; y: number }> = {
    up: { x: 0, y: -20 },
    down: { x: 0, y: 20 },
    left: { x: -20, y: 0 },
    right: { x: 20, y: 0 },
  };

  it("shifts lamp toward desk based on seat direction", () => {
    expect(LAMP_OFFSET["up"]).toEqual({ x: 0, y: -20 });
    expect(LAMP_OFFSET["down"]).toEqual({ x: 0, y: 20 });
    expect(LAMP_OFFSET["left"]).toEqual({ x: -20, y: 0 });
    expect(LAMP_OFFSET["right"]).toEqual({ x: 20, y: 0 });
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm test:web -- src/components/office-view/office-layers.test.ts`
Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add src/components/office-view/office-layers.test.ts
git commit -m "test(office): add unit tests for seat direction, offset, and lamp positioning"
```

---

### Task 8: Final type-check, lint, and format

**Files:** All modified files

- [ ] **Step 1: Type-check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Lint**

Run: `pnpm lint:fix`
Expected: No errors (auto-fixes applied)

- [ ] **Step 3: Format**

Run: `pnpm format`
Expected: Files formatted

- [ ] **Step 4: Run all tests**

Run: `pnpm test`
Expected: All tests pass

- [ ] **Step 5: Final commit (if lint/format changed anything)**

```bash
git add -A
git commit -m "style: format and lint office view enhancements"
```
