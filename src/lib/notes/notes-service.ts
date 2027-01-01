import "server-only";

import {
  decryptNotePayload,
  encryptNotePayload,
  type NoteEnvelopePayload,
} from "./crypto";
import { getImageStorage } from "./images/storage";
import { isRetryableWriteError, isUniqueConstraintError } from "./sql-errors";
import { deriveSnippetFromMarkdown, deriveTitleFromMarkdown } from "./title";
import {
  branchNameTaken,
  folderOwnedByUser,
  listBranchSiblingNames,
} from "./tree-siblings";
import type { ActionResult } from "./tree-types";
import { getTursoClient } from "./turso";
import type { NoteDetail, NoteListItem, SaveNoteResult } from "./types";
import { getNextUntitledName } from "./untitled-name";

const CREATE_RETRY_LIMIT = 8;

function nextAvailableTitle(siblings: string[], desired: string): string {
  const taken = new Set(siblings.map((name) => name.trim().toLowerCase()));
  if (!taken.has(desired.trim().toLowerCase())) {
    return desired.trim();
  }
  let suffix = 1;
  while (taken.has(`${desired.trim()} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${desired.trim()} ${suffix}`;
}

function emptyPayload(): NoteEnvelopePayload {
  return { markdown: "", blocksJson: JSON.stringify([]) };
}

function rowToListItem(row: Record<string, unknown>): NoteListItem {
  return {
    id: String(row.id),
    title: String(row.title_derived),
    snippet: String(row.snippet_derived ?? ""),
    updatedAt: String(row.updated_at),
  };
}

function rowContentRevision(row: Record<string, unknown>): number {
  const value = Number(row.content_revision ?? 0);
  return Number.isFinite(value) ? value : 0;
}

export type SaveNoteForUserResult =
  | { ok: true; data: SaveNoteResult }
  | { ok: false; code: "NOT_FOUND"; message: string }
  | {
      ok: false;
      code: "STALE_REVISION";
      message: string;
      contentRevision: number;
    };

export async function listNotesForUser(
  userGithubId: string,
): Promise<NoteListItem[]> {
  const db = await getTursoClient();
  const result = await db.execute({
    sql: `SELECT id, title_derived, snippet_derived, updated_at
          FROM notes WHERE user_github_id = ?
          ORDER BY updated_at DESC`,
    args: [userGithubId],
  });
  return result.rows.map((row) => rowToListItem(row as Record<string, unknown>));
}

export async function getNoteForUser(
  userGithubId: string,
  noteId: string,
): Promise<NoteDetail | null> {
  const db = await getTursoClient();
  const result = await db.execute({
    sql: `SELECT id, title_derived, snippet_derived, updated_at, ciphertext, iv, key_version, content_revision
          FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return null;
  }
  const payload = decryptNotePayload({
    ciphertext: row.ciphertext as Uint8Array,
    iv: row.iv as Uint8Array,
    key_version: Number(row.key_version),
  });
  return {
    ...rowToListItem(row),
    markdown: payload.markdown,
    blocksJson: payload.blocksJson ?? null,
    contentRevision: rowContentRevision(row),
  };
}

export async function cleanupNoteImagesForUser(
  userGithubId: string,
  noteId: string,
): Promise<void> {
  const db = await getTursoClient();
  const images = await db.execute({
    sql: `SELECT id, storage_key FROM note_images WHERE note_id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const storage = getImageStorage();
  for (const row of images.rows) {
    const key = String((row as Record<string, unknown>).storage_key);
    try {
      await storage.delete(key);
    } catch {
      // Best-effort blob cleanup; row deletion still proceeds.
    }
  }
  await db.execute({
    sql: `DELETE FROM note_images WHERE note_id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
}

export async function createNoteForUser(
  userGithubId: string,
  options?: { folderId?: string | null; title?: string },
): Promise<ActionResult<NoteDetail & { folderId: string | null; title: string }>> {
  const folderId = options?.folderId ?? null;
  const db = await getTursoClient();
  if (folderId && !(await folderOwnedByUser(db, userGithubId, folderId))) {
    return { ok: false, code: "NOT_FOUND", message: "Folder not found." };
  }

  for (let attempt = 0; attempt < CREATE_RETRY_LIMIT; attempt += 1) {
    let tx: Awaited<ReturnType<typeof db.transaction>> | null = null;
    try {
      tx = await db.transaction("write");
      await tx.execute("PRAGMA foreign_keys = ON");
      const siblings = await listBranchSiblingNames(tx, userGithubId, folderId);
      const requested = options?.title?.trim();
      const title = requested
        ? nextAvailableTitle(siblings, requested)
        : getNextUntitledName(siblings);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const payload = emptyPayload();
      const { ciphertext, iv, keyVersion } = encryptNotePayload(payload);
      await tx.execute({
        sql: `INSERT INTO notes (
                id, user_github_id, folder_id, title, title_derived, snippet_derived,
                ciphertext, iv, key_version, updated_at, content_revision
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          userGithubId,
          folderId,
          title,
          title,
          "",
          ciphertext,
          iv,
          keyVersion,
          now,
          0,
        ],
      });
      const duplicate = await tx.execute({
        sql:
          folderId === null
            ? `SELECT id FROM notes
               WHERE user_github_id = ? AND folder_id IS NULL AND lower(title) = lower(?)`
            : `SELECT id FROM notes
               WHERE user_github_id = ? AND folder_id = ? AND lower(title) = lower(?)`,
        args:
          folderId === null
            ? [userGithubId, title]
            : [userGithubId, folderId, title],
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
          title,
          snippet: "",
          updatedAt: now,
          markdown: "",
          blocksJson: payload.blocksJson ?? JSON.stringify([]),
          folderId,
          contentRevision: 0,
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

export async function saveNoteForUser(
  userGithubId: string,
  noteId: string,
  data: {
    markdown: string;
    blocksJson?: string;
    imageIds?: string[];
    baseRevision: number;
    clientRevision?: number;
  },
): Promise<SaveNoteForUserResult> {
  const db = await getTursoClient();
  const existing = await db.execute({
    sql: `SELECT id, content_revision FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const row = existing.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Note not found." };
  }
  const currentRevision = rowContentRevision(row);
  if (currentRevision !== data.baseRevision) {
    return {
      ok: false,
      code: "STALE_REVISION",
      message: "Could not save note.",
      contentRevision: currentRevision,
    };
  }
  const title = deriveTitleFromMarkdown(data.markdown);
  const snippet = deriveSnippetFromMarkdown(data.markdown);
  const now = new Date().toISOString();
  const payload: NoteEnvelopePayload = {
    markdown: data.markdown,
    blocksJson: data.blocksJson,
    imageIds: data.imageIds,
  };
  const { ciphertext, iv, keyVersion } = encryptNotePayload(payload);
  const updated = await db.execute({
    sql: `UPDATE notes
          SET title_derived = ?, snippet_derived = ?, ciphertext = ?, iv = ?, key_version = ?,
              updated_at = ?, content_revision = content_revision + 1
          WHERE id = ? AND user_github_id = ? AND content_revision = ?`,
    args: [
      title,
      snippet,
      ciphertext,
      iv,
      keyVersion,
      now,
      noteId,
      userGithubId,
      data.baseRevision,
    ],
  });
  if ((updated.rowsAffected ?? 0) === 0) {
    const latest = await db.execute({
      sql: `SELECT content_revision FROM notes WHERE id = ? AND user_github_id = ?`,
      args: [noteId, userGithubId],
    });
    const latestRow = latest.rows[0] as Record<string, unknown> | undefined;
    if (!latestRow) {
      return { ok: false, code: "NOT_FOUND", message: "Note not found." };
    }
    return {
      ok: false,
      code: "STALE_REVISION",
      message: "Could not save note.",
      contentRevision: rowContentRevision(latestRow),
    };
  }
  return {
    ok: true,
    data: {
      id: noteId,
      updatedAt: now,
      snippet,
      titleDerived: title,
      contentRevision: data.baseRevision + 1,
      clientRevision: data.clientRevision ?? 0,
    },
  };
}

export async function deleteNoteForUser(
  userGithubId: string,
  noteId: string,
): Promise<boolean> {
  await cleanupNoteImagesForUser(userGithubId, noteId);
  const db = await getTursoClient();
  const result = await db.execute({
    sql: `DELETE FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  return (result.rowsAffected ?? 0) > 0;
}

export async function renameNoteForUser(
  userGithubId: string,
  noteId: string,
  title: string,
): Promise<
  ActionResult<{
    id: string;
    folderId: string | null;
    title: string;
    snippet: string;
    updatedAt: string;
  }>
> {
  const trimmed = title.trim();
  if (!trimmed) {
    return { ok: false, code: "INVALID_NAME", message: "Name cannot be empty." };
  }
  const db = await getTursoClient();
  const existing = await db.execute({
    sql: `SELECT id, folder_id, title, snippet_derived, updated_at
          FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const row = existing.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Note not found." };
  }
  const folderId =
    row.folder_id === null || row.folder_id === undefined
      ? null
      : String(row.folder_id);
  if (
    await branchNameTaken(db, userGithubId, folderId, trimmed, {
      kind: "note",
      id: noteId,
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
      sql: `UPDATE notes SET title = ?, updated_at = ? WHERE id = ? AND user_github_id = ?`,
      args: [trimmed, now, noteId, userGithubId],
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
    data: {
      id: noteId,
      folderId,
      title: trimmed,
      snippet: String(row.snippet_derived ?? ""),
      updatedAt: now,
    },
  };
}

export async function importLegacyNotesForUser(
  userGithubId: string,
  legacy: Array<{
    title: string;
    content: string;
    updatedAt?: string;
  }>,
): Promise<NoteListItem[]> {
  const created: NoteListItem[] = [];
  for (const item of legacy) {
    const title = item.title.trim() || "untitled";
    const markdown =
      item.content.trim().length > 0
        ? `# ${title}\n\n${item.content}`
        : `# ${title}`;
    const detail = await createNoteForUser(userGithubId, { title });
    if (!detail.ok) {
      continue;
    }
    const saved = await saveNoteForUser(userGithubId, detail.data.id, {
      markdown,
      blocksJson: undefined,
      baseRevision: 0,
      clientRevision: 0,
    });
    if (saved.ok) {
      let updatedAt = saved.data.updatedAt;
      if (item.updatedAt) {
        const db = await getTursoClient();
        await db.execute({
          sql: `UPDATE notes SET updated_at = ? WHERE id = ?`,
          args: [item.updatedAt, detail.data.id],
        });
        updatedAt = item.updatedAt;
      }
      created.push({
        id: saved.data.id,
        title: saved.data.titleDerived,
        snippet: saved.data.snippet,
        updatedAt,
      });
    }
  }
  return created;
}

export async function resetNotesDatabase(): Promise<void> {
  const db = await getTursoClient();
  await db.execute("DELETE FROM note_images");
  await db.execute("DELETE FROM notes");
  await db.execute("DELETE FROM folders");
}
