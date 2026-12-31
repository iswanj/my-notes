import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";

function isStaticAsset(pathname: string) {
  return (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/.test(pathname)
  );
}

function isPublicPath(pathname: string) {
  if (pathname === "/") {
    return true;
  }
  if (pathname.startsWith("/api/auth")) {
    return true;
  }
  if (process.env.E2E_AUTH_SECRET && pathname.startsWith("/api/test")) {
    return true;
  }
  if (pathname.startsWith("/api/notes")) {
    return true;
  }
  return false;
}

export default auth((request) => {
  const { pathname } = request.nextUrl;

  if (isStaticAsset(pathname) || isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const session = request.auth;
  const signedIn = Boolean(session?.user);

  if (!signedIn) {
    const login = new URL("/", request.url);
    login.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(login);
  }

  if (!isUserAllowedFromSession(session ?? null)) {
    const denied = new URL("/", request.url);
    denied.searchParams.set("unauthorized", "1");
    return NextResponse.redirect(denied);
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};