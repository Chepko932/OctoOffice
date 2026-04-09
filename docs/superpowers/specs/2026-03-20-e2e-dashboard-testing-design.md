# E2E Dashboard Testing — Design Spec

> Comprehensive flow-based Playwright E2E test suite for the entire OctoOffice UI.

**Date:** 2026-03-20
**Status:** Draft

---

## Overview

The OctoOffice frontend currently has only 3 E2E test files, mostly API-level integration tests. This spec defines a comprehensive browser-based E2E test suite covering all 8 main views, 14+ overlays/modals, 10 settings tabs, and 4 pack editor modes through realistic user-journey flows.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Scope | Entire application (all views, modals, settings) | Full coverage, no blind spots |
| Strategy | Flow-based user journeys | Tests realistic usage patterns, not isolated clicks |
| Backend | Against dev server (`pnpm dev:e2e`) | Simple setup, real DB, real behavior |
| Test Data | Created per UI interaction | No coupling to demo data, tests are self-contained |
| Async Handling | Wait for status changes via polling/WebSocket | True end-to-end verification including agent execution |
| Architecture | Modulare Flows + Shared Fixtures | Independent test files, shared setup via Playwright fixtures |

## Directory Structure

```
tests/e2e/
├── fixtures/
│   ├── company-setup.ts        # Shared fixture: Department + Agents + Project via UI
│   ├── test-helpers.ts         # Wait utilities, navigation, form helpers
│   └── auth.ts                 # Session setup (if needed)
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
├── smoke.spec.ts                # Existing
├── ci-manual-assignment.spec.ts # Existing
└── ci-coverage-gap.spec.ts      # Existing
```

## Shared Fixtures

### Company Setup Fixture (`company-setup.ts`)

Playwright `test.extend<CompanyFixture>()` pattern providing:

```typescript
type CompanyFixture = {
  department: { id: string; name: string };
  teamLeader: { id: string; name: string };
  seniorAgent: { id: string; name: string };
  project: { id: string; name: string };
};
```

- **Setup (`beforeAll`):** Creates Department → Team Leader Agent → Senior Agent → Project, all via UI interaction
- **Teardown (`afterAll`):** Cleanup via API (`DELETE /api/agents/:id`, `/api/departments/:id`, `/api/projects/:id`)
- Each spec file imports the fixture and receives fresh, isolated test data

### Test Helpers (`test-helpers.ts`)

| Helper | Signature | Purpose |
|--------|-----------|---------|
| `waitForTaskStatus` | `(page, taskId, status, timeout=120s)` | Polls task card in UI for status badge, fallback to `/api/tasks/:id` |
| `waitForWebSocketEvent` | `(page, eventType, timeout=15s)` | Registers WS listener via `page.evaluate()`, resolves on first match |
| `navigateTo` | `(page, view: ViewName)` | Clicks sidebar link, waits for view container |
| `fillAndSubmitForm` | `(page, fields)` | Generic form fill helper for modals |
| `expectVisible` | `(page, text, timeout=5s)` | Wrapper for `expect(locator).toBeVisible()` |
| `openOverlay` | `(page, overlayName)` | Opens overlay/modal, waits for animation |
| `expectToastOrNotification` | `(page, text)` | Checks for feedback elements after actions |

## User Flows

### 01 — Settings (`01-settings.spec.ts`)

**Flow:** Settings öffnen → Tabs durchschalten → Werte ändern → Persistenz prüfen

**Steps:**
1. Navigate to Settings
2. **General Tab:** Change company name, switch language, change UI density → page reload → values persisted
3. **API Tab:** Create provider account (name, key) → appears in list → delete → removed
4. **CLI Tab:** Verify provider status display (installed/not installed)
5. **Connectors Tab:** Connector list visible, endpoint editable
6. **Workflow Packs Tab:** Pack list loads, built-in packs visible

**Assertions:** Toast/feedback after save, values survive reload, validation error on empty input

**Timeout:** 60s

---

### 02 — Agent Management (`02-agent-management.spec.ts`)

**Flow:** Department anlegen → Agents erstellen → editieren → löschen

**Steps:**
1. Navigate to Agents view
2. **Departments Tab:** Create new department (name, description) → appears in list
3. **Agents Tab:** Create new agent → assign to department → set role (team_leader)
4. Create second agent (senior) → same department
5. Edit agent: change name, switch CLI provider → changes saved
6. Open Agent Detail overlay → info displayed correctly
7. Delete agent → removed from list
8. Delete department → removed from list

**Assertions:** Full CRUD, department-agent assignment correct, Agent Detail shows right data

**Timeout:** 60s

---

### 03 — Project Setup (`03-project-setup.spec.ts`)

**Flow:** Projekt erstellen → Pfad setzen → Agents zuweisen → editieren

**Steps:**
1. Navigate to Projects view
2. Create new project (name, description)
3. Set project path (Path Picker Dialog)
4. Manually assign agents (Assignment Selector)
5. Edit project: change name, reassign agents
6. Verify project details: assigned agents visible
7. Delete project

**Assertions:** Project in list, path correct, assigned agents visible, full CRUD

**Timeout:** 60s

---

### 04 — Task Lifecycle (`04-task-lifecycle.spec.ts`)

**Flow:** Task erstellen → zuweisen → Ausführung abwarten → Status prüfen → Report

**Steps:**
1. Fixture creates Department + Agent + Project via UI
2. Navigate to Tasks view
3. Open Create Task Modal → enter title, description
4. Pipeline Section: select workflow pack (if applicable)
5. Create task → appears in board as "planned"
6. Assign task (select agent)
7. Start task → status changes to "in_progress" (wait for WebSocket event)
8. Open Terminal Panel → output is streaming
9. Wait for completion (polling with 120s timeout)
10. Status = "done" → task report available
11. Open Report Popup → content present

**Assertions:** Every status transition visible, terminal shows output, report has content

**Timeout:** 180s

---

### 05 — Chat & Collaboration (`05-chat-collaboration.spec.ts`)

**Flow:** Chat öffnen → Nachricht senden → Directive senden → Announcement

**Steps:**
1. Fixture creates agent
2. Open Chat Panel
3. Select agent → send direct message → appears in chat
4. Switch mode to "Directive" ($-prefix) → send → task is created
5. Switch mode to "Announcement" → send → broadcast visible
6. Verify chat history: all messages in correct order
7. Clear chat → history empty

**Assertions:** Messages appear, directive creates task, modes work correctly

**Timeout:** 90s

---

### 06 — Decision Inbox (`06-decision-inbox.spec.ts`)

**Flow:** Task mit Approval-Gate starten → Decision erscheint → Approve/Reject

**Steps:**
1. Fixture: Agent + Project + Task with user_approval phase
2. Start task → agent reaches approval gate
3. Open Decision Inbox Modal → pending decision visible
4. Verify decision details (agent, context, options)
5. Approve → task continues
6. (Second test) Reject → task stops/changes course

**Assertions:** Decision appears promptly, approve/reject affects task progression

**Timeout:** 180s

---

### 07 — Office View (`07-office-view.spec.ts`)

**Flow:** Office laden → Departments klicken → Agent-Positionen prüfen

**Steps:**
1. Navigate to Office view
2. Pixi.js canvas loads (canvas element visible)
3. Click department area → DepartmentDetail overlay opens
4. Agents in department visible with status
5. Close overlay
6. Office Pack Selector in header → switch pack → office updates

**Assertions:** Canvas renders, click interaction works, overlay shows correct data

**Timeout:** 60s

---

### 08 — Operations Center (`08-operations-center.spec.ts`)

**Flow:** Ops öffnen → Monitoring prüfen → Sessions verfolgen

**Steps:**
1. Navigate to Operations
2. Alert Feed visible (empty state = "No alerts")
3. Node Grid loads → server nodes displayed
4. Session Stream: active/past sessions visible
5. If task running: verify live session updates

**Assertions:** All sections render, live updates during active tasks

**Timeout:** 60s

---

### 09 — Dashboard (`09-dashboard.spec.ts`)

**Flow:** Dashboard öffnen → Metriken prüfen → Quick Actions nutzen

**Steps:**
1. Navigate to Dashboard
2. Hero Sections load → metrics visible (agents, tasks, etc.)
3. Ops Sections load → overview correct
4. Quick Actions: click action → navigates to correct view
5. Activity Feed: entries visible (after task creation)

**Assertions:** Numbers > 0 after fixture setup, Quick Actions navigate correctly

**Timeout:** 60s

---

### 10 — Pack Editor (`10-pack-editor.spec.ts`)

**Flow:** Pack Editor öffnen → Modi durchschalten → Pack erstellen → editieren

**Steps:**
1. Navigate to Tasks → click Graph button
2. **Visualizer Mode:** Select built-in pack → DAG renders with nodes/edges
3. **Editor Mode:** Select node → PropertyPanel opens → edit field
4. **YAML Preview:** Preview Panel shows valid YAML
5. **Builder Mode:** "New Pack" → CreatePackDialog → enter name → created
6. Node Palette: drag phase node onto canvas
7. Guidance Editor: enter markdown for phase → save
8. Save pack → validation passes

**Assertions:** Modes switch correctly, nodes render, CRUD works, validation provides feedback

**Timeout:** 120s

---

### 11 — Skills Library (`11-skills-library.spec.ts`)

**Flow:** Skills öffnen → durchsuchen → Skill lernen → Custom Skill erstellen

**Steps:**
1. Navigate to Skills
2. Skills Grid loads → skills visible
3. Use category filter → grid filters
4. Use search → results filter
5. Select skill → Learning Modal opens → click through steps
6. Open Custom Skill Modal → enter name + content → create
7. Custom Skill appears in grid

**Assertions:** Filter/search work, learning flow completes, custom skill persists

**Timeout:** 60s

---

### 12 — Reports (`12-reports.spec.ts`)

**Flow:** Task abschließen → Report ansehen → History prüfen

**Steps:**
1. Fixture: have a completed task (from task-lifecycle or own setup)
2. Open Task Report Popup → markdown report visible
3. Open Report History → report in list
4. Apply filter → list filters correctly
5. Report details: agent, department, timestamp correct

**Assertions:** Report has content, history lists reports, filter works

**Timeout:** 90s

## Playwright Config Changes

```typescript
// playwright.config.ts additions
{
  timeout: 180_000,           // Up from 60s for agent-execution flows
  workers: 1,                 // Sequential — shared DB
  fullyParallel: false,       // Sequential execution
  projects: [
    {
      name: "flows",
      testMatch: "flows/*.spec.ts",
    },
    {
      name: "legacy",
      testMatch: ["smoke.spec.ts", "ci-*.spec.ts"],
    },
  ],
}
```

## Timeout Categories

| Category | Timeout | Reason |
|----------|---------|--------|
| UI-only (Settings, Agents, Skills, Office, Dashboard) | 60s | No agent execution |
| Moderate async (Chat, Reports) | 90s | Some waiting |
| Agent execution (Task Lifecycle, Decision Inbox) | 180s | Agent must start + run |
| Pack Editor | 120s | React Flow + validation |

## CI Integration

- Runs in existing `.github/workflows/ci.yml` pipeline after unit tests
- Same `pnpm dev:e2e` webserver command
- Screenshots + video retained on failure (existing config)
- Trace on first retry (existing config)
- New flows run as separate "flows" project alongside legacy tests

## Out of Scope

- OAuth flows (GitHub device code) — require external service
- ComfyUI integration — requires running ComfyUI instance
- Knowledge/Obsidian sync — requires Obsidian vault
- TTS connector — stub only, no real service
- Mobile responsive testing — separate concern
- Performance/load testing — separate concern
