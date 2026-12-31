"use client";

import Dexie, { type Table } from "dexie";

type LegacyNote = {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
};

const DB_NAME = "MyNotesDexie";

class LegacyNotesDB extends Dexie {
  notes!: Table<LegacyNote, string>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({
      notes: "id, updatedAt",
    });
  }
}

export type LegacyNoteExport = {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
};

export async function readLegacyIndexedDbNotes(): Promise<LegacyNoteExport[]> {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const db = new LegacyNotesDB();
    await db.open();
    const notes = await db.notes.toArray();
    await db.close();
    return notes;
  } catch {
    return [];
  }
}

export async function clearLegacyIndexedDb(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }
  try {
    await Dexie.delete(DB_NAME);
  } catch {
    // ignore
  }
}

export const MIGRATION_DONE_KEY = "notes-migration-done-v1";
export const MIGRATION_DISMISS_KEY = "notes-migration-prompt-v1";

export function isMigrationDismissed(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return localStorage.getItem(MIGRATION_DISMISS_KEY) === "1";
}

export function isMigrationDone(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return localStorage.getItem(MIGRATION_DONE_KEY) === "1";
}

export function markMigrationDone(): void {
  localStorage.setItem(MIGRATION_DONE_KEY, "1");
}

export function markMigrationDismissed(): void {
  localStorage.setItem(MIGRATION_DISMISS_KEY, "1");
}