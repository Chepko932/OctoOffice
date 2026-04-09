# Dynamic Community Pack Registration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Community packs auto-register in the UI from pack.yaml alone — zero code changes, just drop and restart.

**Architecture:** Backend adds a `ui:` schema to pack.yaml and exposes a `/api/ops/workflow-packs/registry` endpoint. Frontend fetches this registry, merges with hardcoded built-in presets, and uses the merged map for all pack UI: dropdowns, agent hydration, room themes, normalization.

**Tech Stack:** TypeScript, Zod 4, Express 5, React 19, Vitest

**Spec:** `docs/superpowers/specs/2026-03-20-dynamic-pack-registration-design.md`

---

## File Structure

| File | Responsibility |
|------|---------------|
| `server/packs/pack-schema.ts` | Zod schema — add `UiSchema` to `PackDefinitionSchema` |
| `server/modules/workflow/packs/definitions.ts` | Rename `WORKFLOW_PACK_KEYS` → `BUILT_IN_PACK_KEYS`, widen `WorkflowPackKey` to `string`, add `BuiltInPackKey` |
| `server/modules/routes/ops/workflow-packs.ts` | New `GET /api/ops/workflow-packs/registry` endpoint |
| `src/types/index.ts` | Frontend type changes: `WorkflowPackKey` → `string`, add `BuiltInPackKey`, add `PackRegistryEntry` |
| `src/api/workflow-packs.ts` | Add `fetchPackRegistry()` API client |
| `src/app/office-workflow-pack.ts` | Add `buildPresetFromRegistryEntry()`, `mergeRegistryIntoPresets()`, update `normalizeOfficeWorkflowPack()` and `listOfficePackOptions()` |
| `src/app/useOfficePackResolution.ts` | Fetch registry on mount, pass to resolution |
| `src/components/settings/GeneralSettingsTab.tsx` | Iterate merged pack list, dynamic labels |
| `src/components/settings/GatewaySettingsTab.tsx` | Replace hardcoded iteration |
| `src/components/settings/gateway-settings/constants.ts` | Regex-based `isWorkflowPackKey()` |
| `src/app/task-workflow-pack.ts` | Registry-aware `filterTasksByOfficePack()` |

---

### Task 1: Add UiSchema to pack-schema.ts

**Files:**
- Modify: `server/packs/pack-schema.ts:105-122`
- Test: `server/test/packs/built-in-packs.test.ts` (existing — must still pass)

- [ ] **Step 1: Add UiSchema definitions before PackDefinitionSchema**

In `server/packs/pack-schema.ts`, add before line 105 (`export const PackDefinitionSchema`):

```typescript
const UiDepartmentSchema = z.object({
  name: z.record(z.string(), z.string()).optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
  agent_prefix: z.record(z.string(), z.string()).optional(),
  avatar_pool: z.array(z.string()).optional(),
});

const UiRoomThemeSchema = z.object({
  floor1: z.number().optional(),
  floor2: z.number().optional(),
  wall: z.number().optional(),
  accent: z.number().optional(),
});

const UiSchema = z.object({
  slug: z.string().max(5).optional(),
  label: z.record(z.string(), z.string()).optional(),
  summary: z.record(z.string(), z.string()).optional(),
  departments: z.record(z.string(), UiDepartmentSchema).optional(),
  room_themes: z.record(z.string(), UiRoomThemeSchema).optional(),
  staff_cycle: z.array(z.string()).optional(),
});
```

- [ ] **Step 2: Add `ui` field to PackDefinitionSchema**

Add `ui: UiSchema.optional(),` after the `staff:` line (line 121) inside `PackDefinitionSchema`.

- [ ] **Step 3: Export UiSchema types for use by other modules**

Add after `PackDefinitionSchema`:

```typescript
export type PackUiDefinition = z.infer<typeof UiSchema>;
export type PackUiDepartment = z.infer<typeof UiDepartmentSchema>;
export type PackUiRoomTheme = z.infer<typeof UiRoomThemeSchema>;
```

- [ ] **Step 4: Run tests to verify existing packs still load**

Run: `pnpm test -- server/test/packs/built-in-packs.test.ts`
Expected: All 17 tests pass (ui field is optional — no YAML changes needed)

- [ ] **Step 5: Commit**

```bash
git add server/packs/pack-schema.ts
git commit -m "feat: add UiSchema to pack definition for dynamic pack UI metadata"
```

---

### Task 2: Widen WorkflowPackKey types (backend + frontend)

**Files:**
- Modify: `server/modules/workflow/packs/definitions.ts:9-21`
- Modify: `src/types/index.ts:243-252`

- [ ] **Step 1: Update backend definitions.ts**

In `server/modules/workflow/packs/definitions.ts`, change lines 9-21:

```typescript
export const BUILT_IN_PACK_KEYS = [
  "development",
  "design_studio",
  "novel",
  "report",
  "video_preprod",
  "web_research_report",
  "nefesh_gtm",
] as const;

export type BuiltInPackKey = (typeof BUILT_IN_PACK_KEYS)[number];
export type WorkflowPackKey = string;

export const DEFAULT_WORKFLOW_PACK_KEY: BuiltInPackKey = "development";

// Keep backward-compat alias
export const WORKFLOW_PACK_KEYS = BUILT_IN_PACK_KEYS;
```

- [ ] **Step 2: Update frontend types/index.ts**

In `src/types/index.ts`, change lines 243-252:

```typescript
export const BUILT_IN_PACK_KEYS = [
  "development",
  "design_studio",
  "novel",
  "report",
  "video_preprod",
  "web_research_report",
  "nefesh_gtm",
] as const;

export type BuiltInPackKey = (typeof BUILT_IN_PACK_KEYS)[number];
export type WorkflowPackKey = string;

// Keep backward-compat alias
export const WORKFLOW_PACK_KEYS = BUILT_IN_PACK_KEYS;
```

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass. `WorkflowPackKey` is now `string` which is a widening — all existing assignments remain valid.

- [ ] **Step 4: Run all tests**

Run: `pnpm test`
Expected: All 570 tests pass.

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/packs/definitions.ts src/types/index.ts
git commit -m "refactor: widen WorkflowPackKey to string, add BuiltInPackKey for internal use"
```

---

### Task 3: Add /api/ops/workflow-packs/registry endpoint

**Files:**
- Modify: `server/modules/routes/ops/workflow-packs.ts` (add after ~line 440)
- Test: new test or manual curl verification

- [ ] **Step 1: Add PackRegistryEntry type and endpoint**

In `server/modules/routes/ops/workflow-packs.ts`, add the new endpoint after the existing `POST /api/ops/workflow-packs/reload` handler (around line 440). The endpoint reads from `deps.packRegistry` (already available in the route deps):

```typescript
app.get("/api/ops/workflow-packs/registry", (_req, res) => {
  const packRegistry = deps.packRegistry;
  if (!packRegistry) {
    return res.json({ packs: [] });
  }

  const allPacks = packRegistry.listEnabled();
  const entries = allPacks.map((pack) => {
    const def = pack.definition;
    const ui = def.ui;
    const staffPool = def.staff?.name_pool ?? [];
    const phaseDepts = def.phases.map((p) => p.department);
    const uniqueDepts = [...new Set(phaseDepts)];

    return {
      key: pack.key,
      source: pack.source,
      version: def.pack.version,
      name: def.pack.name,
      description: def.pack.description,
      phases: def.phases.map((p) => ({ id: p.id, department: p.department })),
      staff: def.staff
        ? {
            name_pool: staffPool.map((s) => ({
              name: { en: s.name, ko: s.name_ko ?? s.name, ja: s.name_ja ?? s.name, zh: s.name_zh ?? s.name },
              role: s.role,
              department: s.department,
            })),
            room_theme: def.staff.room_theme ?? null,
          }
        : null,
      ui: {
        slug: ui?.slug ?? pack.key.slice(0, 4).toUpperCase(),
        label: ui?.label ?? def.pack.name,
        summary: ui?.summary ?? def.pack.description,
        departments: ui?.departments ?? {},
        room_themes: ui?.room_themes ?? {},
        staff_cycle: ui?.staff_cycle ?? uniqueDepts,
      },
      enabled: true,
    };
  });

  // Built-in first (preserve existing order), then community alphabetically
  const builtIn = entries.filter((e) => e.source === "built-in");
  const community = entries
    .filter((e) => e.source === "community")
    .sort((a, b) => a.key.localeCompare(b.key));

  res.json({ packs: [...builtIn, ...community] });
});
```

- [ ] **Step 2: Verify endpoint works**

Run: `curl -s -c /tmp/t.txt http://localhost:8790/api/auth/session > /dev/null && curl -s -b /tmp/t.txt http://localhost:8790/api/ops/workflow-packs/registry | python3 -c "import sys,json; d=json.load(sys.stdin); [print(p['key'], p['source'], p['ui']['slug']) for p in d['packs']]"`

Expected: All packs listed with source and slug.

- [ ] **Step 3: Commit**

```bash
git add server/modules/routes/ops/workflow-packs.ts
git commit -m "feat: add /api/ops/workflow-packs/registry endpoint for dynamic pack UI"
```

---

### Task 4: Add frontend API client + PackRegistryEntry type

**Files:**
- Modify: `src/api/workflow-packs.ts` (add after line 61)
- Modify: `src/types/index.ts` (add PackRegistryEntry type)

- [ ] **Step 1: Add PackRegistryEntry type to src/types/index.ts**

Add after the `WorkflowPackKey` type:

```typescript
export interface PackRegistryEntry {
  key: string;
  source: "built-in" | "community";
  version: string;
  name: Record<string, string>;
  description: Record<string, string>;
  phases: Array<{ id: string; department: string }>;
  staff: {
    name_pool: Array<{ name: Record<string, string>; role: string; department: string }>;
    room_theme?: Record<string, { floor1?: number; floor2?: number; wall?: number; accent?: number }> | null;
  } | null;
  ui: {
    slug: string;
    label: Record<string, string>;
    summary: Record<string, string>;
    departments: Record<string, {
      name?: Record<string, string>;
      icon?: string;
      color?: string;
      agent_prefix?: Record<string, string>;
      avatar_pool?: string[];
    }>;
    room_themes: Record<string, { floor1?: number; floor2?: number; wall?: number; accent?: number }>;
    staff_cycle: string[];
  };
  enabled: boolean;
}
```

- [ ] **Step 2: Add fetchPackRegistry() to src/api/workflow-packs.ts**

Add after the existing `reloadPacks()` function:

```typescript
export async function fetchPackRegistry(): Promise<PackRegistryEntry[]> {
  const res = await fetch(`${BASE}/registry`);
  if (!res.ok) return [];
  const data = (await res.json()) as { packs: PackRegistryEntry[] };
  return data.packs ?? [];
}
```

Import `PackRegistryEntry` from `../types`.

- [ ] **Step 3: Export fetchPackRegistry from src/api/index.ts**

Add `export { fetchPackRegistry } from "./workflow-packs";` if not already re-exported.

- [ ] **Step 4: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass

- [ ] **Step 5: Commit**

```bash
git add src/types/index.ts src/api/workflow-packs.ts src/api/index.ts
git commit -m "feat: add PackRegistryEntry type and fetchPackRegistry API client"
```

---

### Task 5: Update office-workflow-pack.ts — registry merge + normalization

**Files:**
- Modify: `src/app/office-workflow-pack.ts:228,711-714,903-917`

- [ ] **Step 1: Add buildPresetFromRegistryEntry function**

Add after `PACK_PRESETS` (around line 700, before `normalizeOfficeWorkflowPack`):

```typescript
export function buildPresetFromRegistryEntry(entry: PackRegistryEntry): PackPreset {
  const depts: Partial<Record<string, DeptPreset>> = {};
  for (const [deptId, deptUi] of Object.entries(entry.ui.departments)) {
    depts[deptId] = {
      name: (deptUi.name ?? { en: deptId }) as Localized,
      icon: deptUi.icon ?? "📦",
      agentPrefix: (deptUi.agent_prefix ?? { en: deptId }) as Localized,
      avatarPool: deptUi.avatar_pool ?? ["📦"],
    };
  }

  const roomThemes: Record<string, RoomTheme> = {};
  for (const [roomId, theme] of Object.entries(entry.ui.room_themes)) {
    roomThemes[roomId] = {
      floor1: theme.floor1 ?? 0xe0e0e0,
      floor2: theme.floor2 ?? 0xd5d5d5,
      wall: theme.wall ?? 0x808080,
      accent: theme.accent ?? 0x5a9fd4,
    };
  }

  return {
    key: entry.key as WorkflowPackKey,
    slug: entry.ui.slug,
    label: entry.ui.label as Localized,
    summary: entry.ui.summary as Localized,
    roomThemes,
    departments: depts,
    staff: {
      nonLeaderDeptCycle: entry.ui.staff_cycle,
    },
  };
}

/** Build name pool overrides from registry staff data (for PACK_NAME_POOL_OVERRIDES equivalent). */
export function buildNamePoolFromRegistry(
  entry: PackRegistryEntry,
): Partial<Record<string, Localized[]>> | null {
  if (!entry.staff?.name_pool?.length) return null;
  const pool: Partial<Record<string, Localized[]>> = {};
  for (const member of entry.staff.name_pool) {
    const dept = member.department;
    if (!pool[dept]) pool[dept] = [];
    pool[dept]!.push(member.name as Localized);
  }
  return pool;
}

export function mergeRegistryIntoPresets(
  registry: PackRegistryEntry[],
): Record<string, PackPreset> {
  const merged: Record<string, PackPreset> = { ...PACK_PRESETS };
  for (const entry of registry) {
    if (entry.source === "community" && !(entry.key in merged)) {
      merged[entry.key] = buildPresetFromRegistryEntry(entry);
    }
  }
  return merged;
}

/** Merge community pack name pools into the existing override map. */
export function mergeNamePoolOverrides(
  registry: PackRegistryEntry[],
): Partial<Record<string, Partial<Record<string, Localized[]>>>> {
  const merged = { ...PACK_NAME_POOL_OVERRIDES };
  for (const entry of registry) {
    if (entry.source === "community" && !(entry.key in merged)) {
      const pool = buildNamePoolFromRegistry(entry);
      if (pool) merged[entry.key] = pool;
    }
  }
  return merged;
}
```

Import `PackRegistryEntry` from `../types` at the top.

- [ ] **Step 2: Update normalizeOfficeWorkflowPack to accept a presets map**

Change line 711-714:

```typescript
export function normalizeOfficeWorkflowPack(
  value: unknown,
  knownKeys?: Record<string, unknown>,
): WorkflowPackKey {
  if (typeof value !== "string") return "development";
  const lookup = knownKeys ?? PACK_PRESETS;
  return value in lookup ? value : "development";
}
```

- [ ] **Step 3: Update listOfficePackOptions to accept a presets parameter**

Change line 903-917:

```typescript
export function listOfficePackOptions(
  locale: UiLanguageLike,
  presets?: Record<string, PackPreset>,
): Array<{
  key: WorkflowPackKey;
  label: string;
  summary: string;
  slug: string;
  accent: number;
}> {
  const source = presets ?? PACK_PRESETS;
  return Object.keys(source).map((key) => ({
    key,
    label: pickText(locale, source[key].label),
    summary: pickText(locale, source[key].summary),
    slug: source[key].slug,
    accent: source[key].roomThemes.ceoOffice?.accent ?? source[key].roomThemes.planning?.accent ?? 0x5a9fd4,
  }));
}
```

- [ ] **Step 4: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: Pass — all callers still work since params are optional.

- [ ] **Step 5: Commit**

```bash
git add src/app/office-workflow-pack.ts
git commit -m "feat: add registry merge and dynamic normalization for community packs"
```

---

### Task 6: Wire registry into useOfficePackResolution

**Files:**
- Modify: `src/app/useOfficePackResolution.ts:78-79`

- [ ] **Step 1: Add registry fetch and merged presets state**

At the top of the `useOfficePackResolution` function body, add:

```typescript
const [registryPresets, setRegistryPresets] = useState<Record<string, PackPreset> | null>(null);

useEffect(() => {
  let cancelled = false;
  fetchPackRegistry().then((packs) => {
    if (!cancelled) {
      setRegistryPresets(mergeRegistryIntoPresets(packs));
    }
  }).catch(() => {
    // Fallback to built-in presets on error
  });
  return () => { cancelled = true; };
}, []);

const activePresets = registryPresets ?? PACK_PRESETS;
```

Add imports for `fetchPackRegistry` from `../api`, `mergeRegistryIntoPresets` and `PACK_PRESETS` from `./office-workflow-pack`, and `useState, useEffect` from React.

- [ ] **Step 2: Update normalizeOfficeWorkflowPack call to use activePresets**

Change line 78:
```typescript
const officePackKey = normalizeOfficeWorkflowPack(activeOfficeWorkflowPack, activePresets);
```

- [ ] **Step 3: Update listOfficePackOptions call to use activePresets**

Change line 79:
```typescript
const officePackOptions = useMemo(
  () => listOfficePackOptions(uiLanguage, activePresets),
  [uiLanguage, activePresets],
);
```

- [ ] **Step 4: Type check and run tests**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: Pass

- [ ] **Step 5: Commit**

```bash
git add src/app/useOfficePackResolution.ts
git commit -m "feat: wire pack registry into office pack resolution hook"
```

---

### Task 7: Update settings dropdowns and validation

**Files:**
- Modify: `src/components/settings/GeneralSettingsTab.tsx:59-97,349-364`
- Modify: `src/components/settings/GatewaySettingsTab.tsx:94-109`
- Modify: `src/components/settings/gateway-settings/constants.ts:28-32`

- [ ] **Step 1: Update GeneralSettingsTab — fetch registry directly**

Add local state to fetch the registry and derive the pack list. This avoids prop drilling from a parent component:

```typescript
// Inside GeneralSettingsTab component:
const [registryPacks, setRegistryPacks] = useState<PackRegistryEntry[]>([]);
useEffect(() => {
  fetchPackRegistry().then(setRegistryPacks).catch(() => {});
}, []);

const packKeys = registryPacks.length > 0
  ? registryPacks.map((p) => p.key)
  : [...WORKFLOW_PACK_KEYS];

const registryLabelMap = useMemo(() => {
  const map = new Map<string, Record<string, string>>();
  for (const p of registryPacks) map.set(p.key, p.ui.label);
  return map;
}, [registryPacks]);
```

Replace the dropdown iteration at lines 349-364:

```typescript
{packKeys.map((pack) => (
  <option key={pack} value={pack}>
    {registryLabelMap.get(pack)?.[locale] ?? workflowPackLabel(pack)}
  </option>
))}
```

The existing `workflowPackLabel` stays as fallback for built-in packs. Registry labels win when available. Community packs without registry data fall back to their key name.

Import `fetchPackRegistry` from `../../api` and `PackRegistryEntry` from `../../types`.

- [ ] **Step 2: Update GatewaySettingsTab — same pattern**

Add the same local registry fetch inside `GatewaySettingsTab`:

```typescript
const [registryPacks, setRegistryPacks] = useState<PackRegistryEntry[]>([]);
useEffect(() => {
  fetchPackRegistry().then(setRegistryPacks).catch(() => {});
}, []);

const allPackKeys = registryPacks.length > 0
  ? registryPacks.map((p) => p.key)
  : [...WORKFLOW_PACK_KEYS];
```

At line 96, change iteration to use `allPackKeys`:

```typescript
for (const key of allPackKeys) {
  map.set(key, { key, name: defaultWorkflowPackLabel(t, key), enabled: true });
}
```

- [ ] **Step 3: Update gateway-settings/constants.ts**

Change lines 28-32 to regex-based validation:

```typescript
export function isWorkflowPackKey(value: unknown): value is WorkflowPackKey {
  return typeof value === "string" && /^[a-z_]+$/.test(value) && value.length > 0 && value.length <= 64;
}
```

Remove the `WORKFLOW_PACK_KEY_SET` constant.

- [ ] **Step 4: Type check and run tests**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: Pass

- [ ] **Step 5: Commit**

```bash
git add src/components/settings/GeneralSettingsTab.tsx src/components/settings/GatewaySettingsTab.tsx src/components/settings/gateway-settings/constants.ts
git commit -m "feat: settings dropdowns iterate dynamic pack list, regex-based validation"
```

---

### Task 8: Update task-workflow-pack.ts filter

**Files:**
- Modify: `src/app/task-workflow-pack.ts:16-18`

- [ ] **Step 1: Update filterTasksByOfficePack to accept presets**

```typescript
export function filterTasksByOfficePack(
  tasks: Task[],
  packKey: WorkflowPackKey,
  knownKeys?: Record<string, unknown>,
): Task[] {
  return tasks.filter(
    (task) => normalizeOfficeWorkflowPack(task.workflow_pack_key, knownKeys) === packKey,
  );
}
```

- [ ] **Step 2: Update callers to pass activePresets**

Search for `filterTasksByOfficePack(` calls and pass the presets map from `useOfficePackResolution`.

- [ ] **Step 3: Type check and run tests**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: Pass

- [ ] **Step 4: Commit**

```bash
git add src/app/task-workflow-pack.ts
git commit -m "feat: task filter uses registry-aware normalization"
```

---

### Task 9: Add ui: section to nefesh-gtm pack.yaml

**Files:**
- Modify: `server/packs/community/nefesh-gtm/pack.yaml`

- [ ] **Step 1: Add ui: section to pack.yaml**

Add at the end of `pack.yaml`:

```yaml
ui:
  slug: "GTM"
  label:
    en: "Nefesh GTM Campaign"
    ko: "GTM 캠페인"
    ja: "GTMキャンペーン"
    zh: "GTM Campaign"
    de: "Nefesh GTM"
  summary:
    en: "Positioning, ICP research, and outreach automation"
    ko: "포지셔닝, ICP 리서치, 아웃리치 자동화"
    ja: "ポジショニング、ICP調査、アウトリーチ自動化"
    zh: "Positioning, ICP research, and outreach automation"
    de: "Positionierung, ICP-Research und Outreach-Automatisierung"
  departments:
    planning:
      name: { en: "GTM Strategy", ko: "GTM전략실", ja: "GTM戦略室", zh: "GTM Strategy", de: "GTM-Strategie" }
      icon: "🎯"
      color: "#3d9b6e"
      agent_prefix: { en: "GTM Strategist", ko: "GTM 전략가", ja: "GTM戦略家", zh: "GTM Strategist", de: "GTM-Stratege" }
      avatar_pool: ["🎯", "📊", "🧭"]
    dev:
      name: { en: "Research & Content", ko: "리서치&콘텐츠팀", ja: "リサーチ＆コンテンツ", zh: "Research & Content", de: "Research & Content" }
      icon: "🔍"
      color: "#4aad7a"
      agent_prefix: { en: "Research Agent", ko: "리서치 에이전트", ja: "リサーチエージェント", zh: "Research Agent", de: "Research-Agent" }
      avatar_pool: ["🔍", "✍️", "📝"]
  room_themes:
    ceoOffice: { floor1: 0xe8f0e8, floor2: 0xdfe9df, wall: 0x5b775c, accent: 0x4a9e6a }
    planning: { floor1: 0xe0ede8, floor2: 0xd5e6dd, wall: 0x4d7a63, accent: 0x3d9b6e }
    dev: { floor1: 0xe5f0ed, floor2: 0xdaeae4, wall: 0x547d6b, accent: 0x4aad7a }
    breakRoom: { floor1: 0xf0ede2, floor2: 0xeae5d5, wall: 0x8a826b, accent: 0xb8a86e }
  staff_cycle:
    - dev
    - dev
    - planning
    - dev
    - dev
    - planning
    - dev
    - planning
```

- [ ] **Step 2: Verify pack still loads**

Run: `pnpm test -- server/test/packs/built-in-packs.test.ts`
Expected: All tests pass (ui field is now in schema)

- [ ] **Step 3: Commit**

```bash
git add server/packs/community/nefesh-gtm/pack.yaml
git commit -m "feat: add ui section to nefesh-gtm pack.yaml for dynamic registration"
```

---

### Task 10: Verify end-to-end + final integration test

**Files:**
- No new files — integration verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm exec tsc --noEmit && pnpm test`
Expected: All tests pass

- [ ] **Step 2: Manual E2E verification**

1. Restart server
2. Open `http://localhost:8800`
3. Go to CONFIG → verify "Nefesh GTM" appears in pack dropdown
4. Select "Nefesh GTM" → Save
5. Go to STATS → verify GTM agents appear in team grid
6. Go to TASKS → verify GTM task appears with correct pack

- [ ] **Step 3: Verify registry endpoint**

Run: `curl -s -c /tmp/t.txt http://localhost:8790/api/auth/session > /dev/null && curl -s -b /tmp/t.txt http://localhost:8790/api/ops/workflow-packs/registry | python3 -c "import sys,json; d=json.load(sys.stdin); [print(f'{p[\"key\"]:25s} source={p[\"source\"]:10s} slug={p[\"ui\"][\"slug\"]}') for p in d['packs']]"`

Expected: All packs listed, nefesh_gtm shows `source=community slug=GTM`

- [ ] **Step 4: Final commit and push**

```bash
git push
```
