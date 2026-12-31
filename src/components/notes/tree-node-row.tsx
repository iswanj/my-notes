"use client";

import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Pencil,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { treeDisplayTitle, type TreeNodeKind } from "@/lib/notes/tree-types";

export type TreeNodeRowProps = {
  id: string;
  kind: TreeNodeKind;
  name: string;
  depth: number;
  expanded?: boolean;
  selected: boolean;
  current: boolean;
  editing: boolean;
  onToggleExpand?: () => void;
  onSelect: () => void;
  onStartRename: () => void;
  onCommitRename: (nextName: string) => void;
  onCancelRename: () => void;
  onDeleteFolder?: () => void;
};

const rowButtonClass =
  "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm text-zinc-100 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300";

export function TreeNodeRow({
  id,
  kind,
  name,
  depth,
  expanded = false,
  selected,
  current,
  editing,
  onToggleExpand,
  onSelect,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onDeleteFolder,
}: TreeNodeRowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(name);
  const skipBlurRef = useRef(false);
  const label = treeDisplayTitle(name);

  useEffect(() => {
    if (!editing) {
      return;
    }
    skipBlurRef.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  function commitOrCancel(fromBlur: boolean) {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === name.trim()) {
      onCancelRename();
      return;
    }
    if (fromBlur || trimmed !== name.trim()) {
      onCommitRename(trimmed);
    }
  }

  return (
    <div
      className={`group flex items-center gap-0.5 rounded-md pr-1 ${
        current
          ? "bg-zinc-800"
          : selected
            ? "ring-1 ring-inset ring-zinc-600"
            : "hover:bg-zinc-900"
      }`}
      style={{ paddingLeft: `${depth * 12 + 4}px` }}
      data-tree-id={id}
      data-tree-kind={kind}
    >
      {kind === "folder" ? (
        <button
          type="button"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-300 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
          aria-label={expanded ? "Collapse folder" : "Expand folder"}
          aria-expanded={expanded}
          onClick={(event) => {
            event.stopPropagation();
            onToggleExpand?.();
          }}
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden />
          )}
        </button>
      ) : (
        <span className="inline-flex h-7 w-7 shrink-0" aria-hidden />
      )}

      {editing ? (
        <input
          key={`${id}-rename`}
          ref={inputRef}
          value={draft}
          aria-label={kind === "folder" ? "Rename folder" : "Rename note"}
          className="min-w-0 flex-1 rounded-md border border-zinc-600 bg-zinc-950 px-1.5 py-1 text-sm text-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
          onChange={(event) => setDraft(event.target.value)}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              skipBlurRef.current = true;
              commitOrCancel(false);
            }
            if (event.key === "Escape") {
              event.preventDefault();
              skipBlurRef.current = true;
              onCancelRename();
            }
          }}
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false;
              return;
            }
            commitOrCancel(true);
          }}
        />
      ) : (
        <button
          type="button"
          className={rowButtonClass}
          aria-current={current ? "true" : undefined}
          data-testid={kind === "note" ? "tree-note" : "tree-folder"}
          onClick={onSelect}
        >
          {kind === "folder" ? (
            <Folder className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
          ) : (
            <FileText className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
          )}
          <span className="truncate">{label}</span>
        </button>
      )}

      <button
        type="button"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 opacity-100 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
        aria-label={kind === "folder" ? "Rename folder" : "Rename note"}
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onStartRename();
        }}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
      </button>

      {kind === "folder" && onDeleteFolder ? (
        <button
          type="button"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 opacity-100 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
          aria-label="Delete folder"
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onDeleteFolder();
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
