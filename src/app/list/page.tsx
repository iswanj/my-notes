import { connection } from "next/server";
import { NotesApp } from "@/components/notes/notes-app";
import { requireAuthorizedSession } from "@/lib/auth/session";

export const instant = false;

export default async function ListPage() {
  await connection();
  const session = await requireAuthorizedSession();
  return <NotesApp user={session.user} />;
}