import { loadFactoryConfig, STATE_LABELS_LIST } from "../../src/lib/factory/config";

async function main() {
  const config = loadFactoryConfig();
  const token = process.env.FACTORY_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
  const repo = process.env.FACTORY_GITHUB_REPO ?? config.project.githubRepo;

  if (!token) {
    throw new Error("FACTORY_GITHUB_TOKEN or GITHUB_TOKEN is required");
  }

  const labels = [
    { name: config.labels.intake, color: "5319e7", description: "Factory intake" },
    { name: config.labels.ui, color: "1d76db", description: "Route implementation to UI engineer" },
    { name: config.labels.skillImprove, color: "fbca04", description: "Factory skill improvement" },
    ...STATE_LABELS_LIST(config).map((name) => ({
      name,
      color: "0e8a16",
      description: "Factory board state",
    })),
  ];

  for (const label of labels) {
    const response = await fetch(`https://api.github.com/repos/${repo}/labels`, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify(label),
    });

    if (response.status === 422) {
      console.log(`exists ${label.name}`);
      continue;
    }
    if (!response.ok) {
      throw new Error(`Failed to create ${label.name}: ${response.status} ${await response.text()}`);
    }
    console.log(`created ${label.name}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
