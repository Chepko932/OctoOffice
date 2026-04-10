# Obsidian Onboarding — Logo & Hint Text Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Obsidian logo (inline SVG) and an Obsidian Sync hint text to the Knowledge Base onboarding step.

**Architecture:** Single-file UI change in `KnowledgeStep.tsx`. The Obsidian diamond logo is rendered as an inline SVG (no asset file needed). The hint text is a plain paragraph. One new test covers both additions.

**Tech Stack:** React 19, TypeScript, Vitest + @testing-library/react

---

## File Map

| File | Change |
|------|--------|
| `src/components/onboarding/KnowledgeStep.tsx` | Add inline SVG logo above heading; add hint text paragraph below description |
| `src/components/onboarding/KnowledgeStep.test.tsx` | Add two tests: logo renders, hint text renders |

---

### Task 1: Add failing tests for logo and hint text

**Files:**
- Modify: `src/components/onboarding/KnowledgeStep.test.tsx`

- [ ] **Step 1: Add two tests at the end of the `describe` block (before the closing `})`)**

Open `src/components/onboarding/KnowledgeStep.test.tsx` and add these two tests after line 198 (before the closing `});`):

```tsx
  it("renders Obsidian logo SVG", () => {
    render(<KnowledgeStep onNext={onNext} onBack={onBack} />);
    const svg = document.querySelector("svg[aria-label='Obsidian logo']");
    expect(svg).toBeTruthy();
  });

  it("renders Obsidian Sync hint text", () => {
    render(<KnowledgeStep onNext={onNext} onBack={onBack} />);
    expect(screen.getByText(/Using Obsidian Sync\?/)).toBeTruthy();
  });
```

- [ ] **Step 2: Run the new tests to confirm they fail**

```bash
cd /home/dev/AgentsOffice
pnpm test:web -- src/components/onboarding/KnowledgeStep.test.tsx
```

Expected: the two new tests fail with "Unable to find an element" / `svg` is `null`.

- [ ] **Step 3: Commit the failing tests**

```bash
git add src/components/onboarding/KnowledgeStep.test.tsx
git commit -m "test: add failing tests for Obsidian logo and hint text in KnowledgeStep"
```

---

### Task 2: Implement logo and hint text in KnowledgeStep

**Files:**
- Modify: `src/components/onboarding/KnowledgeStep.tsx`

- [ ] **Step 1: Replace the header `<div>` block (lines 76–98) with logo + heading + description**

In `src/components/onboarding/KnowledgeStep.tsx`, find this block:

```tsx
      <div style={{ textAlign: "center" }}>
        <h2
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 14,
            color: "var(--accent)",
            marginBottom: 10,
            lineHeight: 1.5,
          }}
        >
          Knowledge Base
        </h2>
        <p
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 12,
            color: "var(--text-secondary)",
            lineHeight: 1.6,
          }}
        >
          Connect an Obsidian vault so agents can read and write shared knowledge.
        </p>
      </div>
```

Replace it with:

```tsx
      <div style={{ textAlign: "center" }}>
        <svg
          aria-label="Obsidian logo"
          width="40"
          height="40"
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ display: "inline-block", marginBottom: 12 }}
        >
          {/* outer diamond */}
          <polygon points="50,5 90,30 90,70 50,95 10,70 10,30" fill="#7c3aed" />
          {/* left facet — lighter */}
          <polygon points="50,5 10,30 35,55" fill="#a78bfa" />
          {/* right facet — darker */}
          <polygon points="50,5 90,30 65,55" fill="#5b21b6" />
          {/* bottom facet */}
          <polygon points="35,55 65,55 50,95 10,70" fill="#6d28d9" />
          {/* center highlight */}
          <polygon points="50,5 35,55 65,55" fill="#8b5cf6" />
        </svg>
        <h2
          style={{
            fontFamily: "'Press Start 2P', monospace",
            fontSize: 14,
            color: "var(--accent)",
            marginBottom: 10,
            lineHeight: 1.5,
          }}
        >
          Knowledge Base
        </h2>
        <p
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 12,
            color: "var(--text-secondary)",
            lineHeight: 1.6,
          }}
        >
          Connect an Obsidian vault so agents can read and write shared knowledge.
        </p>
        <p
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 11,
            color: "var(--text-muted)",
            lineHeight: 1.6,
            marginTop: 8,
          }}
        >
          i Using Obsidian Sync? Just point to the local synced vault folder — it works automatically.
        </p>
      </div>
```

- [ ] **Step 2: Run the tests to confirm all pass**

```bash
pnpm test:web -- src/components/onboarding/KnowledgeStep.test.tsx
```

Expected: all tests pass, including the two new ones.

- [ ] **Step 3: Run the full frontend test suite to check for regressions**

```bash
pnpm test:web
```

Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add src/components/onboarding/KnowledgeStep.tsx
git commit -m "feat: add Obsidian logo and Sync hint text to KnowledgeStep onboarding"
```
