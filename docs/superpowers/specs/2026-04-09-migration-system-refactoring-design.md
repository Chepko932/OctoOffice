# Migration-System Refactoring Design

**Date:** 2026-04-09
**Status:** Approved
**Scope:** Replace exception-based schema migrations with versioned, tracked migration system

## Problem

`task-schema-migrations.ts` contains 63 try-catch blocks that silently swallow all errors:

```ts
try { db.exec("ALTER TABLE tasks ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0"); }
catch { /* already exists */ }
```

This pattern catches not only "column already exists" but also disk-full, permission, corruption, and lock errors — all silently. There is no migration versioning; every migration re-runs on every server start.

`observability-schema-migrations.ts` (3 try-catch blocks) and `token-usage-schema.ts` have the same pattern.

## Design

### New Directory Structure

```
server/modules/bootstrap/migrations/
  0000-baseline.ts        # Idempotent baseline covering all existing migrations
  0001-example-future.ts  # Template for future migrations
  registry.ts             # Sorted migration array, duplicate-version validation
  runner.ts               # Migration engine (~120 lines)
```

### schema_migrations Table

```sql
CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at INTEGER DEFAULT (unixepoch()*1000)
);
```

### Migration File Format

Each file exports a single migration object:

```ts
import type { DatabaseSync } from "node:sqlite";

export const migration = {
  version: 1,
  description: "Add hidden column to tasks",
  up(db: DatabaseSync): void {
    db.exec("ALTER TABLE tasks ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  },
};
```

### Registry (`registry.ts`)

- Imports all migration files, exports sorted array
- Validates at import time: no duplicate version numbers, ascending order

### Runner (`runner.ts`)

1. Ensure `schema_migrations` table exists (CREATE IF NOT EXISTS)
2. Read highest applied version from `schema_migrations`
3. For each unapplied migration (ascending):
   a. BEGIN transaction
   b. Call `migration.up(db)`
   c. INSERT into `schema_migrations` (version, description)
   d. COMMIT
4. On error: ROLLBACK current migration, throw — server does not start
5. Log each applied migration: `log.info({ version, description }, "migration applied")`
6. Log fatal on failure: `log.fatal({ version, description, err }, "migration failed — server cannot start")`

### Baseline Strategy (Hybrid)

For existing databases (first run with new system):

1. Runner checks if `schema_migrations` table exists
2. If not — existing DB detected:
   - Creates `schema_migrations` table
   - Inserts version 0 (baseline) with `applied_at = now`
   - Future migrations start at version 1+
3. If yes — reads highest version, runs only newer migrations
4. Fresh databases: `base-schema.ts` creates all tables, then all migrations (including baseline) run normally

**Version 0 (Baseline)** contains PRAGMA-based guards for the entire current schema state — covers all 63 existing migrations idempotently with visible errors instead of try-catch.

### PRAGMA Guards Replace try-catch

For columns:
```ts
const cols = db.prepare("PRAGMA table_info(tasks)").all() as { name: string }[];
if (!cols.some(c => c.name === "hidden")) {
  db.exec("ALTER TABLE tasks ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
}
```

For tables:
```ts
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").all(tableName);
if (tables.length === 0) {
  db.exec("CREATE TABLE ...");
}
```

For indexes:
```ts
const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").all(indexName);
if (indexes.length === 0) {
  db.exec("CREATE INDEX ...");
}
```

### Error Behavior

- Migration fails → ROLLBACK current migration → throw
- Server startup aborts with fatal log
- Previously applied migrations remain intact (each has its own COMMIT)
- No degraded mode — a half-migrated DB must not serve requests

### Changes to Existing Files

| File | Action |
|------|--------|
| `task-schema-migrations.ts` | **Delete** — content moves to `0000-baseline.ts` |
| `observability-schema-migrations.ts` | **Delete** — 3 migrations integrated into baseline |
| `token-usage-schema.ts` | **Delete** — integrated into baseline |
| `base-schema.ts` | **Unchanged** — initial table creation stays |
| `seeds.ts` | **Unchanged** |
| `workflow-pack-seeds.ts` | **Unchanged** |
| `server-main.ts` | **Update** — replace 3 migration calls with single `runMigrations(db)` |

### Call Site in server-main.ts

```ts
// Before:
applyTaskSchemaMigrations(db);
applyObservabilitySchemaMigrations(db);
applyTokenUsageSchemaMigration(db);

// After:
runMigrations(db);
```

## Testing Strategy

- Unit test: runner applies pending migrations in order
- Unit test: runner skips already-applied migrations
- Unit test: runner rolls back and throws on failure
- Unit test: baseline detects existing DB (no `schema_migrations` table) and bootstraps correctly
- Unit test: fresh DB runs all migrations from 0
- Unit test: registry rejects duplicate version numbers
- Unit test: PRAGMA guards correctly detect existing/missing columns, tables, indexes
