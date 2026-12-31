import type { Client, Transaction } from "@libsql/client";

type Queryable = Client | Transaction;

function parentClause(
  column: string,
  parentId: string | null,
): { sql: string; args: Array<string | null> } {
  if (parentId === null) {
    return { sql: `${column} IS NULL`, args: [] };
  }
  return { sql: `${column} = ?`, args: [parentId] };
}

export async function listBranchSiblingNames(
  db: Queryable,
  userGithubId: string,
  parentId: string | null,
): Promise<string[]> {
  const folderParent = parentClause("parent_id", parentId);
  const noteParent = parentClause("folder_id", parentId);
  const folders = await db.execute({
    sql: `SELECT name FROM folders WHERE user_github_id = ? AND ${folderParent.sql}`,
    args: [userGithubId, ...folderParent.args],
  });
  const notes = await db.execute({
    sql: `SELECT title FROM notes WHERE user_github_id = ? AND ${noteParent.sql}`,
    args: [userGithubId, ...noteParent.args],
  });
  return [
    ...folders.rows.map((row) => String((row as Record<string, unknown>).name)),
    ...notes.rows.map((row) => String((row as Record<string, unknown>).title)),
  ];
}

export async function branchNameTaken(
  db: Queryable,
  userGithubId: string,
  parentId: string | null,
  name: string,
  exclude?: { kind: "folder" | "note"; id: string },
): Promise<boolean> {
  const siblings = await listBranchSiblingNames(db, userGithubId, parentId);
  const needle = name.trim().toLowerCase();
  if (!exclude) {
    return siblings.some((sibling) => sibling.trim().toLowerCase() === needle);
  }

  const folderParent = parentClause("parent_id", parentId);
  const noteParent = parentClause("folder_id", parentId);
  const folders = await db.execute({
    sql: `SELECT id, name FROM folders WHERE user_github_id = ? AND ${folderParent.sql}`,
    args: [userGithubId, ...folderParent.args],
  });
  const notes = await db.execute({
    sql: `SELECT id, title FROM notes WHERE user_github_id = ? AND ${noteParent.sql}`,
    args: [userGithubId, ...noteParent.args],
  });

  for (const row of folders.rows) {
    const folder = row as Record<string, unknown>;
    if (exclude.kind === "folder" && String(folder.id) === exclude.id) {
      continue;
    }
    if (String(folder.name).trim().toLowerCase() === needle) {
      return true;
    }
  }
  for (const row of notes.rows) {
    const note = row as Record<string, unknown>;
    if (exclude.kind === "note" && String(note.id) === exclude.id) {
      continue;
    }
    if (String(note.title).trim().toLowerCase() === needle) {
      return true;
    }
  }
  return false;
}

export async function folderOwnedByUser(
  db: Queryable,
  userGithubId: string,
  folderId: string,
): Promise<boolean> {
  const result = await db.execute({
    sql: `SELECT id FROM folders WHERE id = ? AND user_github_id = ?`,
    args: [folderId, userGithubId],
  });
  return result.rows.length > 0;
}
