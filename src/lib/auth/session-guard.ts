import type { Session } from "next-auth";

import { isUserAllowedFromSession } from "./allowlist";

export type SessionAuthResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "unauthenticated" | "forbidden" };

export function authorizeSession(session: Session | null): SessionAuthResult {
  if (!session?.user?.id) {
    return { ok: false, reason: "unauthenticated" };
  }
  if (!isUserAllowedFromSession(session)) {
    return { ok: false, reason: "forbidden" };
  }
  return { ok: true, userId: session.user.id };
}

export function httpStatusForAuthFailure(
  reason: "unauthenticated" | "forbidden",
): 401 | 403 {
  return reason === "unauthenticated" ? 401 : 403;
}
