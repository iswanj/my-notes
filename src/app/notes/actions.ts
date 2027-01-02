"use server";

import { unstable_rethrow } from "next/navigation";

import { requireAuthorizedSession } from "@/lib/auth/session";
import {
  createFolderForSession,
  renameFolderForSession,
} from "@/lib/notes/folder-action";
import {
  consumeFailNextMutation,
  consumeFailNextSave,
  forcedMutationFailure,
  forcedSaveFailure,
} from "@/lib/notes/e2e-hooks";
import { deleteFolderForUser } from "@/lib/notes/folders-service";
import {
  createNoteForUser,
  deleteNoteForUser,
  getNoteForUser,
  importLegacyNotesForUser,
  listNotesForUser,
  renameNoteForUser,
  saveNoteForUser,
} from "@/lib/notes/notes-service";
import { listTreeForUser } from "@/lib/notes/tree-service";
import type { NoteDetail, NoteListItem, SaveNoteResult } from "@/lib/notes/types";
import type {
  ActionResult,
  TreeFolder,
  TreeNote,
  TreePayload,
} from "@/lib/notes/tree-types";

function userId(session: Awaited<ReturnType<typeof requireAuthorizedSession>>) {
  const id = session.user.id;
  if (!id) {
    throw new Error("Unauthorized");
  }
  return id;
}

async function runMutation<T>(
  work: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  if (consumeFailNextMutation()) {
    return forcedMutationFailure();
  }
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    return {
      ok: false,
      code: "SERVER_ERROR",
      message: "Could not update the tree.",
    };
  }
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
  return runMutation(() =>
    createNoteForUser(userId(session), {
      folderId: options?.folderId ?? null,
    }),
  );
}

export async function createFolder(options?: {
  parentId?: string | null;
}): Promise<ActionResult<TreeFolder>> {
  const session = await requireAuthorizedSession();
  return runMutation(() =>
    createFolderForSession(session, options?.parentId ?? null),
  );
}

export async function renameFolder(input: {
  id: string;
  name: string;
}): Promise<ActionResult<TreeFolder>> {
  const session = await requireAuthorizedSession();
  return runMutation(() =>
    renameFolderForSession(session, input.id, input.name),
  );
}

export async function renameNote(input: {
  id: string;
  title: string;
}): Promise<ActionResult<TreeNote>> {
  const session = await requireAuthorizedSession();
  return runMutation(() =>
    renameNoteForUser(userId(session), input.id, input.title),
  );
}

export async function deleteFolder(input: {
  id: string;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireAuthorizedSession();
  return runMutation(() => deleteFolderForUser(userId(session), input.id));
}

export async function saveNote(
  noteId: string,
  data: {
    markdown: string;
    blocksJson?: string;
    imageIds?: string[];
    clientRevision: number;
    baseRevision: number;
  },
): Promise<ActionResult<SaveNoteResult>> {
  const session = await requireAuthorizedSession();
  if (consumeFailNextSave()) {
    return forcedSaveFailure();
  }
  try {
    const saved = await saveNoteForUser(userId(session), noteId, data);
    if (!saved.ok) {
      if (saved.code === "STALE_REVISION") {
        return {
          ok: false,
          code: "STALE_REVISION",
          message: "Could not save note.",
          contentRevision: saved.contentRevision,
        };
      }
      return {
        ok: false,
        code: "NOT_FOUND",
        message: "Could not save note.",
      };
    }
    return {
      ok: true,
      data: {
        ...saved.data,
        clientRevision: data.clientRevision,
      },
    };
  } catch (error) {
    unstable_rethrow(error);
    return {
      ok: false,
      code: "SERVER_ERROR",
      message: "Could not save note.",
    };
  }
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
