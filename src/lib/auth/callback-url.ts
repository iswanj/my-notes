const DEFAULT_CALLBACK = "/list";

/** Allow only same-origin relative paths (no open redirects). */
export function sanitizeCallbackUrl(input: string | null | undefined): string {
  if (!input || typeof input !== "string") {
    return DEFAULT_CALLBACK;
  }

  const trimmed = input.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return DEFAULT_CALLBACK;
  }

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return DEFAULT_CALLBACK;
  }

  if (!decoded.startsWith("/") || decoded.startsWith("//")) {
    return DEFAULT_CALLBACK;
  }

  if (decoded.includes("\\") || /^https?:\/\//i.test(decoded) || decoded.includes("://")) {
    return DEFAULT_CALLBACK;
  }

  return decoded;
}