# Onboarding Obsidian Vault Step — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional "Knowledge Vault" step (Step 4 of 5) to the onboarding wizard that lets users connect an Obsidian vault during first-run setup.

**Architecture:** New `KnowledgeStep.tsx` component inserted between ExtrasStep and ReadyStep. Uses existing `createDocsProvider` and `testDocsProvider` API functions. Backend gets one new optional check in setup-status. The wizard STEPS array grows from 4 to 5 items.

**Tech Stack:** React 19, Vitest, Express, SQLite

**Spec:** `docs/superpowers/specs/2026-04-08-onboarding-obsidian-design.md`

---

## File Structure

```
src/components/onboarding/
  KnowledgeStep.tsx                  ← NEW: Obsidian vault setup step
  KnowledgeStep.test.tsx             ← NEW: tests
  SetupWizard.tsx                    ← MODIFY: 5 steps, insert KnowledgeStep
  ReadyStep.tsx                      ← MODIFY: add knowledge_vault_configured optional check
server/modules/routes/ops/
  setup-status.ts                    ← MODIFY: add knowledge_vault_configured check
```

---

### Task 1: Backend — Add `knowledge_vault_configured` Check

**Files:**
- Modify: `server/modules/routes/ops/setup-status.ts:86-108` (add check after oauth check)
- Modify: `src/components/onboarding/ReadyStep.tsx:24-28` (add to OPTIONAL_CHECKS)

- [ ] **Step 1: Add the backend check**

In `server/modules/routes/ops/setup-status.ts`, add after the OAuth check block (after line 108) and before the AGENTS.md check (line 110):

```typescript
      // 8. Knowledge vault check (optional)
      try {
        const vaultRow = db
          .prepare("SELECT COUNT(*) AS cnt FROM docs_providers WHERE enabled = 1")
          .get() as { cnt: number } | undefined;
        const vaultCount = vaultRow?.cnt ?? 0;
        checks.knowledge_vault_configured =
          vaultCount > 0 ? { ok: true } : { ok: false, detail: "No knowledge vault configured (optional)" };
      } catch {
        checks.knowledge_vault_configured = { ok: false, detail: "docs_providers table unavailable (optional)" };
      }
```

- [ ] **Step 2: Add to ReadyStep OPTIONAL_CHECKS**

In `src/components/onboarding/ReadyStep.tsx`, add to the `OPTIONAL_CHECKS` array (line 24-28):

```typescript
const OPTIONAL_CHECKS: CheckDisplay[] = [
  { key: "api_key_configured", label: "API key", required: false },
  { key: "oauth_configured", label: "OAuth connected", required: false },
  { key: "agents_md_injected", label: "AGENTS.md injected", required: false },
  { key: "knowledge_vault_configured", label: "Knowledge vault connected", required: false },
];
```

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add server/modules/routes/ops/setup-status.ts src/components/onboarding/ReadyStep.tsx
git commit -m "feat(onboarding): add knowledge_vault_configured optional check"
```

---

### Task 2: KnowledgeStep Component

**Files:**
- Create: `src/components/onboarding/KnowledgeStep.tsx`
- Create: `src/components/onboarding/KnowledgeStep.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/onboarding/KnowledgeStep.test.tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import KnowledgeStep from "./KnowledgeStep";

vi.mock("../../api/knowledge-docs", () => ({
  createDocsProvider: vi.fn(),
  testDocsProvider: vi.fn(),
}));

vi.mock("../../api/messaging-runtime-oauth", () => ({
  saveSettingsPatch: vi.fn(),
}));

import { createDocsProvider, testDocsProvider } from "../../api/knowledge-docs";
import { saveSettingsPatch } from "../../api/messaging-runtime-oauth";

const mockCreate = vi.mocked(createDocsProvider);
const mockTest = vi.mocked(testDocsProvider);
const mockSaveSettings = vi.mocked(saveSettingsPatch);

describe("KnowledgeStep", () => {
  const defaultProps = {
    onNext: vi.fn(),
    onBack: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders vault path input with default value", () => {
    render(<KnowledgeStep {...defaultProps} />);
    const input = screen.getByDisplayValue(/workspaces\/knowledge/);
    expect(input).toBeInTheDocument();
  });

  it("renders auto-bind checkbox checked by default", () => {
    render(<KnowledgeStep {...defaultProps} />);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeChecked();
  });

  it("renders Skip and Continue buttons", () => {
    render(<KnowledgeStep {...defaultProps} />);
    expect(screen.getByText(/skip/i)).toBeInTheDocument();
    expect(screen.getByText(/continue/i)).toBeInTheDocument();
  });

  it("renders Test Connection button", () => {
    render(<KnowledgeStep {...defaultProps} />);
    expect(screen.getByText(/test connection/i)).toBeInTheDocument();
  });

  it("calls onBack when Back is clicked", () => {
    const onBack = vi.fn();
    render(<KnowledgeStep {...defaultProps} onBack={onBack} />);
    fireEvent.click(screen.getByText(/back/i));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("calls onNext when Skip is clicked", () => {
    const onNext = vi.fn();
    render(<KnowledgeStep {...defaultProps} onNext={onNext} />);
    fireEvent.click(screen.getByText(/skip/i));
    expect(onNext).toHaveBeenCalledOnce();
  });

  it("creates provider and tests on Test Connection click", async () => {
    mockCreate.mockResolvedValue({
      id: "prov-1",
      name: "Obsidian Vault",
      providerType: "obsidian_local",
      vaultPath: "/home/dev/OctoOffice/workspaces/knowledge",
      enabled: true,
      readOnly: false,
      metadata: null,
      createdAt: 0,
      updatedAt: 0,
    });
    mockTest.mockResolvedValue({ ok: true, reachable: true, previewCount: 42 });

    render(<KnowledgeStep {...defaultProps} />);
    fireEvent.click(screen.getByText(/test connection/i));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith({
        name: "Obsidian Vault",
        vaultPath: expect.stringContaining("workspaces/knowledge"),
        enabled: true,
        readOnly: false,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/42 notes found/i)).toBeInTheDocument();
    });
  });

  it("enables Continue after successful test", async () => {
    mockCreate.mockResolvedValue({
      id: "prov-1",
      name: "Obsidian Vault",
      providerType: "obsidian_local",
      vaultPath: "/test",
      enabled: true,
      readOnly: false,
      metadata: null,
      createdAt: 0,
      updatedAt: 0,
    });
    mockTest.mockResolvedValue({ ok: true, reachable: true, previewCount: 10 });

    render(<KnowledgeStep {...defaultProps} />);
    fireEvent.click(screen.getByText(/test connection/i));

    await waitFor(() => {
      expect(screen.getByText(/10 notes found/i)).toBeInTheDocument();
    });

    const continueBtn = screen.getByText(/continue/i);
    expect(continueBtn).not.toBeDisabled();
  });

  it("saves auto-bind setting and calls onNext on Continue", async () => {
    mockCreate.mockResolvedValue({
      id: "prov-1",
      name: "Obsidian Vault",
      providerType: "obsidian_local",
      vaultPath: "/test",
      enabled: true,
      readOnly: false,
      metadata: null,
      createdAt: 0,
      updatedAt: 0,
    });
    mockTest.mockResolvedValue({ ok: true, reachable: true, previewCount: 5 });
    mockSaveSettings.mockResolvedValue(undefined as never);

    const onNext = vi.fn();
    render(<KnowledgeStep {...defaultProps} onNext={onNext} />);
    fireEvent.click(screen.getByText(/test connection/i));

    await waitFor(() => {
      expect(screen.getByText(/5 notes found/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/continue/i));

    await waitFor(() => {
      expect(mockSaveSettings).toHaveBeenCalledWith({ knowledgeAutoBindDefault: true });
    });

    await waitFor(() => {
      expect(onNext).toHaveBeenCalledOnce();
    });
  });

  it("shows error when test fails", async () => {
    mockCreate.mockRejectedValue(new Error("Vault path not found"));

    render(<KnowledgeStep {...defaultProps} />);
    fireEvent.click(screen.getByText(/test connection/i));

    await waitFor(() => {
      expect(screen.getByText(/vault path not found/i)).toBeInTheDocument();
    });
  });

  it("resets test state when path changes after success", async () => {
    mockCreate.mockResolvedValue({
      id: "prov-1",
      name: "Obsidian Vault",
      providerType: "obsidian_local",
      vaultPath: "/test",
      enabled: true,
      readOnly: false,
      metadata: null,
      createdAt: 0,
      updatedAt: 0,
    });
    mockTest.mockResolvedValue({ ok: true, reachable: true, previewCount: 3 });

    render(<KnowledgeStep {...defaultProps} />);
    fireEvent.click(screen.getByText(/test connection/i));

    await waitFor(() => {
      expect(screen.getByText(/3 notes found/i)).toBeInTheDocument();
    });

    const input = screen.getByDisplayValue(/workspaces\/knowledge/);
    fireEvent.change(input, { target: { value: "/other/path" } });

    expect(screen.queryByText(/3 notes found/i)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test:web -- src/components/onboarding/KnowledgeStep.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Implement KnowledgeStep**

```tsx
// src/components/onboarding/KnowledgeStep.tsx
import { useState } from "react";
import { createDocsProvider, testDocsProvider } from "../../api/knowledge-docs";
import { saveSettingsPatch } from "../../api/messaging-runtime-oauth";

interface KnowledgeStepProps {
  onNext: () => void;
  onBack: () => void;
}

const DEFAULT_VAULT_PATH = "workspaces/knowledge";

function resolveVaultPath(input: string): string {
  if (input.startsWith("/")) return input;
  // Resolve relative to project root — in the browser we approximate
  // by using the window.location origin's implied root.
  // The backend normalises this anyway.
  return `${window.location.protocol}//${window.location.host}`
    ? input // relative paths are resolved by the backend
    : input;
}

export default function KnowledgeStep({ onNext, onBack }: KnowledgeStepProps) {
  const [vaultPath, setVaultPath] = useState(DEFAULT_VAULT_PATH);
  const [autoBind, setAutoBind] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; count?: number; error?: string } | null>(null);
  const [providerId, setProviderId] = useState<string | null>(null);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const provider = await createDocsProvider({
        name: "Obsidian Vault",
        vaultPath: vaultPath,
        enabled: true,
        readOnly: false,
      });
      setProviderId(provider.id);
      const result = await testDocsProvider(provider.id);
      setTestResult({ ok: result.reachable, count: result.previewCount });
    } catch (err) {
      setTestResult({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleContinue = async () => {
    if (autoBind) {
      try {
        await saveSettingsPatch({ knowledgeAutoBindDefault: true });
      } catch {
        // non-fatal — vault is already created
      }
    }
    onNext();
  };

  const handlePathChange = (val: string) => {
    setVaultPath(val);
    setTestResult(null);
    setProviderId(null);
  };

  const testOk = testResult?.ok === true;

  return (
    <div>
      <h2
        style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 16,
          color: "var(--text-primary)",
          marginBottom: 8,
        }}
      >
        Knowledge Vault
      </h2>
      <p
        style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
          color: "var(--text-muted)",
          marginBottom: 24,
          lineHeight: 1.6,
        }}
      >
        Connect your Obsidian vault so agents can access your notes.
      </p>

      {/* Vault path input */}
      <label
        style={{
          display: "block",
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 11,
          color: "var(--text-secondary)",
          marginBottom: 6,
        }}
      >
        Vault Path
      </label>
      <input
        type="text"
        value={vaultPath}
        onChange={(e) => handlePathChange(e.target.value)}
        style={{
          width: "100%",
          padding: "10px 12px",
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 13,
          background: "var(--bg-base)",
          border: "1px solid var(--border)",
          borderRadius: 6,
          color: "var(--text-primary)",
          marginBottom: 16,
        }}
      />

      {/* Auto-bind checkbox */}
      <label
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
          color: "var(--text-secondary)",
          marginBottom: 20,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={autoBind}
          onChange={(e) => setAutoBind(e.target.checked)}
          style={{ accentColor: "var(--accent)" }}
        />
        Auto-bind to all projects
      </label>

      {/* Test connection */}
      <button
        onClick={handleTest}
        disabled={testing || !vaultPath.trim()}
        style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 12,
          fontWeight: 600,
          padding: "8px 16px",
          borderRadius: 6,
          border: "1px solid var(--border)",
          background: "var(--bg-base)",
          color: "var(--text-primary)",
          cursor: testing || !vaultPath.trim() ? "not-allowed" : "pointer",
          opacity: testing ? 0.6 : 1,
          marginBottom: 12,
        }}
      >
        {testing ? "Testing…" : "Test Connection"}
      </button>

      {/* Test result */}
      {testResult && (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 6,
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 12,
            marginBottom: 20,
            background: testResult.ok ? "#0d2818" : "#2d1215",
            border: `1px solid ${testResult.ok ? "#34d399" : "#ef4444"}`,
            color: testResult.ok ? "#34d399" : "#ef4444",
          }}
        >
          {testResult.ok ? `✅ ${testResult.count ?? 0} notes found` : `❌ ${testResult.error ?? "Connection failed"}`}
        </div>
      )}

      {/* Navigation */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
        <button
          onClick={onBack}
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 12,
            padding: "8px 16px",
            borderRadius: 6,
            border: "1px solid var(--border)",
            background: "transparent",
            color: "var(--text-muted)",
            cursor: "pointer",
          }}
        >
          ← Back
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onNext}
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 12,
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "transparent",
              color: "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            Skip
          </button>
          <button
            onClick={handleContinue}
            disabled={!testOk}
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 12,
              fontWeight: 600,
              padding: "8px 16px",
              borderRadius: 6,
              border: "none",
              background: testOk ? "var(--accent)" : "var(--border)",
              color: testOk ? "#0d0d0f" : "var(--text-muted)",
              cursor: testOk ? "pointer" : "not-allowed",
            }}
          >
            Continue →
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test:web -- src/components/onboarding/KnowledgeStep.test.tsx`
Expected: 10 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/onboarding/KnowledgeStep.tsx src/components/onboarding/KnowledgeStep.test.tsx
git commit -m "feat(onboarding): add KnowledgeStep component for Obsidian vault setup"
```

---

### Task 3: Wire KnowledgeStep into SetupWizard

**Files:**
- Modify: `src/components/onboarding/SetupWizard.tsx:5-8` (import), `:16` (STEPS), `:176-231` (step rendering)

- [ ] **Step 1: Add import**

In `src/components/onboarding/SetupWizard.tsx`, add import at line 8 (after ExtrasStep import):

```tsx
import KnowledgeStep from "./KnowledgeStep";
```

- [ ] **Step 2: Update STEPS array**

Change line 16 from:

```tsx
const STEPS = ["Welcome", "Provider", "Extras", "Ready"] as const;
```

to:

```tsx
const STEPS = ["Welcome", "Provider", "Extras", "Knowledge", "Ready"] as const;
```

- [ ] **Step 3: Update step rendering**

In the JSX, change the step rendering section. The ExtrasStep `onNext` should go to step 3 (Knowledge), and add the KnowledgeStep block. Update the ReadyStep to be step 4.

Replace lines 205-231:

```tsx
          {step === 2 && <ExtrasStep onNext={() => setStep(3)} onBack={() => setStep(1)} />}

          {step === 3 && <KnowledgeStep onNext={() => setStep(4)} onBack={() => setStep(2)} />}

          {step === 4 && (
            <>
              {saveError && (
                <div
                  style={{
                    padding: "10px 14px",
                    marginBottom: 16,
                    background: "#2d1215",
                    border: "1px solid #ef4444",
                    borderRadius: 6,
                    color: "#ef4444",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 12,
                  }}
                >
                  Failed to save settings. Please try again.
                </div>
              )}
              <ReadyStep
                setupStatus={setupStatus}
                onFinish={finishing ? () => undefined : handleFinish}
                onBack={() => setStep(3)}
              />
            </>
          )}
```

- [ ] **Step 4: Run full test suite + type check**

Run: `pnpm test:web`
Run: `pnpm exec tsc --noEmit`
Expected: All tests pass, no type errors

- [ ] **Step 5: Commit**

```bash
git add src/components/onboarding/SetupWizard.tsx
git commit -m "feat(onboarding): wire KnowledgeStep as step 4 of 5 in SetupWizard"
```

---

### Task 4: Final Verification

**Files:** No new files — verification only

- [ ] **Step 1: Run full test suite**

Run: `pnpm test:web`
Expected: All tests PASS

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Run linter**

Run: `pnpm lint`
Expected: No new errors

- [ ] **Step 4: Manual verification**

Start dev server: `pnpm dev`

To test the onboarding wizard, reset the onboarding flag:
```sql
sqlite3 octooffice.sqlite "UPDATE settings SET value = 'false' WHERE key = 'onboarding_completed';"
```

Reload the app. Verify:
1. Progress bar shows 5 steps (not 4)
2. Step indicator shows: Welcome → Provider → Extras → Knowledge → Ready
3. Step 4 (Knowledge) shows vault path input pre-filled with `workspaces/knowledge`
4. Auto-bind checkbox is checked by default
5. "Test Connection" creates provider and shows note count
6. "Continue" is disabled until test succeeds
7. "Skip" goes straight to Ready step
8. Ready step shows "Knowledge vault connected" in optional checks
9. If vault was configured, the check shows ✅

- [ ] **Step 5: Commit any final fixes**

```bash
git add -A
git commit -m "fix(onboarding): final adjustments from manual testing"
```
