"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

const BlockNoteEditorInner = dynamic(
  () => import("./block-note-editor-inner"),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex min-h-[280px] flex-1 items-center justify-center p-6 text-sm text-zinc-500"
        data-testid="note-editor-loading"
      >
        Loading editor…
      </div>
    ),
  },
);

export function BlockNoteEditor(
  props: ComponentProps<typeof BlockNoteEditorInner>,
) {
  return <BlockNoteEditorInner {...props} />;
}