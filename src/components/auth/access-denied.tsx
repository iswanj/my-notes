import Image from "next/image";
import { signOutAction } from "@/app/auth/actions";

type AccessDeniedProps = {
  user: {
    name?: string | null;
    image?: string | null;
    login?: string | null;
  };
};

export function AccessDenied({ user }: AccessDeniedProps) {
  const label = user.login ? `@${user.login}` : (user.name ?? "GitHub user");

  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center bg-black px-6 py-16 text-zinc-50">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-center shadow-xl">
        <p className="text-sm font-medium uppercase tracking-wide text-red-400">
          403 — Access denied
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Not on the team allowlist</h1>
        <p className="mt-3 text-sm text-zinc-400">
          Signed in as <span className="text-zinc-200">{label}</span>. Ask an admin to add your
          GitHub account if you need access.
        </p>
        {user.image ? (
          <Image
            className="mx-auto mt-6 rounded-full"
            src={user.image}
            alt=""
            width={48}
            height={48}
            unoptimized
          />
        ) : null}
        <form action={signOutAction} className="mt-8">
          <button
            type="submit"
            className="w-full rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}