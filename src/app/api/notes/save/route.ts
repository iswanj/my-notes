import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";
import { consumeFailNextSave, forcedSaveFailure } from "@/lib/notes/e2e-hooks";
import { saveNoteForUser } from "@/lib/notes/notes-service";

type SaveBody = {
  noteId?: unknown;
  markdown?: unknown;
  blocksJson?: unknown;
  clientRevision?: unknown;
  baseRevision?: unknown;
};

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse(null, { status: 401 });
  }
  if (!isUserAllowedFromSession(session)) {
    return new NextResponse(null, { status: 403 });
  }

  if (consumeFailNextSave()) {
    return NextResponse.json(forcedSaveFailure(), { status: 500 });
  }

  let body: SaveBody;
  try {
    body = (await request.json()) as SaveBody;
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID", message: "Could not save note." },
      { status: 400 },
    );
  }

  if (
    typeof body.noteId !== "string" ||
    typeof body.markdown !== "string" ||
    typeof body.baseRevision !== "number" ||
    typeof body.clientRevision !== "number"
  ) {
    return NextResponse.json(
      { ok: false, code: "INVALID", message: "Could not save note." },
      { status: 400 },
    );
  }

  const saved = await saveNoteForUser(session.user.id, body.noteId, {
    markdown: body.markdown,
    blocksJson: typeof body.blocksJson === "string" ? body.blocksJson : undefined,
    clientRevision: body.clientRevision,
    baseRevision: body.baseRevision,
  });

  if (!saved.ok) {
    const status = saved.code === "NOT_FOUND" ? 404 : 409;
    return NextResponse.json(saved, { status });
  }

  return NextResponse.json({
    ok: true,
    data: {
      ...saved.data,
      clientRevision: body.clientRevision,
    },
  });
}
