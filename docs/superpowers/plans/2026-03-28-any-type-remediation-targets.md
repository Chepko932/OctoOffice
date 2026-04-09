# Any-Type Remediation Targets — Prioritized Audit

> **Context:** Phase 1 cleanup (`2026-03-17-any-type-cleanup-phase1.md`) addressed ~100 `(body as any)` casts and `catch (err: any)` patterns. This document covers the **remaining 981 `no-explicit-any` warnings** across 128 files as of 2026-03-28, ranked and tiered for systematic follow-up.

---

## Summary

| Metric | Value |
|--------|-------|
| Total `any` instances | 981 |
| Files affected | 128 |
| Skipped (auto-generated / intentionally dynamic) | 356 across 2 files |
| Actionable instances | ~625 across 126 files |

---

## Full Ranked List (all files)

| Rank | Count | File | Tier |
|------|-------|------|------|
| 1 | 203 | `server/types/runtime-context.ts` | **SKIP** — dynamic module system |
| 2 | 153 | `server/types/runtime-context-auto-augmented.ts` | **SKIP** — auto-generated |
| 3 | 62 | `server/modules/workflow/orchestration/planned-approval.ts` | Tier 1 |
| 4 | 47 | `server/test/routes/collab/task-delegation.test.ts` | Tier 3 |
| 5 | 19 | `server/modules/workflow/core.ts` | Tier 1 |
| 6 | 19 | `server/modules/workflow/orchestration.ts` | Tier 1 |
| 7 | 18 | `server/modules/routes/core/tasks/execution-control.test.ts` | Tier 3 |
| 8 | 16 | `server/test/routes/core/tasks/execution-run.test.ts` | Tier 3 |
| 9 | 16 | `server/test/workflow/orchestration/server-allocation.test.ts` | Tier 3 |
| 10 | 13 | `server/modules/routes/core/tasks/execution-run.ts` | Tier 1 |
| 11 | 13 | `server/modules/routes/ops/terminal/progress-hints.ts` | Tier 1 |
| 12 | 12 | `server/modules/routes/security.new-routes-auth.test.ts` | Tier 3 |
| 13 | 11 | `server/modules/routes/core/departments.ts` | Tier 1 |
| 14 | 11 | `server/modules/routes/core/tasks/execution-control.ts` | Tier 1 |
| 15 | 10 | `server/modules/workflow/orchestration/execution-start-task.ts` | Tier 1 |
| 16 | 10 | `server/modules/workflow/orchestration/meetings/review-consensus.ts` | Tier 1 |
| 17 | 10 | `server/observability/__tests__/request-trace-middleware.test.ts` | Tier 3 |
| 18 | 9 | `server/modules/workflow/agents.ts` | Tier 1 |
| 19 | 8 | `server/modules/routes/core/agents/crud.seed-filter.test.ts` | Tier 3 |
| 20 | 8 | `server/modules/routes/core/github-routes.ts` | Tier 1 |
| 21 | 8 | `server/modules/workflow/agents/subtask-routing.ts` | Tier 1 |
| 22 | 8 | `server/modules/workflow/orchestration/run-complete-handler.ts` | Tier 1 |
| 23 | 8 | `server/observability/__tests__/retention.test.ts` | Tier 3 |
| 24 | 8 | `server/observability/otlp-exporter.ts` | Tier 2 |
| 25 | 8 | `server/test/workflow/orchestration/graph-runner-hooks.test.ts` | Tier 3 |
| 26 | 7 | `server/modules/workflow/core/one-shot-runner.ts` | Tier 1 |
| 27 | 7 | `server/observability/__tests__/metrics.test.ts` | Tier 3 |
| 28 | 6 | `server/modules/deferred-runtime.ts` | Tier 2 |
| 29 | 6 | `server/modules/lifecycle/ceo-orchestrator.ts` | Tier 2 |
| 30 | 6 | `server/modules/routes/collab/subtask-delegation-batch.ts` | Tier 1 |
| 31 | 6 | `server/modules/routes/core.ts` | Tier 1 |
| 32 | 6 | `server/modules/routes/ops/messages/decision-inbox/project-review-reply.test.ts` | Tier 3 |
| 33 | 6 | `server/modules/routes/ops/servers.ts` | Tier 1 |
| 34 | 6 | `server/modules/routes/ops/settings-stats.seed-init.test.ts` | Tier 3 |
| 35 | 6 | `server/modules/workflow/agents/subtask-seeding.ts` | Tier 1 |
| 36 | 6 | `server/modules/workflow/orchestration/cross-agent-task-routing.test.ts` | Tier 3 |
| 37 | 6 | `server/modules/workflow/orchestration/report-workflow-tools.ts` | Tier 1 |
| 38 | 6 | `server/modules/workflow/orchestration/run-complete-failure.ts` | Tier 1 |
| 39 | 6 | `server/test/routes/core/agents-crud.test.ts` | Tier 3 |
| 40 | 5 | `server/modules/routes/core/tasks/crud.workflow-pack-filter.test.ts` | Tier 3 |
| 41 | 5 | `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts` | Tier 1 |
| 42 | 5 | `server/observability/__tests__/tracer.test.ts` | Tier 3 |
| 43 | 5 | `server/test/workflow/core/worktree/merge.test.ts` | Tier 3 |
| 44 | 4 | `server/modules/routes/collab/coordination/cross-dept-cooperation.ts` | Tier 1 |
| 45 | 4 | `server/modules/routes/docs/routes.ts` | Tier 1 |
| 46 | 4 | `server/modules/routes/ops/models-routes.ts` | Tier 1 |
| 47 | 4 | `server/modules/workflow/agents/providers/oauth-tools.ts` | Tier 1 |
| 48 | 4 | `server/modules/workflow/core/worktree/merge.ts` | Tier 1 |
| 49 | 4 | `server/modules/workflow/orchestration/meetings/review-consensus-outcome.ts` | Tier 1 |
| 50 | 4 | `server/modules/workflow/orchestration/review-finalize-tools.video-gate.test.ts` | Tier 3 |
| 51 | 4 | `server/observability/__tests__/otlp-exporter.test.ts` | Tier 3 |
| 52 | 4 | `src/components/agent-manager/DepartmentFormModal.tsx` | Tier 2 |
| 53 | 3 | `server/modules/lifecycle.ts` | Tier 2 |
| 54 | 3 | `server/modules/routes/collab.ts` | Tier 1 |
| 55 | 3 | `server/modules/routes/collab/task-delegation.ts` | Tier 1 |
| 56 | 3 | `server/modules/routes/docs/provider-service.ts` | Tier 1 |
| 57 | 3 | `server/modules/routes/docs/task-docs-sync.ts` | Tier 1 |
| 58 | 3 | `server/modules/routes/ops/messages/decision-inbox-routes.bridge.test.ts` | Tier 3 |
| 59 | 3 | `server/modules/workflow/core/project-context-tools.ts` | Tier 1 |
| 60 | 3 | `server/modules/workflow/orchestration/cross-agent-task-routing.ts` | Tier 1 |
| 61 | 3 | `server/modules/workflow/orchestration/meetings/leader-selection.ts` | Tier 1 |
| 62 | 3 | `server/modules/workflow/orchestration/meetings/minutes.ts` | Tier 1 |
| 63 | 3 | `server/modules/workflow/orchestration/pack-artifact-collector.test.ts` | Tier 3 |
| 64 | 3 | `server/modules/workflow/orchestration/session-review-tools.ts` | Tier 1 |
| 65 | 3 | `server/test/workflow/agents/cli-runtime.test.ts` | Tier 3 |
| 66 | 3 | `src/components/settings/GatewaySettingsTab.characterization.test.tsx` | Tier 3 |
| 67 | 2 | `server/gateway/client.ts` | Tier 2 |
| 68 | 2 | `server/modules/bootstrap/schema/oauth-runtime.ts` | Tier 2 |
| 69 | 2 | `server/modules/routes/collab/coordination/report-routing.ts` | Tier 1 |
| 70 | 2 | `server/modules/routes/collab/direct-chat-task-flow.pack-inference.test.ts` | Tier 3 |
| 71 | 2 | `server/modules/routes/collab/subtask-delegation-prompt.ts` | Tier 1 |
| 72 | 2 | `server/modules/routes/collab/subtask-delegation.ts` | Tier 1 |
| 73 | 2 | `server/modules/routes/core/agents/crud.ts` | Tier 1 |
| 74 | 2 | `server/modules/routes/core/agents/process-inspector.ts` | Tier 1 |
| 75 | 2 | `server/modules/routes/core/agents/spawn.ts` | Tier 1 |
| 76 | 2 | `server/modules/routes/ops/messages/decision-inbox-routes.ts` | Tier 1 |
| 77 | 2 | `server/modules/routes/ops/messages/decision-inbox/yolo-mode.test.ts` | Tier 3 |
| 78 | 2 | `server/modules/routes/ops/messages/directives-inbox-routes.ts` | Tier 1 |
| 79 | 2 | `server/modules/routes/ops/server-ssh.ts` | Tier 1 |
| 80 | 2 | `server/modules/routes/ops/terminal/pretty-stream-json.ts` | Tier 1 |
| 81 | 2 | `server/modules/workflow/agents/cli-runtime.ts` | Tier 1 |
| 82 | 2 | `server/modules/workflow/agents/providers.ts` | Tier 1 |
| 83 | 2 | `server/modules/workflow/agents/providers/api-provider-tools.ts` | Tier 1 |
| 84 | 2 | `server/modules/workflow/agents/providers/stream-tools.ts` | Tier 1 |
| 85 | 2 | `server/modules/workflow/core/conversation-context-tools.ts` | Tier 1 |
| 86 | 2 | `server/modules/workflow/core/video-skill-bootstrap.ts` | Tier 1 |
| 87 | 2 | `server/modules/workflow/orchestration/meetings.ts` | Tier 1 |
| 88 | 2 | `server/modules/workflow/orchestration/review-finalize-tools.ts` | Tier 1 |
| 89 | 2 | `server/modules/workflow/orchestration/server-allocation.ts` | Tier 1 |
| 90 | 2 | `server/observability/request-trace-middleware.ts` | Tier 2 |
| 91 | 2 | `server/observability/retention.ts` | Tier 2 |
| 92 | 2 | `server/test/workflow/agents/cli-runtime-shell-injection.test.ts` | Tier 3 |
| 93 | 2 | `server/test/workflow/orchestration/run-complete-handler.test.ts` | Tier 3 |
| 94 | 1 | `server/modules/lifecycle/autonomous-scheduler.ts` | Tier 2 |
| 95 | 1 | `server/modules/routes/collab/coordination.ts` | Tier 1 |
| 96 | 1 | `server/modules/routes/collab/coordination/cross-dept-subtasks.ts` | Tier 1 |
| 97 | 1 | `server/modules/routes/collab/direct-chat-task-flow.ts` | Tier 1 |
| 98 | 1 | `server/modules/routes/collab/language-policy.ts` | Tier 1 |
| 99 | 1 | `server/modules/routes/core/projects.ts` | Tier 1 |
| 100 | 1 | `server/modules/routes/core/tasks/crud.ts` | Tier 1 |
| 101 | 1 | `server/modules/routes/core/tasks/phase-approval.ts` | Tier 1 |
| 102 | 1 | `server/modules/routes/core/update-auto/register.ts` | Tier 1 |
| 103 | 1 | `server/modules/routes/ops/mcp-servers.ts` | Tier 1 |
| 104 | 1 | `server/modules/routes/ops/messages/decision-inbox/project-review-planning.ts` | Tier 1 |
| 105 | 1 | `server/modules/routes/ops/messages/decision-inbox/types.ts` | Tier 1 |
| 106 | 1 | `server/modules/routes/ops/operations.ts` | Tier 1 |
| 107 | 1 | `server/modules/routes/ops/task-reports/helpers.test.ts` | Tier 3 |
| 108 | 1 | `server/modules/workflow/agents/providers/http-agent-tools.ts` | Tier 1 |
| 109 | 1 | `server/modules/workflow/agents/providers/process-tools.ts` | Tier 1 |
| 110 | 1 | `server/modules/workflow/agents/providers/usage-cli-tools.ts` | Tier 1 |
| 111 | 1 | `server/modules/workflow/core/worktree/lifecycle.test.ts` | Tier 3 |
| 112 | 1 | `server/modules/workflow/orchestration/meetings/presence.ts` | Tier 1 |
| 113 | 1 | `server/modules/workflow/orchestration/planning-archive-tools.ts` | Tier 1 |
| 114 | 1 | `server/modules/workflow/orchestration/progress-notify-tools.ts` | Tier 1 |
| 115 | 1 | `server/modules/workflow/orchestration/run-complete-success.ts` | Tier 1 |
| 116 | 1 | `server/modules/workflow/orchestration/video-render-delegation-state.ts` | Tier 1 |
| 117 | 1 | `server/modules/workflow/packs/video-artifact.test.ts` | Tier 3 |
| 118 | 1 | `server/server-main.ts` | Tier 2 |
| 119 | 1 | `server/test/ci/db-settings-model.core.test.ts` | Tier 3 |
| 120 | 1 | `server/test/connectors/comfyui-path-traversal.test.ts` | Tier 3 |
| 121 | 1 | `server/test/connectors/mcp-manager.test.ts` | Tier 3 |
| 122 | 1 | `server/test/lifecycle/autonomous-scheduler.test.ts` | Tier 3 |
| 123 | 1 | `server/test/routes/ops/server-ssh-loopback.test.ts` | Tier 3 |
| 124 | 1 | `server/test/workflow/agents/subtask-routing.test.ts` | Tier 3 |
| 125 | 1 | `server/test/workflow/orchestration/execution-start-task.test.ts` | Tier 3 |
| 126 | 1 | `server/test/workflow/orchestration/review-finalize-tools.test.ts` | Tier 3 |
| 127 | 1 | `server/test/workflow/orchestration/run-complete-video-robustness.test.ts` | Tier 3 |
| 128 | 1 | `src/components/skills-library/SkillsHeader.core.test.tsx` | Tier 3 |

---

## Tier Classification

### SKIP — Do Not Remediate

These files use `any` intentionally as part of the dynamic module system or are auto-generated. Fixing them would require an architectural overhaul beyond the scope of a type-safety audit.

| File | Instances | Reason |
|------|-----------|--------|
| `server/types/runtime-context.ts` | 203 | Deferred-proxy pattern: functions are dynamically registered at runtime; typed only by `runtime-context-auto-augmented.ts` |
| `server/types/runtime-context-auto-augmented.ts` | 153 | Auto-generated from registered functions; regenerated on each server start |

**Total skipped: 356 instances**

---

### Tier 1 — Fix First (Route Handlers, Agent Orchestration)

**Why:** These files handle user input, build agent prompts, and drive task execution. `any` here creates real risk of runtime crashes and makes refactoring unsafe.

**Total Tier 1 instances: ~435 across ~70 files**

#### Tier 1A — Orchestration `deps` Bags (highest value)

The biggest concentrations in Tier 1 are `deps` context objects passed through the orchestration pipeline. These inject runtime functions into workflow modules via a `deps: { db: any; someFunc: (...args: any[]) => any; ... }` pattern — a consequence of the deferred-runtime architecture.

| File | Count | Primary Pattern |
|------|-------|----------------|
| `server/modules/workflow/orchestration/planned-approval.ts` | 62 | `deps` interface with `db: any` + 20+ `(...args: any[]) => any` function signatures |
| `server/modules/workflow/core.ts` | 19 | Deferred proxy forwarding: `const fn = (...args: any[]) => __ctx.fn(...args)` |
| `server/modules/workflow/orchestration.ts` | 19 | Same deferred-proxy pattern |
| `server/modules/workflow/orchestration/execution-start-task.ts` | 10 | `deps` bag |
| `server/modules/workflow/orchestration/meetings/review-consensus.ts` | 10 | `deps` bag |
| `server/modules/workflow/agents.ts` | 9 | `deps` bag |
| `server/modules/workflow/agents/subtask-routing.ts` | 8 | `deps` bag |
| `server/modules/workflow/orchestration/run-complete-handler.ts` | 8 | `deps` bag |
| `server/modules/workflow/core/one-shot-runner.ts` | 7 | `deps` bag |
| `server/modules/workflow/orchestration/run-complete-failure.ts` | 6 | `deps` bag |
| `server/modules/workflow/agents/subtask-seeding.ts` | 6 | `deps` bag |
| `server/modules/workflow/orchestration/report-workflow-tools.ts` | 6 | `deps` bag |
| `server/modules/workflow/orchestration/run-complete-dept-pipeline.ts` | 5 | `deps` bag |

**Suggested approach:** Define a typed `OrchestratorDeps` interface in `server/modules/workflow/orchestration/types.ts` using the actual function signatures from `runtime-context.ts`. Each `deps` bag should reference this interface rather than declaring inline `any` types. The `db` field should be typed as `BetterSqlite3.Database` (already used elsewhere in the codebase).

#### Tier 1B — Route Handlers (direct user-input risk)

These handle API requests and often use `db as any` casts (the DB is typed via RuntimeContext, which isn't available at the route level without the deferred-proxy system).

| File | Count | Primary Pattern |
|------|-------|----------------|
| `server/modules/routes/core/tasks/execution-run.ts` | 13 | `db as any` passed to orchestration helpers; `input: any` in progress-hints parser |
| `server/modules/routes/core/departments.ts` | 11 | `db as any` in query helpers |
| `server/modules/routes/core/tasks/execution-control.ts` | 11 | `res: any`, `req as any` for CSRF/session helpers |
| `server/modules/routes/ops/servers.ts` | 6 | `db as any` |
| `server/modules/routes/collab/subtask-delegation-batch.ts` | 6 | Mixed: inline type declarations + `db as any` |
| `server/modules/routes/core.ts` | 6 | `db as any` in query row access |
| `server/modules/routes/core/github-routes.ts` | 8 | Request/response body types |
| `server/modules/routes/ops/terminal/progress-hints.ts` | 13 | JSON parse output typed as `any`; `input: any` parameters |

**Suggested approach:**
- For `db as any`: type the DB parameter explicitly where passed as an argument — use `BetterSqlite3.Database` for raw SQL calls, or extract typed query helpers.
- For `req as any` / `res: any`: define typed `RequestWithSession` and `TypedResponse` helpers (Express generic types).
- For JSON parse results (`input: any`): use Zod schemas to narrow the type at the parse site, consistent with the Phase 1 approach.

#### Tier 1C — Remaining collab/ and ops/ routes

Lower count but direct user/agent-facing paths:

| File | Count | Pattern |
|------|-------|---------|
| `server/modules/routes/collab/coordination/cross-dept-cooperation.ts` | 4 | Mixed |
| `server/modules/routes/docs/routes.ts` | 4 | DB row types |
| `server/modules/routes/ops/models-routes.ts` | 4 | Response body |
| `server/modules/routes/collab/task-delegation.ts` | 3 | `db as any` |
| `server/modules/routes/docs/provider-service.ts` | 3 | Return types |
| `server/modules/routes/docs/task-docs-sync.ts` | 3 | DB rows |
| `server/modules/routes/collab.ts` | 3 | Mixed |
| `server/modules/workflow/agents/providers/oauth-tools.ts` | 4 | API response parsing |
| `server/modules/workflow/core/worktree/merge.ts` | 4 | Subprocess output |

---

### Tier 2 — Fix Second (Gateway, Lifecycle, Observability, Frontend)

**Why:** These are infrastructure-layer files. Less user-input risk than route handlers, but still production code that benefits from proper types.

**Total Tier 2 instances: ~45 across ~12 files**

| File | Count | Pattern | Suggested Approach |
|------|-------|---------|-------------------|
| `server/modules/lifecycle/ceo-orchestrator.ts` | 6 | Task/agent object access without DB row types | Define `AgentRow` / `TaskRow` interfaces from DB schema |
| `server/modules/deferred-runtime.ts` | 6 | Proxy forwarding `(...args: any[]) => any` | Constrained generics or an explicit union of known function signatures |
| `server/modules/lifecycle.ts` | 3 | Mixed: event emitter args, agent object access | Type event payloads with discriminated unions |
| `server/observability/otlp-exporter.ts` | 8 | OTLP JSON payload construction | Use the OTLP protobuf types or define minimal local interfaces |
| `server/observability/request-trace-middleware.ts` | 2 | `req` extension for trace context | Extend `express.Request` in a `.d.ts` augmentation |
| `server/observability/retention.ts` | 2 | DB row access | Typed row interfaces |
| `server/gateway/client.ts` | 2 | Lines 997–998: dynamic response parsing | Narrow with a Zod schema for the expected gateway response shape |
| `server/modules/bootstrap/schema/oauth-runtime.ts` | 2 | Lines 121, 171: dynamic property access on parsed JSON | Zod parse at the entry point |
| `server/modules/lifecycle/autonomous-scheduler.ts` | 1 | Cron job callback arg | Type the scheduler callback signature |
| `server/server-main.ts` | 1 | Single `app.use` middleware cast | Use Express type overload |
| `src/components/agent-manager/DepartmentFormModal.tsx` | 4 | Form state / API response | Add Zod schema for the department form payload |

---

### Tier 3 — Test Files (lowest priority)

**Why:** Test `any` rarely causes production bugs. Fix opportunistically when touching the file for other reasons, or in a dedicated "test hygiene" pass.

**Total Tier 3 instances: ~145 across ~44 files**

Common patterns:
- Mock return values typed as `any` — replace with `vi.mocked()` typed returns or explicit partial types
- `as any` to bypass strict type checks in test setup — use `satisfies` or partial casts instead
- `catch (err: any)` in test utilities — replace with `unknown` + type guard (already covered in Phase 1 for production code)

Top files by count:

| File | Count |
|------|-------|
| `server/test/routes/collab/task-delegation.test.ts` | 47 |
| `server/modules/routes/core/tasks/execution-control.test.ts` | 18 |
| `server/test/routes/core/tasks/execution-run.test.ts` | 16 |
| `server/test/workflow/orchestration/server-allocation.test.ts` | 16 |
| `server/modules/routes/security.new-routes-auth.test.ts` | 12 |
| `server/observability/__tests__/request-trace-middleware.test.ts` | 10 |
| `server/modules/routes/core/agents/crud.seed-filter.test.ts` | 8 |
| `server/observability/__tests__/retention.test.ts` | 8 |
| `server/test/workflow/orchestration/graph-runner-hooks.test.ts` | 8 |
| `server/observability/__tests__/metrics.test.ts` | 7 |

---

## Recommended Fix Order

### Phase 2A — Typed DB row interfaces (unblocks everything else)

Create `server/db/row-types.ts` with typed interfaces for the most-queried tables:

```ts
export interface AgentRow { id: number; name: string; role: string; provider: string; dept_id: number; ... }
export interface TaskRow { id: number; status: string; dept_id: number; pack_key: string | null; ... }
export interface SubtaskRow { id: number; task_id: number; status: string; agent_id: number | null; ... }
export interface DepartmentRow { id: number; name: string; team_leader_id: number | null; ... }
```

This eliminates the `(db as any).prepare(...)` pattern in routes and the `row: any` access in lifecycle code. Expected to resolve ~40–50 `any` instances across 10+ files.

### Phase 2B — OrchestratorDeps typed interface

Define `OrchestratorDeps` covering the `deps` bags used across orchestration files (Tier 1A). This is the highest-leverage single change — resolves ~130 instances concentrated in the orchestration pipeline.

### Phase 2C — Route-level fixes (Tier 1B/1C)

Address remaining route handler `any` with Zod schemas for request bodies and typed Express request extensions. Consistent with Phase 1 approach — can be done file-by-file.

### Phase 2D — Observability and gateway (Tier 2)

Small, isolated fixes. The OTLP exporter is the largest item (8 instances) but is self-contained.

### Phase 2E — Test hygiene (Tier 3)

Opportunistic, no fixed timeline.

---

## Effort Estimates

| Phase | Scope | Est. Instances Fixed | Est. Effort |
|-------|-------|---------------------|-------------|
| 2A | DB row types | ~50 | 2–3 hours |
| 2B | OrchestratorDeps | ~130 | 4–6 hours |
| 2C | Route handlers (Tier 1B/1C) | ~130 | 4–6 hours |
| 2D | Observability + gateway (Tier 2) | ~45 | 2–3 hours |
| 2E | Test files (Tier 3) | ~145 | 3–5 hours |
| **Total** | | **~500** | **~15–23 hours** |

Remaining ~125 instances (in deferred-runtime, the `core.ts`/`orchestration.ts` proxy forwarders) require architectural work on the deferred-proxy system and are deferred to Phase 3.
