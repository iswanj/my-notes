"use server";

import { revalidatePath } from "next/cache";

import { requireAuthorizedSession } from "@/lib/auth/session";
import {
  getNoteForUser,
  importLegacyNotesForUser,
  listNotesForUser,
  saveNoteForUser,
} from "@/lib/notes/notes-service";
import type { NoteDetail, NoteListItem } from "@/lib/notes/types";
import type {
  ActionResult,
  TreeFolder,
  TreeNote,
  TreePayload,
} from "@/lib/notes/tree-types";
import {
  createFolderForUser,
  createNoteInTreeForUser,
  deleteNoteFromTreeForUser,
  listTreeForUser,
  renameFolderForUser,
  renameNoteForUser,
} from "@/lib/notes/tree-workspace";

function userId(session: Awaited<ReturnType<typeof requireAuthorizedSession>>) {
  const id = session.user.id;
  if (!id) {
    throw new Error("Unauthorized");
  }
  return id;
}

export async function listNotes(): Promise<NoteListItem[]> {
  const session = await requireAuthorizedSession();
  return listNotesForUser(userId(session));
}

export async function listTree(): Promise<ActionResult<TreePayload>> {
  const session = await requireAuthorizedSession();
  const data = await listTreeForUser(userId(session));
  return { ok: true, data };
}

export async function getNote(noteId: string): Promise<NoteDetail | null> {
  const session = await requireAuthorizedSession();
  return getNoteForUser(userId(session), noteId);
}

export async function createNote(options?: {
  folderId?: string | null;
}): Promise<ActionResult<NoteDetail & { folderId: string | null }>> {
  const session = await requireAuthorizedSession();
  const result = await createNoteInTreeForUser(
    userId(session),
    options?.folderId ?? null,
  );
  if (result.ok) {
    revalidatePath("/list");
  }
  return result;
}

export async function createFolder(options?: {
  parentId?: string | null;
}): Promise<ActionResult<TreeFolder>> {
  const session = await requireAuthorizedSession();
  const result = await createFolderForUser(
    userId(session),
    options?.parentId ?? null,
  );
  if (result.ok) {
    revalidatePath("/list");
  }
  return result;
}

export async function renameFolder(input: {
  id: string;
  name: string;
}): Promise<ActionResult<TreeFolder>> {
  const session = await requireAuthorizedSession();
  const result = await renameFolderForUser(
    userId(session),
    input.id,
    input.name,
  );
  if (result.ok) {
    revalidatePath("/list");
  }
  return result;
}

export async function renameNote(input: {
  id: string;
  title: string;
}): Promise<ActionResult<TreeNote>> {
  const session = await requireAuthorizedSession();
  const result = await renameNoteForUser(
    userId(session),
    input.id,
    input.title,
  );
  if (result.ok) {
    revalidatePath("/list");
  }
  return result;
}

export async function saveNote(
  noteId: string,
  data: { markdown: string; blocksJson?: string; imageIds?: string[] },
): Promise<NoteDetail | null> {
  const session = await requireAuthorizedSession();
  return saveNoteForUser(userId(session), noteId, data);
}

export async function deleteNote(noteId: string): Promise<boolean> {
  const session = await requireAuthorizedSession();
  const deleted = await deleteNoteFromTreeForUser(userId(session), noteId);
  if (deleted) {
    revalidatePath("/list");
  }
  return deleted;
}

export async function importLegacyNotes(
  legacy: Array<{
    title: string;
    content: string;
    updatedAt?: string;
  }>,
): Promise<NoteListItem[]> {
  const session = await requireAuthorizedSession();
  return importLegacyNotesForUser(userId(session), legacy);
}
