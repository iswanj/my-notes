import {
  findIssuePull as matchIssuePull,
  latestMergedIssuePull as matchLatestMergedIssuePull,
} from "../../src/lib/factory/pulls";

type GitHubIssue = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  labels: Array<{ name: string } | string>;
  pull_request?: unknown;
  updated_at: string;
  state: string;
};

type GitHubComment = {
  id: number;
  body: string;
  created_at: string;
  user: { login: string } | null;
};

type GitHubPull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  merged_at: string | null;
  head: { ref: string; sha: string };
  requested_reviewers: Array<{ login: string }>;
};

type GitHubReview = {
  user: { login: string } | null;
  state: string;
  body: string | null;
};

function presentEnv(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function githubToken() {
  return presentEnv("FACTORY_GITHUB_TOKEN") ?? presentEnv("GITHUB_TOKEN");
}

function token() {
  const value = githubToken();
  if (!value) {
    throw new Error("FACTORY_GITHUB_TOKEN or GITHUB_TOKEN is required");
  }
  return value;
}

function repo() {
  const value = process.env.FACTORY_GITHUB_REPO ?? process.env.GITHUB_REPOSITORY;
  if (!value) {
    throw new Error("FACTORY_GITHUB_REPO or GITHUB_REPOSITORY is required");
  }
  return value;
}

async function github<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token()}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GitHub ${path} failed: ${response.status} ${text}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

const GITHUB_LIST_PAGE_SIZE = 100;
const GITHUB_LIST_MAX_PAGES = 100;

/** Fetch every page of a GitHub list endpoint, preserving API order. */
async function githubList<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= GITHUB_LIST_MAX_PAGES; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const batch = await github<T[]>(
      `${path}${separator}per_page=${GITHUB_LIST_PAGE_SIZE}&page=${page}`,
    );
    items.push(...batch);
    if (batch.length < GITHUB_LIST_PAGE_SIZE) {
      return items;
    }
  }
  throw new Error(`GitHub ${path} exceeded ${GITHUB_LIST_MAX_PAGES} pages`);
}

export function labelNames(issue: GitHubIssue) {
  return issue.labels.map((label) => (typeof label === "string" ? label : label.name));
}

export async function getIssue(issueNumber: number) {
  return github<GitHubIssue>(`/repos/${repo()}/issues/${issueNumber}`);
}

export async function getPull(pullNumber: number) {
  return github<GitHubPull>(`/repos/${repo()}/pulls/${pullNumber}`);
}

export async function dispatchDeployWorkflow(ref: string) {
  return github(`/repos/${repo()}/actions/workflows/deploy-vercel.yml/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref }),
  });
}

export async function dispatchWorkflow(workflowFile: string, ref: string) {
  return github(`/repos/${repo()}/actions/workflows/${workflowFile}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref }),
  });
}

type GitHubWorkflowRun = {
  id: number;
  status: string;
  created_at: string;
  run_started_at?: string;
};

export async function latestWorkflowRun(workflowFile: string) {
  const payload = await github<{ workflow_runs?: GitHubWorkflowRun[] }>(
    `/repos/${repo()}/actions/workflows/${workflowFile}/runs?per_page=1`,
  );
  return payload.workflow_runs?.[0] ?? null;
}

export async function listFactoryIssues(
  intakeLabel: string,
  state: "open" | "closed" | "all" = "all",
) {
  const issues = await githubList<GitHubIssue>(
    `/repos/${repo()}/issues?state=${state}&labels=${encodeURIComponent(intakeLabel)}`,
  );
  return issues.filter((issue) => !issue.pull_request);
}

export async function setIssueState(
  issueNumber: number,
  state: "open" | "closed",
  stateReason?: "completed" | "reopened" | "not_planned",
) {
  return github(`/repos/${repo()}/issues/${issueNumber}`, {
    method: "PATCH",
    body: JSON.stringify({
      state,
      ...(stateReason ? { state_reason: stateReason } : {}),
    }),
  });
}

export async function listComments(issueNumber: number) {
  return githubList<GitHubComment>(
    `/repos/${repo()}/issues/${issueNumber}/comments`,
  );
}

export async function addComment(issueNumber: number, body: string) {
  return github(`/repos/${repo()}/issues/${issueNumber}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

async function githubAllow404<T>(path: string, init?: RequestInit): Promise<T | null> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token()}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GitHub ${path} failed: ${response.status} ${text}`);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function githubRepoName() {
  return repo();
}

export async function getBranchSha(branch: string) {
  const payload = await githubAllow404<{ object?: { sha?: string } }>(
    `/repos/${repo()}/git/ref/heads/${encodeURIComponent(branch)}`,
  );
  return payload?.object?.sha ?? null;
}

export async function createBranch(branch: string, sha: string) {
  try {
    await github(`/repos/${repo()}/git/refs`, {
      method: "POST",
      body: JSON.stringify({
        ref: `refs/heads/${branch}`,
        sha,
      }),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Reference already exists")) {
      return;
    }
    throw error;
  }
}

export async function getRepoFileSha(path: string, branch: string) {
  const payload = await githubAllow404<{ sha?: string }>(
    `/repos/${repo()}/contents/${path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}?ref=${encodeURIComponent(branch)}`,
  );
  return payload?.sha ?? null;
}

export async function putRepoFile(input: {
  path: string;
  branch: string;
  content: Buffer;
  message: string;
}) {
  const sha = await getRepoFileSha(input.path, input.branch);
  return github<{ content?: { download_url?: string; html_url?: string } }>(
    `/repos/${repo()}/contents/${input.path
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`,
    {
      method: "PUT",
      body: JSON.stringify({
        message: input.message,
        content: input.content.toString("base64"),
        branch: input.branch,
        ...(sha ? { sha } : {}),
      }),
    },
  );
}

export async function setIssueLabels(issueNumber: number, labels: string[]) {
  return github(`/repos/${repo()}/issues/${issueNumber}/labels`, {
    method: "PUT",
    body: JSON.stringify({ labels }),
  });
}

export async function listOpenPulls() {
  return githubList<GitHubPull>(`/repos/${repo()}/pulls?state=open`);
}

export async function listClosedPulls() {
  return githubList<GitHubPull>(`/repos/${repo()}/pulls?state=closed`);
}

export async function listReviews(pullNumber: number) {
  return githubList<GitHubReview>(`/repos/${repo()}/pulls/${pullNumber}/reviews`);
}

export function findIssuePull(
  pulls: GitHubPull[],
  issueNumber: number,
  kind: "spec" | "impl" | "skills",
) {
  return matchIssuePull(pulls, issueNumber, kind);
}

export function latestMergedIssuePull(
  pulls: GitHubPull[],
  issueNumber: number,
  kind: "spec" | "impl" | "skills",
) {
  return matchLatestMergedIssuePull(pulls, issueNumber, kind);
}

export const FACTORY_REVIEW_MARKER = "<!-- factory-review -->";

function bodyHasFactoryReviewMarker(text: string | null | undefined) {
  return (text ?? "").includes(FACTORY_REVIEW_MARKER);
}

/** Lead review is recorded on a PR review, or on the PR conversation when review API access is unavailable. */
export function hasLeadReview(
  reviews: GitHubReview[],
  pullComments: GitHubComment[] = [],
) {
  if (reviews.some((review) => bodyHasFactoryReviewMarker(review.body))) {
    return true;
  }
  return pullComments.some((comment) => bodyHasFactoryReviewMarker(comment.body));
}

export function hasChangesRequested(reviews: GitHubReview[]) {
  const latestByUser = new Map<string, string>();
  for (const review of reviews) {
    const login = review.user?.login ?? "unknown";
    if (review.state === "COMMENTED") {
      continue;
    }
    latestByUser.set(login, review.state);
  }
  return [...latestByUser.values()].includes("CHANGES_REQUESTED");
}

export function hasHumanApproval(reviews: GitHubReview[]) {
  return reviews.some((review) => {
    const login = review.user?.login ?? "";
    const isBot = login.endsWith("[bot]") || login === "cursor" || login === "cursoragent";
    return review.state === "APPROVED" && !isBot;
  });
}

export type { GitHubComment, GitHubIssue, GitHubPull, GitHubReview };
