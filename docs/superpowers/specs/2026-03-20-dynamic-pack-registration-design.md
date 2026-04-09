# Dynamic Community Pack Registration — Design Spec

**Date:** 2026-03-20
**Status:** Draft

## Problem

Adding a community workflow pack currently requires code changes in 5 files across backend and frontend. The goal is: drop a `pack.yaml` in `server/packs/community/`, restart the server, and the pack appears in the UI with its own agents, departments, room themes, and labels — zero code changes.

## Scope

**In scope:** Dynamic registration of community packs in the UI (settings dropdown, dashboard pack selector, agent hydration, department display, room themes).

**Out of scope:** Built-in packs remain hardcoded. This is an additive change — existing packs keep working exactly as before.

## Decisions

- **Only community packs are dynamic.** Built-in packs keep their hardcoded presets in `office-workflow-pack.ts`. Community packs read everything from YAML.
- **UI metadata lives in `pack.yaml`.** New optional `ui:` section with labels, slug, department overrides, room themes, and staff cycle. No separate files.
- **`WorkflowPackKey` becomes `string`, with `BuiltInPackKey` for type-safe internal use.** `type BuiltInPackKey = (typeof BUILT_IN_PACK_KEYS)[number]` preserves compile-time safety for hardcoded presets, migrations, and default constants. `type WorkflowPackKey = string` is used for runtime pack key passing. Runtime validation via `isWorkflowPackKey()` (regex `^[a-z_]+$`).
- **API-first approach.** Backend reads YAML, exposes a registry endpoint, frontend fetches and merges with hardcoded fallbacks.

## Pack YAML Schema Extension

New optional `ui` block added to `PackDefinitionSchema` in `pack-schema.ts`:

```yaml
ui:
  slug: "GTM"                              # 3-5 char short name for UI badges
  label:                                    # Localized pack display name
    en: "GTM Campaign"
    de: "GTM-Kampagne"
  summary:                                  # Localized one-line description
    en: "Positioning, ICP research, and outreach automation"
    de: "Positionierung, ICP-Research und Outreach-Automatisierung"
  departments:                              # Per-department UI overrides
    planning:
      name: { en: "GTM Strategy", de: "GTM-Strategie" }
      icon: "🎯"
      color: "#3d9b6e"
      agent_prefix: { en: "GTM Strategist", de: "GTM-Stratege" }
      avatar_pool: ["🎯", "📊", "🧭"]
    dev:
      name: { en: "Research & Content", de: "Research & Content" }
      icon: "🔍"
      color: "#4aad7a"
      agent_prefix: { en: "Research Agent", de: "Research-Agent" }
      avatar_pool: ["🔍", "✍️", "📝"]
  room_themes:                              # Pixi.js room colors (hex integers)
    planning: { floor1: 0xe0ede8, floor2: 0xd5e6dd, wall: 0x4d7a63, accent: 0x3d9b6e }
    dev: { floor1: 0xe5f0ed, floor2: 0xdaeae4, wall: 0x547d6b, accent: 0x4aad7a }
    breakRoom: { floor1: 0xf0ede2, floor2: 0xeae5d5, wall: 0x8a826b, accent: 0xb8a86e }
  staff_cycle:                              # Department rotation for non-leader agent roles
    - dev
    - dev
    - planning
    - dev
```

All fields are optional. Built-in packs do not need a `ui:` section — they fall back to `PACK_PRESETS`.

### Zod Schema Addition

```typescript
const UiDepartmentSchema = z.object({
  name: z.record(z.string(), z.string()).optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
  agent_prefix: z.record(z.string(), z.string()).optional(),
  avatar_pool: z.array(z.string()).optional(),           // emoji array for agent avatars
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
}).optional();
```

Added as `ui: UiSchema` to the existing `PackDefinitionSchema`.

## Backend Changes

### 1. `server/packs/pack-schema.ts`

Add `UiDepartmentSchema`, `UiRoomThemeSchema`, `UiSchema` as defined above. Add `ui: UiSchema` to `PackDefinitionSchema`.

### 2. `server/modules/workflow/packs/definitions.ts`

- Rename `WORKFLOW_PACK_KEYS` to `BUILT_IN_PACK_KEYS` (keep same values)
- Change `WorkflowPackKey` from union type to `string`
- `isWorkflowPackKey()` already accepts `^[a-z_]+$` (no change needed)
- `DEFAULT_WORKFLOW_PACK_SEEDS` stays for built-in packs

### 3. `server/modules/routes/ops/workflow-packs.ts` — New endpoint

**`GET /api/ops/workflow-packs/registry`**

Returns all packs (built-in + community) with full UI metadata:

```typescript
interface PackRegistryEntry {
  key: string;
  source: "built-in" | "community";
  version: string;
  name: Record<string, string>;         // from pack.name
  description: Record<string, string>;   // from pack.description
  phases: Array<{ id: string; department: string }>;
  staff: {
    name_pool: Array<{ name: Record<string, string>; role: string; department: string }>;
    room_theme?: Record<string, { floor1?: number; floor2?: number; wall?: number; accent?: number }>;
  } | null;
  ui: {
    slug: string;                        // from ui.slug ?? key.slice(0,4).toUpperCase()
    label: Record<string, string>;       // from ui.label ?? pack.name
    summary: Record<string, string>;     // from ui.summary ?? pack.description
    departments: Record<string, {
      name?: Record<string, string>;
      icon?: string;
      color?: string;
      agent_prefix?: Record<string, string>;
      avatar_pool?: string[];
    }>;
    room_themes: Record<string, { floor1?: number; floor2?: number; wall?: number; accent?: number }>;
    staff_cycle: string[];               // from ui.staff_cycle ?? departments from phases
  };
  enabled: boolean;
}
```

**Response:** `{ packs: PackRegistryEntry[] }`

**Ordering:** Built-in packs first (existing sort order), then community packs alphabetically.

**Derivation logic for missing fields:**
- `ui.slug` defaults to `key.slice(0, 4).toUpperCase()`
- `ui.label` defaults to `pack.name`
- `ui.summary` defaults to `pack.description`
- `ui.departments` merged from `staff.name_pool` departments if `ui.departments` missing
- `ui.room_themes` falls back to `staff.room_theme` if present
- `ui.staff_cycle` derived from phase department ordering if missing

### 4. Existing endpoints unchanged

`GET /api/workflow-packs` and `GET /api/ops/workflow-packs/loaded` continue to work as before. The new `/registry` endpoint is additive.

## Frontend Changes

### 1. `src/types/index.ts`

- Rename `WORKFLOW_PACK_KEYS` to `BUILT_IN_PACK_KEYS`
- `type WorkflowPackKey = string`
- Add `PackRegistryEntry` type (matching API response)

### 2. `src/api/` — New API client function

```typescript
export async function fetchPackRegistry(): Promise<PackRegistryEntry[]> {
  const res = await request<{ packs: PackRegistryEntry[] }>("/api/ops/workflow-packs/registry");
  return res.packs;
}
```

### 3. `src/app/office-workflow-pack.ts`

- `PACK_PRESETS` remains as fallback for built-in packs (no deletion)
- New function: `buildPresetFromRegistryEntry(entry: PackRegistryEntry): PackPreset`
  - Maps `entry.ui.label` → `PackPreset.label`
  - Maps `entry.ui.slug` → `PackPreset.slug`
  - Maps `entry.ui.departments` → `PackPreset.departments` (converting to `DeptPreset` format)
  - Maps `entry.ui.room_themes` → `PackPreset.roomThemes`
  - Maps `entry.ui.staff_cycle` → `PackPreset.staff.nonLeaderDeptCycle`
  - Maps `entry.staff.name_pool` → name pool overrides
- New function: `mergeRegistryIntoPresets(registry: PackRegistryEntry[]): Record<string, PackPreset>`
  - Starts with `PACK_PRESETS` (built-in fallbacks)
  - For each community pack in registry: `buildPresetFromRegistryEntry()` and add to map
  - For each built-in pack in registry: merge any YAML `ui` overrides into existing preset (YAML wins)
- `listOfficePackOptions()` accepts optional `presets` parameter instead of using `PACK_PRESETS` directly
- **`normalizeOfficeWorkflowPack()`** updated to accept any key present in the merged presets map (not just `PACK_PRESETS`). Takes the merged presets as a parameter. Falls back to `"development"` only for truly unknown keys. This is critical — without it, community pack keys are silently collapsed to `"development"` across 8+ callers.

### 4. `src/app/useOfficePackResolution.ts`

- On mount: call `fetchPackRegistry()` and store in state
- Pass merged presets to `listOfficePackOptions()`
- While registry loads: fallback to `PACK_PRESETS` (no loading spinner, seamless)

### 5. `src/components/settings/GeneralSettingsTab.tsx`

- **Dropdown iteration changes from `WORKFLOW_PACK_KEYS.map(...)` to iterating the merged pack list** from registry data. This is critical — without it, community packs never appear in the settings dropdown.
- `workflowPackLabel()` receives registry data as parameter
- Looks up `entry.ui.label[locale]` first
- Falls back to hardcoded labels for built-in packs
- Falls back to `pack.key` for unknown packs

### 6. `src/components/settings/GatewaySettingsTab.tsx`

- Replace `WORKFLOW_PACK_KEYS` iteration with merged pack list
- This file iterates pack keys for gateway session configuration

### 7. `src/components/settings/gateway-settings/constants.ts`

- Update the frontend `isWorkflowPackKey()` function to match backend behavior (regex-based, not Set-based)
- Currently uses `new Set(WORKFLOW_PACK_KEYS)` which rejects community keys

## Data Flow

```
pack.yaml (ui: section)
    ↓
PackLoader (server startup)
    ↓
PackRegistry (in-memory)
    ↓
GET /api/ops/workflow-packs/registry
    ↓
Frontend: fetchPackRegistry()
    ↓
mergeRegistryIntoPresets()
    ↓
useOfficePackResolution() → officePackOptions, agent hydration, room themes
    ↓
Settings dropdown, Dashboard selector, Office view
    ↘
Fallback: PACK_PRESETS (hardcoded built-in presets)
```

## What Changes for Community Pack Authors

**Before (5 code changes):**
1. Drop `pack.yaml` + guidance + schemas
2. Edit `definitions.ts` — add to WORKFLOW_PACK_KEYS + seed
3. Edit `src/types/index.ts` — add to frontend type
4. Edit `office-workflow-pack.ts` — add PACK_PRESETS entry
5. Edit `GeneralSettingsTab.tsx` — add label
6. Rebuild + restart

**After (0 code changes):**
1. Drop `pack.yaml` (with `ui:` section) + guidance + schemas
2. Restart server
3. Done

## Files Modified

| File | Change |
|------|--------|
| `server/packs/pack-schema.ts` | Add `UiSchema` (with `avatar_pool`) to `PackDefinitionSchema` |
| `server/modules/workflow/packs/definitions.ts` | Rename `WORKFLOW_PACK_KEYS` → `BUILT_IN_PACK_KEYS`, add `BuiltInPackKey` type, `WorkflowPackKey` → `string` |
| `server/modules/routes/ops/workflow-packs.ts` | Add `GET /api/ops/workflow-packs/registry` endpoint |
| `src/types/index.ts` | `WorkflowPackKey` → `string`, add `BuiltInPackKey`, add `PackRegistryEntry` type |
| `src/api/` (new or existing) | Add `fetchPackRegistry()` |
| `src/app/office-workflow-pack.ts` | Add `buildPresetFromRegistryEntry()`, `mergeRegistryIntoPresets()`, update `listOfficePackOptions()`, update `normalizeOfficeWorkflowPack()` to accept registry-known keys |
| `src/app/useOfficePackResolution.ts` | Fetch registry on mount, pass merged presets to pack resolution |
| `src/components/settings/GeneralSettingsTab.tsx` | Dropdown iterates merged pack list (not hardcoded), dynamic labels from registry |
| `src/components/settings/GatewaySettingsTab.tsx` | Replace `WORKFLOW_PACK_KEYS` iteration with merged pack list |
| `src/components/settings/gateway-settings/constants.ts` | Update frontend `isWorkflowPackKey()` to regex-based validation |
| `src/app/task-workflow-pack.ts` | `filterTasksByOfficePack()` uses registry-aware normalization |

## Testing

- Existing pack tests must continue to pass (built-in packs unchanged)
- New test: community pack without `ui:` section still loads with derived defaults
- New test: community pack with full `ui:` section appears in registry with correct data
- New test: `mergeRegistryIntoPresets()` correctly merges community entries
- New test: `buildPresetFromRegistryEntry()` produces valid `PackPreset`
- E2E: drop a test community pack, verify it appears in settings dropdown

## Known Limitations

- **Auto-classification for community packs:** `classifyWorkflowPack()` uses hardcoded regex patterns for built-in packs. Community packs cannot be auto-routed by text content — they must be explicitly selected. The `routingKeywords` field in `DEFAULT_WORKFLOW_PACK_SEEDS` could be extended in a future iteration to read from YAML.
- **Agent personality/tone:** `PACK_SEED_PROFILE` provides per-pack personality tones. Community packs get a generic fallback. A future `ui.tone` field could address this.
- **`planningLeadDeptIds` and `roleTitles`:** Not in the YAML schema. Community packs use defaults (`["planning"]` for leader depts, standard role titles). Acceptable for v1.
- **`resolveOfficePackSeedProvider`:** Has pack-specific provider routing (e.g., `design_studio` always gets `claude`). Community packs use the generic alternating logic.
- **Existing endpoints `/api/ops/workflow-packs/metadata` and `/loaded`:** Continue to return only built-in packs. The new `/registry` endpoint is the canonical source for all packs. These older endpoints are not deprecated but will be incomplete for community packs.

## Migration

No migration needed. The change is purely additive:
- Built-in packs continue using hardcoded presets
- Community packs gain automatic UI registration
- The `nefesh_gtm` pack's hardcoded entries (added in previous commits) become fallbacks — the YAML `ui:` section takes precedence once added
