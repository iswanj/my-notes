export const PIPELINE_STATUSES = ["running", "passed", "failed"] as const;

export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export type PipelineChecks = {
  lint: PipelineStatus;
  unitTests: PipelineStatus;
};

export type GitHubCheckRun = {
  name: string;
  status: string;
  conclusion: string | null;
};

const LINT_NAMES = new Set(["lint", "eslint"]);
const UNIT_TEST_NAMES = new Set(["unit tests", "unit-tests", "test", "tests"]);
const COMBINED_NAMES = new Set(["check", "ci"]);

export function pipelineStatusFromCheck(check: GitHubCheckRun | undefined): PipelineStatus {
  if (!check) {
    return "running";
  }
  if (check.status !== "completed") {
    return "running";
  }
  if (check.conclusion === "success" || check.conclusion === "neutral" || check.conclusion === "skipped") {
    return "passed";
  }
  return "failed";
}

function findCheck(checks: GitHubCheckRun[], names: Set<string>) {
  return checks.find((check) => names.has(check.name.trim().toLowerCase()));
}

export function pipelineFromChecks(checks: GitHubCheckRun[]): PipelineChecks {
  const combined = findCheck(checks, COMBINED_NAMES);
  const lint = findCheck(checks, LINT_NAMES) ?? combined;
  const unitTests = findCheck(checks, UNIT_TEST_NAMES) ?? combined;
  return {
    lint: pipelineStatusFromCheck(lint),
    unitTests: pipelineStatusFromCheck(unitTests),
  };
}

export function pipelineStatusLabel(status: PipelineStatus) {
  if (status === "passed") {
    return "passed";
  }
  if (status === "failed") {
    return "failed";
  }
  return "running";
}
