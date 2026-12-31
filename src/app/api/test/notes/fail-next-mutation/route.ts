import { NextResponse } from "next/server";

import { armFailNextMutation } from "@/lib/notes/e2e-hooks";

function e2eEnabled() {
  return (
    process.env.NODE_ENV !== "production" && Boolean(process.env.E2E_AUTH_SECRET)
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

  armFailNextMutation();
  return NextResponse.json({ ok: true });
}
