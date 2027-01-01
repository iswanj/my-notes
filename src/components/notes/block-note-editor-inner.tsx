"use client";

import "@blocknote/mantine/style.css";

import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  saveStatusLabel,
  type NoteEditorSnapshot,
  type NoteSaveStatus,
} from "@/lib/notes/note-autosave";
import type { NoteDetail } from "@/lib/notes/types";

// Markdown export is lossy for some block types (tables, nested structures).
// blocks_json in the encrypted envelope is the source of truth when reopening.

export type NoteEditorApi = {
  serialize: () => NoteEditorSnapshot;
  restore: (blocksJson: string) => void;
};

type BlockNoteEditorInnerProps = {
  note: NoteDetail;
  restoreBlocksJson?: string | null;
  saveStatus: NoteSaveStatus;
  saveCount: number;
  focusOnMount?: boolean;
  onFocused?: () => void;
  onHydrated: () => void;
  onUserChange: () => void;
  onBlurFlush: () => void;
  onRetry: () => void;
  onRequestDelete: () => void;
  registerEditorApi: (api: NoteEditorApi | null) => void;
};

function parseBlocksJson(blocksJson: string | null): unknown[] | undefined {
  if (!blocksJson) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(blocksJson) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // fall through
  }
  return undefined;
}

function isEditorUiTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(
    target.closest('[data-testid="note-editor"]') ||
      target.closest(".bn-container") ||
      target.closest(".bn-drag-handle-menu") ||
      target.closest(".bn-suggestion-menu") ||
      target.closest(".bn-toolbar") ||
      target.closest("[data-floating-ui-portal]") ||
      target.closest(".mantine-Popover-dropdown") ||
      target.closest(".mantine-Menu-dropdown"),
  );
}

export default function BlockNoteEditorInner({
  note,
  restoreBlocksJson = null,
  saveStatus,
  saveCount,
  focusOnMount = false,
  onFocused,
  onHydrated,
  onUserChange,
  onBlurFlush,
  onRetry,
  onRequestDelete,
  registerEditorApi,
}: BlockNoteEditorInnerProps) {
  const noteIdRef = useRef(note.id);
  const hydratedRef = useRef(false);
  const onUserChangeRef = useRef(onUserChange);
  const onHydratedRef = useRef(onHydrated);
  const onBlurFlushRef = useRef(onBlurFlush);

  useEffect(() => {
    onUserChangeRef.current = onUserChange;
    onHydratedRef.current = onHydrated;
    onBlurFlushRef.current = onBlurFlush;
  }, [onBlurFlush, onHydrated, onUserChange]);

  const uploadFile = useCallback(async (file: File) => {
    const formData = new FormData();
    formData.set("noteId", noteIdRef.current);
    formData.set("file", file);
    const response = await fetch("/api/notes/images", {
      method: "POST",
      body: formData,
    });
    const payload = (await response.json()) as {
      url?: string;
      error?: string;
    };
    if (!response.ok || !payload.url) {
      throw new Error(payload.error ?? "Image upload failed");
    }
    return payload.url;
  }, []);

  const initialContent = useMemo(
    () => parseBlocksJson(restoreBlocksJson ?? note.blocksJson),
    // Initial content is mount-only for this note id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.id],
  );

  const editor = useCreateBlockNote(
    {
      uploadFile,
      initialContent: initialContent as never,
    },
    [note.id, uploadFile],
  );

  useEffect(() => {
    noteIdRef.current = note.id;
  }, [note.id]);

  useEffect(() => {
    hydratedRef.current = false;
    if (!initialContent) {
      const blocks =
        note.markdown.trim().length > 0
          ? editor.tryParseMarkdownToBlocks(note.markdown)
          : [{ type: "paragraph" as const, content: "" }];
      editor.replaceBlocks(editor.document, blocks);
    }
    if (restoreBlocksJson) {
      const restored = parseBlocksJson(restoreBlocksJson);
      if (restored) {
        editor.replaceBlocks(editor.document, restored as never);
      }
    }
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      if (cancelled) {
        return;
      }
      hydratedRef.current = true;
      onHydratedRef.current();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
    // Hydrate once per editor instance / note id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, note.id]);

  useEffect(() => {
    if (!focusOnMount) {
      return;
    }
    const root = document.querySelector<HTMLElement>(
      '[data-testid="note-editor"] .bn-editor',
    );
    root?.focus();
    onFocused?.();
  }, [focusOnMount, onFocused, note.id]);

  useEffect(() => {
    registerEditorApi({
      serialize: () => ({
        markdown: editor.blocksToMarkdownLossy(editor.document),
        blocksJson: JSON.stringify(editor.document),
      }),
      restore: (blocksJson: string) => {
        const restored = parseBlocksJson(blocksJson);
        if (restored) {
          editor.replaceBlocks(editor.document, restored as never);
        }
      },
    });
    return () => {
      registerEditorApi(null);
    };
  }, [editor, registerEditorApi]);

  useEffect(() => {
    const unsubscribe = editor.onChange(() => {
      if (!hydratedRef.current) {
        return;
      }
      onUserChangeRef.current();
    });
    return () => {
      unsubscribe();
    };
  }, [editor]);

  return (
    <section
      className="flex min-h-0 flex-1 flex-col"
      aria-label="Note content"
      data-testid="note-editor"
      data-save-count={saveCount}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (event.currentTarget.contains(next as Node | null)) {
          return;
        }
        if (isEditorUiTarget(next)) {
          return;
        }
        onBlurFlushRef.current();
      }}
    >
      <div className="flex items-center justify-end gap-3 border-b border-zinc-800 px-4 py-2">
        <span
          className="mr-auto text-xs text-zinc-400"
          data-testid="note-save-status"
          aria-live="polite"
        >
          {saveStatusLabel(saveStatus)}
        </span>
        {saveStatus === "error" ? (
          <button
            type="button"
            className="shrink-0 rounded-md border border-amber-800 px-3 py-2 text-sm font-medium text-amber-100 hover:bg-amber-950/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
        <button
          type="button"
          className="shrink-0 rounded-md border border-red-900 px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-950/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
          onClick={onRequestDelete}
        >
          Delete
        </button>
      </div>
      <div className="flex min-h-[280px] min-w-0 flex-1 flex-col px-2 py-2 md:min-h-[320px] md:px-4">
        <BlockNoteView editor={editor} theme="dark" />
      </div>
    </section>
  );
}
