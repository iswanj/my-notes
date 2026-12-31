const DEFAULT_BASE = "untitled";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Next unused `untitled` / `untitled N` name for a sibling branch.
 * Comparison is case-insensitive after trim. Shared by UI optimistic labels
 * and (later) #19 server create paths.
 */
export function getNextUntitledName(
  siblings: string[],
  base = DEFAULT_BASE,
): string {
  const normalizedBase = base.trim().toLowerCase() || DEFAULT_BASE;
  const used = new Set<number>();
  const pattern = new RegExp(
    `^${escapeRegExp(normalizedBase)}(?: (\\d+))?$`,
  );

  for (const sibling of siblings) {
    const normalized = sibling.trim().toLowerCase();
    const match = normalized.match(pattern);
    if (!match) {
      continue;
    }
    if (match[1] === undefined) {
      used.add(0);
    } else {
      used.add(Number(match[1]));
    }
  }

  if (!used.has(0)) {
    return normalizedBase;
  }

  let suffix = 1;
  while (used.has(suffix)) {
    suffix += 1;
  }
  return `${normalizedBase} ${suffix}`;
}

export function namesCollide(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
