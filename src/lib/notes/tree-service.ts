import "server-only";

import { getTursoClient } from "./turso";
import type { TreeFolder, TreeNote, TreePayload } from "./tree-types";
import { treeDisplayTitle } from "./tree-types";

export async function listTreeForUser(
  userGithubId: string,
): Promise<TreePayload> {
  const db = await getTursoClient();
  const foldersResult = await db.execute({
    sql: `SELECT id, parent_id, name, sort_order, updated_at
          FROM folders WHERE user_github_id = ?
          ORDER BY sort_order ASC, name ASC`,
    args: [userGithubId],
  });
  const notesResult = await db.execute({
    sql: `SELECT id, folder_id, title, snippet_derived, updated_at
          FROM notes WHERE user_github_id = ?
          ORDER BY updated_at DESC`,
    args: [userGithubId],
  });

  const folders: TreeFolder[] = foldersResult.rows.map((row) => {
    const folder = row as Record<string, unknown>;
    return {
      id: String(folder.id),
      parentId:
        folder.parent_id === null || folder.parent_id === undefined
          ? null
          : String(folder.parent_id),
      name: treeDisplayTitle(String(folder.name ?? "")),
      sortOrder: Number(folder.sort_order ?? 0),
      updatedAt: String(folder.updated_at),
    };
  });

  const notes: TreeNote[] = notesResult.rows.map((row) => {
    const note = row as Record<string, unknown>;
    return {
      id: String(note.id),
      folderId:
        note.folder_id === null || note.folder_id === undefined
          ? null
          : String(note.folder_id),
      title: treeDisplayTitle(String(note.title ?? "")),
      snippet: String(note.snippet_derived ?? ""),
      updatedAt: String(note.updated_at),
    };
  });

  return { folders, notes };
}
