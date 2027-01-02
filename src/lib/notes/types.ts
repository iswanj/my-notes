export type NoteListItem = {
  id: string;
  title: string;
  snippet: string;
  updatedAt: string;
};

export type NoteDetail = NoteListItem & {
  markdown: string;
  blocksJson: string | null;
  contentRevision: number;
};

export type SaveNoteResult = {
  id: string;
  updatedAt: string;
  snippet: string;
  titleDerived: string;
  contentRevision: number;
  clientRevision: number;
};

/** @deprecated use NoteListItem — kept for displayTitle helper */
export type Note = NoteListItem & { content: string };

function stripAtxHeadingPrefix(title: string): string {
  const match = title.trim().match(/^#{1,6}\s+(.+)$/);
  if (match?.[1]?.trim()) {
    return match[1].trim();
  }
  return title.trim();
}

export function displayTitle(note: Pick<NoteListItem, "title">): string {
  const trimmed = stripAtxHeadingPrefix(note.title);
  return trimmed.length > 0 ? trimmed : "untitled";
}

export function snippet(content: string, maxLen = 100): string {
  const collapsed = content.trim().replace(/\s+/g, " ");
  if (collapsed.length === 0) {
    return "";
  }
  if (collapsed.length <= maxLen) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxLen)}…`;
}

export function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}