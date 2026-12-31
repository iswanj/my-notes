"use client";

import { BlockNoteEditor } from "@/components/notes/block-note-editor";
import type { NoteDetail } from "@/lib/notes/types";

type NoteEditorPaneProps = {
  loading: boolean;
  error: string | null;
  saveError: string | null;
  note: NoteDetail | null;
  focusOnMount: boolean;
  onFocused: () => void;
  onNoteSaved: () => void;
  onSaveError: (message: string) => void;
  onRequestDelete: () => void;
};

export function NoteEditorPane({
  loading,
  error,
  saveError,
  note,
  focusOnMount,
  onFocused,
  onNoteSaved,
  onSaveError,
  onRequestDelete,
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
        <>
          {saveError ? (
            <p
              className="border-b border-amber-900 bg-amber-950/40 px-4 py-2 text-sm text-amber-100"
              role="status"
            >
              {saveError}
            </p>
          ) : null}
          <BlockNoteEditor
            key={note.id}
            note={note}
            focusOnMount={focusOnMount}
            onFocused={onFocused}
            onNoteSaved={onNoteSaved}
            onSaveError={onSaveError}
            onRequestDelete={onRequestDelete}
          />
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-sm text-zinc-400">
          <p>Select a note or create one with Add note.</p>
        </div>
      )}
    </main>
  );
}
