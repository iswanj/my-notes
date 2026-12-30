import Image from "next/image";
import { signOutAction } from "@/app/auth/actions";

type UserMenuProps = {
  user: {
    name?: string | null;
    image?: string | null;
    login?: string | null;
  };
};

export function UserMenu({ user }: UserMenuProps) {
  const label = user.login ? `@${user.login}` : (user.name ?? "User");

  return (
    <div className="flex items-center gap-3">
      <hr className="hidden h-6 w-px border-0 bg-zinc-200 dark:bg-zinc-700 sm:block" />
      <UserBadge image={user.image} label={label} />
      <form action={signOutAction}>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-900"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}

function UserBadge({
  image,
  label,
}: {
  image?: string | null;
  label: string;
}) {
  return (
    <div className="hidden items-center gap-2 sm:flex">
      {image ? (
        <Image
          className="rounded-full"
          src={image}
          alt=""
          width={28}
          height={28}
          unoptimized
        />
      ) : (
        <span
          className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          aria-hidden
        >
          {label.replace("@", "").slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="max-w-[10rem] truncate text-sm text-zinc-600 dark:text-zinc-300">
        {label}
      </span>
    </div>
  );
}