# Screenplay Phase: Structured Prompt Generation

**Date:** 2026-03-17
**Context:** Video pipeline robustness — improving ComfyUI image generation quality through structured positive_prompt guidance
**Scope:** Screenplay phase (`en` block) in `server/modules/workflow/packs/execution-guidance.ts`

---

## Problem Statement

The current screenplay phase generates `positive_prompt` strings with unstructured, verbose language that often confuses ComfyUI's image generation. Prompts lack coherent organization, mixing character details, environment, artistic style, and technical parameters in a chaotic order. This results in:

- Inconsistent image quality across shots
- Character appearance deviation despite base descriptions
- Inefficient use of ComfyUI's token budget

## Solution: 4-Part Structured Prompt Template

Enforce a rigid 4-part structure for all `positive_prompt` strings in the screenplay phase:

1. **Subject** — Main character(s) or focal point, always starting with the character's real name
2. **Setting** — Environment, background, props, context
3. **Artistic Style** — Visual medium, texture, artistic direction (e.g., "hyper-realistic," "hand-painted," "claymation")
4. **Lighting & Camera** — Lighting conditions, photography/camera technique, resolution, depth of field

### Example Structure

```
positive_prompt:
  "Angela Merkel, silver-blonde cropped hair, collarless structured jacket, calm authority expression,
   reading in the German Bundestag chamber 2005, tiered semicircular seating, Members of Parliament in background, official podium draped with black-red-gold ribbon,
   hyper-realistic museum diorama, hand-painted resin figures, incredibly detailed textures, miniature scale,
   soft gallery spotlighting, tilt-shift photography, shallow depth of field, 8k resolution, cinematic"
```

Parts are **logically separated** but **seamlessly joined** into a single prompt string (no markdown formatting, no line breaks).

---

## Implementation Details

### File to Modify
- `server/modules/workflow/packs/execution-guidance.ts`
- Function: `buildWorkflowPackExecutionGuidance()`
- Workflow pack: `video_preprod`
- Phase: `screenplay`
- Language block: `en` (lines 396–413)

### Changes

**Insert after line 401** (after "For each shot include: ..."):

```typescript
// ← NEW: Structured prompt guidance
"- Format the `positive_prompt` STRICTLY using this 4-part structure for maximum quality:",
"  1. **Subject:** Describe the main subject(s) in detail (e.g., 'In the foreground, a highly detailed...'). Always start with the character's real name.",
"  2. **Setting:** Describe the environment, background, and props.",
"  3. **Artistic Style:** Detail the visual and medium style (e.g., 'hyper-realistic historical reconstruction, hand-painted textures, incredibly detailed').",
"  4. **Lighting & Camera:** Detail the lighting and photography style (e.g., 'soft gallery spotlighting, tilt-shift photography, shallow depth of field, 8k resolution, cinematic').",
```

**Retain all existing instructions** (lines 402–412) — they remain valid under the new structure.

### Scope Boundaries

- **Only `en` block** — German instructions fall back to English at runtime; other languages (ko, ja, zh) unchanged for now
- **Screenplay phase only** — Image Generation and Image Review phases reference the prompt but do not modify guidance
- **No changes to data format** — `shot_list.json` structure unchanged; only the prompt creation discipline changes

---

## Expected Outcomes

### Benefits
1. **LLM Discipline** — Forced structural thinking prevents verbose, chaotic prompts
2. **Vocabulary Anchoring** — Example terms in guidance become prompt vocabulary baseline
3. **ComfyUI Efficiency** — Clearer, more organized prompts reduce token waste and improve image consistency
4. **Character Consistency** — Subject-first structure ensures character names always lead, aiding recognition

### Testing Strategy
No new tests required. Validate by:
1. Running a screenplay task with the updated guidance
2. Inspecting generated `shot_list.json` for 4-part structure adherence
3. Running image generation phase and comparing visual consistency vs. pre-change baseline

---

## Risks & Mitigations

| Risk | Mitigation |
|------|-----------|
| LLM sometimes ignores structural guidance | The "STRICTLY" emphasis + clear examples reduce this; monitor first runs |
| Prompts become too formulaic | Structure is guidance, not a hard template — LLM adapts naturally |
| Non-English packs are unchanged | Acceptable interim state; rollout to ko/ja/zh in future iteration |

---

## Non-Goals

- Modifying `motion_prompt` guidance (separate concern)
- Changing Image Generation or Image Review phase logic
- Altering `shot_list.json` schema or storage
- Applying structure to other workflow packs (design_studio, web_research_report, etc.)

---

## Acceptance Criteria

✓ `screenplay.en` block updated with 4-part structure guidance
✓ All existing character description rules retained and compatible
✓ Code compiles without errors
✓ First screenplay task produces `shot_list.json` with structured prompts
✓ Manual spot-check confirms prompts follow Subject → Setting → Style → Lighting order

---

## Related Files & Context

- **Video Pipeline Pack:** `server/modules/workflow/packs/definitions.ts` (`video_preprod` entry)
- **Phase Advancement:** `server/modules/workflow/orchestration/run-complete-handler.ts`
- **Concept Output:** `video_output/concept.md` (source for character descriptions)
- **Shot List Output:** `video_output/shot_list.json` (target for screenplay)
- **ComfyUI Integration:** `server/modules/workflow/comfyui/comfyui-connector.ts`
