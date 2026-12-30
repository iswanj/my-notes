import { FACTORY_QA_FAIL, FACTORY_QA_PASS, type FactoryQaResult } from "./impl-gate";

export const FACTORY_QA_RUN_PREFIX = "<!-- factory-qa-run:";

const VIDEO_EXT = /\.(mp4|webm|mov)$/i;
const ARTIFACT_EXT = /\.(mp4|webm|mov|png|jpe?g|gif|webp|zip)$/i;
const URL_PATTERN = /https?:\/\/[^\s)>\]]+/gi;
const MAX_RESULT_CHARS = 6000;

export type QaHarvestArtifact = {
  path: string;
};

export function qaRunMarker(runId: string) {
  return `${FACTORY_QA_RUN_PREFIX} ${runId} -->`;
}

export function parseQaVerdict(text: string): FactoryQaResult["result"] | null {
  const passAt = text.lastIndexOf(FACTORY_QA_PASS);
  const failAt = text.lastIndexOf(FACTORY_QA_FAIL);
  if (passAt === -1 && failAt === -1) {
    return null;
  }
  return passAt > failAt ? "pass" : "fail";
}

export function alreadyPostedQaRun(
  comments: Array<{ body: string }>,
  runId: string,
) {
  const marker = qaRunMarker(runId);
  return comments.some((comment) => comment.body.includes(marker));
}

export function qaRunAppliesToMerge(
  runUpdatedAt: string | null | undefined,
  mergedAt: string,
) {
  if (!runUpdatedAt) {
    return true;
  }
  const runTime = Date.parse(runUpdatedAt);
  const mergeTime = Date.parse(mergedAt);
  if (Number.isNaN(runTime) || Number.isNaN(mergeTime)) {
    return true;
  }
  return runTime >= mergeTime;
}

export function extractMediaLinks(text: string) {
  const links = new Set<string>();
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0]?.replace(/[.,;:]+$/, "") ?? "";
    if (ARTIFACT_EXT.test(url) || /\/artifacts\//i.test(url)) {
      links.add(url);
    }
  }
  return [...links];
}

export function videoArtifacts(artifacts: QaHarvestArtifact[]) {
  return artifacts.filter((artifact) => VIDEO_EXT.test(artifact.path));
}

function trimResult(text: string) {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_RESULT_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_RESULT_CHARS)}\n\n…truncated…`;
}

export function formatOrchestratorQaComment(input: {
  issue: number;
  result: FactoryQaResult["result"];
  agentId: string;
  runId: string;
  agentResult: string;
  artifacts?: QaHarvestArtifact[];
}) {
  const marker = input.result === "pass" ? FACTORY_QA_PASS : FACTORY_QA_FAIL;
  const artifacts = input.artifacts ?? [];
  const videos = videoArtifacts(artifacts);
  const mediaLinks = extractMediaLinks(input.agentResult);
  const agentUrl = `https://cursor.com/agents/${input.agentId}`;

  const lines = [
    "## Factory QA report",
    "",
    "Posted by the factory orchestrator from the QA agent result. The QA Cloud Agent could not comment on this issue.",
    "",
    `**QA agent:** ${agentUrl}`,
    `**Run:** \`${input.runId}\``,
    "",
    marker,
    qaRunMarker(input.runId),
    "",
    trimResult(input.agentResult) || "_The QA agent finished without a written report._",
  ];

  if (videos.length > 0 || artifacts.length > 0 || mediaLinks.length > 0) {
    lines.push("", "### Artifacts");
    lines.push(`Open the [QA agent](${agentUrl}) to download videos and other artifacts.`);
    for (const artifact of artifacts) {
      const label = VIDEO_EXT.test(artifact.path) ? "Video" : "Artifact";
      lines.push(`- ${label}: \`${artifact.path}\``);
    }
    for (const link of mediaLinks) {
      lines.push(`- ${link}`);
    }
  }

  lines.push("", `Factory agent for #${input.issue} (qa-engineer, qa)`, "", `Refs #${input.issue}`);
  return lines.join("\n");
}
