# Test Fixes & Coverage Expansion Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all failing E2E tests (CSRF token handling) and add critical missing test coverage for untested backend modules.

**Architecture:** The E2E tests fail because `establishSession()` / `establishApiSession()` don't extract the CSRF token from `GET /api/auth/session` response (`{ ok: true, csrf_token: "<hash>" }`). Routes behind `csrfGuard` middleware (`/api/tasks`, `/api/projects`) reject POST/PUT/PATCH/DELETE without `x-csrf-token` header. Fix is: return CSRF token from session helpers, pass it in all mutation requests to protected routes.

**Tech Stack:** Playwright (E2E), Vitest (unit), TypeScript, Express, SQLite

---

## File Map

### E2E Fixes (CSRF)
- Modify: `tests/e2e/fixtures/test-helpers.ts` — `establishSession()` returns CSRF token
- Modify: `tests/e2e/fixtures/company-setup.ts` — pass CSRF token to `/api/projects`
- Modify: `tests/e2e/ci-coverage-gap.spec.ts` — pass CSRF token to all protected routes
- Modify: `tests/e2e/ci-manual-assignment.spec.ts` — pass CSRF token to all protected routes
- Modify: `tests/e2e/flows/03-project-setup.spec.ts` — pass CSRF token to project mutations
- Modify: `tests/e2e/flows/04-task-lifecycle.spec.ts` — pass CSRF token (if direct API calls)

### Backend Test Coverage
- Create: `server/test/routes/ops/skills/learn-routes.test.ts`
- Create: `server/test/routes/ops/oauth/routes.test.ts`
- Create: `server/test/routes/collab/coordination/cross-dept-cooperation.test.ts`
- Create: `server/test/bootstrap/base-schema.test.ts`

---

### Task 1: Fix `establishSession()` to return CSRF token

**Files:**
- Modify: `tests/e2e/fixtures/test-helpers.ts:30-43`

- [ ] **Step 1: Update `establishSession()` return type and extract CSRF token**

```typescript
// In tests/e2e/fixtures/test-helpers.ts

// Change the function signature and body:
export async function establishSession(request: APIRequestContext): Promise<string> {
  const timeout = 30_000;
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const res = await request.get("/api/auth/session");
    if (res.ok()) {
      const body = await res.json();
      return body.csrf_token as string;
    }
    if ([502, 503, 404].includes(res.status())) {
      await sleep(500);
      continue;
    }
    throw new Error(`Session failed (status=${res.status()})`);
  }
  throw new Error("Session establishment timeout");
}
```

- [ ] **Step 2: Verify the change compiles**

Run: `pnpm exec tsc --noEmit -p tsconfig.json 2>&1 | grep -i "test-helpers" | head -20`
Expected: Type errors in files that call `establishSession()` without using the return value (warnings only, not blockers — `void` callers just ignore the string).

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/fixtures/test-helpers.ts
git commit -m "fix(e2e): establishSession returns CSRF token from /api/auth/session"
```

---

### Task 2: Fix `company-setup.ts` fixture to pass CSRF token

**Files:**
- Modify: `tests/e2e/fixtures/company-setup.ts`

- [ ] **Step 1: Update fixture to capture and use CSRF token**

The `project` fixture calls `POST /api/projects` which is CSRF-protected. Update the `department` fixture to capture the token and thread it through:

```typescript
// tests/e2e/fixtures/company-setup.ts
import { test as base, expect } from "@playwright/test";
import { establishSession } from "./test-helpers";

export type CompanyFixture = {
  csrfToken: string;
  department: { id: string; name: string };
  teamLeader: { id: string; name: string };
  seniorAgent: { id: string; name: string };
  project: { id: string; name: string };
};

export const test = base.extend<CompanyFixture>({
  csrfToken: async ({ request }, use) => {
    const token = await establishSession(request);
    await use(token);
  },

  department: async ({ request, csrfToken: _csrfToken }, use) => {
    const suffix = Date.now();
    const deptId = `e2e-dept-${suffix}`;
    const deptName = `E2E-Dept-${suffix}`;
    const createRes = await request.post("/api/departments", {
      data: { id: deptId, name: deptName },
    });
    expect(createRes.ok(), `Failed to create department (status=${createRes.status()})`).toBeTruthy();
    const body = await createRes.json();
    const dept = body.department ?? body;
    expect(dept.id).toBeTruthy();

    await use({ id: dept.id, name: deptName });

    await request.delete(`/api/departments/${dept.id}`);
  },

  teamLeader: async ({ request, department }, use) => {
    const agentName = `E2E-Leader-${Date.now()}`;
    const createRes = await request.post("/api/agents", {
      data: {
        name: agentName,
        department_id: department.id,
        role: "team_leader",
      },
    });
    expect(createRes.ok(), `Failed to create team leader (status=${createRes.status()})`).toBeTruthy();
    const body = await createRes.json();
    const agent = body.agent ?? body;
    expect(agent.id).toBeTruthy();

    await use({ id: agent.id, name: agentName });

    await request.delete(`/api/agents/${agent.id}`);
  },

  seniorAgent: async ({ request, department }, use) => {
    const agentName = `E2E-Senior-${Date.now()}`;
    const createRes = await request.post("/api/agents", {
      data: {
        name: agentName,
        department_id: department.id,
        role: "senior",
      },
    });
    expect(createRes.ok(), `Failed to create senior agent (status=${createRes.status()})`).toBeTruthy();
    const body = await createRes.json();
    const agent = body.agent ?? body;
    expect(agent.id).toBeTruthy();

    await use({ id: agent.id, name: agentName });

    await request.delete(`/api/agents/${agent.id}`);
  },

  project: async ({ request, csrfToken }, use) => {
    const projectName = `E2E-Project-${Date.now()}`;
    const createRes = await request.post("/api/projects", {
      data: { name: projectName, core_goal: "E2E test project", project_path: `/tmp/e2e-project-${Date.now()}` },
      headers: { "x-csrf-token": csrfToken },
    });
    expect(createRes.ok(), `Failed to create project (status=${createRes.status()})`).toBeTruthy();
    const body = await createRes.json();
    const project = body.project ?? body;
    expect(project.id).toBeTruthy();

    await use({ id: project.id, name: projectName });

    await request.delete(`/api/projects/${project.id}`);
  },
});

export { expect };
```

- [ ] **Step 2: Commit**

```bash
git add tests/e2e/fixtures/company-setup.ts
git commit -m "fix(e2e): company-setup fixture passes CSRF token for project creation"
```

---

### Task 3: Fix `ci-coverage-gap.spec.ts` CSRF handling

**Files:**
- Modify: `tests/e2e/ci-coverage-gap.spec.ts`

- [ ] **Step 1: Update `establishApiSession()` to return both cookie and CSRF token**

Replace the `establishApiSession` function (lines 65-96):

```typescript
async function establishApiSession(request: APIRequestContext): Promise<{ cookie: string; csrfToken: string }> {
  const timeoutMs = 30_000;
  const startedAt = Date.now();
  let lastStatus = 0;
  let lastText = "";

  while (Date.now() - startedAt < timeoutMs) {
    const response = await request.get("/api/auth/session");
    const text = await response.text();
    if (response.ok()) {
      const body = JSON.parse(text);
      const storage = await request.storageState();
      const sessionCookie = storage.cookies.find((cookie) => cookie.name === "claw_session");
      if (!sessionCookie) {
        throw new Error("WebSocket 테스트용 claw_session 쿠키를 찾을 수 없습니다.");
      }
      return {
        cookie: `${sessionCookie.name}=${sessionCookie.value}`,
        csrfToken: body.csrf_token as string,
      };
    }
    lastStatus = response.status();
    lastText = text;
    if (lastStatus === 502 || lastStatus === 503 || lastStatus === 404) {
      await sleep(500);
      continue;
    }
    throw new Error(`GET /api/auth/session 실패 (status=${lastStatus}): ${lastText.slice(0, 1000)}`);
  }

  throw new Error(`GET /api/auth/session 타임아웃 (status=${lastStatus}): ${lastText.slice(0, 1000)}`);
}
```

- [ ] **Step 2: Update test 1 ("Task lifecycle...") to use CSRF token**

In the first test (line 199), change:
```typescript
  test("Task lifecycle + Department/Agent/Project CRUD + Chat + Directive + Report + Terminal", async ({ request }) => {
    // ... (seed, variable declarations stay the same)

    const { csrfToken } = await establishApiSession(request);
```

Then add `headers: { "x-csrf-token": csrfToken }` to every `request.post()/patch()` call that targets `/api/projects` or `/api/tasks`:

**Line 281 — POST /api/projects:**
```typescript
    const createProjectRes = await request.post("/api/projects", {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 295 — PATCH /api/projects/:id:**
```typescript
    const patchProjectRes = await request.patch(`/api/projects/${projectId}`, {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 309 — POST /api/tasks:**
```typescript
    const createTaskRes = await request.post("/api/tasks", {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 323 — POST /api/tasks/:id/assign:**
```typescript
    const assignRes = await request.post(`/api/tasks/${taskId}/assign`, {
      data: { agent_id: leaderId },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 332 — PATCH /api/tasks/:id (in_progress):**
```typescript
    const markInProgressRes = await request.patch(`/api/tasks/${taskId}`, {
      data: { status: "in_progress" },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 341 — PATCH /api/tasks/:id (done):**
```typescript
    const markDoneRes = await request.patch(`/api/tasks/${taskId}`, {
      data: { status: "done" },
      headers: { "x-csrf-token": csrfToken },
    });
```

- [ ] **Step 3: Update test 2 ("Settings/Stats/WebSocket...") to use CSRF token**

In the second test (line 406), change:
```typescript
    const { cookie: cookieHeader, csrfToken } = await establishApiSession(request);
```

**Line 462 — POST /api/tasks (ws test):**
```typescript
    const createTaskRes = await request.post("/api/tasks", {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 451 — POST /api/projects (bad validation test):**
This intentionally sends bad data expecting 400. But it would get 403 before reaching validation. Add the CSRF token so the test actually reaches validation:
```typescript
    const badProjectRes = await request.post("/api/projects", {
      data: {
        name: `bad-project-${seed}`,
        project_path: path.resolve("test-results", "ci-e2e", "coverage", seed, "bad"),
        core_goal: "invalid agent_ids payload",
        assignment_mode: "manual",
        agent_ids: "invalid-string",
      },
      headers: { "x-csrf-token": csrfToken },
    });
    expect(badProjectRes.status()).toBe(400);
```

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/ci-coverage-gap.spec.ts
git commit -m "fix(e2e): ci-coverage-gap passes CSRF token for protected routes"
```

---

### Task 4: Fix `ci-manual-assignment.spec.ts` CSRF handling

**Files:**
- Modify: `tests/e2e/ci-manual-assignment.spec.ts`

- [ ] **Step 1: Update `establishApiSession()` to return CSRF token**

Replace the function (lines 73-95):

```typescript
async function establishApiSession(request: APIRequestContext): Promise<string> {
  const timeoutMs = 30_000;
  const startedAt = Date.now();
  let lastStatus = 0;
  let lastText = "";

  while (Date.now() - startedAt < timeoutMs) {
    const response = await request.get("/api/auth/session");
    const text = await response.text();
    if (response.ok()) {
      const body = JSON.parse(text);
      return body.csrf_token as string;
    }
    lastStatus = response.status();
    lastText = text;
    if (lastStatus === 502 || lastStatus === 503 || lastStatus === 404) {
      await sleep(500);
      continue;
    }
    throw new Error(`GET /api/auth/session 실패 (status=${lastStatus}): ${lastText.slice(0, 1000)}`);
  }

  throw new Error(`GET /api/auth/session 타임아웃 (status=${lastStatus}): ${lastText.slice(0, 1000)}`);
}
```

- [ ] **Step 2: Update test to capture and use CSRF token**

At line 159:
```typescript
    const csrfToken = await establishApiSession(request);
```

**Line 211 — POST /api/projects (subordinate):**
```typescript
    const createSubProjectRes = await request.post("/api/projects", {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

**Line 251 — POST /api/projects (leader-only):**
```typescript
    const createLeaderProjectRes = await request.post("/api/projects", {
      data: { /* ... same ... */ },
      headers: { "x-csrf-token": csrfToken },
    });
```

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/ci-manual-assignment.spec.ts
git commit -m "fix(e2e): ci-manual-assignment passes CSRF token for project creation"
```

---

### Task 5: Fix `03-project-setup.spec.ts` CSRF handling

**Files:**
- Modify: `tests/e2e/flows/03-project-setup.spec.ts`

- [ ] **Step 1: Update test to capture and use CSRF token**

```typescript
import { test, expect } from "@playwright/test";
import { establishSession, deleteViaApi } from "../fixtures/test-helpers";

// TODO: Add UI interactions — currently API-only integration tests
test.describe("Project Setup Flow", () => {
  let deptId: string | null = null;
  let agentId: string | null = null;
  let projectId: string | null = null;
  let csrfToken: string = "";

  test.beforeEach(async ({ request }) => {
    csrfToken = await establishSession(request);
    const dept = await (
      await request.post("/api/departments", { data: { name: `E2E-ProjDept-${Date.now()}` } })
    ).json();
    deptId = dept.id;
    const agent = await (
      await request.post("/api/agents", {
        data: { name: `E2E-ProjAgent-${Date.now()}`, department_id: dept.id, role: "team_leader" },
      })
    ).json();
    agentId = agent.id;
  });

  test.afterEach(async ({ request }) => {
    if (projectId) await deleteViaApi(request, `/api/projects/${projectId}`);
    if (agentId) await deleteViaApi(request, `/api/agents/${agentId}`);
    if (deptId) await deleteViaApi(request, `/api/departments/${deptId}`);
  });

  test("create project, update, verify via API", async ({ request }) => {
    const projectName = `E2E-Project-${Date.now()}`;

    // Create — response: { ok, project }
    const createRes = await request.post("/api/projects", {
      data: {
        name: projectName,
        project_path: "/tmp/e2e-test-project",
        core_goal: "E2E test",
        assignment_mode: "auto",
      },
      headers: { "x-csrf-token": csrfToken },
    });
    expect(createRes.ok()).toBeTruthy();
    const createBody = await createRes.json();
    projectId = createBody.project.id;
    expect(createBody.project.name).toBe(projectName);

    // Update
    const updateRes = await request.patch(`/api/projects/${projectId}`, {
      data: { name: `${projectName}-updated` },
      headers: { "x-csrf-token": csrfToken },
    });
    expect(updateRes.ok()).toBeTruthy();

    // Verify via GET — response: { project }
    const getRes = await request.get(`/api/projects/${projectId}`);
    expect(getRes.ok()).toBeTruthy();
    const getBody = await getRes.json();
    expect(getBody.project.name).toBe(`${projectName}-updated`);

    // Verify in list — response may be array or { projects: [...] }
    const listRes = await request.get("/api/projects");
    expect(listRes.ok()).toBeTruthy();
    const listBody = await listRes.json();
    const projects = Array.isArray(listBody) ? listBody : (listBody.projects ?? []);
    const found = projects.find((p: { id: string }) => p.id === projectId);
    expect(found).toBeTruthy();
  });
});
```

- [ ] **Step 2: Scan remaining flow tests for CSRF-protected calls**

Run: `grep -n "request\.\(post\|patch\|put\|delete\).*\"/api/\(tasks\|projects\)" tests/e2e/flows/*.spec.ts`

Fix any other flow tests that POST/PATCH/PUT to `/api/tasks` or `/api/projects` without CSRF token. Apply the same pattern: capture `csrfToken` from `establishSession()`, pass it in `headers`.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/
git commit -m "fix(e2e): flow tests pass CSRF token for task/project mutations"
```

---

### Task 6: Run E2E tests locally and verify fixes

- [ ] **Step 1: Run the CI coverage gap test**

Run: `pnpm test:e2e -- tests/e2e/ci-coverage-gap.spec.ts`
Expected: PASS (both tests in the describe block)

- [ ] **Step 2: Run the manual assignment test**

Run: `pnpm test:e2e -- tests/e2e/ci-manual-assignment.spec.ts`
Expected: PASS

- [ ] **Step 3: Run all flow tests**

Run: `pnpm test:e2e -- tests/e2e/flows/`
Expected: All PASS (no 403 csrf_token_invalid errors)

- [ ] **Step 4: Run full E2E suite**

Run: `pnpm test:e2e`
Expected: All tests pass. If any still fail, investigate and fix.

- [ ] **Step 5: Commit any additional fixes**

```bash
git add -A tests/e2e/
git commit -m "fix(e2e): resolve remaining E2E test failures"
```

---

### Task 7: Add backend tests for Skills learn-routes

**Files:**
- Create: `server/test/routes/ops/skills/learn-routes.test.ts`
- Reference: `server/modules/routes/ops/skills/learn-routes.ts`

- [ ] **Step 1: Read the source file to understand route structure**

Read `server/modules/routes/ops/skills/learn-routes.ts` fully to identify:
- What routes are registered (method, path)
- What dependencies they need (db, runtime context)
- What validation they perform
- What responses they return

- [ ] **Step 2: Write tests for the skill learning routes**

Create `server/test/routes/ops/skills/learn-routes.test.ts` following the project's established pattern:
- Mock the database and runtime dependencies using `vi.mock()`
- Test each route handler for:
  - Happy path (valid input, expected response)
  - Validation errors (missing required fields → 400)
  - Not-found cases (invalid IDs → 404)
- Use the project's mock DB pattern from `server/test/routes/core/tasks/execution-run.test.ts`

- [ ] **Step 3: Run the test**

Run: `pnpm test:api -- server/test/routes/ops/skills/learn-routes.test.ts`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/ops/skills/learn-routes.test.ts
git commit -m "test: add unit tests for skill learning routes"
```

---

### Task 8: Add backend tests for OAuth routes

**Files:**
- Create: `server/test/routes/ops/oauth/routes.test.ts`
- Reference: `server/modules/routes/ops/oauth/routes.ts`

- [ ] **Step 1: Read the source to understand route structure**

Read `server/modules/routes/ops/oauth/routes.ts` fully. Identify OAuth start/callback flows, token encryption patterns, error handling.

- [ ] **Step 2: Write tests for OAuth routes**

Create `server/test/routes/ops/oauth/routes.test.ts`:
- Mock crypto/encryption functions
- Test OAuth initiation (redirect URL generation)
- Test callback handling (valid code, invalid code, missing state)
- Test token status endpoint
- Test error paths (provider not configured, bad state param)

- [ ] **Step 3: Run the test**

Run: `pnpm test:api -- server/test/routes/ops/oauth/routes.test.ts`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/ops/oauth/routes.test.ts
git commit -m "test: add unit tests for OAuth routes"
```

---

### Task 9: Add backend tests for cross-department cooperation

**Files:**
- Create: `server/test/routes/collab/coordination/cross-dept-cooperation.test.ts`
- Reference: `server/modules/routes/collab/coordination/cross-dept-cooperation.ts`

- [ ] **Step 1: Read the source to understand collaboration logic**

Read `server/modules/routes/collab/coordination/cross-dept-cooperation.ts`. Understand task delegation flow, agent role constraints, CEO notification triggers.

- [ ] **Step 2: Write tests for cross-department cooperation**

Create `server/test/routes/collab/coordination/cross-dept-cooperation.test.ts`:
- Test task delegation to another department (happy path)
- Test role constraint enforcement (can't delegate to wrong role)
- Test CEO notification triggers
- Test edge cases (department not found, agent not available)

- [ ] **Step 3: Run the test**

Run: `pnpm test:api -- server/test/routes/collab/coordination/cross-dept-cooperation.test.ts`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add server/test/routes/collab/coordination/cross-dept-cooperation.test.ts
git commit -m "test: add unit tests for cross-department cooperation"
```

---

### Task 10: Add backend tests for bootstrap schema

**Files:**
- Create: `server/test/bootstrap/base-schema.test.ts`
- Reference: `server/modules/bootstrap/schema/base-schema.ts`

- [ ] **Step 1: Read the source to understand schema structure**

Read `server/modules/bootstrap/schema/base-schema.ts`. Understand what tables are created, what constraints exist, what migrations run.

- [ ] **Step 2: Write tests for schema initialization**

Create `server/test/bootstrap/base-schema.test.ts`:
- Test that all expected tables are created (departments, agents, tasks, etc.)
- Test that schema is idempotent (running twice doesn't error)
- Test column constraints (NOT NULL, UNIQUE, FOREIGN KEY)
- Use a real in-memory SQLite database (not mocked) since this tests schema correctness

- [ ] **Step 3: Run the test**

Run: `pnpm test:api -- server/test/bootstrap/base-schema.test.ts`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add server/test/bootstrap/base-schema.test.ts
git commit -m "test: add unit tests for bootstrap schema initialization"
```

---

### Task 11: Run full test suite and verify CI readiness

- [ ] **Step 1: Run all unit tests**

Run: `pnpm test`
Expected: All pass (web + API).

- [ ] **Step 2: Run lint and type check**

Run: `pnpm lint && pnpm exec tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Run E2E tests**

Run: `pnpm test:e2e`
Expected: All pass.

- [ ] **Step 4: Final commit if needed**

```bash
git commit -m "test: complete test fixes and coverage expansion"
```
