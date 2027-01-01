import {
  FACTORY_QA_EVIDENCE_BRANCH,
  evidenceBlobUrl,
  evidenceRawUrl,
  evidenceRepoPath,
  isImageArtifact,
  isVideoArtifact,
  normalizeArtifactPath,
  type QaFailedUpload,
  type QaUploadedMedia,
} from "../../src/lib/factory/qa-harvest";
import { downloadArtifact } from "./cursor";
import {
  createBranch,
  getBranchSha,
  githubRepoName,
  putRepoFile,
} from "./github";

const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;

export async function ensureQaEvidenceBranch(defaultBranch: string) {
  const existing = await getBranchSha(FACTORY_QA_EVIDENCE_BRANCH);
  if (existing) {
    return FACTORY_QA_EVIDENCE_BRANCH;
  }
  const baseSha = await getBranchSha(defaultBranch);
  if (!baseSha) {
    throw new Error(`Could not read ${defaultBranch} to create ${FACTORY_QA_EVIDENCE_BRANCH}`);
  }
  await createBranch(FACTORY_QA_EVIDENCE_BRANCH, baseSha);
  return FACTORY_QA_EVIDENCE_BRANCH;
}

export async function uploadQaMediaArtifacts(input: {
  agentId: string;
  issue: number;
  runId: string;
  artifacts: Array<{ path: string }>;
  defaultBranch: string;
}): Promise<{ uploaded: QaUploadedMedia[]; failedUploads: QaFailedUpload[] }> {
  const uploaded: QaUploadedMedia[] = [];
  const failedUploads: QaFailedUpload[] = [];
  if (input.artifacts.length === 0) {
    return { uploaded, failedUploads };
  }

  try {
    await ensureQaEvidenceBranch(input.defaultBranch);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "could not create evidence branch";
    return {
      uploaded,
      failedUploads: input.artifacts.map((artifact) => ({
        path: artifact.path,
        reason,
      })),
    };
  }

  const repo = githubRepoName();
  for (const artifact of input.artifacts) {
    const path = normalizeArtifactPath(artifact.path);
    try {
      const bytes = await downloadArtifact(input.agentId, path);
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        throw new Error(`artifact is ${bytes.byteLength} bytes, over the ${MAX_UPLOAD_BYTES} byte upload cap`);
      }
      const repoPath = evidenceRepoPath({
        issue: input.issue,
        runId: input.runId,
        artifactPath: path,
      });
      await putRepoFile({
        path: repoPath,
        branch: FACTORY_QA_EVIDENCE_BRANCH,
        content: bytes,
        message: `chore: factory QA evidence for #${input.issue} ${input.runId}`,
      });
      const rawUrl = evidenceRawUrl(repo, repoPath);
      if (isImageArtifact(path)) {
        uploaded.push({ path, url: rawUrl, kind: "image" });
      } else if (isVideoArtifact(path)) {
        uploaded.push({
          path,
          url: evidenceBlobUrl(repo, repoPath),
          downloadUrl: rawUrl,
          kind: "video",
        });
      }
    } catch (error) {
      failedUploads.push({
        path,
        reason: error instanceof Error ? error.message : "upload failed",
      });
    }
  }

  return { uploaded, failedUploads };
}
