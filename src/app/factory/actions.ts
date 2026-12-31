"use server";

import { revalidatePath } from "next/cache";
import { requireAuthorizedSession } from "@/lib/auth/session";
import { loadFactoryConfig } from "@/lib/factory/config";

export async function deployFactory() {
  await requireAuthorizedSession();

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