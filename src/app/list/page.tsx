import { connection } from "next/server";
import { NotesApp } from "@/components/notes/notes-app";
import { requireAuthorizedSession } from "@/lib/auth/session";
import { listNotesForUser } from "@/lib/notes/notes-service";

export const instant = false;

export default async function ListPage() {
  await connection();
  const session = await requireAuthorizedSession();
  const userId = session.user.id;
  const initialNotes = userId ? await listNotesForUser(userId) : [];
  return <NotesApp user={session.user} initialNotes={initialNotes} />;
}