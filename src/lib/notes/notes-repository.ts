import { getNotesDb } from "./db";
import type { Note } from "./types";

export async function listNotes(): Promise<Note[]> {
  const database = await getNotesDb();
  const notes = await database.notes.toArray();
  return notes.sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function getNote(id: string): Promise<Note | undefined> {
  const database = await getNotesDb();
  return database.notes.get(id);
}

export async function createNote(): Promise<Note> {
  const now = new Date().toISOString();
  const note: Note = {
    id: crypto.randomUUID(),
    title: "",
    content: "",
    updatedAt: now,
  };
  const database = await getNotesDb();
  await database.notes.add(note);
  return note;
}

export async function upsertNote(note: Note): Promise<Note> {
  const updated: Note = {
    ...note,
    updatedAt: new Date().toISOString(),
  };
  const database = await getNotesDb();
  await database.notes.put(updated);
  return updated;
}

export async function deleteNote(id: string): Promise<void> {
  const database = await getNotesDb();
  await database.notes.delete(id);
}