import type { Client } from "@libsql/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { backfillNoteTitlesForTree } from "./migrations/backfill-note-titles";

function readSql(filename: string): string {
  return readFileSync(
    join(process.cwd(), "src/lib/notes/migrations", filename),
    "utf8",
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function isDuplicateSchemaError(error: unknown): boolean {
  const message = errorMessage(error);
  return (
    /duplicate column name/i.test(message) ||
    /already exists/i.test(message)
  );
}

async function executeSqlScript(db: Client, sql: string): Promise<void> {
  const statements = sql
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  for (const statement of statements) {
    await db.execute(statement);
  }
}

async function columnExists(
  db: Client,
  table: string,
  column: string,
): Promise<boolean> {
  const result = await db.execute(`PRAGMA table_info(${table})`);
  return result.rows.some(
    (row) => String((row as Record<string, unknown>).name) === column,
  );
}

async function addColumnIfMissing(
  db: Client,
  table: string,
  column: string,
  ddl: string,
): Promise<void> {
  if (await columnExists(db, table, column)) {
    return;
  }
  try {
    await db.execute(ddl);
  } catch (error) {
    if (isDuplicateSchemaError(error) && (await columnExists(db, table, column))) {
      return;
    }
    throw error;
  }
}

async function migrationApplied(db: Client, id: string): Promise<boolean> {
  try {
    const result = await db.execute({
      sql: `SELECT id FROM schema_migrations WHERE id = ?`,
      args: [id],
    });
    return result.rows.length > 0;
  } catch (error) {
    if (/no such table/i.test(errorMessage(error))) {
      return false;
    }
    throw error;
  }
}

async function recordMigration(db: Client, id: string): Promise<void> {
  await db.execute({
    sql: `INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)`,
    args: [id, new Date().toISOString()],
  });
}

export async function enableForeignKeys(db: Client): Promise<void> {
  await db.execute("PRAGMA foreign_keys = ON");
}

export async function migrateNotesDatabase(db: Client): Promise<void> {
  await enableForeignKeys(db);
  await executeSqlScript(db, readSql("001_initial.sql"));
  await db.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  if (!(await migrationApplied(db, "002_tree_phase_a"))) {
    await executeSqlScript(db, readSql("002_tree.sql"));
    await addColumnIfMissing(
      db,
      "notes",
      "folder_id",
      `ALTER TABLE notes ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE`,
    );
    await addColumnIfMissing(
      db,
      "notes",
      "title",
      `ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT 'untitled'`,
    );
    await db.execute(
      `CREATE INDEX IF NOT EXISTS notes_user_folder ON notes(user_github_id, folder_id)`,
    );
    await recordMigration(db, "002_tree_phase_a");
  }

  if (!(await migrationApplied(db, "002_tree_phase_b"))) {
    await backfillNoteTitlesForTree(db);
    await recordMigration(db, "002_tree_phase_b");
  }

  if (!(await migrationApplied(db, "002_tree_phase_c"))) {
    try {
      await executeSqlScript(db, readSql("002_tree_unique.sql"));
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
    await recordMigration(db, "002_tree_phase_c");
  }

  if (!(await migrationApplied(db, "003_content_revision"))) {
    await addColumnIfMissing(
      db,
      "notes",
      "content_revision",
      `ALTER TABLE notes ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 0`,
    );
    await recordMigration(db, "003_content_revision");
  }
}
