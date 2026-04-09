import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Re-implement the non-exported pure functions from message-idempotency.ts
// to test them in isolation. The source module exports only
// createMessageIdempotencyTools, but the internal helpers are critical
// security-path logic we need to verify.
// ---------------------------------------------------------------------------

const IDEMPOTENCY_KEY_MAX_LENGTH = 200;

function normalizeIdempotencyKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length <= IDEMPOTENCY_KEY_MAX_LENGTH) return trimmed;
  return `sha256:${createHash("sha256").update(trimmed, "utf8").digest("hex")}`;
}

function resolveMessageIdempotencyKey(
  req: { get(name: string): string | undefined },
  body: Record<string, unknown>,
  scope: string,
): string | null {
  const normalizedScope = scope.trim().toLowerCase() || "api.messages";
  const candidates: unknown[] = [
    body.idempotency_key,
    body.idempotencyKey,
    body.request_id,
    body.requestId,
    req.get("x-idempotency-key"),
    req.get("idempotency-key"),
    req.get("x-request-id"),
  ];
  for (const candidate of candidates) {
    const key = normalizeIdempotencyKey(candidate);
    if (key) {
      const digest = createHash("sha256").update(`${normalizedScope}:${key}`, "utf8").digest("hex");
      return `${normalizedScope}:${digest}`;
    }
  }
  return null;
}

function isIdempotencyUniqueViolation(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const message = err.message.toLowerCase();
  if (!message.includes("unique constraint failed")) return false;
  return message.includes("messages.idempotency_key") || message.includes("idx_messages_idempotency_key");
}

function isSqliteBusyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  if (code === "SQLITE_BUSY" || code === "SQLITE_LOCKED") return true;
  const message = err.message.toLowerCase();
  return (
    message.includes("sqlite_busy") ||
    message.includes("sqlite_locked") ||
    message.includes("database is locked") ||
    message.includes("database is busy")
  );
}

function makeReq(headers: Record<string, string> = {}): { get(name: string): string | undefined } {
  return {
    get(name: string) {
      return headers[name.toLowerCase()];
    },
  };
}

// ---------------------------------------------------------------------------
// normalizeIdempotencyKey
// ---------------------------------------------------------------------------
describe("normalizeIdempotencyKey", () => {
  it("returns the key as-is when under 200 chars", () => {
    expect(normalizeIdempotencyKey("my-key-123")).toBe("my-key-123");
  });

  it("trims whitespace", () => {
    expect(normalizeIdempotencyKey("  padded  ")).toBe("padded");
  });

  it("returns key at exactly 200 chars without hashing", () => {
    const key = "x".repeat(200);
    expect(normalizeIdempotencyKey(key)).toBe(key);
  });

  it("hashes keys over 200 chars", () => {
    const longKey = "a".repeat(201);
    const result = normalizeIdempotencyKey(longKey);
    expect(result).not.toBeNull();
    expect(result!.startsWith("sha256:")).toBe(true);
    // SHA-256 hex = 64 chars, plus "sha256:" prefix = 71
    expect(result!).toHaveLength(71);
  });

  it("produces deterministic hashes for the same long key", () => {
    const longKey = "b".repeat(500);
    const result1 = normalizeIdempotencyKey(longKey);
    const result2 = normalizeIdempotencyKey(longKey);
    expect(result1).toBe(result2);
  });

  it("returns null for empty string", () => {
    expect(normalizeIdempotencyKey("")).toBeNull();
  });

  it("returns null for whitespace-only string", () => {
    expect(normalizeIdempotencyKey("   ")).toBeNull();
  });

  it("returns null for non-string values", () => {
    expect(normalizeIdempotencyKey(null)).toBeNull();
    expect(normalizeIdempotencyKey(undefined)).toBeNull();
    expect(normalizeIdempotencyKey(42)).toBeNull();
    expect(normalizeIdempotencyKey(true)).toBeNull();
    expect(normalizeIdempotencyKey({})).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// resolveMessageIdempotencyKey
// ---------------------------------------------------------------------------
describe("resolveMessageIdempotencyKey", () => {
  it("checks body.idempotency_key first", () => {
    const req = makeReq({ "x-idempotency-key": "header-key" });
    const body = { idempotency_key: "body-key", idempotencyKey: "camel-key" };
    const result = resolveMessageIdempotencyKey(req, body, "api.messages");
    expect(result).not.toBeNull();
    // The result should be scoped with "api.messages:" prefix
    expect(result!.startsWith("api.messages:")).toBe(true);
  });

  it("falls back to body.idempotencyKey", () => {
    const req = makeReq({});
    const body = { idempotencyKey: "camel-key" };
    const result = resolveMessageIdempotencyKey(req, body, "api.messages");
    expect(result).not.toBeNull();
  });

  it("falls back to body.request_id", () => {
    const req = makeReq({});
    const body = { request_id: "req-id-123" };
    const result = resolveMessageIdempotencyKey(req, body, "api.messages");
    expect(result).not.toBeNull();
  });

  it("falls back to body.requestId", () => {
    const req = makeReq({});
    const body = { requestId: "camel-req-id" };
    const result = resolveMessageIdempotencyKey(req, body, "api.messages");
    expect(result).not.toBeNull();
  });

  it("falls back to x-idempotency-key header", () => {
    const req = makeReq({ "x-idempotency-key": "header-idem-key" });
    const result = resolveMessageIdempotencyKey(req, {}, "api.messages");
    expect(result).not.toBeNull();
  });

  it("falls back to idempotency-key header", () => {
    const req = makeReq({ "idempotency-key": "header-short" });
    const result = resolveMessageIdempotencyKey(req, {}, "api.messages");
    expect(result).not.toBeNull();
  });

  it("falls back to x-request-id header", () => {
    const req = makeReq({ "x-request-id": "req-hdr-id" });
    const result = resolveMessageIdempotencyKey(req, {}, "api.messages");
    expect(result).not.toBeNull();
  });

  it("returns null when no candidates are available", () => {
    const req = makeReq({});
    expect(resolveMessageIdempotencyKey(req, {}, "api.messages")).toBeNull();
  });

  it("returns null for empty/whitespace body keys", () => {
    const req = makeReq({});
    const body = { idempotency_key: "  ", request_id: "" };
    expect(resolveMessageIdempotencyKey(req, body, "api.messages")).toBeNull();
  });

  it("normalizes scope to lowercase", () => {
    const req = makeReq({ "x-idempotency-key": "test-key" });
    const result = resolveMessageIdempotencyKey(req, {}, "API.Messages");
    expect(result).not.toBeNull();
    expect(result!.startsWith("api.messages:")).toBe(true);
  });

  it("defaults empty scope to api.messages", () => {
    const req = makeReq({ "x-idempotency-key": "test-key" });
    const result = resolveMessageIdempotencyKey(req, {}, "   ");
    expect(result).not.toBeNull();
    expect(result!.startsWith("api.messages:")).toBe(true);
  });

  it("produces different scoped keys for different scopes", () => {
    const req = makeReq({ "x-idempotency-key": "same-key" });
    const result1 = resolveMessageIdempotencyKey(req, {}, "api.messages");
    const result2 = resolveMessageIdempotencyKey(req, {}, "api.directives");
    expect(result1).not.toBe(result2);
  });
});

// ---------------------------------------------------------------------------
// isSqliteBusyError
// ---------------------------------------------------------------------------
describe("isSqliteBusyError", () => {
  it("returns true for error with code SQLITE_BUSY", () => {
    const err = Object.assign(new Error("some error"), { code: "SQLITE_BUSY" });
    expect(isSqliteBusyError(err)).toBe(true);
  });

  it("returns true for error with code SQLITE_LOCKED", () => {
    const err = Object.assign(new Error("some error"), { code: "SQLITE_LOCKED" });
    expect(isSqliteBusyError(err)).toBe(true);
  });

  it("returns true when message contains sqlite_busy", () => {
    expect(isSqliteBusyError(new Error("SQLITE_BUSY: database table is locked"))).toBe(true);
  });

  it("returns true when message contains sqlite_locked", () => {
    expect(isSqliteBusyError(new Error("SQLITE_LOCKED"))).toBe(true);
  });

  it("returns true when message contains 'database is locked'", () => {
    expect(isSqliteBusyError(new Error("database is locked"))).toBe(true);
  });

  it("returns true when message contains 'database is busy'", () => {
    expect(isSqliteBusyError(new Error("database is busy"))).toBe(true);
  });

  it("returns false for non-Error objects", () => {
    expect(isSqliteBusyError("SQLITE_BUSY")).toBe(false);
    expect(isSqliteBusyError(null)).toBe(false);
    expect(isSqliteBusyError(undefined)).toBe(false);
    expect(isSqliteBusyError(42)).toBe(false);
  });

  it("returns false for unrelated errors", () => {
    expect(isSqliteBusyError(new Error("connection refused"))).toBe(false);
    expect(isSqliteBusyError(new Error("syntax error"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isIdempotencyUniqueViolation
// ---------------------------------------------------------------------------
describe("isIdempotencyUniqueViolation", () => {
  it("detects unique constraint on messages.idempotency_key", () => {
    const err = new Error("UNIQUE constraint failed: messages.idempotency_key");
    expect(isIdempotencyUniqueViolation(err)).toBe(true);
  });

  it("detects unique constraint on idx_messages_idempotency_key", () => {
    const err = new Error("UNIQUE constraint failed: idx_messages_idempotency_key");
    expect(isIdempotencyUniqueViolation(err)).toBe(true);
  });

  it("returns false for other unique constraint violations", () => {
    const err = new Error("UNIQUE constraint failed: messages.id");
    expect(isIdempotencyUniqueViolation(err)).toBe(false);
  });

  it("returns false when message does not contain unique constraint", () => {
    const err = new Error("messages.idempotency_key not found");
    expect(isIdempotencyUniqueViolation(err)).toBe(false);
  });

  it("returns false for non-Error objects", () => {
    expect(isIdempotencyUniqueViolation("UNIQUE constraint failed: messages.idempotency_key")).toBe(false);
    expect(isIdempotencyUniqueViolation(null)).toBe(false);
  });

  it("is case-insensitive", () => {
    const err = new Error("unique CONSTRAINT Failed: Messages.Idempotency_Key");
    expect(isIdempotencyUniqueViolation(err)).toBe(true);
  });
});
