import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient } from "@libsql/client";

import { migrateNotesDatabase } from "../src/lib/notes/migrate";

function ensureLocalDatabaseDir(url: string) {
  if (!url.startsWith("file:")) {
    return;
  }
  const path = url.replace(/^file:/, "");
  mkdirSync(dirname(path), { recursive: true });
}

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    console.error("TURSO_DATABASE_URL is required");
    process.exit(1);
  }
  ensureLocalDatabaseDir(url);
  const authToken = process.env.TURSO_AUTH_TOKEN;
  const client = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  });
  await migrateNotesDatabase(client);
  console.log("Notes migrations applied.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
