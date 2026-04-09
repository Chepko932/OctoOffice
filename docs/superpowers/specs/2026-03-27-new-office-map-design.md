# New Office Map Integration Design

**Date:** 2026-03-27
**Status:** Approved

## Overview

Replace the existing `office_map.json` with a new Tiled map (`newoffice.tmx`). The new map removes the Break Room, adds a sixth office (Office_6), and introduces more corridor space. Idle and break agents now wander the hallways instead of sitting in a Break Room. Room labels switch to VT323 for better readability.

## Scope

Four independent layers of change, applied in sequence:

1. Map preparation (TMX fix + JSON conversion)
2. Pathfinding layer update
3. Idle-wandering behavior
4. Font + label cleanup

---

## 1. Map Preparation

### TMX Rename (edit `newoffice.tmx` directly)

The new map has a naming error: object id=88 is named `Office_4` but is a distinct room in the top-right corner. Rename before conversion:

| Object ID | Old name | New name |
|-----------|----------|----------|
| 88 | `Office_4` | `Office_6` |
| 89 | `Office4_seat1` | `Office6_seat1` |
| 90 | `Office4_seat2` | `Office6_seat2` |
| 91 | `Office4_seat3` | `Office6_seat3` |

### JSON Conversion

```bash
node scripts/tmx-to-json.mjs newoffice.tmx public/office_map.json
```

Overwrites the existing `public/office_map.json`. No path changes needed in code — `TiledRenderer.ts` continues to load `/office_map.json`.

### Map Dimensions

New map: **30×20 tiles** (old: 32×20). The auto-zoom logic in `RetroOfficeView.tsx` is pixel-based (`mapWidth * tileWidth`) and requires no changes.

### New Object Layout

| Object name | Type | Notes |
|-------------|------|-------|
| `Meeting Room` | Rectangle | 8 seats |
| `Ceo_Office` | Rectangle | No seats |
| `Office_1` | Rectangle | 3 seats |
| `Office_2` | Rectangle | 3 seats |
| `Office_3` | Rectangle | 3 seats |
| `Office_4` | Rectangle | 3 seats |
| `Office_5` | Rectangle | 4 seats |
| `Office_6` | Rectangle | 3 seats (was duplicate Office_4) |

No `Break_Room` object. No `Breakroom_seat` points.

---

## 2. Pathfinding

**File:** `src/components/office-view/pathfinding.ts`

**Change:** In `OBSTACLE_LAYERS`, rename `"Walls7"` → `"walls7"` to match the new map's layer casing.

The `Doors` layer (id=35 in the new map) is intentionally **excluded** from obstacle layers — doors represent open passages.

No other changes to the A\* algorithm, grid construction, or floor detection.

---

## 3. Idle-Wandering Behavior

**File:** `src/components/RetroOfficeView.tsx`

### Removed

- `breakroom_seat` lookup for both `break` and `idle` status in `getAgentTarget`
- `Break_Room` room label rendering

### New Wander State

Two fields added to each agent's entry in `agentAnimRef`:

```ts
wanderTarget: { x: number; y: number } | null  // current wander destination (pixels)
wanderTimer: number                              // countdown in ms until next target
```

### Wander Logic (Animation Ticker)

When `agent.status === "idle"` or `"break"`:

1. Decrement `wanderTimer` by `dtMs` each frame.
2. When `wanderTimer ≤ 0` or `wanderTarget === null`:
   - Collect all walkable tile indices: `grid[i] === 1`
   - Pick one at random via `Math.random()`
   - Convert to pixel center via `tileToCenterPixel`
   - Set as new `wanderTarget`
   - Set `wanderTimer` to a random value between **8000–15000 ms** (staggered so agents don't all move in sync)
3. `getAgentTarget` returns `wanderTarget` for idle/break agents.

### Pathfinding Integration

No changes needed — the existing path recomputation triggers automatically when `getAgentTarget` returns a new position (the `Math.abs(target.x - anim.targetX) > 2` check in the ticker).

### Performance

Grid size: 30×20 = 600 tiles. Filtering walkable tiles and random-selecting is O(600) — negligible.

---

## 4. Font & Label Changes

**File:** `src/components/RetroOfficeView.tsx` + `index.html` (or CSS)

### Font

| | Before | After |
|--|--------|-------|
| Family | `"Press Start 2P"` | `"VT323"` |
| Size | 8px | 8px (adjust to 10px if needed after visual test) |
| Load | Google Fonts | Google Fonts (add `<link>` for VT323) |

Add to `index.html`:
```html
<link href="https://fonts.googleapis.com/css2?family=VT323&display=swap" rel="stylesheet">
```

Replace all `fontFamily: '"Press Start 2P", monospace'` occurrences with `fontFamily: '"VT323", monospace'` in `RetroOfficeView.tsx`.

### Labels

- `BREAK ROOM` label: **removed**
- `CEO`, `MEETING ROOM`, `BALKONY`, department labels: unchanged (still rendered, font updated)
- Department loop: works automatically for 6 offices

### Department → Office Mapping

Extend `TEAM_AREA_NAMES` to 6 entries (one per office). The existing modulo logic handles 7 departments automatically — Department 7 wraps to Office_1.

---

## Files Changed

| File | Change |
|------|--------|
| `newoffice.tmx` | Rename id=88 to Office_6, ids 89-91 to Office6_seat* |
| `public/office_map.json` | Regenerated from TMX |
| `src/components/office-view/pathfinding.ts` | `"Walls7"` → `"walls7"` |
| `src/components/RetroOfficeView.tsx` | Remove breakroom logic, add wandering, update font, remove Break Room label |
| `index.html` | Add VT323 Google Fonts link |

## Out of Scope

- Changes to `DepartmentDetail.tsx` (click areas still map correctly via object names)
- Changes to `TiledRenderer.ts` (no structural changes needed)
- Pathfinding algorithm changes
- Any backend changes
