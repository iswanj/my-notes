import type { Client } from "@libsql/client";

import { getNextUntitledName } from "../untitled-name";

export type BackfillNoteRow = {
  id: string;
  titleDerived: string;
};

export function assignTreeTitlesForBranch(
  notes: BackfillNoteRow[],
): Array<{ id: string; title: string }> {
  const assigned: string[] = [];
  const result: Array<{ id: string; title: string }> = [];

  for (const note of notes) {
    const trimmed = note.titleDerived.trim().toLowerCase();
    const base =
      trimmed.length === 0 || trimmed === "untitled" ? "untitled" : trimmed;
    const collides = assigned.some(
      (existing) => existing.trim().toLowerCase() === base,
    );
    const title = collides ? getNextUntitledName(assigned) : base;
    assigned.push(title);
    result.push({ id: note.id, title });
  }

  return result;
}

export async function backfillNoteTitlesForTree(db: Client): Promise<void> {
  const groups = await db.execute(
    `SELECT DISTINCT user_github_id, folder_id FROM notes`,
  );

  for (const group of groups.rows) {
    const row = group as Record<string, unknown>;
    const userGithubId = String(row.user_github_id);
    const folderId =
      row.folder_id === null || row.folder_id === undefined
        ? null
        : String(row.folder_id);

    const notesResult = folderId
      ? await db.execute({
          sql: `SELECT id, title_derived FROM notes
                WHERE user_github_id = ? AND folder_id = ?
                ORDER BY updated_at ASC, id ASC`,
          args: [userGithubId, folderId],
        })
      : await db.execute({
          sql: `SELECT id, title_derived FROM notes
                WHERE user_github_id = ? AND folder_id IS NULL
                ORDER BY updated_at ASC, id ASC`,
          args: [userGithubId],
        });

    const assigned = assignTreeTitlesForBranch(
      notesResult.rows.map((noteRow) => {
        const note = noteRow as Record<string, unknown>;
        return {
          id: String(note.id),
          titleDerived: String(note.title_derived ?? ""),
        };
      }),
    );

    for (const item of assigned) {
      await db.execute({
        sql: `UPDATE notes SET title = ? WHERE id = ?`,
        args: [item.title, item.id],
      });
    }
  }
}
