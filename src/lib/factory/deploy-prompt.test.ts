import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canRequestDeploy,
  deployPromptMarker,
  deployWorkflowUrl,
  factoryIssueNumberFromPull,
  formatDeployPrompt,
  hasDeployPrompt,
  isDeployCommand,
} from "./deploy-prompt";

describe("factory deploy prompt", () => {
  it("links to the manual Deploy Vercel workflow", () => {
    const body = formatDeployPrompt({
      repo: "iswanj/my-notes",
      issue: 4,
      pull: 10,
      pullUrl: "https://github.com/iswanj/my-notes/pull/10",
    });

    assert.equal(
      deployWorkflowUrl("iswanj/my-notes"),
      "https://github.com/iswanj/my-notes/actions/workflows/deploy-vercel.yml",
    );
    assert.match(body, /Comment `\/deploy`/);
    assert.match(body, /https:\/\/github.com\/iswanj\/my-notes\/actions\/workflows\/deploy-vercel.yml/);
    assert.match(body, /Production does not deploy on merge/);
    assert.match(body, /<!-- factory-deploy-prompt --> issue=4 pr=10/);
    assert.match(body, /Refs #4/);
    assert.equal(body.includes("Closes #4"), false);
  });

  it("posts the prompt only once per merged code PR", () => {
    const marker = deployPromptMarker({ issue: 4, pull: 10 });
    assert.equal(hasDeployPrompt([{ body: "QA passed" }], { issue: 4, pull: 10 }), false);
    assert.equal(hasDeployPrompt([{ body: marker }], { issue: 4, pull: 10 }), true);
    assert.equal(hasDeployPrompt([{ body: marker }], { issue: 4, pull: 11 }), false);
  });

  it("treats a /deploy comment as the one-action production trigger", () => {
    assert.equal(isDeployCommand("/deploy"), true);
    assert.equal(isDeployCommand("  /deploy\n"), true);
    assert.equal(isDeployCommand("/deploy please"), false);
    assert.equal(canRequestDeploy("OWNER"), true);
    assert.equal(canRequestDeploy("COLLABORATOR"), true);
    assert.equal(canRequestDeploy("NONE"), false);
    assert.equal(
      factoryIssueNumberFromPull({
        title: "[software-engineer] feat(#4): store notes in IndexedDB",
        body: "Factory-Issue: #4\nRefs #4",
      }),
      4,
    );
  });
});
