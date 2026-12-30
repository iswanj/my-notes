"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  dashboardSecret,
  FACTORY_COOKIE,
  sessionToken,
} from "@/lib/factory/auth";

export async function loginFactory(formData: FormData) {
  const secret = dashboardSecret();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/factory");

  if (!secret || password !== secret) {
    redirect("/factory/login?error=1");
  }

  const cookieStore = await cookies();
  cookieStore.set(FACTORY_COOKIE, sessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  redirect(next.startsWith("/factory") ? next : "/factory");
}
