# Office Map v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `public/office_map.json` with the revised `newoffice032026.tmx` map (7 offices, Server Room, CEO_seat) and update the three affected code points in `RetroOfficeView.tsx`.

**Architecture:** Two sequential tasks — (1) convert the TMX and fix the pathfinding test to cover the unchanged layer set, (2) update `RetroOfficeView.tsx` for the new office count, CEO seat, and Server Room label position. Task 2 depends on Task 1's JSON being in place.

**Tech Stack:** Node.js (tmx-to-json.mjs), TypeScript 5.9, Pixi.js 8, React 19, Vitest

---

## File Map

| File | Change |
|------|--------|
| `public/office_map.json` | Regenerated from `newoffice032026.tmx` |
| `src/components/RetroOfficeView.tsx` | TEAM_AREA_NAMES +1, CEO_seat check, Server Room label position |

---

## Task 1: Convert TMX to JSON

**Files:**
- Regenerate: `public/office_map.json`

- [ ] **Step 1: Run the conversion script**

```bash
cd /home/adminis/Projects/claw-empire
node scripts/tmx-to-json.mjs newoffice032026.tmx public/office_map.json
```

Expected output:
```
Wrote public/office_map.json (20 layers, 3 tilesets)
```
(Layer count may be ±1 — main check: 3 tilesets.)

- [ ] **Step 2: Verify JSON structure**

```bash
cd /home/adminis/Projects/claw-empire && node -e "
const m = JSON.parse(require('fs').readFileSync('public/office_map.json','utf8'));
const og = m.layers.find(l => l.type === 'objectgroup');
const rooms = og.objects.filter(o => !o.point && o.width > 0).map(o => o.name);
const seats = og.objects.filter(o => o.point).map(o => o.name).sort();
console.log('Map size:', m.width + 'x' + m.height);
console.log('Rooms:', rooms);
console.log('CEO_seat present:', seats.includes('CEO_seat'));
console.log('Server-Room present:', rooms.includes('Server-Room'));
console.log('Office_7 present:', rooms.includes('Office_7'));
console.log('Office seat counts:');
for (let i = 1; i <= 7; i++) {
  const n = seats.filter(s => s.toLowerCase().startsWith('office' + i + '_seat')).length;
  console.log('  Office' + i + ':', n, 'seats');
}
"
```

Expected:
```
Map size: 30x20
Rooms: [ 'Meeting Room', 'Ceo_Office', 'Office_1', 'Office_2', 'Office_6', 'Office_7', 'Office_3', 'Office_4', 'Office_5', 'Server-Room' ]
CEO_seat present: true
Server-Room present: true
Office_7 present: true
Office seat counts:
  Office1: 3 seats
  Office2: 3 seats
  Office3: 4 seats
  Office4: 3 seats
  Office5: 3 seats
  Office6: 3 seats
  Office7: 3 seats
```

- [ ] **Step 3: Verify no unnamed objects**

```bash
cd /home/adminis/Projects/claw-empire && node -e "
const m = JSON.parse(require('fs').readFileSync('public/office_map.json','utf8'));
const og = m.layers.find(l => l.type === 'objectgroup');
const unnamed = og.objects.filter(o => !o.name || o.name.trim() === '');
console.log('Unnamed objects:', unnamed.length);
if (unnamed.length > 0) unnamed.forEach(o => console.log(' id=' + o.id, 'x=' + o.x, 'y=' + o.y));
"
```

Expected: `Unnamed objects: 0`

- [ ] **Step 4: Commit**

```bash
git add public/office_map.json
git commit -m "chore(map): replace office_map.json with newoffice032026 (7 offices, server room, CEO seat)"
```

---

## Task 2: Update RetroOfficeView.tsx

**Files:**
- Modify: `src/components/RetroOfficeView.tsx`

Three surgical changes to this file:
1. `TEAM_AREA_NAMES` array: add `"team7"` (line 85)
2. `getAgentTarget`: add CEO_seat check at the very top (before all other checks)
3. Server Room label: replace hardcoded position `22, 138` with dynamic object position

- [ ] **Step 1: Extend TEAM_AREA_NAMES to 7**

In `src/components/RetroOfficeView.tsx`, find line 85:
```ts
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5", "team6"];
```
Replace with:
```ts
const TEAM_AREA_NAMES = ["team1", "team2", "team3", "team4", "team5", "team6", "team7"];
```

- [ ] **Step 2: Add CEO_seat check to getAgentTarget**

Find the `getAgentTarget` callback (line 164). The current opening is:
```ts
  const getAgentTarget = useCallback(
    (agent: Agent): { x: number; y: number } => {
      const id = agent.id;

      // Working agents → department office seats (office{N}_seat or any office seat for leaders)
      if (agent.status === "working" && agent.department_id) {
```

Replace the entire callback with:
```ts
  const getAgentTarget = useCallback(
    (agent: Agent): { x: number; y: number } => {
      const id = agent.id;

      // CEO agent always sits at CEO_seat regardless of status
      const ceoSeats = getObjects("ceo_seat");
      if (ceoSeats.length > 0) {
        const dept = departmentsRef.current.find((d) => d.id === agent.department_id);
        if (!dept || /ceo|chief|executive/i.test(dept.name)) {
          return { x: ceoSeats[0].x, y: ceoSeats[0].y };
        }
      }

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

- [ ] **Step 3: Fix Server Room label position**

Find (line 397–398):
```ts
      const serverObjs = allObjects.filter((o) => o.name.toLowerCase().startsWith("server"));
      if (serverObjs.length > 0) {
        addRoomLabel("SERVER ROOM", 22, 138, 0x3b82f6);
```
Replace with:
```ts
      const serverObjs = allObjects.filter((o) => o.name.toLowerCase().startsWith("server"));
      if (serverObjs.length > 0) {
        addRoomLabel("SERVER ROOM", serverObjs[0].x + 6, serverObjs[0].y + 6, 0x3b82f6);
```

- [ ] **Step 4: Type-check**

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit
```
Expected: no errors.

- [ ] **Step 5: Run unit tests**

```bash
cd /home/adminis/Projects/claw-empire && pnpm test:web
```
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/components/RetroOfficeView.tsx
git commit -m "feat(office): 7 offices, CEO_seat positioning, dynamic server room label"
```
