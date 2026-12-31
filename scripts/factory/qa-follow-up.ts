import { loadFactoryConfig, stateFromLabels } from "../../src/lib/factory/config";
import { implLoopGate, latestQaResult } from "../../src/lib/factory/impl-gate";
import { latestAgentRecord } from "../../src/lib/factory/markers";
import {
  QA_FOLLOW_UP_POLL_MS,
  QA_FOLLOW_UP_TIMEOUT_MS,
  qaFollowUpNeedsHarvest,
  qaFollowUpNeedsWait,
  qaFollowUpTimedOutStillActive,
  type QaFollowUpIssue,
} from "../../src/lib/factory/qa-follow-up";
import { getAgent, getRun, isDryRun } from "./cursor";
import {
  dispatchWorkflow,
  labelNames,
  latestMergedIssuePull,
  latestWorkflowRun,
  listClosedPulls,
  listComments,
  listFactoryIssues,
} from "./github";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function inspectQaIssues(): Promise<QaFollowUpIssue[]> {
  const config = loadFactoryConfig();
  const issues = (await listFactoryIssues(config.labels.intake, "open")).filter(
    (issue) => stateFromLabels(config, labelNames(issue)) === "qa",
  );
  const closedPulls = issues.length > 0 ? await listClosedPulls() : [];

  const inspected: QaFollowUpIssue[] = [];
  for (const issue of issues) {
    const comments = await listComments(issue.number);
    const latestImplMergedAt =
      latestMergedIssuePull(closedPulls, issue.number, "impl")?.merged_at ?? null;
    const gate = implLoopGate({
      hasOpenImpl: false,
      latestImplMergedAt,
      latestQa: latestQaResult(comments),
    });
    const harvested = gate === "ready-to-deploy" || gate === "qa-failed";
    const record = latestAgentRecord(comments, "qa");
    if (!record?.agentId || isDryRun()) {
      inspected.push({
        issueNumber: issue.number,
        harvested,
        agentStatus: "missing",
        runFinished: false,
        runFinishedAt: null,
      });
      continue;
    }

    try {
      const agent = await getAgent(record.agentId);
      if (agent.status === "ACTIVE" || !agent.latestRunId) {
        inspected.push({
          issueNumber: issue.number,
          harvested,
          agentStatus: agent.status === "ACTIVE" ? "ACTIVE" : agent.status,
          runFinished: false,
          runFinishedAt: null,
        });
        continue;
      }

      const run = await getRun(record.agentId, agent.latestRunId);
      inspected.push({
        issueNumber: issue.number,
        harvested,
        agentStatus: agent.status,
        runFinished: run.status === "FINISHED",
        runFinishedAt: run.updatedAt ?? run.createdAt ?? null,
      });
    } catch (error) {
      console.warn(`#${issue.number}: could not inspect QA agent ${record.agentId}`, error);
      inspected.push({
        issueNumber: issue.number,
        harvested,
        agentStatus: "ACTIVE",
        runFinished: false,
        runFinishedAt: null,
      });
    }
  }

  return inspected;
}

async function lastOrchestratorStartedAt() {
  const run = await latestWorkflowRun("factory-orchestrator.yml");
  return run?.run_started_at ?? run?.created_at ?? null;
}

async function main() {
  const config = loadFactoryConfig();
  const deadline = Date.now() + QA_FOLLOW_UP_TIMEOUT_MS;
  let issues = await inspectQaIssues();

  if (issues.length === 0) {
    console.log("QA harvest follow-up: no open factory issues in QA");
    return;
  }

  while (qaFollowUpNeedsWait(issues) && Date.now() < deadline) {
    console.log(
      `QA harvest follow-up: waiting for ${issues
        .filter((issue) => !issue.harvested)
        .map((issue) => `#${issue.issueNumber}`)
        .join(", ")}`,
    );
    await sleep(QA_FOLLOW_UP_POLL_MS);
    issues = await inspectQaIssues();
  }

  const timedOut = Date.now() >= deadline && qaFollowUpNeedsWait(issues);
  if (qaFollowUpTimedOutStillActive({ timedOut, issues })) {
    console.log("QA harvest follow-up: QA still running after wait; dispatching another follow-up");
    await dispatchWorkflow("factory-qa-harvest.yml", config.project.defaultBranch);
    return;
  }

  const startedAt = await lastOrchestratorStartedAt();
  if (!qaFollowUpNeedsHarvest(issues, startedAt)) {
    console.log("QA harvest follow-up: nothing new to harvest");
    return;
  }

  console.log("QA harvest follow-up: dispatching orchestrator to harvest finished QA");
  await dispatchWorkflow("factory-orchestrator.yml", config.project.defaultBranch);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
