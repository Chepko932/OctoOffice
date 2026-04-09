# New Office Map Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the old office map with `newoffice.tmx`, removing the Break Room, adding Office_6, giving idle agents hallway-wandering behavior, and switching room labels to VT323.

**Architecture:** Four sequential layers — (1) fix + convert the TMX, (2) update pathfinding layer names + office count, (3) replace the idle/break-room system with a wander timer, (4) swap fonts and clean up labels. Each layer is independently testable in the running dev server.

**Tech Stack:** Tiled TMX/JSON, Pixi.js 8, React 19, TypeScript 5.9, Vitest

---

## File Map

| File | Change |
|------|--------|
| `newoffice.tmx` | Rename duplicate Office_4 objects to Office_6 |
| `public/office_map.json` | Regenerated from TMX via existing script |
| `src/components/office-view/pathfinding.ts` | `"Walls7"` → `"walls7"` in OBSTACLE_LAYERS |
| `src/components/RetroOfficeView.tsx` | +wander state, -breakroom logic, -Break Room label, font swap, TEAM_AREA_NAMES +1 |
| `index.html` | Add VT323 Google Fonts link |

---

## Task 1: Fix naming error in newoffice.tmx

**Files:**
- Modify: `newoffice.tmx`

The new map has two objects both named `Office_4`. The one at the top-right (object id=88, x=739, y=24.67) is a distinct room and must be `Office_6`. Its three seat points (ids 89–91) must also be renamed.

- [ ] **Step 1: Edit newoffice.tmx — rename room object**

Find this block (around line 503):
```xml
  <object id="88" name="Office_4" x="739" y="24.6667" width="215.334" height="176"/>
```
Change to:
```xml
  <object id="88" name="Office_6" x="739" y="24.6667" width="215.334" height="176"/>
```

- [ ] **Step 2: Rename the three seat points below it**

Find (around lines 504–512):
```xml
  <object id="89" name="Office4_seat1" x="785.333" y="75.334">
   <point/>
  </object>
  <object id="90" name="Office4_seat2" x="849.333" y="74">
   <point/>
  </object>
  <object id="91" name="Office4_seat3" x="882" y="140">
   <point/>
  </object>
```
Change to:
```xml
  <object id="89" name="Office6_seat1" x="785.333" y="75.334">
   <point/>
  </object>
  <object id="90" name="Office6_seat2" x="849.333" y="74">
   <point/>
  </object>
  <object id="91" name="Office6_seat3" x="882" y="140">
   <point/>
  </object>
```

- [ ] **Step 3: Verify no remaining duplicate names**

```bash
grep 'name="Office_4"' /home/adminis/Projects/claw-empire/newoffice.tmx
```
Expected: exactly one match (the legitimate Office_4 at y≈406).

```bash
grep 'name="Office6' /home/adminis/Projects/claw-empire/newoffice.tmx
```
Expected: four matches (Office_6 room + three seats).

- [ ] **Step 4: Convert TMX to JSON**

```bash
cd /home/adminis/Projects/claw-empire
node scripts/tmx-to-json.mjs newoffice.tmx public/office_map.json
```
Expected output:
```
Wrote public/office_map.json (19 layers, 3 tilesets)
```
(Layer count may vary by ±1 depending on empty layers in TMX — main check: 3 tilesets.)

- [ ] **Step 5: Verify JSON structure**

```bash
node -e "
const m = JSON.parse(require('fs').readFileSync('public/office_map.json','utf8'));
console.log('size:', m.width, 'x', m.height);
const og = m.layers.find(l => l.type === 'objectgroup');
const names = og.objects.map(o => o.name);
console.log('Office_6 present:', names.includes('Office_6'));
console.log('Office_4 count:', names.filter(n => n === 'Office_4').length);
console.log('Office6_seat count:', names.filter(n => n.startsWith('Office6_seat')).length);
"
```
Expected:
```
size: 30 x 20
Office_6 present: true
Office_4 count: 1
Office6_seat count: 3
```

- [ ] **Step 6: Commit**

```bash
git add newoffice.tmx public/office_map.json
git commit -m "chore(map): fix Office_6 naming in TMX and regenerate office_map.json"
```

---

## Task 2: Fix pathfinding layer name + extend office count

**Files:**
- Modify: `src/components/office-view/pathfinding.ts:11`
- Modify: `src/components/RetroOfficeView.tsx:81`

The new TMX uses `walls7` (lowercase `w`) for the seventh wall layer. The existing `OBSTACLE_LAYERS` list has `"Walls7"` (capital), which the case-sensitive `Map.get()` call will miss, leaving those tiles walkable when they shouldn't be.

`TEAM_AREA_NAMES` controls how many distinct offices agents map to. It currently has 5 entries; add a 6th so Office_6 is used.

- [ ] **Step 1: Write a failing test for the layer-name fix**

Create `src/components/office-view/pathfinding.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { buildCollisionGrid } from "./pathfinding";
import type { TiledMap } from "./TiledRenderer";

function makeMap(layerName: string, tileValue: number): TiledMap {
  return {
    width: 2,
    height: 1,
    tilewidth: 32,
    tileheight: 32,
    tilesets: [],
    layers: [
      { name: "Floor", type: "tilelayer", data: [1, 1], visible: true, opacity: 1 },
      { name: layerName, type: "tilelayer", data: [tileValue, 0], visible: true, opacity: 1 },
    ],
  };
}

describe("buildCollisionGrid", () => {
  it("treats walls7 (lowercase) as an obstacle", () => {
    const grid = buildCollisionGrid(makeMap("walls7", 999));
    expect(grid[0]).toBe(0); // blocked by walls7 tile
    expect(grid[1]).toBe(1); // no obstacle on second tile
  });

  it("treats Walls7 (old capitalization) as NOT an obstacle", () => {
    // After the fix, "Walls7" is removed from the list — this verifies the old name no longer blocks
    const grid = buildCollisionGrid(makeMap("Walls7", 999));
    // "Walls7" is not in OBSTACLE_LAYERS after the fix, so tile should be walkable
    expect(grid[0]).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm test:web --reporter=verbose src/components/office-view/pathfinding.test.ts
```
Expected: FAIL — first test fails because `walls7` is not yet in OBSTACLE_LAYERS.

- [ ] **Step 3: Fix pathfinding.ts**

In `src/components/office-view/pathfinding.ts`, replace line 12:
```ts
  "Walls7",
```
With:
```ts
  "walls7",
```

- [ ] **Step 4: Run test to verify it passes**

```bash
pnpm test:web --reporter=verbose src/components/office-view/pathfinding.test.ts
```
Expected: PASS (both tests).

- [ ] **Step 5: Extend TEAM_AREA_NAMES to 6 offices**

In `src/components/RetroOfficeView.tsx`, line 81:
```ts
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5"];
```
Change to:
```ts
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5", "team6"];
```

- [ ] **Step 6: Commit**

```bash
git add src/components/office-view/pathfinding.ts src/components/office-view/pathfinding.test.ts src/components/RetroOfficeView.tsx
git commit -m "fix(pathfinding): walls7 layer name casing + extend to 6 office areas"
```

---

## Task 3: Add VT323 font + update labels

**Files:**
- Modify: `index.html`
- Modify: `src/components/RetroOfficeView.tsx`

- [ ] **Step 1: Add VT323 to index.html**

In `index.html`, after the existing `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />` line, add:
```html
    <link href="https://fonts.googleapis.com/css2?family=VT323&display=swap" rel="stylesheet" />
```

- [ ] **Step 2: Replace font in department label (line ~344)**

In `src/components/RetroOfficeView.tsx`, find (around line 344):
```ts
              fontFamily: '"Press Start 2P", monospace',
              fontSize: 8,
```
Change to:
```ts
              fontFamily: '"VT323", monospace',
              fontSize: 10,
```
(VT323 renders crisper at 10px than Press Start 2P at 8px.)

- [ ] **Step 3: Replace font in addRoomLabel function (line ~365)**

Find the second occurrence (inside `addRoomLabel`, around line 365):
```ts
            fontFamily: '"Press Start 2P", monospace',
            fontSize: 8,
```
Change to:
```ts
            fontFamily: '"VT323", monospace',
            fontSize: 10,
```

- [ ] **Step 4: Verify no remaining Press Start 2P references in this file**

```bash
grep -n "Press Start 2P" src/components/RetroOfficeView.tsx
```
Expected: no output.

- [ ] **Step 5: Remove Break Room label rendering**

Find and remove these lines (around 391–395):
```ts
      const breakRoomObjs = allObjects.filter((o) => o.name === "Break_Room");
      if (breakRoomObjs.length > 0) {
        const br = breakRoomObjs[0];
        addRoomLabel("BREAK ROOM", br.x + 6, br.y + 6, 0x4ade80);
      }
```
Delete all four lines. Nothing replaces them.

- [ ] **Step 6: Commit**

```bash
git add index.html src/components/RetroOfficeView.tsx
git commit -m "feat(ui): switch room labels to VT323 font, remove Break Room label"
```

---

## Task 4: Replace breakroom logic with hallway wandering

**Files:**
- Modify: `src/components/RetroOfficeView.tsx`

This is the largest change. We remove the breakroom seat lookup for idle/break agents and replace it with a wander timer that picks random walkable tiles.

- [ ] **Step 1: Extend AgentAnimState interface**

In `src/components/RetroOfficeView.tsx`, find the interface at line 63:
```ts
interface AgentAnimState {
  frames: WalkFrames;
  path: PathPoint[];
  pathIdx: number;
  targetX: number;
  targetY: number;
  walkFrame: number;
  walkTime: number;
  direction: WalkDir;
}
```
Replace with:
```ts
interface AgentAnimState {
  frames: WalkFrames;
  path: PathPoint[];
  pathIdx: number;
  targetX: number;
  targetY: number;
  walkFrame: number;
  walkTime: number;
  direction: WalkDir;
  /** Pixel-coordinate wander destination for idle/break agents. null = not yet assigned. */
  wanderTarget: { x: number; y: number } | null;
  /** Countdown in ms until next wander target is picked. */
  wanderTimer: number;
}
```

- [ ] **Step 2: Remove breakroom logic from getAgentTarget, add wander support**

Find the entire `getAgentTarget` callback (lines 160–199):
```ts
  const getAgentTarget = useCallback(
    (agent: Agent): { x: number; y: number } => {
      const id = agent.id;

      // Working agents → department office seats (office{N}_seat or any office seat for leaders)
      if (agent.status === "working" && agent.department_id) {
        const teamIdx = getDeptTeamIndex(agent.department_id);
        const teamNum = teamIdx + 1;
        const seats = getObjects(`office${teamNum}_seat`);
        if (seats.length > 0) {
          const seat = pickByHash(seats, id)!;
          return { x: seat.x, y: seat.y };
        }
        const genericSeats = getObjects("_seat");
        if (genericSeats.length > 0) {
          const seat = pickByHash(genericSeats, id)!;
          return { x: seat.x, y: seat.y };
        }
      }

      // Break → break room seats
      if (agent.status === "break") {
        const breakSeats = getObjects("breakroom_seat");
        if (breakSeats.length > 0) {
          const seat = pickByHash(breakSeats, id)!;
          return { x: seat.x, y: seat.y };
        }
      }

      // Idle agents → break room
      const idleBreakSeats = getObjects("breakroom_seat");
      if (idleBreakSeats.length > 0) {
        const seat = pickByHash(idleBreakSeats, id)!;
        return { x: seat.x, y: seat.y };
      }

      return { x: 100 + (stableAgentHash(id) % 300), y: 200 + (stableAgentHash(id) % 150) };
    },
    [getDeptTeamIndex, getObjects],
  );
```
Replace with:
```ts
  const getAgentTarget = useCallback(
    (agent: Agent): { x: number; y: number } => {
      const id = agent.id;

      // Working agents → department office seats (office{N}_seat or any office seat for leaders)
      if (agent.status === "working" && agent.department_id) {
        const teamIdx = getDeptTeamIndex(agent.department_id);
        const teamNum = teamIdx + 1;
        const seats = getObjects(`office${teamNum}_seat`);
        if (seats.length > 0) {
          const seat = pickByHash(seats, id)!;
          return { x: seat.x, y: seat.y };
        }
        const genericSeats = getObjects("_seat");
        if (genericSeats.length > 0) {
          const seat = pickByHash(genericSeats, id)!;
          return { x: seat.x, y: seat.y };
        }
      }

      // Idle / break → use wander target managed by the animation ticker
      const anim = agentAnimRef.current.get(id);
      if (anim?.wanderTarget) return anim.wanderTarget;

      // Fallback before first wander target is assigned
      return { x: 100 + (stableAgentHash(id) % 300), y: 200 + (stableAgentHash(id) % 150) };
    },
    [getDeptTeamIndex, getObjects],
  );
```

- [ ] **Step 3: Initialize wander fields when agent is added**

Find the `agentAnimRef.current.set` call (around line 647):
```ts
      agentAnimRef.current.set(agent.id, {
        frames: walkFrames ?? defaultFrames,
        path: [],
        pathIdx: 0,
        targetX: startPos.x,
        targetY: startPos.y,
        walkFrame: 0,
        walkTime: 0,
        direction: "down",
      });
```
Replace with:
```ts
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
        wanderTimer: Math.random() * 5000, // stagger initial wander so agents don't all move at once
      });
```

- [ ] **Step 4: Add wander timer logic to animation ticker**

In the animation ticker (around line 435), find the line:
```ts
          const target = getAgentTarget(agent);
```
Insert **before** this line:
```ts
          // ── Wander timer (idle / break agents) ──
          if (agent.status === "idle" || agent.status === "break") {
            anim.wanderTimer -= dtMs;
            if (anim.wanderTimer <= 0 || anim.wanderTarget === null) {
              const grid = collisionGridRef.current;
              const { w: gw, h: gh } = mapDimsRef.current;
              if (grid) {
                // Collect all walkable tile indices
                const walkable: number[] = [];
                for (let i = 0; i < grid.length; i++) {
                  if (grid[i] === 1) walkable.push(i);
                }
                if (walkable.length > 0) {
                  const tileIdx = walkable[Math.floor(Math.random() * walkable.length)];
                  const tx = tileIdx % gw;
                  const ty = Math.floor(tileIdx / gw);
                  anim.wanderTarget = tileToCenterPixel(tx, ty, TILE_W, TILE_H);
                }
              }
              // Next wander in 8–15 seconds
              anim.wanderTimer = 8000 + Math.random() * 7000;
            }
          } else {
            // Reset wander state when agent becomes active again
            anim.wanderTarget = null;
            anim.wanderTimer = 0;
          }
```

- [ ] **Step 5: Type-check**

```bash
pnpm exec tsc --noEmit
```
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/RetroOfficeView.tsx
git commit -m "feat(office): replace breakroom with hallway wandering for idle/break agents"
```

---

## Task 5: Smoke test in dev server

- [ ] **Step 1: Start dev server**

```bash
pnpm dev
```
Open `http://localhost:8800` in browser.

- [ ] **Step 2: Verify map loads**

Expected: new office layout renders (30-wide map, no break room area, new top-right office visible).

- [ ] **Step 3: Verify room labels**

Expected: `MEETING ROOM`, `CEO`, department names are visible in VT323 font — noticeably cleaner than the old font.

- [ ] **Step 4: Verify working agents sit at desks**

Trigger a task on an agent. Expected: agent walks to one of the office seats in their department's office room.

- [ ] **Step 5: Verify idle agents wander**

Set an agent to idle (or observe an agent with no task). Expected: agent periodically picks a new destination and walks to it through corridors, does not get stuck in walls.

- [ ] **Step 6: Run full unit test suite**

```bash
pnpm test
```
Expected: all tests pass (the new pathfinding test included).
