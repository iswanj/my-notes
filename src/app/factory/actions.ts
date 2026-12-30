"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  dashboardSecret,
  FACTORY_COOKIE,
  isDashboardAuthorized,
  sessionToken,
} from "@/lib/factory/auth";
import { loadFactoryConfig } from "@/lib/factory/config";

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

export async function deployFactory() {
  if (!(await isDashboardAuthorized())) {
    throw new Error("Unauthorized");
  }

  const token = process.env.FACTORY_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
  const config = loadFactoryConfig();
  const repo = process.env.FACTORY_GITHUB_REPO ?? config.project.githubRepo;

  if (!token) {
    throw new Error("FACTORY_GITHUB_TOKEN is required to dispatch deploy");
  }

  const response = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/deploy-vercel.yml/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: config.project.defaultBranch }),
    },
  );

  if (!response.ok) {
    throw new Error(`Deploy dispatch failed: ${response.status}`);
  }

  revalidatePath("/factory");
}
