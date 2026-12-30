export const FACTORY_DEPLOY_PROMPT = "<!-- factory-deploy-prompt -->";
export const FACTORY_DEPLOY_COMMAND = "/deploy";

const DEPLOY_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

export function isDeployCommand(body: string) {
  return body.trim().toLowerCase() === FACTORY_DEPLOY_COMMAND;
}

export function canRequestDeploy(authorAssociation: string | null | undefined) {
  return DEPLOY_ASSOCIATIONS.has((authorAssociation ?? "").toUpperCase());
}

export function factoryIssueNumberFromPull(pull: {
  title: string;
  body: string | null;
}) {
  const text = `${pull.body ?? ""}\n${pull.title}`;
  const match = text.match(/Factory-Issue:\s*#(\d+)/i) ?? text.match(/#(\d+)/);
  const value = Number(match?.[1]);
  return Number.isInteger(value) && value > 0 ? value : null;
}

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
    "Comment `/deploy` on this pull request or the factory issue to start the Deploy Vercel workflow on `main`.",
    "",
    `Workflow: ${workflowUrl}`,
    "",
    `Factory issue: #${input.issue}`,
    `Merged code PR: ${input.pullUrl}`,
    "",
    deployPromptMarker({ issue: input.issue, pull: input.pull }),
    "",
    `Refs #${input.issue}`,
  ].join("\n");
}
