# Obsidian Onboarding — Logo & Hint Text

**Date:** 2026-04-10  
**Status:** Approved  
**Scope:** `src/components/onboarding/KnowledgeStep.tsx` only

---

## Summary

Two small UI additions to the Knowledge Base step in the onboarding wizard:

1. **Obsidian logo** — inline SVG diamond/gem icon displayed above the step heading
2. **Hint text** — a note explaining that Obsidian Sync works via the local vault path

No backend changes. No new assets. No new API calls.

---

## Design

### 1. Obsidian Logo

- **Implementation:** Inline SVG, no external asset file
- **Shape:** Obsidian's diamond/gem symbol
- **Color:** Obsidian purple (`#7c3aed`) with lighter facets
- **Size:** ~40px, centered above the "Knowledge Base" heading
- **Placement:** Inside the existing header `<div>`, above the `<h2>` title

### 2. Hint Text

- **Placement:** Below the existing description paragraph, before the vault path input
- **Style:** `--text-muted`, `JetBrains Mono`, 11px, with a leading `ℹ` character (no emoji)
- **Content:**
  > "Using Obsidian Sync? Just point to the local synced vault folder — it works automatically."

---

## File Changed

| File | Change |
|------|--------|
| `src/components/onboarding/KnowledgeStep.tsx` | Add inline SVG logo + hint text paragraph |

---

## Out of Scope

- Obsidian Sync API integration (no public API available)
- Obsidian Local REST API plugin support
- Changes to `KnowledgeSettingsTab.tsx` or any backend file
