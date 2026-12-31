import "server-only";

import { cleanupNoteImagesForUser } from "./notes-service";
import { normalizeRenameName } from "./rename-name";
import { isRetryableWriteError, isUniqueConstraintError } from "./sql-errors";
import {
  branchNameTaken,
  folderOwnedByUser,
  listBranchSiblingNames,
} from "./tree-siblings";
import type { ActionResult, TreeFolder } from "./tree-types";
import { getTursoClient } from "./turso";
import { getNextUntitledName } from "./untitled-name";

const CREATE_RETRY_LIMIT = 8;

function rowToFolder(row: Record<string, unknown>): TreeFolder {
  return {
    id: String(row.id),
    parentId:
      row.parent_id === null || row.parent_id === undefined
        ? null
        : String(row.parent_id),
    name: String(row.name),
    sortOrder: Number(row.sort_order ?? 0),
    updatedAt: String(row.updated_at),
  };
}

export async function createFolderForUser(
  userGithubId: string,
  parentId: string | null,
): Promise<ActionResult<TreeFolder>> {
  const db = await getTursoClient();
  if (parentId && !(await folderOwnedByUser(db, userGithubId, parentId))) {
    return { ok: false, code: "NOT_FOUND", message: "Parent folder not found." };
  }

  for (let attempt = 0; attempt < CREATE_RETRY_LIMIT; attempt += 1) {
    let tx: Awaited<ReturnType<typeof db.transaction>> | null = null;
    try {
      tx = await db.transaction("write");
      await tx.execute("PRAGMA foreign_keys = ON");
      const siblings = await listBranchSiblingNames(tx, userGithubId, parentId);
      const name = getNextUntitledName(siblings);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const sortResult = await tx.execute({
        sql:
          parentId === null
            ? `SELECT COUNT(*) AS count FROM folders
               WHERE user_github_id = ? AND parent_id IS NULL`
            : `SELECT COUNT(*) AS count FROM folders
               WHERE user_github_id = ? AND parent_id = ?`,
        args: parentId === null ? [userGithubId] : [userGithubId, parentId],
      });
      const sortOrder = Number(
        (sortResult.rows[0] as Record<string, unknown> | undefined)?.count ?? 0,
      );
      await tx.execute({
        sql: `INSERT INTO folders (
                id, user_github_id, parent_id, name, sort_order, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [id, userGithubId, parentId, name, sortOrder, now, now],
      });
      const duplicate = await tx.execute({
        sql:
          parentId === null
            ? `SELECT id FROM folders
               WHERE user_github_id = ? AND parent_id IS NULL AND lower(name) = lower(?)`
            : `SELECT id FROM folders
               WHERE user_github_id = ? AND parent_id = ? AND lower(name) = lower(?)`,
        args:
          parentId === null
            ? [userGithubId, name]
            : [userGithubId, parentId, name],
      });
      if (duplicate.rows.length > 1) {
        await tx.rollback();
        continue;
      }
      await tx.commit();
      return {
        ok: true,
        data: {
          id,
          parentId,
          name,
          sortOrder,
          updatedAt: now,
        },
      };
    } catch (error) {
      try {
        await tx?.rollback();
      } catch {
        // Transaction may already be closed.
      }
      if (isRetryableWriteError(error) && attempt < CREATE_RETRY_LIMIT - 1) {
        await new Promise((resolve) => setTimeout(resolve, 15 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }

  return {
    ok: false,
    code: "NAME_CONFLICT",
    message: "Could not allocate a unique untitled name.",
  };
}

export async function renameFolderForUser(
  userGithubId: string,
  folderId: string,
  name: string,
): Promise<ActionResult<TreeFolder>> {
  const normalized = normalizeRenameName(name);
  if (!normalized.ok) {
    return normalized;
  }
  const db = await getTursoClient();
  const existing = await db.execute({
    sql: `SELECT id, parent_id, name, sort_order, updated_at
          FROM folders WHERE id = ? AND user_github_id = ?`,
    args: [folderId, userGithubId],
  });
  const row = existing.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Folder not found." };
  }
  const folder = rowToFolder(row);
  if (
    await branchNameTaken(db, userGithubId, folder.parentId, normalized.name, {
      kind: "folder",
      id: folderId,
    })
  ) {
    return {
      ok: false,
      code: "NAME_CONFLICT",
      message: "A sibling already uses that name.",
    };
  }
  const now = new Date().toISOString();
  try {
    await db.execute({
      sql: `UPDATE folders SET name = ?, updated_at = ? WHERE id = ? AND user_github_id = ?`,
      args: [normalized.name, now, folderId, userGithubId],
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "NAME_CONFLICT",
        message: "A sibling already uses that name.",
      };
    }
    throw error;
  }
  return {
    ok: true,
    data: { ...folder, name: normalized.name, updatedAt: now },
  };
}

async function collectSubtreeNoteIds(
  userGithubId: string,
  folderId: string,
): Promise<string[]> {
  const db = await getTursoClient();
  const result = await db.execute({
    sql: `WITH RECURSIVE subtree(id) AS (
            SELECT id FROM folders WHERE id = ? AND user_github_id = ?
            UNION ALL
            SELECT folders.id FROM folders
            INNER JOIN subtree ON folders.parent_id = subtree.id
            WHERE folders.user_github_id = ?
          )
          SELECT notes.id AS id FROM notes
          INNER JOIN subtree ON notes.folder_id = subtree.id
          WHERE notes.user_github_id = ?`,
    args: [folderId, userGithubId, userGithubId, userGithubId],
  });
  return result.rows.map((row) => String((row as Record<string, unknown>).id));
}

export async function deleteFolderForUser(
  userGithubId: string,
  folderId: string,
): Promise<ActionResult<{ id: string }>> {
  const db = await getTursoClient();
  if (!(await folderOwnedByUser(db, userGithubId, folderId))) {
    return { ok: false, code: "NOT_FOUND", message: "Folder not found." };
  }

  const noteIds = await collectSubtreeNoteIds(userGithubId, folderId);
  for (const noteId of noteIds) {
    await cleanupNoteImagesForUser(userGithubId, noteId);
  }

  const tx = await db.transaction("write");
  try {
    await tx.execute("PRAGMA foreign_keys = ON");
    await tx.execute({
      sql: `DELETE FROM folders WHERE id = ? AND user_github_id = ?`,
      args: [folderId, userGithubId],
    });
    await tx.commit();
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      // Transaction may already be closed.
    }
    throw error;
  }

  return { ok: true, data: { id: folderId } };
}
