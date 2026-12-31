import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";

export async function getAppSession(): Promise<Session | null> {
  return auth();
}

export function isSessionAuthorized(session: Session | null): boolean {
  return Boolean(session?.user) && isUserAllowedFromSession(session);
}

export async function requireAuthorizedSession(): Promise<Session> {
  const session = await auth();

  if (!session?.user) {
    redirect("/?callbackUrl=/list");
  }

  if (!isUserAllowedFromSession(session)) {
    redirect("/?unauthorized=1");
  }

  return session;
}