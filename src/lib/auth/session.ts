import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { authorizeSession } from "@/lib/auth/session-guard";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";

export async function getAppSession(): Promise<Session | null> {
  return auth();
}

export function isSessionAuthorized(session: Session | null): boolean {
  return Boolean(session?.user) && isUserAllowedFromSession(session);
}

export async function requireAuthorizedSession(): Promise<Session> {
  const session = await auth();
  const gate = authorizeSession(session);

  if (!gate.ok && gate.reason === "unauthenticated") {
    redirect("/?callbackUrl=/list");
  }

  if (!gate.ok) {
    redirect("/?unauthorized=1");
  }

  return session as Session;
}
