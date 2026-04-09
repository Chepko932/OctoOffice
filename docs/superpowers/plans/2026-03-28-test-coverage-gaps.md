# Test Coverage Gap Report — 2026-03-28

## Summary Statistics

### Frontend (`src/`)

| Metric | Value |
|--------|-------|
| Source files | 192 |
| Files with tests | ~17 (9%) |
| Files without tests | ~175 (91%) |
| Test files | 23 |
| Hook files | 23 |
| Hooks with tests | 5 (22%) |
| Test suite result | 86/86 passing |

### Backend (`server/`)

| Metric | Value |
|--------|-------|
| Source files | 253 |
| Route files | 110 |
| Routes with tests | 28 (25%) |
| Routes without tests | 82 (75%) |
| Adapter files | 7 (excl. interface/registry) |
| Adapters with tests | 6 (86%) — `opencode` untested |
| Connector directories | 3 |
| Connectors with tests | 2 (comfyui, mcp) — `web-search` untested |
| Test suite result | 1351/1363 passing (12 failures — pre-existing) |

### Test Failures (Pre-existing, Not Introduced Here)
- `review-finalize-tools.test.ts`: TypeError reading `.cnt` from undefined (DB mock issue)
- `worktree/merge.test.ts`: Assertion mismatch — test expects old merge call signature, implementation now checks current branch first

---

## Top 20 Untested Files Ranked by Risk

### CRITICAL — Security Surface / External APIs / Auth

| Rank | File | Lines | Why Critical | Recommended Test Type |
|------|------|-------|-------------|----------------------|
| 1 | `server/modules/routes/ops/oauth/routes.ts` | 438 | OAuth token storage, credential exchange, token refresh — all user auth flows | Integration + Security |
| 2 | `server/modules/routes/core/github-routes.ts` | 397 | GitHub OAuth callback, repo import, org-level permissions | Integration + Security |
| 3 | `server/modules/routes/ops/messages/decision-inbox/messenger-bridge.ts` | 518 | Bridges Discord/Telegram input to agent decisions — external input handling | Unit + Integration |
| 4 | `server/modules/routes/ops/skills/learn-core.ts` | 506 | Executes skill learning via CLI providers — external process spawning with user input | Unit + Integration |
| 5 | `server/modules/routes/core/agents/process-inspector.ts` | 421 | Inspects live agent processes — exposes system process info | Unit + Security |

### HIGH — Large Files with Complex Business Logic (>500 lines)

| Rank | File | Lines | Why High Risk | Recommended Test Type |
|------|------|-------|--------------|----------------------|
| 6 | `server/modules/routes/ops/messages/directives-inbox-routes.ts` | 836 | Largest untested route file — CEO directive broadcasting, message dispatch | Integration |
| 7 | `server/modules/routes/collab/subtask-delegation-batch.ts` | 749 | Batch subtask routing — failure here breaks multi-agent workflows silently | Integration |
| 8 | `server/modules/routes/core/projects.ts` | 625 | Core project CRUD — broad surface, used by nearly every workflow | Integration |
| 9 | `server/modules/routes/collab/coordination/cross-dept-cooperation.ts` | 616 | Cross-department task routing — complex stateful coordination logic | Unit + Integration |
| 10 | `server/modules/routes/collab/subtask-delegation.ts` | 615 | Primary subtask delegation path — heavy orchestration logic | Integration |
| 11 | `src/components/settings/ObservabilitySettingsTab.tsx` | 1272 | Largest untested frontend file — OTLP config, sensitive endpoint settings | Unit (React) |
| 12 | `src/components/TerminalPanel.tsx` | 964 | 964-line terminal component — WebSocket integration, output rendering | Unit + E2E |
| 13 | `src/components/RetroOfficeView.tsx` | 860 | Pixi.js office renderer — map parsing, agent positioning, click handling | Unit + E2E |
| 14 | `src/components/AgentManager.tsx` | 705 | Agent CRUD UI — form validation, department binding, provider selection | Unit (React) |
| 15 | `src/components/TaskBoard.tsx` | 629 | Core task board — task state display, filtering, WS sync | Unit + E2E |

### HIGH — Untested Core Workflow Logic

| Rank | File | Lines | Why High Risk | Recommended Test Type |
|------|------|-------|--------------|----------------------|
| 16 | `server/modules/workflow/orchestration/meetings/review-consensus.ts` | 542 | Multi-agent review consensus — correctness bugs invisible without tests | Unit |
| 17 | `server/modules/workflow/orchestration/report-workflow-tools.ts` | 510 | Report generation pipeline tools — used in video/research packs | Unit |
| 18 | `server/modules/routes/collab/direct-chat-project-binding.ts` | 582 | Binds direct-chat messages to projects — session/project confusion risks | Integration |
| 19 | `server/modules/routes/collab/direct-chat-handlers.ts` | 549 | Direct chat message handlers — user-facing chat input processing | Integration |
| 20 | `server/modules/lifecycle.ts` | 631 | Server lifecycle orchestration — startup sequencing, graceful shutdown | Integration |

---

## Notable Untested Hooks (Frontend)

Hooks are higher-value test targets than components because they contain pure logic without JSX.

| File | Lines | Risk Notes |
|------|-------|-----------|
| `src/app/useRealtimeSync.ts` | 522 | Central WS sync — all agent/task state flows through here |
| `src/app/useAppActions.ts` | 498 | All user-triggered app mutations — task creation, agent control |
| `src/components/skills-library/useSkillsLibraryState.ts` | 442 | Skill learning state machine — complex async flow |
| `src/app/useAppLabels.ts` | 305 | Internationalization logic — locale selection, pack-specific labels |
| `src/components/project-manager/useProjectManagerPathTools.ts` | 277 | Path validation and construction — user input safety |
| `src/components/pack-editor/hooks/usePackEditorState.ts` | 232 | Pack editor state — node graph mutations, validation |
| `src/components/project-manager/useProjectSaveHandler.ts` | 222 | Project persistence — save/load with conflict detection |
| `src/components/settings/useApiProvidersState.ts` | 213 | API provider credential management |
| `src/app/useAppBootstrapData.ts` | 189 | Initial data loading — error recovery, retry logic |
| `src/components/taskboard/create-modal/useDraftState.ts` | 166 | Task creation draft — form validation state |

---

## Additional Untested Backend Areas

### Untested Workflow Orchestration Files

| File | Lines |
|------|-------|
| `server/modules/workflow/orchestration/meetings/review-consensus-outcome.ts` | 339 |
| `server/modules/workflow/orchestration/meetings/minutes.ts` | 359 |
| `server/modules/workflow/orchestration/planned-approval.ts` | 369 |
| `server/modules/workflow/orchestration/planning-archive-tools.ts` | 333 |
| `server/modules/workflow/orchestration/pipeline-helpers.ts` | 190 |
| `server/modules/workflow/orchestration/session-review-tools.ts` | 181 |
| `server/modules/workflow/orchestration.ts` (entry) | 563 |

### Untested Bootstrap/Schema Files

| File | Lines | Risk |
|------|-------|------|
| `server/modules/bootstrap/schema/task-schema-migrations.ts` | 1273 | DB migrations — wrong migration = data loss |
| `server/modules/bootstrap/schema/seeds.ts` | 471 | DB seeding — wrong defaults propagate silently |
| `server/modules/bootstrap/schema/base-schema.ts` | 465 | Core table definitions |
| `server/modules/bootstrap/schema/oauth-runtime.ts` | 458 | OAuth credential schema |
| `server/modules/bootstrap/security-audit.ts` | 362 | Security event logging |
| `server/modules/bootstrap/message-idempotency.ts` | 262 | Message dedup logic |

### Untested Frontend API Client Files

| File | Lines | Risk |
|------|-------|------|
| `src/api/organization-projects.ts` | 613 | All org-level project API calls |
| `src/api/workflow-skills-subtasks.ts` | 437 | Skill/subtask API calls |
| `src/api/providers-reports-github.ts` | 412 | GitHub report integration |
| `src/api/messaging-runtime-oauth.ts` | 390 | OAuth + messaging runtime API |

### Adapters with No Tests

| File | Lines | Gap |
|------|-------|-----|
| `server/adapters/opencode.ts` | 48 | OpenCode CLI provider adapter — no unit tests |

### Connectors with No Tests

| File | Lines | Gap |
|------|-------|-----|
| `server/connectors/built-in/web-search/connector.ts` | 43 | Web search connector — no unit tests |

---

## Suggested Testing Order

The order below prioritizes security surface area first, then high-impact workflow paths, then UI components.

### Sprint 1 — Security & Auth (2–3 days)
1. `server/modules/routes/ops/oauth/routes.ts` — Token exchange, refresh, revocation
2. `server/modules/routes/core/github-routes.ts` — OAuth callback, permission scoping
3. `server/modules/routes/core/agents/process-inspector.ts` — Process listing, output sanitization
4. `src/app/useRealtimeSync.ts` — WS reconnect, state merge, error handling

### Sprint 2 — Core Workflow Coverage (3–4 days)
5. `server/modules/routes/ops/messages/directives-inbox-routes.ts` — Directive parsing, broadcast
6. `server/modules/routes/collab/subtask-delegation-batch.ts` — Batch routing correctness
7. `server/modules/routes/core/projects.ts` — Project CRUD, workspace path validation
8. `server/modules/workflow/orchestration/meetings/review-consensus.ts` — Consensus algorithm
9. `server/modules/workflow/orchestration.ts` — Entry-point orchestration dispatch
10. `server/modules/lifecycle.ts` — Startup sequence, shutdown order

### Sprint 3 — Direct Chat & Collaboration (2–3 days)
11. `server/modules/routes/ops/messages/decision-inbox/messenger-bridge.ts` — Input sanitization
12. `server/modules/routes/collab/direct-chat-handlers.ts` — Message parsing, routing
13. `server/modules/routes/collab/direct-chat-project-binding.ts` — Session-project binding
14. `server/modules/routes/collab/subtask-delegation.ts` — Delegation logic
15. `server/modules/routes/ops/skills/learn-core.ts` — CLI spawn, timeout handling

### Sprint 4 — Frontend Hooks (2–3 days)
16. `src/app/useAppActions.ts` — Task/agent mutation actions
17. `src/app/useAppBootstrapData.ts` — Loading, retry, error recovery
18. `src/components/skills-library/useSkillsLibraryState.ts` — Async learning state
19. `src/components/pack-editor/hooks/usePackEditorState.ts` — Graph mutation correctness
20. `src/app/useAppLabels.ts` — i18n label resolution

### Sprint 5 — Large UI Components (3–4 days, E2E preferred)
21. `src/components/TerminalPanel.tsx` — Terminal rendering, WS stream handling
22. `src/components/TaskBoard.tsx` — Task display, filtering, drag/drop
23. `src/components/AgentManager.tsx` — Agent form, department binding
24. `src/components/settings/ObservabilitySettingsTab.tsx` — OTLP config, endpoint validation
25. `src/components/RetroOfficeView.tsx` — Pixi.js rendering (E2E only — too coupled to canvas)

### Sprint 6 — DB Schema & Bootstrap (1–2 days)
26. `server/modules/bootstrap/schema/task-schema-migrations.ts` — Migration correctness
27. `server/modules/bootstrap/message-idempotency.ts` — Dedup edge cases
28. `server/modules/bootstrap/security-audit.ts` — Audit log completeness

---

## Notes on Test Types

- **Unit:** Pure logic, no I/O. Best for hooks, utility functions, orchestration tools, adapters.
- **Integration:** Route handlers with in-memory SQLite. Best for all Express route files. Use the pattern in `server/test/routes/` (in-memory DB, supertest).
- **E2E (Playwright):** User-facing flows. Best for large UI components like TerminalPanel, RetroOfficeView, TaskBoard. Costly to write and maintain — reserve for flows that can't be covered by unit/integration tests.

The existing pattern in `server/test/routes/core/tasks/execution-run.test.ts` is a good template for route integration tests: it seeds an in-memory DB, mounts the router, and fires HTTP requests via `supertest`.
