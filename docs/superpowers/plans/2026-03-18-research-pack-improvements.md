# Research Pack Improvements — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve research pipeline quality via model routing per phase, detailed methodology prompts, and pipeline hardening with Zod validation and transactions.

**Architecture:** Add `RESEARCH_PHASE_DEPARTMENT_MAP` for per-phase agent routing (mirroring the video pipeline pattern). Rewrite all 5 phase prompts from 3–4 mechanical lines to ~15 lines of topic-independent research methodology. Add Zod schemas for artifact validation and wrap phase advancement in a transaction.

**Tech Stack:** TypeScript, Zod v4, better-sqlite3 `.transaction()` API, Vitest

**Spec:** `docs/superpowers/specs/2026-03-18-research-pack-improvements-design.md`

---

### Task 1: Add RESEARCH_PHASE_DEPARTMENT_MAP

**Files:**
- Modify: `server/modules/workflow/packs/research-pipeline-phases.ts:9-19`
- Test: `server/modules/workflow/packs/research-pipeline-phases.test.ts`

- [ ] **Step 1: Write the failing test for department map completeness**

Add to `server/modules/workflow/packs/research-pipeline-phases.test.ts`:

```typescript
import {
  getCurrentResearchPipelinePhase,
  RESEARCH_PIPELINE_PHASES,
  RESEARCH_PHASE_DEPARTMENT_MAP,
} from "./research-pipeline-phases.ts";

describe("RESEARCH_PHASE_DEPARTMENT_MAP", () => {
  it("covers every pipeline phase", () => {
    const phaseIds = RESEARCH_PIPELINE_PHASES.map((p) => p.id);
    for (const id of phaseIds) {
      expect(RESEARCH_PHASE_DEPARTMENT_MAP[id]).toBeDefined();
      expect(["planning", "dev", "qa"]).toContain(RESEARCH_PHASE_DEPARTMENT_MAP[id]);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/modules/workflow/packs/research-pipeline-phases.test.ts`
Expected: FAIL — `RESEARCH_PHASE_DEPARTMENT_MAP` is not exported

- [ ] **Step 3: Add the type and map**

In `server/modules/workflow/packs/research-pipeline-phases.ts`, add after line 19 (`ResearchPipelinePhaseId` type):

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

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/modules/workflow/packs/research-pipeline-phases.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/packs/research-pipeline-phases.ts server/modules/workflow/packs/research-pipeline-phases.test.ts
git commit -m "feat(research): add RESEARCH_PHASE_DEPARTMENT_MAP for per-phase model routing"
```

---

### Task 2: Extend ResearchPipelinePhaseContext and rewrite phase prompts

**Files:**
- Modify: `server/modules/workflow/packs/execution-guidance.ts:890-1064`

This is the largest task. The `ResearchPipelinePhaseContext` type and all 5 phase prompts in 4 languages are rewritten. **This task must run before Task 3** because Task 3 passes the new `depth`/`crawlerCount` fields which require the type extension here.

- [ ] **Step 1: Extend the ResearchPipelinePhaseContext type**

In `server/modules/workflow/packs/execution-guidance.ts`, change lines 890-895 from:

```typescript
type ResearchPipelinePhaseContext = {
  phaseId: string;
  crawlerIndex?: number;
  crawlerTotal?: number;
  subQuestion?: string;
};
```

to:

```typescript
type ResearchPipelinePhaseContext = {
  phaseId: string;
  crawlerIndex?: number;
  crawlerTotal?: number;
  subQuestion?: string;
  depth?: "quick" | "standard" | "deep";
  crawlerCount?: number;
};
```

- [ ] **Step 2: Add depth hint helper inside `buildResearchPipelinePhasePrompt`**

In `server/modules/workflow/packs/execution-guidance.ts`, after the existing line 905 (`const { phaseId, crawlerIndex, crawlerTotal, subQuestion } = phaseCtx;`), add:

```typescript
  const depth = (phaseCtx as ResearchPipelinePhaseContext).depth ?? "standard";
  const crawlerCount = (phaseCtx as ResearchPipelinePhaseContext).crawlerCount ?? 3;
  const skipFactCheck = depth === "quick";
  const depthHintMap: Record<SupportedLang, string> = {
    ko: `연구 깊이: ${depth} (크롤러 ${crawlerCount}개, ${skipFactCheck ? "팩트체크 생략" : "전체 단계"})`,
    en: `Research depth: ${depth} (${crawlerCount} crawlers, ${skipFactCheck ? "fact_check skipped" : "all phases"})`,
    ja: `調査深度: ${depth} (クローラー${crawlerCount}基, ${skipFactCheck ? "ファクトチェック省略" : "全フェーズ"})`,
    zh: `研究深度: ${depth} (${crawlerCount}个爬虫, ${skipFactCheck ? "跳过事实核查" : "全部阶段"})`,
  };
  const depthHint = depthHintMap[lang];
```

- [ ] **Step 3: Replace all 5 phase prompt blocks**

Replace the entire `phaseInstructions` object (lines 907-1059) with the new methodology-focused prompts. Each phase has ~15 lines per language. The English versions come from the spec; KO/JA/ZH are translations.

Replace lines 907-1059 with the new expanded prompts. The structure remains the same (`Record<string, Record<SupportedLang, string[]>>`), but each phase now has ~15 entries per language instead of 3-4.

For the **planning** phase `en` key, use:
```typescript
    planning: {
      en: [
        "[Phase: Planning — Search Strategy]",
        depthHint,
        "",
        "You are designing the research strategy. Your output determines the quality of all downstream phases.",
        "",
        "1. Analyze the topic and identify the key dimensions that need investigation.",
        `2. Decompose into ${crawlerCount} sub-questions following the MECE principle:`,
        "   - Mutually Exclusive: no two sub-questions should investigate the same ground.",
        "   - Collectively Exhaustive: together they must cover the full topic.",
        "   - Each sub-question must be independently researchable via web search.",
        "3. For each sub-question, define:",
        "   - search_keywords: 3-5 specific search terms (not generic)",
        "   - source_types: what kind of sources to prioritize (academic, news, technical docs, government, industry reports)",
        "   - priority: high/medium/low based on centrality to the topic",
        "4. Consider source diversity: academic, journalistic, primary sources, expert opinions.",
        "",
        "Save as research_output/search_strategy.json:",
        '{ "topic_analysis": "...", "sub_questions": [{ "question": "...", "search_keywords": [...], "source_types": [...], "priority": "high|medium|low" }] }',
      ],
```

For the **crawl** phase `en` key:
```typescript
      en: [
        `[Phase: Crawl — Web Crawling${crawlerIndex != null ? ` (${crawlerIndex + 1}/${crawlerTotal})` : ""}]`,
        depthHint,
        subQuestion ? `Your assigned sub-question: ${subQuestion}` : "Investigate your assigned sub-question.",
        "",
        "You are a research crawler. Your job is to find and extract high-quality evidence for your sub-question.",
        "",
        "1. Source diversity: Find at least 3 independent sources. Mix source types (don't rely only on news or only on blogs).",
        "2. Source evaluation: For each source, assess:",
        "   - Authority: Who published this? Domain expertise?",
        "   - Recency: When was it published/updated? Is it still current?",
        "   - Type: Primary source (data, official docs) vs. secondary (analysis, reporting)",
        "3. Extraction: For each source, extract:",
        "   - Key claims with direct quotes where possible",
        "   - Data points, statistics, or concrete evidence",
        "   - Context that qualifies or limits the claim",
        "4. Anti-patterns to avoid:",
        "   - Do NOT use Wikipedia as a primary source (follow its references instead)",
        "   - Do NOT cite AI-generated summaries or content farms",
        "   - Do NOT copy-paste large blocks — extract and attribute",
        "",
        `Save as research_output/findings/crawler_${crawlerIndex ?? 0}.md with this structure per source:`,
        "## Source: [Title](URL)",
        "- **Authority:** ...",
        "- **Date:** ...",
        "- **Key findings:** ...",
        "- **Direct quotes:** ...",
        "- **Relevance to sub-question:** ...",
      ],
```

For the **synthesis** phase `en` key:
```typescript
      en: [
        "[Phase: Synthesis — Result Synthesis]",
        depthHint,
        "",
        "You are synthesizing all crawler findings into a coherent draft report. Do NOT just concatenate findings — build an independent analytical narrative.",
        "",
        "1. Read all findings from research_output/findings/.",
        "2. Structure the report thematically (by topic), NOT by crawler:",
        "   - Executive Summary (max 200 words): key takeaway, scope, main conclusions",
        "   - Main sections organized by theme/argument, not by source",
        "   - Each claim backed by inline source references [1], [2], etc.",
        "3. Contradiction handling: When sources disagree:",
        "   - Present both positions with their evidence",
        "   - Assess which has stronger backing (more sources, higher authority, more recent)",
        "   - Do NOT silently pick one side",
        "4. Gap analysis: Add a dedicated section:",
        "   - What questions remain unanswered?",
        "   - Where is evidence thin or single-sourced?",
        "   - What would require deeper investigation?",
        "5. Source appendix: Numbered list of all sources referenced.",
        "",
        "Save as research_output/draft_report.md",
      ],
```

For the **fact_check** phase `en` key:
```typescript
      en: [
        "[Phase: Fact Check — Fact Verification]",
        depthHint,
        "",
        "You are verifying the claims in the draft report. Be skeptical — re-check sources, don't trust the crawlers blindly.",
        "",
        "1. Extract every factual claim from research_output/draft_report.md.",
        "2. For each key claim:",
        "   - Open the original source URL (WebFetch) and verify the claim is accurately represented",
        "   - Look for a second independent source that confirms or contradicts",
        "   - Assign confidence: high (2+ quality sources agree), medium (1 quality source), low (unverifiable or contested)",
        "3. Check for:",
        "   - Dead links (note them, suggest archive alternatives if possible)",
        "   - Claims supported by only one source (flag as single-sourced)",
        "   - Outdated information (data more than 2 years old for fast-moving topics)",
        "   - Circular references (Source A cites Source B which cites Source A)",
        "",
        'Save as research_output/fact_check_results.json:',
        '[{ "claim": "...", "verified": true/false, "confidence": "high|medium|low", "original_source": "...", "verification_source": "...", "notes": "..." }]',
      ],
```

For the **final_report** phase `en` key:
```typescript
      en: [
        "[Phase: Final Report — Final Report]",
        depthHint,
        "",
        "You are producing the final polished report. Incorporate fact-check results and ensure professional quality.",
        "",
        "1. Start from research_output/draft_report.md and apply fact-check results:",
        '   - Remove or clearly mark claims with verified=false',
        '   - Add confidence indicators for medium-confidence claims: "According to [source], though independently unverified, ..."',
        "   - Strengthen high-confidence claims with additional source references",
        "2. Report structure:",
        "   - Title and date",
        "   - Executive Summary (max 200 words)",
        "   - Table of contents for reports with 3+ sections",
        "   - Main body with clear headings and short paragraphs",
        "   - Limitations / gaps section (from synthesis gap analysis)",
        "   - References: numbered list with full URL and access date",
        "3. Quality checks:",
        "   - No unreferenced claims in the main body",
        "   - No redundant paragraphs saying the same thing",
        "   - Clear, professional language appropriate to the topic",
        "",
        "Save as research_output/final_report.md",
      ],
```

For each phase, create equivalent KO, JA, and ZH translations following the same style as the existing multilingual prompts in the file. Use the existing translations (lines 909-932 etc.) as a style reference for tone and terminology. This is ~225 lines of translation work — add a review checkpoint after completing the translations.

- [ ] **Step 4: Type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/packs/execution-guidance.ts
git commit -m "feat(research): rewrite phase prompts with methodology guidance and depth hints"
```

---

### Task 3: Add Research Phase Routing in execution-run.ts

**Files:**
- Modify: `server/modules/routes/core/tasks/execution-run.ts:34-38` (imports), `:351-352` (insert routing block), `:810-825` (replace phase hint)

This task has no isolated unit test — it modifies the route handler which is integration-tested. The routing logic follows the identical pattern already proven by the video pipeline routing block at lines 280–342. **Depends on Task 2** (ResearchPipelinePhaseContext must have `depth`/`crawlerCount` fields).

- [ ] **Step 1: Add `RESEARCH_PHASE_DEPARTMENT_MAP`, `getCrawlerCount`, and `ResearchDepth` to imports**

In `server/modules/routes/core/tasks/execution-run.ts`, change lines 34-38 from:

```typescript
import {
  seedResearchPipelineSubtasks,
  getCurrentResearchPipelinePhase,
  resolveResearchDepth,
} from "../../../workflow/packs/research-pipeline-phases.ts";
```

to:

```typescript
import {
  seedResearchPipelineSubtasks,
  getCurrentResearchPipelinePhase,
  resolveResearchDepth,
  getCrawlerCount,
  RESEARCH_PHASE_DEPARTMENT_MAP,
  type ResearchDepth,
} from "../../../workflow/packs/research-pipeline-phases.ts";
```

- [ ] **Step 2: Insert Research Phase Routing block after line 351**

After the video `video_phase_transition` cleanup block (line 351, `task.workflow_meta_json = JSON.stringify(metaWithoutTransition);`), and before the `let agent:` declaration (line 353), insert:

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
        ? ((
            db.prepare("SELECT department_id FROM agents WHERE id = ?").get(task.assigned_agent_id) as
              | { department_id?: string | null }
              | undefined
          )?.department_id ?? null)
        : null;

      if (!task.assigned_agent_id || currentAgentDept !== currentResearchPhaseDept) {
        const nextAgentResult = selectAgentForDepartment(
          db as any,
          {
            workflow_pack_key: task.workflow_pack_key,
            department_id: currentResearchPhaseDept,
            project_id: task.project_id,
          },
          currentResearchPhaseDept,
        );
        if (nextAgentResult) {
          agentId = nextAgentResult.agent.id;
          task.assigned_agent_id = nextAgentResult.agent.id;
          task.department_id = currentResearchPhaseDept;
          db.prepare("UPDATE tasks SET assigned_agent_id = ?, department_id = ?, updated_at = ? WHERE id = ?").run(
            nextAgentResult.agent.id,
            currentResearchPhaseDept,
            nowMs(),
            id,
          );
          appendTaskLog(
            id,
            "system",
            `Research pipeline phase '${currentResearchPhase.phaseId}' routed to ${nextAgentResult.agent.name} (${currentResearchPhaseDept})`,
          );
        } else {
          if (task.department_id !== currentResearchPhaseDept) {
            task.department_id = currentResearchPhaseDept;
            db.prepare("UPDATE tasks SET department_id = ?, updated_at = ? WHERE id = ?").run(
              currentResearchPhaseDept,
              nowMs(),
              id,
            );
          }
          appendTaskLog(
            id,
            "system",
            `Research pipeline phase '${currentResearchPhase.phaseId}' has no available agent in '${currentResearchPhaseDept}', keeping current assignment`,
          );
        }
      }
    }
```

- [ ] **Step 3: Replace the research phase hint block at lines 810–825**

The old block at lines 810-825 computes `currentResearchPhase` again and builds the prompt. Replace it with a version that reuses the already-computed `currentResearchPhase` from the routing block and passes depth/crawlerCount:

```typescript
    // Research pipeline phase hint (reuses currentResearchPhase from routing block above)
    if (currentResearchPhase && !pipelinePhaseHint) {
      let researchDepth: ResearchDepth = "standard";
      let researchCrawlerCount = 3;
      try {
        const meta = task.workflow_meta_json ? JSON.parse(task.workflow_meta_json) : {};
        researchDepth = resolveResearchDepth(meta?.depth);
        researchCrawlerCount = getCrawlerCount(researchDepth);
      } catch {
        /* best-effort */
      }

      const researchPhasePrompt = buildResearchPipelinePhasePrompt(
        {
          phaseId: currentResearchPhase.phaseId,
          crawlerIndex: currentResearchPhase.crawlerIndex,
          crawlerTotal: currentResearchPhase.crawlerTotal,
          subQuestion: currentResearchPhase.subQuestion,
          depth: researchDepth,
          crawlerCount: researchCrawlerCount,
        },
        taskLang,
      );
      pipelinePhaseHint = researchPhasePrompt
        ? `\n[Current Pipeline Phase] ${currentResearchPhase.phaseId} (status: ${currentResearchPhase.status})\n${researchPhasePrompt}`
        : `\n[Current Pipeline Phase] ${currentResearchPhase.phaseId} (status: ${currentResearchPhase.status})`;
    }
```

- [ ] **Step 4: Type check**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add server/modules/routes/core/tasks/execution-run.ts
git commit -m "feat(research): add per-phase department routing and depth-aware prompt hints"
```

---

### Task 4: Add Zod schemas and artifact count validation to artifact bridge

**Files:**
- Modify: `server/modules/workflow/packs/research-artifact-bridge.ts:1-49` (bridgePlanningForCrawlers), `:54-90` (bridgeCrawlerFindingsForSynthesis), `:121-158` (bridgeFactCheckForFinalReport)
- Test: `server/modules/workflow/packs/research-artifact-bridge.test.ts` (new file)

- [ ] **Step 1: Write failing tests for Zod schema validation**

Create `server/modules/workflow/packs/research-artifact-bridge.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { SearchStrategySchema, FactCheckResultSchema } from "./research-artifact-bridge.ts";

describe("SearchStrategySchema", () => {
  it("accepts valid structured strategy", () => {
    const result = SearchStrategySchema.safeParse({
      topic_analysis: "Analysis of AI regulation",
      sub_questions: [
        { question: "What regulations exist?", search_keywords: ["AI regulation EU"], source_types: ["government"], priority: "high" },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("accepts minimal strategy (question only)", () => {
    const result = SearchStrategySchema.safeParse({
      sub_questions: [{ question: "Basic question" }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty sub_questions", () => {
    const result = SearchStrategySchema.safeParse({ sub_questions: [] });
    expect(result.success).toBe(false);
  });

  it("rejects missing sub_questions", () => {
    const result = SearchStrategySchema.safeParse({ topic_analysis: "something" });
    expect(result.success).toBe(false);
  });
});

describe("FactCheckResultSchema", () => {
  it("accepts valid fact check results", () => {
    const result = FactCheckResultSchema.safeParse([
      { claim: "Earth is round", verified: true, confidence: "high", original_source: "https://nasa.gov", verification_source: "https://esa.int", notes: "" },
    ]);
    expect(result.success).toBe(true);
  });

  it("accepts minimal entry (claim + verified only)", () => {
    const result = FactCheckResultSchema.safeParse([
      { claim: "Some claim", verified: false },
    ]);
    expect(result.success).toBe(true);
  });

  it("rejects entry without verified field", () => {
    const result = FactCheckResultSchema.safeParse([{ claim: "No bool" }]);
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/modules/workflow/packs/research-artifact-bridge.test.ts`
Expected: FAIL — `SearchStrategySchema` and `FactCheckResultSchema` are not exported

- [ ] **Step 3: Add Zod schemas to artifact bridge**

In `server/modules/workflow/packs/research-artifact-bridge.ts`, add after the existing imports (line 2):

```typescript
import { z } from "zod/v4";

const SearchStrategySubQuestionSchema = z.object({
  question: z.string(),
  search_keywords: z.array(z.string()).optional(),
  source_types: z.array(z.string()).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
});

export const SearchStrategySchema = z.object({
  topic_analysis: z.string().optional(),
  sub_questions: z.array(SearchStrategySubQuestionSchema).min(1),
});

const FactCheckEntrySchema = z.object({
  claim: z.string(),
  verified: z.boolean(),
  confidence: z.enum(["high", "medium", "low"]).optional(),
  original_source: z.string().optional(),
  verification_source: z.string().optional(),
  notes: z.string().optional(),
});

export const FactCheckResultSchema = z.array(FactCheckEntrySchema);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/modules/workflow/packs/research-artifact-bridge.test.ts`
Expected: PASS

- [ ] **Step 5: Update `bridgePlanningForCrawlers` to use Zod validation**

In `server/modules/workflow/packs/research-artifact-bridge.ts`, replace the try/catch block in `bridgePlanningForCrawlers` (lines 19-34) with:

```typescript
  try {
    if (fs.existsSync(strategyPath)) {
      const raw = JSON.parse(fs.readFileSync(strategyPath, "utf8"));
      const parsed = SearchStrategySchema.safeParse(raw);
      if (parsed.success) {
        subQuestions = parsed.data.sub_questions.map((q) => {
          let desc = q.question;
          if (q.search_keywords?.length) desc += ` [keywords: ${q.search_keywords.join(", ")}]`;
          if (q.source_types?.length) desc += ` [sources: ${q.source_types.join(", ")}]`;
          if (q.priority) desc += ` [priority: ${q.priority}]`;
          return desc;
        });
      } else {
        // Legacy fallback: plain string array
        if (Array.isArray(raw?.sub_questions)) {
          subQuestions = raw.sub_questions.map((q: unknown) => String(q));
        } else if (Array.isArray(raw)) {
          subQuestions = raw.map((q: unknown) =>
            typeof q === "object" && q !== null && "question" in q
              ? String((q as { question: unknown }).question)
              : String(q),
          );
        }
      }
    }
  } catch {
    // strategy file may not exist or be malformed
  }
```

- [ ] **Step 6: Add `expectedCrawlerCount` parameter to `bridgeCrawlerFindingsForSynthesis`**

Change the function signature at line 54 from:

```typescript
export function bridgeCrawlerFindingsForSynthesis(db: DbLike, taskId: string, rootDir: string): void {
```

to:

```typescript
export function bridgeCrawlerFindingsForSynthesis(db: DbLike, taskId: string, rootDir: string, expectedCrawlerCount?: number): { missingCount: number } {
```

After the file collection loop (after line 77), add count validation and return:

```typescript
  const missingCount = expectedCrawlerCount != null ? Math.max(0, expectedCrawlerCount - findings.length) : 0;

  // ... rest of existing function (combinedFindings, description, db update) ...

  return { missingCount };
```

- [ ] **Step 7: Update `bridgeFactCheckForFinalReport` to use Zod validation**

In `bridgeFactCheckForFinalReport`, replace the fact check file reading block (lines 127-133) with:

```typescript
  try {
    if (fs.existsSync(factCheckPath)) {
      const rawContent = fs.readFileSync(factCheckPath, "utf8").trim();
      const parsed = FactCheckResultSchema.safeParse(JSON.parse(rawContent));
      if (parsed.success) {
        // Structured: summarize verified/unverified counts
        const verified = parsed.data.filter((e) => e.verified).length;
        const unverified = parsed.data.filter((e) => !e.verified).length;
        factCheckContent = `Verified: ${verified}, Unverified: ${unverified}\n\n${rawContent}`;
      } else {
        factCheckContent = rawContent;
      }
    }
  } catch {
    // file may not exist
  }
```

- [ ] **Step 8: Add legacy fallback integration test for `bridgePlanningForCrawlers`**

Add to `server/modules/workflow/packs/research-artifact-bridge.test.ts`:

```typescript
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { bridgePlanningForCrawlers } from "./research-artifact-bridge.ts";

describe("bridgePlanningForCrawlers legacy fallback", () => {
  it("handles old-format plain string array strategy", () => {
    const db = new DatabaseSync(":memory:");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "research-test-"));
    try {
      db.exec(`
        CREATE TABLE subtasks (
          id TEXT PRIMARY KEY, task_id TEXT NOT NULL, title TEXT NOT NULL,
          description TEXT, status TEXT NOT NULL, updated_at INTEGER, created_at INTEGER NOT NULL
        );
      `);
      db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "t1_phase_crawl_0", "t1", "[pipeline:crawl:0] Web Crawling (1/1)", null, "blocked", null, 1,
      );

      // Write old-format strategy (plain string array in sub_questions)
      const outDir = path.join(tmpDir, "research_output");
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, "search_strategy.json"), JSON.stringify({
        sub_questions: ["What is the impact of AI on jobs?"],
      }));

      bridgePlanningForCrawlers(db as any, "t1", tmpDir);

      const row = db.prepare("SELECT description FROM subtasks WHERE id = 't1_phase_crawl_0'").get() as { description: string };
      expect(row.description).toContain("What is the impact of AI on jobs?");
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
```

- [ ] **Step 9: Type check and run tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit && pnpm exec vitest run server/modules/workflow/packs/research-artifact-bridge.test.ts`
Expected: No type errors, all tests PASS

- [ ] **Step 10: Commit**

```bash
git add server/modules/workflow/packs/research-artifact-bridge.ts server/modules/workflow/packs/research-artifact-bridge.test.ts
git commit -m "feat(research): add Zod schemas for artifact validation and crawler count check"
```

---

### Task 5: Transaction-safe phase advancement in run-complete-research

**Files:**
- Modify: `server/modules/workflow/orchestration/run-complete-research.ts`
- Modify: `server/test/workflow/orchestration/run-complete-research.test.ts`

- [ ] **Step 1: Write a test for the transaction-wrapped advancement**

Replace the contents of `server/test/workflow/orchestration/run-complete-research.test.ts` with:

```typescript
import { DatabaseSync } from "node:sqlite";
import { describe, it, expect } from "vitest";
import { handleResearchPhaseAdvancement } from "../../../modules/workflow/orchestration/run-complete-research.ts";

function createDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL,
      updated_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `);
  return db;
}

describe("handleResearchPhaseAdvancement", () => {
  it("returns handled:false for non-research tasks", () => {
    const db = createDb();
    try {
      const result = handleResearchPhaseAdvancement(
        { db, taskWorktrees: new Map(), appendTaskLog: () => {} },
        { workflow_pack_key: "development", project_path: null, workflow_meta_json: null },
        "task-1", 0, "", {},
      );
      expect(result.handled).toBe(false);
    } finally {
      db.close();
    }
  });

  it("atomically unblocks crawlers after planning completes", () => {
    const db = createDb();
    try {
      const t = Date.now();
      db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "t1_phase_planning", "t1", "[pipeline:planning] Search Strategy", null, "done", null, t,
      );
      for (let i = 0; i < 3; i++) {
        db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
          `t1_phase_crawl_${i}`, "t1", `[pipeline:crawl:${i}] Web Crawling (${i + 1}/3)`, null, "blocked", null, t + i + 1,
        );
      }
      db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "t1_phase_synthesis", "t1", "[pipeline:synthesis] Synthesis", null, "blocked", null, t + 10,
      );
      db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "t1_phase_fact_check", "t1", "[pipeline:fact_check] Fact Check", null, "blocked", null, t + 11,
      );
      db.prepare("INSERT INTO subtasks VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        "t1_phase_final_report", "t1", "[pipeline:final_report] Final Report", null, "blocked", null, t + 12,
      );

      const result = handleResearchPhaseAdvancement(
        { db, taskWorktrees: new Map(), appendTaskLog: () => {} },
        { workflow_pack_key: "web_research_report", project_path: "/tmp", workflow_meta_json: '{"depth":"standard"}' },
        "t1", 0, "", {},
      );

      expect(result.handled).toBe(true);
      expect(result.shouldContinue).toBe(true);

      // All crawlers should be pending
      const crawlers = db.prepare("SELECT status FROM subtasks WHERE task_id = 't1' AND title LIKE '[pipeline:crawl:%]%'").all() as Array<{ status: string }>;
      expect(crawlers.every((c) => c.status === "pending")).toBe(true);
    } finally {
      db.close();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-research.test.ts`
Expected: FAIL — `workflow_meta_json` is not in the task type, and the transaction wrapper is missing

- [ ] **Step 3: Extend the task type and wrap in transaction**

In `server/modules/workflow/orchestration/run-complete-research.ts`, add the `resolveResearchDepth` and `getCrawlerCount` imports:

```typescript
import {
  advanceResearchPipelinePhase,
  extractResearchPhaseId,
  areAllCrawlersComplete,
  getCurrentResearchPipelinePhase,
  resolveResearchDepth,
  getCrawlerCount,
} from "../packs/research-pipeline-phases.ts";
```

Then extend the task type at lines 31-34 from:

```typescript
  task: {
    workflow_pack_key: string | null;
    project_path: string | null;
  },
```

to:

```typescript
  task: {
    workflow_pack_key: string | null;
    project_path: string | null;
    workflow_meta_json: string | null;
  },
```

Then replace the main body (lines 45-74) with the transaction-wrapped version:

```typescript
  // Derive expected crawler count from depth
  let expectedCrawlerCount: number | undefined;
  try {
    const meta = task.workflow_meta_json ? JSON.parse(task.workflow_meta_json) : {};
    const depth = resolveResearchDepth(meta?.depth);
    expectedCrawlerCount = getCrawlerCount(depth);
  } catch {
    // best-effort
  }

  const completedSubs = db
    .prepare("SELECT id, title FROM subtasks WHERE task_id = ? AND status = 'done' AND title LIKE '[pipeline:%]%'")
    .all(taskId) as Array<{ id: string; title: string }>;

  // Wrap advancement + bridging in a transaction for atomicity.
  // db.transaction() is provided by better-sqlite3 in production.
  // Note: appendTaskLog calls inside the transaction are intentional — they use the
  // same DB connection and participate in the transaction (committed or rolled back together).
  const advanceAll = db.transaction(() =>
    runBridgingAndAdvancement(db, taskId, completedSubs, deps, task, expectedCrawlerCount),
  );
  advanceAll();
```

And extract the loop into a helper function (add at bottom of file):

```typescript
function runBridgingAndAdvancement(
  db: any,
  taskId: string,
  completedSubs: Array<{ id: string; title: string }>,
  deps: Deps,
  task: { project_path: string | null },
  expectedCrawlerCount: number | undefined,
): void {
  const { taskWorktrees, appendTaskLog } = deps;

  for (const sub of completedSubs) {
    const phaseId = extractResearchPhaseId(sub.title);
    if (!phaseId) continue;

    const wtInfo = taskWorktrees.get(taskId) as { worktreePath?: string; projectPath?: string } | undefined;
    const rootDir = wtInfo?.worktreePath || task.project_path || process.cwd();

    // Artifact bridging
    if (phaseId === "planning") {
      bridgePlanningForCrawlers(db, taskId, rootDir);
    } else if (phaseId === "crawl" && areAllCrawlersComplete(db, taskId)) {
      const result = bridgeCrawlerFindingsForSynthesis(db, taskId, rootDir, expectedCrawlerCount);
      if (result.missingCount > 0) {
        appendTaskLog(taskId, "system", `WARNING: ${result.missingCount}/${expectedCrawlerCount} crawler findings missing`);
      }
    } else if (phaseId === "synthesis") {
      if (isResearchFactCheckSkipped(db, taskId)) {
        bridgeFactCheckForFinalReport(db, taskId, rootDir);
      } else {
        bridgeSynthesisForFactCheck(db, taskId, rootDir);
      }
    } else if (phaseId === "fact_check") {
      bridgeFactCheckForFinalReport(db, taskId, rootDir);
    }

    const advResult = advanceResearchPipelinePhase(db, taskId, sub.id);
    if (advResult.unblocked && advResult.nextPhase) {
      appendTaskLog(taskId, "system", `Research pipeline '${phaseId}' complete → unblocked '${advResult.nextPhase}'`);
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec vitest run server/test/workflow/orchestration/run-complete-research.test.ts`
Expected: PASS

- [ ] **Step 5: Verify the caller passes `workflow_meta_json`**

Search for all callers of `handleResearchPhaseAdvancement` and ensure they pass the extended task object. The primary caller is in `server/modules/workflow/orchestration/run-complete-handler.ts`. Verify that the task object passed there includes `workflow_meta_json` — if it reads the full task row from DB, it already has this field. If not, add it.

Run: `cd /home/adminis/Projects/claw-empire && grep -n "handleResearchPhaseAdvancement" server/modules/workflow/orchestration/run-complete-handler.ts`

Check the task object shape passed to this function and add `workflow_meta_json` if missing.

- [ ] **Step 6: Type check and full test suite**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit && pnpm test:api`
Expected: No type errors, all API tests pass

- [ ] **Step 7: Commit**

```bash
git add server/modules/workflow/orchestration/run-complete-research.ts server/test/workflow/orchestration/run-complete-research.test.ts
git commit -m "feat(research): transaction-safe phase advancement with artifact count validation"
```

---

### Task 6: Final integration verification

**Files:** None (read-only verification)

- [ ] **Step 1: Type check entire project**

Run: `cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 2: Run all unit tests**

Run: `cd /home/adminis/Projects/claw-empire && pnpm test`
Expected: All pass

- [ ] **Step 3: Run lint**

Run: `cd /home/adminis/Projects/claw-empire && pnpm lint`
Expected: No new errors

- [ ] **Step 4: Verify exports are correct**

Run: `cd /home/adminis/Projects/claw-empire && grep -n "RESEARCH_PHASE_DEPARTMENT_MAP\|ResearchPipelineDepartment\|SearchStrategySchema\|FactCheckResultSchema" server/modules/workflow/packs/research-pipeline-phases.ts server/modules/workflow/packs/research-artifact-bridge.ts`
Expected: All 4 exports are present

- [ ] **Step 5: Commit any lint/format fixes if needed**

```bash
pnpm lint:fix && pnpm format
git add -A
git commit -m "chore(research): lint and format fixes"
```
