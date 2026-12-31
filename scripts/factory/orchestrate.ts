import {
  columnForState,
  loadFactoryConfig,
  modelForGate,
  roleForIssue,
  STATE_LABELS_LIST,
  stateFromLabels,
  stateLabel,
} from "../../src/lib/factory/config";
import {
  shouldCloseFactoryIssue,
  shouldProcessFactoryIssue,
  shouldReopenFactoryIssue,
} from "../../src/lib/factory/issue-lifecycle";
import { formatDeployPrompt, hasDeployPrompt } from "../../src/lib/factory/deploy-prompt";
import { implLoopGate, latestQaResult } from "../../src/lib/factory/impl-gate";
import { formatAgentComment, latestAgentRecord } from "../../src/lib/factory/markers";
import type { FactoryAgentRecord, FactoryConfig, FactoryState } from "../../src/lib/factory/types";
import {
  createAgent,
  cursorApiKey,
  followUp,
  getAgent,
  isDryRun,
} from "./cursor";
import {
  addComment,
  findIssuePull,
  githubToken,
  hasChangesRequested,
  hasLeadReview,
  labelNames,
  latestMergedIssuePull,
  listClosedPulls,
  listComments,
  listFactoryIssues,
  listOpenPulls,
  listReviews,
  setIssueLabels,
  setIssueState,
  type GitHubIssue,
  type GitHubPull,
} from "./github";
import { buildPrompt } from "./prompt";
import { harvestFinishedQa } from "./qa-harvest";

function repoUrl(config: FactoryConfig) {
  return `https://github.com/${config.project.githubRepo}`;
}

function preservedLabels(config: FactoryConfig, labels: string[]) {
  const stateLabels = new Set(STATE_LABELS_LIST(config));
  return labels.filter((label) => !stateLabels.has(label));
}

async function moveState(
  config: FactoryConfig,
  issue: GitHubIssue,
  next: FactoryState,
) {
  const labels = [...preservedLabels(config, labelNames(issue)), stateLabel(config, next)];
  if (!labels.includes(config.labels.intake)) {
    labels.unshift(config.labels.intake);
  }
  await setIssueLabels(issue.number, labels);
  issue.labels = labels.map((name) => ({ name }));
}

async function agentIsActive(agentId: string) {
  if (isDryRun()) {
    return false;
  }
  try {
    const agent = await getAgent(agentId);
    return agent.status === "ACTIVE";
  } catch {
    return false;
  }
}

async function launchOrResume(input: {
  config: FactoryConfig;
  issue: GitHubIssue;
  state: FactoryState | "skill-improve" | "coding-ui";
  role: string;
  kind: FactoryAgentRecord["kind"];
  prUrl?: string;
  autoCreatePR: boolean;
  extra?: string;
  activeCount: { value: number };
}) {
  const comments = await listComments(input.issue.number);
  const existing = latestAgentRecord(comments, input.kind);
  const prompt = buildPrompt({
    config: input.config,
    issueNumber: input.issue.number,
    issueTitle: input.issue.title,
    issueBody: input.issue.body ?? "",
    state: input.state,
    role: input.role,
    extra: input.extra,
  });

  if (existing?.agentId && (await agentIsActive(existing.agentId))) {
    console.log(`#${input.issue.number}: ${input.kind} agent ${existing.agentId} still running`);
    return existing;
  }

  if (input.activeCount.value >= input.config.concurrency.maxAgents) {
    console.log(`#${input.issue.number}: concurrency cap reached`);
    return existing;
  }

  const model = modelForGate(
    input.config,
    input.state === "coding-ui" ? "coding" : input.state,
  );

  if (isDryRun()) {
    console.log(
      `#${input.issue.number}: dry-run ${input.kind} ${input.role} model=${model.id} state=${input.state}`,
    );
    return existing;
  }

  let agentId = existing?.agentId;
  if (agentId && existing?.role === input.role) {
    try {
      const agent = await getAgent(agentId);
      if (agent.status === "IDLE") {
        await followUp(agentId, prompt);
        input.activeCount.value += 1;
        await addComment(
          input.issue.number,
          formatAgentComment({
            issue: input.issue.number,
            role: input.role,
            state: input.state,
            agentId,
            model: model.id,
            kind: input.kind,
          }),
        );
        return { ...existing, state: input.state, model: model.id };
      }
    } catch (error) {
      console.warn(`#${input.issue.number}: resume failed, launching a new agent`, error);
      agentId = undefined;
    }
  }

  const created = await createAgent({
    name: `factory #${input.issue.number} ${input.role}`,
    prompt,
    model,
    repoUrl: repoUrl(input.config),
    startingRef: input.config.project.defaultBranch,
    prUrl: input.prUrl,
    autoCreatePR: input.autoCreatePR,
    workOnCurrentBranch: Boolean(input.prUrl),
  });

  input.activeCount.value += 1;
  const record: FactoryAgentRecord = {
    issue: input.issue.number,
    role: input.role,
    state: input.state,
    agentId: created.agent.id,
    model: model.id,
    kind: input.kind,
  };
  await addComment(input.issue.number, formatAgentComment(record));
  return record;
}

async function maybePostDeployPrompt(
  config: FactoryConfig,
  issue: GitHubIssue,
  closedPulls: GitHubPull[],
) {
  const implPull = latestMergedIssuePull(closedPulls, issue.number, "impl");
  if (!implPull) {
    return;
  }

  const prompt = {
    issue: issue.number,
    pull: implPull.number,
  };
  const [issueComments, pullComments] = await Promise.all([
    listComments(issue.number),
    listComments(implPull.number),
  ]);
  const postedOnIssue = hasDeployPrompt(issueComments, prompt);
  const postedOnPull = hasDeployPrompt(pullComments, prompt);
  if (postedOnIssue && postedOnPull) {
    return;
  }
  if (isDryRun()) {
    console.log(`#${issue.number}: dry-run deploy prompt for PR #${implPull.number}`);
    return;
  }

  const body = formatDeployPrompt({
    repo: config.project.githubRepo,
    issue: issue.number,
    pull: implPull.number,
    pullUrl: implPull.html_url,
  });
  if (!postedOnPull) {
    await addComment(implPull.number, body);
  }
  if (!postedOnIssue) {
    await addComment(issue.number, body);
  }
  console.log(
    `#${issue.number}: posted manual deploy prompt on PR #${implPull.number} and the issue`,
  );
}

async function maybeImproveSkills(
  config: FactoryConfig,
  issue: GitHubIssue,
  state: FactoryState,
  openPulls: GitHubPull[],
  closedPulls: GitHubPull[],
  activeCount: { value: number },
) {
  if (!config.skills.autoImprove.enabled) {
    return;
  }
  if (!config.skills.autoImprove.triggerOn.includes(state)) {
    return;
  }

  const skillPr =
    findIssuePull(openPulls, issue.number, "skills") ??
    findIssuePull(closedPulls, issue.number, "skills");
  if (skillPr) {
    return;
  }

  const comments = await listComments(issue.number);
  if (latestAgentRecord(comments, "skill-improve")) {
    return;
  }

  const busyKinds: Array<FactoryAgentRecord["kind"]> = ["work", "review", "qa"];
  for (const kind of busyKinds) {
    const record = latestAgentRecord(comments, kind);
    if (record?.agentId && (await agentIsActive(record.agentId))) {
      return;
    }
  }

  await launchOrResume({
    config,
    issue,
    state: "skill-improve",
    role: "lead-spec",
    kind: "skill-improve",
    autoCreatePR: true,
    extra:
      "This is a skill-improve gate. Update factory skills only. Do not change product code.",
    activeCount,
  });
}

async function processIssue(
  config: FactoryConfig,
  issue: GitHubIssue,
  openPulls: GitHubPull[],
  closedPulls: GitHubPull[],
  activeCount: { value: number },
) {
  let labels = labelNames(issue);
  let state = stateFromLabels(config, labels);

  if (!STATE_LABELS_LIST(config).some((label) => labels.includes(label))) {
    await moveState(config, issue, "take");
    state = "take";
    labels = labelNames(issue);
  }

  const specOpen = findIssuePull(openPulls, issue.number, "spec");
  const specMerged = findIssuePull(closedPulls, issue.number, "spec")?.merged_at;
  const implOpen = findIssuePull(openPulls, issue.number, "impl");
  const implMerged = latestMergedIssuePull(closedPulls, issue.number, "impl")?.merged_at;
  let comments = await listComments(issue.number);
  if (!implOpen && implMerged) {
    const harvested = await harvestFinishedQa({
      issueNumber: issue.number,
      comments,
      latestImplMergedAt: implMerged,
      defaultBranch: config.project.defaultBranch,
    });
    if (harvested) {
      comments = await listComments(issue.number);
    }
  }
  const latestQa = latestQaResult(comments);
  const qaPass = latestQa?.result === "pass";
  const implGate = implLoopGate({
    hasOpenImpl: Boolean(implOpen),
    latestImplMergedAt: implMerged ?? null,
    latestQa,
  });

  if (
    shouldReopenFactoryIssue({
      qaPass,
      state,
      issueState: issue.state,
    })
  ) {
    console.log(`#${issue.number}: reopening factory issue closed before QA finished`);
    if (!isDryRun()) {
      await setIssueState(issue.number, "open", "reopened");
    }
    issue.state = "open";
  }

  if (implGate === "open-impl" && implOpen) {
    const reviews = await listReviews(implOpen.number);
    const implPullComments = await listComments(implOpen.number);
    if (hasChangesRequested(reviews)) {
      await moveState(config, issue, "addressing-review");
      await launchOrResume({
        config,
        issue,
        state: "addressing-review",
        role: roleForIssue(config, labels, "coding"),
        kind: "work",
        prUrl: implOpen.html_url,
        autoCreatePR: false,
        extra: `Address review comments on ${implOpen.html_url}.`,
        activeCount,
      });
      await maybeImproveSkills(
        config,
        issue,
        "addressing-review",
        openPulls,
        closedPulls,
        activeCount,
      );
      return;
    }

    await moveState(config, issue, "code-review");
    if (!hasLeadReview(reviews, implPullComments)) {
      await launchOrResume({
        config,
        issue,
        state: "code-review",
        role: "lead-review",
        kind: "review",
        prUrl: implOpen.html_url,
        autoCreatePR: false,
        extra: `Review implementation PR ${implOpen.html_url} against the merged spec. A human must also review.`,
        activeCount,
      });
    }
    return;
  }

  if (implGate === "ready-to-deploy") {
    if (state !== "ready-to-deploy" && state !== "deployed") {
      await moveState(config, issue, "ready-to-deploy");
      state = "ready-to-deploy";
    }
    if (state === "ready-to-deploy") {
      await maybePostDeployPrompt(config, issue, closedPulls);
    }
    await maybeImproveSkills(config, issue, "ready-to-deploy", openPulls, closedPulls, activeCount);
    if (
      shouldCloseFactoryIssue({
        qaPass,
        state,
        issueState: issue.state,
      })
    ) {
      console.log(`#${issue.number}: closing factory issue after QA passed`);
      if (!isDryRun()) {
        await setIssueState(issue.number, "closed", "completed");
      }
      issue.state = "closed";
    }
    return;
  }

  if (implGate === "qa-failed") {
    await moveState(config, issue, "qa-failed");
    await launchOrResume({
      config,
      issue,
      state: "qa-failed",
      role: roleForIssue(config, labels, "coding"),
      kind: "work",
      autoCreatePR: true,
      extra: "QA failed. Fix the findings on a new implementation PR from the latest main.",
      activeCount,
    });
    await maybeImproveSkills(config, issue, "qa-failed", openPulls, closedPulls, activeCount);
    return;
  }

  if (implGate === "qa") {
    await moveState(config, issue, "qa");
    await launchOrResume({
      config,
      issue,
      state: "qa",
      role: "qa-engineer",
      kind: "qa",
      autoCreatePR: false,
      extra:
        "The implementation PR is merged. Test main against the spec. Capture screenshots of the main validated UI states, plus a short screen recording when the flow is visual. Save them as agent artifacts and name those artifact paths in the final result. Do not use local filesystem paths such as /opt/cursor/artifacts as markdown image sources. Put <!-- factory-qa: pass --> or <!-- factory-qa: fail --> in your final result. Comment on the issue if you can. If commenting fails, the orchestrator will post your result and upload the artifacts.",
      activeCount,
    });
    return;
  }

  if (specMerged) {
    await moveState(config, issue, "coding");
    await launchOrResume({
      config,
      issue,
      state: labels.includes(config.labels.ui) ? "coding-ui" : "coding",
      role: roleForIssue(config, labels, "coding"),
      kind: "work",
      autoCreatePR: true,
      extra: "The spec PR is merged. Implement the spec and open an implementation PR.",
      activeCount,
    });
    return;
  }

  if (specOpen) {
    const reviews = await listReviews(specOpen.number);
    const specPullComments = await listComments(specOpen.number);
    if (hasChangesRequested(reviews)) {
      await moveState(config, issue, "addressing-review");
      await launchOrResume({
        config,
        issue,
        state: "addressing-review",
        role: "lead-spec",
        kind: "work",
        prUrl: specOpen.html_url,
        autoCreatePR: false,
        extra: `Address review comments on spec PR ${specOpen.html_url}.`,
        activeCount,
      });
      await maybeImproveSkills(
        config,
        issue,
        "addressing-review",
        openPulls,
        closedPulls,
        activeCount,
      );
      return;
    }

    await moveState(config, issue, "spec-review");
    if (!hasLeadReview(reviews, specPullComments)) {
      await launchOrResume({
        config,
        issue,
        state: "spec-review",
        role: "lead-review",
        kind: "review",
        prUrl: specOpen.html_url,
        autoCreatePR: false,
        extra: `Review spec PR ${specOpen.html_url}. A human must also review before merge.`,
        activeCount,
      });
    }
    return;
  }

  await moveState(config, issue, state === "take" ? "spec-writing" : "spec-writing");
  await launchOrResume({
    config,
    issue,
    state: "spec-writing",
    role: "lead-spec",
    kind: "work",
    autoCreatePR: true,
    extra: "Write the spec and open a spec PR. Do not implement product code.",
    activeCount,
  });
}

async function countActive(config: FactoryConfig, issues: GitHubIssue[]) {
  let count = 0;
  if (isDryRun()) {
    return count;
  }

  for (const issue of issues) {
    const comments = await listComments(issue.number);
    const records = [
      latestAgentRecord(comments, "work"),
      latestAgentRecord(comments, "review"),
      latestAgentRecord(comments, "qa"),
      latestAgentRecord(comments, "skill-improve"),
    ];
    for (const record of records) {
      if (record?.agentId && (await agentIsActive(record.agentId))) {
        count += 1;
      }
    }
  }

  void config;
  return count;
}

async function main() {
  const missing = [
    cursorApiKey() ? null : "CURSOR_API_KEY",
    githubToken() ? null : "FACTORY_GITHUB_TOKEN or GITHUB_TOKEN",
  ].filter((name): name is string => Boolean(name));

  if (missing.length > 0) {
    console.log(
      `Factory orchestrator skipped: missing ${missing.join(" and ")}. The factory cannot launch agents until those secrets exist.`,
    );
    return;
  }

  const config = loadFactoryConfig();
  const issues = (await listFactoryIssues(config.labels.intake)).filter((issue) =>
    shouldProcessFactoryIssue({
      issueState: issue.state,
      state: stateFromLabels(config, labelNames(issue)),
    }),
  );
  const openPulls = await listOpenPulls();
  const closedPulls = await listClosedPulls();
  const activeCount = { value: await countActive(config, issues) };

  console.log(
    `Factory orchestrator: ${issues.length} issues, ${activeCount.value} active agents, dryRun=${isDryRun()}`,
  );

  for (const issue of issues) {
    const state = stateFromLabels(config, labelNames(issue));
    console.log(`#${issue.number} ${issue.title} [${state} / ${columnForState(state)}]`);
    await processIssue(config, issue, openPulls, closedPulls, activeCount);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
