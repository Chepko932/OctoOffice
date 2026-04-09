# Comprehensive Codebase Health Check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Audit and fix all critical issues across the entire OctoOffice codebase — security vulnerabilities, type safety, test coverage gaps, CSS conflicts, architecture concerns, and code quality.

**Architecture:** Six parallel workstreams targeting: (1) dependency security, (2) type safety cleanup, (3) frontend state architecture, (4) CSS consolidation, (5) error handling & resilience, (6) React hook dependency bugs. Each task is independently deployable and testable.

**Tech Stack:** TypeScript 5.9, React 19, Express 5, SQLite, Vite 7, Vitest, Playwright, pnpm 10

---

## Audit Summary (from 4-agent deep scan)

| Area | Status | Severity | Key Finding |
|------|--------|----------|-------------|
| **Security** | 🔴 CRITICAL | HIGH | 21 dependency vulnerabilities (13 high, 8 moderate) |
| **Type Safety** | ⚠️ WARNING | MEDIUM | 984 `no-explicit-any` ESLint warnings; 477 `any` types in server |
| **Test Coverage** | ⚠️ WARNING | MEDIUM | Frontend: 19% hook coverage; Backend: 18% route test coverage |
| **CSS** | ⚠️ WARNING | MEDIUM | Duplicate `.dashboard-title-gradient` selector; 4,228 lines across 6 part-files |
| **Frontend State** | ⚠️ WARNING | MEDIUM | 25+ useState calls in App.tsx; heavy prop drilling |
| **Error Handling** | ⚠️ WARNING | LOW | MCP connector silently swallows tool discovery errors |
| **React Hooks** | 🔴 BUG | MEDIUM | Missing dependency in PackInputsSection.tsx useEffect |
| **Large Files** | ⚠️ WARNING | LOW | 13 frontend + 14 backend files exceed 500 lines |
| **Architecture** | ✅ GOOD | — | Clean dependency graph, no circular imports, well-structured packs |
| **Secrets** | ✅ GOOD | — | No hardcoded secrets; .env properly gitignored |
| **CI/CD** | ✅ GOOD | — | Comprehensive pipeline with format, lint, type, build, test |
| **Pixi.js** | ✅ GOOD | — | Proper lifecycle management with full resource cleanup |

---

## Task 1: Fix Critical Dependency Security Vulnerabilities

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`

**Context:** `pnpm audit` reports 21 vulnerabilities (13 high, 8 moderate):
- minimatch ReDoS (3 instances via eslint, vitest)
- Rollup path traversal (via vite>rollup, versions <4.59.0)
- YAML parsing DoS (via lint-staged>yaml)
- path-to-regexp ReDoS (via express>router, 8.0.0-8.3.9)

- [ ] **Step 1: Capture current audit baseline**

```bash
pnpm audit 2>&1 | tee /tmp/audit-before.txt
pnpm audit 2>&1 | grep -c "high\|moderate" # expect: 21
```

- [ ] **Step 2: Update patch-level dependencies first (safe)**

```bash
pnpm update --no-save 2>&1 | head -50
```

- [ ] **Step 3: Run audit again and check remaining vulnerabilities**

```bash
pnpm audit 2>&1 | tee /tmp/audit-after-patch.txt
```

- [ ] **Step 4: For remaining vulnerabilities, add pnpm overrides in package.json**

Add an `overrides` section in `package.json` to force safe versions of transitive dependencies. Example:

```jsonc
// In package.json, add "pnpm.overrides" to force patched transitive deps
{
  "pnpm": {
    "overrides": {
      "minimatch": ">=3.1.4",
      "path-to-regexp": ">=8.4.0"
    }
  }
}
```

Determine exact versions needed by checking which vulnerabilities remain after Step 3.

- [ ] **Step 5: Install with overrides and re-audit**

```bash
pnpm install
pnpm audit
```
Expected: 0 high vulnerabilities remaining.

- [ ] **Step 6: Run full test suite to verify nothing broke**

```bash
pnpm lint && pnpm exec tsc --noEmit && pnpm test
```
Expected: All checks pass.

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "fix(security): patch 21 dependency vulnerabilities

Override minimatch, path-to-regexp transitive deps to patched versions.
Addresses ReDoS, path traversal, and YAML DoS vulnerabilities."
```

---

## Task 2: Fix React Hook Dependency Bug

**Files:**
- Modify: `src/components/taskboard/create-modal/PackInputsSection.tsx:64`
- Test: Run existing tests

**Context:** ESLint `react-hooks/exhaustive-deps` violation — `onRequiredKeysChange` is missing from a useEffect dependency array. This can cause stale closures and incorrect behavior.

- [ ] **Step 1: Read the file and understand the useEffect**

```bash
# Read around line 64 to understand the hook and its dependencies
```

Look at what `onRequiredKeysChange` is, where it comes from (prop vs local), and what the useEffect does.

- [ ] **Step 2: Determine the correct fix**

Two common fixes:
- **If `onRequiredKeysChange` is a stable callback (wrapped in useCallback by parent):** Add it to the dependency array.
- **If it changes every render:** Wrap it in `useCallback` at the call site, or use a ref to hold the latest callback.

Choose the approach that matches the existing codebase patterns.

- [ ] **Step 3: Apply the fix**

If the callback is stable, add it to deps:
```typescript
useEffect(() => {
  // existing effect body
}, [/* existing deps */, onRequiredKeysChange]);
```

If unstable, use a ref pattern:
```typescript
const onRequiredKeysChangeRef = useRef(onRequiredKeysChange);
onRequiredKeysChangeRef.current = onRequiredKeysChange;

useEffect(() => {
  onRequiredKeysChangeRef.current(/* args */);
}, [/* existing deps */]);
```

- [ ] **Step 4: Verify lint passes**

```bash
pnpm lint 2>&1 | grep "PackInputsSection"
```
Expected: No warnings for this file.

- [ ] **Step 5: Run frontend tests**

```bash
pnpm test:web
```
Expected: All pass.

- [ ] **Step 6: Commit**

```bash
git add src/components/taskboard/create-modal/PackInputsSection.tsx
git commit -m "fix: add missing useEffect dependency in PackInputsSection

onRequiredKeysChange was missing from the dependency array, which could
cause stale closures when the callback identity changed."
```

---

## Task 3: Fix CSS Duplicate Selector Conflict

**Files:**
- Modify: `src/styles/index.part03.css` (lines ~371-377)
- Modify: `src/styles/index.part06.css` (line ~942)

**Context:** `.dashboard-title-gradient` is defined in both part03 and part06. Part06 uses `!important` overrides, creating a specificity conflict. Only one definition should exist.

- [ ] **Step 1: Read both definitions**

Read `src/styles/index.part03.css` around line 371 and `src/styles/index.part06.css` around line 942. Compare the two definitions — determine which is the canonical/intended one.

- [ ] **Step 2: Check which components use this class**

```bash
# Search for usage of dashboard-title-gradient in components
```

- [ ] **Step 3: Remove the redundant definition**

If part06 is the newer/overriding version (uses `!important`), remove the part03 definition and strip the `!important` from part06 (since it's no longer competing).

If part03 is canonical, remove part06's copy.

- [ ] **Step 4: Verify visually**

```bash
pnpm dev
```
Check the dashboard in both light and dark mode to ensure the gradient renders correctly.

- [ ] **Step 5: Commit**

```bash
git add src/styles/index.part03.css src/styles/index.part06.css
git commit -m "fix(css): remove duplicate .dashboard-title-gradient selector

Consolidate to single definition, removing specificity conflict between
part03 and part06 stylesheets."
```

---

## Task 4: Fix MCP Connector Silent Error Swallowing

**Files:**
- Modify: `server/connectors/built-in/mcp/mcp-connector.ts:96-99`

**Context:** MCP tool discovery errors are silently caught and swallowed — `this.capabilities = []` with no logging. This masks configuration issues and makes debugging MCP server connections very difficult.

- [ ] **Step 1: Read the file to understand the error context**

Read `server/connectors/built-in/mcp/mcp-connector.ts` around lines 90-105.

- [ ] **Step 2: Check what logger is available**

```bash
# Search for logger usage patterns in the connectors directory
```

- [ ] **Step 3: Add error logging to the catch block**

```typescript
} catch (err) {
  logger.warn({ err, serverId: this.serverId }, "MCP tool discovery failed — capabilities cleared");
  this.capabilities = [];
}
```

Use the same logger pattern already used in other connector files.

- [ ] **Step 4: Run backend tests**

```bash
pnpm test:api
```
Expected: All pass.

- [ ] **Step 5: Commit**

```bash
git add server/connectors/built-in/mcp/mcp-connector.ts
git commit -m "fix: log MCP tool discovery errors instead of swallowing silently

Previously, if MCP server tool discovery failed, the error was caught
and capabilities silently set to empty array. Now logs a warning with
the error details and server ID for debugging."
```

---

## Task 5: Type Safety Audit — Identify and Prioritize `any` Hotspots

**Files:**
- Read-only analysis task — produces a prioritized remediation list
- No code changes in this task

**Context:** 984 ESLint `no-explicit-any` warnings across the codebase. 477 `any` types in server code alone. The largest concentrations are in:
- `server/types/runtime-context-auto-augmented.ts` (153 — auto-generated, skip)
- `server/types/runtime-context.ts` (103 — dynamic module system, skip)
- `server/modules/routes/collab/` (multiple files, 5-30+ each)
- `server/modules/lifecycle/` (lines 402, 406, 514)
- `server/gateway/client.ts` (lines 997-998)

- [ ] **Step 1: Generate a ranked list of files by `any` count**

```bash
pnpm lint 2>&1 | grep "@typescript-eslint/no-explicit-any" | \
  sed 's/:.*$//' | sort | uniq -c | sort -rn | head -30
```

- [ ] **Step 2: Classify each file into tiers**

- **Skip:** Auto-generated files (`runtime-context-auto-augmented.ts`)
- **Skip:** Dynamic module system (`runtime-context.ts`) — `any` is intentional for dynamic dispatch
- **Tier 1 (fix first):** Route handlers in `collab/`, `ops/`, `core/` — these handle user input
- **Tier 2:** Gateway client, lifecycle modules
- **Tier 3:** Test files (lower priority)

- [ ] **Step 3: Document the prioritized list**

Save the output as a reference for a follow-up type-safety cleanup plan. The top 10-15 files with most `any` usage in production code (excluding auto-generated and tests) become the remediation targets.

- [ ] **Step 4: Commit the analysis document**

```bash
git add docs/superpowers/plans/2026-03-28-any-type-remediation-targets.md
git commit -m "docs: add prioritized any-type remediation target list

984 ESLint warnings ranked by file. Excludes auto-generated and
intentionally dynamic files. Focuses on route handlers and API paths."
```

---

## Task 6: WebSocket Batch Queue Observability

**Files:**
- Modify: `server/ws/hub.ts:58-62`

**Context:** When the WS batch queue exceeds `MAX_BATCH_QUEUE` (60 items), the oldest item is silently discarded. No metrics or logging — dropped messages are invisible.

- [ ] **Step 1: Read the hub.ts file**

Read `server/ws/hub.ts` to understand the batch queue mechanism and what logging/metrics infrastructure is available.

- [ ] **Step 2: Add a counter and periodic warning log for dropped messages**

```typescript
// At the top of the file, add a counter
let droppedCount = 0;

// In the overflow handler (around line 58-62):
if (queue.length >= MAX_BATCH_QUEUE) {
  queue.shift();
  droppedCount++;
  if (droppedCount % 10 === 1) {
    logger.warn({ droppedCount, queueSize: queue.length }, "WS batch queue overflow — dropping oldest message");
  }
}
```

Use the same logging pattern as other server modules.

- [ ] **Step 3: Run backend tests**

```bash
pnpm test:api
```
Expected: All pass.

- [ ] **Step 4: Commit**

```bash
git add server/ws/hub.ts
git commit -m "fix: add logging for WS batch queue overflow drops

Track and log when messages are dropped due to queue overflow.
Logs every 10th drop to avoid log spam under sustained backpressure."
```

---

## Task 7: Web Search Connector Stub — Add Clear Status Indicator

**Files:**
- Modify: `server/connectors/built-in/web-search/connector.ts:27-29`

**Context:** The web search connector always throws "No web search provider configured" — it's a permanent stub with no way to know this until execution time. Should log at startup so operators know.

- [ ] **Step 1: Read the connector file**

Read `server/connectors/built-in/web-search/connector.ts` fully.

- [ ] **Step 2: Add startup logging**

Add a logger.info or logger.warn at connector registration time indicating the web search connector is a stub until configured:

```typescript
constructor() {
  super();
  logger.info("Web search connector loaded (stub — configure a provider to enable)");
}
```

- [ ] **Step 3: Run backend tests**

```bash
pnpm test:api
```

- [ ] **Step 4: Commit**

```bash
git add server/connectors/built-in/web-search/connector.ts
git commit -m "fix: add startup log for unconfigured web search connector

Makes it clear at boot time that web search is a stub until a provider
is configured, instead of only failing at execution time."
```

---

## Task 8: HTTP Adapter Stub Audit

**Files:**
- Modify: `server/adapters/copilot.ts:29-31`
- Modify: `server/adapters/antigravity.ts:29-31`

**Context:** `copilot` and `antigravity` adapters have empty `parseStreamChunk()` implementations returning `[]`. If streaming is ever enabled for these providers, messages will be silently lost.

- [ ] **Step 1: Read both adapter files**

Read `server/adapters/copilot.ts` and `server/adapters/antigravity.ts` fully. Also read `server/adapters/adapter-interface.ts` to understand the `parseStreamChunk` contract.

- [ ] **Step 2: Add TODO comment or throw if streaming is attempted**

If these providers genuinely don't support streaming, add a clear comment and consider throwing if called:

```typescript
parseStreamChunk(_chunk: string): AdapterStreamEvent[] {
  // Copilot adapter does not support streaming — return empty.
  // If streaming support is added, implement parsing here.
  return [];
}
```

Or, if streaming should never happen:

```typescript
parseStreamChunk(): AdapterStreamEvent[] {
  throw new Error("Copilot adapter does not support streaming");
}
```

Choose based on whether the caller handles empty arrays gracefully vs. expects data.

- [ ] **Step 3: Run backend tests**

```bash
pnpm test:api
```

- [ ] **Step 4: Commit**

```bash
git add server/adapters/copilot.ts server/adapters/antigravity.ts
git commit -m "fix: document HTTP adapter streaming stubs

Clarify that copilot and antigravity adapters intentionally return
empty stream events. Prevents silent message loss if streaming is
enabled without implementing the parser."
```

---

## Task 9: Graph Runner — Log Hook Failures

**Files:**
- Modify: `server/modules/workflow/orchestration/graph-runner.ts:234-244`

**Context:** When a phase hook fails, the graph runner returns `{ advanced: false }` without logging the error or propagating details. This makes workflow debugging difficult.

- [ ] **Step 1: Read the graph-runner.ts hook execution section**

Read `server/modules/workflow/orchestration/graph-runner.ts` around lines 230-250 to understand the hook execution flow.

- [ ] **Step 2: Add error logging for hook failures**

```typescript
if (!hookResult.ok) {
  logger.warn(
    { taskId, phaseId, hookError: hookResult.error },
    "Phase hook failed — phase will not advance"
  );
  return { advanced: false, nextPhases: [], taskDone: false };
}
```

- [ ] **Step 3: Run workflow orchestration tests**

```bash
pnpm test:api -- server/test/workflow/
```
Expected: All pass.

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/orchestration/graph-runner.ts
git commit -m "fix: log phase hook failures in graph runner

Previously, hook failures silently prevented phase advancement with no
logging. Now logs a warning with task ID, phase ID, and error details."
```

---

## Task 10: Frontend Large File Inventory & Split Candidates

**Files:**
- Read-only analysis task — produces a prioritized split plan
- No code changes in this task

**Context:** 13 frontend files exceed 500 lines. The worst offenders:
- `ObservabilitySettingsTab.tsx` — 1,272 lines
- `office-workflow-pack.ts` — 1,186 lines
- `TerminalPanel.tsx` — 964 lines
- `GatewaySettingsTab.tsx` — 940 lines
- `ComfyUiSettingsTab.tsx` — 868 lines
- `RetroOfficeView.tsx` — 851 lines
- `useRealtimeSync.ts` — 522 lines
- `useAppActions.ts` — 498 lines

- [ ] **Step 1: For each large file, identify natural split boundaries**

Read each file and look for:
- Independent sections that could be extracted to sub-components
- State logic that could become custom hooks
- Utility functions that could move to shared modules

- [ ] **Step 2: Document split candidates with specific line ranges**

For each file, list:
- What to extract
- Where it would go (new file path)
- Estimated complexity (trivial/moderate/complex)

- [ ] **Step 3: Save as a follow-up plan**

```bash
git add docs/superpowers/plans/2026-03-28-large-file-split-candidates.md
git commit -m "docs: inventory large frontend files with split recommendations

13 files over 500 lines analyzed. Prioritized by size and complexity
with specific extraction targets and new file paths."
```

---

## Task 11: Frontend State Management Assessment

**Files:**
- Read-only analysis task — produces architecture recommendation
- Primary file: `src/App.tsx:58-250`

**Context:** App.tsx has 25+ useState calls, 8+ refs to avoid re-renders, and heavy prop drilling. No Context API or state management library is used for domain models (agents, departments, tasks, messages).

- [ ] **Step 1: Map all state in App.tsx**

Read `src/App.tsx` and list every `useState` and `useRef` call with what it manages.

- [ ] **Step 2: Categorize state by concern**

Group into:
- **Domain models:** agents, departments, tasks, messages, projects
- **Selection state:** selectedAgent, selectedDepartment, etc.
- **UI state:** showChat, taskPanel, modals
- **Notification state:** unreadAgentIds, decisionInboxItems
- **Preferences:** customRoomThemes, activeRoomThemeTargetId

- [ ] **Step 3: Identify prop drilling chains**

Trace which components receive which props from App.tsx and how deep they go.

- [ ] **Step 4: Recommend architecture**

Based on existing codebase patterns and the fact this is React 19, recommend:
- Which state groups should become React Context providers
- Which should stay as local state
- Whether a state library (Zustand, Jotai) is warranted or overkill

- [ ] **Step 5: Save as a follow-up plan**

```bash
git add docs/superpowers/plans/2026-03-28-state-management-recommendations.md
git commit -m "docs: frontend state management architecture assessment

Maps 25+ useState calls in App.tsx, identifies prop drilling chains,
and recommends Context API extraction for domain model state."
```

---

## Task 12: Test Coverage Gap Report

**Files:**
- Read-only analysis task — produces coverage gap report

**Context:**
- **Frontend:** 23 test files for 193 source files. 19% hook coverage (5/27 hooks tested). Zero tests for TerminalPanel (964 lines), RetroOfficeView (851 lines), AgentManager (705 lines), TaskBoard (629 lines), all large settings tabs.
- **Backend:** 114 test files, but 18% route coverage (20/110 route files tested). 0% adapter tests, 0% connector unit tests. Large untested files: collab.ts (921 lines), workflow-packs.ts (902 lines), execution-run.ts (905 lines).

- [ ] **Step 1: Generate coverage reports**

```bash
pnpm test:web -- --coverage 2>&1 | tail -50
pnpm test:api -- --coverage 2>&1 | tail -50
```

- [ ] **Step 2: List all untested files sorted by line count**

Cross-reference the file size data with test coverage to find the largest untested modules.

- [ ] **Step 3: Prioritize by risk**

Rank untested modules by:
1. Line count (more code = more risk)
2. Whether they handle user input or external data (security surface)
3. Whether they handle money, auth, or critical state

- [ ] **Step 4: Save prioritized test gap report**

```bash
git add docs/superpowers/plans/2026-03-28-test-coverage-gaps.md
git commit -m "docs: prioritized test coverage gap report

Frontend: 19% hook coverage, 0% for 4 largest components.
Backend: 18% route coverage, 0% adapter/connector unit tests.
Ranked by line count and security surface area."
```

---

## Execution Order

| Priority | Tasks | Rationale |
|----------|-------|-----------|
| **P0 — Fix Now** | Task 1 (security), Task 2 (hook bug) | Security vulns and active bug |
| **P1 — Fix Soon** | Tasks 3-4 (CSS conflict, MCP logging) | Silent failures and visual bugs |
| **P2 — Harden** | Tasks 6-9 (WS logging, stubs, graph runner) | Resilience and observability improvements |
| **P3 — Assess** | Tasks 5, 10-12 (analysis tasks) | Produce follow-up plans for larger refactors |

Tasks within each priority level are independent and can run in parallel.
