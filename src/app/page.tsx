import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";

export const instant = false;
import { AccessDenied } from "@/components/auth/access-denied";
import { GithubSignIn } from "@/components/auth/github-sign-in";
import { isUserAllowedFromSession } from "@/lib/auth/allowlist";
import { sanitizeCallbackUrl } from "@/lib/auth/callback-url";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    callbackUrl?: string;
    unauthorized?: string;
    error?: string;
  }>;
}) {
  await connection();
  const params = await searchParams;
  const session = await auth();
  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl);

  if (session?.user) {
    if (isUserAllowedFromSession(session)) {
      redirect(callbackUrl);
    }
    return <AccessDenied user={session.user} />;
  }

  const oauthError = params.error;

  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center bg-black px-6 py-16 text-zinc-50">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-8 shadow-xl">
        <h1 className="text-center text-2xl font-semibold tracking-tight">My Notes</h1>
        <p className="mt-2 text-center text-sm text-zinc-400">
          Sign in with GitHub to open the notes dashboard. Access is limited to the team allowlist.
        </p>
        {oauthError ? (
          <p className="mt-4 rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">
            Sign-in failed. Try again with GitHub.
          </p>
        ) : null}
        {params.unauthorized ? (
          <p className="mt-4 rounded-lg border border-amber-900/40 bg-amber-950/30 px-3 py-2 text-sm text-amber-200">
            Your GitHub account is not authorized. Sign in with an allowlisted account.
          </p>
        ) : null}
        <div className="mt-8">
          <GithubSignIn callbackUrl={callbackUrl} />
        </div>
      </div>
    </main>
  );
}