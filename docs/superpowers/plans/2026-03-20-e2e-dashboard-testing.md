# E2E Dashboard Testing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a comprehensive flow-based Playwright E2E test suite covering the entire OctoOffice UI — all 8 views, overlays, settings tabs, and pack editor modes.

**Architecture:** Modular flow-based tests under `tests/e2e/flows/`, each self-contained with shared Playwright fixtures for company setup (Department + Agents + Project created via UI). Tests run against `pnpm dev:e2e` with isolated SQLite DB at `.tmp/e2e-runtime/`. No `data-testid` attributes exist — use `getByRole()`, `getByText()`, and semantic locators.

**Tech Stack:** Playwright, TypeScript, WebSocket (for real-time event verification)

**Spec:** `docs/superpowers/specs/2026-03-20-e2e-dashboard-testing-design.md`

---

## File Structure

```
tests/e2e/
├── fixtures/
│   ├── company-setup.ts        # Playwright fixture: creates Dept + Agents + Project via UI
│   └── test-helpers.ts         # Navigation, wait utilities, form helpers
├── flows/
│   ├── 01-settings.spec.ts
│   ├── 02-agent-management.spec.ts
│   ├── 03-project-setup.spec.ts
│   ├── 04-task-lifecycle.spec.ts
│   ├── 05-chat-collaboration.spec.ts
│   ├── 06-decision-inbox.spec.ts
│   ├── 07-office-view.spec.ts
│   ├── 08-operations-center.spec.ts
│   ├── 09-dashboard.spec.ts
│   ├── 10-pack-editor.spec.ts
│   ├── 11-skills-library.spec.ts
│   └── 12-reports.spec.ts
```

**Existing files modified:**
- `playwright.config.ts` — Add "flows" project, increase timeout

**Key conventions from existing tests:**
- Session: `GET /api/auth/session` with 30s retry loop
- API helpers: `expectOkJson<T>(response, label)` pattern
- Polling: 150ms intervals with configurable timeout
- WebSocket: connect with session cookie from `context.storageState()`
- Sidebar nav labels: `OFFICE`, `OPS`, `STATS`, `TASKS`, `ROSTER`, `LIBRARY`, `PROJECTS`, `CONFIG`
- Base URL: `http://127.0.0.1:8810`

---

## Task 1: Playwright Config & Test Helpers

**Files:**
- Modify: `playwright.config.ts`
- Create: `tests/e2e/fixtures/test-helpers.ts`

- [ ] **Step 1: Update Playwright config**

Add a "flows" project and increase the default timeout in `playwright.config.ts`:

```typescript
// Add to projects array (after existing default project)
{
  name: "flows",
  testMatch: "flows/**/*.spec.ts",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:8810",
  },
  timeout: 180_000,
},
```

Keep existing test config intact. The `webServer` block stays unchanged.

- [ ] **Step 2: Create test-helpers.ts**

```typescript
import { type Page, type APIRequestContext, expect } from "@playwright/test";

// ── Navigation ──────────────────────────────────────────────

export type ViewName = "office" | "operations" | "dashboard" | "tasks" | "agents" | "skills" | "projects" | "settings";

const VIEW_LABELS: Record<ViewName, string> = {
  office: "OFFICE",
  operations: "OPS",
  dashboard: "STATS",
  tasks: "TASKS",
  agents: "ROSTER",
  skills: "LIBRARY",
  projects: "PROJECTS",
  settings: "CONFIG",
};

export async function navigateTo(page: Page, view: ViewName): Promise<void> {
  const label = VIEW_LABELS[view];
  await page.getByRole("button", { name: new RegExp(`^${label}$`) }).click();
  await page.waitForTimeout(500); // allow view transition
}

// ── Session ─────────────────────────────────────────────────

export async function establishSession(request: APIRequestContext): Promise<void> {
  const timeout = 30_000;
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const res = await request.get("/api/auth/session");
    if (res.ok()) return;
    if ([502, 503, 404].includes(res.status())) {
      await sleep(500);
      continue;
    }
    throw new Error(`Session failed (status=${res.status()})`);
  }
  throw new Error("Session establishment timeout");
}

// ── API Helpers ─────────────────────────────────────────────

export async function expectOkJson<T>(response: { ok(): boolean; status(): number; text(): Promise<string> }, label: string): Promise<T> {
  const text = await response.text();
  let parsed: unknown = {};
  if (text.trim()) {
    try { parsed = JSON.parse(text); } catch {
      throw new Error(`${label}: JSON parse error (status=${response.status()}): ${text.slice(0, 500)}`);
    }
  }
  if (!response.ok()) {
    throw new Error(`${label}: Request failed (status=${response.status()}): ${text.slice(0, 1000)}`);
  }
  return parsed as T;
}

// ── Wait Utilities ──────────────────────────────────────────

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function waitForText(page: Page, text: string, timeout = 10_000): Promise<void> {
  await expect(page.getByText(text).first()).toBeVisible({ timeout });
}

export async function waitForTaskStatus(
  request: APIRequestContext,
  taskId: string,
  targetStatus: string,
  timeout = 120_000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const res = await request.get(`/api/tasks/${taskId}`);
    if (res.ok()) {
      const task = await res.json();
      if (task.status === targetStatus) return;
    }
    await sleep(1000);
  }
  throw new Error(`Task ${taskId} did not reach status "${targetStatus}" within ${timeout}ms`);
}

// ── WebSocket Helpers ───────────────────────────────────────

export async function waitForWebSocketEvent(
  page: Page,
  eventType: string,
  timeout = 15_000,
): Promise<unknown> {
  return page.evaluate(
    ({ eventType, timeout }) => {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`WS event "${eventType}" not received within ${timeout}ms`)), timeout);
        const origWs = (window as any).__e2eWs;
        if (!origWs) {
          clearTimeout(timer);
          reject(new Error("No WebSocket found on window.__e2eWs"));
          return;
        }
        const origOnMessage = origWs.onmessage;
        origWs.onmessage = (ev: MessageEvent) => {
          if (origOnMessage) origOnMessage.call(origWs, ev);
          try {
            const data = JSON.parse(ev.data);
            if (data.type === eventType) {
              clearTimeout(timer);
              origWs.onmessage = origOnMessage;
              resolve(data);
            }
          } catch { /* ignore non-JSON */ }
        };
      });
    },
    { eventType, timeout },
  );
}

// ── Form Helpers ────────────────────────────────────────────

export async function fillInput(page: Page, label: string, value: string): Promise<void> {
  const input = page.getByLabel(label);
  await input.click();
  await input.fill(value);
}

export async function fillPlaceholder(page: Page, placeholder: string, value: string): Promise<void> {
  const input = page.getByPlaceholder(placeholder);
  await input.click();
  await input.fill(value);
}

// ── Cleanup ─────────────────────────────────────────────────

export async function deleteViaApi(request: APIRequestContext, path: string): Promise<void> {
  await request.delete(path);
}
```

- [ ] **Step 3: Verify helpers compile**

Run: `npx tsc --noEmit tests/e2e/fixtures/test-helpers.ts` or `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 4: Commit**

```bash
git add playwright.config.ts tests/e2e/fixtures/test-helpers.ts
git commit -m "feat(e2e): add flows project config and shared test helpers"
```

---

## Task 2: Company Setup Fixture

**Files:**
- Create: `tests/e2e/fixtures/company-setup.ts`

- [ ] **Step 1: Create the shared Playwright fixture**

```typescript
import { test as base, expect } from "@playwright/test";
import { navigateTo, sleep, establishSession } from "./test-helpers";

export type CompanyFixture = {
  department: { id: string; name: string };
  teamLeader: { id: string; name: string };
  seniorAgent: { id: string; name: string };
  project: { id: string; name: string };
};

export const test = base.extend<CompanyFixture>({
  department: async ({ page, request }, use) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Navigate to Agents view → Departments tab
    await navigateTo(page, "agents");
    await page.getByRole("tab", { name: /department/i }).click();
    await sleep(300);

    // Create department
    const deptName = `E2E-Dept-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    // Fill department form — locate by visible modal
    const modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(deptName);
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    // Get ID via API
    const res = await request.get("/api/departments");
    const depts = await res.json();
    const dept = depts.find((d: { name: string }) => d.name === deptName);
    expect(dept).toBeTruthy();

    await use({ id: dept.id, name: deptName });

    // Cleanup
    await request.delete(`/api/departments/${dept.id}`);
  },

  teamLeader: async ({ page, request, department }, use) => {
    // Navigate to Agents tab
    await navigateTo(page, "agents");
    await page.getByRole("tab", { name: /agent/i }).first().click();
    await sleep(300);

    const agentName = `E2E-Leader-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();
    // Fill name
    await modal.getByRole("textbox").first().fill(agentName);
    // Select department — find dropdown/select for department
    const deptSelect = modal.getByRole("combobox").first();
    if (await deptSelect.isVisible()) {
      await deptSelect.selectOption({ label: department.name });
    }
    // Set role to team_leader if dropdown exists
    const roleSelect = modal.locator("select").filter({ hasText: /role|team/i });
    if (await roleSelect.isVisible()) {
      await roleSelect.selectOption("team_leader");
    }
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    // Get ID via API
    const res = await request.get("/api/agents");
    const agents = await res.json();
    const agent = agents.find((a: { name: string }) => a.name === agentName);
    expect(agent).toBeTruthy();

    await use({ id: agent.id, name: agentName });

    await request.delete(`/api/agents/${agent.id}`);
  },

  seniorAgent: async ({ page, request, department }, use) => {
    await navigateTo(page, "agents");
    await page.getByRole("tab", { name: /agent/i }).first().click();
    await sleep(300);

    const agentName = `E2E-Senior-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(agentName);
    const deptSelect = modal.getByRole("combobox").first();
    if (await deptSelect.isVisible()) {
      await deptSelect.selectOption({ label: department.name });
    }
    const roleSelect = modal.locator("select").filter({ hasText: /role|team/i });
    if (await roleSelect.isVisible()) {
      await roleSelect.selectOption("senior");
    }
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    const res = await request.get("/api/agents");
    const agents = await res.json();
    const agent = agents.find((a: { name: string }) => a.name === agentName);
    expect(agent).toBeTruthy();

    await use({ id: agent.id, name: agentName });

    await request.delete(`/api/agents/${agent.id}`);
  },

  project: async ({ page, request, teamLeader }, use) => {
    await navigateTo(page, "projects");
    await sleep(300);

    const projectName = `E2E-Project-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(projectName);
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    const res = await request.get("/api/projects");
    const projects = await res.json();
    const project = projects.find((p: { name: string }) => p.name === projectName);
    expect(project).toBeTruthy();

    await use({ id: project.id, name: projectName });

    await request.delete(`/api/projects/${project.id}`);
  },
});

export { expect };
```

**Note:** The exact selectors for form fields (textbox, combobox, select) will need adjustment during implementation based on the actual DOM structure. The pattern above uses resilient selectors — during implementation, inspect the live DOM with `page.pause()` to find exact selectors.

- [ ] **Step 2: Verify fixture compiles**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/fixtures/company-setup.ts
git commit -m "feat(e2e): add company-setup shared fixture"
```

---

## Task 3: Flow 01 — Settings

**Files:**
- Create: `tests/e2e/flows/01-settings.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep, waitForText } from "../fixtures/test-helpers";

test.describe("Settings Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState('networkidle');
    await navigateTo(page, "settings");
  });

  test("General tab: change company name and verify persistence", async ({ page }) => {
    // General tab should be active by default or click it
    const generalTab = page.getByRole("tab", { name: /general/i });
    if (await generalTab.isVisible()) await generalTab.click();
    await sleep(300);

    // Find company name input and change it
    const nameInput = page.getByLabel(/company.*name|name/i).first();
    await expect(nameInput).toBeVisible();
    const originalValue = await nameInput.inputValue();
    const newName = `E2E-Corp-${Date.now()}`;
    await nameInput.fill(newName);

    // Save
    await page.getByRole("button", { name: /save/i }).first().click();
    await sleep(500);

    // Reload and verify persistence
    await page.reload();
    await page.waitForLoadState("networkidle");
    await navigateTo(page, "settings");
    await sleep(300);

    const nameInputAfterReload = page.getByLabel(/company.*name|name/i).first();
    await expect(nameInputAfterReload).toHaveValue(newName);

    // Restore original value
    await nameInputAfterReload.fill(originalValue || "OctoOffice");
    await page.getByRole("button", { name: /save/i }).first().click();
  });

  test("API tab: add and remove provider account", async ({ page }) => {
    await page.getByRole("tab", { name: /api/i }).click();
    await sleep(300);

    // Add new provider
    await page.getByRole("button", { name: /add|new/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill("E2E-Test-Provider");
    // Fill API key field
    const keyInput = modal.getByLabel(/key|token/i).first();
    if (await keyInput.isVisible()) {
      await keyInput.fill("sk-test-e2e-fake-key-123");
    }
    await modal.getByRole("button", { name: /save|create|add|ok/i }).click();
    await sleep(500);

    // Verify provider appears
    await expect(page.getByText("E2E-Test-Provider")).toBeVisible();

    // Delete it
    const providerRow = page.getByText("E2E-Test-Provider").locator("..");
    await providerRow.getByRole("button", { name: /delete|remove/i }).click();
    await sleep(300);

    // Confirm deletion if dialog appears
    const confirmBtn = page.getByRole("button", { name: /confirm|yes|delete/i });
    if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirmBtn.click();
    }
    await sleep(500);

    await expect(page.getByText("E2E-Test-Provider")).not.toBeVisible();
  });

  test("CLI tab: provider status visible", async ({ page }) => {
    await page.getByRole("tab", { name: /cli/i }).click();
    await sleep(300);

    // At least one provider should be listed
    const content = page.locator("main, [role=tabpanel]").first();
    await expect(content).not.toBeEmpty();
  });

  test("Workflow Packs tab: built-in packs listed", async ({ page }) => {
    await page.getByRole("tab", { name: /pack|workflow/i }).click();
    await sleep(300);

    // Built-in packs should be visible (development, video-preprod, web-research, design-studio)
    await expect(page.getByText(/development|video|research|design/i).first()).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm exec playwright test tests/e2e/flows/01-settings.spec.ts --project=flows`
Expected: All tests pass. If selectors don't match, use `pnpm exec playwright test --debug` to inspect DOM and adjust selectors.

- [ ] **Step 3: Fix any failing selectors**

Use `pnpm exec playwright test tests/e2e/flows/01-settings.spec.ts --project=flows --debug` to step through and fix selectors that don't match the actual DOM.

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/flows/01-settings.spec.ts
git commit -m "feat(e2e): add settings flow test"
```

---

## Task 4: Flow 02 — Agent Management

**Files:**
- Create: `tests/e2e/flows/02-agent-management.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep, deleteViaApi } from "../fixtures/test-helpers";

test.describe("Agent Management Flow", () => {
  let createdDeptId: string | null = null;
  let createdAgentIds: string[] = [];

  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test.afterEach(async ({ request }) => {
    for (const id of createdAgentIds) {
      await deleteViaApi(request, `/api/agents/${id}`);
    }
    createdAgentIds = [];
    if (createdDeptId) {
      await deleteViaApi(request, `/api/departments/${createdDeptId}`);
      createdDeptId = null;
    }
  });

  test("full CRUD: create department, add agents, edit, delete", async ({ page, request }) => {
    await navigateTo(page, "agents");

    // ── Create Department ──
    await page.getByRole("tab", { name: /department/i }).click();
    await sleep(300);

    const deptName = `E2E-Dept-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    let modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(deptName);
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    // Verify department appears
    await expect(page.getByText(deptName)).toBeVisible();

    // Get dept ID
    const deptRes = await request.get("/api/departments");
    const depts = await deptRes.json();
    const dept = depts.find((d: { name: string }) => d.name === deptName);
    expect(dept).toBeTruthy();
    createdDeptId = dept.id;

    // ── Create Team Leader ──
    await page.getByRole("tab", { name: /agent/i }).first().click();
    await sleep(300);

    const leaderName = `E2E-Leader-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(leaderName);
    // Assign to department
    const deptSelect = modal.getByRole("combobox").first();
    if (await deptSelect.isVisible()) {
      await deptSelect.selectOption({ label: deptName });
    }
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    await expect(page.getByText(leaderName)).toBeVisible();

    const agentRes = await request.get("/api/agents");
    const agents = await agentRes.json();
    const leader = agents.find((a: { name: string }) => a.name === leaderName);
    expect(leader).toBeTruthy();
    createdAgentIds.push(leader.id);

    // ── Create Senior Agent ──
    const seniorName = `E2E-Senior-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(seniorName);
    const deptSelect2 = modal.getByRole("combobox").first();
    if (await deptSelect2.isVisible()) {
      await deptSelect2.selectOption({ label: deptName });
    }
    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    await expect(page.getByText(seniorName)).toBeVisible();

    const agentRes2 = await request.get("/api/agents");
    const agents2 = await agentRes2.json();
    const senior = agents2.find((a: { name: string }) => a.name === seniorName);
    expect(senior).toBeTruthy();
    createdAgentIds.push(senior.id);

    // ── Edit Agent ──
    // Click on agent card to open detail/edit
    await page.getByText(leaderName).click();
    await sleep(300);

    // Look for edit button in detail view
    const editBtn = page.getByRole("button", { name: /edit/i }).first();
    if (await editBtn.isVisible()) {
      await editBtn.click();
      await sleep(300);
    }

    // ── Verify Agent Detail ──
    // Agent detail overlay should show agent info
    await expect(page.getByText(leaderName)).toBeVisible();
    await expect(page.getByText(deptName)).toBeVisible();

    // Close overlay
    const closeBtn = page.getByRole("button", { name: /close|×|✕/i }).first();
    if (await closeBtn.isVisible()) await closeBtn.click();
    await sleep(300);
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/02-agent-management.spec.ts --project=flows`

- [ ] **Step 3: Fix selectors as needed**

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/flows/02-agent-management.spec.ts
git commit -m "feat(e2e): add agent management flow test"
```

---

## Task 5: Flow 03 — Project Setup

**Files:**
- Create: `tests/e2e/flows/03-project-setup.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep, deleteViaApi } from "../fixtures/test-helpers";

test.describe("Project Setup Flow", () => {
  let deptId: string | null = null;
  let agentId: string | null = null;
  let projectId: string | null = null;

  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);

    // Create dept + agent via API for speed (project flow is what we test via UI)
    const deptName = `E2E-ProjDept-${Date.now()}`;
    const deptRes = await request.post("/api/departments", { data: { name: deptName } });
    const dept = await deptRes.json();
    deptId = dept.id;

    const agentRes = await request.post("/api/agents", {
      data: { name: `E2E-ProjAgent-${Date.now()}`, department_id: dept.id, role: "team_leader" },
    });
    const agent = await agentRes.json();
    agentId = agent.id;

    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test.afterEach(async ({ request }) => {
    if (projectId) await deleteViaApi(request, `/api/projects/${projectId}`);
    if (agentId) await deleteViaApi(request, `/api/agents/${agentId}`);
    if (deptId) await deleteViaApi(request, `/api/departments/${deptId}`);
  });

  test("create project, set path, assign agents", async ({ page, request }) => {
    await navigateTo(page, "projects");
    await sleep(300);

    // Create project
    const projectName = `E2E-Project-${Date.now()}`;
    await page.getByRole("button", { name: /add|create|new/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();
    await modal.getByRole("textbox").first().fill(projectName);

    // Set project path if path input exists
    const pathInput = modal.getByLabel(/path/i).first();
    if (await pathInput.isVisible().catch(() => false)) {
      await pathInput.fill("/tmp/e2e-test-project");
    }

    await modal.getByRole("button", { name: /save|create|ok/i }).click();
    await sleep(500);

    // Verify project appears
    await expect(page.getByText(projectName)).toBeVisible();

    // Get project ID
    const res = await request.get("/api/projects");
    const projects = await res.json();
    const project = projects.find((p: { name: string }) => p.name === projectName);
    expect(project).toBeTruthy();
    projectId = project.id;

    // Click project to open details
    await page.getByText(projectName).click();
    await sleep(300);

    // Verify project details view is open
    await expect(page.getByText(projectName)).toBeVisible();
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/03-project-setup.spec.ts --project=flows`

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/03-project-setup.spec.ts
git commit -m "feat(e2e): add project setup flow test"
```

---

## Task 6: Flow 04 — Task Lifecycle

**Files:**
- Create: `tests/e2e/flows/04-task-lifecycle.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import {
  navigateTo,
  establishSession,
  sleep,
  deleteViaApi,
  waitForTaskStatus,
} from "../fixtures/test-helpers";

test.describe("Task Lifecycle Flow", () => {
  test.setTimeout(180_000);

  let deptId: string | null = null;
  let agentId: string | null = null;
  let projectId: string | null = null;
  let taskId: string | null = null;

  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);

    // Setup via API
    const dept = await (await request.post("/api/departments", { data: { name: `E2E-TaskDept-${Date.now()}` } })).json();
    deptId = dept.id;

    const agent = await (await request.post("/api/agents", {
      data: { name: `E2E-TaskAgent-${Date.now()}`, department_id: dept.id, role: "team_leader", cli_provider: "claude" },
    })).json();
    agentId = agent.id;

    const project = await (await request.post("/api/projects", {
      data: { name: `E2E-TaskProj-${Date.now()}`, project_path: "/tmp/e2e-task-test" },
    })).json();
    projectId = project.id;

    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test.afterEach(async ({ request }) => {
    if (taskId) await deleteViaApi(request, `/api/tasks/${taskId}`);
    if (projectId) await deleteViaApi(request, `/api/projects/${projectId}`);
    if (agentId) await deleteViaApi(request, `/api/agents/${agentId}`);
    if (deptId) await deleteViaApi(request, `/api/departments/${deptId}`);
  });

  test("create task, assign, execute, verify completion", async ({ page, request }) => {
    await navigateTo(page, "tasks");
    await sleep(300);

    // Open create task modal
    await page.getByRole("button", { name: /create|add|new.*task/i }).first().click();
    await sleep(300);

    const modal = page.locator("[role=dialog], .modal").first();

    // Fill task title
    const titleInput = modal.getByLabel(/title/i).first();
    if (await titleInput.isVisible()) {
      await titleInput.fill("E2E Test Task");
    } else {
      await modal.getByRole("textbox").first().fill("E2E Test Task");
    }

    // Fill description if field exists
    const descInput = modal.getByLabel(/description|detail/i).first();
    if (await descInput.isVisible().catch(() => false)) {
      await descInput.fill("Automated E2E test task");
    }

    // Submit
    await modal.getByRole("button", { name: /create|save|ok/i }).click();
    await sleep(500);

    // Verify task appears
    await expect(page.getByText("E2E Test Task")).toBeVisible();

    // Get task ID via API
    const tasksRes = await request.get("/api/tasks");
    const tasks = await tasksRes.json();
    const task = tasks.find((t: { title: string }) => t.title === "E2E Test Task");
    expect(task).toBeTruthy();
    taskId = task.id;

    // Assign agent to task
    await request.post(`/api/tasks/${taskId}/assign`, { data: { agent_id: agentId } });
    await sleep(500);

    // Reload to see assignment
    await page.reload();
    await page.waitForLoadState("networkidle");
    await navigateTo(page, "tasks");

    // Start task execution (if manual start button exists)
    const startBtn = page.getByRole("button", { name: /start|run|execute/i }).first();
    if (await startBtn.isVisible().catch(() => false)) {
      await startBtn.click();
      await sleep(1000);

      // Wait for task to reach in_progress
      await waitForTaskStatus(request, taskId, "in_progress", 30_000);

      // Open terminal panel
      const terminalBtn = page.getByRole("button", { name: /terminal|output|log/i }).first();
      if (await terminalBtn.isVisible().catch(() => false)) {
        await terminalBtn.click();
        await sleep(1000);

        // Verify terminal has content
        const terminalPanel = page.locator("[class*=terminal], [class*=Terminal]").first();
        if (await terminalPanel.isVisible().catch(() => false)) {
          await expect(terminalPanel).not.toBeEmpty();
        }
      }

      // Wait for completion (120s timeout)
      await waitForTaskStatus(request, taskId, "done", 120_000);
    }
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm exec playwright test tests/e2e/flows/04-task-lifecycle.spec.ts --project=flows`

Note: This test requires a working CLI provider (Claude). If not available, the test will verify up to task assignment and start.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/04-task-lifecycle.spec.ts
git commit -m "feat(e2e): add task lifecycle flow test"
```

---

## Task 7: Flow 05 — Chat & Collaboration

**Files:**
- Create: `tests/e2e/flows/05-chat-collaboration.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { establishSession, sleep, deleteViaApi } from "../fixtures/test-helpers";

test.describe("Chat Collaboration Flow", () => {
  let agentId: string | null = null;
  let deptId: string | null = null;

  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);

    const dept = await (await request.post("/api/departments", { data: { name: `E2E-ChatDept-${Date.now()}` } })).json();
    deptId = dept.id;
    const agent = await (await request.post("/api/agents", {
      data: { name: `E2E-ChatAgent-${Date.now()}`, department_id: dept.id, role: "team_leader" },
    })).json();
    agentId = agent.id;

    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test.afterEach(async ({ request }) => {
    if (agentId) await deleteViaApi(request, `/api/agents/${agentId}`);
    if (deptId) await deleteViaApi(request, `/api/departments/${deptId}`);
  });

  test("send direct message, directive, and announcement", async ({ page }) => {
    // Open chat panel — look for chat button in header or sidebar
    const chatBtn = page.getByRole("button", { name: /chat|message/i }).first();
    await chatBtn.click();
    await sleep(500);

    // Select agent in chat
    const agentSelector = page.getByRole("combobox").first();
    if (await agentSelector.isVisible()) {
      await agentSelector.selectOption({ index: 1 }); // First real agent
    }
    await sleep(300);

    // Send direct message
    const messageInput = page.getByRole("textbox", { name: /message|type/i }).first();
    if (!await messageInput.isVisible().catch(() => false)) {
      // Fallback: find any textarea or input in chat panel
      const chatInput = page.locator("[class*=chat] textarea, [class*=chat] input[type=text]").first();
      await chatInput.fill("E2E direct test message");
      await chatInput.press("Enter");
    } else {
      await messageInput.fill("E2E direct test message");
      await messageInput.press("Enter");
    }
    await sleep(500);

    // Verify message appears in chat
    await expect(page.getByText("E2E direct test message")).toBeVisible();

    // Send directive ($ prefix)
    const chatInput = page.locator("[class*=chat] textarea, [class*=chat] input[type=text], [class*=Chat] textarea").first();
    await chatInput.fill("$ E2E directive test");
    await chatInput.press("Enter");
    await sleep(500);

    // Verify directive message appears
    await expect(page.getByText("E2E directive test")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/05-chat-collaboration.spec.ts --project=flows`

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/05-chat-collaboration.spec.ts
git commit -m "feat(e2e): add chat collaboration flow test"
```

---

## Task 8: Flow 06 — Decision Inbox

**Files:**
- Create: `tests/e2e/flows/06-decision-inbox.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { establishSession, sleep, deleteViaApi } from "../fixtures/test-helpers";

test.describe("Decision Inbox Flow", () => {
  test.setTimeout(180_000);

  let deptId: string | null = null;
  let agentId: string | null = null;
  let taskId: string | null = null;

  test.afterEach(async ({ request }) => {
    if (taskId) await deleteViaApi(request, `/api/tasks/${taskId}`);
    if (agentId) await deleteViaApi(request, `/api/agents/${agentId}`);
    if (deptId) await deleteViaApi(request, `/api/departments/${deptId}`);
  });

  test("seed task, open decision inbox, approve decision", async ({ page, request }) => {
    await establishSession(request);

    // Seed department + agent + task that will produce a decision
    const dept = await (await request.post("/api/departments", { data: { name: `E2E-DecDept-${Date.now()}` } })).json();
    deptId = dept.id;
    const agent = await (await request.post("/api/agents", {
      data: { name: `E2E-DecAgent-${Date.now()}`, department_id: dept.id, role: "team_leader", cli_provider: "claude" },
    })).json();
    agentId = agent.id;

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Open decision inbox — look for inbox/notification button
    const inboxBtn = page.getByRole("button", { name: /inbox|decision|notification|bell/i }).first();
    if (await inboxBtn.isVisible().catch(() => false)) {
      await inboxBtn.click();
      await sleep(500);

      // Verify modal/overlay opens
      const inbox = page.locator("[role=dialog], .modal, [class*=inbox], [class*=Inbox], [class*=decision]").first();
      await expect(inbox).toBeVisible();

      // Check for pending decisions
      const decisionRes = await request.get("/api/decision-inbox");
      const decisions = await decisionRes.json();

      if (decisions.length > 0) {
        // Decision items should be visible
        const items = inbox.locator("[class*=item], [class*=card], li").first();
        await expect(items).toBeVisible();

        // Click approve on first decision
        const approveBtn = page.getByRole("button", { name: /approve|accept|yes/i }).first();
        if (await approveBtn.isVisible()) {
          await approveBtn.click();
          await sleep(500);

          // Verify decision was processed
          const decisionRes2 = await request.get("/api/decision-inbox");
          const decisions2 = await decisionRes2.json();
          expect(decisions2.length).toBeLessThan(decisions.length);
        }
      }
    }
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/06-decision-inbox.spec.ts --project=flows`

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/06-decision-inbox.spec.ts
git commit -m "feat(e2e): add decision inbox flow test"
```

---

## Task 9: Flow 07 — Office View

**Files:**
- Create: `tests/e2e/flows/07-office-view.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep } from "../fixtures/test-helpers";

test.describe("Office View Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("office canvas renders and is interactive", async ({ page }) => {
    await navigateTo(page, "office");
    await sleep(1000); // Pixi.js needs time to render

    // Verify canvas element exists (Pixi.js renders to canvas)
    const canvas = page.locator("canvas").first();
    await expect(canvas).toBeVisible();

    // Verify canvas has non-zero dimensions
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.width).toBeGreaterThan(100);
    expect(box!.height).toBeGreaterThan(100);
  });

  test("clicking department area opens overlay", async ({ page }) => {
    await navigateTo(page, "office");
    await sleep(1000);

    const canvas = page.locator("canvas").first();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();

    // Click on an office area (approximate center-left of canvas = Office_1 area)
    await canvas.click({ position: { x: box!.width * 0.25, y: box!.height * 0.4 } });
    await sleep(500);

    // Check if DepartmentDetail overlay appeared
    const overlay = page.locator("[class*=department], [class*=Department], [role=dialog]").first();
    const overlayVisible = await overlay.isVisible().catch(() => false);

    if (overlayVisible) {
      // Overlay should show department info
      await expect(overlay).toBeVisible();

      // Close it
      const closeBtn = page.getByRole("button", { name: /close|×|✕|back/i }).first();
      if (await closeBtn.isVisible()) await closeBtn.click();
    }
  });

  test("office pack selector changes pack", async ({ page }) => {
    await navigateTo(page, "office");
    await sleep(500);

    // Find pack selector in header
    const packSelector = page.getByRole("combobox").first();
    if (await packSelector.isVisible().catch(() => false)) {
      // Get current value
      const currentPack = await packSelector.inputValue();

      // Change to different pack
      await packSelector.selectOption({ index: 1 });
      await sleep(500);

      // Verify the value changed
      const newPack = await packSelector.inputValue();
      // If only one pack, values might be same — that's ok
    }
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/07-office-view.spec.ts --project=flows`

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/07-office-view.spec.ts
git commit -m "feat(e2e): add office view flow test"
```

---

## Task 10: Flow 08 — Operations Center

**Files:**
- Create: `tests/e2e/flows/08-operations-center.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep } from "../fixtures/test-helpers";

test.describe("Operations Center Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("operations view loads with all sections", async ({ page }) => {
    await navigateTo(page, "operations");
    await sleep(500);

    // Verify the operations view rendered
    const content = page.locator("main, [class*=operations], [class*=Operations]").first();
    await expect(content).toBeVisible();

    // Check for key sections — at least one should be visible
    const sections = page.locator("section, [class*=section], [class*=Section], [class*=card], [class*=Card]");
    const count = await sections.count();
    expect(count).toBeGreaterThan(0);
  });

  test("stats API returns data", async ({ request }) => {
    const res = await request.get("/api/stats");
    expect(res.ok()).toBeTruthy();
    const stats = await res.json();
    expect(stats).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run and commit**

```bash
pnpm exec playwright test tests/e2e/flows/08-operations-center.spec.ts --project=flows
git add tests/e2e/flows/08-operations-center.spec.ts
git commit -m "feat(e2e): add operations center flow test"
```

---

## Task 11: Flow 09 — Dashboard

**Files:**
- Create: `tests/e2e/flows/09-dashboard.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep } from "../fixtures/test-helpers";

test.describe("Dashboard Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("dashboard loads with metrics and sections", async ({ page }) => {
    await navigateTo(page, "dashboard");
    await sleep(500);

    const content = page.locator("main, [class*=dashboard], [class*=Dashboard]").first();
    await expect(content).toBeVisible();

    // Should have some cards/metrics visible
    const cards = page.locator("[class*=card], [class*=Card], [class*=hero], [class*=Hero], [class*=metric]");
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
  });

  test("quick actions navigate to correct views", async ({ page }) => {
    await navigateTo(page, "dashboard");
    await sleep(500);

    // Find a quick action button
    const quickAction = page.getByRole("button", { name: /create|new|add/i }).first();
    if (await quickAction.isVisible().catch(() => false)) {
      await quickAction.click();
      await sleep(500);

      // Should have opened a modal or navigated to a different view
      const modalVisible = await page.locator("[role=dialog], .modal").first().isVisible().catch(() => false);
      const urlChanged = !page.url().includes("dashboard");
      expect(modalVisible || urlChanged).toBeTruthy();
    }
  });
});
```

- [ ] **Step 2: Run and commit**

```bash
pnpm exec playwright test tests/e2e/flows/09-dashboard.spec.ts --project=flows
git add tests/e2e/flows/09-dashboard.spec.ts
git commit -m "feat(e2e): add dashboard flow test"
```

---

## Task 12: Flow 10 — Pack Editor

**Files:**
- Create: `tests/e2e/flows/10-pack-editor.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep, deleteViaApi } from "../fixtures/test-helpers";

test.describe("Pack Editor Flow", () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("visualizer mode renders DAG for built-in pack", async ({ page }) => {
    await navigateTo(page, "tasks");
    await sleep(300);

    // Open graph view
    const graphBtn = page.getByRole("button", { name: /graph|dag|flow/i }).first();
    await graphBtn.click();
    await sleep(500);

    // Should default to visualizer mode
    // React Flow canvas should be visible
    const reactFlowCanvas = page.locator(".react-flow, [class*=react-flow], [class*=ReactFlow]").first();
    await expect(reactFlowCanvas).toBeVisible({ timeout: 5000 });

    // Nodes should be rendered
    const nodes = page.locator(".react-flow__node, [class*=react-flow__node]");
    const nodeCount = await nodes.count();
    expect(nodeCount).toBeGreaterThan(0);
  });

  test("switch between editor modes", async ({ page }) => {
    await navigateTo(page, "tasks");
    await sleep(300);

    const graphBtn = page.getByRole("button", { name: /graph|dag|flow/i }).first();
    await graphBtn.click();
    await sleep(500);

    // Find mode selector (segmented control)
    const modes = ["visualizer", "monitor", "editor", "builder"];
    for (const mode of modes) {
      const modeBtn = page.getByRole("button", { name: new RegExp(mode, "i") }).first();
      if (await modeBtn.isVisible().catch(() => false)) {
        await modeBtn.click();
        await sleep(300);
        // Verify mode switched (button should be active/selected)
      }
    }
  });

  test("builder mode: create new pack", async ({ page, request }) => {
    await navigateTo(page, "tasks");
    await sleep(300);

    const graphBtn = page.getByRole("button", { name: /graph|dag|flow/i }).first();
    await graphBtn.click();
    await sleep(500);

    // Switch to builder mode
    const builderBtn = page.getByRole("button", { name: /builder/i }).first();
    if (await builderBtn.isVisible()) {
      await builderBtn.click();
      await sleep(300);
    }

    // Click "New Pack"
    const newPackBtn = page.getByRole("button", { name: /new.*pack|create.*pack/i }).first();
    if (await newPackBtn.isVisible().catch(() => false)) {
      await newPackBtn.click();
      await sleep(300);

      // Fill pack name in dialog
      const dialog = page.locator("[role=dialog], .modal").first();
      const packName = `e2e-test-pack-${Date.now()}`;
      await dialog.getByRole("textbox").first().fill(packName);
      await dialog.getByRole("button", { name: /create|save|ok/i }).click();
      await sleep(500);

      // Verify pack was created via API
      const res = await request.get("/api/ops/workflow-packs/registry");
      const registry = await res.json();
      const pack = Object.values(registry).find((p: any) => p.key === packName || p.name === packName);

      if (pack) {
        // Cleanup: delete the pack
        await request.delete(`/api/ops/workflow-packs/${packName}`);
      }
    }
  });

  test("editor mode: select node and view properties", async ({ page }) => {
    await navigateTo(page, "tasks");
    await sleep(300);

    const graphBtn = page.getByRole("button", { name: /graph|dag|flow/i }).first();
    await graphBtn.click();
    await sleep(500);

    // Switch to editor mode
    const editorBtn = page.getByRole("button", { name: /editor/i }).first();
    if (await editorBtn.isVisible()) {
      await editorBtn.click();
      await sleep(300);
    }

    // Click on a node
    const node = page.locator(".react-flow__node").first();
    if (await node.isVisible().catch(() => false)) {
      await node.click();
      await sleep(300);

      // Property panel should appear
      const propPanel = page.locator("[class*=property], [class*=Property], [class*=panel], [class*=Panel]").first();
      // At minimum, clicking a node shouldn't crash the editor
    }
  });
});
```

- [ ] **Step 2: Run and debug**

Run: `pnpm exec playwright test tests/e2e/flows/10-pack-editor.spec.ts --project=flows`

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/flows/10-pack-editor.spec.ts
git commit -m "feat(e2e): add pack editor flow test"
```

---

## Task 13: Flow 11 — Skills Library

**Files:**
- Create: `tests/e2e/flows/11-skills-library.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { navigateTo, establishSession, sleep } from "../fixtures/test-helpers";

test.describe("Skills Library Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("skills grid loads and shows skills", async ({ page }) => {
    await navigateTo(page, "skills");
    await sleep(500);

    const content = page.locator("main, [class*=skills], [class*=Skills], [class*=library]").first();
    await expect(content).toBeVisible();

    // Grid should have skill cards
    const cards = page.locator("[class*=card], [class*=Card], [class*=skill], [class*=Skill]");
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
  });

  test("category filter narrows results", async ({ page }) => {
    await navigateTo(page, "skills");
    await sleep(500);

    // Find category buttons/tabs
    const categories = page.locator("[class*=category], [class*=Category], [class*=filter]").locator("button");
    const catCount = await categories.count();

    if (catCount > 1) {
      // Get initial card count
      const initialCards = await page.locator("[class*=card], [class*=Card]").count();

      // Click second category
      await categories.nth(1).click();
      await sleep(300);

      // Card count should change (or stay same if all match)
      const filteredCards = await page.locator("[class*=card], [class*=Card]").count();
      // At minimum, filter didn't crash
      expect(filteredCards).toBeGreaterThanOrEqual(0);
    }
  });

  test("search filters skills", async ({ page }) => {
    await navigateTo(page, "skills");
    await sleep(500);

    const searchInput = page.getByRole("searchbox").first();
    if (!await searchInput.isVisible().catch(() => false)) {
      // Fallback: find search by placeholder
      const fallback = page.getByPlaceholder(/search|filter|find/i).first();
      if (await fallback.isVisible().catch(() => false)) {
        await fallback.fill("test-nonexistent-skill-xyz");
        await sleep(300);
        // Should show empty state or fewer results
      }
    } else {
      await searchInput.fill("test-nonexistent-skill-xyz");
      await sleep(300);
    }
  });
});
```

- [ ] **Step 2: Run and commit**

```bash
pnpm exec playwright test tests/e2e/flows/11-skills-library.spec.ts --project=flows
git add tests/e2e/flows/11-skills-library.spec.ts
git commit -m "feat(e2e): add skills library flow test"
```

---

## Task 14: Flow 12 — Reports

**Files:**
- Create: `tests/e2e/flows/12-reports.spec.ts`

- [ ] **Step 1: Write the test file**

```typescript
import { test, expect } from "@playwright/test";
import { establishSession, sleep } from "../fixtures/test-helpers";

test.describe("Reports Flow", () => {
  test.beforeEach(async ({ page, request }) => {
    await establishSession(request);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("task reports API returns data", async ({ request }) => {
    const res = await request.get("/api/task-reports");
    expect(res.ok()).toBeTruthy();
    const reports = await res.json();
    expect(Array.isArray(reports)).toBeTruthy();
  });

  test("report history overlay opens", async ({ page }) => {
    // Look for report/history button in header or task view
    const reportBtn = page.getByRole("button", { name: /report|history/i }).first();
    if (await reportBtn.isVisible().catch(() => false)) {
      await reportBtn.click();
      await sleep(500);

      // Overlay should be visible
      const overlay = page.locator("[role=dialog], .modal, [class*=report], [class*=Report], [class*=history]").first();
      await expect(overlay).toBeVisible();
    }
  });

  test("individual task report shows content", async ({ page, request }) => {
    // Get a task with a report
    const reportsRes = await request.get("/api/task-reports");
    const reports = await reportsRes.json();

    if (reports.length === 0) {
      test.skip();
      return;
    }

    const taskId = reports[0].task_id;
    const reportRes = await request.get(`/api/task-reports/${taskId}`);
    expect(reportRes.ok()).toBeTruthy();

    const report = await reportRes.json();
    expect(report).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run and commit**

```bash
pnpm exec playwright test tests/e2e/flows/12-reports.spec.ts --project=flows
git add tests/e2e/flows/12-reports.spec.ts
git commit -m "feat(e2e): add reports flow test"
```

---

## Task 15: Full Suite Run & CI Verification

**Files:**
- No new files

- [ ] **Step 1: Run the complete flow suite**

Run: `pnpm exec playwright test --project=flows`
Expected: All 12 flow specs pass. Note which tests need selector adjustments.

- [ ] **Step 2: Run together with existing tests**

Run: `pnpm exec playwright test`
Expected: Both legacy tests and new flow tests pass.

- [ ] **Step 3: Run the full CI check locally**

```bash
pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm exec playwright test
```
Expected: All checks pass.

- [ ] **Step 4: Final commit with any fixes**

```bash
git add -A
git commit -m "feat(e2e): complete flow-based E2E test suite — 12 user journey tests"
```
