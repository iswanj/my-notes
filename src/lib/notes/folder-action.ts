import type { Session } from "next-auth";

import { authorizeSession } from "../auth/session-guard";
import { createFolderForUser, renameFolderForUser } from "./folders-service";
import type { ActionResult, TreeFolder } from "./tree-types";

function denyResult(
  reason: "unauthenticated" | "forbidden",
): ActionResult<never> {
  return {
    ok: false,
    code: reason === "unauthenticated" ? "UNAUTHORIZED" : "FORBIDDEN",
    message:
      reason === "unauthenticated"
        ? "Sign in to update folders."
        : "This account is not allowed to update folders.",
  };
}

export async function createFolderForSession(
  session: Session | null,
  parentId: string | null = null,
): Promise<ActionResult<TreeFolder>> {
  const gate = authorizeSession(session);
  if (!gate.ok) {
    return denyResult(gate.reason);
  }
  return createFolderForUser(gate.userId, parentId);
}

export async function renameFolderForSession(
  session: Session | null,
  id: string,
  name: string,
): Promise<ActionResult<TreeFolder>> {
  const gate = authorizeSession(session);
  if (!gate.ok) {
    return denyResult(gate.reason);
  }
  return renameFolderForUser(gate.userId, id, name);
}
