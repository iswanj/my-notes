import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deployPromptMarker,
  deployWorkflowUrl,
  formatDeployPrompt,
  hasDeployPrompt,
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
    assert.match(body, /\[Run Deploy Vercel\]\(https:\/\/github.com\/iswanj\/my-notes\/actions\/workflows\/deploy-vercel.yml\)/);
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
});
