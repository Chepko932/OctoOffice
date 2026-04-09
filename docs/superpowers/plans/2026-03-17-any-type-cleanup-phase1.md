# Any-Type Cleanup Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate ~100 `(body as any)` casts in route handlers by introducing Zod request schemas, replace ~18 `catch (err: any)` with `unknown` + type guard, and add typed DB row interfaces for the most-used query patterns.

**Architecture:** Add Zod schemas co-located with each route file. Create a tiny `parseBody` helper that wraps `z.safeParse` and returns a typed result or a 400 response. Replace `catch (err: any)` with a shared `toErrorMessage(err: unknown)` utility. No middleware layer — validation happens at the top of each handler, replacing the existing manual checks.

**Tech Stack:** Zod 4 (already installed, v4.3.6), TypeScript 5.9 (strict)

---

## Scope

This plan covers the "easy wins" — patterns with clear, mechanical fixes:

| Category | Files | ~Instances | Approach |
|----------|-------|-----------|----------|
| `(body as any).field` in routes | 3 files | 68 | Zod schemas |
| `(req.body as any).field` in routes | 2 files | 5 | Zod schemas |
| `catch (err: any)` | ~27 sites in server/ | ~27 | `unknown` + helper |
| `catch (e: any)` | 2 sites in src/ | 2 | `unknown` + inline guard |

**Out of scope (Phase 2):**
- `server/types/runtime-context*.ts` (257 `any` — needs architecture work)
- Orchestration `deps` bags (114 `any` — needs deferred-runtime redesign)
- `db as any` casts (21 sites — tied to RuntimeContext typing)
- Pixi.js / third-party integration `any` (51 — external boundary)

## File Structure

### Task 1: Shared validation utility

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `server/modules/routes/validation.ts` | `parseBody<T>(schema, body)` helper + `toErrorMessage(err)` utility |
| Create | `server/test/routes/validation.test.ts` | Tests for parseBody and toErrorMessage |

### Task 2: Task CRUD route schemas

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `server/modules/routes/core/tasks/schemas.ts` | Zod schemas for task create, update, assign |
| Modify | `server/modules/routes/core/tasks/crud.ts` | Replace `(body as any)` with validated body |

### Task 3: Subtask route schemas

| Action | Path | Responsibility |
|--------|------|----------------|
| Modify | `server/modules/routes/core/tasks/schemas.ts` | Add subtask create/update schemas |
| Modify | `server/modules/routes/core/tasks/subtasks.ts` | Replace `(body as any)` with validated body |

### Task 4: Department route schemas

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `server/modules/routes/core/departments-schemas.ts` | Zod schemas for department CRUD |
| Modify | `server/modules/routes/core/departments.ts` | Replace `(body as any)` with validated body |

### Task 5: catch (err: any) → unknown

| Action | Path | Responsibility |
|--------|------|----------------|
| Modify | `server/modules/routes/validation.ts` | Add `toErrorMessage` (if not already there from Task 1) |
| Modify | 10+ files | Replace `catch (err: any)` with `catch (err: unknown)` |
| Modify | 2 frontend files | Replace `catch (e: any)` with `catch (e: unknown)` |

---

## Task 1: Shared validation utility

**Files:**
- Create: `server/modules/routes/validation.ts`
- Create: `server/test/routes/validation.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// server/test/routes/validation.test.ts
import { describe, it, expect } from "vitest";
import { z } from "zod/v4";
import { parseBody, toErrorMessage } from "../../modules/routes/validation.ts";

describe("parseBody", () => {
  const schema = z.object({
    title: z.string(),
    priority: z.number().optional(),
  });

  it("returns parsed data for valid input", () => {
    const result = parseBody(schema, { title: "hello", priority: 1 });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe("hello");
      expect(result.data.priority).toBe(1);
    }
  });

  it("returns error for invalid input", () => {
    const result = parseBody(schema, { priority: "not a number" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBeDefined();
      expect(typeof result.error).toBe("string");
    }
  });

  it("handles null/undefined body", () => {
    const result = parseBody(schema, null);
    expect(result.success).toBe(false);
  });
});

describe("toErrorMessage", () => {
  it("extracts message from Error", () => {
    expect(toErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("converts string to message", () => {
    expect(toErrorMessage("oops")).toBe("oops");
  });

  it("converts unknown to string", () => {
    expect(toErrorMessage(42)).toBe("42");
    expect(toErrorMessage(null)).toBe("null");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/routes/validation.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the utility**

```typescript
// server/modules/routes/validation.ts
import { z } from "zod/v4";

/**
 * Parse and validate a request body against a Zod schema.
 * Returns discriminated union: { success: true, data } | { success: false, error }.
 */
export function parseBody<T extends z.ZodType>(
  schema: T,
  body: unknown,
): { success: true; data: z.output<T> } | { success: false; error: string } {
  const result = schema.safeParse(body ?? {});
  if (result.success) {
    return { success: true, data: result.data };
  }
  // Flatten Zod issues into a readable string
  const issues = result.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") + ": " : "";
    return path + issue.message;
  });
  return { success: false, error: issues.join("; ") };
}

/**
 * Safely extract an error message from an unknown caught value.
 * Replaces `catch (err: any) { err.message }` pattern.
 */
export function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return String(err);
}
```

**Note on Zod v4 import:** Use `import { z } from "zod/v4"` for the v4 API. The generic types are accessed via `z.ZodType` and `z.output<T>` (namespaced). The codebase has zero existing Zod imports, so this establishes the convention.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/routes/validation.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/validation.ts server/test/routes/validation.test.ts
git commit -m "feat: add parseBody and toErrorMessage validation utilities"
```

---

## Task 2: Task CRUD route schemas

**Files:**
- Create: `server/modules/routes/core/tasks/schemas.ts`
- Modify: `server/modules/routes/core/tasks/crud.ts`

The `crud.ts` file has 26 `(body as any)` casts across 2 handlers: `POST /api/tasks` and `PATCH /api/tasks/:id`. We replace these with Zod-validated bodies.

- [ ] **Step 1: Write the schema file with tests**

Create `server/modules/routes/core/tasks/schemas.ts`:

```typescript
import { z } from "zod/v4";

/** POST /api/tasks — create a new task */
export const CreateTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  department_id: z.string().optional(),
  assigned_agent_id: z.string().optional(),
  project_id: z.string().optional(),
  project_path: z.string().optional(),
  status: z.string().optional(),
  priority: z.number().optional(),
  task_type: z.string().optional(),
  workflow_pack_key: z.string().optional(),
  workflow_meta_json: z.union([z.string(), z.record(z.unknown())]).optional(),
  output_format: z.string().optional(),
  base_branch: z.string().optional(),
});

/** PATCH /api/tasks/:id — update an existing task */
export const UpdateTaskSchema = z.object({
  title: z.string().optional(),
  description: z.string().nullable().optional(),
  department_id: z.string().nullable().optional(),
  assigned_agent_id: z.string().nullable().optional(),
  status: z.string().optional(),
  priority: z.number().optional(),
  task_type: z.string().optional(),
  workflow_pack_key: z.string().optional(),
  workflow_meta_json: z.union([z.string(), z.record(z.unknown()), z.null()]).optional(),
  output_format: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  project_path: z.string().nullable().optional(),
  result: z.string().nullable().optional(),
  hidden: z.union([z.number(), z.boolean()]).optional(),
  completed_at: z.number().optional(),
  started_at: z.number().optional(),
}).passthrough();

/** POST /api/tasks/:id/assign */
export const AssignTaskSchema = z.object({
  agent_id: z.string().min(1),
});
```

**Important:** Use `.passthrough()` on UpdateTaskSchema because `PATCH` handlers iterate over `allowedFields` and only apply fields that are present. Stripping unknown keys would break this pattern.

- [ ] **Step 2: Replace `(body as any)` in POST /api/tasks handler**

In `crud.ts`, replace the manual validation block (lines ~192-286) pattern:

**Before (lines 192-200):**
```typescript
app.post("/api/tasks", (req, res) => {
  const body = req.body ?? {};
  const id = randomUUID();
  const t = nowMs();
  const title = (body as any).title;
  if (!title || typeof title !== "string") {
    return res.status(400).json({ error: "title_required" });
  }
```

**After:**
```typescript
app.post("/api/tasks", (req, res) => {
  const parsed = parseBody(CreateTaskSchema, req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "title_required", detail: parsed.error });
  }
  const body = parsed.data;
  const id = randomUUID();
  const t = nowMs();
  const title = body.title;
```

Then replace ALL `(body as any).fieldName` with `body.fieldName` throughout the handler. The Zod schema ensures these fields exist with correct types.

For `workflow_meta_json` special handling (lines 251-255), adjust to:
```typescript
const workflowMetaJson = typeof body.workflow_meta_json === "string"
  ? body.workflow_meta_json
  : body.workflow_meta_json
    ? JSON.stringify(body.workflow_meta_json)
    : null;
```

- [ ] **Step 3: Replace `(body as any)` in PATCH /api/tasks/:id handler**

**Before (line 408):**
```typescript
const body = { ...(req.body ?? {}) } as Record<string, unknown>;
```

**After:**
```typescript
const parsed = parseBody(UpdateTaskSchema, req.body);
if (!parsed.success) {
  return res.status(400).json({ error: "invalid_body", detail: parsed.error });
}
const body = parsed.data;
```

Then replace all `(body as any)` references with `body` (now typed via Zod).

For fields accessed via `"field" in body` pattern (lines 409, 416, 458, 474, 481), Zod's `.passthrough()` preserves these semantics — `"field" in body` still works for optional fields that were provided.

- [ ] **Step 4: Replace `(req.body as any)` in POST /api/tasks/:id/assign**

**Before:**
```typescript
const agentId = (req.body as any)?.agent_id;
if (!agentId || typeof agentId !== "string") {
  return res.status(400).json({ error: "agent_id_required" });
}
```

**After:**
```typescript
const parsed = parseBody(AssignTaskSchema, req.body);
if (!parsed.success) {
  return res.status(400).json({ error: "agent_id_required", detail: parsed.error });
}
const { agent_id: agentId } = parsed.data;
```

- [ ] **Step 5: Add import for parseBody and schemas at top of crud.ts**

```typescript
import { parseBody } from "../validation.ts";
import { CreateTaskSchema, UpdateTaskSchema, AssignTaskSchema } from "./schemas.ts";
```

- [ ] **Step 6: Run type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No new errors. If there are type mismatches, adjust the schema to match the actual field usage.

- [ ] **Step 7: Run existing tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test:api`
Expected: All existing tests pass — no behavior change.

- [ ] **Step 8: Commit**

```bash
git add server/modules/routes/core/tasks/schemas.ts server/modules/routes/core/tasks/crud.ts
git commit -m "refactor: replace (body as any) with Zod schemas in task CRUD routes"
```

---

## Task 3: Subtask route schemas

**Files:**
- Modify: `server/modules/routes/core/tasks/schemas.ts`
- Modify: `server/modules/routes/core/tasks/subtasks.ts`

The `subtasks.ts` file has 9 `(body as any)` casts across 3 handlers.

- [ ] **Step 1: Add subtask schemas**

Append to `server/modules/routes/core/tasks/schemas.ts`:

```typescript
/** POST /api/tasks/:id/subtasks */
export const CreateSubtaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  assigned_agent_id: z.string().nullable().optional(),
});

/** PATCH /api/subtasks/:id */
export const UpdateSubtaskSchema = z.object({
  title: z.string().optional(),
  description: z.string().nullable().optional(),
  status: z.string().optional(),
  assigned_agent_id: z.string().nullable().optional(),
  blocked_reason: z.string().nullable().optional(),
  target_department_id: z.string().nullable().optional(),
  delegated_task_id: z.string().nullable().optional(),
}).passthrough();
```

- [ ] **Step 2: Update subtasks.ts handlers**

Replace `(body as any)` in all 3 handlers:

**POST /api/tasks/:id/subtasks (lines 62-101):**
```typescript
const parsed = parseBody(CreateSubtaskSchema, req.body);
if (!parsed.success) {
  return res.status(400).json({ error: "title_required", detail: parsed.error });
}
const body = parsed.data;
```
Then use `body.title`, `body.description`, `body.assigned_agent_id` directly.

**PATCH /api/subtasks/:id (lines 103-141):**
```typescript
const parsed = parseBody(UpdateSubtaskSchema, req.body);
if (!parsed.success) {
  return res.status(400).json({ error: "invalid_body", detail: parsed.error });
}
const body = parsed.data;
```
For the `allowedFields` loop (lines 121-126), use `body` directly — Zod already validated the types.

**POST /api/tasks/:id/assign (line 154):**
Already uses `(req.body as any)?.agent_id` — reuse `AssignTaskSchema` from Task 2.

- [ ] **Step 3: Add imports**

```typescript
import { parseBody } from "../validation.ts";
import { CreateSubtaskSchema, UpdateSubtaskSchema } from "./schemas.ts";
```

- [ ] **Step 4: Run type check and tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit && pnpm test:api`
Expected: All pass.

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/core/tasks/schemas.ts server/modules/routes/core/tasks/subtasks.ts
git commit -m "refactor: replace (body as any) with Zod schemas in subtask routes"
```

---

## Task 4: Department route schemas

**Files:**
- Create: `server/modules/routes/core/departments-schemas.ts`
- Modify: `server/modules/routes/core/departments.ts`

The `departments.ts` file has 29 `(body as any)` + 4 `(req.body as any)` casts. Read the file carefully to identify all POST/PATCH handlers and their field access patterns.

- [ ] **Step 1: Read the full file to identify all handler patterns**

Read `server/modules/routes/core/departments.ts` and catalog:
- Which endpoints exist (POST, PATCH, DELETE)
- Which fields each handler accesses from body
- Any special validation logic already present

- [ ] **Step 2: Create department schemas**

Create `server/modules/routes/core/departments-schemas.ts` with schemas for each handler identified in Step 1. Follow the same pattern as task schemas.

- [ ] **Step 3: Replace all `(body as any)` and `(req.body as any)` in departments.ts**

Apply `parseBody()` at the top of each handler and replace all casts with typed `body.*` access.

- [ ] **Step 4: Run type check and tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit && pnpm test:api`
Expected: All pass.

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/core/departments-schemas.ts server/modules/routes/core/departments.ts
git commit -m "refactor: replace (body as any) with Zod schemas in department routes"
```

---

## Task 5: catch (err: any) → unknown

**Files to modify (~29 sites across 18 files):**

**Server — routes/ (17 sites):**
- `server/modules/routes/core.ts` (5 sites, lines 98, 106, 114, 128, 186)
- `server/modules/routes/core/departments.ts` (2 sites, lines ~211, ~339)
- `server/modules/routes/core/agents/crud.ts` (3 sites, lines ~457, ~754, ~825)
- `server/modules/routes/core/agents/sprites.ts` (2 sites, lines ~163, ~243)
- `server/modules/routes/core/update-auto/register.ts` (2 sites, lines ~531, ~552)
- `server/modules/routes/core/update-auto/command-capture.ts` (2 sites, lines ~50, ~80)
- `server/modules/routes/ops/settings-stats.ts` (1 site, line ~162)

**Server — workflow/ (8 sites):**
- `server/modules/workflow/core/one-shot-runner.ts` (1 site, line 276)
- `server/modules/workflow/orchestration/meetings/review-consensus.ts` (1 site, line 508)
- `server/modules/workflow/orchestration/planned-approval.ts` (1 site, line 334)
- `server/modules/workflow/agents/subtask-routing.ts` (1 site, line 396)
- `server/modules/workflow/agents/providers/api-provider-tools.ts` (1 site, line 284)
- `server/modules/workflow/agents/providers/http-agent-tools.ts` (3 sites, lines 178, 301, 371)

**Server — collab/ (2 sites):**
- `server/modules/routes/collab/direct-chat-runtime-reply.ts` (2 sites, lines 328, 409)

**Frontend (2 sites):**
- `src/components/agent-manager/DepartmentFormModal.tsx` (2 sites, lines 151, 187)

**Note:** Some catch sites do regex matching on `err.message` (e.g., `departments.ts` checks for `idx_departments_sort_order`). These work fine with `toErrorMessage(err)` since it returns the message string.

- [ ] **Step 1: Import `toErrorMessage` in each file**

Add import at top of each file:
```typescript
import { toErrorMessage } from "../validation.ts"; // adjust relative path
```

For frontend files, create a tiny copy or re-export:
```typescript
// In each frontend catch site, just inline the pattern:
// catch (err: unknown) {
//   const message = err instanceof Error ? err.message : String(err);
// }
```

Frontend files only have 2 sites — inline the pattern rather than creating a shared utility across server/frontend boundary.

- [ ] **Step 2: Replace all catch clauses mechanically**

**Pattern — Before:**
```typescript
} catch (err: any) {
  res.status(500).json({ ok: false, error: err?.message || String(err) });
}
```

**Pattern — After:**
```typescript
} catch (err: unknown) {
  res.status(500).json({ ok: false, error: toErrorMessage(err) });
}
```

For each of the 18 sites:
1. Change `err: any` → `err: unknown`
2. Replace `err?.message || String(err)` with `toErrorMessage(err)`
3. Replace `err?.message` alone with `toErrorMessage(err)`
4. If the catch block does regex matching on `err.message`, use:
   ```typescript
   const message = toErrorMessage(err);
   const status = /discord api failed \((\d{3})\)/.exec(message)?.[1];
   ```

**Frontend sites — inline pattern:**
```typescript
} catch (err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  // ... rest unchanged
}
```

- [ ] **Step 3: Run type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No errors. If any site accesses `err.someProperty` beyond `.message`, wrap with `err instanceof Error` guard.

- [ ] **Step 4: Run all tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test`
Expected: All pass.

- [ ] **Step 5: Commit**

```bash
git add -u
git commit -m "refactor: replace catch (err: any) with unknown + toErrorMessage across codebase"
```

---

## Final Verification

- [ ] **Full type check:** `pnpm exec tsc --noEmit`
- [ ] **Full build:** `pnpm build`
- [ ] **All unit tests:** `pnpm test`
- [ ] **Lint:** `pnpm lint`
- [ ] **Count remaining `any` in routes:** `rg '(body as any)' server/modules/routes/` — expected: **0 matches**
- [ ] **Count remaining `catch.*any`:** `rg 'catch \(.*: any\)' server/ src/` — expected: **0 matches** (excluding tools/)

Expected impact:
| Metric | Before | After |
|--------|--------|-------|
| `(body as any)` in routes | 68 | 0 |
| `(req.body as any)` in routes | 5 | 0 |
| `catch (err: any)` in server/ | ~27 | 0 |
| `catch (e: any)` in src/ | 2 | 0 |
| Total `any` eliminated | — | ~100 |
| ESLint warnings reduced | 961 | ~860 |
