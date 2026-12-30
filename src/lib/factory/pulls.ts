import { stripFactoryPrRolePrefix, type FactoryPrKind } from "./titles";

export type FactoryPullMatch = {
  title: string;
  body: string | null;
  head: { ref: string };
};

function titleMatchesKind(title: string, kind: FactoryPrKind) {
  const body = stripFactoryPrRolePrefix(title);
  if (kind === "spec") {
    return title.startsWith("spec(") || body.startsWith("spec(");
  }
  if (kind === "skills") {
    return title.startsWith("chore(") || body.startsWith("chore(");
  }
  return title.startsWith("feat(") || body.startsWith("feat(");
}

function branchMatchesKind(ref: string, kind: FactoryPrKind) {
  if (kind === "spec") {
    return ref.includes("-spec");
  }
  if (kind === "skills") {
    return ref.includes("-skills");
  }
  return ref.includes("-impl");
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
  return branchMatchesKind(pull.head.ref, kind) || titleMatchesKind(pull.title, kind);
}

export function findIssuePull<T extends FactoryPullMatch>(
  pulls: T[],
  issueNumber: number,
  kind: FactoryPrKind,
) {
  return pulls.find((pull) => pullMatchesIssueKind(pull, issueNumber, kind));
}
