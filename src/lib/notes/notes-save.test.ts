import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

process.env.TURSO_AUTH_TOKEN = "";
process.env.NOTES_ENCRYPTION_ACTIVE_KEY_VERSION = "1";
process.env.NOTES_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 9).toString("base64");

const dbDir = mkdtempSync(join(tmpdir(), "notes-save-"));
process.env.TURSO_DATABASE_URL = `file:${join(dbDir, "notes.db")}`;

describe("note save revisions", () => {
  let createNoteForUser: typeof import("./notes-service").createNoteForUser;
  let getNoteForUser: typeof import("./notes-service").getNoteForUser;
  let saveNoteForUser: typeof import("./notes-service").saveNoteForUser;
  let resetTursoClientForTests: typeof import("./turso").resetTursoClientForTests;
  let getTursoClient: typeof import("./turso").getTursoClient;
  let decryptNotePayload: typeof import("./crypto").decryptNotePayload;

  before(async () => {
    ({ createNoteForUser, getNoteForUser, saveNoteForUser } = await import(
      "./notes-service"
    ));
    ({ resetTursoClientForTests, getTursoClient } = await import("./turso"));
    ({ decryptNotePayload } = await import("./crypto"));
    resetTursoClientForTests();
  });

  after(() => {
    resetTursoClientForTests();
  });

  it("exposes contentRevision 0 on create and get", async () => {
    const created = await createNoteForUser("user-rev");
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    assert.equal(created.data.contentRevision, 0);
    const loaded = await getNoteForUser("user-rev", created.data.id);
    assert.ok(loaded);
    assert.equal(loaded?.contentRevision, 0);
  });

  it("increments content_revision and rejects a mismatched baseRevision", async () => {
    const created = await createNoteForUser("user-stale");
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const first = await saveNoteForUser("user-stale", created.data.id, {
      markdown: "first body",
      blocksJson: '[{"type":"paragraph","content":"first body"}]',
      baseRevision: 0,
      clientRevision: 1,
    });
    assert.equal(first.ok, true);
    if (!first.ok) {
      return;
    }
    assert.equal(first.data.contentRevision, 1);

    const db = await getTursoClient();
    const before = await db.execute({
      sql: `SELECT ciphertext, iv, key_version, content_revision FROM notes WHERE id = ?`,
      args: [created.data.id],
    });
    const beforeRow = before.rows[0] as Record<string, unknown>;

    const stale = await saveNoteForUser("user-stale", created.data.id, {
      markdown: "stale overwrite",
      blocksJson: '[{"type":"paragraph","content":"stale overwrite"}]',
      baseRevision: 0,
      clientRevision: 2,
    });
    assert.equal(stale.ok, false);
    if (stale.ok) {
      return;
    }
    assert.equal(stale.code, "STALE_REVISION");
    if (stale.code === "STALE_REVISION") {
      assert.equal(stale.contentRevision, 1);
    }

    const after = await db.execute({
      sql: `SELECT ciphertext, iv, key_version, content_revision FROM notes WHERE id = ?`,
      args: [created.data.id],
    });
    const afterRow = after.rows[0] as Record<string, unknown>;
    assert.equal(Number(afterRow.content_revision), 1);
    assert.deepEqual(afterRow.ciphertext, beforeRow.ciphertext);

    const payload = decryptNotePayload({
      ciphertext: afterRow.ciphertext as Uint8Array,
      iv: afterRow.iv as Uint8Array,
      key_version: Number(afterRow.key_version),
    });
    assert.equal(payload.markdown, "first body");
  });

  it("does not recreate a deleted note", async () => {
    const created = await createNoteForUser("user-missing");
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    const { deleteNoteForUser } = await import("./notes-service");
    await deleteNoteForUser("user-missing", created.data.id);
    const saved = await saveNoteForUser("user-missing", created.data.id, {
      markdown: "should not revive",
      blocksJson: "[]",
      baseRevision: 0,
      clientRevision: 1,
    });
    assert.equal(saved.ok, false);
    if (!saved.ok) {
      assert.equal(saved.code, "NOT_FOUND");
    }
    const loaded = await getNoteForUser("user-missing", created.data.id);
    assert.equal(loaded, null);
  });
});
