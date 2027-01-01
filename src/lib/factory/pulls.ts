import { stripFactoryPrRolePrefix, type FactoryPrKind } from "./titles";

export type FactoryPullMatch = {
  title: string;
  body: string | null;
  head: { ref: string };
};

const IMPL_TITLE_PREFIXES = ["feat(", "fix("] as const;
const FACTORY_ENGINEER_BRANCH =
  /(?:^|\/)factory-\d+-(?:software-engineer|ui-engineer)(?:-|$)/;

function titleStartsWithAny(title: string, prefixes: readonly string[]) {
  const stripped = stripFactoryPrRolePrefix(title);
  return prefixes.some((prefix) => title.startsWith(prefix) || stripped.startsWith(prefix));
}

function titleMatchesKind(title: string, kind: FactoryPrKind) {
  if (kind === "spec") {
    return titleStartsWithAny(title, ["spec("]);
  }
  if (kind === "skills") {
    return titleStartsWithAny(title, ["chore("]);
  }
  return titleStartsWithAny(title, IMPL_TITLE_PREFIXES);
}

function branchMatchesKind(ref: string, kind: FactoryPrKind) {
  if (kind === "spec") {
    return ref.includes("-spec");
  }
  if (kind === "skills") {
    return ref.includes("-skills");
  }
  return ref.includes("-impl") || FACTORY_ENGINEER_BRANCH.test(ref);
}

function isSpecOrSkillsPull(pull: FactoryPullMatch) {
  return (
    titleMatchesKind(pull.title, "spec") ||
    titleMatchesKind(pull.title, "skills") ||
    branchMatchesKind(pull.head.ref, "spec") ||
    branchMatchesKind(pull.head.ref, "skills")
  );
}

export function pullMatchesIssueKind(
  pull: FactoryPullMatch,
  issueNumber: number,
  kind: FactoryPrKind,
) {
  const body = pull.body ?? "";
  const matchesIssue =
    body.includes(`Factory-Issue: #${issueNumber}`) || pull.title.includes(`#${issueNumber}`);
  if (!matchesIssue) {
    return false;
  }
  if (kind === "impl" && isSpecOrSkillsPull(pull)) {
    return false;
  }
  return branchMatchesKind(pull.head.ref, kind) || titleMatchesKind(pull.title, kind);
}

export function findIssuePull<T extends FactoryPullMatch>(
  pulls: T[],
  issueNumber: number,
  kind: FactoryPrKind,
) {
  return pulls.find((pull) => pullMatchesIssueKind(pull, issueNumber, kind));
}

export function latestMergedIssuePull<
  T extends FactoryPullMatch & { merged_at: string | null },
>(pulls: T[], issueNumber: number, kind: FactoryPrKind) {
  return pulls
    .filter((pull) => pull.merged_at && pullMatchesIssueKind(pull, issueNumber, kind))
    .sort(
      (left, right) => Date.parse(right.merged_at ?? "") - Date.parse(left.merged_at ?? ""),
    )[0];
}
