# Research Pack Improvements — Design Spec

> Smart model routing, improved phase prompts, and pipeline hardening for `web_research_report`.

**Date:** 2026-03-18
**Status:** Implemented (merged in PR #4)
**Scope:** Backend only (no frontend changes)

---

## 1. Problem Statement

The `web_research_report` pipeline produces mediocre research output despite having access to multiple capable models. Three root causes:

1. **No model routing** — The same agent/model runs all 5 phases, regardless of each phase's cognitive demands. The video pipeline already routes by department per phase; research does not.
2. **Shallow phase prompts** — Each phase gets 3–4 mechanical lines ("read X, save Y") with no methodological guidance. Agents don't know *how* to research well, only *where* to save files.
3. **No artifact validation** — Malformed or missing intermediate files silently degrade downstream phases. No transaction safety on phase advancement.

## 2. Goals

- Research output quality significantly improves across diverse topics.
- Each pipeline phase uses the best-suited model via department-based routing.
- Phase prompts encode topic-independent research methodology.
- Artifact schemas are validated; pipeline advancement is transaction-safe.
- All changes are backward-compatible with existing research tasks.

## 3. Non-Goals

- Skill creation or skill auto-bootstrap (user will handle separately).
- Frontend/UI changes.
- Changes to agent roles (Junior/Senior remain cosmetic).
- Changes to the `quick`/`standard`/`deep` depth system itself.

---

## 4. Design

### 4.1 Model Routing via Department Map

Add `RESEARCH_PHASE_DEPARTMENT_MAP` analogous to `VIDEO_PHASE_DEPARTMENT_MAP`:

| Phase | Department | Model Profile | Rationale |
|-------|-----------|--------------|-----------|
| `planning` | `planning` | Strong reasoning (Opus, o3) | Topic decomposition, search strategy design |
| `crawl` | `dev` | Fast + tool-use (Sonnet, GPT-4o, Gemini Flash) | Parallelism > depth, many WebSearch/WebFetch calls |
| `synthesis` | `planning` | Long context + reasoning (Opus, Gemini Pro) | Merge all findings, detect contradictions |
| `fact_check` | `qa` | Precise + tool-use (Opus, o3) | Careful verification, re-check sources |
| `final_report` | `qa` | Good writing (Sonnet, Claude) | Polished output, formatting |

**Implementation:** Add a Research Phase Routing block in `execution-run.ts`. Unlike the video pipeline (which uses a stored `video_phase_transition` marker in `workflow_meta_json`), the research pipeline computes the target department **fresh on each re-run** by calling `getCurrentResearchPipelinePhase()` and looking up `RESEARCH_PHASE_DEPARTMENT_MAP`. This simpler approach is valid because research has no ComfyUI gating or regen loops — the active phase is always deterministic from subtask statuses. No transition marker or cleanup logic is needed.

On each phase transition, `selectAgentForDepartment()` picks an idle agent from the target department. If no agent is available in the target department, fall back to the current agent (same behavior as video pipeline).

**File:** `research-pipeline-phases.ts`
```typescript
export type ResearchPipelineDepartment = "planning" | "dev" | "qa";

export const RESEARCH_PHASE_DEPARTMENT_MAP: Record<ResearchPipelinePhaseId, ResearchPipelineDepartment> = {
  planning: "planning",
  crawl: "dev",
  synthesis: "planning",
  fact_check: "qa",
  final_report: "qa",
};
```

**File:** `execution-run.ts` — new block inserted between the video `video_phase_transition` cleanup (line 351) and the agent lookup (line 353):

```typescript
// ── Research Pipeline Phase Routing ──
const currentResearchPhase =
  task.workflow_pack_key === "web_research_report"
    ? getCurrentResearchPipelinePhase(db as any, id)
    : null;
const currentResearchPhaseDept = currentResearchPhase
  ? RESEARCH_PHASE_DEPARTMENT_MAP[currentResearchPhase.phaseId]
  : null;

if (task.workflow_pack_key === "web_research_report" && currentResearchPhase && currentResearchPhaseDept) {
  const currentAgentDept = task.assigned_agent_id
    ? ((db.prepare("SELECT department_id FROM agents WHERE id = ?")
        .get(task.assigned_agent_id) as { department_id?: string | null } | undefined
      )?.department_id ?? null)
    : null;

  if (!task.assigned_agent_id || currentAgentDept !== currentResearchPhaseDept) {
    const nextAgentResult = selectAgentForDepartment(
      db as any,
      { workflow_pack_key: task.workflow_pack_key, department_id: currentResearchPhaseDept, project_id: task.project_id },
      currentResearchPhaseDept,
    );
    if (nextAgentResult) {
      agentId = nextAgentResult.agent.id;
      task.assigned_agent_id = nextAgentResult.agent.id;
      task.department_id = currentResearchPhaseDept;
      db.prepare("UPDATE tasks SET assigned_agent_id = ?, department_id = ?, updated_at = ? WHERE id = ?")
        .run(nextAgentResult.agent.id, currentResearchPhaseDept, nowMs(), id);
      appendTaskLog(id, "system",
        `Research pipeline phase '${currentResearchPhase.phaseId}' routed to ${nextAgentResult.agent.name} (${currentResearchPhaseDept})`);
    } else {
      // Update department even if no agent is available, so the task context is correct
      if (task.department_id !== currentResearchPhaseDept) {
        task.department_id = currentResearchPhaseDept;
        db.prepare("UPDATE tasks SET department_id = ?, updated_at = ? WHERE id = ?")
          .run(currentResearchPhaseDept, nowMs(), id);
      }
      appendTaskLog(id, "system",
        `Research pipeline phase '${currentResearchPhase.phaseId}' has no available agent in '${currentResearchPhaseDept}', keeping current assignment`);
    }
  }
}
```

Note: This block replaces the existing `currentResearchPhase` computation at line 811, which should be moved up to this earlier position so it's available for both routing and phase hint injection.

### 4.2 Improved Phase Prompts

All prompts remain **topic-independent** — they describe *methodology*, not subject matter. The topic enters via task description and artifact bridges.

Every phase prompt now includes a **depth hint** line:
```
Research depth: ${depth} (${crawlerCount} crawlers, ${skipFactCheck ? "fact_check skipped" : "all phases"})
```

**File:** `execution-guidance.ts` — `buildResearchPipelinePhasePrompt()`

The `ResearchPipelinePhaseContext` type gains two new optional fields:
```typescript
depth?: ResearchDepth;
crawlerCount?: number;
```

These are populated in `execution-run.ts` by parsing `workflow_meta_json` before calling `buildResearchPipelinePhasePrompt()`:

```typescript
// In execution-run.ts, before the buildResearchPipelinePhasePrompt() call:
let researchDepth: ResearchDepth = "standard";
let researchCrawlerCount = 3;
try {
  const meta = task.workflow_meta_json ? JSON.parse(task.workflow_meta_json) : {};
  researchDepth = resolveResearchDepth(meta?.depth);
  researchCrawlerCount = getCrawlerCount(researchDepth);
} catch { /* best-effort */ }

// Then pass into the prompt builder:
const researchPhasePrompt = buildResearchPipelinePhasePrompt(
  { ...currentResearchPhase, depth: researchDepth, crawlerCount: researchCrawlerCount },
  taskLang,
);
```

#### 4.2.1 Planning Phase (~15 lines, was 4)

```
[Phase: Planning — Search Strategy]
Research depth: {depth} ({crawlerCount} crawlers, {phases note})

You are designing the research strategy. Your output determines the quality of all downstream phases.

1. Analyze the topic and identify the key dimensions that need investigation.
2. Decompose into {crawlerCount} sub-questions following the MECE principle:
   - Mutually Exclusive: no two sub-questions should investigate the same ground.
   - Collectively Exhaustive: together they must cover the full topic.
   - Each sub-question must be independently researchable via web search.
3. For each sub-question, define:
   - search_keywords: 3-5 specific search terms (not generic)
   - source_types: what kind of sources to prioritize (academic, news, technical docs, government, industry reports)
   - priority: high/medium/low based on centrality to the topic
4. Consider source diversity: academic, journalistic, primary sources, expert opinions.

Save as research_output/search_strategy.json:
{
  "topic_analysis": "brief analysis of the topic and its dimensions",
  "sub_questions": [
    { "question": "...", "search_keywords": [...], "source_types": [...], "priority": "high|medium|low" }
  ]
}
```

#### 4.2.2 Crawl Phase (~15 lines, was 5)

```
[Phase: Crawl — Web Crawling ({crawlerIndex+1}/{crawlerTotal})]
Research depth: {depth}
Your assigned sub-question: {subQuestion}

You are a research crawler. Your job is to find and extract high-quality evidence for your sub-question.

1. Source diversity: Find at least 3 independent sources. Mix source types (don't rely only on news or only on blogs).
2. Source evaluation: For each source, assess:
   - Authority: Who published this? Domain expertise?
   - Recency: When was it published/updated? Is it still current?
   - Type: Primary source (data, official docs) vs. secondary (analysis, reporting)
3. Extraction: For each source, extract:
   - Key claims with direct quotes where possible
   - Data points, statistics, or concrete evidence
   - Context that qualifies or limits the claim
4. Anti-patterns to avoid:
   - Do NOT use Wikipedia as a primary source (follow its references instead)
   - Do NOT cite AI-generated summaries or content farms
   - Do NOT copy-paste large blocks — extract and attribute

Save as research_output/findings/crawler_{crawlerIndex}.md with this structure per source:
## Source: [Title](URL)
- **Authority:** ...
- **Date:** ...
- **Key findings:** ...
- **Direct quotes:** ...
- **Relevance to sub-question:** ...
```

#### 4.2.3 Synthesis Phase (~15 lines, was 4)

```
[Phase: Synthesis — Result Synthesis]
Research depth: {depth}

You are synthesizing all crawler findings into a coherent draft report. Do NOT just concatenate findings — build an independent analytical narrative.

1. Read all findings from research_output/findings/.
2. Structure the report thematically (by topic), NOT by crawler:
   - Executive Summary (max 200 words): key takeaway, scope, main conclusions
   - Main sections organized by theme/argument, not by source
   - Each claim backed by inline source references [1], [2], etc.
3. Contradiction handling: When sources disagree:
   - Present both positions with their evidence
   - Assess which has stronger backing (more sources, higher authority, more recent)
   - Do NOT silently pick one side
4. Gap analysis: Add a dedicated section:
   - What questions remain unanswered?
   - Where is evidence thin or single-sourced?
   - What would require deeper investigation?
5. Source appendix: Numbered list of all sources referenced.

Save as research_output/draft_report.md
```

#### 4.2.4 Fact Check Phase (~12 lines, was 4)

```
[Phase: Fact Check — Fact Verification]
Research depth: {depth}

You are verifying the claims in the draft report. Be skeptical — re-check sources, don't trust the crawlers blindly.

1. Extract every factual claim from research_output/draft_report.md.
2. For each key claim:
   - Open the original source URL (WebFetch) and verify the claim is accurately represented
   - Look for a second independent source that confirms or contradicts
   - Assign confidence: high (2+ quality sources agree), medium (1 quality source), low (unverifiable or contested)
3. Check for:
   - Dead links (note them, suggest archive alternatives if possible)
   - Claims supported by only one source (flag as single-sourced)
   - Outdated information (data more than 2 years old for fast-moving topics)
   - Circular references (Source A cites Source B which cites Source A)

Save as research_output/fact_check_results.json:
[{ "claim": "...", "verified": true/false, "confidence": "high|medium|low", "original_source": "...", "verification_source": "...", "notes": "..." }]
```

#### 4.2.5 Final Report Phase (~12 lines, was 4)

```
[Phase: Final Report — Final Report]
Research depth: {depth}

You are producing the final polished report. Incorporate fact-check results and ensure professional quality.

1. Start from research_output/draft_report.md and apply fact-check results:
   - Remove or clearly mark claims with verified=false
   - Add confidence indicators for medium-confidence claims: "According to [source], though independently unverified, ..."
   - Strengthen high-confidence claims with additional source references
2. Report structure:
   - Title and date
   - Executive Summary (max 200 words)
   - Table of contents for reports with 3+ sections
   - Main body with clear headings and short paragraphs
   - Limitations / gaps section (from synthesis gap analysis)
   - References: numbered list with full URL and access date
3. Quality checks:
   - No unreferenced claims in the main body
   - No redundant paragraphs saying the same thing
   - Clear, professional language appropriate to the topic

Save as research_output/final_report.md
```

### 4.3 Zod Schemas for Artifact Validation

**File:** `research-artifact-bridge.ts` — add schemas at top of file.

#### SearchStrategySchema

```typescript
import { z } from "zod/v4";

const SearchStrategySubQuestionSchema = z.object({
  question: z.string(),
  search_keywords: z.array(z.string()).optional(),
  source_types: z.array(z.string()).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
});

const SearchStrategySchema = z.object({
  topic_analysis: z.string().optional(),
  sub_questions: z.array(SearchStrategySubQuestionSchema).min(1),
});
```

**Usage in `bridgePlanningForCrawlers()`:**
- Parse JSON, then `SearchStrategySchema.safeParse(raw)`
- If success: use structured `sub_questions` with keywords/types
- If fail: fall back to current behavior (plain string array), log warning

#### FactCheckResultSchema

```typescript
const FactCheckEntrySchema = z.object({
  claim: z.string(),
  verified: z.boolean(),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  original_source: z.string().optional(),
  verification_source: z.string().optional(),
  notes: z.string().optional(),
});

const FactCheckResultSchema = z.array(FactCheckEntrySchema);
```

**Usage in `bridgeFactCheckForFinalReport()`:**
- Parse JSON, then `FactCheckResultSchema.safeParse(raw)`
- If success: inject structured results into final_report description
- If fail: inject raw content as-is (current behavior), log warning

Both schemas are **non-blocking** — validation failure logs a warning but does not stop the pipeline.

### 4.4 Artifact Count Validation

**File:** `research-artifact-bridge.ts` — in `bridgeCrawlerFindingsForSynthesis()`

After collecting all `crawler_N.md` files, compare count against expected crawler count:

```typescript
export function bridgeCrawlerFindingsForSynthesis(
  db: DbLike, taskId: string, rootDir: string, expectedCrawlerCount?: number
): void {
  // ... existing file collection logic ...

  if (expectedCrawlerCount != null && findings.length < expectedCrawlerCount) {
    // Log warning but continue (best-effort)
    const missing = expectedCrawlerCount - findings.length;
    // Caller should log: `WARNING: ${missing}/${expectedCrawlerCount} crawler findings missing`
  }

  // ... rest of function unchanged ...
}
```

The `expectedCrawlerCount` is passed from `run-complete-research.ts` using `getCrawlerCount(depth)`. To access the depth, the `task` parameter type in `handleResearchPhaseAdvancement()` must be extended to include `workflow_meta_json: string | null`. The depth is then read via:

```typescript
const meta = task.workflow_meta_json ? JSON.parse(task.workflow_meta_json) : {};
const depth = resolveResearchDepth(meta?.depth);
const expectedCrawlerCount = getCrawlerCount(depth);
```

### 4.5 Transaction-Safe Phase Advancement

**File:** `run-complete-research.ts` — `handleResearchPhaseAdvancement()`

The transaction wrapping happens in the **caller** (`run-complete-research.ts`), not inside `advanceResearchPipelinePhase()`. This is because `run-complete-research.ts` has `deps.db` typed as `any` (giving access to the full `better-sqlite3` API), whereas `research-pipeline-phases.ts` uses the constrained `DbLike` interface which only exposes `prepare()`.

```typescript
// In run-complete-research.ts, wrap the advancement + bridging in a transaction:
const advanceInTransaction = db.transaction(() => {
  for (const sub of completedSubs) {
    const phaseId = extractResearchPhaseId(sub.title);
    if (!phaseId) continue;

    // Artifact bridging
    if (phaseId === "planning") {
      bridgePlanningForCrawlers(db, taskId, rootDir);
    } else if (phaseId === "crawl" && areAllCrawlersComplete(db, taskId)) {
      bridgeCrawlerFindingsForSynthesis(db, taskId, rootDir, expectedCrawlerCount);
    } else if (phaseId === "synthesis") {
      // ... existing bridge logic
    } else if (phaseId === "fact_check") {
      bridgeFactCheckForFinalReport(db, taskId, rootDir);
    }

    advanceResearchPipelinePhase(db, taskId, sub.id);
  }
});
advanceInTransaction();
```

This uses `better-sqlite3`'s `.transaction()` API which automatically handles BEGIN/COMMIT/ROLLBACK. The fan-out (N crawlers from `blocked` → `pending`) and the artifact bridging are now atomic.

`advanceResearchPipelinePhase()` itself remains unchanged — no transaction logic inside it.

---

## 5. File Change Summary

| File | Changes |
|------|---------|
| `server/modules/workflow/packs/research-pipeline-phases.ts` | Add `RESEARCH_PHASE_DEPARTMENT_MAP` + `ResearchPipelineDepartment` type |
| `server/modules/workflow/packs/execution-guidance.ts` | Rewrite all 5 phase prompts (~15 lines each), add depth hint, extend `ResearchPipelinePhaseContext` type |
| `server/modules/workflow/packs/research-artifact-bridge.ts` | Add Zod schemas (`SearchStrategySchema`, `FactCheckResultSchema`), artifact count validation, import zod |
| `server/modules/routes/core/tasks/execution-run.ts` | Add Research Phase Routing block (analog to Video at lines 280–342), pass depth/crawlerCount to phase prompt builder |
| `server/modules/workflow/orchestration/run-complete-research.ts` | Wrap advancement in `db.transaction()`, extend task type to include `workflow_meta_json`, pass `expectedCrawlerCount` to bridge |

## 6. Multilingual

All phase prompts must be provided in 4 languages (KO, EN, JA, ZH), matching the existing pattern in `execution-guidance.ts`. The English versions in this spec serve as the source; KO, JA, and ZH translations are generated during implementation. This is a significant effort: ~15 lines × 5 phases × 3 languages = ~225 lines of translated prompt content. Use the existing multilingual prompts in the same file as a style reference.

## 7. Backward Compatibility

- Existing research tasks with old-format `search_strategy.json` (plain `sub_questions` string array) continue to work — Zod validation falls back gracefully.
- Department routing is additive — if no agent exists in the target department, the current agent continues (same as video pipeline fallback).
- No DB schema changes required. `RESEARCH_PHASE_DEPARTMENT_MAP` is a code-level constant.

## 8. Testing

- Unit tests for Zod schema validation (valid, invalid, legacy format fallback)
- Unit test for `RESEARCH_PHASE_DEPARTMENT_MAP` completeness (all phase IDs covered)
- Unit test for transaction rollback in `handleResearchPhaseAdvancement()`
- Existing `research-pipeline-phases.test.ts` extended with new cases
