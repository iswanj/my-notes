import type { Session } from "next-auth";

export type AllowlistUser = {
  login?: string | null;
  id?: string | null;
};

function parseLogins(): Set<string> {
  const raw = process.env.AUTH_ALLOWED_GITHUB_LOGINS ?? "";
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

function parseIds(): Set<string> {
  const raw = process.env.AUTH_ALLOWED_GITHUB_IDS ?? "";
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
  );
}

export function isUserAllowed(user: AllowlistUser | undefined | null): boolean {
  if (!user) {
    return false;
  }

  const logins = parseLogins();
  const ids = parseIds();

  if (logins.size === 0 && ids.size === 0) {
    return process.env.NODE_ENV !== "production";
  }

  const login = user.login?.toLowerCase();
  if (login && logins.has(login)) {
    return true;
  }

  const id = user.id?.toString();
  if (id && ids.has(id)) {
    return true;
  }

  return false;
}

export function isUserAllowedFromSession(session: Session | null): boolean {
  if (!session?.user) {
    return false;
  }

  const extended = session.user as Session["user"] & {
    login?: string;
    id?: string;
  };

  return isUserAllowed({
    login: extended.login ?? extended.name ?? undefined,
    id: extended.id ?? session.user.id,
  });
}