# Pack & Department Restructure Design

**Date:** 2026-03-31
**Status:** Draft

## Summary

Restructure workflow packs and departments so that each pack defines its own domain-specific departments via `office_pack_departments`, expand single-phase packs into proper multi-phase DAGs, remove unused packs and departments, and add phase selection at task creation time.

## Scope

### Removals

| What | Type | Reason |
|------|------|--------|
| `novel` pack | built-in pack | Not needed |
| `nefesh_gtm` pack | community pack | Not needed |
| `report` pack | built-in pack | Redundant with web_research |
| `operations` department | global default | Not used in any pack |
| `knowledge` department | global default | Not used in any pack; Obsidian access is global |
| `devsecops` department | global default | QA covers security review |
| Vault, Pipe agents | seed agents | DevSecOps removed |
| Atlas, Turbo agents | seed agents | Operations removed |
| Quill, Index agents | seed agents | Knowledge removed |

### Retained Packs (4)

`development`, `video_preprod`, `web_research_report`, `design_studio`

### Retained Global Departments (4)

| ID | Name | Icon | Color | Description |
|----|------|------|-------|-------------|
| `planning` | Planning | 📊 | #f59e0b | Scope, priorities, milestones |
| `dev` | Development | 💻 | #3b82f6 | Implementation, code |
| `design` | Design | 🎨 | #8b5cf6 | UI/UX, visual design |
| `qa` | QA/QC | 🔍 | #ef4444 | Testing, review, quality assurance |

### Retained Global Seed Agents (10)

| Name | Role | Department | CLI Provider |
|------|------|------------|-------------|
| Sage | team_leader | planning | claude |
| Clio | senior | planning | claude |
| Aria | team_leader | dev | claude |
| Bolt | senior | dev | codex |
| Nova | junior | dev | copilot |
| Pixel | team_leader | design | claude |
| Luna | junior | design | claude |
| Hawk | team_leader | qa | claude |
| Lint | senior | qa | codex |
| DORO | junior | qa | gemini |

---

## Pack Designs

### 1. Development Pack

Uses **global base departments** directly (no `office_pack_departments`).

**Phase DAG:**

```
analysis → planning → implementation → review
```

| Phase | Department | Description |
|-------|------------|-------------|
| `analysis` | planning | Requirements analysis, scope definition, risk identification |
| `planning` | planning | Technical plan, task decomposition, acceptance criteria |
| `implementation` | dev | Write code, tests, documentation |
| `review` | qa | Code review, test validation, security check |

**Gates:**
- `analysis` → `user_approval` (user confirms scope before planning)
- `review` → feedback loop: can re-trigger `implementation` (max 2 passes)

**Staff Pool (6):**

| Name | Role | Department |
|------|------|------------|
| Sage | team_leader | planning |
| Clio | agent | planning |
| Aria | agent | dev |
| Bolt | agent | dev |
| Hawk | agent | qa |
| Lint | agent | qa |

---

### 2. Video Preprod Pack

**Pack-specific departments** via `office_pack_departments`:

| ID | Name | Icon | Color | Prompt Focus |
|----|------|------|-------|-------------|
| `creative` | Creative Direction | 🎬 | #f59e0b | Concept development, story structure, visual style |
| `screenwriting` | Screenwriting | 📝 | #8b5cf6 | Screenplay, shot lists, scene structure |
| `production` | Production | 🎥 | #3b82f6 | Image/video/audio generation, assembly |
| `quality` | Quality Review | 🔍 | #ef4444 | Visual consistency, scene review |

**Phase DAG (7 phases):**

```
concept → screenplay → [image_generation, video_generation, voice_prep] → assembly
                              ↑
                        image_review (feedback loop)
```

| Phase | Department | Capability | Mode |
|-------|------------|-----------|------|
| `concept` | creative | — | agent |
| `screenplay` | screenwriting | — | agent |
| `image_generation` | production | text2img | hybrid |
| `image_review` | quality | — | agent |
| `video_generation` | production | img2video | hybrid |
| `voice_prep` | production | text2speech | hybrid |
| `assembly` | production | — | agent |

**Gates:**
- `concept` → `user_approval`
- `image_review` → can re-trigger `image_generation` (max 2 passes)

**Staff Pool (5):**

| Name | Role | Department |
|------|------|------------|
| Vision | team_leader | creative |
| Script | agent | screenwriting |
| Pixel | agent | production |
| Clip | agent | production |
| Lens | agent | quality |

---

### 3. Web Research Pack

**Pack-specific departments** via `office_pack_departments`:

| ID | Name | Icon | Color | Prompt Focus |
|----|------|------|-------|-------------|
| `strategy` | Research Strategy | 🧭 | #f59e0b | Research questions, search strategy, synthesis |
| `fieldwork` | Field Research | 🔎 | #3b82f6 | Web crawling, data collection, source extraction |
| `verification` | Verification | ✅ | #ef4444 | Fact-checking, citation validation, final editing |

**Phase DAG (5 phases):**

```
planning → crawl (fan-out) → synthesis → fact_check → final_report
```

| Phase | Department | Capability | Mode | Notes |
|-------|------------|-----------|------|-------|
| `planning` | strategy | — | agent | Search strategy + sub-questions |
| `crawl` | fieldwork | web_search | agent | Fan-out per sub-question |
| `synthesis` | strategy | — | agent | Fan-in, draft creation (Sage handles this) |
| `fact_check` | verification | — | agent | `skip_when: depth == 'quick'` |
| `final_report` | verification | — | agent | Final editing with citations |

**Staff Pool (8):**

| Name | Role | Department |
|------|------|------------|
| Sage | team_leader | strategy |
| Scout | agent | strategy |
| Crawl | agent | fieldwork |
| Archive | agent | fieldwork |
| Spider | agent | fieldwork |
| Beacon | agent | fieldwork |
| Index | agent | fieldwork |
| Verify | agent | verification |

Note: Sage (strategy leader) also handles the synthesis phase. The analysis department was removed since strategy covers both planning and synthesis.

---

### 4. Design Studio Pack

**Pack-specific departments** via `office_pack_departments`:

| ID | Name | Icon | Color | Prompt Focus |
|----|------|------|-------|-------------|
| `direction` | Design Direction | 🎯 | #f59e0b | Design brief, requirements, brand constraints |
| `execution` | Design Execution | 🎨 | #8b5cf6 | UI mockups, components, design tokens |
| `handoff` | Handoff & Review | 🔄 | #3b82f6 | Dev handoff, accessibility audit, QA |

**Phase DAG (4 phases, expanded from 1):**

```
brief → exploration → execution → handoff
```

| Phase | Department | Description |
|-------|------------|-------------|
| `brief` | direction | Design brief from requirements, audience, brand constraints |
| `exploration` | execution | Explore variants, moodboard, concept sketches |
| `execution` | execution | Final mockups, design token extraction, component definitions |
| `handoff` | handoff | Accessibility audit, dev handoff JSON, review notes |

**Gates:**
- `brief` → `user_approval` (user confirms design direction)
- `exploration` → `user_approval` (user picks preferred concept)

**Staff Pool (4):**

| Name | Role | Department |
|------|------|------------|
| Design PM | team_leader | direction |
| UI Designer | agent | execution |
| Design QA | agent | handoff |
| Handoff Engineer | agent | handoff |

---

## Phase Selection at Task Creation

### Concept

The task creation dialog shows all phases of the selected pack as a checkbox list. All phases are enabled by default. The user can deactivate individual phases — these receive a `skipped: true` flag and the graph runner skips them.

### Rules

- Phases with `gate: user_approval` are visually marked (checkpoint icon)
- Deactivating a phase whose output feeds a downstream phase shows a warning (but does not block — user decides)
- First and last phases are not deselectable by default (start/end of workflow)
- In the CEO flow, this selection is not shown — the meeting decides

### Technical Implementation

- New field `skipped_phases` on the task record: `TEXT` column storing a JSON array of skipped phase IDs
- Graph runner checks during seeding: phase ID in `skipped_phases`? → set status to `skipped`, unblock downstream immediately
- No changes to pack YAML needed — purely runtime logic
- The `skipped` status is a new subtask status alongside `pending`, `blocked`, `working`, `done`

### UI Behavior

Example for Development Pack:

```
☑ Analysis       (Planning)        🔒 Start
☑ Planning       (Planning)
☑ Implementation (Development)
☑ Review         (QA/QC)           🔒 End
```

User can deselect e.g. "Planning" if they already have a ready-made plan and want to jump straight to implementation.

---

## Files Affected

### Removals
- `server/packs/built-in/novel/` — delete entire directory
- `server/packs/built-in/report/` — delete entire directory
- `server/packs/community/nefesh-gtm/` — delete entire directory
- `server/packs/community/nefesh_gtm/` — delete entire directory
- `server/modules/workflow/packs/definitions.ts` — remove novel, report, nefesh_gtm entries
- `server/modules/bootstrap/schema/seeds.ts` — remove agents: Vault, Pipe, Atlas, Turbo, Quill, Index; remove departments: devsecops, operations, knowledge

### Modifications
- `server/packs/built-in/development/pack.yaml` — expand to 4 phases
- `server/packs/built-in/video-preprod/pack.yaml` — update department IDs to pack-specific
- `server/packs/built-in/web-research/pack.yaml` — update department IDs to pack-specific
- `server/packs/built-in/design-studio/pack.yaml` — expand to 4 phases, update department IDs
- `server/modules/bootstrap/schema/seeds.ts` — update default departments and agents
- `server/modules/routes/core/departments.ts` — remove devsecops/operations/knowledge from protected list
- `server/modules/workflow/orchestration/graph-runner.ts` — handle `skipped_phases` field
- `server/modules/bootstrap/schema/base-schema.ts` — add `skipped_phases` column to tasks table

### New (guidance files)
- `server/packs/built-in/development/guidance/analysis.en.md`
- `server/packs/built-in/development/guidance/planning.en.md`
- `server/packs/built-in/development/guidance/review.en.md`
- `server/packs/built-in/design-studio/guidance/brief.en.md`
- `server/packs/built-in/design-studio/guidance/exploration.en.md`
- `server/packs/built-in/design-studio/guidance/handoff.en.md`

### Frontend
- Task creation dialog — add phase checkbox list
- Respect `skipped_phases` in task board / graph monitor display
