import {
  canRequestDeploy,
  factoryIssueNumberFromPull,
  isDeployCommand,
} from "../../src/lib/factory/deploy-prompt";
import { loadFactoryConfig, stateFromLabels } from "../../src/lib/factory/config";
import {
  addComment,
  dispatchDeployWorkflow,
  getIssue,
  getPull,
  labelNames,
} from "./github";

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

async function main() {
  const body = process.env.FACTORY_COMMENT_BODY ?? "";
  if (!isDeployCommand(body)) {
    console.log("Ignoring comment: not a /deploy command");
    return;
  }

  const association = process.env.FACTORY_COMMENT_AUTHOR_ASSOCIATION ?? "";
  if (!canRequestDeploy(association)) {
    console.log("Ignoring /deploy: comment author cannot start production deploys");
    return;
  }

  const commentIssueNumber = Number(requiredEnv("FACTORY_COMMENT_ISSUE"));
  const isPull = process.env.FACTORY_COMMENT_IS_PULL === "1";
  const config = loadFactoryConfig();

  let factoryIssueNumber = commentIssueNumber;
  if (isPull) {
    const pull = await getPull(commentIssueNumber);
    if (!pull.merged_at) {
      await addComment(
        commentIssueNumber,
        "Deploy was not started. `/deploy` works on a merged factory code PR after QA passes.",
      );
      return;
    }
    const linked = factoryIssueNumberFromPull(pull);
    if (!linked) {
      await addComment(
        commentIssueNumber,
        "Deploy was not started. This pull request is not linked to a factory issue.",
      );
      return;
    }
    factoryIssueNumber = linked;
  }

  const issue = await getIssue(factoryIssueNumber);
  const labels = labelNames(issue);
  if (!labels.includes(config.labels.intake)) {
    await addComment(
      commentIssueNumber,
      "Deploy was not started. This is not a factory issue.",
    );
    return;
  }

  const state = stateFromLabels(config, labels);
  if (state !== "ready-to-deploy") {
    await addComment(
      commentIssueNumber,
      `Deploy was not started. The factory card is \`${state}\`, not Ready to deploy.`,
    );
    return;
  }

  await dispatchDeployWorkflow(config.project.defaultBranch);
  await addComment(
    commentIssueNumber,
    `Started Deploy Vercel on \`${config.project.defaultBranch}\`. Production deploy stays manual; this comment was the trigger.`,
  );
  if (commentIssueNumber !== factoryIssueNumber) {
    await addComment(
      factoryIssueNumber,
      `Started Deploy Vercel on \`${config.project.defaultBranch}\` from #${commentIssueNumber}.`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
