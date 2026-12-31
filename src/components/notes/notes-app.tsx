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

import {
  createNote,
  deleteNote,
  getNote,
  importLegacyNotes,
  listNotes,
} from "@/app/notes/actions";
import { DeleteNoteDialog } from "@/components/notes/delete-note-dialog";
import { BlockNoteEditor } from "@/components/notes/block-note-editor";
import { MigrationDialog } from "@/components/notes/migration-dialog";
import { NotesList } from "@/components/notes/notes-list";
import { UserMenu } from "@/components/auth/user-menu";
import {
  clearLegacyIndexedDb,
  isMigrationDismissed,
  isMigrationDone,
  markMigrationDismissed,
  markMigrationDone,
  readLegacyIndexedDbNotes,
} from "@/lib/notes/legacy-import";
import { displayTitle } from "@/lib/notes/types";
import type { NoteDetail, NoteListItem } from "@/lib/notes/types";

type NotesAppProps = {
  user: {
    name?: string | null;
    image?: string | null;
    login?: string | null;
  };
  initialNotes: NoteListItem[];
};

export function NotesApp({ user, initialNotes }: NotesAppProps) {
  const [notes, setNotes] = useState<NoteListItem[]>(initialNotes);
  const loading = false;
  const noteList = useMemo(() => notes ?? [], [notes]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNote, setSelectedNote] = useState<NoteDetail | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const newNoteButtonRef = useRef<HTMLButtonElement>(null);
  const [focusEditorNoteId, setFocusEditorNoteId] = useState<string | null>(
    null,
  );

  const [migrationOpen, setMigrationOpen] = useState(false);
  const [migrationCount, setMigrationCount] = useState(0);
  const [migrationBusy, setMigrationBusy] = useState(false);

  const refreshNotes = useCallback(async () => {
    const list = await listNotes();
    setNotes(list);
    return list;
  }, []);

  useEffect(() => {
    if (isMigrationDone() || isMigrationDismissed()) {
      return;
    }
    void readLegacyIndexedDbNotes().then((legacy) => {
      if (legacy.length > 0) {
        setMigrationCount(legacy.length);
        setMigrationOpen(true);
      }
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

  useEffect(() => {
    if (!effectiveSelectedId) {
      startTransition(() => {
        setSelectedNote(null);
        setEditorLoading(false);
      });
      return;
    }
    let cancelled = false;
    startTransition(() => {
      setEditorLoading(true);
    });
    // Load full decrypted note when selection changes (server-side decrypt).
    void getNote(effectiveSelectedId)
      .then((detail) => {
        if (!cancelled) {
          startTransition(() => {
            setSelectedNote(detail);
            setEditorLoading(false);
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          startTransition(() => {
            setSelectedNote(null);
            setEditorLoading(false);
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveSelectedId]);

  const handleNewNote = useCallback(async () => {
    const created = await createNote();
    const list = await refreshNotes();
    const nextId = list.some((note) => note.id === created.id)
      ? created.id
      : (list[0]?.id ?? created.id);
    setFocusEditorNoteId(nextId);
    setSelectedId(nextId);
    setSelectedNote(created);
    setEditorLoading(false);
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
    setSaveError(null);
    void refreshNotes();
  }, [refreshNotes]);

  const handleImport = useCallback(async () => {
    setMigrationBusy(true);
    try {
      const legacy = await readLegacyIndexedDbNotes();
      if (legacy.length > 0) {
        await importLegacyNotes(
          legacy.map((note) => ({
            title: note.title,
            content: note.content,
            updatedAt: note.updatedAt,
          })),
        );
        await clearLegacyIndexedDb();
        markMigrationDone();
      }
      setMigrationOpen(false);
      await refreshNotes();
    } finally {
      setMigrationBusy(false);
    }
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
          {loading || editorLoading ? (
            <div
              className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-500"
              aria-live="polite"
            >
              Loading notes…
            </div>
          ) : selectedNote ? (
            <>
              {saveError ? (
                <p
                  className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
                  role="status"
                >
                  {saveError}
                </p>
              ) : null}
              <BlockNoteEditor
                key={selectedNote.id}
                note={selectedNote}
                focusOnMount={focusEditorNoteId === selectedNote.id}
                onFocused={() => {
                  if (focusEditorNoteId === selectedNote.id) {
                    setFocusEditorNoteId(null);
                  }
                }}
                onNoteSaved={handleNoteSaved}
                onSaveError={setSaveError}
                onRequestDelete={() => setDeleteOpen(true)}
              />
            </>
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

      <MigrationDialog
        open={migrationOpen}
        noteCount={migrationCount}
        busy={migrationBusy}
        onImport={() => void handleImport()}
        onDismiss={() => {
          setMigrationOpen(false);
        }}
        onDontAskAgain={() => {
          markMigrationDismissed();
          setMigrationOpen(false);
        }}
      />
    </div>
  );
}