import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "yaml";

function loadWorkflow(name: string) {
  const raw = readFileSync(join(process.cwd(), ".github/workflows", name), "utf8");
  return parse(raw) as {
    on?: Record<string, unknown>;
    permissions?: Record<string, string>;
  };
}

describe("factory workflow permissions", () => {
  it("lets a refused /deploy comment on a pull request", () => {
    const workflow = loadWorkflow("factory-deploy-comment.yml");
    assert.equal(workflow.permissions?.issues, "write");
    assert.equal(workflow.permissions?.["pull-requests"], "write");
    assert.equal(workflow.permissions?.actions, "write");
  });

  it("starts a QA harvest follow-up after the orchestrator finishes", () => {
    const harvest = loadWorkflow("factory-qa-harvest.yml");
    const orchestrator = loadWorkflow("factory-orchestrator.yml");
    assert.equal(harvest.permissions?.actions, "write");
    assert.equal(harvest.permissions?.issues, "read");
    assert.equal("workflow_run" in (harvest.on ?? {}), true);
    assert.equal("workflow_dispatch" in (harvest.on ?? {}), true);
    assert.equal("schedule" in (orchestrator.on ?? {}), true);
  });

  it("lets the orchestrator upload QA evidence to the repository", () => {
    const orchestrator = loadWorkflow("factory-orchestrator.yml");
    assert.equal(orchestrator.permissions?.contents, "write");
    assert.equal(orchestrator.permissions?.issues, "write");
  });
});
