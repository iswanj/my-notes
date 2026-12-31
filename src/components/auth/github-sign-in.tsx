"use client";

import { signIn } from "next-auth/react";

type GithubSignInProps = {
  callbackUrl: string;
};

export function GithubSignIn({ callbackUrl }: GithubSignInProps) {
  return (
    <button
      type="button"
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm font-semibold text-zinc-900 hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      onClick={() => void signIn("github", { callbackUrl })}
    >
      Continue with GitHub
    </button>
  );
}