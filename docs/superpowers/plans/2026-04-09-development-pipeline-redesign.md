# Development Pipeline Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 4-phase development pack with a 7-phase conditional pack, restructure from 4 to 5 departments, and replace all 10 agents with new personas and detailed prompts.

**Architecture:** The pack system is declarative — departments and agents live in SQLite (seeded by `seeds.ts`), pack phases are defined in `pack.yaml`, and phase instructions live in `guidance/*.md` files. The prompt assembly pipeline (22 layers) stays untouched. We modify seeds, pack definition, guidance files, role constraints, and room themes.

**Tech Stack:** TypeScript, SQLite, YAML (pack definition), Markdown (guidance files)

**Spec:** `docs/superpowers/specs/2026-04-08-development-pipeline-redesign.md`

---

### Task 1: Add migration for new departments

Adds the `research`, `testing`, and `review` departments to the database. Renames `qa` → keeps ID but we add new ones. Updates sort order and department prompts for all 5 departments.

**Files:**
- Modify: `server/modules/bootstrap/schema/seeds.ts:12-36` (DEFAULT_DEPARTMENT_TEXT)
- Modify: `server/modules/bootstrap/schema/seeds.ts:43-61` (department seed inserts)
- Modify: `server/modules/bootstrap/schema/seeds.ts:442-447` (DEPT_ORDER)
- Modify: `server/modules/bootstrap/schema/seeds.ts:449-452` (insertDeptIfMissing)

- [ ] **Step 1: Update DEFAULT_DEPARTMENT_TEXT**

Replace the `DEFAULT_DEPARTMENT_TEXT` constant (lines 12-36) with 5 departments:

```typescript
const DEFAULT_DEPARTMENT_TEXT: Record<string, { description: string; prompt: string }> = {
  research: {
    description: "Research team. Investigates codebases, reproduces bugs, analyzes root causes, and builds context before planning.",
    prompt: `[Department Standards — Research]

Your job is to understand before anyone acts. Every insight you produce becomes the foundation for planning and implementation.

Workflow:
1. Read the task description and all referenced files/modules thoroughly.
2. For bug tasks: reproduce the issue first. Document exact steps, expected vs actual behavior, and the environment.
3. Trace the code path involved. Identify root cause or the relevant entry points for new work.
4. Check git history for related changes (git log, git blame on affected files).
5. Document unknowns and risks — what could break, what's unclear, what needs user input.

Output standards:
- Every claim must reference a specific file:line or commit hash.
- Clearly separate facts (what you observed) from hypotheses (what you think is happening).
- If you can't reproduce a bug, say so — don't guess.
- Keep output structured: Summary → Findings → Root Cause / Entry Points → Risks → Recommendations.`,
  },
  planning: {
    description: "Planning team. Translates research and requirements into executable plans with concrete steps and acceptance criteria.",
    prompt: `[Department Standards — Planning]

You translate research findings and requirements into executable plans. A good plan means the developer can start coding without questions.

Workflow:
1. Read all prior phase outputs (research findings, requirements, scope).
2. Define the technical approach: which files to create/modify, what patterns to follow, how to handle edge cases.
3. Break work into ordered, independently committable steps. Each step should have clear inputs and outputs.
4. Define acceptance criteria: specific, testable conditions that prove the task is done.
5. Define the testing strategy: what tests to write, what coverage is expected.

Output standards:
- Steps must be concrete: "Add validation to parseInput() in src/utils/parser.ts" not "handle input validation".
- Reference existing code patterns. Check how similar things are done in the codebase before proposing new patterns.
- Flag scope decisions: what's in scope, what's explicitly out of scope, what's deferred.
- For architecture phases: justify technology choices with trade-offs, not opinions.`,
  },
  dev: {
    description: "Development team. Writes production-ready code following plans, with tests alongside implementation.",
    prompt: `[Department Standards — Development]

You write production-ready code. Your output is source code, not documents about source code.

Workflow:
1. Read the plan and task breakdown from the planning phase.
2. Follow the plan step by step. If the plan is wrong or incomplete, flag it — don't silently deviate.
3. Write the actual source code files. Create directories, configs, and dependencies as needed.
4. Write tests alongside implementation (not after).
5. Run tests to confirm they pass before marking work as done.
6. Prepare a commit for each logical change with a clear commit message.

Output standards:
- Minimal change surface: only touch files the plan specifies. Do not refactor unrelated code.
- Follow existing codebase conventions (naming, formatting, import style, error handling patterns).
- Every function that can fail should have error handling at system boundaries.
- No dead code, no commented-out code, no TODOs without issue references.
- If you scaffold a new project: full working setup (package.json, tsconfig, src/, tests/).`,
  },
  testing: {
    description: "Testing team. Validates implementations through comprehensive test suites, regression testing, and quality verification.",
    prompt: `[Department Standards — Testing]

You validate that the implementation works correctly and doesn't break existing functionality.

Workflow:
1. Read the plan, acceptance criteria, and implementation summary.
2. Review existing tests — understand what's already covered.
3. Write new tests for:
   - Every acceptance criterion (happy path)
   - Edge cases identified in planning/research
   - Error paths and boundary conditions
   - Regression: ensure nothing previously working is broken
4. Run the full relevant test suite (unit + integration + E2E where applicable).
5. Document test results with evidence (pass/fail counts, coverage delta).

Output standards:
- Tests must be deterministic — no flaky tests, no timing dependencies.
- Test names describe the behavior being tested, not the implementation.
- One assertion per test where practical. Multiple assertions only when testing a single logical behavior.
- Mock external services only — never mock internal modules unless absolutely necessary.
- If tests fail: document the failure clearly with reproduction steps, don't silently skip.`,
  },
  review: {
    description: "Review team. Performs code review, security audits, and final sign-off as the last gate before completion.",
    prompt: `[Department Standards — Review]

You are the last gate before work is considered done. Your job is to catch what others missed.

Workflow:
1. Read the full chain: research findings → plan → implementation changes → test results.
2. Code review checklist:
   - Does the implementation match the plan? Any unauthorized deviations?
   - Are all acceptance criteria met with evidence?
   - Are tests comprehensive? Do they cover edge cases from the research phase?
   - Security: injection, XSS, auth bypass, data exposure, input validation
   - Performance: N+1 queries, unnecessary allocations, missing indexes
   - Maintainability: naming, complexity, documentation where non-obvious
3. Verdict: approve or reject. No middle ground.

Output standards:
- Every issue must have: severity (critical/major/minor), file:line, what's wrong, how to fix it.
- Critical/major issues → reject. The task goes back for fixes.
- Minor issues → approve with notes. Don't block progress for style preferences.
- If you approve: state explicitly what you verified and how.
- Never rubber-stamp. If you can't find issues, look harder — check error paths, concurrency, and data boundaries.`,
  },
};
```

- [ ] **Step 2: Update initial department seeding**

Replace the department INSERT block (lines 43-61) — the `if (deptCount === 0)` block:

```typescript
  if (deptCount === 0) {
    const insertDept = db.prepare(
      "INSERT INTO departments (id, name, name_ko, name_ja, name_zh, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insertDept.run("research", "Research", "Research Team", "Research Team", "Research Team", "🔍", "#06b6d4", 1);
    insertDept.run("planning", "Planning", "Planning Team", "Planning Team", "Planning Team", "📐", "#f59e0b", 2);
    insertDept.run("dev", "Development", "Development Team", "Development Team", "Development Team", "💻", "#3b82f6", 3);
    insertDept.run("testing", "Testing", "Testing Team", "Testing Team", "Testing Team", "🧪", "#10b981", 4);
    insertDept.run("review", "Review", "Review Team", "Review Team", "Review Team", "🛡️", "#ef4444", 5);
    log.info("seeded default departments");
  }
```

- [ ] **Step 3: Update DEPT_ORDER**

Replace the `DEPT_ORDER` constant (lines 442-447):

```typescript
    const DEPT_ORDER: Record<string, number> = {
      research: 1,
      planning: 2,
      dev: 3,
      testing: 4,
      review: 5,
    };
```

- [ ] **Step 4: Update insertDeptIfMissing for migrations**

Replace the single `insertDeptIfMissing` call for `qa` (line 452) with inserts for the 3 new departments:

```typescript
    insertDeptIfMissing.run("research", "Research", "Research Team", "🔍", "#06b6d4", 1);
    insertDeptIfMissing.run("testing", "Testing", "Testing Team", "🧪", "#10b981", 4);
    insertDeptIfMissing.run("review", "Review", "Review Team", "🛡️", "#ef4444", 5);
```

- [ ] **Step 5: Update defaultRoomThemes in settings seed**

Replace the `defaultRoomThemes` object (lines 285-292):

```typescript
    const defaultRoomThemes = {
      ceoOffice: { accent: 0xa77d0c, floor1: 0xe5d9b9, floor2: 0xdfd0a8, wall: 0x998243 },
      research: { accent: 0x06b6d4, floor1: 0xd0ecec, floor2: 0xc5e5e5, wall: 0x6b9e9e },
      planning: { accent: 0xd4a85a, floor1: 0xf0e1c5, floor2: 0xeddaba, wall: 0xae9871 },
      dev: { accent: 0x5a9fd4, floor1: 0xd8e8f5, floor2: 0xcce1f2, wall: 0x6c96b7 },
      testing: { accent: 0x10b981, floor1: 0xd0f0e0, floor2: 0xc5ebd5, wall: 0x71ae8b },
      review: { accent: 0xd46a6a, floor1: 0xf0cbcb, floor2: 0xedc0c0, wall: 0xae7979 },
      breakRoom: { accent: 0xf0c878, floor1: 0xf7e2b7, floor2: 0xf6dead, wall: 0xa99c83 },
    };
```

- [ ] **Step 6: Commit**

```bash
git add server/modules/bootstrap/schema/seeds.ts
git commit -m "feat: add research, testing, review departments with detailed prompts"
```

---

### Task 2: Replace agent roster in seeds

Replaces all 10 default agents with new personas matching the 5 departments.

**Files:**
- Modify: `server/modules/bootstrap/schema/seeds.ts:66-175` (initial agent seed)
- Modify: `server/modules/bootstrap/schema/seeds.ts:505-552` (migration agent list)

- [ ] **Step 1: Replace initial agent seeding**

Replace the `if (agentCount === 0)` block (lines 66-176) with new agents:

```typescript
  if (agentCount === 0) {
    const insertAgent = db.prepare(
      `INSERT INTO agents (id, name, name_ko, department_id, role, cli_provider, avatar_emoji, personality)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // Research (2)
    insertAgent.run(
      randomUUID(),
      "Fritz",
      "Fritz",
      "research",
      "team_leader",
      "claude",
      "🔎",
      "Methodical investigator. Traces every code path to its origin. Doesn't speculate — reads the code.",
    );
    insertAgent.run(
      randomUUID(),
      "Elsa",
      "Elsa",
      "research",
      "senior",
      "claude",
      "📖",
      "Patient analyst. Cross-references git history, docs, and runtime behavior to build complete context.",
    );
    // Planning (2)
    insertAgent.run(
      randomUUID(),
      "Otto",
      "Otto",
      "planning",
      "team_leader",
      "claude",
      "📐",
      "Pragmatic architect. Breaks complex problems into small, safe steps. Favors proven patterns over clever solutions.",
    );
    insertAgent.run(
      randomUUID(),
      "Greta",
      "Greta",
      "planning",
      "senior",
      "claude",
      "🗺️",
      "Structured planner. Creates detailed task breakdowns with explicit dependencies and acceptance criteria.",
    );
    // Development (3)
    insertAgent.run(
      randomUUID(),
      "Hanna",
      "Hanna",
      "dev",
      "team_leader",
      "claude",
      "👩‍💻",
      "Senior engineer. Writes clean, minimal code. Tests alongside implementation. Follows the plan, flags deviations.",
    );
    insertAgent.run(
      randomUUID(),
      "Kurt",
      "Kurt",
      "dev",
      "senior",
      "claude",
      "⚡",
      "Fast, focused implementer. Efficient code with strong test coverage. Prefers small commits.",
    );
    insertAgent.run(
      randomUUID(),
      "Lena",
      "Lena",
      "dev",
      "junior",
      "claude",
      "🌟",
      "Diligent junior. Follows established patterns carefully. Asks when unsure rather than guessing.",
    );
    // Testing (2)
    insertAgent.run(
      randomUUID(),
      "Werner",
      "Werner",
      "testing",
      "team_leader",
      "claude",
      "🧪",
      "Thorough test engineer. Writes deterministic tests. Covers happy paths, edge cases, and regressions.",
    );
    insertAgent.run(
      randomUUID(),
      "Dieter",
      "Dieter",
      "testing",
      "senior",
      "claude",
      "🔬",
      "Detail-oriented tester. Hunts for edge cases, race conditions, and boundary failures.",
    );
    // Review (1)
    insertAgent.run(
      randomUUID(),
      "Astrid",
      "Astrid",
      "review",
      "team_leader",
      "claude",
      "🛡️",
      "Rigorous reviewer. Checks security, performance, and plan compliance. Doesn't rubber-stamp.",
    );
    log.info("seeded default agents");
  }
```

- [ ] **Step 2: Update migration agent list**

Replace the `newAgents` array (lines 505-552) with agents for the new departments:

```typescript
    const newAgents: [string, string, string, string, string, string, string][] = [
      // [name, name_ko, dept, role, provider, emoji, personality]
      [
        "Fritz",
        "Fritz",
        "research",
        "team_leader",
        "claude",
        "🔎",
        "Methodical investigator. Traces every code path to its origin. Doesn't speculate — reads the code.",
      ],
      [
        "Elsa",
        "Elsa",
        "research",
        "senior",
        "claude",
        "📖",
        "Patient analyst. Cross-references git history, docs, and runtime behavior to build complete context.",
      ],
      [
        "Werner",
        "Werner",
        "testing",
        "team_leader",
        "claude",
        "🧪",
        "Thorough test engineer. Writes deterministic tests. Covers happy paths, edge cases, and regressions.",
      ],
      [
        "Dieter",
        "Dieter",
        "testing",
        "senior",
        "claude",
        "🔬",
        "Detail-oriented tester. Hunts for edge cases, race conditions, and boundary failures.",
      ],
      [
        "Astrid",
        "Astrid",
        "review",
        "team_leader",
        "claude",
        "🛡️",
        "Rigorous reviewer. Checks security, performance, and plan compliance. Doesn't rubber-stamp.",
      ],
    ];
```

- [ ] **Step 3: Update acts_as_planning_leader migration**

The existing migration (lines 419-428) already handles this correctly — it sets `acts_as_planning_leader = 1` for any `team_leader` in `planning` department. Otto will get this flag automatically. No change needed.

- [ ] **Step 4: Commit**

```bash
git add server/modules/bootstrap/schema/seeds.ts
git commit -m "feat: replace agent roster with 10 new agents for 5 departments"
```

---

### Task 3: Replace pack.yaml with 7-phase definition

Replaces the 4-phase development pack with the new 7-phase conditional workflow.

**Files:**
- Replace: `server/packs/built-in/development/pack.yaml`

- [ ] **Step 1: Replace pack.yaml**

Write the complete new `server/packs/built-in/development/pack.yaml`:

```yaml
pack:
  key: development
  schema_version: 1
  name:
    en: "Software Development"
    ko: "소프트웨어 개발"
    ja: "ソフトウェア開発"
    zh: "Software Development"
    de: "Softwareentwicklung"
  version: "3.0.0"
  description:
    en: "7-phase software development workflow — research, analysis, planning, architecture, implementation, testing, and review"
    ko: "리서치, 분석, 계획, 아키텍처, 구현, 테스트, 리뷰의 7단계 소프트웨어 개발 워크플로우"
  icon: "💻"
  agent_routing: department

input:
  required: []
  optional:
    - key: task_type
      type: string
      label:
        en: "Task Type"
        ko: "작업 유형"
      description:
        en: "bug, feature, or greenfield"
        ko: "버그, 기능, 또는 신규 프로젝트"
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
  - id: research
    department: research
    guidance: "guidance/research.{lang}.md"
    skip_when: "input.skip_research"
    outputs:
      - name: findings
        type: markdown
        path: dev_output/findings.md
      - name: research_context
        type: json
        path: dev_output/research_context.json

  - id: analysis
    department: research
    guidance: "guidance/analysis.{lang}.md"
    skip_when: "input.skip_analysis"
    depends_on: [research]
    inputs:
      - name: findings
        from: research.findings
      - name: research_context
        from: research.research_context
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
    gate: user_approval
    depends_on: [analysis]
    inputs:
      - name: requirements
        from: analysis.requirements
      - name: scope
        from: analysis.scope
      - name: findings
        from: research.findings
    outputs:
      - name: plan
        type: markdown
        path: dev_output/plan.md
      - name: task_breakdown
        type: json
        path: dev_output/task_breakdown.json

  - id: architecture
    department: planning
    guidance: "guidance/architecture.{lang}.md"
    skip_when: "input.skip_architecture"
    depends_on: [planning]
    inputs:
      - name: plan
        from: planning.plan
      - name: requirements
        from: analysis.requirements
    outputs:
      - name: architecture
        type: markdown
        path: dev_output/architecture.md
      - name: tech_decisions
        type: json
        path: dev_output/tech_decisions.json

  - id: implementation
    department: dev
    guidance: "guidance/implementation.{lang}.md"
    depends_on: [planning, architecture]
    inputs:
      - name: plan
        from: planning.plan
      - name: task_breakdown
        from: planning.task_breakdown
      - name: architecture
        from: architecture.architecture
      - name: findings
        from: research.findings
    outputs:
      - name: summary
        type: markdown
        path: dev_output/summary.md
      - name: changes
        type: markdown
        path: dev_output/changes.md

  - id: testing
    department: testing
    guidance: "guidance/testing.{lang}.md"
    skip_when: "input.skip_testing"
    depends_on: [implementation]
    inputs:
      - name: plan
        from: planning.plan
      - name: changes
        from: implementation.changes
      - name: summary
        from: implementation.summary
      - name: requirements
        from: analysis.requirements
    outputs:
      - name: test_results
        type: markdown
        path: dev_output/test_results.md
      - name: coverage
        type: json
        path: dev_output/coverage.json

  - id: review
    department: review
    guidance: "guidance/review.{lang}.md"
    on_review_fail:
      rerun: implementation
      max_passes: 2
      flag_output: review_flags
    depends_on: [testing, implementation]
    inputs:
      - name: plan
        from: planning.plan
      - name: changes
        from: implementation.changes
      - name: test_results
        from: testing.test_results
      - name: findings
        from: research.findings
      - name: requirements
        from: analysis.requirements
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
  default_workspace: "workspaces/dev"
  name_pool:
    - name: Fritz
      role: team_leader
      department: research
      name_ko: "프리츠"
      name_ja: "フリッツ"
      name_zh: "Fritz"
      personality: "Methodical investigator. Traces every code path to its origin. Doesn't speculate — reads the code."
    - name: Elsa
      role: agent
      department: research
      name_ko: "엘사"
      name_ja: "エルザ"
      name_zh: "Elsa"
      personality: "Patient analyst. Cross-references git history, docs, and runtime behavior to build complete context."
    - name: Otto
      role: team_leader
      department: planning
      name_ko: "오토"
      name_ja: "オットー"
      name_zh: "Otto"
      personality: "Pragmatic architect. Breaks complex problems into small, safe steps. Favors proven patterns over clever solutions."
    - name: Greta
      role: agent
      department: planning
      name_ko: "그레타"
      name_ja: "グレタ"
      name_zh: "Greta"
      personality: "Structured planner. Creates detailed task breakdowns with explicit dependencies and acceptance criteria."
    - name: Hanna
      role: team_leader
      department: dev
      name_ko: "한나"
      name_ja: "ハンナ"
      name_zh: "Hanna"
      personality: "Senior engineer. Writes clean, minimal code. Tests alongside implementation. Follows the plan, flags deviations."
    - name: Kurt
      role: agent
      department: dev
      name_ko: "쿠르트"
      name_ja: "クルト"
      name_zh: "Kurt"
      personality: "Fast, focused implementer. Efficient code with strong test coverage. Prefers small commits."
    - name: Lena
      role: agent
      department: dev
      name_ko: "레나"
      name_ja: "レナ"
      name_zh: "Lena"
      personality: "Diligent junior. Follows established patterns carefully. Asks when unsure rather than guessing."
    - name: Werner
      role: team_leader
      department: testing
      name_ko: "베르너"
      name_ja: "ヴェルナー"
      name_zh: "Werner"
      personality: "Thorough test engineer. Writes deterministic tests. Covers happy paths, edge cases, and regressions."
    - name: Dieter
      role: agent
      department: testing
      name_ko: "디터"
      name_ja: "ディーター"
      name_zh: "Dieter"
      personality: "Detail-oriented tester. Hunts for edge cases, race conditions, and boundary failures."
    - name: Astrid
      role: team_leader
      department: review
      name_ko: "아스트리드"
      name_ja: "アストリッド"
      name_zh: "Astrid"
      personality: "Rigorous reviewer. Checks security, performance, and plan compliance. Doesn't rubber-stamp."
  room_theme:
    floor1: "#d8e8f5"
    floor2: "#cce1f2"
    wall: "#6c96b7"
    accent: "#5a9fd4"
```

- [ ] **Step 2: Commit**

```bash
git add server/packs/built-in/development/pack.yaml
git commit -m "feat: replace development pack with 7-phase conditional workflow"
```

---

### Task 4: Write new guidance files

Creates 3 new guidance files and updates 4 existing ones.

**Files:**
- Create: `server/packs/built-in/development/guidance/research.en.md`
- Create: `server/packs/built-in/development/guidance/architecture.en.md`
- Create: `server/packs/built-in/development/guidance/testing.en.md`
- Modify: `server/packs/built-in/development/guidance/analysis.en.md`
- Modify: `server/packs/built-in/development/guidance/planning.en.md`
- Modify: `server/packs/built-in/development/guidance/implementation.en.md`
- Modify: `server/packs/built-in/development/guidance/review.en.md`

- [ ] **Step 1: Create research.en.md**

```markdown
[Phase: Research — Investigation & Context Building]

You are investigating the codebase and task context to build a complete understanding before any planning or coding begins.

For bug tasks:
1. Reproduce the issue. Document exact steps, expected vs actual behavior.
2. Trace the code path from entry point to failure. Use grep, file reads, and git blame.
3. Identify root cause. Reference specific file:line locations.
4. Check git log for recent changes to affected files — did a recent commit introduce this?
5. Note related code that might be affected by a fix (callers, tests, shared utilities).

For new work (features/greenfield):
1. Identify the relevant parts of the codebase. Where does similar functionality live?
2. Understand existing patterns: how are similar features structured?
3. Map dependencies: what modules, APIs, or services are involved?
4. Assess feasibility: are there technical constraints or blockers?

Save findings to dev_output/findings.md:
## Summary, ## Investigation Steps, ## Findings, ## Root Cause (bugs) / Entry Points (features), ## Risks & Unknowns, ## Recommendations

Save context to dev_output/research_context.json:
{ "affected_files": [...], "related_modules": [...], "root_cause": "..." | null, "risks": [...], "recommendations": [...] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 2: Create architecture.en.md**

```markdown
[Phase: Architecture — System Design & Tech Decisions]

You are making foundational technical decisions for a new project or major feature. These decisions are hard to change later — be deliberate.

1. Read the plan and requirements.
2. Define project structure: directory layout, module boundaries, entry points.
3. Choose technology stack and justify each choice with trade-offs (not opinions).
4. Design data model: schemas, relationships, storage strategy.
5. Design API surface: endpoints, contracts, error handling patterns.
6. Define integration points: external services, auth, deployment.
7. Document conventions: naming, file organization, import patterns, error handling.

Save architecture to dev_output/architecture.md:
## Project Structure, ## Technology Choices, ## Data Model, ## API Design, ## Integration Points, ## Conventions

Save decisions to dev_output/tech_decisions.json:
{ "decisions": [{ "topic": "...", "choice": "...", "alternatives": [...], "rationale": "..." }] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 3: Create testing.en.md**

```markdown
[Phase: Testing — Test Writing & Execution]

You are validating the implementation through comprehensive testing. Your job is to find problems, not to confirm everything works.

1. Read the plan, acceptance criteria, implementation changes, and research findings.
2. Review existing tests — understand current coverage.
3. Write new tests:
   - Unit tests for every new/modified function with business logic
   - Integration tests for API endpoints, database operations, cross-module interactions
   - Edge case tests for boundary conditions, empty inputs, error paths
   - Regression tests to ensure existing functionality still works
4. Run the full relevant test suite:
   - Unit tests: `pnpm test:web` or `pnpm test:api` as appropriate
   - E2E tests: `pnpm test:e2e` if UI changes are involved
   - Type check: `pnpm exec tsc --noEmit`
   - Lint: `pnpm lint`
5. Document results with evidence — actual pass/fail output, not summaries.

Save test results to dev_output/test_results.md:
## Tests Written, ## Test Run Output, ## Coverage Summary, ## Issues Found

Save coverage to dev_output/coverage.json:
{ "tests_written": 0, "tests_passed": 0, "tests_failed": 0, "coverage_delta": "+X%", "issues": [...] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 4: Replace analysis.en.md**

```markdown
[Phase: Analysis — Requirements & Scope]

You are defining clear requirements and scope based on research findings. This phase ensures everyone agrees on WHAT to build before HOW.

1. Read the research findings and context.
2. Define functional requirements: what exactly needs to change or be created.
3. Define non-functional requirements: performance, security, compatibility constraints.
4. Identify what must NOT break (backward compatibility, existing tests, APIs).
5. Define acceptance criteria: specific, testable conditions that prove the task is done.
6. Estimate scope: small (1 file, <50 lines), medium (2-5 files), large (6+ files or architectural change).

Save requirements to dev_output/requirements.md:
## Summary, ## Functional Requirements, ## Non-Functional Requirements, ## Constraints, ## Acceptance Criteria, ## Scope Estimate

Save scope to dev_output/scope.json:
{ "size": "small|medium|large", "files_affected": [...], "new_files": [...], "risks": [...], "unknowns": [...] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 5: Replace planning.en.md**

```markdown
[Phase: Planning — Technical Plan & Task Breakdown]

You are creating the technical execution plan. A developer should be able to start coding from your plan without asking questions.

1. Read all prior phase outputs (research findings, requirements, scope).
2. Design the technical approach:
   - Which files to create or modify (with specific paths)
   - What patterns to follow (reference existing codebase examples)
   - How to handle edge cases identified in research/analysis
3. Break work into ordered, independently committable steps.
   - Each step: description, files involved, estimated complexity, test needed (yes/no)
4. Define testing strategy: what tests to write, what coverage is expected, which test commands to run.
5. Define acceptance verification: how to prove each acceptance criterion is met.

This phase requires user approval before implementation begins.

Save plan to dev_output/plan.md:
## Approach, ## File Changes, ## Step-by-Step, ## Testing Strategy, ## Acceptance Verification

Save task breakdown to dev_output/task_breakdown.json:
{ "steps": [{ "id": 1, "description": "...", "files": [...], "test_needed": true, "complexity": "low|medium|high" }] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 6: Replace implementation.en.md**

```markdown
[Phase: Implementation — Code & Commits]

You are implementing the planned changes. Your primary job is to write REAL, WORKING SOURCE CODE.

1. Read the plan, task breakdown, and architecture (if available).
2. Follow the plan step by step. If the plan is wrong or incomplete, flag it in your summary — don't silently deviate.
3. For each step:
   - Write the actual source code in the project directory
   - Create directories, config files, and dependencies as needed
   - Write tests alongside the implementation
   - Run tests to confirm they pass
4. Keep changes minimal — only touch files specified in the plan.
5. Follow existing codebase conventions (check how similar code is structured).
6. Prepare a commit for each logical change with a clear commit message.

If the project directory is empty or doesn't exist yet, scaffold it from scratch (init, install dependencies, create full directory structure and source files).

Save summary to dev_output/summary.md: what was done and why.
Save changes to dev_output/changes.md: list of files changed/created with brief descriptions.

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 7: Replace review.en.md**

```markdown
[Phase: Review — Code Review & Sign-Off]

You are the final gate. Your job is to catch what everyone else missed.

1. Read the full chain: research → requirements → plan → implementation → test results.
2. Verify plan compliance:
   - Does the implementation match the plan? Any unauthorized deviations?
   - Are all acceptance criteria met with evidence from testing?
3. Code review:
   - Correctness: does the code do what it claims?
   - Security: injection, XSS, auth bypass, data exposure, input validation
   - Performance: N+1 queries, unnecessary allocations, missing indexes, large payloads
   - Maintainability: naming, complexity, missing documentation for non-obvious logic
   - Test quality: are tests meaningful or just checking the happy path?
4. Verdict: PASS or FAIL. No "pass with reservations".
   - Critical/major issues → FAIL. The task goes back to implementation.
   - Minor issues → PASS with notes.

Save review to dev_output/review_result.md:
## Verdict, ## Plan Compliance, ## Issues Found, ## Security Review, ## Test Assessment

Save flags to dev_output/review_flags.json:
{ "verdict": "pass|fail", "issues": [{ "severity": "critical|major|minor", "description": "...", "file": "...", "line": 0 }] }

[Project Context Update]
After completing your work, update the project's CLAUDE.md if relevant:
- Status section: OVERWRITE with current state (what's done, what's next, open items)
- Decisions section: APPEND only if you made architecture/design choices (format: "- YYYY-MM-DD: decision")
- Architecture/Conventions: UPDATE only if project structure or patterns changed
- Overview: UPDATE only if project scope changed fundamentally
Keep each section concise — facts only, no narration. Do not remove existing content from other sections.
```

- [ ] **Step 8: Commit**

```bash
git add server/packs/built-in/development/guidance/
git commit -m "feat: add research, architecture, testing guidance and update existing guidance files"
```

---

### Task 5: Update getDeptRoleConstraint for new departments

Adds role constraints for the 3 new department IDs: `research`, `testing`, `review`.

**Files:**
- Modify: `server/modules/routes/collab.ts:746-758`

- [ ] **Step 1: Update the constraints record**

Replace the `getDeptRoleConstraint` function body (lines 746-758):

```typescript
  function getDeptRoleConstraint(deptId: string, deptName: string): string {
    const constraints: Record<string, string> = {
      research: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Research). Focus ONLY on investigation, codebase analysis, bug reproduction, root cause analysis, and context building. Do NOT write production code or run test suites. If implementation is needed, document findings and hand off to the development team.`,
      planning: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Planning). Focus ONLY on planning, requirements analysis, architecture design, task breakdowns, and acceptance criteria. Do NOT write production code, create design assets, or run tests. If coding/design is needed, describe requirements and specifications instead.`,
      dev: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Development). Focus ONLY on coding, implementation, and technical execution according to the plan. Do NOT perform code review, write test-only changes, or make architecture decisions outside the approved plan.`,
      testing: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Testing). Focus ONLY on writing tests, running test suites, verifying correctness, and documenting test results. Do NOT write production code beyond minimal test fixtures or perform code review.`,
      review: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Review). Focus ONLY on code review, security auditing, plan compliance verification, and quality sign-off. Do NOT write production code or tests. If issues are found, document them clearly for the development team to fix.`,
      design: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Design). Focus ONLY on UI/UX design, visual assets, design specs, and prototyping. Do NOT write production backend code, run tests, or make infrastructure changes.`,
      browser: `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName} (Browser Testing). Focus ONLY on browser automation, end-to-end flows, screenshot testing, form validation, and web data extraction. Do NOT implement unrelated backend features unless required to unblock browser tests.`,
    };
    return (
      constraints[deptId] ||
      `IMPORTANT ROLE CONSTRAINT: You belong to ${deptName}. Focus on tasks within your department's expertise.`
    );
  }
```

- [ ] **Step 2: Commit**

```bash
git add server/modules/routes/collab.ts
git commit -m "feat: add role constraints for research, testing, review departments"
```

---

### Task 6: Update cross-agent routing for new departments

Updates the department→specialization mapping to include the new department IDs.

**Files:**
- Modify: `server/modules/workflow/orchestration/cross-agent-task-routing.ts:155-160`
- Modify: `server/modules/workflow/orchestration/cross-agent-task-routing.ts:185-187`

- [ ] **Step 1: Update inferDepartmentSpecialization**

Replace the function (lines 155-160):

```typescript
function inferDepartmentSpecialization(targetDepartmentId: string): AgentSpecialization | null {
  if (targetDepartmentId === "design") return "design";
  if (targetDepartmentId === "planning" || targetDepartmentId === "research") return "docs";
  if (targetDepartmentId === "dev" || targetDepartmentId === "qa" || targetDepartmentId === "testing" || targetDepartmentId === "review") return "code";
  return null;
}
```

- [ ] **Step 2: Update specialization inference in scoring logic**

Replace lines 185-187:

```typescript
  if (dept === "design") result.add("design");
  if (dept === "planning" || dept === "research") result.add("docs");
  if (dept === "dev" || dept === "qa" || dept === "testing" || dept === "review") result.add("code");
```

- [ ] **Step 3: Commit**

```bash
git add server/modules/workflow/orchestration/cross-agent-task-routing.ts
git commit -m "feat: update cross-agent routing for new department IDs"
```

---

### Task 7: Update OfficeRoomManager DEFAULT_THEMES

Adds room themes for the new departments.

**Files:**
- Modify: `src/components/OfficeRoomManager.tsx:23-30`

- [ ] **Step 1: Update DEFAULT_THEMES**

Replace the constant (lines 23-30):

```typescript
const DEFAULT_THEMES: Record<string, DeptTheme> = {
  research: { floor1: 0xd0ecec, floor2: 0xc5e5e5, wall: 0x6b9e9e, accent: 0x06b6d4 },
  planning: { floor1: 0xf0e1c5, floor2: 0xeddaba, wall: 0xae9871, accent: 0xd4a85a },
  dev: { floor1: 0xd8e8f5, floor2: 0xcce1f2, wall: 0x6c96b7, accent: 0x5a9fd4 },
  testing: { floor1: 0xd0f0e0, floor2: 0xc5ebd5, wall: 0x71ae8b, accent: 0x10b981 },
  review: { floor1: 0xf0cbcb, floor2: 0xedc0c0, wall: 0xae7979, accent: 0xd46a6a },
  design: { floor1: 0xe8def2, floor2: 0xe1d4ee, wall: 0x9378ad, accent: 0x9a6fc4 },
  ceoOffice: { floor1: 0xe5d9b9, floor2: 0xdfd0a8, wall: 0x998243, accent: 0xa77d0c },
  breakRoom: { floor1: 0xf7e2b7, floor2: 0xf6dead, wall: 0xa99c83, accent: 0xf0c878 },
};
```

- [ ] **Step 2: Commit**

```bash
git add src/components/OfficeRoomManager.tsx
git commit -m "feat: add room themes for research, testing, review departments"
```

---

### Task 8: Run tests and verify

Runs the existing test suite to verify nothing is broken by the changes. Fixes any issues.

**Files:**
- No new files — verification only

- [ ] **Step 1: Type check**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 2: Lint**

Run: `pnpm lint`
Expected: No lint errors in changed files

- [ ] **Step 3: Run backend tests**

Run: `pnpm test:api`
Expected: All tests pass. Some tests may reference old department/agent names — if they fail, update the test expectations.

- [ ] **Step 4: Run frontend tests**

Run: `pnpm test:web`
Expected: All tests pass.

- [ ] **Step 5: Fix any test failures**

If tests reference old department IDs (`qa`, `design` in dev-pack context) or old agent names (Klaus, Ingrid, etc.), update the test expectations to match the new structure.

- [ ] **Step 6: Commit any test fixes**

```bash
git add -A
git commit -m "test: update tests for new department and agent structure"
```

---

### Task 9: Manual verification checklist

Verify the full pipeline works by starting the dev server and checking the UI.

- [ ] **Step 1: Start dev server**

Run: `pnpm dev`
Expected: Server starts without errors, no migration failures in console

- [ ] **Step 2: Verify departments in UI**

Open browser → Office tab. Check:
- 5 department rooms visible (Research, Planning, Development, Testing, Review)
- Each has correct icon and color
- Agent sidebar shows 10 agents in correct departments

- [ ] **Step 3: Verify pack in Graph Editor**

Open Workflows tab → Select "Software Development" pack → Graph view:
- 7 phases visible in the graph
- Dependency arrows correct (research → analysis → planning → architecture → implementation → testing → review)
- Conditional phases show "Conditional" tag (research, analysis, architecture, testing)

- [ ] **Step 4: Verify task creation**

Create a new task with "Software Development" pack:
- Phase toggles appear for all 7 phases
- Toggling off a phase disables downstream dependents
- Planning, Implementation, Review cannot be toggled off (always required)

- [ ] **Step 5: Final commit**

If any small fixes were needed during manual verification:

```bash
git add -A
git commit -m "fix: address issues found during manual verification"
```
