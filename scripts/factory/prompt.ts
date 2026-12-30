import { skillPaths } from "../../src/lib/factory/config";
import type { FactoryConfig, FactoryState } from "../../src/lib/factory/types";

export function buildPrompt(input: {
  config: FactoryConfig;
  issueNumber: number;
  issueTitle: string;
  issueBody: string;
  state: FactoryState | "skill-improve" | "coding-ui";
  role: string;
  extra?: string;
}) {
  const skills = skillPaths(input.config, input.state);
  const skillBlock =
    skills.length === 0
      ? "No extra skills are configured for this state."
      : skills.map((path) => `- Read and follow \`${path}\``).join("\n");

  return [
    `You are the factory ${input.role} working on GitHub issue #${input.issueNumber}: ${input.issueTitle}.`,
    `Current gate: ${input.state}.`,
    `Project type: ${input.config.project.type}. QA runner: ${input.config.project.qaRunner}.`,
    "",
    "Issue body:",
    input.issueBody || "(no description)",
    "",
    "Required skills for this gate:",
    skillBlock,
    "",
    "Also read `.factory/config.yml` and `.cursor/agents/` for your role.",
    "Do not merge pull requests. Do not change factory labels.",
    input.extra ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}
