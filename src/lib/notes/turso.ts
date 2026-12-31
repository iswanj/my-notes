import "server-only";

import { createClient, type Client } from "@libsql/client";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { assertEncryptionConfigured } from "./crypto";

let client: Client | null = null;
let migrated = false;

function getDatabaseUrl(): string {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TURSO_DATABASE_URL is not configured. See .env.example and docs/specs/14-blocknote-turso-editor.md",
    );
  }
  return url;
}

async function runMigrations(db: Client): Promise<void> {
  const sqlPath = join(
    process.cwd(),
    "src/lib/notes/migrations/001_initial.sql",
  );
  const ddl = readFileSync(sqlPath, "utf8");
  const statements = ddl
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const statement of statements) {
    await db.execute(statement);
  }
}

export async function getTursoClient(): Promise<Client> {
  assertEncryptionConfigured();
  if (!client) {
    const url = getDatabaseUrl();
    if (url.startsWith("file:")) {
      mkdirSync(dirname(url.replace(/^file:/, "")), { recursive: true });
    }
    const authToken = process.env.TURSO_AUTH_TOKEN;
    client = createClient({
      url,
      ...(authToken ? { authToken } : {}),
    });
  }
  if (!migrated) {
    await runMigrations(client);
    migrated = true;
  }
  return client;
}