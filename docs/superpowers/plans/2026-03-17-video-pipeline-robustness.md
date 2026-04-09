# Video Pipeline Robustness Fixes

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 6 bugs in the video production pipeline: transaction safety for phase advancement and workflow_meta updates, artifact count validation, review_notes.json schema validation, ComfyUI server pre-check, and configurable max regen cycles.

**Architecture:** All fixes are in the backend (`server/`). We wrap multi-step DB writes in explicit SQLite transactions, add Zod schemas for external JSON, validate artifact counts against shot_list.json at phase boundaries, pre-validate ComfyUI connectivity before image/video phases, and surface `max_regen_cycles` as a task-level config.

**Tech Stack:** TypeScript 5.9, SQLite (node:sqlite `DatabaseSync`), Zod 4 (`zod/v4`), Vitest

---

## File Structure

| Action | File | Responsibility |
|--------|------|---------------|
| Modify | `server/modules/workflow/orchestration/pipeline-helpers.ts` | Wrap `updateWorkflowMeta()` in transaction |
| Modify | `server/modules/workflow/orchestration/run-complete-video.ts` | Transaction-wrap phase advancement, add review_notes validation, add artifact count check |
| Modify | `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts` | Return artifact count + expected count for validation |
| Modify | `server/modules/workflow/packs/video-pipeline-phases.ts` | Add `advancePipelinePhaseTransactional()` helper |
| Create | `server/modules/workflow/packs/video-pipeline-schemas.ts` | Zod schemas for review_notes.json and shot_list.json |
| Modify | `server/modules/routes/core/tasks/execution-run.ts` | ComfyUI server pre-validation, pass max_regen_cycles from workflow_meta |
| Modify | `server/modules/workflow/packs/definitions.ts` | Add `max_regen_cycles` to video_preprod inputSchema |
| Create | `server/test/workflow/packs/video-pipeline-schemas.test.ts` | Schema validation tests |
| Create | `server/test/workflow/orchestration/run-complete-video-robustness.test.ts` | Transaction + validation integration tests |
| Create | `server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts` | Artifact count validation tests |

---

### Task 1: Zod Schemas for External JSON (V6)

**Files:**
- Create: `server/modules/workflow/packs/video-pipeline-schemas.ts`
- Create: `server/test/workflow/packs/video-pipeline-schemas.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// server/test/workflow/packs/video-pipeline-schemas.test.ts
import { describe, it, expect } from "vitest";
import { ReviewNotesSchema, ShotListSchema } from "../../modules/workflow/packs/video-pipeline-schemas.ts";

describe("ReviewNotesSchema", () => {
  it("accepts valid review notes", () => {
    const valid = [
      { shot: 1, issue: "blurry face", action: "regenerate" },
      { shot: 2, issue: "", action: "approved" },
    ];
    expect(ReviewNotesSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects non-array input", () => {
    expect(ReviewNotesSchema.safeParse({ shot: 1 }).success).toBe(false);
  });

  it("rejects missing shot number", () => {
    const invalid = [{ issue: "blurry", action: "regenerate" }];
    expect(ReviewNotesSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects invalid action value", () => {
    const invalid = [{ shot: 1, issue: "blurry", action: "delete" }];
    expect(ReviewNotesSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects negative shot numbers", () => {
    const invalid = [{ shot: -1, issue: "bad", action: "regenerate" }];
    expect(ReviewNotesSchema.safeParse(invalid).success).toBe(false);
  });
});

describe("ShotListSchema", () => {
  it("accepts valid shot list", () => {
    const valid = {
      character_descriptions: { Alice: "blonde woman" },
      shots: [
        { shot: 1, positive_prompt: "Alice walks", motion_prompt: "walking forward", duration_seconds: 8 },
      ],
    };
    expect(ShotListSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects shot list without shots array", () => {
    expect(ShotListSchema.safeParse({ character_descriptions: {} }).success).toBe(false);
  });

  it("provides shot count via parsed data", () => {
    const valid = {
      shots: [
        { shot: 1, positive_prompt: "a", motion_prompt: "b", duration_seconds: 4 },
        { shot: 2, positive_prompt: "c", motion_prompt: "d", duration_seconds: 4 },
      ],
    };
    const result = ShotListSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.shots.length).toBe(2);
    }
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/workflow/packs/video-pipeline-schemas.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the schemas**

```typescript
// server/modules/workflow/packs/video-pipeline-schemas.ts
import { z } from "zod/v4";

export const ReviewNoteSchema = z.object({
  shot: z.number().int().min(1),
  issue: z.string(),
  action: z.enum(["regenerate", "approved"]),
});

export const ReviewNotesSchema = z.array(ReviewNoteSchema);

export type ReviewNote = z.infer<typeof ReviewNoteSchema>;

export const ShotSchema = z.object({
  shot: z.number().int().min(1),
  positive_prompt: z.string().min(1),
  motion_prompt: z.string(),
  duration_seconds: z.number().positive(),
});

export const ShotListSchema = z.object({
  character_descriptions: z.record(z.string()).optional(),
  shots: z.array(ShotSchema).min(1),
});

export type ShotList = z.infer<typeof ShotListSchema>;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- --run server/test/workflow/packs/video-pipeline-schemas.test.ts`
Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/packs/video-pipeline-schemas.ts server/test/workflow/packs/video-pipeline-schemas.test.ts
git commit -m "feat(video): add Zod schemas for review_notes.json and shot_list.json (V6)"
```

---

### Task 2: Transaction-Safe `updateWorkflowMeta` (M4)

**Files:**
- Modify: `server/modules/workflow/orchestration/pipeline-helpers.ts:53-69`

- [ ] **Step 1: Write the failing test**

```typescript
// server/test/workflow/orchestration/run-complete-video-robustness.test.ts
import { describe, it, expect, vi } from "vitest";
import { updateWorkflowMeta } from "../../../modules/workflow/orchestration/pipeline-helpers.ts";

describe("updateWorkflowMeta — transaction safety", () => {
  it("wraps read-modify-write in a transaction", () => {
    const execCalls: string[] = [];
    const mockDb = {
      exec: vi.fn((sql: string) => {
        execCalls.push(sql);
      }),
      prepare: vi.fn((sql: string) => {
        if (sql.startsWith("SELECT")) {
          return {
            get: () => ({ workflow_meta_json: JSON.stringify({ existing: true }) }),
          };
        }
        return { run: vi.fn() };
      }),
    };

    updateWorkflowMeta(mockDb as any, "task-1", { newField: "value" }, Date.now());

    expect(execCalls).toContain("SAVEPOINT meta_update");
    expect(execCalls).toContain("RELEASE meta_update");
    const beginIdx = execCalls.indexOf("SAVEPOINT meta_update");
    const releaseIdx = execCalls.indexOf("RELEASE meta_update");
    expect(beginIdx).toBeLessThan(releaseIdx);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:api -- --run server/test/workflow/orchestration/run-complete-video-robustness.test.ts`
Expected: FAIL — no SAVEPOINT in calls

- [ ] **Step 3: Wrap updateWorkflowMeta in transaction**

In `server/modules/workflow/orchestration/pipeline-helpers.ts`, replace `updateWorkflowMeta` (lines 53-69):

```typescript
export function updateWorkflowMeta(
  db: Pick<DatabaseSync, "prepare" | "exec">,
  taskId: string,
  updates: Partial<WorkflowMeta>,
  nowMs: number,
): void {
  db.exec("SAVEPOINT meta_update");
  try {
    const row = db.prepare("SELECT workflow_meta_json FROM tasks WHERE id = ?").get(taskId) as
      | { workflow_meta_json?: string | null }
      | undefined;
    const existing = parseWorkflowMeta(row?.workflow_meta_json);
    const merged = { ...existing, ...updates };
    db.prepare("UPDATE tasks SET workflow_meta_json = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(merged),
      nowMs,
      taskId,
    );
    db.exec("RELEASE meta_update");
  } catch (err) {
    db.exec("ROLLBACK TO meta_update");
    throw err;
  }
}
```

**Notes:**
- The type widens from `Pick<DatabaseSync, "prepare">` to `Pick<DatabaseSync, "prepare" | "exec">`. All callers already pass a full `DatabaseSync` instance (or `db as any`), so this is safe.
- Uses `SAVEPOINT` / `RELEASE` instead of `BEGIN` / `COMMIT` so it works both standalone AND nested inside an outer `BEGIN IMMEDIATE` transaction (see Task 3).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:api -- --run server/test/workflow/orchestration/run-complete-video-robustness.test.ts`
Expected: PASS

- [ ] **Step 5: Run full backend tests for regressions**

Run: `pnpm test:api`
Expected: ALL PASS

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/orchestration/pipeline-helpers.ts server/test/workflow/orchestration/run-complete-video-robustness.test.ts
git commit -m "fix(pipeline): wrap updateWorkflowMeta in BEGIN IMMEDIATE transaction (M4)"
```

---

### Task 3: Transaction-Safe Phase Advancement (V5)

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-video.ts:147-289`

The critical section is in `handleVideoPhaseAdvancement()`: marking current phase "done", bridging artifacts, and unblocking next phase must be atomic.

- [ ] **Step 1: Wrap the critical section in run-complete-video.ts**

In `server/modules/workflow/orchestration/run-complete-video.ts`, find `handleVideoPhaseAdvancement()`. The `db` parameter is typed via `Deps = Record<string, any>`, so `db.exec()` works directly.

**Two transaction boundaries are needed:**

**A) Normal advancement path** (~lines 151-330): After getting `currentPhase` (~line 147), before marking phase done (~line 153):

```typescript
db.exec("BEGIN IMMEDIATE");
try {
```

After the last `updateWorkflowMeta` + status update in the normal advance path (~before the function returns from the success branch):

```typescript
  db.exec("COMMIT");
} catch (err) {
  db.exec("ROLLBACK");
  throw err;
}
```

This wraps: (1) mark phase done, (2) bridge artifacts, (3) advance next phase, (4) update workflow_meta — all atomically.

**B) Image review regen path** (~lines 190-250): The regen branch (reset image_generation to pending, reset image_review to blocked, update meta, set task to review) also needs its own `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` wrapper. This is a separate transaction from the normal path because the code branches via `if (needsRegeneration)`.

**Important:** `updateWorkflowMeta()` (modified in Task 2) now calls its own `BEGIN IMMEDIATE`. Since SQLite doesn't support nested transactions, either:
- Remove the transaction from `updateWorkflowMeta()` and always let callers manage it, OR
- Use `SAVEPOINT` / `RELEASE` in `updateWorkflowMeta()` instead of `BEGIN`, OR
- Skip the inner transaction if already in one (check via `db.exec("BEGIN IMMEDIATE")` catching the "cannot start a transaction within a transaction" error)

**Recommended approach:** Change `updateWorkflowMeta()` to use `SAVEPOINT meta_update` / `RELEASE meta_update` instead of `BEGIN IMMEDIATE` / `COMMIT`. This is nestable and works both standalone and inside an outer transaction.

- [ ] **Step 3: Run full backend tests**

Run: `pnpm test:api`
Expected: ALL PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-video.ts server/test/workflow/orchestration/run-complete-video-robustness.test.ts
git commit -m "fix(video): wrap phase advancement in SQLite transaction for crash safety (V5)"
```

---

### Task 4: Artifact Count Validation (V3)

**Files:**
- Modify: `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts:14-81`
- Modify: `server/modules/workflow/orchestration/run-complete-video.ts` (call site)
- Create: `server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { validateArtifactCount } from "../../modules/workflow/packs/video-pipeline-artifact-bridge.ts";

describe("validateArtifactCount", () => {
  it("returns ok when counts match", () => {
    const result = validateArtifactCount(5, 5, "images");
    expect(result.ok).toBe(true);
  });

  it("returns error when fewer artifacts than expected", () => {
    const result = validateArtifactCount(3, 5, "images");
    expect(result.ok).toBe(false);
    expect(result.missing).toBe(2);
  });

  it("returns ok when more artifacts than expected (regen leftovers)", () => {
    const result = validateArtifactCount(6, 5, "images");
    expect(result.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts`
Expected: FAIL — `validateArtifactCount` not found

- [ ] **Step 3: Add `validateArtifactCount` to artifact bridge**

Append to `server/modules/workflow/packs/video-pipeline-artifact-bridge.ts`:

```typescript
export function validateArtifactCount(
  actual: number,
  expected: number,
  label: string,
): { ok: boolean; missing: number; message: string } {
  if (actual >= expected) {
    return { ok: true, missing: 0, message: `${label}: ${actual}/${expected} present` };
  }
  return {
    ok: false,
    missing: expected - actual,
    message: `${label}: only ${actual}/${expected} present — ${expected - actual} missing`,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- --run server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts`
Expected: ALL PASS

- [ ] **Step 5: Capture bridge return values and add import**

In `server/modules/workflow/orchestration/run-complete-video.ts`:

First, update the import at the top of the file (~line 13):

```typescript
// Change from:
import { bridgeImagesForVideoGeneration, bridgeClipsForAssembly } from "../packs/video-pipeline-artifact-bridge.ts";
// To:
import { bridgeImagesForVideoGeneration, bridgeClipsForAssembly, validateArtifactCount } from "../packs/video-pipeline-artifact-bridge.ts";
```

Then, capture the return values at the call sites (~lines 162-164):

```typescript
// Change from:
bridgeImagesForVideoGeneration(db, taskId, rootDir);
// To:
const bridgedImages = bridgeImagesForVideoGeneration(db, taskId, rootDir);

// Change from:
bridgeClipsForAssembly(db, taskId, rootDir);
// To:
const bridgedClips = bridgeClipsForAssembly(db, taskId, rootDir);
```

- [ ] **Step 6: Add artifact count validation after bridging**

In the same file, after the bridge calls, add shot count validation:

```typescript
// After bridgeImagesForVideoGeneration:
if (currentPhase.phaseId === "image_generation") {
  const shotListPath = path.join(rootDir, "video_output", "shot_list.json");
  let expectedShots = 0;
  try {
    if (fs.existsSync(shotListPath)) {
      const shotList = JSON.parse(fs.readFileSync(shotListPath, "utf-8"));
      expectedShots = Array.isArray(shotList.shots) ? shotList.shots.length : 0;
    }
  } catch { /* best-effort */ }

  if (expectedShots > 0) {
    const imageCheck = validateArtifactCount(bridgedImages.length, expectedShots, "images");
    if (!imageCheck.ok) {
      appendTaskLog(taskId, "system", `[pipeline] WARNING: ${imageCheck.message}`);
    }
  }
}

// After bridgeClipsForAssembly:
if (currentPhase.phaseId === "video_generation") {
  const shotListPath = path.join(rootDir, "video_output", "shot_list.json");
  let expectedShots = 0;
  try {
    if (fs.existsSync(shotListPath)) {
      const shotList = JSON.parse(fs.readFileSync(shotListPath, "utf-8"));
      expectedShots = Array.isArray(shotList.shots) ? shotList.shots.length : 0;
    }
  } catch { /* best-effort */ }

  if (expectedShots > 0) {
    const clipCheck = validateArtifactCount(bridgedClips.length, expectedShots, "clips");
    if (!clipCheck.ok) {
      appendTaskLog(taskId, "system", `[pipeline] WARNING: ${clipCheck.message}`);
    }
  }
}
```

**Note:** This is a WARNING log, not a blocker. Missing artifacts are logged so the user can see them in the task log, but the pipeline continues (the assembly agent will deal with what it has). To make it a hard blocker, change the `if (!imageCheck.ok)` branch to set task status to `review` and return early.

- [ ] **Step 7: Run full backend tests**

Run: `pnpm test:api`
Expected: ALL PASS

- [ ] **Step 8: Commit**

```bash
git add server/modules/workflow/packs/video-pipeline-artifact-bridge.ts server/modules/workflow/orchestration/run-complete-video.ts server/test/workflow/packs/video-pipeline-artifact-bridge.test.ts
git commit -m "feat(video): validate artifact count against shot_list at phase transitions (V3)"
```

---

### Task 5: Use Zod Schema in review_notes.json Parsing (V6 integration)

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-video.ts:169-250`

- [ ] **Step 1: Add import for ReviewNotesSchema**

At top of `server/modules/workflow/orchestration/run-complete-video.ts`, add:

```typescript
import { ReviewNotesSchema } from "../packs/video-pipeline-schemas.ts";
```

- [ ] **Step 2: Replace raw JSON.parse with Zod validation**

Find the review_notes.json parsing block (~lines 169-180). Replace:

```typescript
const raw = fs.readFileSync(reviewNotesPath, "utf-8");
const reviewNotes = JSON.parse(raw) as Array<{ shot: number; issue: string; action: string }>;
```

With:

```typescript
const raw = fs.readFileSync(reviewNotesPath, "utf-8");
let reviewNotes: Array<{ shot: number; issue: string; action: string }> = [];
let reviewValid = false;

try {
  const parsed: unknown = JSON.parse(raw);
  const validation = ReviewNotesSchema.safeParse(parsed);
  if (validation.success) {
    reviewNotes = validation.data;
    reviewValid = true;
  } else {
    appendTaskLog(
      taskId,
      "system",
      `[pipeline] review_notes.json schema invalid: ${validation.error.message} — skipping review`,
    );
  }
} catch {
  appendTaskLog(taskId, "system", `[pipeline] review_notes.json is not valid JSON — skipping review`);
}

// Only check for regeneration if review_notes parsed successfully
if (reviewValid) {
  const regenShots = reviewNotes.filter((n) => n.action === "regenerate");
  // ... existing regen logic continues here using regenShots ...
}
// If !reviewValid, needsRegeneration stays false → normal advancement
```

**Important:** This replaces the existing `try { ... JSON.parse(raw) as Array<...> ... }` block. The outer `if (fs.existsSync(reviewNotesPath))` stays as-is. The `reviewValid` flag controls whether the regen check runs — no `break` needed.

- [ ] **Step 3: Run full backend tests**

Run: `pnpm test:api`
Expected: ALL PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-video.ts
git commit -m "fix(video): validate review_notes.json with Zod schema before parsing (V6)"
```

---

### Task 6: ComfyUI Server Pre-Validation (M1)

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts:661-717`

- [ ] **Step 1: Add connectivity check after URL resolution**

In `server/modules/routes/core/tasks/execution-run.ts`, after the ComfyUI URL is resolved (~line 717, after both the settings lookup and the workflow lookup), add a connectivity pre-check:

```typescript
if (
  (currentPhase.phaseId === "image_generation" || currentPhase.phaseId === "video_generation") &&
  !comfyUiServerUrl
) {
  appendTaskLog(id, "system", `[pipeline] ERROR: No ComfyUI server URL configured — cannot run ${currentPhase.phaseId}`);
  const t = nowMs();
  db.prepare("UPDATE tasks SET status = 'review', updated_at = ? WHERE id = ?").run(t, id);
  return res.status(400).json({
    error: "comfyui_not_configured",
    message: `ComfyUI server URL is not configured. Set it in Settings > ComfyUI before running ${currentPhase.phaseId}.`,
  });
}

// Connectivity check (non-blocking, best-effort with short timeout)
if (comfyUiServerUrl) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const healthRes = await fetch(`${comfyUiServerUrl}/system_stats`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!healthRes.ok) {
      appendTaskLog(
        id,
        "system",
        `[pipeline] WARNING: ComfyUI server at ${comfyUiServerUrl} returned HTTP ${healthRes.status}`,
      );
    }
  } catch (err) {
    appendTaskLog(
      id,
      "system",
      `[pipeline] WARNING: ComfyUI server at ${comfyUiServerUrl} not reachable — agent may fail`,
    );
  }
}
```

**Note:** The missing URL case is a hard block (returns 400). The unreachable case is a warning only — the agent might still succeed if the server comes up during execution.

- [ ] **Step 2: Make the route handler async**

The route handler at `execution-run.ts:121` is synchronous. Add `async` to the callback:

```typescript
// Change from:
app.post("/api/tasks/:id/run", (req, res) => {
// To:
app.post("/api/tasks/:id/run", async (req, res) => {
```

The `await fetch()` in the ComfyUI health check requires this. Express 5 supports async route handlers natively.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Run full backend tests**

Run: `pnpm test:api`
Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/core/tasks/execution-run.ts
git commit -m "fix(video): validate ComfyUI server URL before image/video generation phases (M1)"
```

---

### Task 7: Configurable Max Regen Cycles (M7)

**Files:**
- Modify: `server/modules/workflow/packs/definitions.ts:178-221` (inputSchema)
- Modify: `server/modules/workflow/orchestration/run-complete-video.ts:187-188` (read from meta)

- [ ] **Step 1: Add `max_regen_cycles` to video_preprod inputSchema**

In `server/modules/workflow/packs/definitions.ts`, find the `video_preprod` pack definition. Add `max_regen_cycles` to `optional`:

```typescript
inputSchema: {
  required: ["topic", "platform", "duration"],
  optional: ["style", "mood", "target_audience", "cta", "reference_description", "max_regen_cycles"],
},
```

- [ ] **Step 2: Read max_regen_cycles from workflow_meta in run-complete-video.ts**

In `server/modules/workflow/orchestration/run-complete-video.ts`, find the hardcoded constant (~line 187-188):

```typescript
const MAX_REGEN_CYCLES = 2;
```

Replace with:

```typescript
const currentMeta = parseWorkflowMeta(task.workflow_meta_json);
const MAX_REGEN_CYCLES = typeof currentMeta.max_regen_cycles === "number" && currentMeta.max_regen_cycles >= 0
  ? currentMeta.max_regen_cycles
  : 2;
```

This reads from `workflow_meta_json` (set at task creation), falls back to `2` if not specified.

- [ ] **Step 3: Run type check + full tests**

Run: `pnpm exec tsc --noEmit && pnpm test:api`
Expected: ALL PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/packs/definitions.ts server/modules/workflow/orchestration/run-complete-video.ts
git commit -m "feat(video): make max_regen_cycles configurable per task, default 2 (M7)"
```

---

### Task 8: Clean Up Dead Code — `requiresApproval` (housekeeping)

**Files:**
- Modify: `server/modules/workflow/packs/video-pipeline-phases.ts:10`

- [ ] **Step 1: Remove `requiresApproval` from phase definition**

Since it's dead code and the approval mechanism works via task `review` status, remove the unused field:

```typescript
// Before:
{ id: "concept", title: "Konzeptentwicklung", titleEn: "Concept Development", order: 1, requiresApproval: true },
// After:
{ id: "concept", title: "Konzeptentwicklung", titleEn: "Concept Development", order: 1 },
```

- [ ] **Step 2: Remove from type definition if typed**

Search for `requiresApproval` in the type/interface definition and remove it. Also remove from `qaRules.requirePhaseApproval` in `definitions.ts` if it exists:

```typescript
// In definitions.ts, video_preprod qaRules — remove:
requirePhaseApproval: ["concept"],
```

- [ ] **Step 3: Run type check + full tests**

Run: `pnpm exec tsc --noEmit && pnpm test:api`
Expected: ALL PASS

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/packs/video-pipeline-phases.ts server/modules/workflow/packs/definitions.ts
git commit -m "chore(video): remove unused requiresApproval dead code"
```

---

## Execution Order & Dependencies

```
Task 1 (V6 schemas)  ──────────┐
                                ├──▸ Task 5 (V6 integration)
Task 2 (M4 transaction)        │
                                │
Task 3 (V5 phase transaction) ─┤
                                │
Task 4 (V3 artifact count) ────┤
Task 6 (M1 ComfyUI check)      │
                                │
Task 7 (M7 configurable regen) ┤
                                │
Task 8 (dead code cleanup) ────┘
```

**Parallel groups:**
- Group A: Tasks 1, 2, 4, 6, 7, 8 (independent)
- Group B: Task 3 (depends on Task 2 — uses SAVEPOINT pattern decided there)
- Group C: Task 5 (depends on Task 1 — imports ReviewNotesSchema)

---

## Verification Checklist

After all tasks:
- [ ] `pnpm exec tsc --noEmit` — no type errors
- [ ] `pnpm test:api` — all backend tests pass
- [ ] `pnpm lint` — no lint errors
- [ ] Manual test: create a video_preprod task with `max_regen_cycles: 1` in workflow_meta, verify it's respected
- [ ] Manual test: delete `review_notes.json` mid-pipeline, verify warning logged (not crash)
- [ ] Manual test: start image_generation without ComfyUI URL configured, verify 400 error with message
