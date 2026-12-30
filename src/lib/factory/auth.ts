import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const FACTORY_COOKIE = "factory_session";

export function dashboardSecret() {
  return process.env.FACTORY_DASHBOARD_SECRET ?? "";
}

export function sessionToken(secret: string) {
  return createHmac("sha256", secret).update("factory-dashboard").digest("hex");
}

export function tokensMatch(actual: string, expected: string) {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function isDashboardAuthorized() {
  const secret = dashboardSecret();
  if (!secret) {
    return process.env.NODE_ENV !== "production";
  }

  const cookieStore = await cookies();
  const value = cookieStore.get(FACTORY_COOKIE)?.value ?? "";
  return tokensMatch(value, sessionToken(secret));
}
