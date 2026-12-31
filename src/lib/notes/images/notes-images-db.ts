import "server-only";

import { getTursoClient } from "../turso";
import { buildStorageKey, getImageStorage } from "./storage";
import { validateImageUpload } from "./validation";

function mimeToExtension(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}

export async function saveNoteImage(
  userGithubId: string,
  noteId: string,
  file: File,
): Promise<{ ok: true; url: string; imageId: string } | { ok: false; error: string }> {
  const validation = validateImageUpload({
    type: file.type,
    size: file.size,
  });
  if (!validation.ok) {
    return validation;
  }
  const db = await getTursoClient();
  const noteCheck = await db.execute({
    sql: `SELECT id FROM notes WHERE id = ? AND user_github_id = ?`,
    args: [noteId, userGithubId],
  });
  if (noteCheck.rows.length === 0) {
    return { ok: false, error: "Note not found." };
  }
  const imageId = crypto.randomUUID();
  const ext = mimeToExtension(validation.mime);
  const storageKey = buildStorageKey(userGithubId, noteId, imageId, ext);
  const buffer = Buffer.from(await file.arrayBuffer());
  const storage = getImageStorage();
  await storage.put(storageKey, buffer, validation.mime);
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO note_images (id, note_id, user_github_id, storage_key, mime, byte_size, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [
      imageId,
      noteId,
      userGithubId,
      storageKey,
      validation.mime,
      file.size,
      now,
    ],
  });
  return {
    ok: true,
    imageId,
    url: `/api/notes/images/${imageId}`,
  };
}

export async function getNoteImageForUser(
  userGithubId: string,
  imageId: string,
): Promise<{ body: Buffer; mime: string } | null> {
  const db = await getTursoClient();
  const result = await db.execute({
    sql: `SELECT storage_key, mime FROM note_images WHERE id = ? AND user_github_id = ?`,
    args: [imageId, userGithubId],
  });
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) {
    return null;
  }
  const storage = getImageStorage();
  const stored = await storage.get(String(row.storage_key));
  if (!stored) {
    return null;
  }
  return { body: stored.body, mime: String(row.mime) };
}