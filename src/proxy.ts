import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const COOKIE = "factory_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith("/factory") || pathname.startsWith("/factory/login")) {
    return NextResponse.next();
  }

  const secret = process.env.FACTORY_DASHBOARD_SECRET;
  if (!secret) {
    return NextResponse.next();
  }

  const session = request.cookies.get(COOKIE)?.value;
  if (!session) {
    const login = new URL("/factory/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/factory", "/factory/:path*"],
};
