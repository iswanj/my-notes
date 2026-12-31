import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";
import { saveNoteImage } from "@/lib/notes/images/notes-images-db";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse(null, { status: 401 });
  }
  if (!isUserAllowedFromSession(session)) {
    return new NextResponse(null, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const noteId = formData.get("noteId");
  const file = formData.get("file");
  if (typeof noteId !== "string" || !(file instanceof File)) {
    return NextResponse.json(
      { error: "noteId and file are required" },
      { status: 400 },
    );
  }

  const result = await saveNoteImage(session.user.id, noteId, file);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ url: result.url, imageId: result.imageId });
}