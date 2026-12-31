import { connection } from "next/server";
import { NotesApp } from "@/components/notes/notes-app";
import { requireAuthorizedSession } from "@/lib/auth/session";
import { listTreeForUser } from "@/lib/notes/tree-workspace";

export const instant = false;

export default async function ListPage() {
  await connection();
  const session = await requireAuthorizedSession();
  const userId = session.user.id;
  const initialTree = userId
    ? await listTreeForUser(userId)
    : { folders: [], notes: [] };
  return <NotesApp user={session.user} initialTree={initialTree} />;
}
