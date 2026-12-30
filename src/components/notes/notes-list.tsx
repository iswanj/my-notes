"use client";

import {
  displayTitle,
  formatUpdatedAt,
  snippet,
  type Note,
} from "@/lib/notes/types";

type NotesListProps = {
  notes: Note[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
};

export function NotesList({
  notes,
  selectedId,
  onSelect,
  loading,
}: NotesListProps) {
  if (loading) {
    return (
      <div
        className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-500"
        aria-live="polite"
      >
        Loading notes…
      </div>
    );
  }

  if (notes.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">No notes yet</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-500">
          Create your first note to get started.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
      {notes.map((note) => {
        const selected = note.id === selectedId;
        return (
          <li key={note.id}>
            <button
              type="button"
              className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-zinc-400 dark:hover:bg-zinc-900 ${
                selected ? "bg-zinc-100 dark:bg-zinc-900/80" : ""
              }`}
              aria-current={selected ? "true" : undefined}
              onClick={() => onSelect(note.id)}
            >
              <span className="truncate font-medium text-zinc-900 dark:text-zinc-50">
                {displayTitle(note)}
              </span>
              {snippet(note.content) ? (
                <span className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                  {snippet(note.content)}
                </span>
              ) : null}
              <span className="text-xs text-zinc-500 dark:text-zinc-500">
                {formatUpdatedAt(note.updatedAt)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}