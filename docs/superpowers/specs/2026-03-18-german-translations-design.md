# German Translations — Design Spec

**Date:** 2026-03-18
**Scope:** Add missing `de:` keys to all LangText objects (and handle the positional `Tr` pattern) in `src/`

## Context

OctoOffice uses a custom i18n system with inline `LangText` objects (`{ ko, en, ja?, zh?, de? }`). German falls back to English when `de` is absent. **~700 translations** are missing across **~65 files**.

Two translation patterns exist in the codebase:
- **Pattern A — LangText objects:** `t({ ko: "...", en: "...", de: "..." })` → add `de:` key
- **Pattern B — Positional `tr` wrapper:** `tr("...", "...", "...", "...")` → add 5th `de` argument

## Glossary (canonical terms)

### Core entities
| English | German |
|---------|--------|
| Agent | Agent |
| Task | Aufgabe |
| Subtask | Unteraufgabe |
| Department | Abteilung |
| Workflow | Workflow |
| Skill | Skill |
| Provider | Anbieter |
| Settings | Einstellungen |
| Dashboard | Dashboard |
| Report | Bericht |
| Run (noun) | Ausführung |
| Run (verb) | Ausführen |
| Board | Board |
| Status | Status |
| Project | Projekt |
| Gateway | Gateway |
| Knowledge | Wissen |
| Chat | Chat |
| Terminal | Terminal |
| Profile | Profil |
| Model | Modell |
| Token | Token |
| OAuth | OAuth |
| CLI | CLI |
| API | API |

### Task statuses (match existing `de:` in dashboard/model.tsx)
| English | German |
|---------|--------|
| Planned | Geplant |
| In Progress | In Arbeit |
| Review | Überprüfung |
| Done | Erledigt |
| Pending | Ausstehend |
| Cancelled | Abgebrochen |
| Collaborating | Zusammenarbeit |
| Inbox | Posteingang |
| Idle | Inaktiv |
| Working | Aktiv |
| Break | Pause |
| Offline | Offline |
| General | Allgemein |
| Documentation | Dokumentation |

### Common actions (buttons, labels)
| English | German |
|---------|--------|
| Save | Speichern |
| Cancel | Abbrechen |
| Delete | Löschen |
| Connect | Verbinden |
| Disconnect | Trennen |
| Close | Schließen |
| Edit | Bearbeiten |
| Add | Hinzufügen |
| Remove | Entfernen |
| Create | Erstellen |
| Update | Aktualisieren |
| Refresh | Aktualisieren |
| Search | Suchen |
| Submit | Absenden |
| Confirm | Bestätigen |
| Loading | Laden |
| Error | Fehler |

## Translation Rules

1. **Add `de:` to every LangText object** (Pattern A) that is missing it.
2. **Pattern B — positional `tr` wrapper:** The wrapper in these files is `const tr = (ko, en, ja = en, zh = en) => t({ ko, en, ja, zh })`. Add a `de` parameter: `const tr = (ko, en, ja = en, zh = en, de = en) => t({ ko, en, ja, zh, de })` — then add a 5th German string argument to every call site.
3. **Use the glossary** for canonical terms. Check `dashboard/model.tsx` for existing `de:` values — match them exactly.
4. **Proper nouns stay untranslated:** agent names, brand names (ComfyUI, GitHub, Pixi.js, OAuth), technical abbreviations (CLI, API, URL, JSON).
5. **Formality rule:** Use noun-based or infinitive-based labels for buttons and field labels (e.g. "Speichern", "Verbinden"). For full sentences in tooltips, confirmations, and status messages, use formal "Sie" register. Never use informal "du".
6. **Do not change any other code** — only add `de:` keys or the `de` parameter. TypeScript must remain valid.

## File Groups (parallel execution)

### Group 1 — Taskboard (~90 translations)
- `src/components/TaskBoard.tsx`
- `src/components/taskboard/constants.ts`
- `src/components/taskboard/TaskCard.tsx`
- `src/components/taskboard/DiffModal.tsx`
- `src/components/taskboard/FilterBar.tsx`
- `src/components/taskboard/BulkHideModal.tsx`
- `src/components/taskboard/create-modal/Overlays.tsx`
- `src/components/taskboard/create-modal/Sections.tsx`
- `src/components/taskboard/create-modal/PipelineSection.tsx`
- `src/components/taskboard/create-modal/CreateTaskModalView.tsx`
- `src/components/taskboard/create-modal/submit-task.ts`
- `src/components/taskboard/create-modal/usePathHelperMessages.ts`
- `src/components/taskboard/create-modal/useProjectPickerState.ts`

### Group 2 — Settings-Core (~72 translations)
- `src/components/settings/GeneralSettingsTab.tsx`
- `src/components/settings/ApiSettingsTab.tsx`
- `src/components/settings/CliSettingsTab.tsx`
- `src/components/settings/ComfyUiSettingsTab.tsx`
- `src/components/settings/SettingsTabNav.tsx`
- `src/components/SettingsPanel.tsx`
- `src/components/settings/KnowledgeSettingsTab.tsx`

### Group 3 — Settings-Auth (~89 translations)
- `src/components/settings/OAuthConnectedProvidersSection.tsx`
- `src/components/settings/OAuthSettingsTab.tsx`
- `src/components/settings/GatewaySettingsTab.tsx`
- `src/components/settings/gateway-settings/ChatEditorModal.tsx`
- `src/components/settings/gateway-settings/state.ts`
- `src/components/settings/OAuthConnectCards.tsx`
- `src/components/settings/GitHubOAuthAppConfig.tsx`
- `src/components/settings/useApiProvidersState.ts`

### Group 4 — Agent-UI (~67 translations)
- `src/components/agent-detail/constants.ts`
- `src/components/agent-detail/AgentDetailTabContent.tsx`
- `src/components/agent-detail/useAgentDetailState.ts`
- `src/components/agent-detail/CliEditorInline.tsx`
- `src/components/agent-detail/AgentDetailHeader.tsx`
- `src/components/AgentStatusPanel.tsx`
- `src/components/AgentDetail.tsx`
- `src/components/AgentSelect.tsx` ← **Pattern B** (positional `tr`)

### Group 5 — Project Manager (~63 translations)
- `src/components/project-manager/ProjectInsightsPanel.tsx`
- `src/components/project-manager/ProjectEditorPanel.tsx`
- `src/components/project-manager/ManualAssignmentSelector.tsx`
- `src/components/project-manager/ProjectSidebar.tsx`
- `src/components/project-manager/ManualAssignmentWarningDialog.tsx`
- `src/components/project-manager/ManualPathPickerDialog.tsx`
- `src/components/project-manager/MissingPathPromptDialog.tsx`
- `src/components/project-manager/utils.ts`
- `src/components/ProjectManagerContent.tsx`

### Group 6 — Skills-Library (~66 translations)
- `src/components/skills-library/model.tsx`
- `src/components/skills-library/LearningModal.tsx`
- `src/components/skills-library/CustomSkillModal.tsx`
- `src/components/skills-library/SkillsGrid.tsx`
- `src/components/skills-library/SkillsHeader.tsx`
- `src/components/skills-library/SkillsCategoryBar.tsx`
- `src/components/skills-library/SkillsMemorySection.tsx`
- `src/components/skills-library/CustomSkillSection.tsx`
- `src/components/SkillsLibrary.tsx`

### Group 7 — GitHub + Office-Pack (~105 translations)
- `src/components/github-import/GitHubImportWizard.tsx`
- `src/components/github-import/GitHubDeviceConnect.tsx`
- `src/components/GitHubImportPanel.tsx`
- `src/app/office-workflow-pack.ts` ← uses local `Localized` type (not `LangText`): `ja` and `zh` are required (not optional). Only add `de:` — do not remove `ja`/`zh`.

### Group 8 — Inbox, Reports, Chat, Terminal, Agent-Manager (~120 translations)
- `src/components/DecisionInboxModal.tsx`
- `src/components/TaskReportPopup.tsx`
- `src/components/ReportHistory.tsx`
- `src/components/DepartmentDetail.tsx`
- `src/components/settings/ApiAssignModal.tsx`
- `src/components/agent-manager/AgentFormModal.tsx`
- `src/components/agent-manager/constants.ts`
- `src/components/agent-manager/DepartmentFormModal.tsx`
- `src/components/agent-manager/types.ts`
- `src/components/chat-panel/model.ts`
- `src/components/terminal-panel/model.ts`
- `src/components/chat-panel/ChatMessageList.tsx` ← **Pattern B** (positional `tr`)
- `src/components/chat-panel/ChatPanelHeader.tsx` ← **Pattern B**
- `src/components/chat-panel/ChatComposer.tsx` ← **Pattern B**
- `src/components/chat-panel/ProjectFlowDialog.tsx` ← **Pattern B**
- `src/components/chat-panel/useDecisionReply.ts` ← **Pattern B**
- `src/components/ChatPanel.tsx` ← **Pattern B root:** holds the `tr` definition for all chat-panel child components; update `tr` definition here first, then fix child call sites
- `src/components/chat-panel/ChatModeHint.tsx` ← **Pattern B**
- `src/components/AgentManager.tsx` ← **Pattern B (2-param variant):** `const tr = (ko: string, en: string) => t({ ko, en, ja: en, zh: en })` — change to `(ko: string, en: string, de = en) => t({ ko, en, ja: en, zh: en, de })` and add a 3rd German argument to each call site
- `src/components/TerminalPanel.tsx` ← **Pattern B**
- `src/components/Dashboard.tsx`
- `src/components/dashboard/HeroSections.tsx`
- `src/components/dashboard/OpsSections.tsx`

## Success Criteria

- All missing `de:` keys added (Pattern A files)
- All Pattern B `tr` wrappers updated with `de` parameter + all call sites have German 5th argument
- `pnpm exec tsc --noEmit` passes with no new errors
- Glossary terms used consistently across all groups
- Existing `de:` values in `dashboard/model.tsx` not changed
