import "server-only";

import {
  decryptNotePayload,
  encryptNotePayload,
  type NoteEnvelopePayload,
} from "./crypto";
import { deriveSnippetFromMarkdown, deriveTitleFromMarkdown } from "./title";
import { getTursoClient } from "./turso";
import { getImageStorage } from "./images/storage";
import type { NoteDetail, NoteListItem } from "./types";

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
    sql: `SELECT id, title_derived, snippet_derived, updated_at, ciphertext, iv, key_version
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
  };
}

export async function createNoteForUser(
  userGithubId: string,
): Promise<NoteDetail> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const payload = emptyPayload();
  const { ciphertext, iv, keyVersion } = encryptNotePayload(payload);
  const db = await getTursoClient();
  await db.execute({
    sql: `INSERT INTO notes (id, user_github_id, title_derived, snippet_derived, ciphertext, iv, key_version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id,
      userGithubId,
      "untitled",
      "",
      ciphertext,
      iv,
      keyVersion,
      now,
    ],
  });
  return {
    id,
    title: "untitled",
    snippet: "",
    updatedAt: now,
    markdown: "",
    blocksJson: payload.blocksJson ?? JSON.stringify([]),
  };
}

export async function saveNoteForUser(
  userGithubId: string,
  noteId: string,
  data: { markdown: string; blocksJson?: string; imageIds?: string[] },
): Promise<NoteDetail | null> {
  const db = await getTursoClient();
  const existing = await db.execute({
    sql: `SELECT id FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  if (existing.rows.length === 0) {
    return null;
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
  await db.execute({
    sql: `UPDATE notes SET title_derived = ?, snippet_derived = ?, ciphertext = ?, iv = ?, key_version = ?, updated_at = ?
          WHERE id = ? AND user_github_id = ?`,
    args: [
      title,
      snippet,
      ciphertext,
      iv,
      keyVersion,
      now,
      noteId,
      userGithubId,
    ],
  });
  return {
    id: noteId,
    title,
    snippet,
    updatedAt: now,
    markdown: data.markdown,
    blocksJson: data.blocksJson ?? null,
  };
}

export async function deleteNoteForUser(
  userGithubId: string,
  noteId: string,
): Promise<boolean> {
  const db = await getTursoClient();
  const images = await db.execute({
    sql: `SELECT id, storage_key FROM note_images WHERE note_id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const storage = getImageStorage();
  for (const row of images.rows) {
    const key = String((row as Record<string, unknown>).storage_key);
    await storage.delete(key);
  }
  await db.execute({
    sql: `DELETE FROM note_images WHERE note_id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  const result = await db.execute({
    sql: `DELETE FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  return (result.rowsAffected ?? 0) > 0;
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
    const title = item.title.trim() || "Untitled";
    const markdown =
      item.content.trim().length > 0
        ? `# ${title}\n\n${item.content}`
        : `# ${title}`;
    const detail = await createNoteForUser(userGithubId);
    const saved = await saveNoteForUser(userGithubId, detail.id, {
      markdown,
      blocksJson: undefined,
    });
    if (saved) {
      if (item.updatedAt) {
        const db = await getTursoClient();
        await db.execute({
          sql: `UPDATE notes SET updated_at = ? WHERE id = ?`,
          args: [item.updatedAt, detail.id],
        });
        saved.updatedAt = item.updatedAt;
      }
      created.push({
        id: saved.id,
        title: saved.title,
        snippet: saved.snippet,
        updatedAt: saved.updatedAt,
      });
    }
  }
  return created;
}

export async function resetNotesDatabase(): Promise<void> {
  const db = await getTursoClient();
  await db.execute("DELETE FROM note_images");
  await db.execute("DELETE FROM notes");
  const { resetTreeWorkspace } = await import("./tree-workspace");
  await resetTreeWorkspace();
}