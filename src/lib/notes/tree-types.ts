export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: string;
      message: string;
      contentRevision?: number;
    };

export type TreeFolder = {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  updatedAt: string;
};

export type TreeNote = {
  id: string;
  folderId: string | null;
  title: string;
  snippet: string;
  updatedAt: string;
};

export type TreePayload = {
  folders: TreeFolder[];
  notes: TreeNote[];
};

export type TreeNodeKind = "folder" | "note";

export function treeDisplayTitle(title: string): string {
  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : "untitled";
}
