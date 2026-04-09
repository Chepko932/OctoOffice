# Messenger Token-Crypto Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add comprehensive unit tests for `token-crypto.ts` and `token-hint.ts` — two security-critical messenger modules with zero test coverage.

**Architecture:** Mocked `oauth/helpers.ts` for token-crypto tests (deterministic fake encrypt/decrypt). Pure function tests for token-hint (uses real `node:crypto` SHA256). No production code changes.

**Tech Stack:** Vitest, vi.mock

**Spec:** `docs/superpowers/specs/2026-04-04-messenger-token-crypto-tests-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `server/messenger/token-crypto.test.ts` | CREATE | ~20 unit tests for encryption/decryption logic |
| `server/messenger/token-hint.test.ts` | CREATE | ~5 unit tests for token key and source hint generation |

No production files modified.

---

### Task 1: token-crypto.ts Tests

**Files:**
- Create: `server/messenger/token-crypto.test.ts`
- Reference: `server/messenger/token-crypto.ts`

- [ ] **Step 1: Write the test file**

```typescript
// server/messenger/token-crypto.test.ts
import { describe, it, expect, vi } from "vitest";

vi.mock("../oauth/helpers.ts", () => ({
  encryptSecret: (s: string) => "ENCRYPTED:" + s,
  decryptSecret: (s: string) => {
    if (s.startsWith("ENCRYPTED:")) return s.slice(10);
    throw new Error("decrypt_failed");
  },
}));

import {
  encryptMessengerChannelsForStorage,
  decryptMessengerChannelsForClient,
  decryptMessengerChannelsForRuntime,
  decryptMessengerTokenForRuntime,
} from "./token-crypto.ts";

const PREFIX = "__ce_enc_v1__:";

// ── encryptMessengerChannelsForStorage ──

describe("encryptMessengerChannelsForStorage", () => {
  it("returns non-record input unchanged", () => {
    expect(encryptMessengerChannelsForStorage(null)).toBe(null);
    expect(encryptMessengerChannelsForStorage("hello")).toBe("hello");
    expect(encryptMessengerChannelsForStorage(42)).toBe(42);
    expect(encryptMessengerChannelsForStorage([1, 2])).toEqual([1, 2]);
  });

  it("encrypts channel-level token", () => {
    const input = { telegram: { token: "tg-secret-123" } };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram.token).toBe(`${PREFIX}ENCRYPTED:tg-secret-123`);
  });

  it("encrypts session-level tokens", () => {
    const input = {
      discord: {
        sessions: [
          { id: "s1", token: "disc-token-a" },
          { id: "s2", token: "disc-token-b" },
        ],
      },
    };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.discord.sessions[0].token).toBe(`${PREFIX}ENCRYPTED:disc-token-a`);
    expect(result.discord.sessions[1].token).toBe(`${PREFIX}ENCRYPTED:disc-token-b`);
  });

  it("skips already-encrypted tokens", () => {
    const encrypted = `${PREFIX}ENCRYPTED:already-done`;
    const input = { telegram: { token: encrypted } };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram.token).toBe(encrypted);
  });

  it("returns empty string for empty/whitespace token", () => {
    const input = { telegram: { token: "  " } };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram.token).toBe("");
  });

  it("preserves channels without token field", () => {
    const input = { telegram: { receiveEnabled: true } };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram).toEqual({ receiveEnabled: true });
  });

  it("preserves non-messenger channel keys", () => {
    const input = { telegram: { token: "abc" }, customKey: { foo: "bar" } };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.customKey).toEqual({ foo: "bar" });
  });

  it("skips sessions without token field", () => {
    const input = {
      telegram: {
        sessions: [{ id: "s1", targetId: "123" }],
      },
    };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram.sessions[0]).toEqual({ id: "s1", targetId: "123" });
  });

  it("skips non-record sessions", () => {
    const input = {
      telegram: {
        sessions: ["not-a-record", 42, null],
      },
    };
    const result = encryptMessengerChannelsForStorage(input) as any;
    expect(result.telegram.sessions).toEqual(["not-a-record", 42, null]);
  });
});

// ── decryptMessengerChannelsForClient (raw mode) ──

describe("decryptMessengerChannelsForClient", () => {
  it("decrypts channel-level token", () => {
    const input = { telegram: { token: `${PREFIX}ENCRYPTED:my-token` } };
    const result = decryptMessengerChannelsForClient(input) as any;
    expect(result.telegram.token).toBe("my-token");
  });

  it("decrypts session-level tokens", () => {
    const input = {
      discord: {
        sessions: [{ id: "s1", token: `${PREFIX}ENCRYPTED:disc-tok` }],
      },
    };
    const result = decryptMessengerChannelsForClient(input) as any;
    expect(result.discord.sessions[0].token).toBe("disc-tok");
  });

  it("returns original on decrypt failure (raw mode)", () => {
    const badToken = `${PREFIX}NOT_VALID_ENCRYPTED_DATA`;
    const input = { telegram: { token: badToken } };
    const result = decryptMessengerChannelsForClient(input) as any;
    expect(result.telegram.token).toBe(badToken);
  });

  it("returns plaintext token as-is (no prefix)", () => {
    const input = { telegram: { token: "plaintext-token" } };
    const result = decryptMessengerChannelsForClient(input) as any;
    expect(result.telegram.token).toBe("plaintext-token");
  });
});

// ── decryptMessengerChannelsForRuntime (empty mode) ──

describe("decryptMessengerChannelsForRuntime", () => {
  it("decrypts channel-level token", () => {
    const input = { telegram: { token: `${PREFIX}ENCRYPTED:my-token` } };
    const result = decryptMessengerChannelsForRuntime(input) as any;
    expect(result.telegram.token).toBe("my-token");
  });

  it("returns empty string on decrypt failure (empty mode)", () => {
    const badToken = `${PREFIX}NOT_VALID_ENCRYPTED_DATA`;
    const input = { telegram: { token: badToken } };
    const result = decryptMessengerChannelsForRuntime(input) as any;
    expect(result.telegram.token).toBe("");
  });

  it("returns empty string for prefix-only token (empty mode)", () => {
    const input = { telegram: { token: `${PREFIX}  ` } };
    const result = decryptMessengerChannelsForRuntime(input) as any;
    expect(result.telegram.token).toBe("");
  });
});

// ── decryptMessengerTokenForRuntime ──

describe("decryptMessengerTokenForRuntime", () => {
  it("decrypts a valid encrypted token", () => {
    const result = decryptMessengerTokenForRuntime("telegram", `${PREFIX}ENCRYPTED:tg-tok`);
    expect(result).toBe("tg-tok");
  });

  it("returns empty string on failure", () => {
    const result = decryptMessengerTokenForRuntime("telegram", `${PREFIX}GARBAGE`);
    expect(result).toBe("");
  });

  it("returns plaintext as-is", () => {
    const result = decryptMessengerTokenForRuntime("discord", "plain-token");
    expect(result).toBe("plain-token");
  });

  it("returns empty string for empty input", () => {
    const result = decryptMessengerTokenForRuntime("telegram", "");
    expect(result).toBe("");
  });

  it("returns empty string for non-string input", () => {
    const result = decryptMessengerTokenForRuntime("telegram", undefined);
    expect(result).toBe("");
  });
});

// ── Roundtrip ──

describe("encrypt → decrypt roundtrip", () => {
  it("client decrypt recovers original after encrypt", () => {
    const input = {
      telegram: { token: "my-secret" },
      discord: { sessions: [{ id: "s1", token: "disc-secret" }] },
    };
    const encrypted = encryptMessengerChannelsForStorage(input);
    const decrypted = decryptMessengerChannelsForClient(encrypted) as any;
    expect(decrypted.telegram.token).toBe("my-secret");
    expect(decrypted.discord.sessions[0].token).toBe("disc-secret");
  });

  it("runtime decrypt recovers original after encrypt", () => {
    const input = { telegram: { token: "rt-secret" } };
    const encrypted = encryptMessengerChannelsForStorage(input);
    const decrypted = decryptMessengerChannelsForRuntime(encrypted) as any;
    expect(decrypted.telegram.token).toBe("rt-secret");
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api -- server/messenger/token-crypto.test.ts`
Expected: All tests PASS (these are tests for existing code, not TDD for new code)

- [ ] **Step 3: Commit**

```bash
git add server/messenger/token-crypto.test.ts
git commit -m "test: add comprehensive unit tests for messenger token-crypto"
```

---

### Task 2: token-hint.ts Tests

**Files:**
- Create: `server/messenger/token-hint.test.ts`
- Reference: `server/messenger/token-hint.ts`

- [ ] **Step 1: Write the test file**

```typescript
// server/messenger/token-hint.test.ts
import { describe, it, expect } from "vitest";
import { buildMessengerTokenKey, buildMessengerSourceWithTokenHint } from "./token-hint.ts";

describe("buildMessengerTokenKey", () => {
  it("returns empty string for empty token", () => {
    expect(buildMessengerTokenKey("telegram", "")).toBe("");
  });

  it("returns empty string for non-string token", () => {
    expect(buildMessengerTokenKey("telegram", undefined)).toBe("");
    expect(buildMessengerTokenKey("telegram", null)).toBe("");
    expect(buildMessengerTokenKey("telegram", 42)).toBe("");
  });

  it("returns 16-character hex string for valid token", () => {
    const key = buildMessengerTokenKey("telegram", "bot123:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw");
    expect(key).toMatch(/^[0-9a-f]{16}$/);
  });

  it("is deterministic — same input produces same output", () => {
    const key1 = buildMessengerTokenKey("telegram", "my-token");
    const key2 = buildMessengerTokenKey("telegram", "my-token");
    expect(key1).toBe(key2);
  });

  it("different channels produce different keys for same token", () => {
    const tgKey = buildMessengerTokenKey("telegram", "shared-token");
    const dcKey = buildMessengerTokenKey("discord", "shared-token");
    expect(tgKey).not.toBe(dcKey);
  });

  it("different tokens produce different keys for same channel", () => {
    const key1 = buildMessengerTokenKey("telegram", "token-aaa");
    const key2 = buildMessengerTokenKey("telegram", "token-bbb");
    expect(key1).not.toBe(key2);
  });
});

describe("buildMessengerSourceWithTokenHint", () => {
  it("returns just the channel name for empty key", () => {
    expect(buildMessengerSourceWithTokenHint("telegram", "")).toBe("telegram");
  });

  it("returns just the channel name for whitespace key", () => {
    expect(buildMessengerSourceWithTokenHint("discord", "   ")).toBe("discord");
  });

  it("returns channel#key format for valid key", () => {
    expect(buildMessengerSourceWithTokenHint("telegram", "abc123def456")).toBe("telegram#abc123def456");
  });

  it("lowercases the key", () => {
    expect(buildMessengerSourceWithTokenHint("telegram", "ABC123")).toBe("telegram#abc123");
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm test:api -- server/messenger/token-hint.test.ts`
Expected: All tests PASS

- [ ] **Step 3: Run full test suite to verify no regressions**

Run: `pnpm test`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add server/messenger/token-hint.test.ts
git commit -m "test: add unit tests for messenger token-hint"
```

---

### Task 3: Final Verification

- [ ] **Step 1: Run lint and format check**

Run: `pnpm lint && pnpm format:check`
Expected: No errors. If formatting issues, run `pnpm format` and commit.

- [ ] **Step 2: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No type errors

- [ ] **Step 3: Final commit if any formatting fixes needed**

```bash
git add -A
git commit -m "style: format messenger test files"
```
