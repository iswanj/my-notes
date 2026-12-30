import {
  loadFactoryConfig,
  STATE_LABELS_LIST,
  stateLabel,
} from "../../src/lib/factory/config";
import { labelNames, listFactoryIssues, setIssueLabels } from "./github";

async function main() {
  const config = loadFactoryConfig();
  const issues = await listFactoryIssues(config.labels.intake, "all");
  const ready = stateLabel(config, "ready-to-deploy");
  const deployed = stateLabel(config, "deployed");
  const stateLabels = new Set(STATE_LABELS_LIST(config));

  for (const issue of issues) {
    const labels = labelNames(issue);
    if (!labels.includes(ready)) {
      continue;
    }
    const next = [...labels.filter((label) => !stateLabels.has(label)), deployed];
    await setIssueLabels(issue.number, next);
    console.log(`#${issue.number} -> deployed`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
