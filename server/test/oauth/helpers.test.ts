import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { assertOAuthEncryptionReady, getEncryptionSecretStatus } from "../../oauth/helpers.ts";

describe("getEncryptionSecretStatus", () => {
  const originalOAuth = process.env.OAUTH_ENCRYPTION_SECRET;
  const originalSession = process.env.SESSION_SECRET;

  beforeEach(() => {
    delete process.env.OAUTH_ENCRYPTION_SECRET;
    delete process.env.SESSION_SECRET;
  });

  afterEach(() => {
    if (originalOAuth === undefined) delete process.env.OAUTH_ENCRYPTION_SECRET;
    else process.env.OAUTH_ENCRYPTION_SECRET = originalOAuth;
    if (originalSession === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSession;
  });

  it("returns status=ok when OAUTH_ENCRYPTION_SECRET is set to a real value", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "a".repeat(32);
    expect(getEncryptionSecretStatus()).toEqual({ status: "ok", source: "OAUTH_ENCRYPTION_SECRET" });
  });

  it("returns status=missing when neither env var is set", () => {
    expect(getEncryptionSecretStatus()).toEqual({ status: "missing", source: "none" });
  });

  it("returns status=placeholder when OAUTH_ENCRYPTION_SECRET is __CHANGE_ME__", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "__CHANGE_ME__";
    expect(getEncryptionSecretStatus()).toEqual({ status: "placeholder", source: "OAUTH_ENCRYPTION_SECRET" });
  });

  it("returns status=fallback when only legacy SESSION_SECRET is set", () => {
    process.env.SESSION_SECRET = "a".repeat(32);
    expect(getEncryptionSecretStatus()).toEqual({ status: "fallback", source: "SESSION_SECRET" });
  });

  it("returns status=placeholder when SESSION_SECRET is __CHANGE_ME__ and OAUTH_ENCRYPTION_SECRET is unset", () => {
    process.env.SESSION_SECRET = "__CHANGE_ME__";
    expect(getEncryptionSecretStatus()).toEqual({ status: "placeholder", source: "SESSION_SECRET" });
  });

  it("prefers OAUTH_ENCRYPTION_SECRET when both are set", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "a".repeat(32);
    process.env.SESSION_SECRET = "b".repeat(32);
    expect(getEncryptionSecretStatus()).toEqual({ status: "ok", source: "OAUTH_ENCRYPTION_SECRET" });
  });
});

describe("assertOAuthEncryptionReady", () => {
  const originalOAuth = process.env.OAUTH_ENCRYPTION_SECRET;
  const originalSession = process.env.SESSION_SECRET;

  beforeEach(() => {
    delete process.env.OAUTH_ENCRYPTION_SECRET;
    delete process.env.SESSION_SECRET;
  });

  afterEach(() => {
    if (originalOAuth === undefined) delete process.env.OAUTH_ENCRYPTION_SECRET;
    else process.env.OAUTH_ENCRYPTION_SECRET = originalOAuth;
    if (originalSession === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSession;
  });

  it("returns no warnings when status is ok", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "a".repeat(32);
    const result = assertOAuthEncryptionReady({ countOAuthCredentials: () => 0 });
    expect(result.warnings).toEqual([]);
  });

  it("returns a warning when secret is missing and DB has no credentials", () => {
    const result = assertOAuthEncryptionReady({ countOAuthCredentials: () => 0 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/OAUTH_ENCRYPTION_SECRET is missing/);
  });

  it("returns a warning when secret is placeholder and DB has no credentials", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "__CHANGE_ME__";
    const result = assertOAuthEncryptionReady({ countOAuthCredentials: () => 0 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/OAUTH_ENCRYPTION_SECRET is placeholder/);
  });

  it("throws when secret is missing and DB contains existing credentials", () => {
    expect(() => assertOAuthEncryptionReady({ countOAuthCredentials: () => 2 })).toThrow(
      /missing.*2 encrypted OAuth credential/,
    );
  });

  it("throws when secret is placeholder and DB contains existing credentials", () => {
    process.env.OAUTH_ENCRYPTION_SECRET = "__CHANGE_ME__";
    expect(() => assertOAuthEncryptionReady({ countOAuthCredentials: () => 1 })).toThrow(
      /placeholder.*1 encrypted OAuth credential/,
    );
  });

  it("warns about fallback when only SESSION_SECRET is set (never throws)", () => {
    process.env.SESSION_SECRET = "a".repeat(32);
    const result = assertOAuthEncryptionReady({ countOAuthCredentials: () => 5 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/falling back to legacy SESSION_SECRET/);
  });

  it("tolerates countOAuthCredentials() throwing (treats as 0)", () => {
    const result = assertOAuthEncryptionReady({
      countOAuthCredentials: () => {
        throw new Error("db unavailable");
      },
    });
    expect(result.warnings).toHaveLength(1);
    // No throw — defensive DB read should not block startup warning path
  });
});
