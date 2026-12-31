"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  startTransition,
} from "react";

import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  getNote,
  importLegacyNotes,
  listTree,
  renameFolder,
  renameNote,
} from "@/app/notes/actions";
import { DeleteNoteDialog } from "@/components/notes/delete-note-dialog";
import { MigrationDialog } from "@/components/notes/migration-dialog";
import { NoteEditorPane } from "@/components/notes/note-editor-pane";
import { NotesSidebar } from "@/components/notes/notes-sidebar";
import { WorkspaceHeader } from "@/components/notes/workspace-header";
import {
  clearLegacyIndexedDb,
  isMigrationDismissed,
  isMigrationDone,
  markMigrationDismissed,
  markMigrationDone,
  readLegacyIndexedDbNotes,
} from "@/lib/notes/legacy-import";
import { displayTitle } from "@/lib/notes/types";
import type { NoteDetail } from "@/lib/notes/types";
import type { TreeFolder, TreeNote, TreePayload } from "@/lib/notes/tree-types";

type NotesAppProps = {
  initialTree: TreePayload;
};

export function NotesApp({ initialTree }: NotesAppProps) {
  const [folders, setFolders] = useState<TreeFolder[]>(initialTree.folders);
  const [notes, setNotes] = useState<TreeNote[]>(initialTree.notes);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    () => new Set(initialTree.folders.map((folder) => folder.id)),
  );
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState<NoteDetail | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [focusEditorNoteId, setFocusEditorNoteId] = useState<string | null>(
    null,
  );

  const [migrationOpen, setMigrationOpen] = useState(false);
  const [migrationCount, setMigrationCount] = useState(0);
  const [migrationBusy, setMigrationBusy] = useState(false);

  const applyTree = useCallback((tree: TreePayload) => {
    setFolders(tree.folders);
    setNotes(tree.notes);
    setExpandedFolderIds((current) => {
      const next = new Set(current);
      for (const folder of tree.folders) {
        if (!current.has(folder.id) && current.size === 0) {
          next.add(folder.id);
        }
      }
      return next.size === 0
        ? new Set(tree.folders.map((folder) => folder.id))
        : next;
    });
  }, []);

  const refreshTree = useCallback(async () => {
    const result = await listTree();
    if (!result.ok) {
      setTreeError(result.message);
      return null;
    }
    applyTree(result.data);
    return result.data;
  }, [applyTree]);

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
    if (notes.length === 0) {
      return null;
    }
    if (selectedNoteId && notes.some((note) => note.id === selectedNoteId)) {
      return selectedNoteId;
    }
    return notes[0]?.id ?? null;
  }, [notes, selectedNoteId]);

  useEffect(() => {
    if (!effectiveSelectedId) {
      startTransition(() => {
        setSelectedNote(null);
        setEditorError(null);
      });
      return;
    }
    if (selectedNote?.id === effectiveSelectedId) {
      return;
    }
    let cancelled = false;
    startTransition(() => {
      setEditorError(null);
    });
    void getNote(effectiveSelectedId)
      .then((detail) => {
        if (!cancelled) {
          startTransition(() => {
            setSelectedNote(detail);
            setEditorError(detail ? null : "Could not load that note.");
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          startTransition(() => {
            setSelectedNote(null);
            setEditorError("Could not load that note.");
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveSelectedId, selectedNote?.id]);

  const addParentId = selectedFolderId;

  const handleAddFolder = useCallback(async () => {
    setTreeError(null);
    if (addParentId) {
      setExpandedFolderIds((current) => new Set(current).add(addParentId));
    }
    const result = await createFolder({ parentId: addParentId });
    if (!result.ok) {
      setTreeError(result.message);
      return;
    }
    setFolders((current) => [...current, result.data]);
    setExpandedFolderIds((current) => new Set(current).add(result.data.id));
  }, [addParentId]);

  const handleAddNote = useCallback(async () => {
    setTreeError(null);
    const result = await createNote({ folderId: addParentId });
    if (!result.ok) {
      setTreeError(result.message);
      return;
    }
    const created = result.data;
    const treeNote: TreeNote = {
      id: created.id,
      folderId: created.folderId,
      title: created.title,
      snippet: created.snippet,
      updatedAt: created.updatedAt,
    };
    setNotes((current) => [treeNote, ...current.filter((n) => n.id !== created.id)]);
    if (addParentId) {
      setExpandedFolderIds((current) => new Set(current).add(addParentId));
    }
    setFocusEditorNoteId(created.id);
    setSelectedNoteId(created.id);
    setSelectedNote(created);
    setEditorError(null);
    setSidebarOpen(false);
  }, [addParentId]);

  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      const confirmed = window.confirm(
        "Delete this folder and everything inside it?",
      );
      if (!confirmed) {
        return;
      }
      setTreeError(null);
      const previousFolders = folders;
      const previousNotes = notes;
      const subtreeIds = new Set<string>([folderId]);
      let added = true;
      while (added) {
        added = false;
        for (const folder of folders) {
          if (
            folder.parentId &&
            subtreeIds.has(folder.parentId) &&
            !subtreeIds.has(folder.id)
          ) {
            subtreeIds.add(folder.id);
            added = true;
          }
        }
      }
      setFolders((current) =>
        current.filter((folder) => !subtreeIds.has(folder.id)),
      );
      setNotes((current) =>
        current.filter(
          (note) => !note.folderId || !subtreeIds.has(note.folderId),
        ),
      );
      if (selectedFolderId && subtreeIds.has(selectedFolderId)) {
        setSelectedFolderId(null);
      }
      const selectedNoteFolder = notes.find(
        (note) => note.id === selectedNoteId,
      )?.folderId;
      if (selectedNoteFolder && subtreeIds.has(selectedNoteFolder)) {
        setSelectedNoteId(null);
        setSelectedNote(null);
      }
      const result = await deleteFolder({ id: folderId });
      if (!result.ok) {
        setFolders(previousFolders);
        setNotes(previousNotes);
        setTreeError(result.message);
      }
    },
    [folders, notes, selectedFolderId, selectedNoteId],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!selectedNote) {
      setDeleteOpen(false);
      return;
    }
    const removedId = selectedNote.id;
    await deleteNote(removedId);
    setDeleteOpen(false);
    const tree = await refreshTree();
    const remaining = (tree?.notes ?? notes).filter(
      (note) => note.id !== removedId,
    );
    setSelectedNoteId(remaining[0]?.id ?? null);
    if (remaining.length === 0) {
      document
        .querySelector<HTMLButtonElement>('[aria-label="Add note"]')
        ?.focus();
    }
  }, [notes, refreshTree, selectedNote]);

  const handleNoteSaved = useCallback(() => {
    setSaveError(null);
    void refreshTree();
    const noteId = selectedNote?.id;
    if (!noteId) {
      return;
    }
    void getNote(noteId).then((detail) => {
      if (detail) {
        setSelectedNote((current) =>
          current?.id === detail.id ? detail : current,
        );
      }
    });
  }, [refreshTree, selectedNote?.id]);

  const handleCommitRename = useCallback(
    async (nodeId: string, kind: "folder" | "note", name: string) => {
      setEditingNodeId(null);
      setTreeError(null);
      if (kind === "folder") {
        const previous = folders;
        setFolders((current) =>
          current.map((folder) =>
            folder.id === nodeId ? { ...folder, name } : folder,
          ),
        );
        const result = await renameFolder({ id: nodeId, name });
        if (!result.ok) {
          setFolders(previous);
          setTreeError(result.message);
        }
        return;
      }
      const previous = notes;
      setNotes((current) =>
        current.map((note) =>
          note.id === nodeId ? { ...note, title: name } : note,
        ),
      );
      const result = await renameNote({ id: nodeId, title: name });
      if (!result.ok) {
        setNotes(previous);
        setTreeError(result.message);
      }
    },
    [folders, notes],
  );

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
      await refreshTree();
    } finally {
      setMigrationBusy(false);
    }
  }, [refreshTree]);

  const selectedTreeNote = notes.find((note) => note.id === effectiveSelectedId);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 font-sans text-zinc-50 [color-scheme:dark]">
      <WorkspaceHeader
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
      />

      {treeError ? (
        <p
          className="border-b border-amber-900 bg-amber-950/40 px-4 py-2 text-sm text-amber-100"
          role="status"
        >
          {treeError}
        </p>
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        {sidebarOpen ? (
          <button
            type="button"
            className="absolute inset-0 z-30 bg-black/50 md:hidden"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}

        <div
          className={`absolute inset-y-0 left-0 z-40 w-80 max-w-[85vw] border-r border-zinc-800 bg-zinc-950 md:static md:z-0 md:flex md:w-80 md:max-w-none ${
            sidebarOpen ? "flex" : "hidden md:flex"
          }`}
        >
          <NotesSidebar
            folders={folders}
            notes={notes}
            expandedFolderIds={expandedFolderIds}
            selectedFolderId={selectedFolderId}
            selectedNoteId={effectiveSelectedId}
            editingNodeId={editingNodeId}
            onAddFolder={() => void handleAddFolder()}
            onAddNote={() => void handleAddNote()}
            onToggleFolder={(folderId) => {
              setExpandedFolderIds((current) => {
                const next = new Set(current);
                if (next.has(folderId)) {
                  next.delete(folderId);
                } else {
                  next.add(folderId);
                }
                return next;
              });
            }}
            onSelectFolder={(folderId) => {
              setSelectedFolderId(folderId);
              setEditingNodeId(null);
            }}
            onSelectNote={(noteId) => {
              const note = notes.find((item) => item.id === noteId);
              setSelectedNoteId(noteId);
              setSelectedFolderId(note?.folderId ?? null);
              setEditingNodeId(null);
              setSidebarOpen(false);
            }}
            onStartRename={(nodeId) => {
              setEditingNodeId(nodeId);
            }}
            onCommitRename={(nodeId, kind, name) => {
              void handleCommitRename(nodeId, kind, name);
            }}
            onCancelRename={() => setEditingNodeId(null)}
            onDeleteFolder={(folderId) => {
              void handleDeleteFolder(folderId);
            }}
          />
        </div>

        <NoteEditorPane
          loading={
            Boolean(effectiveSelectedId) &&
            !editorError &&
            selectedNote?.id !== effectiveSelectedId
          }
          error={editorError}
          saveError={saveError}
          note={selectedNote}
          focusOnMount={focusEditorNoteId === selectedNote?.id}
          onFocused={() => {
            if (focusEditorNoteId === selectedNote?.id) {
              setFocusEditorNoteId(null);
            }
          }}
          onNoteSaved={handleNoteSaved}
          onSaveError={setSaveError}
          onRequestDelete={() => setDeleteOpen(true)}
        />
      </div>

      <DeleteNoteDialog
        open={deleteOpen}
        noteTitle={
          selectedTreeNote
            ? selectedTreeNote.title
            : selectedNote
              ? displayTitle(selectedNote)
              : "untitled"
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
