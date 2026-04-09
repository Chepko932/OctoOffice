# Screenplay Prompt Structure Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add explicit 4-part structure guidance for `positive_prompt` generation in the screenplay phase to improve ComfyUI image quality.

**Architecture:** Single file modification to `execution-guidance.ts` — insert structured prompt guidelines into the `en` (English) block of the `screenplay` phase object (lines 396-413). New guidance explains Subject, Setting, Artistic Style, and Lighting & Camera as discrete sections to organize agent thinking and improve prompt coherence.

**Tech Stack:** TypeScript, text-only (no new dependencies)

---

## File Structure

**Modified:**
- `server/modules/workflow/packs/execution-guidance.ts` — screenplay phase, `en` block (lines 396-413)

**No new files created.** This is a data/configuration change, not a code change.

---

## Task: Add 4-Part Prompt Structure Guidance

**Files:**
- Modify: `server/modules/workflow/packs/execution-guidance.ts:396-413` (screenplay.en array)

### Step 1: Read current screenplay.en block to verify line numbers

```bash
grep -n "screenplay:" /home/adminis/Projects/claw-empire/server/modules/workflow/packs/execution-guidance.ts | head -1
```

Expected output: Line number of `screenplay:` (should be ~377)

### Step 2: Verify the exact location for insertion (after line 401)

The insertion point is after:
```
"- For each shot include: scene description, ComfyUI positive prompt, negative prompt, motion_prompt, characters, duration_seconds.",
```

This is the line at index 401 (the 6th element in the `en` array, counting from 0).

### Step 3: Apply the edit using Edit tool

**Old string** (from line 401 through line 402):
```
        "- For each shot include: scene description, ComfyUI positive prompt, negative prompt, motion_prompt, characters, duration_seconds.",
        "- Each shot's `positive_prompt` MUST include the base description from `character_descriptions` for every character in that shot. You may omit clothing/attire lines that contradict the scene's era or context (e.g., omit military uniform details in a diplomatic scene, omit suit details in a military scene). All other appearance details (face, build, skin tone, posture, scale) MUST remain VERBATIM. Do NOT paraphrase or rephrase retained details.",
```

**New string** (insert 4-part structure guidance between them):
```
        "- For each shot include: scene description, ComfyUI positive prompt, negative prompt, motion_prompt, characters, duration_seconds.",
        "- Format the `positive_prompt` STRICTLY using this 4-part structure for maximum quality:",
        "  1. **Subject:** Describe the main subject(s) in detail (e.g., 'In the foreground, a highly detailed...'). Always start with the character's real name.",
        "  2. **Setting:** Describe the environment, background, and props.",
        "  3. **Artistic Style:** Detail the visual and medium style (e.g., 'hyper-realistic historical reconstruction, hand-painted textures, incredibly detailed').",
        "  4. **Lighting & Camera:** Detail the lighting and photography style (e.g., 'soft gallery spotlighting, tilt-shift photography, shallow depth of field, 8k resolution, cinematic').",
        "- Each shot's `positive_prompt` MUST include the base description from `character_descriptions` for every character in that shot. You may omit clothing/attire lines that contradict the scene's era or context (e.g., omit military uniform details in a diplomatic scene, omit suit details in a military scene). All other appearance details (face, build, skin tone, posture, scale) MUST remain VERBATIM. Do NOT paraphrase or rephrase retained details.",
```

### Step 4: Verify TypeScript syntax and structure

```bash
cd /home/adminis/Projects/claw-empire && pnpm exec tsc --noEmit
```

Expected: No TypeScript errors related to `execution-guidance.ts`.

### Step 5: Run ESLint to check formatting

```bash
cd /home/adminis/Projects/claw-empire && pnpm lint server/modules/workflow/packs/execution-guidance.ts
```

Expected: No linting errors in the modified file.

### Step 6: Verify the change produces valid guidance output

Create a minimal test to verify the function returns the expected guidance:

```bash
node -e "
const mod = require('./server/modules/workflow/packs/execution-guidance.ts');
const guidance = mod.buildWorkflowPackExecutionGuidance('video_preprod', 'en');
const hasStructure = guidance.includes('4-part structure') &&
                     guidance.includes('Subject:') &&
                     guidance.includes('Setting:') &&
                     guidance.includes('Artistic Style:') &&
                     guidance.includes('Lighting & Camera:');
console.log('Structure guidance present:', hasStructure);
"
```

Expected: `Structure guidance present: true`

(Note: If the above Node test doesn't work due to TypeScript, verify manually by grepping the output or running a full server test.)

### Step 7: Commit the change

```bash
git add server/modules/workflow/packs/execution-guidance.ts
git commit -m "feat: add 4-part structure guidance for screenplay positive_prompt

- Format positive_prompt with 4-part structure: Subject, Setting, Artistic Style, Lighting & Camera
- Improves ComfyUI image generation quality by enforcing prompt coherence
- Guidance in screenplay phase (en block) instructs agent to organize prompts systematically
- Related to video pipeline robustness initiative"
```

---

## Verification Checklist

- [ ] TypeScript compiles without errors (`tsc --noEmit`)
- [ ] ESLint passes (`pnpm lint`)
- [ ] Guidance function returns text containing "4-part structure"
- [ ] Guidance includes all four sections: Subject, Setting, Artistic Style, Lighting & Camera
- [ ] Commit message is present and descriptive

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| Typo in new guidance text | Manual verification in step 6 before commit |
| TypeScript syntax error | Caught by `tsc --noEmit` in step 4 |
| Inconsistent string formatting | ESLint check in step 5 |

---

## Success Criteria

✅ File modified correctly with 4-part structure guidance inserted after line 401
✅ TypeScript and ESLint pass
✅ Guidance function produces expected output
✅ Change committed to git with descriptive message
✅ No other files or phases affected
