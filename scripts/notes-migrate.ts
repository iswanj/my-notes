import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createClient } from "@libsql/client";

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
    await client.execute(statement);
  }
  console.log("Notes migrations applied.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});