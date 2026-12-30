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

export function labelNames(issue: GitHubIssue) {
  return issue.labels.map((label) => (typeof label === "string" ? label : label.name));
}

export async function listFactoryIssues(intakeLabel: string) {
  const issues = await github<GitHubIssue[]>(
    `/repos/${repo()}/issues?state=open&labels=${encodeURIComponent(intakeLabel)}&per_page=100`,
  );
  return issues.filter((issue) => !issue.pull_request);
}

export async function listComments(issueNumber: number) {
  return github<GitHubComment[]>(
    `/repos/${repo()}/issues/${issueNumber}/comments?per_page=100`,
  );
}

export async function addComment(issueNumber: number, body: string) {
  return github(`/repos/${repo()}/issues/${issueNumber}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export async function setIssueLabels(issueNumber: number, labels: string[]) {
  return github(`/repos/${repo()}/issues/${issueNumber}/labels`, {
    method: "PUT",
    body: JSON.stringify({ labels }),
  });
}

export async function listOpenPulls() {
  return github<GitHubPull[]>(`/repos/${repo()}/pulls?state=open&per_page=100`);
}

export async function listClosedPulls() {
  return github<GitHubPull[]>(`/repos/${repo()}/pulls?state=closed&per_page=100`);
}

export async function listReviews(pullNumber: number) {
  return github<GitHubReview[]>(`/repos/${repo()}/pulls/${pullNumber}/reviews`);
}

export function findIssuePull(
  pulls: GitHubPull[],
  issueNumber: number,
  kind: "spec" | "impl" | "skills",
) {
  const marker = `Factory-Issue: #${issueNumber}`;
  return pulls.find((pull) => {
    const body = pull.body ?? "";
    if (!body.includes(marker) && !pull.title.includes(`#${issueNumber}`)) {
      return false;
    }
    if (kind === "spec") {
      return pull.head.ref.includes("-spec") || pull.title.startsWith("spec(");
    }
    if (kind === "skills") {
      return pull.head.ref.includes("-skills") || pull.title.startsWith("chore(");
    }
    return pull.head.ref.includes("-impl") || pull.title.startsWith("feat(");
  });
}

export function hasLeadReview(reviews: GitHubReview[]) {
  return reviews.some((review) => (review.body ?? "").includes("<!-- factory-review -->"));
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
