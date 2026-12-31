import { NextResponse } from "next/server";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { resetNotesDatabase } from "@/lib/notes/notes-service";

function e2eEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    Boolean(process.env.E2E_AUTH_SECRET) &&
    Boolean(process.env.TURSO_DATABASE_URL)
  );
}

export async function POST(request: Request) {
  if (!e2eEnabled()) {
    return new NextResponse(null, { status: 404 });
  }

  const headerSecret = request.headers.get("x-e2e-auth-secret");
  let bodySecret: string | undefined;
  try {
    const body = (await request.json()) as { secret?: string };
    bodySecret = body.secret;
  } catch {
    bodySecret = undefined;
  }

  const provided = headerSecret ?? bodySecret;
  if (!provided || provided !== process.env.E2E_AUTH_SECRET) {
    return new NextResponse(null, { status: 401 });
  }

  await resetNotesDatabase();
  try {
    const { unlink } = await import("node:fs/promises");
    const { join } = await import("node:path");
    await unlink(join(process.cwd(), ".data", "e2e-fail-next-mutation"));
  } catch {
    // Flag may not exist.
  }

  const uploadDir =
    process.env.NOTES_LOCAL_UPLOAD_DIR ?? ".data/uploads";
  const uploadsPath = join(process.cwd(), uploadDir);
  await mkdir(uploadsPath, { recursive: true });
  await rm(uploadsPath, { recursive: true, force: true });
  await mkdir(uploadsPath, { recursive: true });

  return NextResponse.json({ ok: true });
}