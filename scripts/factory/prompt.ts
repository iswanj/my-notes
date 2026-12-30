import { skillPaths } from "../../src/lib/factory/config";
import { factoryPrTitleExample, type FactoryPrKind } from "../../src/lib/factory/titles";
import type { FactoryConfig, FactoryState } from "../../src/lib/factory/types";

function prKindForState(
  state: FactoryState | "skill-improve" | "coding-ui",
): FactoryPrKind | null {
  if (state === "spec-writing") {
    return "spec";
  }
  if (state === "skill-improve") {
    return "skills";
  }
  if (state === "coding" || state === "coding-ui" || state === "qa-failed") {
    return "impl";
  }
  return null;
}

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
  const prKind = prKindForState(input.state);
  const titleInstruction = prKind
    ? `If you open or update a pull request, the title must start with [${input.role}] and keep the rest useful. Example: \`${factoryPrTitleExample(input.role, prKind, input.issueNumber)}\`.`
    : `If you open a pull request, the title must start with [${input.role}] and keep the rest useful.`;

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
    `Reference the factory issue with \`Factory-Issue: #${input.issueNumber}\` and \`Refs #${input.issueNumber}\`. Do not use Resolves, Fixes, Closes, or other GitHub closing keywords in the pull request body or commit messages. The factory issue stays open until QA passes.`,
    titleInstruction,
    input.extra ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}
