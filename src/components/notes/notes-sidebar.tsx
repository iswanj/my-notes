"use client";

import { FilePlus2, FolderPlus } from "lucide-react";

import { TreeNodeRow } from "@/components/notes/tree-node-row";
import type { TreeFolder, TreeNote } from "@/lib/notes/tree-types";

type NotesSidebarProps = {
  folders: TreeFolder[];
  notes: TreeNote[];
  expandedFolderIds: Set<string>;
  selectedFolderId: string | null;
  selectedNoteId: string | null;
  editingNodeId: string | null;
  onAddFolder: () => void;
  onAddNote: () => void;
  onToggleFolder: (folderId: string) => void;
  onSelectFolder: (folderId: string) => void;
  onSelectNote: (noteId: string) => void;
  onStartRename: (nodeId: string) => void;
  onCommitRename: (nodeId: string, kind: "folder" | "note", name: string) => void;
  onCancelRename: () => void;
  onDeleteFolder: (folderId: string) => void;
};

const addButtonClass =
  "inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-200 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300";

function childFolders(folders: TreeFolder[], parentId: string | null) {
  return folders.filter((folder) => folder.parentId === parentId);
}

function childNotes(notes: TreeNote[], folderId: string | null) {
  return notes
    .filter((note) => note.folderId === folderId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function NotesSidebar({
  folders,
  notes,
  expandedFolderIds,
  selectedFolderId,
  selectedNoteId,
  editingNodeId,
  onAddFolder,
  onAddNote,
  onToggleFolder,
  onSelectFolder,
  onSelectNote,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onDeleteFolder,
}: NotesSidebarProps) {
  const empty = folders.length === 0 && notes.length === 0;

  return (
    <aside
      className="flex h-full w-full flex-col bg-zinc-950 text-zinc-50 md:w-80 md:shrink-0"
      data-testid="notes-sidebar"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">
          Workspace
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={addButtonClass}
            aria-label="Add folder"
            onClick={onAddFolder}
          >
            <FolderPlus className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            className={addButtonClass}
            aria-label="Add note"
            onClick={onAddNote}
          >
            <FilePlus2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {empty ? (
          <p className="px-2 py-6 text-center text-sm text-zinc-400">
            No folders or notes yet
          </p>
        ) : (
          <TreeBranch
            parentId={null}
            depth={0}
            folders={folders}
            notes={notes}
            expandedFolderIds={expandedFolderIds}
            selectedFolderId={selectedFolderId}
            selectedNoteId={selectedNoteId}
            editingNodeId={editingNodeId}
            onToggleFolder={onToggleFolder}
            onSelectFolder={onSelectFolder}
            onSelectNote={onSelectNote}
            onStartRename={onStartRename}
            onCommitRename={onCommitRename}
            onCancelRename={onCancelRename}
            onDeleteFolder={onDeleteFolder}
          />
        )}
      </div>
    </aside>
  );
}

function TreeBranch({
  parentId,
  depth,
  folders,
  notes,
  expandedFolderIds,
  selectedFolderId,
  selectedNoteId,
  editingNodeId,
  onToggleFolder,
  onSelectFolder,
  onSelectNote,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onDeleteFolder,
}: {
  parentId: string | null;
  depth: number;
  folders: TreeFolder[];
  notes: TreeNote[];
  expandedFolderIds: Set<string>;
  selectedFolderId: string | null;
  selectedNoteId: string | null;
  editingNodeId: string | null;
  onToggleFolder: (folderId: string) => void;
  onSelectFolder: (folderId: string) => void;
  onSelectNote: (noteId: string) => void;
  onStartRename: (nodeId: string) => void;
  onCommitRename: (nodeId: string, kind: "folder" | "note", name: string) => void;
  onCancelRename: () => void;
  onDeleteFolder: (folderId: string) => void;
}) {
  const nestedFolders = childFolders(folders, parentId);
  const nestedNotes = childNotes(notes, parentId);

  return (
    <ul className="flex flex-col gap-0.5" role={depth === 0 ? "tree" : "group"}>
      {nestedFolders.map((folder) => {
        const expanded = expandedFolderIds.has(folder.id);
        return (
          <li
            key={folder.id}
            role="treeitem"
            aria-expanded={expanded}
            aria-selected={selectedFolderId === folder.id}
          >
            <TreeNodeRow
              key={`${folder.id}-${editingNodeId === folder.id ? "edit" : "view"}`}
              id={folder.id}
              kind="folder"
              name={folder.name}
              depth={depth}
              expanded={expanded}
              selected={selectedFolderId === folder.id}
              current={false}
              editing={editingNodeId === folder.id}
              onToggleExpand={() => onToggleFolder(folder.id)}
              onSelect={() => onSelectFolder(folder.id)}
              onStartRename={() => onStartRename(folder.id)}
              onCommitRename={(name) => onCommitRename(folder.id, "folder", name)}
              onCancelRename={onCancelRename}
              onDeleteFolder={() => onDeleteFolder(folder.id)}
            />
            {expanded ? (
              <TreeBranch
                parentId={folder.id}
                depth={depth + 1}
                folders={folders}
                notes={notes}
                expandedFolderIds={expandedFolderIds}
                selectedFolderId={selectedFolderId}
                selectedNoteId={selectedNoteId}
                editingNodeId={editingNodeId}
                onToggleFolder={onToggleFolder}
                onSelectFolder={onSelectFolder}
                onSelectNote={onSelectNote}
                onStartRename={onStartRename}
                onCommitRename={onCommitRename}
                onCancelRename={onCancelRename}
                onDeleteFolder={onDeleteFolder}
              />
            ) : null}
          </li>
        );
      })}
      {nestedNotes.map((note) => (
        <li
          key={note.id}
          role="treeitem"
          aria-selected={selectedNoteId === note.id}
        >
          <TreeNodeRow
            key={`${note.id}-${editingNodeId === note.id ? "edit" : "view"}`}
            id={note.id}
            kind="note"
            name={note.title}
            depth={depth}
            selected={selectedNoteId === note.id}
            current={selectedNoteId === note.id}
            editing={editingNodeId === note.id}
            onSelect={() => onSelectNote(note.id)}
            onStartRename={() => onStartRename(note.id)}
            onCommitRename={(name) => onCommitRename(note.id, "note", name)}
            onCancelRename={onCancelRename}
          />
        </li>
      ))}
    </ul>
  );
}
