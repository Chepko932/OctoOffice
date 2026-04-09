import { describe, expect, it } from "vitest";
import { validateMigrations } from "../../../modules/bootstrap/migrations/registry.ts";
import type { Migration } from "../../../modules/bootstrap/migrations/migration-types.ts";

describe("validateMigrations", () => {
  it("accepts valid sorted migrations", () => {
    const migrations: Migration[] = [
      { version: 0, description: "baseline", up: () => {} },
      { version: 1, description: "first", up: () => {} },
      { version: 2, description: "second", up: () => {} },
    ];
    expect(() => validateMigrations(migrations)).not.toThrow();
  });

  it("rejects duplicate version numbers", () => {
    const migrations: Migration[] = [
      { version: 0, description: "baseline", up: () => {} },
      { version: 1, description: "first", up: () => {} },
      { version: 1, description: "duplicate", up: () => {} },
    ];
    expect(() => validateMigrations(migrations)).toThrow("Duplicate migration version: 1");
  });

  it("rejects non-ascending versions", () => {
    const migrations: Migration[] = [
      { version: 0, description: "baseline", up: () => {} },
      { version: 2, description: "second", up: () => {} },
      { version: 1, description: "first", up: () => {} },
    ];
    expect(() => validateMigrations(migrations)).toThrow("not in ascending order");
  });

  it("accepts empty list", () => {
    expect(() => validateMigrations([])).not.toThrow();
  });
});
