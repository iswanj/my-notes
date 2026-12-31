export type NoteListItem = {
  id: string;
  title: string;
  snippet: string;
  updatedAt: string;
};

export type NoteDetail = NoteListItem & {
  markdown: string;
  blocksJson: string | null;
};

/** @deprecated use NoteListItem — kept for displayTitle helper */
export type Note = NoteListItem & { content: string };

export function displayTitle(note: Pick<NoteListItem, "title">): string {
  const trimmed = note.title.trim();
  return trimmed.length > 0 ? trimmed : "Untitled";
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