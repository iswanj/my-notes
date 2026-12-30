import type { FactoryState } from "./types";

const CLOSING_KEYWORD =
  /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)\b[:\s]+#(\d+)\b/gi;

export function factoryIssueRef(issue: number) {
  return `Refs #${issue}`;
}

export function closingIssueNumbers(body: string | null | undefined) {
  const numbers = new Set<number>();
  const text = body ?? "";
  for (const match of text.matchAll(CLOSING_KEYWORD)) {
    const value = Number(match[1]);
    if (Number.isInteger(value) && value > 0) {
      numbers.add(value);
    }
  }
  return [...numbers];
}

export function prBodyClosesIssue(body: string | null | undefined, issue: number) {
  return closingIssueNumbers(body).includes(issue);
}

export function qaHasFinished(input: { qaPass: boolean; state: FactoryState }) {
  return (
    input.qaPass && (input.state === "ready-to-deploy" || input.state === "deployed")
  );
}

export function shouldCloseFactoryIssue(input: {
  qaPass: boolean;
  state: FactoryState;
  issueState: string;
}) {
  return input.issueState === "open" && qaHasFinished(input);
}

export function shouldReopenFactoryIssue(input: {
  qaPass: boolean;
  state: FactoryState;
  issueState: string;
}) {
  return input.issueState === "closed" && !qaHasFinished(input);
}

export function shouldProcessFactoryIssue(input: {
  issueState: string;
  state: FactoryState;
}) {
  if (input.issueState === "open") {
    return true;
  }
  return input.state !== "deployed";
}
