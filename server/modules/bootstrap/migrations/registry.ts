import type { Migration } from "./migration-types.ts";
import { migration as baseline } from "./0000-baseline.ts";

// Import future migrations here:
// import { migration as m0001 } from "./0001-example.ts";

export function validateMigrations(migrations: Migration[]): void {
  const seen = new Set<number>();
  let prev = -Infinity;
  for (const m of migrations) {
    if (seen.has(m.version)) {
      throw new Error(`Duplicate migration version: ${m.version}`);
    }
    if (m.version < prev) {
      throw new Error(`Migration versions not in ascending order: ${m.version} after ${prev}`);
    }
    seen.add(m.version);
    prev = m.version;
  }
}

const allMigrations: Migration[] = [baseline];

validateMigrations(allMigrations);

export { allMigrations };
