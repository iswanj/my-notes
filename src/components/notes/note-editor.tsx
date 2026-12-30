"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { upsertNote } from "@/lib/notes/notes-repository";
import type { Note } from "@/lib/notes/types";

type NoteEditorProps = {
  note: Note;
  titleInputRef?: React.RefObject<HTMLInputElement | null>;
  focusTitleOnMount?: boolean;
  onTitleFocused?: () => void;
  onNoteSaved: () => void;
  onRequestDelete: () => void;
};

const SAVE_DEBOUNCE_MS = 400;

export function NoteEditor({
  note,
  titleInputRef,
  focusTitleOnMount = false,
  onTitleFocused,
  onNoteSaved,
  onRequestDelete,
}: NoteEditorProps) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!focusTitleOnMount) {
      return;
    }
    titleInputRef?.current?.focus();
    onTitleFocused?.();
  }, [focusTitleOnMount, onTitleFocused, titleInputRef]);

  const scheduleSave = useCallback(
    (nextTitle: string, nextContent: string) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }
      saveTimer.current = setTimeout(() => {
        void (async () => {
          await upsertNote({
            ...note,
            title: nextTitle,
            content: nextContent,
          });
          onNoteSaved();
        })();
      }, SAVE_DEBOUNCE_MS);
    },
    [note, onNoteSaved],
  );

  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }
    };
  }, []);

  return (
    <section
      className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:p-6"
      aria-label="Note editor"
    >
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="note-title" className="sr-only">
          Note title
        </label>
        <input
          ref={titleInputRef}
          id="note-title"
          type="text"
          className="flex-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-lg font-semibold text-zinc-900 outline-none ring-zinc-400 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
          placeholder="Title"
          value={title}
          onChange={(event) => {
            const nextTitle = event.target.value;
            setTitle(nextTitle);
            scheduleSave(nextTitle, content);
          }}
        />
        <button
          type="button"
          className="shrink-0 rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          onClick={onRequestDelete}
        >
          Delete
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <label htmlFor="note-body" className="sr-only">
          Note body
        </label>
        <textarea
          id="note-body"
          className="min-h-[240px] flex-1 resize-y rounded-md border border-zinc-200 bg-white px-3 py-2 text-base leading-relaxed text-zinc-800 outline-none ring-zinc-400 focus:ring-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 md:min-h-[320px]"
          placeholder="Write your note…"
          value={content}
          onChange={(event) => {
            const nextContent = event.target.value;
            setContent(nextContent);
            scheduleSave(title, nextContent);
          }}
        />
      </div>
    </section>
  );
}