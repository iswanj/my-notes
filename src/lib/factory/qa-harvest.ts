import { FACTORY_QA_FAIL, FACTORY_QA_PASS, type FactoryQaResult } from "./impl-gate";

export const FACTORY_QA_RUN_PREFIX = "<!-- factory-qa-run:";
export const FACTORY_QA_EVIDENCE_BRANCH = "factory-qa-evidence";
export const FACTORY_QA_EVIDENCE_DIR = "qa-evidence";

const VIDEO_EXT = /\.(mp4|webm|mov)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const MEDIA_EXT = /\.(mp4|webm|mov|png|jpe?g|gif|webp)$/i;
const ARTIFACT_EXT = /\.(mp4|webm|mov|png|jpe?g|gif|webp|zip)$/i;
const URL_PATTERN = /https?:\/\/[^\s)>\]]+/gi;
const LOCAL_ARTIFACT_PATTERN =
  /(?:\/opt\/cursor\/artifacts\/|\/cursor\/stores\/[^\s)>\]]*\/artifacts\/)[^\s)>\]]+/gi;
const ARTIFACT_PATH_IN_TEXT =
  /(?:\/opt\/cursor\/artifacts\/|artifacts\/)[A-Za-z0-9._/-]+\.(?:mp4|webm|mov|png|jpe?g|gif|webp)/gi;
const MAX_RESULT_CHARS = 6000;
const MAX_MEDIA_ARTIFACTS = 20;

export type QaHarvestArtifact = {
  path: string;
};

export type QaUploadedMedia = {
  path: string;
  url: string;
  downloadUrl?: string;
  kind: "image" | "video";
};

export type QaFailedUpload = {
  path: string;
  reason: string;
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

export function commentsHaveLocalArtifactPaths(comments: Array<{ body: string }>) {
  return comments.some((comment) => {
    LOCAL_ARTIFACT_PATTERN.lastIndex = 0;
    return LOCAL_ARTIFACT_PATTERN.test(comment.body);
  });
}

export function isLocalFilesystemMediaUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  return (
    trimmed.startsWith("/opt/cursor/artifacts/") ||
    trimmed.startsWith("/cursor/stores/") ||
    trimmed.startsWith("artifacts/") ||
    trimmed.startsWith("./artifacts/") ||
    MEDIA_EXT.test(trimmed)
  );
}

export function normalizeArtifactPath(path: string) {
  let value = path.trim().replace(/\\/g, "/");
  value = value.replace(/^file:\/\//i, "");
  const opt = "/opt/cursor/artifacts/";
  if (value.startsWith(opt)) {
    value = `artifacts/${value.slice(opt.length)}`;
  }
  const storeMatch = value.match(/\/cursor\/stores\/[^/]+\/artifacts\/(.+)$/);
  if (storeMatch?.[1]) {
    value = `artifacts/${storeMatch[1]}`;
  }
  value = value.replace(/^\.\//, "");
  if (value.startsWith("/")) {
    value = value.slice(1);
  }
  if (!value.startsWith("artifacts/") && !value.includes("/")) {
    value = `artifacts/${value}`;
  }
  return value;
}

export function artifactFileName(path: string) {
  const normalized = normalizeArtifactPath(path);
  const base = normalized.split("/").pop() ?? "artifact";
  return base.replace(/[^A-Za-z0-9._-]+/g, "-") || "artifact";
}

export function isImageArtifact(path: string) {
  return IMAGE_EXT.test(path);
}

export function isVideoArtifact(path: string) {
  return VIDEO_EXT.test(path);
}

export function isMediaArtifact(path: string) {
  return MEDIA_EXT.test(path);
}

export function extractMediaLinks(text: string) {
  const links = new Set<string>();
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0]?.replace(/[.,;:]+$/, "") ?? "";
    if (isLocalFilesystemMediaUrl(url)) {
      continue;
    }
    if (ARTIFACT_EXT.test(url) || /\/artifacts\//i.test(url)) {
      links.add(url);
    }
  }
  return [...links];
}

export function extractArtifactPathsFromText(text: string) {
  const paths = new Set<string>();
  for (const match of text.matchAll(ARTIFACT_PATH_IN_TEXT)) {
    paths.add(normalizeArtifactPath(match[0] ?? ""));
  }
  return [...paths];
}

export function videoArtifacts(artifacts: QaHarvestArtifact[]) {
  return artifacts.filter((artifact) => isVideoArtifact(artifact.path));
}

export function selectQaMediaArtifacts(
  artifacts: QaHarvestArtifact[],
  resultText = "",
) {
  const selected = new Map<string, QaHarvestArtifact>();
  for (const artifact of artifacts) {
    const path = normalizeArtifactPath(artifact.path);
    if (isMediaArtifact(path)) {
      selected.set(path, { path });
    }
  }
  for (const path of extractArtifactPathsFromText(resultText)) {
    if (isMediaArtifact(path) && !selected.has(path)) {
      selected.set(path, { path });
    }
  }
  return [...selected.values()].slice(0, MAX_MEDIA_ARTIFACTS);
}

export function rewriteLocalArtifactPaths(
  text: string,
  uploaded: Array<{ path: string; url: string }>,
) {
  const byPath = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const item of uploaded) {
    const normalized = normalizeArtifactPath(item.path);
    byPath.set(normalized, item.url);
    byPath.set(item.path, item.url);
    byName.set(artifactFileName(normalized), item.url);
  }

  const replacePath = (raw: string) => {
    const normalized = normalizeArtifactPath(raw);
    return byPath.get(normalized) ?? byName.get(artifactFileName(normalized)) ?? raw;
  };

  let rewritten = text.replace(LOCAL_ARTIFACT_PATTERN, (match) => replacePath(match));
  rewritten = rewritten.replace(
    /(?<![/\w.-])artifacts\/[A-Za-z0-9._/-]+\.(?:mp4|webm|mov|png|jpe?g|gif|webp)/gi,
    (match) => replacePath(match),
  );
  rewritten = rewritten.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (full, alt: string, src: string) => {
      const target = src.trim();
      if (!isLocalFilesystemMediaUrl(target)) {
        return full;
      }
      const url = replacePath(target);
      if (url === target || isLocalFilesystemMediaUrl(url)) {
        return `${alt} (local artifact path omitted: \`${target}\`)`;
      }
      return `![${alt}](${url})`;
    },
  );
  return rewritten;
}

export function evidenceRepoPath(input: {
  issue: number;
  runId: string;
  artifactPath: string;
}) {
  const run = input.runId.replace(/[^A-Za-z0-9._-]+/g, "-");
  return `${FACTORY_QA_EVIDENCE_DIR}/issue-${input.issue}/${run}/${artifactFileName(input.artifactPath)}`;
}

export function evidenceRawUrl(repo: string, repoPath: string) {
  return `https://raw.githubusercontent.com/${repo}/${FACTORY_QA_EVIDENCE_BRANCH}/${repoPath}`;
}

export function evidenceBlobUrl(repo: string, repoPath: string) {
  return `https://github.com/${repo}/blob/${FACTORY_QA_EVIDENCE_BRANCH}/${repoPath}`;
}

function trimResult(text: string) {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_RESULT_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_RESULT_CHARS)}\n\n…truncated…`;
}

function publicMediaLinks(links: string[]) {
  return links.filter((link) => {
    if (isLocalFilesystemMediaUrl(link)) {
      return false;
    }
    if (/^https?:\/\/(www\.)?cursor\.com\//i.test(link)) {
      return false;
    }
    return true;
  });
}

export function formatOrchestratorQaComment(input: {
  issue: number;
  result: FactoryQaResult["result"];
  agentId: string;
  runId: string;
  agentResult: string;
  uploaded?: QaUploadedMedia[];
  failedUploads?: QaFailedUpload[];
  qaAlreadyCommented?: boolean;
}) {
  const marker = input.result === "pass" ? FACTORY_QA_PASS : FACTORY_QA_FAIL;
  const uploaded = input.uploaded ?? [];
  const failedUploads = input.failedUploads ?? [];
  const rewrittenResult = rewriteLocalArtifactPaths(input.agentResult, uploaded);
  const mediaLinks = publicMediaLinks(extractMediaLinks(rewrittenResult));
  const agentUrl = `https://cursor.com/agents/${input.agentId}`;
  const images = uploaded.filter((item) => item.kind === "image");
  const videos = uploaded.filter((item) => item.kind === "video");

  const intro = input.qaAlreadyCommented
    ? "Posted by the factory orchestrator as the QA validation record. Screenshots and video are uploaded so they render or download from this comment."
    : "Posted by the factory orchestrator from the QA agent result. The QA Cloud Agent could not comment on this issue.";

  const lines = [
    "## Factory QA report",
    "",
    intro,
    "",
    `**QA agent:** ${agentUrl}`,
    `**Run:** \`${input.runId}\``,
    "",
    marker,
    qaRunMarker(input.runId),
    "",
    trimResult(rewrittenResult) || "_The QA agent finished without a written report._",
  ];

  if (images.length > 0 || videos.length > 0 || failedUploads.length > 0 || mediaLinks.length > 0) {
    lines.push("", "### Validation records");
    for (const image of images) {
      const label = artifactFileName(image.path);
      lines.push("", `![${label}](${image.url})`);
    }
    for (const video of videos) {
      const label = artifactFileName(video.path);
      const download = video.downloadUrl ?? video.url;
      lines.push("", `- Video: [${label}](${video.url}) ([download](${download}))`);
    }
    for (const link of mediaLinks) {
      if (uploaded.some((item) => item.url === link || item.downloadUrl === link)) {
        continue;
      }
      lines.push(`- ${link}`);
    }
    if (failedUploads.length > 0) {
      lines.push("", "These artifacts could not be uploaded:");
      for (const failed of failedUploads) {
        lines.push(`- \`${normalizeArtifactPath(failed.path)}\`: ${failed.reason}`);
      }
    }
  }

  lines.push("", `Factory agent for #${input.issue} (qa-engineer, qa)`, "", `Refs #${input.issue}`);
  return lines.join("\n");
}
