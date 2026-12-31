export const QA_FOLLOW_UP_POLL_MS = 20_000;
export const QA_FOLLOW_UP_TIMEOUT_MS = 55 * 60_000;

export type QaFollowUpAgentStatus = "ACTIVE" | "IDLE" | "ARCHIVED" | "missing";

export type QaFollowUpIssue = {
  issueNumber: number;
  harvested: boolean;
  agentStatus: QaFollowUpAgentStatus;
  runFinished: boolean;
  runFinishedAt: string | null;
};

export function qaFollowUpNeedsWait(issues: QaFollowUpIssue[]) {
  return issues.some(
    (issue) =>
      !issue.harvested &&
      (issue.agentStatus === "ACTIVE" ||
        (issue.agentStatus !== "missing" && !issue.runFinished)),
  );
}

function orchestratorStartedAfterFinish(
  runFinishedAt: string | null,
  lastOrchestratorStartedAt: string | null,
) {
  if (!runFinishedAt || !lastOrchestratorStartedAt) {
    return false;
  }
  const finished = Date.parse(runFinishedAt);
  const started = Date.parse(lastOrchestratorStartedAt);
  if (Number.isNaN(finished) || Number.isNaN(started)) {
    return false;
  }
  return started >= finished;
}

export function qaFollowUpNeedsHarvest(
  issues: QaFollowUpIssue[],
  lastOrchestratorStartedAt: string | null,
) {
  return issues.some((issue) => {
    if (issue.harvested || issue.agentStatus === "missing" || issue.agentStatus === "ACTIVE") {
      return false;
    }
    if (!issue.runFinished) {
      return false;
    }
    return !orchestratorStartedAfterFinish(issue.runFinishedAt, lastOrchestratorStartedAt);
  });
}

export function qaFollowUpTimedOutStillActive(input: {
  timedOut: boolean;
  issues: QaFollowUpIssue[];
}) {
  return input.timedOut && qaFollowUpNeedsWait(input.issues);
}
