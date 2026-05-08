import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock node:dns BEFORE importing the module under test so the helper
// picks up the stub. We use vi.hoisted so the mock factory can reference it.
const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));

vi.mock("node:dns", () => {
  return {
    default: { promises: { lookup: lookupMock } },
    promises: { lookup: lookupMock },
  };
});

// Importing after vi.mock so the module sees the mocked dns.
import { assertSsrfSafeUrl, SsrfBlockedError, isBlockedSsrfTarget } from "../../security/ssrf.ts";

describe("assertSsrfSafeUrl (DNS rebinding guard)", () => {
  beforeEach(() => {
    lookupMock.mockReset();
  });

  it("passes when public hostname resolves to a public IP", async () => {
    lookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    await expect(assertSsrfSafeUrl("https://api.openai.com/v1/models")).resolves.toBeUndefined();
    expect(lookupMock).toHaveBeenCalledWith("api.openai.com", { all: true });
  });

  it("throws SsrfBlockedError when hostname resolves to loopback", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertSsrfSafeUrl("https://evil.example.com/x")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("throws when hostname resolves to cloud metadata (169.254.169.254)", async () => {
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    await expect(assertSsrfSafeUrl("https://rebind.example.com/")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("throws when ANY of multiple resolved IPs is private", async () => {
    lookupMock.mockResolvedValue([
      { address: "8.8.8.8", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    await expect(assertSsrfSafeUrl("https://multi.example.com/")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("throws when resolved IP is IPv6 loopback (::1)", async () => {
    lookupMock.mockResolvedValue([{ address: "::1", family: 6 }]);
    await expect(assertSsrfSafeUrl("https://v6.example.com/")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("does NOT call dns.lookup for direct IPv4 literal in URL", async () => {
    await expect(assertSsrfSafeUrl("https://8.8.8.8/")).resolves.toBeUndefined();
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("blocks direct private IPv4 literal without dns.lookup", async () => {
    await expect(assertSsrfSafeUrl("https://10.0.0.1/")).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("blocks direct cloud-metadata IPv4 literal without dns.lookup", async () => {
    await expect(assertSsrfSafeUrl("http://169.254.169.254/latest/meta-data/")).rejects.toBeInstanceOf(
      SsrfBlockedError,
    );
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("respects allowLocal: true and only blocks cloud metadata after resolution", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertSsrfSafeUrl("https://localhost-alias.example/", { allowLocal: true })).resolves.toBeUndefined();
  });

  it("with allowLocal: true still blocks resolution to cloud metadata IP", async () => {
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    await expect(assertSsrfSafeUrl("https://rebind.example/", { allowLocal: true })).rejects.toBeInstanceOf(
      SsrfBlockedError,
    );
  });

  it("treats DNS lookup failure as blocked", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    await expect(assertSsrfSafeUrl("https://nonexistent.example/")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("rejects unparseable URLs", async () => {
    await expect(assertSsrfSafeUrl("not-a-url")).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(lookupMock).not.toHaveBeenCalled();
  });
});

describe("isBlockedSsrfTarget (regression — URL with bare IP literals)", () => {
  it("still blocks loopback IPv4 URL", () => {
    expect(isBlockedSsrfTarget("http://127.0.0.1/")).toBe(true);
  });

  it("still allows public IPv4 URL", () => {
    expect(isBlockedSsrfTarget("http://8.8.8.8/")).toBe(false);
  });
});
