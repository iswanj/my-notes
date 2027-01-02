import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  NoteAutosaveController,
  type NoteSaveSnapshot,
} from "./note-autosave";
import type { ActionResult } from "./tree-types";
import type { SaveNoteResult } from "./types";

function okSave(
  noteId: string,
  snapshot: NoteSaveSnapshot,
  baseRevision: number,
): ActionResult<SaveNoteResult> {
  return {
    ok: true,
    data: {
      id: noteId,
      updatedAt: new Date().toISOString(),
      snippet: snapshot.markdown,
      titleDerived: "untitled",
      contentRevision: baseRevision + 1,
      clientRevision: snapshot.clientRevision,
    },
  };
}

describe("NoteAutosaveController", () => {
  it("ignores hydration changes and does not enqueue a save", async () => {
    let saves = 0;
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      saves += 1;
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.onUserChange("n1");
    await controller.flush("n1", { markdown: "hydrated", blocksJson: "[]" });
    assert.equal(saves, 0);
    assert.equal(controller.getClientRevision("n1"), 0);
  });

  it("keeps one save in flight and writes the pending snapshot with the new baseRevision", async () => {
    const bases: number[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let started = 0;
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      started += 1;
      bases.push(base);
      if (started === 1) {
        await firstGate;
      }
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.setSerialize(() => ({
      markdown: "second",
      blocksJson: '["second"]',
    }));
    controller.onUserChange("n1");
    const firstFlush = controller.flush("n1", {
      markdown: "first",
      blocksJson: '["first"]',
    });
    controller.onUserChange("n1");
    const queued = controller.flush("n1", {
      markdown: "second",
      blocksJson: '["second"]',
    });
    assert.equal(started, 1);
    releaseFirst?.();
    await firstFlush;
    await queued;
    await controller.waitForIdle("n1");
    assert.deepEqual(bases, [0, 1]);
    assert.equal(controller.getBaseRevision("n1"), 2);
    assert.equal(controller.getStatus("n1"), "saved");
  });

  it("advances baseRevision even when the response clientRevision is stale", async () => {
    const bases: number[] = [];
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      bases.push(base);
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.onUserChange("n1");
    const staleSnapshot = {
      markdown: "old",
      blocksJson: "[]",
    };
    const flushPromise = controller.flush("n1", staleSnapshot);
    controller.onUserChange("n1");
    controller.setSerialize(() => ({ markdown: "new", blocksJson: "[]" }));
    await flushPromise;
    await controller.waitForIdle("n1");
    assert.equal(controller.getBaseRevision("n1"), 1);
    assert.equal(controller.getClientRevision("n1"), 2);
    assert.equal(controller.getStatus("n1"), "dirty");
    await controller.flush("n1");
    await controller.waitForIdle("n1");
    assert.deepEqual(bases, [0, 1]);
    assert.equal(controller.getBaseRevision("n1"), 2);
    assert.equal(controller.getClientRevision("n1"), 2);
    assert.equal(controller.getStatus("n1"), "saved");
  });

  it("does not start a second save after a bare onUserChange during flight", async () => {
    let started = 0;
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      started += 1;
      if (started === 1) {
        await firstGate;
      }
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.setSerialize(() => ({
      markdown: "typed-during-flight",
      blocksJson: '["typed-during-flight"]',
    }));
    controller.onUserChange("n1");
    const firstFlush = controller.flush("n1", {
      markdown: "first",
      blocksJson: '["first"]',
    });
    controller.onUserChange("n1");
    assert.equal(started, 1);
    releaseFirst?.();
    await firstFlush;
    await controller.waitForIdle("n1");
    assert.equal(started, 1);
    assert.equal(controller.getBaseRevision("n1"), 1);
    assert.equal(controller.getStatus("n1"), "dirty");
    assert.equal(controller.hasUnsavedWork("n1"), true);
  });

  it("marks dirty after flight even when serialize is unavailable, then flush writes the latest snapshot", async () => {
    const payloads: string[] = [];
    const bases: number[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let started = 0;
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      started += 1;
      payloads.push(snapshot.markdown);
      bases.push(base);
      if (started === 1) {
        await firstGate;
      }
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.setSerialize(() => null);
    controller.onUserChange("n1");
    const firstFlush = controller.flush("n1", {
      markdown: "first",
      blocksJson: '["first"]',
    });
    controller.onUserChange("n1");
    releaseFirst?.();
    await firstFlush;
    await controller.waitForIdle("n1");
    assert.equal(started, 1);
    assert.equal(controller.getStatus("n1"), "dirty");
    assert.equal(controller.getBaseRevision("n1"), 1);
    controller.setSerialize(() => ({
      markdown: "latest",
      blocksJson: '["latest"]',
    }));
    await controller.flush("n1");
    await controller.waitForIdle("n1");
    assert.deepEqual(payloads, ["first", "latest"]);
    assert.deepEqual(bases, [0, 1]);
    assert.equal(controller.getStatus("n1"), "saved");
  });

  it("does not hang waitForIdle when the note is dirty but not in flight", async () => {
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.onUserChange("n1");
    await controller.waitForIdle("n1");
    assert.equal(controller.getStatus("n1"), "dirty");
  });

  it("refreshes baseRevision on STALE_REVISION without applying body fields", async () => {
    const controller = new NoteAutosaveController(async () => ({
      ok: false,
      code: "STALE_REVISION",
      message: "Could not save note.",
      contentRevision: 7,
    }));
    controller.seed("n1", 3);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.onUserChange("n1");
    const saved = await controller.flush("n1", {
      markdown: "local",
      blocksJson: '["local"]',
    });
    assert.equal(saved, false);
    assert.equal(controller.getBaseRevision("n1"), 7);
    assert.equal(controller.getStatus("n1"), "error");
  });

  it("ignores late saves for deleted ids", async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let saved = 0;
    const controller = new NoteAutosaveController(
      async (noteId, snapshot, base) => {
        await gate;
        return okSave(noteId, snapshot, base);
      },
      {
        onSaved: () => {
          saved += 1;
        },
      },
    );
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.onUserChange("n1");
    const flushPromise = controller.flush("n1", {
      markdown: "gone",
      blocksJson: "[]",
    });
    controller.markDeleted("n1");
    release?.();
    await flushPromise;
    assert.equal(saved, 0);
    assert.equal(controller.isDeleted("n1"), true);
  });

  it("acknowledges an external unload save without requiring another write", async () => {
    let saves = 0;
    const controller = new NoteAutosaveController(async (noteId, snapshot, base) => {
      saves += 1;
      return okSave(noteId, snapshot, base);
    });
    controller.seed("n1", 0);
    controller.setActiveNoteId("n1");
    controller.markHydrated("n1");
    controller.onUserChange("n1");
    controller.acknowledgeExternalSave("n1", {
      contentRevision: 1,
      clientRevision: 1,
    });
    assert.equal(controller.getBaseRevision("n1"), 1);
    assert.equal(controller.getStatus("n1"), "saved");
    assert.equal(controller.hasUnsavedWork("n1"), false);
    const flushed = await controller.flush("n1", {
      markdown: "already saved",
      blocksJson: "[]",
    });
    assert.equal(flushed, true);
    assert.equal(saves, 0);
  });
});
