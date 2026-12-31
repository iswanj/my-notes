import { isSessionAuthorized, getAppSession } from "@/lib/auth/session";

/** @deprecated Use requireAuthorizedSession or isSessionAuthorized from @/lib/auth/session */
export async function isDashboardAuthorized() {
  const session = await getAppSession();
  return isSessionAuthorized(session);
}