export const FACTORY_STATES = [
  "take",
  "spec-writing",
  "spec-review",
  "coding",
  "code-review",
  "addressing-review",
  "qa",
  "qa-failed",
  "ready-to-deploy",
  "deployed",
] as const;

export type FactoryState = (typeof FACTORY_STATES)[number];

export type FactoryColumn =
  | "take"
  | "in-progress"
  | "review"
  | "qa"
  | "ready-to-deploy"
  | "done";

export type ModelSelection = {
  id: string;
  params?: Array<{ id: string; value: string }>;
};

export type FactoryConfig = {
  project: {
    type: "web" | "mobile";
    qaRunner: "playwright" | "maestro";
    githubRepo: string;
    defaultBranch: string;
    specDir: string;
  };
  concurrency: {
    maxAgents: number;
  };
  models: {
    default: ModelSelection;
    gates: Partial<Record<FactoryState | "skill-improve", ModelSelection>>;
  };
  skills: {
    root: string;
    autoImprove: {
      enabled: boolean;
      gate: "skill-improve";
      maxOpenPrs: number;
      triggerOn: Array<FactoryState | "skill-improve">;
    };
    byState: Partial<Record<FactoryState | "skill-improve" | "coding-ui", string[]>>;
  };
  labels: {
    intake: string;
    ui: string;
    take: string;
    specWriting: string;
    specReview: string;
    coding: string;
    codeReview: string;
    addressingReview: string;
    qa: string;
    qaFailed: string;
    readyToDeploy: string;
    deployed: string;
    skillImprove: string;
  };
};

export type FactoryAgentRecord = {
  issue: number;
  role: string;
  state: string;
  agentId: string;
  model: string;
  kind: "work" | "review" | "qa" | "skill-improve";
};

export type PipelineStatus = "running" | "passed" | "failed";

export type BoardPullPipeline = {
  url: string;
  label: string;
  lint: PipelineStatus;
  unitTests: PipelineStatus;
};

export type BoardCard = {
  number: number;
  title: string;
  url: string;
  state: FactoryState;
  column: FactoryColumn;
  role: string;
  labels: string[];
  specPrUrl?: string;
  implPrUrl?: string;
  specPr?: BoardPullPipeline;
  implPr?: BoardPullPipeline;
  agentId?: string;
  agentUrl?: string;
  model?: string;
  updatedAt: string;
};
