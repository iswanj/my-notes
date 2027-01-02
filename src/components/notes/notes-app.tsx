"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
  saveNote,
} from "@/app/notes/actions";
import { DeleteNoteDialog } from "@/components/notes/delete-note-dialog";
import { MigrationDialog } from "@/components/notes/migration-dialog";
import type { NoteEditorApi } from "@/components/notes/block-note-editor-inner";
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
import {
  NoteAutosaveController,
  type NoteEditorSnapshot,
  type NoteSaveStatus,
} from "@/lib/notes/note-autosave";
import { displayTitle } from "@/lib/notes/types";
import type { NoteDetail, SaveNoteResult } from "@/lib/notes/types";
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
  const [treeError, setTreeError] = useState<string | null>(null);
  const [focusEditorNoteId, setFocusEditorNoteId] = useState<string | null>(
    null,
  );
  const [saveStatus, setSaveStatus] = useState<NoteSaveStatus>("saved");
  const [saveCount, setSaveCount] = useState(0);
  const [restoreBlocksJson, setRestoreBlocksJson] = useState<string | null>(
    null,
  );

  const [migrationOpen, setMigrationOpen] = useState(false);
  const [migrationCount, setMigrationCount] = useState(0);
  const [migrationBusy, setMigrationBusy] = useState(false);

  const editorApiRef = useRef<NoteEditorApi | null>(null);
  const activeNoteIdRef = useRef<string | null>(null);
  const unloadSaveInFlightRef = useRef(false);

  const patchSavedNote = useCallback((result: SaveNoteResult) => {
    setNotes((current) =>
      current.map((note) =>
        note.id === result.id
          ? { ...note, snippet: result.snippet, updatedAt: result.updatedAt }
          : note,
      ),
    );
  }, []);

  const [controller] = useState(
    () =>
      new NoteAutosaveController(async (noteId, snapshot, baseRevision) =>
        saveNote(noteId, {
          markdown: snapshot.markdown,
          blocksJson: snapshot.blocksJson,
          clientRevision: snapshot.clientRevision,
          baseRevision,
        }),
      ),
  );

  useEffect(() => {
    controller.setListeners({
      onStatus: (noteId, status) => {
        if (noteId === activeNoteIdRef.current) {
          setSaveStatus(status);
        }
      },
      onSaved: (result) => {
        patchSavedNote(result);
      },
      onSaveStart: () => {
        setSaveCount((count) => count + 1);
      },
    });
  }, [controller, patchSavedNote]);

  useEffect(() => {
    controller.setSerialize((noteId) => {
      if (noteId !== activeNoteIdRef.current) {
        return controller.peekStash(noteId);
      }
      return editorApiRef.current?.serialize() ?? controller.peekStash(noteId);
    });
    return () => {
      controller.dispose();
    };
  }, [controller]);

  const registerEditorApi = useCallback((api: NoteEditorApi | null) => {
    editorApiRef.current = api;
  }, []);

  const serializeActive = useCallback((): NoteEditorSnapshot | null => {
    return editorApiRef.current?.serialize() ?? null;
  }, []);

  const flushNote = useCallback(
    async (noteId: string | null) => {
      if (!noteId || controller.isDeleted(noteId)) {
        return true;
      }
      const snapshot =
        noteId === activeNoteIdRef.current
          ? serializeActive()
          : controller.peekStash(noteId);
      const ok = await controller.flush(noteId, snapshot);
      if (!ok && snapshot) {
        controller.stashSnapshot(noteId, snapshot);
      }
      await controller.waitForIdle(noteId);
      return ok;
    },
    [controller, serializeActive],
  );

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
    const nextId = effectiveSelectedId;
    const previousId = activeNoteIdRef.current;
    activeNoteIdRef.current = nextId;
    controller.setActiveNoteId(nextId);

    if (!nextId) {
      startTransition(() => {
        setSelectedNote(null);
        setEditorError(null);
        setSaveStatus("saved");
        setRestoreBlocksJson(null);
      });
      return;
    }

    if (selectedNote?.id === nextId) {
      return;
    }

    let cancelled = false;
    startTransition(() => {
      setEditorError(null);
    });

    void (async () => {
      if (previousId && previousId !== nextId) {
        await flushNote(previousId);
      }
      if (cancelled || activeNoteIdRef.current !== nextId) {
        return;
      }
      await controller.waitForIdle(nextId);
      if (cancelled || activeNoteIdRef.current !== nextId) {
        return;
      }
      try {
        const detail = await getNote(nextId);
        if (cancelled || activeNoteIdRef.current !== nextId) {
          return;
        }
        if (!detail) {
          startTransition(() => {
            setSelectedNote(null);
            setEditorError("Could not load that note.");
          });
          return;
        }
        controller.seed(detail.id, detail.contentRevision);
        const stash = controller.takeStash(detail.id);
        startTransition(() => {
          setSelectedNoteId(detail.id);
          setRestoreBlocksJson(stash?.blocksJson ?? null);
          setSelectedNote(detail);
          setEditorError(null);
          setSaveStatus(stash ? "dirty" : "saved");
        });
      } catch {
        if (!cancelled && activeNoteIdRef.current === nextId) {
          startTransition(() => {
            setSelectedNote(null);
            setEditorError("Could not load that note.");
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [controller, effectiveSelectedId, flushNote, selectedNote]);

  useEffect(() => {
    const flushBestEffort = () => {
      const noteId = activeNoteIdRef.current;
      if (!noteId || !controller.hasUnsavedWork(noteId)) {
        return;
      }
      const snapshot = serializeActive();
      if (controller.isSaveInFlight(noteId) || unloadSaveInFlightRef.current) {
        // Keep a single write path: record the latest snapshot as pending and
        // let the in-flight save finish before another write at this baseRevision.
        if (snapshot) {
          void controller.flush(noteId, snapshot);
        }
        return;
      }
      if (!snapshot) {
        return;
      }
      unloadSaveInFlightRef.current = true;
      const clientRevision = controller.getClientRevision(noteId);
      void fetch("/api/notes/save", {
        method: "POST",
        keepalive: true,
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          noteId,
          markdown: snapshot.markdown,
          blocksJson: snapshot.blocksJson,
          clientRevision,
          baseRevision: controller.getBaseRevision(noteId),
        }),
      })
        .then(async (response) => {
          const payload = (await response.json()) as
            | {
                ok: true;
                data: { contentRevision: number; clientRevision: number };
              }
            | {
                ok: false;
                code?: string;
                contentRevision?: number;
              };
          if (payload.ok) {
            controller.acknowledgeExternalSave(noteId, payload.data);
            return;
          }
          if (
            payload.code === "STALE_REVISION" &&
            typeof payload.contentRevision === "number"
          ) {
            controller.seed(noteId, payload.contentRevision);
          }
        })
        .catch(() => {
          // Best-effort unload; the beforeunload prompt still warns.
        })
        .finally(() => {
          unloadSaveInFlightRef.current = false;
        });
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!controller.hasUnsavedWork()) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
      flushBestEffort();
    };
    const onPageHide = () => {
      flushBestEffort();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushBestEffort();
      }
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [controller, serializeActive]);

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
    await flushNote(activeNoteIdRef.current);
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
    controller.seed(created.id, created.contentRevision);
    setNotes((current) => [treeNote, ...current.filter((n) => n.id !== created.id)]);
    if (addParentId) {
      setExpandedFolderIds((current) => new Set(current).add(addParentId));
    }
    activeNoteIdRef.current = created.id;
    controller.setActiveNoteId(created.id);
    setFocusEditorNoteId(created.id);
    setSelectedNoteId(created.id);
    setRestoreBlocksJson(null);
    setSelectedNote(created);
    setEditorError(null);
    setSaveStatus("saved");
    setSidebarOpen(false);
  }, [addParentId, controller, flushNote]);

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
      const removedNoteIds = notes
        .filter((note) => note.folderId && subtreeIds.has(note.folderId))
        .map((note) => note.id);
      const previousSelectedNoteId = selectedNoteId;
      const previousSelectedNote = selectedNote;
      const previousSelectedFolderId = selectedFolderId;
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
        setSelectedFolderId(previousSelectedFolderId);
        setSelectedNoteId(previousSelectedNoteId);
        setSelectedNote(previousSelectedNote);
        setTreeError(result.message);
        return;
      }
      for (const noteId of removedNoteIds) {
        controller.markDeleted(noteId);
      }
    },
    [controller, folders, notes, selectedFolderId, selectedNote, selectedNoteId],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!selectedNote) {
      setDeleteOpen(false);
      return;
    }
    const removedId = selectedNote.id;
    const deleted = await deleteNote(removedId);
    setDeleteOpen(false);
    if (!deleted) {
      setTreeError("Could not delete that note.");
      return;
    }
    controller.markDeleted(removedId);
    const tree = await refreshTree();
    const remaining = (tree?.notes ?? notes).filter(
      (note) => note.id !== removedId,
    );
    setSelectedNoteId(remaining[0]?.id ?? null);
    setSelectedNote(null);
    if (remaining.length === 0) {
      document
        .querySelector<HTMLButtonElement>('[aria-label="Add note"]')
        ?.focus();
    }
  }, [controller, notes, refreshTree, selectedNote]);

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

  const handleSelectNote = useCallback(
    async (noteId: string) => {
      const note = notes.find((item) => item.id === noteId);
      setSelectedFolderId(note?.folderId ?? null);
      setEditingNodeId(null);
      setSidebarOpen(false);
      if (noteId === activeNoteIdRef.current) {
        return;
      }
      await flushNote(activeNoteIdRef.current);
      setSelectedNoteId(noteId);
    },
    [flushNote, notes],
  );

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
              void handleSelectNote(noteId);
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
          note={selectedNote}
          restoreBlocksJson={restoreBlocksJson}
          saveStatus={saveStatus}
          saveCount={saveCount}
          focusOnMount={focusEditorNoteId === selectedNote?.id}
          onFocused={() => {
            if (focusEditorNoteId === selectedNote?.id) {
              setFocusEditorNoteId(null);
            }
          }}
          onHydrated={() => {
            const noteId = selectedNote?.id;
            if (!noteId) {
              return;
            }
            controller.markHydrated(noteId);
            if (restoreBlocksJson) {
              controller.onUserChange(noteId);
              setRestoreBlocksJson(null);
            } else {
              setSaveStatus(controller.getStatus(noteId));
            }
          }}
          onUserChange={() => {
            const noteId = selectedNote?.id;
            if (noteId) {
              controller.onUserChange(noteId);
            }
          }}
          onBlurFlush={() => {
            const noteId = selectedNote?.id;
            if (noteId) {
              void flushNote(noteId);
            }
          }}
          onRetry={() => {
            const noteId = selectedNote?.id;
            if (noteId) {
              void controller.retry(noteId);
            }
          }}
          onRequestDelete={() => setDeleteOpen(true)}
          registerEditorApi={registerEditorApi}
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
