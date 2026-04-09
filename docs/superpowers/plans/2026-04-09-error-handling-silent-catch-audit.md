# Error-Handling Silent-Catch Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add structured logging to ~24 silent catch blocks in 7 orchestration files, categorized by type (JSON-parse, best-effort, state-check), to reach ~85-90% logging coverage in the critical workflow path.

**Architecture:** Each catch block is categorized and treated differently: JSON-parse fallbacks get `log.warn` with field/rawValue context, best-effort operations get `log.warn` with err/taskId/operation context, state-checks get `log.debug` or an explicit comment. No control flow changes — only logging additions.

**Tech Stack:** TypeScript, Pino logger (`server/observability/logger.ts`)

**Spec:** `docs/superpowers/specs/2026-04-09-error-handling-standardization-design.md` (Phase 2)

**Note:** Phase 1 (AppError hierarchy, Express middleware, process handlers) is already implemented. This plan covers Phase 2 only.

---

## File Map

| File | Action | Catch Blocks | Category Breakdown |
|------|--------|-------------|-------------------|
| `server/modules/workflow/orchestration/graph-runner.ts` | MODIFY | 12 | 4 JSON, 5 Best-Effort, 3 State-Check |
| `server/modules/routes/core/tasks/execution-run.ts` | MODIFY | 3 | 1 JSON, 2 Best-Effort |
| `server/modules/workflow/orchestration/run-complete-handler.ts` | MODIFY | 4 | 0 JSON, 3 Best-Effort, 1 State-Check |
| `server/modules/workflow/orchestration/run-complete-failure.ts` | MODIFY | 1 | 0 JSON, 1 Best-Effort, 0 State-Check |
| `server/modules/workflow/orchestration/planned-approval.ts` | MODIFY | 2 | 1 JSON, 1 Best-Effort |
| `server/modules/workflow/orchestration/ceo-followup-router.ts` | MODIFY | 2 | 1 JSON, 1 Best-Effort |
| `server/modules/workflow/orchestration/review-finalize-tools.ts` | MODIFY | 6 | 0 JSON, 6 Best-Effort |

---

## Rules for All Tasks

**Category treatments:**

| Category | Treatment | Example |
|----------|-----------|---------|
| JSON-Parse Fallback | `log.warn({ field: "<field>", rawValue: raw?.slice?.(0, 200) ?? String(raw) }, "malformed JSON, using fallback")` | `try { JSON.parse(x) } catch { ... }` |
| Best-Effort Operation | `log.warn({ err, taskId, operation: "<operation>" }, "<what failed>")` | Notifications, file reads, DB best-effort |
| State Check | `log.debug(...)` or keep comment only | pidIsAlive, file exists, pack lookup |

**Rules:**
- Catch blocks that already have `appendTaskLog()` or `log.warn/error` calls: leave as-is, do NOT add duplicate logging
- Never change control flow (no adding throws, no changing return values)
- Always capture `err` in the catch parameter when adding logging (change `catch {` to `catch (err) {`)
- Include `taskId` and `phaseId` when available in scope
- Keep existing comments, add logging alongside them

**Logger import:** Most files already import a logger. If not, add:
```typescript
import { logger } from "../../../observability/logger.ts";
const log = logger.child({ module: "<module-name>" });
```

---

### Task 1: Audit graph-runner.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts`

The graph-runner already has a logger (`log` from `logger.child`). 12 catch blocks to audit:

- [ ] **Step 1: Line ~171 — skipped_phases JSON parse (JSON-Parse Fallback)**

Find:
```typescript
    } catch {
      // No skipped_phases column or invalid JSON — proceed without skipping
    }
```

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "parse_skipped_phases" }, "no skipped_phases or invalid JSON — proceeding without");
    }
```

- [ ] **Step 2: Lines ~554-562 — transaction rollback (Best-Effort — ALREADY HANDLED)**

This catch block re-throws `txErr` — it's already good error handling. The inner rollback catch (line ~558) is legitimate best-effort. Add minimal logging:

Find:
```typescript
        } catch {
          /* rollback best-effort */
        }
```

Replace with:
```typescript
        } catch (rollbackErr) {
          log.warn({ err: rollbackErr, taskId, operation: "transaction_rollback" }, "rollback best-effort failed");
        }
```

- [ ] **Step 3: Line ~761 — QA flag JSON parse (JSON-Parse Fallback → State-Check)**

Find:
```typescript
    } catch {
      return false; // Can't read/parse flag output -> no failures
    }
```

This is a state check — can't read means no failures. Keep as debug:

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "parse_qa_flags" }, "cannot read/parse QA flag output — treating as no failures");
      return false;
    }
```

- [ ] **Step 4: Line ~847 — fan-out count parse (JSON-Parse Fallback)**

Find:
```typescript
    } catch {
      return 1;
    }
```

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "resolve_fan_out_count" }, "cannot resolve fan-out count — defaulting to 1");
      return 1;
    }
```

- [ ] **Step 5: Line ~913 — subtask description JSON parse (JSON-Parse Fallback)**

Find:
```typescript
    } catch {
      return {};
    }
```

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "parse_subtask_input" }, "malformed subtask description JSON — using empty input");
      return {};
    }
```

- [ ] **Step 6: Line ~949 — connector input file read (Best-Effort)**

Find:
```typescript
            } catch {
              // File might not exist or be a glob — pass the path reference
              connectorInput[input.name] = resolvedPath;
            }
```

Replace with:
```typescript
            } catch (err) {
              // File might not exist or be a glob — pass the path reference
              log.debug({ err, taskId, phaseId, operation: "read_connector_input", path: resolvedPath }, "cannot read connector input file — using path reference");
              connectorInput[input.name] = resolvedPath;
            }
```

- [ ] **Step 7: Lines ~988 — connector phase execution error (ALREADY LOGGED)**

This block already updates the subtask status and returns an error object. It has meaningful error handling. Just ensure `err` is logged:

Find the catch block around line 988. If it looks like:
```typescript
    } catch (err) {
      // Reset subtask on exception
      db.run(
```

Check if there's a log call. If not, add after the db.run:
```typescript
      log.warn({ err, taskId, phaseId, operation: "execute_connector_phase" }, "connector phase execution failed");
```

- [ ] **Step 8: Line ~1078 — node input JSON parse (JSON-Parse Fallback)**

Find:
```typescript
            } catch {
              inputs[input.name] = content;
            }
```

Replace with:
```typescript
            } catch (err) {
              log.debug({ err, taskId, phaseId, operation: "parse_node_input_json" }, "cannot parse node input as JSON — using raw content");
              inputs[input.name] = content;
            }
```

- [ ] **Step 9: Line ~1149 — notification best-effort (Best-Effort)**

Find:
```typescript
        } catch {
          // best-effort — don't block the workflow if notification fails
        }
```

Replace with:
```typescript
        } catch (err) {
          log.warn({ err, taskId, phaseId, operation: "notify_phase_approval" }, "best-effort notification failed");
        }
```

- [ ] **Step 10: Lines ~1164 — node type execution error (ALREADY HANDLED)**

Similar to step 7 — already has error handling with subtask reset. Add logging if missing:

```typescript
      log.warn({ err, taskId, phaseId, operation: "execute_node_type" }, "node type execution failed");
```

- [ ] **Step 11: Line ~1207 — realpath check (State-Check)**

Find:
```typescript
      } catch {
        // File does not exist — let import() handle the error below
      }
```

This is a legitimate state check — keep as-is with no change. The comment is clear.

- [ ] **Step 12: Line ~1214 — hook execution error (ALREADY HANDLED)**

This already returns `{ ok: false, message: ... }`. No change needed.

- [ ] **Step 13: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass (no control flow changes)

```bash
git add server/modules/workflow/orchestration/graph-runner.ts
git commit -m "fix: add structured logging to silent catch blocks in graph-runner"
```

---

### Task 2: Audit execution-run.ts

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts`

Check if file has a logger. If not, add at the top after imports:
```typescript
import { logger } from "../../../../observability/logger.ts";
const log = logger.child({ module: "execution-run" });
```

3 catch blocks to audit:

- [ ] **Step 1: Line ~648 — workflow meta JSON parse (JSON-Parse Fallback)**

Find:
```typescript
    } catch {
      /* best-effort */
    }
```

Replace with:
```typescript
    } catch (err) {
      log.warn({ err, taskId: id, field: "workflow_meta_json", operation: "parse_workflow_meta" }, "malformed workflow_meta_json, using fallback");
    }
```

- [ ] **Step 2: Lines ~656, ~697 — seedSubtasks and dispatchAutoPhases (ALREADY LOGGED)**

Both already have `appendTaskLog(id, "error", ...)`. No changes needed.

- [ ] **Step 3: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/routes/core/tasks/execution-run.ts
git commit -m "fix: add structured logging to silent catch blocks in execution-run"
```

---

### Task 3: Audit run-complete-handler.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-handler.ts`

Check if file has a logger. If not, add one.

4 catch blocks to audit:

- [ ] **Step 1: Line ~164 — runTask re-run (ALREADY LOGGED)**

Already has `appendTaskLog`. No change needed.

- [ ] **Step 2: Line ~251 — read log file from disk (Best-Effort)**

Find:
```typescript
    } catch {
      /* ignore */
    }
```

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "read_task_log_file" }, "cannot read task log file — skipping exit code extraction");
    }
```

- [ ] **Step 3: Line ~315 — pack registry lookup (State-Check)**

Find:
```typescript
    } catch {
      /* pack not in registry — fall through to legacy handlers */
    }
```

This is a state check — pack doesn't exist is expected. Keep as debug:

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "get_pack_from_registry", packKey: task.workflow_pack_key }, "pack not in registry — using legacy handlers");
    }
```

- [ ] **Step 4: Line ~474 — autonomous scheduler tick (Best-Effort)**

Find:
```typescript
    } catch {
      /* scheduler tick is best-effort */
    }
```

Replace with:
```typescript
    } catch (err) {
      log.warn({ err, taskId, operation: "autonomous_scheduler_tick" }, "scheduler tick failed");
    }
```

- [ ] **Step 5: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/workflow/orchestration/run-complete-handler.ts
git commit -m "fix: add structured logging to silent catch blocks in run-complete-handler"
```

---

### Task 4: Audit run-complete-failure.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-failure.ts`

1 catch block:

- [ ] **Step 1: Line ~252 — read error log file (Best-Effort)**

Find:
```typescript
    } catch {
      /* ignore */
    }
```

Replace with:
```typescript
    } catch (err) {
      log.debug({ err, taskId, operation: "read_error_log" }, "cannot read error log file");
    }
```

Ensure `log` is available. If the file doesn't have a logger, add the import.

- [ ] **Step 2: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/workflow/orchestration/run-complete-failure.ts
git commit -m "fix: add structured logging to silent catch in run-complete-failure"
```

---

### Task 5: Audit planned-approval.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/planned-approval.ts`

2 catch blocks:

- [ ] **Step 1: Line ~73 — LLM JSON response parse (JSON-Parse Fallback)**

Find the catch block that returns null on parse failure:
```typescript
    } catch {
      return null;
    }
```

Replace with:
```typescript
    } catch (err) {
      log.warn({ err, operation: "parse_followup_decision", rawLength: raw?.length }, "cannot parse LLM follow-up decision JSON");
      return null;
    }
```

Ensure `log` is available. If the file doesn't have a logger, add:
```typescript
import { logger } from "../../../observability/logger.ts";
const log = logger.child({ module: "planned-approval" });
```

- [ ] **Step 2: Lines ~337-362 — meeting lifecycle error (ALREADY LOGGED)**

Already has `appendTaskLog`, `notifyCeo`, and cleanup logic. No change needed.

- [ ] **Step 3: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/workflow/orchestration/planned-approval.ts
git commit -m "fix: add structured logging to silent catch in planned-approval"
```

---

### Task 6: Audit ceo-followup-router.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/ceo-followup-router.ts`

2 catch blocks:

- [ ] **Step 1: Line ~73 — LLM JSON response parse (JSON-Parse Fallback)**

Find:
```typescript
    } catch {
      return null;
    }
```

Replace with:
```typescript
    } catch (err) {
      log.warn({ err, operation: "parse_ceo_routing_decision", rawLength: raw?.length }, "cannot parse CEO routing decision JSON");
      return null;
    }
```

Ensure `log` is available. If the file doesn't have a logger, add:
```typescript
import { logger } from "../../../observability/logger.ts";
const log = logger.child({ module: "ceo-followup-router" });
```

- [ ] **Step 2: Lines ~278-282 — full routing operation error (ALREADY LOGGED)**

Already has `appendTaskLog` and `log.warn`. No change needed.

- [ ] **Step 3: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/workflow/orchestration/ceo-followup-router.ts
git commit -m "fix: add structured logging to silent catch in ceo-followup-router"
```

---

### Task 7: Audit review-finalize-tools.ts

**Files:**
- Modify: `server/modules/workflow/orchestration/review-finalize-tools.ts`

6 catch blocks:

- [ ] **Step 1: Lines ~409, ~432 — fs.statSync for video artifact (Best-Effort)**

Find each `catch` block near line 409 and 432:
```typescript
      } catch {
        /* best effort */
      }
```

Replace with (line ~409):
```typescript
      } catch (err) {
        log.debug({ err, taskId, operation: "stat_video_artifact", path: candidate }, "cannot stat video artifact candidate");
      }
```

Replace with (line ~432):
```typescript
      } catch (err) {
        log.debug({ err, taskId, operation: "stat_discovered_artifact", path: discovered }, "cannot stat discovered artifact");
      }
```

- [ ] **Step 2: Lines ~492, ~510 — DB query for remotion evidence (Best-Effort)**

Find each catch block near lines 492 and 510:
```typescript
      } catch {
        /* best effort */
      }
```

Replace with (line ~492):
```typescript
      } catch (err) {
        log.debug({ err, taskId, operation: "query_delegated_render_tasks" }, "cannot query delegated render task IDs");
      }
```

Replace with (line ~510):
```typescript
      } catch (err) {
        log.debug({ err, taskId, operation: "query_child_task_rows" }, "cannot query child task rows for remotion evidence");
      }
```

- [ ] **Step 3: Line ~310 — HTTP POST re-run trigger (Best-Effort)**

Find:
```typescript
      } catch {
        /* best-effort */
      }
```

Replace with:
```typescript
      } catch (err) {
        log.warn({ err, taskId, operation: "trigger_task_rerun" }, "best-effort task re-run trigger failed");
      }
```

- [ ] **Step 4: Line ~657 — refreshCliUsageData Promise.catch (ALREADY LOGGED)**

Already has `.catch((err) => log.warn(...))`. No change needed.

- [ ] **Step 5: Ensure logger exists**

If the file doesn't have a logger child, add at the top after imports:
```typescript
import { logger } from "../../../observability/logger.ts";
const log = logger.child({ module: "review-finalize" });
```

- [ ] **Step 6: Run tests and commit**

Run: `pnpm test:api`
Expected: All tests pass

```bash
git add server/modules/workflow/orchestration/review-finalize-tools.ts
git commit -m "fix: add structured logging to silent catch blocks in review-finalize-tools"
```

---

### Task 8: Full Verification

- [ ] **Step 1: Run full test suite**

Run: `pnpm test:api`
Expected: All tests pass

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No new type errors

- [ ] **Step 3: Run linter on modified files**

Run: `pnpm lint`
Expected: No new errors from our changes

- [ ] **Step 4: Verify catch audit coverage**

Run: `grep -c "catch {" server/modules/workflow/orchestration/graph-runner.ts server/modules/routes/core/tasks/execution-run.ts server/modules/workflow/orchestration/run-complete-handler.ts server/modules/workflow/orchestration/run-complete-failure.ts server/modules/workflow/orchestration/planned-approval.ts server/modules/workflow/orchestration/ceo-followup-router.ts server/modules/workflow/orchestration/review-finalize-tools.ts`

Expected: Most `catch {` (bare catch without parameter) should now be `catch (err) {` with logging. Remaining bare catches should be only the ones explicitly marked as "no change needed" in this plan.

- [ ] **Step 5: Commit if any formatting fixes needed**

```bash
pnpm format -- server/modules/workflow/orchestration/ server/modules/routes/core/tasks/
git add -A
git commit -m "style: format audited files"
```
