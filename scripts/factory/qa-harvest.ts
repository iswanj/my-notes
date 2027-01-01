import { latestQaResult } from "../../src/lib/factory/impl-gate";
import { latestAgentRecord } from "../../src/lib/factory/markers";
import {
  alreadyPostedQaRun,
  formatOrchestratorQaComment,
  parseQaVerdict,
  qaRunAppliesToMerge,
  selectQaMediaArtifacts,
} from "../../src/lib/factory/qa-harvest";
import { getAgent, getRun, isDryRun, listArtifacts } from "./cursor";
import { addComment, type GitHubComment } from "./github";
import { uploadQaMediaArtifacts } from "./qa-evidence";

function qaCommentAppliesToMerge(
  latestQa: ReturnType<typeof latestQaResult>,
  mergedAt: string,
) {
  if (!latestQa) {
    return false;
  }
  if (!latestQa.createdAt) {
    return true;
  }
  const qaTime = Date.parse(latestQa.createdAt);
  const mergeTime = Date.parse(mergedAt);
  if (Number.isNaN(qaTime) || Number.isNaN(mergeTime)) {
    return true;
  }
  return qaTime >= mergeTime;
}

export async function harvestFinishedQa(input: {
  issueNumber: number;
  comments: GitHubComment[];
  latestImplMergedAt: string;
  defaultBranch?: string;
}): Promise<boolean> {
  const latestQa = latestQaResult(input.comments);
  const qaAlreadyCommented = qaCommentAppliesToMerge(latestQa, input.latestImplMergedAt);

  const record = latestAgentRecord(input.comments, "qa");
  if (!record?.agentId || isDryRun()) {
    return false;
  }

  try {
    const agent = await getAgent(record.agentId);
    if (agent.status === "ACTIVE" || !agent.latestRunId) {
      return false;
    }

    const run = await getRun(record.agentId, agent.latestRunId);
    if (run.status !== "FINISHED") {
      return false;
    }
    if (!qaRunAppliesToMerge(run.updatedAt ?? run.createdAt, input.latestImplMergedAt)) {
      console.log(
        `#${input.issueNumber}: QA run ${run.id} finished before the latest implementation merge`,
      );
      return false;
    }
    if (alreadyPostedQaRun(input.comments, run.id)) {
      return false;
    }

    const resultText = run.result ?? "";
    const verdict = parseQaVerdict(resultText) ?? latestQa?.result ?? null;
    if (!verdict) {
      console.log(
        `#${input.issueNumber}: QA agent ${record.agentId} finished without a pass/fail marker`,
      );
      return false;
    }

    let artifacts: Array<{ path: string }> = [];
    try {
      artifacts = await listArtifacts(record.agentId);
    } catch (error) {
      console.warn(`#${input.issueNumber}: could not list QA artifacts`, error);
    }

    const media = selectQaMediaArtifacts(artifacts, resultText);
    let uploaded: Awaited<ReturnType<typeof uploadQaMediaArtifacts>>["uploaded"] = [];
    let failedUploads: Awaited<ReturnType<typeof uploadQaMediaArtifacts>>["failedUploads"] = [];
    try {
      const uploadResult = await uploadQaMediaArtifacts({
        agentId: record.agentId,
        issue: input.issueNumber,
        runId: run.id,
        artifacts: media,
        defaultBranch: input.defaultBranch ?? "main",
      });
      uploaded = uploadResult.uploaded;
      failedUploads = uploadResult.failedUploads;
    } catch (error) {
      console.warn(`#${input.issueNumber}: QA media upload failed`, error);
      failedUploads = media.map((artifact) => ({
        path: artifact.path,
        reason: error instanceof Error ? error.message : "upload failed",
      }));
    }

    try {
      await addComment(
        input.issueNumber,
        formatOrchestratorQaComment({
          issue: input.issueNumber,
          result: verdict,
          agentId: record.agentId,
          runId: run.id,
          agentResult: resultText,
          uploaded,
          failedUploads,
          qaAlreadyCommented,
        }),
      );
    } catch (error) {
      console.error(`#${input.issueNumber}: failed to post harvested QA comment`, error);
      throw error;
    }
    console.log(
      `#${input.issueNumber}: posted QA ${verdict} from agent ${record.agentId} run ${run.id}`,
    );
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("GitHub ")) {
      throw error;
    }
    console.warn(`#${input.issueNumber}: QA harvest failed`, error);
    return false;
  }
}
