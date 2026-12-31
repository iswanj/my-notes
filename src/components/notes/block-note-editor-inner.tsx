"use client";

import "@blocknote/mantine/style.css";

import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { saveNote } from "@/app/notes/actions";
import type { NoteDetail } from "@/lib/notes/types";

// Markdown export is lossy for some block types (tables, nested structures).
// blocks_json in the encrypted envelope is the source of truth when reopening.

const SAVE_DEBOUNCE_MS = 650;

type BlockNoteEditorInnerProps = {
  note: NoteDetail;
  focusOnMount?: boolean;
  onFocused?: () => void;
  onNoteSaved: () => void;
  onRequestDelete: () => void;
  onSaveError?: (message: string) => void;
};

export default function BlockNoteEditorInner({
  note,
  focusOnMount = false,
  onFocused,
  onNoteSaved,
  onRequestDelete,
  onSaveError,
}: BlockNoteEditorInnerProps) {
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteIdRef = useRef(note.id);
  const unsavedChangesRef = useRef(false);

  const uploadFile = useCallback(
    async (file: File) => {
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
    },
    [],
  );

  const initialContent = useMemo(() => {
    if (note.blocksJson) {
      try {
        const parsed = JSON.parse(note.blocksJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // fall through
      }
    }
    return undefined;
  }, [note.blocksJson]);

  const editor = useCreateBlockNote(
    {
      uploadFile,
      initialContent,
    },
    [note.id, initialContent],
  );

  const hydratedNoteIdRef = useRef<string | null>(null);

  useEffect(() => {
    noteIdRef.current = note.id;
  }, [note.id]);

  useEffect(() => {
    if (hydratedNoteIdRef.current === note.id) {
      return;
    }
    hydratedNoteIdRef.current = note.id;
    if (initialContent) {
      return;
    }
    const blocks =
      note.markdown.trim().length > 0
        ? editor.tryParseMarkdownToBlocks(note.markdown)
        : [{ type: "paragraph" as const, content: "" }];
    editor.replaceBlocks(editor.document, blocks);
  }, [editor, initialContent, note.id, note.markdown]);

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

  const flushSave = useCallback(
    async (noteId: string = noteIdRef.current) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      const markdown = editor.blocksToMarkdownLossy(editor.document);
      const blocksJson = JSON.stringify(editor.document);
      try {
        await saveNote(noteId, { markdown, blocksJson });
        unsavedChangesRef.current = false;
        onNoteSaved();
      } catch {
        onSaveError?.("Could not save note. Changes are kept until you retry.");
      }
    },
    [editor, onNoteSaved, onSaveError],
  );

  useEffect(() => {
    const unsubscribe = editor.onChange(() => {
      unsavedChangesRef.current = true;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
      }
      saveTimer.current = setTimeout(() => {
        void flushSave();
      }, SAVE_DEBOUNCE_MS);
    });
    return () => {
      unsubscribe();
    };
  }, [editor, flushSave]);

  useEffect(() => {
    const noteId = note.id;
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (unsavedChangesRef.current) {
        void flushSave(noteId);
      }
    };
  }, [note.id, flushSave]);

  return (
    <section
      className="flex min-h-0 flex-1 flex-col"
      aria-label="Note content"
      data-testid="note-editor"
    >
      <div className="flex items-center justify-end gap-3 border-b border-zinc-800 px-4 py-2">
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