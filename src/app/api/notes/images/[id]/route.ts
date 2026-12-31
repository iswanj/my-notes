import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";
import { getNoteImageForUser } from "@/lib/notes/images/notes-images-db";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse(null, { status: 401 });
  }
  if (!isUserAllowedFromSession(session)) {
    return new NextResponse(null, { status: 403 });
  }

  const { id } = await context.params;
  const image = await getNoteImageForUser(session.user.id, id);
  if (!image) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(new Uint8Array(image.body), {
    headers: {
      "Content-Type": image.mime,
      "Cache-Control": "private, max-age=3600",
    },
  });
}