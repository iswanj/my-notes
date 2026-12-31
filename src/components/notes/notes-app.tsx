"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
} from "react";

import { DeleteNoteDialog } from "@/components/notes/delete-note-dialog";
import { NoteEditor } from "@/components/notes/note-editor";
import { NotesList } from "@/components/notes/notes-list";
import {
  createNote,
  deleteNote,
  listNotes,
} from "@/lib/notes/notes-repository";
import { UserMenu } from "@/components/auth/user-menu";
import { displayTitle } from "@/lib/notes/types";

type NotesAppProps = {
  user: {
    name?: string | null;
    image?: string | null;
    login?: string | null;
  };
};

export function NotesApp({ user }: NotesAppProps) {
  const [notes, setNotes] = useState<Awaited<ReturnType<typeof listNotes>> | null>(
    null,
  );
  const loading = notes === null;
  const noteList = useMemo(() => notes ?? [], [notes]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const newNoteButtonRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [focusTitleNoteId, setFocusTitleNoteId] = useState<string | null>(null);

  const refreshNotes = useCallback(
    async (options?: { immediate?: boolean }) => {
      const list = await listNotes();
      if (options?.immediate) {
        setNotes(list);
      } else {
        startTransition(() => {
          setNotes(list);
        });
      }
      return list;
    },
    [],
  );

  useEffect(() => {
    void listNotes()
      .then((list) => {
        startTransition(() => {
          setNotes(list);
        });
      })
      .catch(() => {
        startTransition(() => {
          setNotes([]);
        });
      });
  }, []);

  const effectiveSelectedId = useMemo(() => {
    if (loading || noteList.length === 0) {
      return null;
    }
    if (selectedId && noteList.some((note) => note.id === selectedId)) {
      return selectedId;
    }
    return noteList[0]?.id ?? null;
  }, [loading, noteList, selectedId]);

  const selectedNote =
    noteList.find((note) => note.id === effectiveSelectedId) ?? null;

  const handleNewNote = useCallback(async () => {
    const created = await createNote();
    const list = await refreshNotes({ immediate: true });
    const nextId = list.some((note) => note.id === created.id)
      ? created.id
      : (list[0]?.id ?? created.id);
    setFocusTitleNoteId(nextId);
    setSelectedId(nextId);
  }, [refreshNotes]);

  const handleConfirmDelete = useCallback(async () => {
    if (!selectedNote) {
      setDeleteOpen(false);
      return;
    }
    const removedId = selectedNote.id;
    await deleteNote(removedId);
    setDeleteOpen(false);
    const list = await refreshNotes();
    const remaining = list.filter((note) => note.id !== removedId);
    setSelectedId(remaining[0]?.id ?? null);
    requestAnimationFrame(() => {
      if (remaining.length > 0) {
        return;
      }
      newNoteButtonRef.current?.focus();
    });
  }, [refreshNotes, selectedNote]);

  const handleNoteSaved = useCallback(() => {
    void refreshNotes();
  }, [refreshNotes]);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 font-sans text-zinc-900 dark:bg-black dark:text-zinc-50">
      <header className="flex items-center justify-between gap-4 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-lg font-semibold tracking-tight">Notes</h1>
        <div className="flex items-center gap-3">
          <UserMenu user={user} />
          <button
            ref={newNoteButtonRef}
            type="button"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            onClick={() => void handleNewNote()}
          >
            New Note
          </button>
          <Link
            href="/factory"
            className="hidden text-sm text-zinc-600 underline hover:text-zinc-900 sm:inline dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Factory board
          </Link>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex w-full flex-col border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 md:w-80 md:shrink-0 md:border-b-0 md:border-r lg:w-96">
          <NotesList
            notes={noteList}
            selectedId={effectiveSelectedId}
            loading={loading}
            onSelect={setSelectedId}
          />
        </aside>

        <main className="flex min-h-[280px] min-w-0 flex-1 flex-col bg-white dark:bg-zinc-950">
          {loading ? (
            <div
              className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-500"
              aria-live="polite"
            >
              Loading…
            </div>
          ) : selectedNote ? (
            <NoteEditor
              key={selectedNote.id}
              note={selectedNote}
              titleInputRef={titleInputRef}
              focusTitleOnMount={focusTitleNoteId === selectedNote.id}
              onNoteSaved={handleNoteSaved}
              onRequestDelete={() => setDeleteOpen(true)}
              onTitleFocused={() => {
                if (focusTitleNoteId === selectedNote.id) {
                  setFocusTitleNoteId(null);
                }
              }}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
              <p>Select a note from the list or create a new one.</p>
            </div>
          )}
        </main>
      </div>

      <DeleteNoteDialog
        open={deleteOpen}
        noteTitle={
          selectedNote ? displayTitle(selectedNote) : "Untitled"
        }
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}