# Nefesh GTM Campaign Workflow Pack — Design Spec

**Date:** 2026-03-19
**Status:** Draft
**Pack Key:** `nefesh_gtm`
**Pack Version:** `1.0.0`
**Schema Version:** `1`
**Pack Name:** `{ en: "Nefesh GTM Campaign" }`
**Pack Description:** `{ en: "14-day go-to-market campaign automation for Nefesh state-aware AI infrastructure" }`
**Location:** `server/packs/community/nefesh-gtm/`

## Overview

A Nefesh-specific 9-phase workflow pack that automates the 14-day go-to-market plan. The pack orchestrates agents through a DAG: positioning → ICP research → 3 parallel asset phases (demo storyboard, CTO memo, deck outline) → outreach preparation → content series → VC outreach → pilot offer. Each phase produces structured artifacts that feed into downstream phases.

The pack is Nefesh-specific: guidance files contain domain knowledge about state-aware AI infrastructure, edge-based physiological signal processing, BIPA compliance, and the zero-pixel architecture. Outputs are tailored to Nefesh's target segments (AI avatar platforms, high-stakes training/simulation, privacy-sensitive healthcare).

## Architecture Decision

**9-phase DAG with a 3-way parallel asset section.** Mostly sequential, with phases 3-5 (demo storyboard, CTO memo, deck outline) running in parallel after ICP research completes, then fanning back in to outreach prep. Rationale:
- The 14-day plan is intentionally sequential — each phase needs prior results
- The 3 asset phases are independent of each other but all depend on ICP research
- 8 user-approval gates enforce manual review at each phase
- Asset creation benefits from ICP research insights (segment-specific examples)

**Guidance in English only.** Nefesh operates in the English-speaking market; all outputs (emails, memos, posts) are English.

**Dynamic fan-out from positioning output.** The positioning phase defines segments in `segments.json`. ICP research and outreach prep fan out based on `positioning.segments.segments.length`, making segment changes a positioning-only edit.

## Pack Input Schema

All labels use the localized record format required by `PackInputFieldSchema` (e.g., `label: { en: "Product Name" }`).

| Field | Key | Type | Required | Default | Description |
|-------|-----|------|----------|---------|-------------|
| Product Name | `product_name` | string | yes | — | e.g., "Nefesh" |
| Product Description | `product_description` | string | yes | — | What the product does in 2-3 sentences |
| Technical Differentiator | `differentiator` | string | yes | — | e.g., "Edge-based camera inference, zero-pixel cloud upload, 0.5kB JSON payload" |
| Compliance Angle | `compliance_angle` | string | yes | — | e.g., "BIPA-compliant — no biometric data leaves the device" |
| Founder Name | `founder_name` | string | no | — | For personalized outreach templates |
| Existing Contacts | `existing_contacts` | string | no | — | Known warm intros or existing conversations |

## Phase Design

### Phase 1: `positioning` (Tag 1-2)

- **Department:** `planning`
- **Gate:** `user_approval`
- **Guidance:** `guidance/positioning.{lang}.md`
- **Inputs:** Pack inputs (product_name, product_description, differentiator, compliance_angle)
- **Outputs:**
  - `messaging_framework` (json) → `gtm_output/messaging_framework.json`
  - `segments` (json) → `gtm_output/segments.json`

**Agent tasks:**
1. Craft a one-liner that communicates the value without jargon ("Nefesh gives AI systems a real-time state signal without streaming face video to the cloud")
2. Define messaging per buyer persona: CTO hears "real-time state signal, no cloud video"; Product hears "higher session completion"; Legal hears "zero-pixel, local edge inference, minimal encrypted payload"
3. Define 3 micro-segments with: name, product hypothesis, likely buyer role, risk angle, custom wedge, initial target companies
4. Sketch the reverse-demo concept (what the left/right split shows)

**`messaging_framework.json` schema:**
```json
{
  "one_liner": "string",
  "reverse_demo_concept": {
    "left_side": "string (description of AI without Nefesh)",
    "right_side": "string (description of AI with Nefesh)",
    "duration_seconds": 60
  },
  "buyer_messaging": {
    "cto": "string",
    "product": "string",
    "legal": "string"
  },
  "positioning_statement": "string",
  "category": "State-aware Infrastructure for AI",
  "wedge": "string",
  "product_form": "string"
}
```

**`segments.json` schema:**
```json
{
  "segments": [
    {
      "name": "string",
      "hypothesis": "string",
      "buyer_role": "string",
      "risk_angle": "string",
      "wedge": "string",
      "target_companies": ["string"]
    }
  ]
}
```

### Phase 2: `icp_research` (Tag 3-4)

- **Department:** `dev`
- **Gate:** `user_approval`
- **Fan-out:** `positioning.segments.segments.length`
- **Guidance:** `guidance/icp_research.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `positioning.segments.segments[{n}]`
- **Outputs:**
  - `target_list` (json) → `gtm_output/icp/segment_{n}_targets.json`
  - `segment_brief` (markdown) → `gtm_output/icp/segment_{n}_brief.md`

**Per fan-out agent (1 per segment):**
1. Research 15-20 target companies: company name, product, why Nefesh is relevant, likely buyer (name + title if findable), LinkedIn URL, estimated pain point
2. Write segment brief: market size estimate, competitive landscape, why the wedge works in this segment, BIPA/privacy relevance
3. Prioritize targets: Tier 1 = warm contact or clear fit, Tier 2 = good fit, Tier 3 = exploratory

**`segment_targets.json` schema:**
```json
{
  "segment": "string",
  "targets": [
    {
      "company": "string",
      "product": "string",
      "relevance": "string",
      "buyer": {
        "name": "string or null",
        "title": "string",
        "linkedin": "string or null"
      },
      "pain_point": "string",
      "tier": 1
    }
  ]
}
```

### Phase 3: `demo_storyboard` (Tag 5-6)

- **Department:** `dev`
- **Gate:** `user_approval`
- **Guidance:** `guidance/demo_storyboard.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `icp_research.target_list.*`, `icp_research.segment_brief.*`
- **Outputs:**
  - `storyboard` (markdown) → `gtm_output/assets/demo_storyboard.md`

**Agent task:** Write a 45-60 second reverse-demo storyboard as a split-screen video script. Shot-by-shot: left side (AI without Nefesh, same response regardless of user state), right side (AI with Nefesh, adapts to physiological context). Include voiceover text, timing marks, visual descriptions. Use segment-specific examples from ICP research for the demo scenario.

### Phase 4: `cto_memo` (Tag 5-6)

- **Department:** `dev`
- **Gate:** `user_approval`
- **Guidance:** `guidance/cto_memo.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `icp_research.target_list.*`, `icp_research.segment_brief.*`
- **Outputs:**
  - `memo` (markdown) → `gtm_output/assets/cto_memo.md`

**Agent task:** Write a 2-page CTO/Compliance memo. How to integrate physiological context without pixel upload and BIPA risk. Architecture diagram description, payload format (0.5kB JSON), edge inference flow, privacy guarantees. Reference segment-specific compliance concerns from ICP research.

### Phase 5: `deck_outline` (Tag 5-6)

- **Department:** `dev`
- **Gate:** `user_approval`
- **Guidance:** `guidance/deck_outline.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `icp_research.target_list.*`, `icp_research.segment_brief.*`
- **Outputs:**
  - `outline` (markdown) → `gtm_output/assets/deck_outline.md`

**Agent task:** Write a slide-by-slide deck outline. BIPA compliance and AI avatar use cases prominent. Wearables and first-responder B2G removed. Each slide: title, key message, supporting data point, visual suggestion. Incorporate ICP research insights for segment-specific slides.

### Phase 6: `outreach_prep` (Tag 7-8)

- **Department:** `dev`
- **Gate:** `user_approval`
- **Fan-out:** `positioning.segments.segments.length`
- **Guidance:** `guidance/outreach_prep.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `positioning.segments.segments[{n}]`, `icp_research.target_list[{n}]`, `demo_storyboard.storyboard`, `cto_memo.memo`, `deck_outline.outline`
- **Outputs:**
  - `outreach_package` (json) → `gtm_output/outreach/segment_{n}_package.json`

**Per fan-out agent (1 per segment):**
1. Craft segment-specific wedge message (not a pitch — a problem statement)
2. Write email templates: First Touch + Follow-up, per tier
3. For the Hassaan conversion specifically: Architecture Proof description, Network Tab evidence walkthrough, pilot configurations, concrete ask (Design Partner / Technical Workshop / Sandbox Access)
4. Generate 3 subject line variants (A/B/C) per template
5. CTA is always soft: "Want to see the demo?" or "Should I send the 2-page architecture note?"

**`outreach_package.json` schema:**
```json
{
  "segment": "string",
  "wedge_message": "string",
  "email_templates": {
    "tier_1": {
      "first_touch": { "subject_variants": ["string"], "body": "string" },
      "follow_up": { "subject_variants": ["string"], "body": "string" }
    },
    "tier_2": { "...same structure..." },
    "tier_3": { "...same structure..." }
  },
  "hassaan_package": {
    "architecture_proof": "string",
    "network_tab_evidence": "string",
    "pilot_configs": ["string"],
    "concrete_ask": "string"
  }
}
```

### Phase 7: `content_series` (Tag 8-10)

- **Department:** `dev`
- **Gate:** none (`auto`)
- **Guidance:** `guidance/content_series.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `demo_storyboard.storyboard`, `cto_memo.memo`, `deck_outline.outline`, `icp_research.segment_brief.*`
- **Outputs:**
  - `linkedin_posts` (markdown) → `gtm_output/content/linkedin_series.md`
  - `hn_post` (markdown) → `gtm_output/content/hackernews_post.md`
  - `discord_snippets` (markdown) → `gtm_output/content/discord_snippets.md`

**Agent tasks:**
1. **3 LinkedIn posts in series:** Post 1 = problem (same prompt, different state, AI notices nothing). Post 2 = technical proof (DevTools, Network Tab, zero-pixel, payload size, latency). Post 3 = concrete use case from one segment.
2. **Show HN post:** Engineering narrative (Cloudflare spikes that led to WebWorker approach), sandbox link placeholder, zero-pixel proof, the "look for an image upload — you won't find one" hook.
3. **Discord snippets:** Short, developer-focused messages for Vapi.ai and LiveKit communities. Reference open-source adapter concept. No sales language — pure technical value.

### Phase 8: `vc_outreach` (Tag 11-12)

- **Department:** `planning`
- **Gate:** `user_approval`
- **Guidance:** `guidance/vc_outreach.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `icp_research.segment_brief.*`, `demo_storyboard.storyboard`, `cto_memo.memo`
- **Outputs:**
  - `vc_briefings` (json) → `gtm_output/vc/briefings.json`
  - `vc_target_list` (markdown) → `gtm_output/vc/target_list.md`

**Agent tasks:**
1. Identify 15 VCs focused on: AI infrastructure, privacy/security, developer tools
2. Per VC: 3-sentence thesis, proof video reference, compliance wedge argument, current design partner push status, 20-minute ask
3. No deck intros, no warm intro requests — signal only
4. VC target list as markdown with rationale per firm

**`vc_briefings.json` schema:**
```json
{
  "briefings": [
    {
      "firm": "string",
      "partner": "string",
      "thesis": "string (3 sentences max)",
      "proof_reference": "string",
      "compliance_wedge": "string",
      "design_partner_status": "string",
      "ask": "20-minute call to show [specific thing]"
    }
  ]
}
```

### Phase 9: `pilot_offer` (Tag 13-14)

- **Department:** `planning`
- **Gate:** `user_approval`
- **Guidance:** `guidance/pilot_offer.{lang}.md`
- **Inputs:** `positioning.messaging_framework`, `icp_research.target_list.*`, `outreach_prep.outreach_package.*`
- **Outputs:**
  - `pilot_package` (markdown) → `gtm_output/pilot/structured_offer.md`
  - `pilot_terms` (json) → `gtm_output/pilot/terms.json`

**Agent tasks:**
1. Write Structured Pilot Offer: 14-30 days, one workflow, shadow-mode first, success metrics pre-agreed
2. Define success metrics: session completion rate, latency impact, state signal accuracy, integration time
3. Commitment checklist: named stakeholder, weekly review, signed success metric, optional case study rights
4. Max 3 design partners simultaneously
5. White-glove support description (founder-led)
6. Pricing is secondary — commitment is primary

**`pilot_terms.json` schema:**
```json
{
  "duration_days": 30,
  "mode": "shadow",
  "success_metrics": [
    { "metric": "string", "target": "string", "measurement": "string" }
  ],
  "commitment_checklist": [
    { "item": "string", "required": true }
  ],
  "max_concurrent_partners": 3,
  "support_model": "founder-led white-glove"
}
```

## Staff Pool

| Name | Role | Department | Purpose |
|------|------|-----------|---------|
| Strategist | team_leader | planning | Positioning, VC outreach, pilot offer |
| Researcher | agent | dev | ICP research (fan-out) |
| Writer | agent | dev | Asset creation, content, outreach |
| Copywriter | agent | dev | Outreach prep (fan-out), content series |
| Analyst | agent | planning | VC research, pilot terms |

## Cost Profile

```yaml
cost_profile:
  max_rounds: 5
  default_reasoning: high
```

## File Structure

```
server/packs/community/nefesh-gtm/
├── pack.yaml
├── guidance/
│   ├── positioning.en.md
│   ├── icp_research.en.md
│   ├── demo_storyboard.en.md
│   ├── cto_memo.en.md
│   ├── deck_outline.en.md
│   ├── outreach_prep.en.md
│   ├── content_series.en.md
│   ├── vc_outreach.en.md
│   └── pilot_offer.en.md
└── schemas/
    ├── messaging-framework.schema.json
    ├── segments.schema.json
    ├── segment-targets.schema.json
    ├── outreach-package.schema.json
    ├── vc-briefings.schema.json
    └── pilot-terms.schema.json
```

## Output Directory

All artifacts written to `gtm_output/` under the task's working directory:

```
gtm_output/
├── messaging_framework.json
├── segments.json
├── icp/
│   ├── segment_0_targets.json
│   ├── segment_0_brief.md
│   ├── segment_1_targets.json
│   ├── segment_1_brief.md
│   ├── segment_2_targets.json
│   └── segment_2_brief.md
├── assets/
│   ├── demo_storyboard.md
│   ├── cto_memo.md
│   └── deck_outline.md
├── outreach/
│   ├── segment_0_package.json
│   ├── segment_1_package.json
│   └── segment_2_package.json
├── content/
│   ├── linkedin_series.md
│   ├── hackernews_post.md
│   └── discord_snippets.md
├── vc/
│   ├── briefings.json
│   └── target_list.md
└── pilot/
    ├── structured_offer.md
    └── terms.json
```

## Dependencies and Constraints

- **No new connectors required.** Agents use built-in web research capabilities and text generation. Email sending is manual (user-approval gate before outreach).
- **No external integrations.** No CRM, no email API, no LinkedIn API. All outputs are files that the user manually acts on.
- **Fan-out count is dynamic** for icp_research and outreach_prep (driven by `positioning.segments.segments.length`). Asset creation uses 3 separate phases instead of fan-out (each asset type has fundamentally different guidance).
- **Guidance files contain Nefesh domain knowledge.** They reference specific technical details (WebWorker architecture, 0.5kB JSON payload, BIPA compliance, edge inference) and specific target segments.
- **All pack.yaml fields use required formats:** `name`/`description` as `{ en: "..." }` records, `label` on input fields as `{ en: "..." }` records, `guidance` as `"guidance/phase_id.{lang}.md"` with `{lang}` placeholder.
