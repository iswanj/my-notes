import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { encode } from "next-auth/jwt";

function e2eEnabled() {
  return (
    process.env.NODE_ENV !== "production" &&
    Boolean(process.env.E2E_AUTH_SECRET) &&
    Boolean(process.env.AUTH_SECRET)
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

  const allowLogin =
    process.env.E2E_TEST_GITHUB_LOGIN ??
    process.env.AUTH_ALLOWED_GITHUB_LOGINS?.split(",")[0]?.trim() ??
    "e2e-user";

  const token = await encode({
    token: {
      sub: "e2e-test-user-id",
      name: "E2E Test User",
      email: "e2e@example.com",
      login: allowLogin,
    },
    secret: process.env.AUTH_SECRET!,
    salt: "authjs.session-token",
    maxAge: 60 * 60 * 8,
  });

  const cookieStore = await cookies();
  cookieStore.set("authjs.session-token", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
  });

  return NextResponse.json({ ok: true });
}