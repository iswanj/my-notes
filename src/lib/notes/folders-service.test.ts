import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Session } from "next-auth";

process.env.TURSO_AUTH_TOKEN = "";
process.env.NOTES_ENCRYPTION_ACTIVE_KEY_VERSION = "1";
process.env.NOTES_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 7).toString("base64");

const dbDir = mkdtempSync(join(tmpdir(), "notes-tree-"));
process.env.TURSO_DATABASE_URL = `file:${join(dbDir, "notes.db")}`;

describe("folders service", () => {
  let createFolderForUser: typeof import("./folders-service").createFolderForUser;
  let deleteFolderForUser: typeof import("./folders-service").deleteFolderForUser;
  let renameFolderForUser: typeof import("./folders-service").renameFolderForUser;
  let createNoteForUser: typeof import("./notes-service").createNoteForUser;
  let listTreeForUser: typeof import("./tree-service").listTreeForUser;
  let resetTursoClientForTests: typeof import("./turso").resetTursoClientForTests;
  let createFolderForSession: typeof import("./folder-action").createFolderForSession;
  let renameFolderForSession: typeof import("./folder-action").renameFolderForSession;

  before(async () => {
    ({ createFolderForUser, deleteFolderForUser, renameFolderForUser } =
      await import("./folders-service"));
    ({ createNoteForUser } = await import("./notes-service"));
    ({ listTreeForUser } = await import("./tree-service"));
    ({ resetTursoClientForTests } = await import("./turso"));
    ({ createFolderForSession, renameFolderForSession } = await import(
      "./folder-action"
    ));
    resetTursoClientForTests();
  });

  after(() => {
    resetTursoClientForTests();
  });

  it("lets concurrent folder and note creates succeed on an unmigrated DB", async () => {
    const userId = "user-cold-migrate";
    const [folderA, folderB, noteA, noteB] = await Promise.all([
      createFolderForUser(userId, null),
      createFolderForUser(userId, null),
      createNoteForUser(userId),
      createNoteForUser(userId),
    ]);

    assert.equal(folderA.ok, true);
    assert.equal(folderB.ok, true);
    assert.equal(noteA.ok, true);
    assert.equal(noteB.ok, true);
    if (!folderA.ok || !folderB.ok || !noteA.ok || !noteB.ok) {
      return;
    }

    const names = [
      folderA.data.name,
      folderB.data.name,
      noteA.data.title,
      noteB.data.title,
    ].sort();
    assert.deepEqual(names, [
      "untitled",
      "untitled 1",
      "untitled 2",
      "untitled 3",
    ]);
  });

  it("rejects createFolder and renameFolder before Turso writes when session is denied", async () => {
    process.env.AUTH_ALLOWED_GITHUB_LOGINS = "e2e-user";
    process.env.AUTH_ALLOWED_GITHUB_IDS = "42";

    const missing = await createFolderForSession(null);
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.code, "UNAUTHORIZED");
    }

    const deniedSession = {
      user: { id: "99", name: "intruder" },
      expires: new Date(Date.now() + 60_000).toISOString(),
    } as Session;
    const forbidden = await createFolderForSession(deniedSession);
    assert.equal(forbidden.ok, false);
    if (!forbidden.ok) {
      assert.equal(forbidden.code, "FORBIDDEN");
    }

    const renamed = await renameFolderForSession(null, "folder-1", "Nope");
    assert.equal(renamed.ok, false);
    if (!renamed.ok) {
      assert.equal(renamed.code, "UNAUTHORIZED");
    }

    const deniedTree = await listTreeForUser("99");
    assert.equal(deniedTree.folders.length, 0);
    assert.equal(deniedTree.notes.length, 0);
  });

  it("rejects empty rename values", async () => {
    const created = await createFolderForUser("user-1", null);
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const renamed = await renameFolderForUser(
      "user-1",
      created.data.id,
      "   ",
    );
    assert.equal(renamed.ok, false);
    if (!renamed.ok) {
      assert.equal(renamed.code, "INVALID_NAME");
    }
  });

  it("allocates untitled and untitled 1 for concurrent root creates", async () => {
    const otherUser = "user-concurrent";
    const [first, second] = await Promise.all([
      createFolderForUser(otherUser, null),
      createFolderForUser(otherUser, null),
    ]);
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    if (!first.ok || !second.ok) {
      return;
    }
    const names = [first.data.name, second.data.name].sort();
    assert.deepEqual(names, ["untitled", "untitled 1"]);
  });

  it("deletes nested folders and notes in the subtree", async () => {
    const owner = "user-delete";
    const parent = await createFolderForUser(owner, null);
    assert.equal(parent.ok, true);
    if (!parent.ok) {
      return;
    }
    const child = await createFolderForUser(owner, parent.data.id);
    assert.equal(child.ok, true);
    if (!child.ok) {
      return;
    }
    const note = await createNoteForUser(owner, { folderId: child.data.id });
    assert.equal(note.ok, true);

    const deleted = await deleteFolderForUser(owner, parent.data.id);
    assert.equal(deleted.ok, true);

    const tree = await listTreeForUser(owner);
    assert.equal(tree.folders.length, 0);
    assert.equal(tree.notes.length, 0);
  });
});
