# Messenger Token-Crypto Tests — Design Spec

**Date:** 2026-04-04
**Scope:** Unit tests for `server/messenger/token-crypto.ts` and `server/messenger/token-hint.ts`
**Approach:** Mocked `oauth/helpers.ts` with deterministic fake encrypt/decrypt

---

## Problem

`token-crypto.ts` (90 LOC) and `token-hint.ts` (19 LOC) have zero test coverage. These modules handle encryption/decryption of all messenger tokens (Telegram, Discord, etc.) and routing key generation. They are security-critical — a bug here could leak plaintext tokens or break multi-token routing.

## Non-Goals

- Testing `oauth/helpers.ts` (`encryptSecret`/`decryptSecret`) — that's a separate concern
- Integration tests with real AES-256-GCM crypto
- Testing the receiver modules (already have 6 tests)
- Modifying any production code

---

## 1. token-crypto.ts Tests

**File:** `server/messenger/token-crypto.test.ts`

**Mock strategy:**

```typescript
vi.mock("../oauth/helpers.ts", () => ({
  encryptSecret: (s: string) => "ENCRYPTED:" + s,
  decryptSecret: (s: string) => {
    if (s.startsWith("ENCRYPTED:")) return s.slice(10);
    throw new Error("decrypt_failed");
  },
}));
```

### Test Cases (~20 tests)

**encryptMessengerToken (internal, tested via public API):**
- Empty/whitespace input → `""`
- Already encrypted (has `__ce_enc_v1__:` prefix) → returned unchanged
- Plaintext token → prefixed + encrypted payload

**decryptMessengerToken (internal, tested via public API):**
- Empty/whitespace input → `""`
- No prefix (plaintext) → returned as-is
- Valid prefix + payload → decrypted
- Valid prefix but empty payload + `"raw"` mode → original token returned
- Valid prefix but empty payload + `"empty"` mode → `""`
- Decrypt failure + `"raw"` mode → original token returned
- Decrypt failure + `"empty"` mode → `""`

**encryptMessengerChannelsForStorage:**
- Non-record input (null, array, string) → returned unchanged
- Channel with `token` field → token encrypted
- Channel with `sessions` array → each session's token encrypted
- Channel without `token` → unchanged
- Non-messenger channel keys → preserved unchanged
- Mixed: some channels with tokens, some without

**decryptMessengerChannelsForClient:**
- Tokens decrypted with `"raw"` error mode
- Decrypt failure → original encrypted token returned (not empty)

**decryptMessengerChannelsForRuntime:**
- Tokens decrypted with `"empty"` error mode
- Decrypt failure → `""` returned (fail-safe)

**decryptMessengerTokenForRuntime:**
- Delegates to decrypt with `"empty"` mode
- Returns `""` on failure

**Roundtrip:**
- `encrypt → decryptForClient` → original plaintext
- `encrypt → decryptForRuntime` → original plaintext

---

## 2. token-hint.ts Tests

**File:** `server/messenger/token-hint.test.ts`

No mocks needed — pure functions using `node:crypto` SHA256.

### Test Cases (~5 tests)

**buildMessengerTokenKey:**
- Empty/non-string token → `""`
- Valid token → 16-character hex string
- Deterministic: same channel + token → same key
- Different channels, same token → different keys
- Different tokens, same channel → different keys

**buildMessengerSourceWithTokenHint:**
- Empty/whitespace key → just channel name (e.g. `"telegram"`)
- Valid key → `"channel#key"` format
- Key is lowercased

---

## Files Changed

| File | Change |
|------|--------|
| `server/messenger/token-crypto.test.ts` | **NEW** — ~20 unit tests |
| `server/messenger/token-hint.test.ts` | **NEW** — ~5 unit tests |

No production code changes.
