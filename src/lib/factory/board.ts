import {
  columnForState,
  loadFactoryConfig,
  roleForIssue,
  stateFromLabels,
} from "./config";
import { latestAgentRecord } from "./markers";
import type { BoardCard } from "./types";

type GitHubIssue = {
  number: number;
  title: string;
  html_url: string;
  labels: Array<{ name: string }>;
  pull_request?: unknown;
  updated_at: string;
};

type GitHubPull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  head: { ref: string };
};

type GitHubComment = { body: string };

function token() {
  return process.env.FACTORY_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN ?? "";
}

async function github<T>(path: string): Promise<T> {
  const auth = token();
  if (!auth) {
    throw new Error("FACTORY_GITHUB_TOKEN is not set");
  }

  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${auth}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`GitHub ${path} failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

function findPull(pulls: GitHubPull[], issueNumber: number, kind: "spec" | "impl") {
  return pulls.find((pull) => {
    const body = pull.body ?? "";
    const matchesIssue =
      body.includes(`Factory-Issue: #${issueNumber}`) || pull.title.includes(`#${issueNumber}`);
    if (!matchesIssue) {
      return false;
    }
    if (kind === "spec") {
      return pull.head.ref.includes("-spec") || pull.title.startsWith("spec(");
    }
    return pull.head.ref.includes("-impl") || pull.title.startsWith("feat(");
  });
}

export async function loadBoard(): Promise<{
  cards: BoardCard[];
  error?: string;
  repo: string;
}> {
  const config = loadFactoryConfig();
  const repo = process.env.FACTORY_GITHUB_REPO ?? config.project.githubRepo;

  if (!token()) {
    return {
      cards: [],
      repo,
      error: "Set FACTORY_GITHUB_TOKEN to load factory issues from GitHub.",
    };
  }

  try {
    const [issues, openPulls, closedPulls] = await Promise.all([
      github<GitHubIssue[]>(
        `/repos/${repo}/issues?state=all&labels=${encodeURIComponent(config.labels.intake)}&per_page=100`,
      ),
      github<GitHubPull[]>(`/repos/${repo}/pulls?state=open&per_page=100`),
      github<GitHubPull[]>(`/repos/${repo}/pulls?state=closed&per_page=100`),
    ]);

    const pulls = [...openPulls, ...closedPulls];
    const cards: BoardCard[] = [];

    for (const issue of issues.filter((item) => !item.pull_request)) {
      const labels = issue.labels.map((label) => label.name);
      const state = stateFromLabels(config, labels);
      const comments = await github<GitHubComment[]>(
        `/repos/${repo}/issues/${issue.number}/comments?per_page=100`,
      );
      const agent = latestAgentRecord(comments);
      const specPr = findPull(pulls, issue.number, "spec");
      const implPr = findPull(pulls, issue.number, "impl");

      cards.push({
        number: issue.number,
        title: issue.title,
        url: issue.html_url,
        state,
        column: columnForState(state),
        role: roleForIssue(config, labels, state),
        labels,
        specPrUrl: specPr?.html_url,
        implPrUrl: implPr?.html_url,
        agentId: agent?.agentId,
        agentUrl: agent?.agentId ? `https://cursor.com/agents/${agent.agentId}` : undefined,
        model: agent?.model,
        updatedAt: issue.updated_at,
      });
    }

    return { cards, repo };
  } catch (error) {
    return {
      cards: [],
      repo,
      error: error instanceof Error ? error.message : "Failed to load the factory board",
    };
  }
}
