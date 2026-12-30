import { loginFactory } from "../actions";

export const instant = false;

export default async function FactoryLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Factory dashboard</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Enter the dashboard secret to view factory tasks.
      </p>
      <form action={loginFactory} className="mt-8 flex flex-col gap-4">
        <input type="hidden" name="next" value={params.next ?? "/factory"} />
        <label className="flex flex-col gap-2 text-sm font-medium">
          Password
          <input
            className="rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        {params.error ? (
          <p className="text-sm text-red-600">That secret did not match.</p>
        ) : null}
        <button
          className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
          type="submit"
        >
          Open board
        </button>
      </form>
    </main>
  );
}
