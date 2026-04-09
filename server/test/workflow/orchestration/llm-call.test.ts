import { describe, it, expect, vi } from "vitest";

// Mock logger before importing code under test.
vi.mock("../../../observability/logger.ts", () => ({
  logger: {
    child: () => ({
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      trace: vi.fn(),
      fatal: vi.fn(),
      child: vi.fn().mockReturnThis(),
    }),
  },
}));

import { getFirstEnabledProvider, resolveModel } from "../../../modules/workflow/orchestration/llm-call.ts";
import type { ApiProviderRow } from "../../../modules/workflow/orchestration/llm-call.ts";

// ---------------------------------------------------------------------------
// Helpers — minimal DatabaseSync stub
// ---------------------------------------------------------------------------

function makeFakeDb(rows: ApiProviderRow[]) {
  return {
    prepare: (_sql: string) => ({
      get: () => rows[0] as ApiProviderRow | undefined,
      all: () => rows,
    }),
  };
}

// ---------------------------------------------------------------------------
// getFirstEnabledProvider
// ---------------------------------------------------------------------------

describe("getFirstEnabledProvider", () => {
  it("returns null when no providers exist", () => {
    const db = {
      prepare: () => ({ get: () => undefined }),
    };
    expect(getFirstEnabledProvider(db as any)).toBeNull();
  });

  it("returns the first enabled provider", () => {
    const provider: ApiProviderRow = {
      id: "p1",
      name: "TestProvider",
      type: "openai",
      base_url: "https://api.openai.com",
      api_key_enc: null,
      models_cache: null,
      enabled: 1,
    };
    const db = makeFakeDb([provider]);
    expect(getFirstEnabledProvider(db as any)).toEqual(provider);
  });
});

// ---------------------------------------------------------------------------
// resolveModel
// ---------------------------------------------------------------------------

describe("resolveModel", () => {
  const baseProvider: ApiProviderRow = {
    id: "p1",
    name: "Test",
    type: "openai",
    base_url: "https://api.openai.com",
    api_key_enc: null,
    models_cache: null,
    enabled: 1,
  };

  it("returns settingModel when provided", () => {
    expect(resolveModel(baseProvider, "claude-3-opus")).toBe("claude-3-opus");
  });

  it("falls back to first model in models_cache", () => {
    const provider = { ...baseProvider, models_cache: JSON.stringify(["gpt-4", "gpt-3.5-turbo"]) };
    expect(resolveModel(provider, "")).toBe("gpt-4");
  });

  it("falls back to gpt-4o-mini when models_cache is empty array", () => {
    const provider = { ...baseProvider, models_cache: "[]" };
    expect(resolveModel(provider, "")).toBe("gpt-4o-mini");
  });

  it("falls back to gpt-4o-mini when models_cache is null", () => {
    expect(resolveModel(baseProvider, "")).toBe("gpt-4o-mini");
  });

  it("falls back to gpt-4o-mini when models_cache is invalid JSON", () => {
    const provider = { ...baseProvider, models_cache: "not-json" };
    expect(resolveModel(provider, "")).toBe("gpt-4o-mini");
  });
});
