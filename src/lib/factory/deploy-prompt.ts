export const FACTORY_DEPLOY_PROMPT = "<!-- factory-deploy-prompt -->";

export function deployWorkflowUrl(repo: string) {
  return `https://github.com/${repo}/actions/workflows/deploy-vercel.yml`;
}

export function deployPromptMarker(input: { issue: number; pull: number }) {
  return `${FACTORY_DEPLOY_PROMPT} issue=${input.issue} pr=${input.pull}`;
}

export function hasDeployPrompt(
  comments: Array<{ body: string }>,
  input: { issue: number; pull: number },
) {
  const marker = deployPromptMarker(input);
  return comments.some((comment) => comment.body.includes(marker));
}

export function formatDeployPrompt(input: {
  repo: string;
  issue: number;
  pull: number;
  pullUrl: string;
}) {
  const workflowUrl = deployWorkflowUrl(input.repo);
  return [
    "## Ready to deploy",
    "",
    "QA passed. Production does not deploy on merge.",
    "",
    `**Click to deploy:** [Run Deploy Vercel](${workflowUrl})`,
    "",
    "On that page:",
    "1. Click **Run workflow**",
    "2. Choose branch `main`",
    "3. Click **Run workflow** again",
    "",
    `Factory issue: #${input.issue}`,
    `Merged code PR: ${input.pullUrl}`,
    "",
    deployPromptMarker({ issue: input.issue, pull: input.pull }),
    "",
    `Refs #${input.issue}`,
  ].join("\n");
}
