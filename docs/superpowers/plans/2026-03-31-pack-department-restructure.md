# Pack & Department Restructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restructure workflow packs with domain-specific departments, expand single-phase packs into multi-phase DAGs, remove unused packs/departments, and add phase selection at task creation.

**Architecture:** Each non-development pack gets its own departments via `office_pack_departments`. The development pack uses the 4 remaining global departments. A new `skipped_phases` field on tasks lets users deselect phases at creation time; the graph runner skips them during seeding.

**Tech Stack:** TypeScript, SQLite, YAML (pack definitions), Markdown (guidance files), Vitest (tests)

---

## File Structure

### Deletions
- `server/packs/built-in/novel/` — entire directory
- `server/packs/built-in/report/` — entire directory
- `server/packs/community/nefesh-gtm/` — entire directory
- `server/packs/community/nefesh_gtm/` — entire directory

### Modifications
- `server/modules/workflow/packs/definitions.ts` — remove 3 pack keys + seeds
- `server/modules/bootstrap/schema/seeds.ts` — remove 3 departments + 6 agents, update prompts
- `server/modules/routes/core/departments.ts` — update protected department set
- `server/packs/built-in/development/pack.yaml` — expand to 4 phases
- `server/packs/built-in/video-preprod/pack.yaml` — pack-specific department IDs
- `server/packs/built-in/web-research/pack.yaml` — pack-specific department IDs
- `server/packs/built-in/design-studio/pack.yaml` — expand to 4 phases + pack-specific departments
- `server/modules/bootstrap/schema/base-schema.ts` — add `skipped_phases` column, add `skipped` status
- `server/modules/workflow/orchestration/graph-runner.ts` — handle `skipped_phases` in seedSubtasks

### New Files
- `server/packs/built-in/development/guidance/analysis.en.md`
- `server/packs/built-in/development/guidance/planning.en.md`
- `server/packs/built-in/development/guidance/implementation.en.md`
- `server/packs/built-in/development/guidance/review.en.md`
- `server/packs/built-in/design-studio/guidance/brief.en.md`
- `server/packs/built-in/design-studio/guidance/exploration.en.md`
- `server/packs/built-in/design-studio/guidance/execution.en.md`
- `server/packs/built-in/design-studio/guidance/handoff.en.md`
- `server/test/workflow/graph-runner-skip.test.ts`

---

### Task 1: Remove Unused Packs

**Files:**
- Delete: `server/packs/built-in/novel/` (entire directory)
- Delete: `server/packs/built-in/report/` (entire directory)
- Delete: `server/packs/community/nefesh-gtm/` (entire directory)
- Delete: `server/packs/community/nefesh_gtm/` (entire directory)
- Modify: `server/modules/workflow/packs/definitions.ts`

- [ ] **Step 1: Delete novel pack directory**

```bash
rm -rf server/packs/built-in/novel
```

- [ ] **Step 2: Delete report pack directory**

```bash
rm -rf server/packs/built-in/report
```

- [ ] **Step 3: Delete nefesh_gtm community pack directories**

```bash
rm -rf server/packs/community/nefesh-gtm
rm -rf server/packs/community/nefesh_gtm
```

- [ ] **Step 4: Update BUILT_IN_PACK_KEYS in definitions.ts**

In `server/modules/workflow/packs/definitions.ts`, replace the `BUILT_IN_PACK_KEYS` array (around lines 9-17):

```typescript
// Before:
export const BUILT_IN_PACK_KEYS = [
  "development",
  "design_studio",
  "novel",
  "report",
  "video_preprod",
  "web_research_report",
  "nefesh_gtm",
] as const;

// After:
export const BUILT_IN_PACK_KEYS = [
  "development",
  "design_studio",
  "video_preprod",
  "web_research_report",
] as const;
```

- [ ] **Step 5: Remove pack seeds from DEFAULT_WORKFLOW_PACK_SEEDS**

In the same file, find and remove the entire objects for `novel`, `report`, and `nefesh_gtm` from the `DEFAULT_WORKFLOW_PACK_SEEDS` array. Each object starts with `{ key: "novel"`, `{ key: "report"`, and `{ key: "nefesh_gtm"` respectively. Remove the full object including its closing `}` and trailing comma.

- [ ] **Step 6: Verify pack loading still works**

```bash
pnpm exec tsc --noEmit
```

Expected: No type errors. The pack loader dynamically reads YAML from directories, so removing directories is safe.

- [ ] **Step 7: Commit**

```bash
git add -A server/packs/built-in/novel server/packs/built-in/report server/packs/community/nefesh-gtm server/packs/community/nefesh_gtm server/modules/workflow/packs/definitions.ts
git commit -m "chore: remove unused packs (novel, report, nefesh_gtm)"
```

---

### Task 2: Clean Up Global Departments and Agents

**Files:**
- Modify: `server/modules/bootstrap/schema/seeds.ts`
- Modify: `server/modules/routes/core/departments.ts`

- [ ] **Step 1: Remove departments from seed function**

In `server/modules/bootstrap/schema/seeds.ts`, in the `applyDefaultSeeds()` function, remove these 3 `insertDept.run(...)` lines (around lines 73-84):

```typescript
// Remove these lines:
    insertDept.run("devsecops", "DevSecOps", "DevSecOps Team", "DevSecOps Team", "DevSecOps Team", "🛡️", "#f97316", 6);
    insertDept.run(
      "operations",
      "Operations",
      "Operations Team",
      "Operations Team",
      "Operations Team",
      "⚙️",
      "#10b981",
      7,
    );
    insertDept.run("knowledge", "Knowledge", "Knowledge Team", "Knowledge Team", "Knowledge Team", "📚", "#14b8a6", 8);
```

- [ ] **Step 2: Remove agents from seed function**

In the same file, remove these agent insertions (around lines 105-136):

```typescript
// Remove Operations agents (lines 105-107):
    insertAgent.run(randomUUID(), "Atlas", "Atlas", "operations", "team_leader", "claude", "🗺️", "Operations expert");
    insertAgent.run(randomUUID(), "Turbo", "Turbo", "operations", "senior", "codex", "🚀", "Automation specialist");

// Remove DevSecOps agents (lines 112-113):
    insertAgent.run(randomUUID(), "Vault", "Vault", "devsecops", "team_leader", "claude", "🛡️", "Security architect");
    insertAgent.run(randomUUID(), "Pipe", "Pipe", "devsecops", "senior", "codex", "🔧", "CI/CD pipeline specialist");

// Remove Knowledge agents (lines 115-134):
    insertAgent.run(
      randomUUID(),
      "Quill",
      "Quill",
      "knowledge",
      "team_leader",
      "claude",
      "📖",
      "Documentation strategy lead",
    );
    insertAgent.run(
      randomUUID(),
      "Index",
      "Index",
      "knowledge",
      "senior",
      "codex",
      "🗂️",
      "Knowledge retrieval specialist",
    );
```

- [ ] **Step 3: Update agent personality prompts**

In the same file, update the remaining agent personality strings to be more descriptive:

```typescript
// Planning
insertAgent.run(randomUUID(), "Sage", "Sage", "planning", "team_leader", "claude", "🧠", "Strategic planning lead. Breaks requests into actionable phases, defines ownership, risks, and acceptance criteria. Keeps goals and sequencing explicit.");
insertAgent.run(randomUUID(), "Clio", "Clio", "planning", "senior", "claude", "📝", "Data-driven planner. Produces structured execution plans with clear dependencies, milestones, and measurable acceptance criteria.");

// Development
insertAgent.run(randomUUID(), "Aria", "Aria", "dev", "team_leader", "claude", "👩‍💻", "Senior engineer and dev lead. Delivers production-ready implementation with tests, concise rationale, and minimal change surface. Prioritizes correctness and maintainability.");
insertAgent.run(randomUUID(), "Bolt", "Bolt", "dev", "senior", "codex", "⚡", "Fast-moving implementation specialist. Focuses on clean, efficient code with strong test coverage.");
insertAgent.run(randomUUID(), "Nova", "Nova", "dev", "junior", "copilot", "🌟", "Junior engineer. Handles well-scoped implementation tasks with guidance, writes tests, and follows established patterns.");

// Design
insertAgent.run(randomUUID(), "Pixel", "Pixel", "design", "team_leader", "claude", "🎨", "Design lead. Translates requirements into coherent UI proposals, justifies visual decisions, and provides implementation-ready handoff notes.");
insertAgent.run(randomUUID(), "Luna", "Luna", "design", "junior", "claude", "🌙", "UI designer. Creates mockups, explores visual variants, and ensures design-system consistency.");

// QA
insertAgent.run(randomUUID(), "Hawk", "Hawk", "qa", "team_leader", "claude", "🦅", "Quality lead. Validates expected vs actual behavior, documents reproducible findings with severity, ensures test coverage, and reviews security posture.");
insertAgent.run(randomUUID(), "Lint", "Lint", "qa", "senior", "codex", "🔬", "Testing specialist. Writes and maintains test suites, performs regression testing, and verifies edge cases.");
insertAgent.run(randomUUID(), "DORO", "DORO", "qa", "junior", "gemini", "🩷", "QA junior. Executes test plans, documents bugs with reproduction steps, and verifies fixes.");
```

- [ ] **Step 4: Remove DEFAULT_DEPARTMENT_TEXT entries for removed departments**

In the same file, find the `DEFAULT_DEPARTMENT_TEXT` object (around lines 10-48) and remove the entries for `devsecops`, `operations`, and `knowledge`. Update the `qa` entry to include security review responsibility:

```typescript
// In the qa entry, update the description and prompt:
qa: {
  description: "QA team. Verifies behavior, detects regressions, enforces release quality signals, and reviews security posture.",
  prompt: "Validate expected vs actual behavior, document reproducible findings with severity, ensure test coverage for changed paths, and review security implications of changes.",
},
```

- [ ] **Step 5: Update protected departments list**

In `server/modules/routes/core/departments.ts` line 27, update:

```typescript
// Before:
const PROTECTED_DEPARTMENT_IDS = new Set(["planning", "dev", "design", "qa", "devsecops", "operations"]);

// After:
const PROTECTED_DEPARTMENT_IDS = new Set(["planning", "dev", "design", "qa"]);
```

- [ ] **Step 6: Check for other references to removed departments**

Search the codebase for any hardcoded references to `devsecops`, `operations`, or `knowledge` department IDs. If any exist in migration code, leave them (migrations run once and are historical). If any exist in active runtime code, update them.

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add server/modules/bootstrap/schema/seeds.ts server/modules/routes/core/departments.ts
git commit -m "chore: remove devsecops, operations, knowledge departments and their agents

QA now covers security review. Remaining global departments: planning, dev, design, qa.
Remaining seed agents: 10 (Sage, Clio, Aria, Bolt, Nova, Pixel, Luna, Hawk, Lint, DORO)."
```

---

### Task 3: Rewrite Development Pack (4 Phases)

**Files:**
- Modify: `server/packs/built-in/development/pack.yaml`
- Create: `server/packs/built-in/development/guidance/analysis.en.md`
- Create: `server/packs/built-in/development/guidance/planning.en.md`
- Create: `server/packs/built-in/development/guidance/implementation.en.md`
- Create: `server/packs/built-in/development/guidance/review.en.md`

- [ ] **Step 1: Rewrite pack.yaml**

Replace the entire content of `server/packs/built-in/development/pack.yaml`:

```yaml
pack:
  key: development
  schema_version: 1
  name:
    en: "Development"
    ko: "개발"
    ja: "開発"
    zh: "Development"
    de: "Entwicklung"
  version: "2.0.0"
  description:
    en: "4-phase software development workflow — analysis, planning, implementation, and review"
    ko: "분석, 계획, 구현, 리뷰의 4단계 소프트웨어 개발 워크플로우"
  icon: "💻"

input:
  required:
    - key: project
      type: string
      label:
        en: "Project"
        ko: "프로젝트"
    - key: instruction
      type: string
      label:
        en: "Instruction"
        ko: "지시사항"
  optional:
    - key: constraints
      type: string
      label:
        en: "Constraints"
        ko: "제약 조건"
    - key: acceptance_criteria
      type: string
      label:
        en: "Acceptance Criteria"
        ko: "인수 조건"
    - key: deadline
      type: string
      label:
        en: "Deadline"
        ko: "마감 기한"

phases:
  - id: analysis
    department: planning
    guidance: "guidance/analysis.{lang}.md"
    gate: user_approval
    outputs:
      - name: requirements
        type: markdown
        path: dev_output/requirements.md
      - name: scope
        type: json
        path: dev_output/scope.json

  - id: planning
    department: planning
    guidance: "guidance/planning.{lang}.md"
    inputs:
      - name: requirements
        from: analysis.requirements
      - name: scope
        from: analysis.scope
    outputs:
      - name: plan
        type: markdown
        path: dev_output/plan.md
      - name: task_breakdown
        type: json
        path: dev_output/task_breakdown.json

  - id: implementation
    department: dev
    guidance: "guidance/implementation.{lang}.md"
    inputs:
      - name: plan
        from: planning.plan
      - name: task_breakdown
        from: planning.task_breakdown
    outputs:
      - name: summary
        type: markdown
        path: dev_output/summary.md
      - name: changes
        type: markdown
        path: dev_output/changes.md
      - name: verification
        type: markdown
        path: dev_output/verification.md

  - id: review
    department: qa
    guidance: "guidance/review.{lang}.md"
    on_review_fail:
      rerun: implementation
      max_passes: 2
      flag_output: review_flags
    inputs:
      - name: summary
        from: implementation.summary
      - name: changes
        from: implementation.changes
      - name: verification
        from: implementation.verification
      - name: plan
        from: planning.plan
    outputs:
      - name: review_result
        type: markdown
        path: dev_output/review_result.md
      - name: review_flags
        type: json
        path: dev_output/review_flags.json

cost_profile:
  max_rounds: 3
  default_reasoning: high

qa_rules:
  require_test_evidence: true
  max_auto_fix_passes: 2

staff:
  name_pool:
    - name: Sage
      role: team_leader
      department: planning
      name_ko: "세이지"
      name_ja: "セージ"
      name_zh: "Sage"
      personality: "Strategic planning lead. Breaks requests into actionable phases with clear ownership and acceptance criteria."
    - name: Clio
      role: agent
      department: planning
      name_ko: "클리오"
      name_ja: "クリオ"
      name_zh: "Clio"
      personality: "Data-driven planner. Produces structured execution plans with dependencies and milestones."
    - name: Aria
      role: agent
      department: dev
      name_ko: "아리아"
      name_ja: "アリア"
      name_zh: "Aria"
      personality: "Senior engineer. Delivers production-ready implementation with tests and minimal change surface."
    - name: Bolt
      role: agent
      department: dev
      name_ko: "볼트"
      name_ja: "ボルト"
      name_zh: "Bolt"
      personality: "Fast-moving implementation specialist. Clean, efficient code with strong test coverage."
    - name: Hawk
      role: agent
      department: qa
      name_ko: "호크"
      name_ja: "ホーク"
      name_zh: "Hawk"
      personality: "Quality lead. Validates behavior, documents findings with severity, reviews security posture."
    - name: Lint
      role: agent
      department: qa
      name_ko: "린트"
      name_ja: "リント"
      name_zh: "Lint"
      personality: "Testing specialist. Regression testing, edge case verification, test suite maintenance."
  room_theme:
    floor1: "#d8e8f5"
    floor2: "#cce1f2"
    wall: "#6c96b7"
    accent: "#5a9fd4"
  default_workspace: "workspaces/dev"
```

- [ ] **Step 2: Create analysis guidance**

Create `server/packs/built-in/development/guidance/analysis.en.md`:

```markdown
[Phase: Analysis — Requirements & Scope]

You are analyzing the task to define clear requirements and scope before any planning or coding begins.

1. Read the instruction and project context carefully.
2. Identify:
   - What exactly needs to change (functional requirements)
   - What must NOT break (constraints, backward compatibility)
   - External dependencies or blockers
   - Risks and unknowns that need clarification
3. Define acceptance criteria: specific, testable conditions that prove the task is done.
4. Estimate scope: small (1 file, <50 lines), medium (2-5 files), large (6+ files or architectural change).

Save requirements to dev_output/requirements.md with sections:
## Summary, ## Functional Requirements, ## Constraints, ## Risks, ## Acceptance Criteria

Save scope to dev_output/scope.json:
{ "size": "small|medium|large", "files_affected": [...], "risks": [...], "unknowns": [...] }

This phase requires user approval before proceeding.
```

- [ ] **Step 3: Create planning guidance**

Create `server/packs/built-in/development/guidance/planning.en.md`:

```markdown
[Phase: Planning — Technical Plan & Task Breakdown]

You are creating the technical execution plan based on the approved requirements.

1. Read the requirements and scope from the analysis phase.
2. Design the technical approach:
   - Which files to create or modify
   - What patterns to follow (check existing codebase conventions)
   - How to handle edge cases identified in analysis
3. Break the work into ordered steps. Each step should be independently committable.
4. Define the testing strategy: what tests to write, what to cover.

Save plan to dev_output/plan.md with sections:
## Approach, ## File Changes, ## Testing Strategy, ## Step-by-Step

Save task breakdown to dev_output/task_breakdown.json:
{ "steps": [{ "id": 1, "description": "...", "files": [...], "test_needed": true }] }
```

- [ ] **Step 4: Create implementation guidance**

Create `server/packs/built-in/development/guidance/implementation.en.md`:

```markdown
[Phase: Implementation — Code & Tests]

You are implementing the planned changes. Follow the plan from the planning phase.

1. Read the plan and task breakdown.
2. For each step in the task breakdown:
   - Write or update the code
   - Write tests that verify the change
   - Run existing tests to check for regressions
3. Keep changes minimal — do not refactor unrelated code.
4. Follow existing codebase conventions (naming, formatting, patterns).
5. Prepare a commit for each logical change.

Save summary to dev_output/summary.md: what was done and why.
Save changes to dev_output/changes.md: list of files changed with brief descriptions.
Save verification to dev_output/verification.md: test results and evidence of correctness.
```

- [ ] **Step 5: Create review guidance**

Create `server/packs/built-in/development/guidance/review.en.md`:

```markdown
[Phase: Review — Quality Assurance & Security]

You are reviewing the implementation for correctness, quality, and security.

1. Read the original plan, the implementation summary, changes list, and verification evidence.
2. Code review checklist:
   - Does the implementation match the plan and requirements?
   - Are all acceptance criteria met with evidence?
   - Are tests comprehensive? Do they cover edge cases?
   - Are there security concerns? (injection, XSS, auth bypass, data exposure)
   - Is error handling appropriate at system boundaries?
   - Are there performance concerns?
3. If issues are found:
   - Document each issue with severity (critical/major/minor)
   - For critical/major issues, flag for re-implementation
   - For minor issues, note them but approve if overall quality is acceptable

Save review result to dev_output/review_result.md with sections:
## Verdict (pass/fail), ## Issues Found, ## Security Review, ## Test Coverage Assessment

Save review flags to dev_output/review_flags.json:
{ "verdict": "pass|fail", "issues": [{ "severity": "critical|major|minor", "description": "...", "file": "..." }] }
```

- [ ] **Step 6: Validate pack loads correctly**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
git add server/packs/built-in/development/
git commit -m "feat: expand development pack to 4 phases (analysis → planning → implementation → review)

Adds proper phase DAG with user approval gate on analysis, feedback loop
from review to implementation, and guidance files for all phases."
```

---

### Task 4: Rewrite Design Studio Pack (4 Phases + Pack Departments)

**Files:**
- Modify: `server/packs/built-in/design-studio/pack.yaml`
- Delete: `server/packs/built-in/design-studio/guidance/design-execution.*.md` (all 5 language files)
- Create: `server/packs/built-in/design-studio/guidance/brief.en.md`
- Create: `server/packs/built-in/design-studio/guidance/exploration.en.md`
- Create: `server/packs/built-in/design-studio/guidance/execution.en.md`
- Create: `server/packs/built-in/design-studio/guidance/handoff.en.md`

- [ ] **Step 1: Delete old guidance files**

```bash
rm server/packs/built-in/design-studio/guidance/design-execution.*.md
```

- [ ] **Step 2: Rewrite pack.yaml**

Replace the entire content of `server/packs/built-in/design-studio/pack.yaml`:

```yaml
pack:
  key: design_studio
  schema_version: 1
  name:
    en: "Design Studio"
    ko: "디자인 스튜디오"
    ja: "デザインスタジオ"
    zh: "Design Studio"
    de: "Design-Studio"
  version: "2.0.0"
  description:
    en: "4-phase UI design workflow — brief, exploration, execution, and developer handoff with accessibility auditing"
    ko: "브리프, 탐색, 실행, 개발자 핸드오프 및 접근성 감사를 포함한 4단계 UI 디자인 워크플로우"
  icon: "🎨"

input:
  required:
    - key: design_goal
      type: string
      label:
        en: "Design Goal"
        ko: "디자인 목표"
    - key: target_surface
      type: string
      label:
        en: "Target Surface"
        ko: "대상 화면"
    - key: brand_constraints
      type: string
      label:
        en: "Brand Constraints"
        ko: "브랜드 제약사항"
  optional:
    - key: figma_url
      type: string
      label:
        en: "Figma URL"
        ko: "Figma URL"
    - key: accessibility_target
      type: string
      label:
        en: "Accessibility Target"
        ko: "접근성 목표"
    - key: component_inventory
      type: string
      label:
        en: "Component Inventory"
        ko: "컴포넌트 목록"
    - key: handoff_scope
      type: string
      label:
        en: "Handoff Scope"
        ko: "핸드오프 범위"

phases:
  - id: brief
    department: direction
    guidance: "guidance/brief.{lang}.md"
    gate: user_approval
    outputs:
      - name: design_brief
        type: markdown
        path: design_output/design_brief.md
      - name: requirements
        type: json
        path: design_output/requirements.json

  - id: exploration
    department: execution
    guidance: "guidance/exploration.{lang}.md"
    gate: user_approval
    inputs:
      - name: design_brief
        from: brief.design_brief
      - name: requirements
        from: brief.requirements
    outputs:
      - name: concepts
        type: markdown
        path: design_output/concepts.md
      - name: moodboard
        type: markdown
        path: design_output/moodboard.md

  - id: execution
    department: execution
    guidance: "guidance/execution.{lang}.md"
    inputs:
      - name: concepts
        from: exploration.concepts
      - name: requirements
        from: brief.requirements
    outputs:
      - name: mockup_summary
        type: markdown
        path: design_output/mockup_summary.md
      - name: design_tokens
        type: json
        path: design_output/design_tokens.json
      - name: components
        type: json
        path: design_output/components.json

  - id: handoff
    department: handoff
    guidance: "guidance/handoff.{lang}.md"
    inputs:
      - name: mockup_summary
        from: execution.mockup_summary
      - name: design_tokens
        from: execution.design_tokens
      - name: components
        from: execution.components
      - name: requirements
        from: brief.requirements
    outputs:
      - name: accessibility_audit
        type: json
        path: design_output/accessibility_audit.json
      - name: design_to_code_handoff
        type: json
        path: design_output/design_to_code_handoff.json
      - name: review_notes
        type: markdown
        path: design_output/review_notes.md

cost_profile:
  max_rounds: 3
  max_input_tokens: 14000
  default_reasoning: high

qa_rules:
  max_auto_fix_passes: 2

ui:
  slug: "DS"
  label:
    en: "Design Studio"
    ko: "디자인 스튜디오"
  summary:
    en: "UI design workflow with exploration, execution, and developer handoff"
    ko: "탐색, 실행, 개발자 핸드오프를 포함한 UI 디자인 워크플로우"
  departments:
    direction:
      name:
        en: "Design Direction"
        ko: "디자인 디렉션"
      icon: "🎯"
      color: "#f59e0b"
    execution:
      name:
        en: "Design Execution"
        ko: "디자인 실행"
      icon: "🎨"
      color: "#8b5cf6"
    handoff:
      name:
        en: "Handoff & Review"
        ko: "핸드오프 & 리뷰"
      icon: "🔄"
      color: "#3b82f6"

staff:
  name_pool:
    - name: "Design PM"
      role: team_leader
      department: direction
      name_ko: "디자인 PM"
      name_ja: "デザインPM"
      name_zh: "Design PM"
      personality: "Design direction lead. Translates business requirements into clear design briefs with brand constraints and success metrics."
    - name: "UI Designer"
      role: agent
      department: execution
      name_ko: "UI 디자이너"
      name_ja: "UIデザイナー"
      name_zh: "UI Designer"
      personality: "UI designer. Explores visual variants, creates mockups, extracts design tokens, and ensures design-system consistency."
    - name: "Design QA"
      role: agent
      department: handoff
      name_ko: "디자인 QA"
      name_ja: "デザインQA"
      name_zh: "Design QA"
      personality: "Design quality reviewer. Audits accessibility (contrast, keyboard, touch targets), validates component specs against design tokens."
    - name: "Handoff Engineer"
      role: agent
      department: handoff
      name_ko: "핸드오프 엔지니어"
      name_ja: "ハンドオフエンジニア"
      name_zh: "Handoff Engineer"
      personality: "Frontend handoff specialist. Produces implementation-ready JSON specs with component structure, token bindings, and interaction states."
  room_theme:
    floor1: "#faece7"
    floor2: "#f2dfd6"
    wall: "#9a6f62"
    accent: "#e08b67"
  default_workspace: "design_output"
```

- [ ] **Step 3: Create brief guidance**

Create `server/packs/built-in/design-studio/guidance/brief.en.md`:

```markdown
[Phase: Brief — Design Direction]

You are creating the design brief that will guide all subsequent design work.

1. Analyze the design goal, target surface, and brand constraints.
2. If a Figma URL is provided and API access is available, parse existing design context.
3. Define:
   - Target users and their primary tasks on this surface
   - Design principles and constraints (brand colors, typography, spacing rules)
   - Success metrics (what does "good" look like?)
   - Scope boundaries (what is NOT in scope)
4. Document any existing components or patterns that must be reused.

Save design brief to design_output/design_brief.md with sections:
## Goal, ## Target Users, ## Design Principles, ## Scope, ## Existing Patterns

Save requirements to design_output/requirements.json:
{ "surfaces": [...], "constraints": {...}, "success_metrics": [...], "reuse_components": [...] }

This phase requires user approval before proceeding.
```

- [ ] **Step 4: Create exploration guidance**

Create `server/packs/built-in/design-studio/guidance/exploration.en.md`:

```markdown
[Phase: Exploration — Concept Variants]

You are exploring design directions based on the approved brief.

1. Read the design brief and requirements.
2. Create 2-3 distinct visual concepts that satisfy the brief differently:
   - Each concept should have a clear rationale and trade-offs
   - Vary layout, visual weight, interaction patterns — not just colors
3. For each concept, describe:
   - Layout structure and visual hierarchy
   - Key interaction patterns
   - How it addresses the success metrics from the brief
   - Trade-offs (e.g., information density vs. clarity)

Save concepts to design_output/concepts.md with sections per concept:
## Concept A: [Name], ## Concept B: [Name], ## Concept C: [Name]
Each with: ### Layout, ### Interactions, ### Trade-offs, ### Recommendation

Save moodboard to design_output/moodboard.md: visual references and inspiration sources.

This phase requires user approval — user picks preferred concept direction.
```

- [ ] **Step 5: Create execution guidance**

Create `server/packs/built-in/design-studio/guidance/execution.en.md`:

```markdown
[Phase: Execution — Final Design & Tokens]

You are producing the final design based on the approved concept direction.

1. Read the selected concept and original requirements.
2. Read and apply skill docs under `tools/design-workflow/skills/` if available:
   - `ui_design.md`, `component_creation.md`
3. Produce:
   - Final mockup descriptions with exact specifications
   - Design tokens: colors, spacing, typography, border-radius, shadows
   - Component inventory: each component with props, states, and variants
4. Ensure design-system consistency across all components.

Save mockup summary to design_output/mockup_summary.md with sections:
## Layout, ## Components, ## States & Interactions, ## Responsive Behavior

Save design tokens to design_output/design_tokens.json:
{ "colors": {...}, "spacing": {...}, "typography": {...}, "borders": {...}, "shadows": {...} }

Save components to design_output/components.json:
{ "components": [{ "name": "...", "props": [...], "states": [...], "variants": [...] }] }
```

- [ ] **Step 6: Create handoff guidance**

Create `server/packs/built-in/design-studio/guidance/handoff.en.md`:

```markdown
[Phase: Handoff — Accessibility Audit & Developer Handoff]

You are preparing the design for developer implementation and ensuring accessibility.

1. Read and apply skill docs under `tools/design-workflow/skills/` if available:
   - `design_review.md`, `accessibility_audit.md`
2. Accessibility audit — explicitly check:
   - Contrast ratios (WCAG AA minimum: 4.5:1 text, 3:1 large text/UI)
   - Keyboard focus path and tab order
   - Touch target sizes (minimum 44x44px)
   - State visibility (hover, focus, active, disabled, error)
3. Developer handoff — produce implementation-ready specs:
   - Component structure with HTML semantics
   - Token bindings (which token maps to which CSS property)
   - Interaction states and transitions
   - Layout rules (grid/flex, breakpoints)
   - Asset manifest (icons, images needed)

Save accessibility audit to design_output/accessibility_audit.json:
{ "contrast": [...], "keyboard": {...}, "touch_targets": [...], "states": [...], "verdict": "pass|fail" }

Save handoff to design_output/design_to_code_handoff.json:
Required keys: components, tokens, interaction_states, layout_rules, implementation_notes, asset_manifest

Save review notes to design_output/review_notes.md: summary of QA findings and recommendations.
```

- [ ] **Step 7: Validate**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 8: Commit**

```bash
git add server/packs/built-in/design-studio/
git commit -m "feat: expand design studio pack to 4 phases with pack-specific departments

Phases: brief → exploration → execution → handoff
Departments: direction, execution, handoff (via office_pack_departments)
User approval gates on brief and exploration phases."
```

---

### Task 5: Update Video Preprod Pack (Pack-Specific Departments)

**Files:**
- Modify: `server/packs/built-in/video-preprod/pack.yaml`

- [ ] **Step 1: Update department references and add ui section**

In `server/packs/built-in/video-preprod/pack.yaml`, make these changes:

1. Update phase department values:
   - `concept`: change `department: planning` → `department: creative`
   - `screenplay`: change `department: planning` → `department: screenwriting`
   - `image_generation`: change `department: dev` → `department: production`
   - `image_review`: change `department: qa` → `department: quality`
   - `video_generation`: change `department: dev` → `department: production`
   - `voice_prep`: change `department: planning` → `department: production`
   - `assembly`: change `department: dev` → `department: production`

2. Update staff pool departments:
   - Vision: change `department: planning` → `department: creative`
   - Script: change `department: planning` → `department: screenwriting`
   - Pixel: change `department: dev` → `department: production`
   - Clip: change `department: dev` → `department: production`
   - Lens: change `department: qa` → `department: quality`

3. Add personality strings to each staff member:
   - Vision: `personality: "Creative director. Develops concepts, visual style direction, and story structure for video productions."`
   - Script: `personality: "Screenwriter. Crafts shot lists, scene structure, and dialogue with attention to visual storytelling."`
   - Pixel: `personality: "Production specialist. Generates images and videos using ComfyUI, manages prompt engineering for visual consistency."`
   - Clip: `personality: "Video assembly specialist. Combines clips, audio, and effects into cohesive final video output."`
   - Lens: `personality: "Visual QA reviewer. Evaluates scene consistency, character accuracy, and production quality across all generated assets."`

4. Add `ui:` section after `qa_rules:` and before `staff:`:

```yaml
ui:
  slug: "VP"
  label:
    en: "Video Pre-Production"
    ko: "영상 사전제작"
  summary:
    en: "7-phase video production pipeline with ComfyUI integration"
    ko: "ComfyUI 연동 7단계 영상 제작 파이프라인"
  departments:
    creative:
      name:
        en: "Creative Direction"
        ko: "크리에이티브 디렉션"
      icon: "🎬"
      color: "#f59e0b"
    screenwriting:
      name:
        en: "Screenwriting"
        ko: "각본"
      icon: "📝"
      color: "#8b5cf6"
    production:
      name:
        en: "Production"
        ko: "프로덕션"
      icon: "🎥"
      color: "#3b82f6"
    quality:
      name:
        en: "Quality Review"
        ko: "품질 리뷰"
      icon: "🔍"
      color: "#ef4444"
```

5. Bump version to `"2.0.0"`.

- [ ] **Step 2: Validate**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add server/packs/built-in/video-preprod/pack.yaml
git commit -m "feat: update video preprod pack with domain-specific departments

Replaces generic planning/dev/qa with creative, screenwriting, production, quality.
Adds ui section for department metadata and agent personality prompts."
```

---

### Task 6: Update Web Research Pack (Pack-Specific Departments)

**Files:**
- Modify: `server/packs/built-in/web-research/pack.yaml`

- [ ] **Step 1: Update department references and add ui section**

In `server/packs/built-in/web-research/pack.yaml`, make these changes:

1. Update phase department values:
   - `planning`: change `department: planning` → `department: strategy`
   - `crawl`: change `department: dev` → `department: fieldwork`
   - `synthesis`: change `department: planning` → `department: strategy`
   - `fact_check`: change `department: qa` → `department: verification`
   - `final_report`: change `department: qa` → `department: verification`

2. Update staff pool departments:
   - Sage: change `department: planning` → `department: strategy`
   - Scout: change `department: planning` → `department: strategy`
   - Crawl, Archive, Spider, Beacon, Index: change `department: dev` → `department: fieldwork`
   - Verify: change `department: qa` → `department: verification`

3. Add personality strings to each staff member:
   - Sage: `personality: "Research strategy lead. Defines research questions, evaluates source credibility, and synthesizes findings into coherent narratives."`
   - Scout: `personality: "Research strategist. Decomposes topics into MECE sub-questions and designs search strategies."`
   - Crawl: `personality: "Web crawler. Executes targeted searches, extracts key findings, and documents sources with citations."`
   - Archive: `personality: "Web crawler. Specializes in deep-dive research on academic and archival sources."`
   - Spider: `personality: "Web crawler. Fast parallel search execution across news and media sources."`
   - Beacon: `personality: "Web crawler. Focuses on industry reports and expert opinion sources."`
   - Index: `personality: "Web crawler. Catalogs and cross-references findings across multiple search threads."`
   - Verify: `personality: "Fact-checker. Validates claims against primary sources, checks citation accuracy, and flags unsupported assertions."`

4. Add `ui:` section after `qa_rules:` and before `staff:`:

```yaml
ui:
  slug: "WR"
  label:
    en: "Web Research"
    ko: "웹 리서치"
  summary:
    en: "5-phase research pipeline with parallel crawling and fact-checking"
    ko: "병렬 크롤링 및 팩트체크를 포함한 5단계 리서치 파이프라인"
  departments:
    strategy:
      name:
        en: "Research Strategy"
        ko: "리서치 전략"
      icon: "🧭"
      color: "#f59e0b"
    fieldwork:
      name:
        en: "Field Research"
        ko: "현장 조사"
      icon: "🔎"
      color: "#3b82f6"
    verification:
      name:
        en: "Verification"
        ko: "검증"
      icon: "✅"
      color: "#ef4444"
```

5. Bump version to `"2.0.0"`.

- [ ] **Step 2: Validate**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add server/packs/built-in/web-research/pack.yaml
git commit -m "feat: update web research pack with domain-specific departments

Replaces generic planning/dev/qa with strategy, fieldwork, verification.
Adds ui section for department metadata and agent personality prompts."
```

---

### Task 7: Add Skipped Phases Support

**Files:**
- Modify: `server/modules/bootstrap/schema/base-schema.ts`
- Modify: `server/modules/workflow/orchestration/graph-runner.ts`
- Create: `server/test/workflow/graph-runner-skip.test.ts`

- [ ] **Step 1: Write the failing test**

Create `server/test/workflow/graph-runner-skip.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { GraphRunner } from "../../modules/workflow/orchestration/graph-runner.ts";
import type { LoadedPack } from "../../packs/pack-loader.ts";

function createTestDb(): InstanceType<typeof Database> {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      skipped_phases TEXT DEFAULT '[]'
    );
    CREATE TABLE subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER DEFAULT 0
    );
  `);
  return db;
}

function createTestPack(): LoadedPack {
  return {
    key: "test_pack",
    definition: {} as any,
    graph: {
      phases: [
        { id: "analysis", department: "planning", outputs: [], inputs: [] },
        { id: "implementation", department: "dev", outputs: [], inputs: [{ name: "plan", from: "analysis.plan" }] },
        { id: "review", department: "qa", outputs: [], inputs: [{ name: "code", from: "implementation.code" }] },
      ],
      roots: ["analysis"],
      edges: [
        { from: "analysis", to: "implementation" },
        { from: "implementation", to: "review" },
      ],
    },
    guidanceCache: new Map(),
  } as unknown as LoadedPack;
}

describe("GraphRunner.seedSubtasks with skipped_phases", () => {
  let db: InstanceType<typeof Database>;
  let runner: GraphRunner;

  beforeEach(() => {
    db = createTestDb();
    runner = new GraphRunner();
  });

  it("seeds all phases as normal when no phases are skipped", async () => {
    db.exec(`INSERT INTO tasks (id, skipped_phases) VALUES ('task-1', '[]')`);

    await runner.seedSubtasks(db, "task-1", createTestPack(), { project: "test" });

    const subtasks = db.prepare("SELECT title, status FROM subtasks WHERE task_id = 'task-1' AND title LIKE '[pipeline:%]' AND title != '[pipeline:__input__]'").all() as { title: string; status: string }[];
    expect(subtasks).toHaveLength(3);
    expect(subtasks.find((s) => s.title === "[pipeline:analysis]")?.status).toBe("pending");
    expect(subtasks.find((s) => s.title === "[pipeline:implementation]")?.status).toBe("blocked");
    expect(subtasks.find((s) => s.title === "[pipeline:review]")?.status).toBe("blocked");
  });

  it("marks skipped phases with status 'skipped'", async () => {
    db.exec(`INSERT INTO tasks (id, skipped_phases) VALUES ('task-2', '["implementation"]')`);

    await runner.seedSubtasks(db, "task-2", createTestPack(), { project: "test" });

    const subtasks = db.prepare("SELECT title, status FROM subtasks WHERE task_id = 'task-2' AND title LIKE '[pipeline:%]' AND title != '[pipeline:__input__]'").all() as { title: string; status: string }[];
    expect(subtasks.find((s) => s.title === "[pipeline:implementation]")?.status).toBe("skipped");
  });

  it("unblocks downstream of skipped phase", async () => {
    // Skip implementation — review should not be blocked since its dependency is skipped
    db.exec(`INSERT INTO tasks (id, skipped_phases) VALUES ('task-3', '["implementation"]')`);

    await runner.seedSubtasks(db, "task-3", createTestPack(), { project: "test" });

    const subtasks = db.prepare("SELECT title, status FROM subtasks WHERE task_id = 'task-3' AND title LIKE '[pipeline:%]' AND title != '[pipeline:__input__]'").all() as { title: string; status: string }[];
    // Review's only dependency (implementation) is skipped, so review should become pending
    const review = subtasks.find((s) => s.title === "[pipeline:review]");
    // review depends on implementation which is skipped — so review should be unblocked
    // It becomes pending if ALL its dependencies are either root-reachable or skipped
    expect(review?.status).toBe("pending");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
pnpm test:api -- server/test/workflow/graph-runner-skip.test.ts
```

Expected: FAIL — `skipped_phases` column doesn't exist, and GraphRunner doesn't read it yet.

- [ ] **Step 3: Add skipped_phases column to tasks table**

In `server/modules/bootstrap/schema/base-schema.ts`, find the tasks table CREATE statement and add the column. Find the line with `workflow_meta_json` and add after it:

```sql
skipped_phases TEXT NOT NULL DEFAULT '[]',
```

Also update the subtasks table status CHECK constraint. Find:

```sql
status TEXT NOT NULL CHECK(status IN ('pending', 'in_progress', 'done', 'blocked')) DEFAULT 'pending',
```

Replace with:

```sql
status TEXT NOT NULL CHECK(status IN ('pending', 'in_progress', 'done', 'blocked', 'skipped')) DEFAULT 'pending',
```

- [ ] **Step 4: Add migration for existing databases**

In `server/modules/bootstrap/schema/seeds.ts`, find the migration section (inside a `try` block, around line 140+) and add:

```typescript
// Add skipped_phases column to tasks if missing
try {
  db.exec("ALTER TABLE tasks ADD COLUMN skipped_phases TEXT NOT NULL DEFAULT '[]'");
} catch {
  // Column already exists
}
```

Also add migration to allow 'skipped' status in subtasks:

```typescript
// Widen subtasks status CHECK to include 'skipped'
try {
  // SQLite doesn't support ALTER CHECK — recreate is needed only for new DBs via base-schema.
  // For existing DBs, SQLite CHECK constraints are not enforced on ALTER, so existing rows are fine.
  // New inserts with 'skipped' will work because SQLite only enforces CHECK on the column definition
  // if the table was created with it. We handle this in base-schema.ts for new databases.
} catch {
  // No action needed
}
```

Note: SQLite does not enforce CHECK constraints added via ALTER TABLE. The base-schema.ts change handles new databases; existing databases will accept `'skipped'` because SQLite's CHECK is only enforced at CREATE TABLE time for the original constraint, not for values inserted later. If strict enforcement is needed, a table rebuild migration would be required — but for this use case, the base-schema change is sufficient.

- [ ] **Step 5: Update GraphRunner.seedSubtasks to handle skipped phases**

In `server/modules/workflow/orchestration/graph-runner.ts`, update the `seedSubtasks` method. Replace the phase seeding loop (lines 136-165):

```typescript
  async seedSubtasks(
    db: Database,
    taskId: string,
    pack: LoadedPack,
    taskInput: Record<string, unknown>,
  ): Promise<void> {
    // Start workflow trace
    if (this.tracer) {
      const traceId = this.tracer.startTrace(taskId, pack.key);
      const rootSpanId = this.tracer.startSpan(traceId, `workflow:${pack.key}`, "system", undefined, {
        taskId,
        packKey: pack.key,
      });
      this.traceState.set(taskId, { traceId, rootSpanId, packKey: pack.key, phaseSpans: new Map() });
    }
    this.metrics?.incCounter("workflow.started", { pack: pack.key });

    const { phases, roots, edges } = pack.graph;
    const rootSet = new Set(roots);
    const now = Date.now();

    // Load skipped phases from task record
    let skippedSet = new Set<string>();
    try {
      const task = db.prepare("SELECT skipped_phases FROM tasks WHERE id = ?").get(taskId) as
        | { skipped_phases: string }
        | undefined;
      if (task?.skipped_phases) {
        const parsed = JSON.parse(task.skipped_phases);
        if (Array.isArray(parsed)) {
          skippedSet = new Set(parsed);
        }
      }
    } catch {
      // No skipped_phases column or invalid JSON — proceed without skipping
    }

    // Build dependency map: phaseId → set of phase IDs it depends on
    const depsOf = new Map<string, Set<string>>();
    for (const phase of phases) {
      depsOf.set(phase.id, new Set());
    }
    if (edges) {
      for (const edge of edges) {
        depsOf.get(edge.to)?.add(edge.from);
      }
    }

    for (const phase of phases) {
      const isSkipped = skippedSet.has(phase.id);

      if (isSkipped) {
        const id = randomUUID();
        db.run(
          "INSERT INTO subtasks (id, task_id, title, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          id,
          taskId,
          `[pipeline:${phase.id}]`,
          `Phase: ${phase.id} (skipped by user)`,
          "skipped",
          now,
        );
        continue;
      }

      // Determine status: pending if root OR if all dependencies are skipped
      const deps = depsOf.get(phase.id) ?? new Set();
      const allDepsSkipped = deps.size > 0 && [...deps].every((d) => skippedSet.has(d));
      const isRoot = rootSet.has(phase.id);
      const status = isRoot || allDepsSkipped ? "pending" : "blocked";

      const title = `[pipeline:${phase.id}]`;
      let description = `Phase: ${phase.id}`;
      if (isRoot || allDepsSkipped) {
        const inputParts = this.resolvePackInputs(phase, taskInput);
        if (inputParts.length > 0) {
          description += "\n\n--- Pack Input ---\n" + inputParts.join("\n");
        }
      }

      const id = randomUUID();
      db.run(
        "INSERT INTO subtasks (id, task_id, title, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        id,
        taskId,
        title,
        description,
        status,
        now,
      );
    }

    // Store full task input as metadata subtask
    if (Object.keys(taskInput).length > 0) {
      db.run(
        "INSERT INTO subtasks (id, task_id, title, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        randomUUID(),
        taskId,
        "[pipeline:__input__]",
        JSON.stringify(taskInput),
        "done",
        now,
      );
    }
  }
```

- [ ] **Step 6: Run the test to verify it passes**

```bash
pnpm test:api -- server/test/workflow/graph-runner-skip.test.ts
```

Expected: All 3 tests pass.

- [ ] **Step 7: Run full test suite**

```bash
pnpm test:api
```

Expected: No regressions.

- [ ] **Step 8: Commit**

```bash
git add server/modules/bootstrap/schema/base-schema.ts server/modules/bootstrap/schema/seeds.ts server/modules/workflow/orchestration/graph-runner.ts server/test/workflow/graph-runner-skip.test.ts
git commit -m "feat: add skipped_phases support to task creation and graph runner

New skipped_phases TEXT column on tasks stores JSON array of phase IDs.
Graph runner marks skipped phases with 'skipped' status and unblocks
downstream phases whose dependencies are all skipped."
```

---

### Task 8: Update definitions.ts Pack Seeds

**Files:**
- Modify: `server/modules/workflow/packs/definitions.ts`

- [ ] **Step 1: Update development pack seed**

In `DEFAULT_WORKFLOW_PACK_SEEDS`, find the `development` entry and update its `promptPreset` to reflect the 4-phase workflow:

```typescript
promptPreset:
  "Development workflow: analysis → planning → implementation → review. Follow the phase guidance. Produce outputs in dev_output/.",
```

- [ ] **Step 2: Update design_studio pack seed**

Find the `design_studio` entry and update its `promptPreset`:

```typescript
promptPreset:
  "Design Studio workflow: brief → exploration → execution → handoff. Follow the phase guidance. Save outputs to design_output/.",
```

- [ ] **Step 3: Update video_preprod pack seed**

Find the `video_preprod` entry and update its `promptPreset` if needed — the phase structure hasn't changed, only department names. No change needed unless the prompt references department names.

- [ ] **Step 4: Update web_research_report pack seed**

Same as above — check if promptPreset references department names. Update if it does.

- [ ] **Step 5: Validate**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add server/modules/workflow/packs/definitions.ts
git commit -m "chore: update pack seed prompt presets for new phase structures"
```

---

### Task 9: Final Validation

- [ ] **Step 1: Type check**

```bash
pnpm exec tsc --noEmit
```

- [ ] **Step 2: Lint**

```bash
pnpm lint
```

- [ ] **Step 3: Run all unit tests**

```bash
pnpm test
```

- [ ] **Step 4: Format**

```bash
pnpm format
```

- [ ] **Step 5: Build check**

```bash
pnpm build
```

- [ ] **Step 6: Final commit if formatting changed anything**

```bash
git add -A && git diff --cached --quiet || git commit -m "chore: format after pack restructure"
```
