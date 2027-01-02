"use client";

import { BlockNoteEditor } from "@/components/notes/block-note-editor";
import type { NoteEditorApi } from "@/components/notes/block-note-editor-inner";
import type { NoteSaveStatus } from "@/lib/notes/note-autosave";
import type { NoteDetail } from "@/lib/notes/types";

type NoteEditorPaneProps = {
  loading: boolean;
  error: string | null;
  note: NoteDetail | null;
  restoreBlocksJson?: string | null;
  saveStatus: NoteSaveStatus;
  saveCount: number;
  focusOnMount: boolean;
  onFocused: () => void;
  onHydrated: () => void;
  onUserChange: () => void;
  onBlurFlush: () => void;
  onRetry: () => void;
  onRequestDelete: () => void;
  registerEditorApi: (api: NoteEditorApi | null) => void;
};

export function NoteEditorPane({
  loading,
  error,
  note,
  restoreBlocksJson = null,
  saveStatus,
  saveCount,
  focusOnMount,
  onFocused,
  onHydrated,
  onUserChange,
  onBlurFlush,
  onRetry,
  onRequestDelete,
  registerEditorApi,
}: NoteEditorPaneProps) {
  return (
    <main
      className="flex min-h-[280px] min-w-0 flex-1 flex-col bg-zinc-950 text-zinc-50"
      data-testid="note-editor-pane"
    >
      {loading ? (
        <div
          className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-400"
          aria-live="polite"
        >
          Loading notes…
        </div>
      ) : error ? (
        <div
          className="flex flex-1 items-center justify-center p-6 text-center text-sm text-amber-200"
          role="status"
        >
          {error}
        </div>
      ) : note ? (
        <BlockNoteEditor
          key={note.id}
          note={note}
          restoreBlocksJson={restoreBlocksJson}
          saveStatus={saveStatus}
          saveCount={saveCount}
          focusOnMount={focusOnMount}
          onFocused={onFocused}
          onHydrated={onHydrated}
          onUserChange={onUserChange}
          onBlurFlush={onBlurFlush}
          onRetry={onRetry}
          onRequestDelete={onRequestDelete}
          registerEditorApi={registerEditorApi}
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-sm text-zinc-400">
          <p>Select a note or create one with Add note.</p>
        </div>
      )}
    </main>
  );
}
