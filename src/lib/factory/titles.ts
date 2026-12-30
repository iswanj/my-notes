export type FactoryPrKind = "spec" | "impl" | "skills";

const ROLE_PREFIX = /^\[[a-z0-9-]+\]\s+/i;

export function stripFactoryPrRolePrefix(title: string) {
  return title.replace(ROLE_PREFIX, "");
}

export function factoryPrKindPrefix(kind: FactoryPrKind, issue: number) {
  if (kind === "spec") {
    return `spec(#${issue})`;
  }
  if (kind === "skills") {
    return `chore(#${issue})`;
  }
  return `feat(#${issue})`;
}

export function formatFactoryPrTitle(input: {
  role: string;
  kind: FactoryPrKind;
  issue: number;
  summary: string;
}) {
  const summary = input.summary.trim();
  return `[${input.role}] ${factoryPrKindPrefix(input.kind, input.issue)}: ${summary}`;
}

export function factoryPrTitleExample(role: string, kind: FactoryPrKind, issue: number) {
  if (kind === "skills") {
    return formatFactoryPrTitle({
      role,
      kind,
      issue,
      summary: "improve factory skills",
    });
  }
  return formatFactoryPrTitle({
    role,
    kind,
    issue,
    summary: "<short title>",
  });
}
