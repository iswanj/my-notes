import "server-only";

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  createNoteForUser,
  deleteNoteForUser,
  listNotesForUser,
} from "./notes-service";
import { getTursoClient } from "./turso";
import type { NoteDetail } from "./types";
import { displayTitle } from "./types";
import type {
  ActionResult,
  TreeFolder,
  TreeNote,
  TreePayload,
} from "./tree-types";
import { treeDisplayTitle } from "./tree-types";
import { getNextUntitledName, namesCollide } from "./untitled-name";

/**
 * Temporary tree adapter until #19 lands Turso folder schema.
 * Notes stay in Turso; folder hierarchy and tree titles live in a gitignored
 * JSON sidecar so #18 UI and Playwright can exercise the tree.
 */

type NoteMeta = {
  folderId: string | null;
  title: string;
  renamed: boolean;
};

type UserWorkspace = {
  folders: TreeFolder[];
  notes: Record<string, NoteMeta>;
};

type WorkspaceFile = Record<string, UserWorkspace>;

function workspacePath(): string {
  return join(process.cwd(), ".data", "tree-workspace.json");
}

function emptyUser(): UserWorkspace {
  return { folders: [], notes: {} };
}

async function readAll(): Promise<WorkspaceFile> {
  try {
    const raw = await readFile(workspacePath(), "utf8");
    const parsed = JSON.parse(raw) as WorkspaceFile;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeAll(data: WorkspaceFile): Promise<void> {
  const path = workspacePath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2), "utf8");
}

async function readUser(userId: string): Promise<UserWorkspace> {
  const all = await readAll();
  return all[userId] ?? emptyUser();
}

async function writeUser(userId: string, workspace: UserWorkspace): Promise<void> {
  const all = await readAll();
  all[userId] = workspace;
  await writeAll(all);
}

function siblingNames(
  workspace: UserWorkspace,
  notes: TreeNote[],
  parentId: string | null,
): string[] {
  const folderNames = workspace.folders
    .filter((folder) => folder.parentId === parentId)
    .map((folder) => folder.name);
  const noteNames = notes
    .filter((note) => note.folderId === parentId)
    .map((note) => note.title);
  return [...folderNames, ...noteNames];
}

function resolveNoteTitle(
  derivedTitle: string,
  meta: NoteMeta | undefined,
): string {
  if (meta?.renamed) {
    return treeDisplayTitle(meta.title);
  }
  const derived = displayTitle({ title: derivedTitle });
  if (derived === "Untitled") {
    return meta?.title ? treeDisplayTitle(meta.title) : "untitled";
  }
  return derived;
}

function toTreeNotes(
  listed: Awaited<ReturnType<typeof listNotesForUser>>,
  workspace: UserWorkspace,
): TreeNote[] {
  return listed.map((note) => {
    const meta = workspace.notes[note.id];
    return {
      id: note.id,
      folderId: meta?.folderId ?? null,
      title: resolveNoteTitle(note.title, meta),
      snippet: note.snippet,
      updatedAt: note.updatedAt,
    };
  });
}

export async function listTreeForUser(userId: string): Promise<TreePayload> {
  const [listed, workspace] = await Promise.all([
    listNotesForUser(userId),
    readUser(userId),
  ]);
  const liveIds = new Set(listed.map((note) => note.id));
  const prunedNotes: Record<string, NoteMeta> = {};
  for (const [id, meta] of Object.entries(workspace.notes)) {
    if (liveIds.has(id)) {
      prunedNotes[id] = meta;
    }
  }
  if (Object.keys(prunedNotes).length !== Object.keys(workspace.notes).length) {
    workspace.notes = prunedNotes;
    await writeUser(userId, workspace);
  }
  return {
    folders: [...workspace.folders].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return a.name.localeCompare(b.name);
    }),
    notes: toTreeNotes(listed, workspace),
  };
}

export async function createFolderForUser(
  userId: string,
  parentId: string | null,
): Promise<ActionResult<TreeFolder>> {
  const existing = await readUser(userId);
  if (parentId && !existing.folders.some((folder) => folder.id === parentId)) {
    return { ok: false, code: "NOT_FOUND", message: "Parent folder not found." };
  }
  const tree = await listTreeForUser(userId);
  const workspace = await readUser(userId);
  const name = getNextUntitledName(siblingNames(workspace, tree.notes, parentId));
  const now = new Date().toISOString();
  const folder: TreeFolder = {
    id: crypto.randomUUID(),
    parentId,
    name,
    sortOrder: workspace.folders.filter((item) => item.parentId === parentId)
      .length,
    updatedAt: now,
  };
  workspace.folders.push(folder);
  await writeUser(userId, workspace);
  return { ok: true, data: folder };
}

export async function createNoteInTreeForUser(
  userId: string,
  folderId: string | null,
): Promise<ActionResult<NoteDetail & { folderId: string | null; title: string }>> {
  const existing = await readUser(userId);
  if (folderId && !existing.folders.some((folder) => folder.id === folderId)) {
    return { ok: false, code: "NOT_FOUND", message: "Folder not found." };
  }
  const tree = await listTreeForUser(userId);
  const workspace = await readUser(userId);
  const title = getNextUntitledName(siblingNames(workspace, tree.notes, folderId));
  const created = await createNoteForUser(userId);
  await setNoteTitleDerived(userId, created.id, title);
  workspace.notes[created.id] = { folderId, title, renamed: false };
  await writeUser(userId, workspace);
  return {
    ok: true,
    data: { ...created, title, folderId },
  };
}

export async function renameFolderForUser(
  userId: string,
  id: string,
  name: string,
): Promise<ActionResult<TreeFolder>> {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, code: "INVALID_NAME", message: "Name cannot be empty." };
  }
  const workspace = await readUser(userId);
  const folder = workspace.folders.find((item) => item.id === id);
  if (!folder) {
    return { ok: false, code: "NOT_FOUND", message: "Folder not found." };
  }
  const tree = await listTreeForUser(userId);
  const siblings = siblingNames(workspace, tree.notes, folder.parentId).filter(
    (sibling) => !namesCollide(sibling, folder.name),
  );
  if (siblings.some((sibling) => namesCollide(sibling, trimmed))) {
    return {
      ok: false,
      code: "NAME_CONFLICT",
      message: "A sibling already uses that name.",
    };
  }
  folder.name = trimmed;
  folder.updatedAt = new Date().toISOString();
  await writeUser(userId, workspace);
  return { ok: true, data: folder };
}

export async function renameNoteForUser(
  userId: string,
  id: string,
  title: string,
): Promise<ActionResult<TreeNote>> {
  const trimmed = title.trim();
  if (!trimmed) {
    return { ok: false, code: "INVALID_NAME", message: "Name cannot be empty." };
  }
  const listed = await listNotesForUser(userId);
  const existing = listed.find((note) => note.id === id);
  if (!existing) {
    return { ok: false, code: "NOT_FOUND", message: "Note not found." };
  }
  const workspace = await readUser(userId);
  const treeNotes = toTreeNotes(listed, workspace);
  const current = treeNotes.find((note) => note.id === id);
  const folderId = workspace.notes[id]?.folderId ?? current?.folderId ?? null;
  const siblings = siblingNames(workspace, treeNotes, folderId).filter(
    (sibling) => !namesCollide(sibling, current?.title ?? existing.title),
  );
  if (siblings.some((sibling) => namesCollide(sibling, trimmed))) {
    return {
      ok: false,
      code: "NAME_CONFLICT",
      message: "A sibling already uses that name.",
    };
  }
  workspace.notes[id] = {
    folderId,
    title: trimmed,
    renamed: true,
  };
  await writeUser(userId, workspace);
  await setNoteTitleDerived(userId, id, trimmed);
  return {
    ok: true,
    data: {
      id,
      folderId,
      title: trimmed,
      snippet: existing.snippet,
      updatedAt: existing.updatedAt,
    },
  };
}

export async function deleteNoteFromTreeForUser(
  userId: string,
  noteId: string,
): Promise<boolean> {
  const deleted = await deleteNoteForUser(userId, noteId);
  const workspace = await readUser(userId);
  if (workspace.notes[noteId]) {
    delete workspace.notes[noteId];
    await writeUser(userId, workspace);
  }
  return deleted;
}

export async function resetTreeWorkspace(): Promise<void> {
  await writeAll({});
}

async function setNoteTitleDerived(
  userId: string,
  noteId: string,
  title: string,
): Promise<void> {
  const db = await getTursoClient();
  await db.execute({
    sql: `UPDATE notes SET title_derived = ? WHERE id = ? AND user_github_id = ?`,
    args: [title, noteId, userId],
  });
}
