import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { FactoryConfig, FactoryState, ModelSelection } from "./types";

const CONFIG_PATH = join(process.cwd(), ".factory/config.yml");

export function loadFactoryConfig(): FactoryConfig {
  const raw = readFileSync(CONFIG_PATH, "utf8");
  return parse(raw) as FactoryConfig;
}

export function modelForGate(
  config: FactoryConfig,
  gate: FactoryState | "skill-improve",
): ModelSelection {
  return config.models.gates[gate] ?? config.models.default;
}

export function skillsForState(
  config: FactoryConfig,
  state: FactoryState | "skill-improve" | "coding-ui",
): string[] {
  return config.skills.byState[state] ?? [];
}

export function skillPaths(
  config: FactoryConfig,
  state: FactoryState | "skill-improve" | "coding-ui",
): string[] {
  return skillsForState(config, state).map(
    (skill) => `${config.skills.root}/${skill}/SKILL.md`,
  );
}

export function stateLabel(config: FactoryConfig, state: FactoryState): string {
  const map: Record<FactoryState, string> = {
    take: config.labels.take,
    "spec-writing": config.labels.specWriting,
    "spec-review": config.labels.specReview,
    coding: config.labels.coding,
    "code-review": config.labels.codeReview,
    "addressing-review": config.labels.addressingReview,
    qa: config.labels.qa,
    "qa-failed": config.labels.qaFailed,
    "ready-to-deploy": config.labels.readyToDeploy,
    deployed: config.labels.deployed,
  };
  return map[state];
}

export function stateFromLabels(
  config: FactoryConfig,
  labels: string[],
): FactoryState {
  const order: FactoryState[] = [
    "deployed",
    "ready-to-deploy",
    "qa-failed",
    "qa",
    "addressing-review",
    "code-review",
    "coding",
    "spec-review",
    "spec-writing",
    "take",
  ];

  for (const state of order) {
    if (labels.includes(stateLabel(config, state))) {
      return state;
    }
  }

  return "take";
}

export function columnForState(state: FactoryState) {
  switch (state) {
    case "take":
      return "take" as const;
    case "spec-writing":
    case "coding":
    case "addressing-review":
    case "qa-failed":
      return "in-progress" as const;
    case "spec-review":
    case "code-review":
      return "review" as const;
    case "qa":
      return "qa" as const;
    case "ready-to-deploy":
      return "ready-to-deploy" as const;
    case "deployed":
      return "done" as const;
  }
}

export function roleForIssue(config: FactoryConfig, labels: string[], state: FactoryState) {
  if (state === "spec-writing" || state === "spec-review") {
    return state === "spec-review" ? "lead-review" : "lead-spec";
  }
  if (state === "code-review") {
    return "lead-review";
  }
  if (state === "qa") {
    return "qa-engineer";
  }
  if (labels.includes(config.labels.ui)) {
    return "ui-engineer";
  }
  return "software-engineer";
}

export const STATE_LABELS_LIST = (config: FactoryConfig) => [
  config.labels.take,
  config.labels.specWriting,
  config.labels.specReview,
  config.labels.coding,
  config.labels.codeReview,
  config.labels.addressingReview,
  config.labels.qa,
  config.labels.qaFailed,
  config.labels.readyToDeploy,
  config.labels.deployed,
];
