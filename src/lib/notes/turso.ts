import "server-only";

import { createClient, type Client } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { assertEncryptionConfigured } from "./crypto";
import { enableForeignKeys, migrateNotesDatabase } from "./migrate";

let client: Client | null = null;
let migrated = false;
let migratePromise: Promise<void> | null = null;

function getDatabaseUrl(): string {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TURSO_DATABASE_URL is not configured. See .env.example and docs/specs/14-blocknote-turso-editor.md",
    );
  }
  return url;
}

async function migrateOnce(db: Client): Promise<void> {
  if (migrated) {
    return;
  }
  if (!migratePromise) {
    migratePromise = migrateNotesDatabase(db)
      .then(() => {
        migrated = true;
      })
      .catch((error) => {
        migratePromise = null;
        throw error;
      });
  }
  await migratePromise;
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
    await enableForeignKeys(client);
  }
  await migrateOnce(client);
  return client;
}

export function resetTursoClientForTests(): void {
  client?.close();
  client = null;
  migrated = false;
  migratePromise = null;
}
