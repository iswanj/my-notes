import Dexie, { type Table } from "dexie";

import type { Note } from "./types";

const DB_NAME = "MyNotesDexie";

class MyNotesDB extends Dexie {
  notes!: Table<Note, string>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({
      notes: "id, updatedAt",
    });
  }
}

let db: MyNotesDB | null = null;

async function deleteCorruptDatabase(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }

  const isCorrupt = await new Promise<boolean>((resolve) => {
    const request = indexedDB.open(DB_NAME);
    request.onsuccess = () => {
      const nativeDb = request.result;
      const corrupt =
        nativeDb.version > 0 && nativeDb.objectStoreNames.length === 0;
      nativeDb.close();
      resolve(corrupt);
    };
    request.onerror = () => resolve(false);
  });

  if (!isCorrupt) {
    return;
  }

  if (db) {
    db.close();
    db = null;
  }

  await Dexie.delete(DB_NAME);
}

export async function getNotesDb(): Promise<MyNotesDB> {
  if (typeof window === "undefined") {
    throw new Error("Notes database is only available in the browser");
  }

  await deleteCorruptDatabase();

  if (!db) {
    db = new MyNotesDB();
  }

  await db.open();
  return db;
}