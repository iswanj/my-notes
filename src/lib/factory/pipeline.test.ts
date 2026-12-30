import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pipelineFromChecks, pipelineStatusFromCheck } from "./pipeline";

describe("factory pipeline status", () => {
  it("maps check runs to running, passed, or failed", () => {
    assert.equal(pipelineStatusFromCheck(undefined), "running");
    assert.equal(
      pipelineStatusFromCheck({ name: "lint", status: "in_progress", conclusion: null }),
      "running",
    );
    assert.equal(
      pipelineStatusFromCheck({ name: "lint", status: "queued", conclusion: null }),
      "running",
    );
    assert.equal(
      pipelineStatusFromCheck({ name: "lint", status: "completed", conclusion: "success" }),
      "passed",
    );
    assert.equal(
      pipelineStatusFromCheck({ name: "lint", status: "completed", conclusion: "failure" }),
      "failed",
    );
  });

  it("reads split lint and unit test jobs", () => {
    assert.deepEqual(
      pipelineFromChecks([
        { name: "lint", status: "completed", conclusion: "success" },
        { name: "unit tests", status: "in_progress", conclusion: null },
      ]),
      { lint: "passed", unitTests: "running" },
    );
  });

  it("falls back to the combined CI check job", () => {
    assert.deepEqual(
      pipelineFromChecks([{ name: "check", status: "completed", conclusion: "failure" }]),
      { lint: "failed", unitTests: "failed" },
    );
  });
});
