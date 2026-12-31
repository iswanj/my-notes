export function normalizeRenameName(
  value: string,
): { ok: true; name: string } | { ok: false; code: "INVALID_NAME"; message: string } {
  const name = value.trim();
  if (!name) {
    return {
      ok: false,
      code: "INVALID_NAME",
      message: "Name cannot be empty.",
    };
  }
  return { ok: true, name };
}
