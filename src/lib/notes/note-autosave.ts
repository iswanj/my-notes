import type { ActionResult } from "./tree-types";
import type { SaveNoteResult } from "./types";

export const SAVE_DEBOUNCE_MS = 650;

export type NoteSaveStatus = "saved" | "dirty" | "saving" | "error";

export type NoteEditorSnapshot = {
  markdown: string;
  blocksJson: string;
};

export type NoteSaveSnapshot = NoteEditorSnapshot & {
  clientRevision: number;
};

export type NoteSaveFn = (
  noteId: string,
  snapshot: NoteSaveSnapshot,
  baseRevision: number,
) => Promise<ActionResult<SaveNoteResult>>;

export type NoteAutosaveListeners = {
  onStatus?: (noteId: string, status: NoteSaveStatus) => void;
  onSaved?: (result: SaveNoteResult) => void;
  onSaveStart?: (noteId: string) => void;
};

type NoteRecord = {
  baseRevision: number;
  clientRevision: number;
  dirty: boolean;
  hydrated: boolean;
  inFlight: boolean;
  pending: NoteSaveSnapshot | null;
  status: NoteSaveStatus;
  waiters: Array<() => void>;
};

function emptyRecord(baseRevision: number): NoteRecord {
  return {
    baseRevision,
    clientRevision: 0,
    dirty: false,
    hydrated: false,
    inFlight: false,
    pending: null,
    status: "saved",
    waiters: [],
  };
}

export function saveStatusLabel(status: NoteSaveStatus): string {
  switch (status) {
    case "dirty":
      return "Unsaved changes";
    case "saving":
      return "Saving...";
    case "error":
      return "Could not save note.";
    default:
      return "Saved";
  }
}

export class NoteAutosaveController {
  private readonly notes = new Map<string, NoteRecord>();
  private readonly deleted = new Set<string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly stash = new Map<string, NoteEditorSnapshot>();
  private activeNoteId: string | null = null;
  private serialize: ((noteId: string) => NoteEditorSnapshot | null) | null =
    null;
  private saveCount = 0;

  constructor(
    private readonly save: NoteSaveFn,
    private listeners: NoteAutosaveListeners = {},
    private readonly debounceMs = SAVE_DEBOUNCE_MS,
  ) {}

  setListeners(listeners: NoteAutosaveListeners): void {
    this.listeners = listeners;
  }

  setSerialize(
    serialize: ((noteId: string) => NoteEditorSnapshot | null) | null,
  ): void {
    this.serialize = serialize;
  }

  setActiveNoteId(noteId: string | null): void {
    this.activeNoteId = noteId;
  }

  getActiveNoteId(): string | null {
    return this.activeNoteId;
  }

  getSaveCount(): number {
    return this.saveCount;
  }

  seed(noteId: string, contentRevision: number): void {
    if (this.deleted.has(noteId)) {
      return;
    }
    const existing = this.notes.get(noteId);
    if (!existing) {
      this.notes.set(noteId, emptyRecord(contentRevision));
      return;
    }
    if (contentRevision > existing.baseRevision) {
      existing.baseRevision = contentRevision;
    }
  }

  markHydrated(noteId: string): void {
    const record = this.ensure(noteId);
    record.hydrated = true;
    if (!record.dirty && !record.inFlight && record.status !== "error") {
      record.status = "saved";
      this.emitStatus(noteId);
    }
  }

  onUserChange(noteId: string): void {
    if (this.deleted.has(noteId)) {
      return;
    }
    const record = this.notes.get(noteId);
    if (!record?.hydrated) {
      return;
    }
    record.clientRevision += 1;
    record.dirty = true;
    if (!record.inFlight) {
      record.status = "dirty";
      this.emitStatus(noteId);
    }
    this.restartTimer(noteId);
  }

  getStatus(noteId: string): NoteSaveStatus {
    return this.notes.get(noteId)?.status ?? "saved";
  }

  getBaseRevision(noteId: string): number {
    return this.notes.get(noteId)?.baseRevision ?? 0;
  }

  getClientRevision(noteId: string): number {
    return this.notes.get(noteId)?.clientRevision ?? 0;
  }

  isDeleted(noteId: string): boolean {
    return this.deleted.has(noteId);
  }

  isSaveInFlight(noteId: string): boolean {
    return Boolean(this.notes.get(noteId)?.inFlight);
  }

  acknowledgeExternalSave(
    noteId: string,
    result: Pick<SaveNoteResult, "contentRevision" | "clientRevision">,
  ): void {
    if (this.deleted.has(noteId)) {
      return;
    }
    const record = this.notes.get(noteId);
    if (!record) {
      return;
    }
    if (result.contentRevision > record.baseRevision) {
      record.baseRevision = result.contentRevision;
    }
    if (record.inFlight) {
      return;
    }
    if (
      noteId === this.activeNoteId &&
      result.clientRevision === record.clientRevision
    ) {
      record.dirty = false;
      record.pending = null;
      record.status = "saved";
      this.emitStatus(noteId);
    }
  }

  hasUnsavedWork(noteId?: string | null): boolean {
    if (noteId) {
      const record = this.notes.get(noteId);
      return Boolean(
        record && (record.dirty || record.inFlight || record.pending),
      );
    }
    for (const record of this.notes.values()) {
      if (record.dirty || record.inFlight || record.pending) {
        return true;
      }
    }
    return false;
  }

  stashSnapshot(noteId: string, snapshot: NoteEditorSnapshot): void {
    if (this.deleted.has(noteId)) {
      return;
    }
    this.stash.set(noteId, snapshot);
  }

  takeStash(noteId: string): NoteEditorSnapshot | null {
    const snapshot = this.stash.get(noteId) ?? null;
    this.stash.delete(noteId);
    return snapshot;
  }

  peekStash(noteId: string): NoteEditorSnapshot | null {
    return this.stash.get(noteId) ?? null;
  }

  markDeleted(noteId: string): void {
    this.deleted.add(noteId);
    this.clearTimer(noteId);
    const record = this.notes.get(noteId);
    if (record) {
      record.pending = null;
      record.dirty = false;
      this.resolveWaiters(record);
    }
    this.notes.delete(noteId);
    this.stash.delete(noteId);
  }

  async waitForIdle(noteId: string): Promise<void> {
    const record = this.notes.get(noteId);
    // Dirty-but-not-in-flight is idle for waiters. A failed save may leave
    // `pending` set for Retry; that must not hang note-switch waiters.
    if (!record || !record.inFlight) {
      return;
    }
    await new Promise<void>((resolve) => {
      record.waiters.push(resolve);
    });
  }

  async flush(
    noteId: string,
    snapshot?: NoteEditorSnapshot | null,
  ): Promise<boolean> {
    this.clearTimer(noteId);
    if (this.deleted.has(noteId)) {
      return true;
    }
    const record = this.notes.get(noteId);
    if (!record) {
      return true;
    }
    if (!record.dirty && !record.pending && !record.inFlight) {
      return record.status !== "error";
    }
    const live = snapshot ?? this.serialize?.(noteId) ?? this.stash.get(noteId);
    if (!live && !record.pending) {
      return !record.dirty;
    }
    const payload: NoteSaveSnapshot = {
      markdown: (live ?? record.pending)!.markdown,
      blocksJson: (live ?? record.pending)!.blocksJson,
      clientRevision: record.clientRevision,
    };
    return this.enqueue(noteId, payload);
  }

  async retry(noteId: string): Promise<boolean> {
    const record = this.ensure(noteId);
    record.dirty = true;
    return this.flush(noteId);
  }

  dispose(): void {
    for (const noteId of this.timers.keys()) {
      this.clearTimer(noteId);
    }
  }

  private ensure(noteId: string): NoteRecord {
    const existing = this.notes.get(noteId);
    if (existing) {
      return existing;
    }
    const created = emptyRecord(0);
    this.notes.set(noteId, created);
    return created;
  }

  private restartTimer(noteId: string): void {
    this.clearTimer(noteId);
    const timer = setTimeout(() => {
      this.timers.delete(noteId);
      void this.flush(noteId);
    }, this.debounceMs);
    this.timers.set(noteId, timer);
  }

  private clearTimer(noteId: string): void {
    const timer = this.timers.get(noteId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(noteId);
    }
  }

  private emitStatus(noteId: string): void {
    const record = this.notes.get(noteId);
    if (!record) {
      return;
    }
    this.listeners.onStatus?.(noteId, record.status);
  }

  private resolveWaiters(record: NoteRecord): void {
    const waiters = record.waiters.splice(0);
    for (const waiter of waiters) {
      waiter();
    }
  }

  private async enqueue(
    noteId: string,
    snapshot: NoteSaveSnapshot,
  ): Promise<boolean> {
    if (this.deleted.has(noteId)) {
      return true;
    }
    const record = this.ensure(noteId);
    if (record.inFlight) {
      record.pending = snapshot;
      record.dirty = true;
      return true;
    }

    record.inFlight = true;
    record.pending = null;
    record.status = "saving";
    this.saveCount += 1;
    this.listeners.onSaveStart?.(noteId);
    this.emitStatus(noteId);

    let result: ActionResult<SaveNoteResult>;
    try {
      result = await this.save(noteId, snapshot, record.baseRevision);
    } catch {
      result = {
        ok: false,
        code: "SERVER_ERROR",
        message: "Could not save note.",
      };
    }

    record.inFlight = false;

    if (this.deleted.has(noteId)) {
      this.resolveWaiters(record);
      return true;
    }

    if (result.ok) {
      record.baseRevision = result.data.contentRevision;
      this.listeners.onSaved?.(result.data);
      const pending = record.pending;
      record.pending = null;
      if (pending) {
        // A flush was requested during flight. Write that latest snapshot
        // immediately with the updated baseRevision, still one request at a time.
        const saved = await this.enqueue(noteId, pending);
        this.resolveWaiters(record);
        return saved;
      }
      if (record.clientRevision > snapshot.clientRevision) {
        // User typed during flight, but no flush was requested. Leave debounce
        // (or a later explicit flush) in charge instead of starting a save storm.
        record.dirty = true;
        if (noteId === this.activeNoteId) {
          record.status = "dirty";
          this.emitStatus(noteId);
        }
        this.resolveWaiters(record);
        return true;
      }
      if (noteId === this.activeNoteId) {
        record.dirty = false;
        record.status = "saved";
        this.emitStatus(noteId);
      }
      this.resolveWaiters(record);
      return true;
    }

    if (
      result.code === "STALE_REVISION" &&
      typeof result.contentRevision === "number"
    ) {
      record.baseRevision = result.contentRevision;
    }
    record.dirty = true;
    record.status = "error";
    record.pending = record.pending ?? snapshot;
    this.emitStatus(noteId);
    this.resolveWaiters(record);
    return false;
  }
}
