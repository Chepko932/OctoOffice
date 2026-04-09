# Office Map v2 Integration Design

**Date:** 2026-03-27
**Status:** Approved
**Source map:** `newoffice032026.tmx`

## Overview

Replace the current `public/office_map.json` with a revised map (`newoffice032026.tmx`). Changes: 7 offices instead of 6, rearranged office layout, new Server Room, CEO_seat point object. No changes to pathfinding layers or wall structure.

## What Changed in the Map

| Object | Old | New |
|--------|-----|-----|
| Office count | 6 (Office_1–6) | 7 (Office_1–7) |
| Office_3 | Right side upper | Left middle (4 seats) |
| Office_4 | Right side lower | Bottom left (new room) |
| Office_5 | Left middle | Top right |
| Office_6 | Top right | Right side upper |
| Office_7 | — | Right side lower (new) |
| Server-Room | — | x=230, y=432 (new room rectangle) |
| CEO_seat | — | Point object in Ceo_Office (new) |
| Unnamed object id=92 | Present | Removed |

Layer names are unchanged → pathfinding needs no updates.

## Room & Seat Inventory (new map)

**Room rectangles:**
- `Meeting Room`, `Ceo_Office`, `Office_1`–`Office_7`, `Server-Room`

**Seat points:**
- `Meeting_seat1–8`
- `CEO_seat` (1 seat)
- `Office1_seat1–3`, `Office2_seat1–3`, `Office3_seat1–4`, `Office4_seat1–3`
- `Office5_seat1–3`, `Office6_seat1–3`, `Office7_seat1–3`

## Code Changes

### 1. TMX → JSON Conversion

```bash
node scripts/tmx-to-json.mjs newoffice032026.tmx public/office_map.json
```

No source code changes needed for the conversion itself.

### 2. TEAM_AREA_NAMES — extend to 7

**File:** `src/components/RetroOfficeView.tsx`

```ts
// Before
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5", "team6"];
// After
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5", "team6", "team7"];
```

The existing modulo logic (`teamIdx % TEAM_AREA_NAMES.length`) handles 8 departments automatically — the 8th wraps to Office_1.

### 3. CEO_seat Positioning

**File:** `src/components/RetroOfficeView.tsx` — top of `getAgentTarget` callback, before all other checks.

```ts
// CEO agent always sits at CEO_seat regardless of status
const ceoSeats = getObjects("ceo_seat");
if (ceoSeats.length > 0) {
  const dept = departmentsRef.current.find(d => d.id === agent.department_id);
  if (!dept || /ceo|chief|executive/i.test(dept.name)) {
    return { x: ceoSeats[0].x, y: ceoSeats[0].y };
  }
}
```

Matches agents with no department OR whose department name contains "ceo", "chief", or "executive" (case-insensitive).

### 4. Server Room Label — Dynamic Position

**File:** `src/components/RetroOfficeView.tsx`

The hardcoded position `22, 138` was valid for the old map but wrong for the new Server Room at x=230, y=432.

```ts
// Before
addRoomLabel("SERVER ROOM", 22, 138, 0x3b82f6);
// After
addRoomLabel("SERVER ROOM", serverObjs[0].x + 6, serverObjs[0].y + 6, 0x3b82f6);
```

## Files Changed

| File | Change |
|------|--------|
| `public/office_map.json` | Regenerated from new TMX |
| `src/components/RetroOfficeView.tsx` | TEAM_AREA_NAMES +1, CEO_seat check, Server Room label position |

## Out of Scope

- Pathfinding layer names (unchanged between old and new map)
- `DepartmentDetail.tsx` (dynamically reads room rectangles, no hardcoded positions)
- `serverSlotsRef` logic (continues to work; will produce one slot at center-bottom of Server-Room rectangle)
