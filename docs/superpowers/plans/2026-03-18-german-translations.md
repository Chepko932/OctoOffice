# German Translations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add missing German (`de:`) translations to all ~700 LangText objects and positional `tr` wrappers across ~70 frontend source files so German-speaking users see proper German UI text instead of English fallback.

**Architecture:** Two translation patterns exist — Pattern A (add `de:` key to `{ ko, en, ... }` objects) and Pattern B (extend positional `tr(ko, en, ja, zh)` wrappers with a `de` parameter). All 8 groups are independent and can be executed in parallel. A final TypeScript check validates the whole batch.

**Tech Stack:** TypeScript 5.9 (strict), React 19, custom i18n (`src/i18n.ts`), pnpm

**Spec:** `docs/superpowers/specs/2026-03-18-german-translations-design.md`

---

## Glossary (reference for all tasks)

| English | German | | English | German |
|---------|--------|-|---------|--------|
| Agent | Agent | | Save | Speichern |
| Task | Aufgabe | | Cancel | Abbrechen |
| Subtask | Unteraufgabe | | Delete | Löschen |
| Department | Abteilung | | Connect | Verbinden |
| Workflow | Workflow | | Disconnect | Trennen |
| Skill | Skill | | Close | Schließen |
| Provider | Anbieter | | Edit | Bearbeiten |
| Settings | Einstellungen | | Add | Hinzufügen |
| Dashboard | Dashboard | | Remove | Entfernen |
| Report | Bericht | | Create | Erstellen |
| Run (noun) | Ausführung | | Update | Aktualisieren |
| Run (verb) | Ausführen | | Refresh | Aktualisieren |
| Board | Board | | Search | Suchen |
| Status | Status | | Submit | Absenden |
| Project | Projekt | | Confirm | Bestätigen |
| Gateway | Gateway | | Loading | Laden |
| Knowledge | Wissen | | Error | Fehler |
| Planned | Geplant | | Idle | Inaktiv |
| In Progress | In Arbeit | | Working | Aktiv |
| Review | Überprüfung | | Break | Pause |
| Done | Erledigt | | Offline | Offline |
| Pending | Ausstehend | | General | Allgemein |
| Cancelled | Abgebrochen | | Documentation | Dokumentation |
| Collaborating | Zusammenarbeit | | Inbox | Posteingang |

**Formality rule:** Noun/infinitive labels for buttons ("Speichern"). Full sentences in tooltips/confirmations use formal "Sie". Never "du".

**Do not translate:** Agent names, ComfyUI, GitHub, OAuth, CLI, API, URL, JSON.

---

## Pattern A — Adding `de:` to LangText objects

Find objects like `{ ko: "...", en: "...", ja: "...", zh: "..." }` and add `de: "..."`.

Example:
```typescript
// Before
t({ ko: "저장", en: "Save", ja: "保存", zh: "Save" })
// After
t({ ko: "저장", en: "Save", ja: "保存", zh: "Save", de: "Speichern" })
```

## Pattern B — Extending positional `tr` wrappers

**Standard 4-param variant** (ChatPanel.tsx and its children):
```typescript
// Before — in ChatPanel.tsx
const tr = (ko: string, en: string, ja = en, zh = en) => t({ ko, en, ja, zh });
// After
const tr = (ko: string, en: string, ja = en, zh = en, de = en) => t({ ko, en, ja, zh, de });
```
Then add German as the 5th argument at every call site:
```typescript
// Before
tr("저장", "Save", "保存", "Save")
// After
tr("저장", "Save", "保存", "Save", "Speichern")
```
Also update the `Tr` type alias in child files:
```typescript
// Before
type Tr = (ko: string, en: string, ja?: string, zh?: string) => string;
// After
type Tr = (ko: string, en: string, ja?: string, zh?: string, de?: string) => string;
```

**2-param variant** (AgentManager.tsx only):
```typescript
// Before
const tr = (ko: string, en: string) => t({ ko, en, ja: en, zh: en });
// After
const tr = (ko: string, en: string, de = en) => t({ ko, en, ja: en, zh: en, de });
// Call sites get a 3rd German argument
tr("저장", "Save", "Speichern")
```

---

## Task 1: Taskboard Group

**Files (Pattern A only):**
- Modify: `src/components/TaskBoard.tsx`
- Modify: `src/components/taskboard/constants.ts`
- Modify: `src/components/taskboard/TaskCard.tsx`
- Modify: `src/components/taskboard/DiffModal.tsx`
- Modify: `src/components/taskboard/FilterBar.tsx`
- Modify: `src/components/taskboard/BulkHideModal.tsx`
- Modify: `src/components/taskboard/create-modal/Overlays.tsx`
- Modify: `src/components/taskboard/create-modal/Sections.tsx`
- Modify: `src/components/taskboard/create-modal/PipelineSection.tsx`
- Modify: `src/components/taskboard/create-modal/CreateTaskModalView.tsx`
- Modify: `src/components/taskboard/create-modal/submit-task.ts`
- Modify: `src/components/taskboard/create-modal/usePathHelperMessages.ts`
- Modify: `src/components/taskboard/create-modal/useProjectPickerState.ts`

- [ ] **Step 1: Read all files and identify missing `de:` keys**

  Read each file listed above. For every LangText object (`{ ko: "...", en: "..." }`) that is missing `de:`, note the English text and write the German translation using the glossary.

- [ ] **Step 2: Add `de:` keys to all LangText objects in this group**

  Edit each file. Task status terms must match exactly: Geplant, In Arbeit, Überprüfung, Erledigt, Ausstehend, Abgebrochen, Zusammenarbeit, Posteingang.

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```
  Expected: no new errors in these files.

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/TaskBoard.tsx src/components/taskboard/
  git commit -m "i18n: add German translations to Taskboard components"
  ```

---

## Task 2: Settings-Core Group

**Files (Pattern A only):**
- Modify: `src/components/settings/GeneralSettingsTab.tsx`
- Modify: `src/components/settings/ApiSettingsTab.tsx`
- Modify: `src/components/settings/CliSettingsTab.tsx`
- Modify: `src/components/settings/ComfyUiSettingsTab.tsx`
- Modify: `src/components/settings/SettingsTabNav.tsx`
- Modify: `src/components/SettingsPanel.tsx`
- Modify: `src/components/settings/KnowledgeSettingsTab.tsx`

- [ ] **Step 1: Read all files and identify missing `de:` keys**

- [ ] **Step 2: Add `de:` keys to all LangText objects**

  Note: workflow/pack names like "Design Studio", "Video Pre-Prod" can be translated descriptively or kept recognizable. Suggested: "Design Studio" → "Design Studio", "Video Pre-Prod" → "Video-Vorproduktion".

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/settings/GeneralSettingsTab.tsx src/components/settings/ApiSettingsTab.tsx src/components/settings/CliSettingsTab.tsx src/components/settings/ComfyUiSettingsTab.tsx src/components/settings/SettingsTabNav.tsx src/components/SettingsPanel.tsx src/components/settings/KnowledgeSettingsTab.tsx
  git commit -m "i18n: add German translations to Settings-Core tabs"
  ```

---

## Task 3: Settings-Auth Group

**Files (Pattern A only):**
- Modify: `src/components/settings/OAuthConnectedProvidersSection.tsx`
- Modify: `src/components/settings/OAuthSettingsTab.tsx`
- Modify: `src/components/settings/GatewaySettingsTab.tsx`
- Modify: `src/components/settings/gateway-settings/ChatEditorModal.tsx`
- Modify: `src/components/settings/gateway-settings/state.ts`
- Modify: `src/components/settings/OAuthConnectCards.tsx`
- Modify: `src/components/settings/GitHubOAuthAppConfig.tsx`
- Modify: `src/components/settings/useApiProvidersState.ts`

- [ ] **Step 1: Read all files and identify missing `de:` keys**

- [ ] **Step 2: Add `de:` keys to all LangText objects**

  Keep brand names untranslated: GitHub, OAuth, CLI, API, Google, Anthropic, OpenAI.
  Translate status labels: "Auth Status" → "Authentifizierungsstatus", "CLI detected" → "CLI erkannt", "Auto-refreshed" → "Automatisch erneuert".

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/settings/OAuthConnectedProvidersSection.tsx src/components/settings/OAuthSettingsTab.tsx src/components/settings/GatewaySettingsTab.tsx src/components/settings/gateway-settings/ src/components/settings/OAuthConnectCards.tsx src/components/settings/GitHubOAuthAppConfig.tsx src/components/settings/useApiProvidersState.ts
  git commit -m "i18n: add German translations to Settings-Auth components"
  ```

---

## Task 4: Agent-UI Group

**Files (Pattern A, except AgentSelect.tsx which is Pattern B):**
- Modify: `src/components/agent-detail/constants.ts`
- Modify: `src/components/agent-detail/AgentDetailTabContent.tsx`
- Modify: `src/components/agent-detail/useAgentDetailState.ts`
- Modify: `src/components/agent-detail/CliEditorInline.tsx`
- Modify: `src/components/agent-detail/AgentDetailHeader.tsx`
- Modify: `src/components/AgentStatusPanel.tsx`
- Modify: `src/components/AgentDetail.tsx`
- Modify: `src/components/AgentSelect.tsx` ← **Pattern B**

- [ ] **Step 1: Read all files and identify missing translations**

- [ ] **Step 2: Add `de:` keys (Pattern A files)**

  Agent status terms: Idle → Inaktiv, Working → Aktiv, Break → Pause, Offline → Offline.

- [ ] **Step 3: Fix AgentSelect.tsx (Pattern B)**

  Find the `tr` function definition in this file. Follow the Pattern B standard 4-param variant instructions above to add `de = en` and update all call sites with German text.

- [ ] **Step 4: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 5: Commit**

  ```bash
  git add src/components/agent-detail/ src/components/AgentStatusPanel.tsx src/components/AgentDetail.tsx src/components/AgentSelect.tsx
  git commit -m "i18n: add German translations to Agent-UI components"
  ```

---

## Task 5: Project Manager Group

**Files (Pattern A only):**
- Modify: `src/components/project-manager/ProjectInsightsPanel.tsx`
- Modify: `src/components/project-manager/ProjectEditorPanel.tsx`
- Modify: `src/components/project-manager/ManualAssignmentSelector.tsx`
- Modify: `src/components/project-manager/ProjectSidebar.tsx`
- Modify: `src/components/project-manager/ManualAssignmentWarningDialog.tsx`
- Modify: `src/components/project-manager/ManualPathPickerDialog.tsx`
- Modify: `src/components/project-manager/MissingPathPromptDialog.tsx`
- Modify: `src/components/project-manager/utils.ts`
- Modify: `src/components/ProjectManagerContent.tsx`

- [ ] **Step 1: Read all files and identify missing `de:` keys**

- [ ] **Step 2: Add `de:` keys to all LangText objects**

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/project-manager/ src/components/ProjectManagerContent.tsx
  git commit -m "i18n: add German translations to Project Manager components"
  ```

---

## Task 6: Skills-Library Group

**Files (Pattern A only):**
- Modify: `src/components/skills-library/model.tsx`
- Modify: `src/components/skills-library/LearningModal.tsx`
- Modify: `src/components/skills-library/CustomSkillModal.tsx`
- Modify: `src/components/skills-library/SkillsGrid.tsx`
- Modify: `src/components/skills-library/SkillsHeader.tsx`
- Modify: `src/components/skills-library/SkillsCategoryBar.tsx`
- Modify: `src/components/skills-library/SkillsMemorySection.tsx`
- Modify: `src/components/skills-library/CustomSkillSection.tsx`
- Modify: `src/components/SkillsLibrary.tsx`

- [ ] **Step 1: Read all files and identify missing `de:` keys**

- [ ] **Step 2: Add `de:` keys to all LangText objects**

  "Skill" stays "Skill". "Learning" → "Lernen". "Memory" → "Gedächtnis". "Custom" → "Benutzerdefiniert".

- [ ] **Step 3: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 4: Commit**

  ```bash
  git add src/components/skills-library/ src/components/SkillsLibrary.tsx
  git commit -m "i18n: add German translations to Skills Library components"
  ```

---

## Task 7: GitHub + Office-Pack Group

**Files:**
- Modify: `src/components/github-import/GitHubImportWizard.tsx` (Pattern A)
- Modify: `src/components/github-import/GitHubDeviceConnect.tsx` (Pattern A)
- Modify: `src/components/GitHubImportPanel.tsx` (Pattern A)
- Modify: `src/app/office-workflow-pack.ts` ← **special: uses `Localized` type, not `LangText`**

- [ ] **Step 1: Read all files and identify missing translations**

- [ ] **Step 2: Add `de:` to GitHub import files (Pattern A)**

  Keep "GitHub" untranslated throughout.

- [ ] **Step 3: Add `de:` to office-workflow-pack.ts**

  **Important:** This file uses a local `Localized` type: `{ ko: string; en: string; ja: string; zh: string; de?: string }`. The `ja` and `zh` fields are **required** (not optional). Only add `de:` — do NOT remove or omit `ja`/`zh` fields.

  Agent names in this file (Vision, Script, Sage, Scout, etc.) are proper names — keep them as-is in German. Department names can be translated: e.g., "Research Strategy" → "Forschungsstrategie", "Crawler Team" → "Crawler-Team", "Visual Production" → "Visuelle Produktion".

- [ ] **Step 4: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```

- [ ] **Step 5: Commit**

  ```bash
  git add src/components/github-import/ src/components/GitHubImportPanel.tsx src/app/office-workflow-pack.ts
  git commit -m "i18n: add German translations to GitHub import and office workflow pack"
  ```

---

## Task 8: Inbox, Reports, Chat, Terminal, Agent-Manager Group

**Files (mix of Pattern A and Pattern B):**
- Modify: `src/components/DecisionInboxModal.tsx` (Pattern A)
- Modify: `src/components/TaskReportPopup.tsx` (Pattern A)
- Modify: `src/components/ReportHistory.tsx` (Pattern A)
- Modify: `src/components/DepartmentDetail.tsx` (Pattern A)
- Modify: `src/components/settings/ApiAssignModal.tsx` (Pattern A)
- Modify: `src/components/agent-manager/AgentFormModal.tsx` (Pattern A)
- Modify: `src/components/agent-manager/constants.ts` (Pattern A)
- Modify: `src/components/agent-manager/DepartmentFormModal.tsx` (Pattern A)
- Modify: `src/components/agent-manager/types.ts` (Pattern A)
- Modify: `src/components/chat-panel/model.ts` (Pattern A)
- Modify: `src/components/terminal-panel/model.ts` (Pattern A)
- Modify: `src/components/Dashboard.tsx` (Pattern A)
- Modify: `src/components/dashboard/HeroSections.tsx` (Pattern A)
- Modify: `src/components/dashboard/OpsSections.tsx` (Pattern A)
- Modify: `src/components/ChatPanel.tsx` ← **Pattern B root — fix `tr` definition here first**
- Modify: `src/components/chat-panel/ChatMessageList.tsx` ← Pattern B child
- Modify: `src/components/chat-panel/ChatPanelHeader.tsx` ← Pattern B child
- Modify: `src/components/chat-panel/ChatComposer.tsx` ← Pattern B child
- Modify: `src/components/chat-panel/ProjectFlowDialog.tsx` ← Pattern B child
- Modify: `src/components/chat-panel/useDecisionReply.ts` ← Pattern B child
- Modify: `src/components/chat-panel/ChatModeHint.tsx` ← Pattern B child
- Modify: `src/components/AgentManager.tsx` ← **Pattern B (2-param variant)**
- Modify: `src/components/TerminalPanel.tsx` ← Pattern B

- [ ] **Step 1: Read all Pattern A files and identify missing `de:` keys**

- [ ] **Step 2: Add `de:` to Pattern A files**

- [ ] **Step 3: Fix ChatPanel.tsx (Pattern B root — MUST complete this step before Step 4)**

  Find the `tr` definition:
  ```typescript
  const tr = (ko: string, en: string, ja = en, zh = en) => t({ ko, en, ja, zh });
  ```
  Change to:
  ```typescript
  const tr = (ko: string, en: string, ja = en, zh = en, de = en) => t({ ko, en, ja, zh, de });
  ```
  Then add German as the 5th argument to every `tr(...)` call site in ChatPanel.tsx.

- [ ] **Step 4: Fix `Tr` type alias in Pattern B child files**

  In each of: `ChatMessageList.tsx`, `ChatPanelHeader.tsx`, `ChatComposer.tsx`, `ProjectFlowDialog.tsx`, `useDecisionReply.ts`, `ChatModeHint.tsx`

  Find:
  ```typescript
  type Tr = (ko: string, en: string, ja?: string, zh?: string) => string;
  ```
  Change to:
  ```typescript
  type Tr = (ko: string, en: string, ja?: string, zh?: string, de?: string) => string;
  ```
  Then add German as the 5th argument to every `tr(...)` call site in that file.

- [ ] **Step 5: Fix TerminalPanel.tsx (Pattern B)**

  Same process: update `tr` definition + add 5th German argument to all call sites.

- [ ] **Step 6: Fix AgentManager.tsx (2-param Pattern B variant)**

  Find:
  ```typescript
  const tr = (ko: string, en: string) => t({ ko, en, ja: en, zh: en });
  ```
  Change to:
  ```typescript
  const tr = (ko: string, en: string, de = en) => t({ ko, en, ja: en, zh: en, de });
  ```
  Then add German as the **3rd** argument to every `tr(...)` call site.

- [ ] **Step 7: Verify TypeScript compiles**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit 2>&1 | head -40
  ```
  Expected: zero errors.

- [ ] **Step 8: Commit**

  ```bash
  git add src/components/DecisionInboxModal.tsx src/components/TaskReportPopup.tsx src/components/ReportHistory.tsx src/components/DepartmentDetail.tsx src/components/settings/ApiAssignModal.tsx src/components/agent-manager/ src/components/chat-panel/ src/components/terminal-panel/ src/components/ChatPanel.tsx src/components/AgentManager.tsx src/components/TerminalPanel.tsx src/components/Dashboard.tsx src/components/dashboard/
  git commit -m "i18n: add German translations to Inbox, Chat, Terminal, and Dashboard components"
  ```

---

## Task 9: Final Verification

- [ ] **Step 1: Full TypeScript check**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit
  ```
  Expected: zero errors.

- [ ] **Step 2: Run unit tests**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm test
  ```
  Expected: all tests pass.

- [ ] **Step 3: Spot-check German output**

  Start the dev server (`pnpm dev`) and switch language to German in Settings > General. Verify key screens show German text (not English fallback):
  - Taskboard columns and task cards
  - Settings tabs (General, API, CLI, OAuth)
  - Agent status panel
  - Chat panel

- [ ] **Step 4: Final commit (if any lint/formatting fixes needed)**

  ```bash
  cd /home/adminis/Projects/claw-empire && pnpm format
  git add -p
  git commit -m "chore: format after German translation additions"
  ```
