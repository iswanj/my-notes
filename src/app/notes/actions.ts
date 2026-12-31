"use server";

import { requireAuthorizedSession } from "@/lib/auth/session";
import {
  createNoteForUser,
  deleteNoteForUser,
  getNoteForUser,
  importLegacyNotesForUser,
  listNotesForUser,
  saveNoteForUser,
} from "@/lib/notes/notes-service";
import type { NoteDetail, NoteListItem } from "@/lib/notes/types";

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

export async function getNote(noteId: string): Promise<NoteDetail | null> {
  const session = await requireAuthorizedSession();
  return getNoteForUser(userId(session), noteId);
}

export async function createNote(): Promise<NoteDetail> {
  const session = await requireAuthorizedSession();
  return createNoteForUser(userId(session));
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
  return deleteNoteForUser(userId(session), noteId);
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