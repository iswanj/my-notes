import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FACTORY_QA_FAIL, FACTORY_QA_PASS } from "./impl-gate";
import {
  alreadyPostedQaRun,
  extractMediaLinks,
  formatOrchestratorQaComment,
  parseQaVerdict,
  qaRunAppliesToMerge,
  qaRunMarker,
  videoArtifacts,
} from "./qa-harvest";

describe("QA agent result harvest", () => {
  it("reads the last pass or fail marker from the agent result", () => {
    assert.equal(parseQaVerdict(`## QA verdict: **pass**\n\n${FACTORY_QA_PASS}`), "pass");
    assert.equal(parseQaVerdict(`failed\n${FACTORY_QA_FAIL}`), "fail");
    assert.equal(
      parseQaVerdict(`${FACTORY_QA_FAIL}\nretry\n${FACTORY_QA_PASS}`),
      "pass",
    );
    assert.equal(parseQaVerdict("no marker"), null);
  });

  it("posts a harvested comment only once per run", () => {
    const runId = "run-123";
    assert.equal(alreadyPostedQaRun([{ body: "launch" }], runId), false);
    assert.equal(
      alreadyPostedQaRun([{ body: `report\n${qaRunMarker(runId)}` }], runId),
      true,
    );
  });

  it("ignores a QA run that finished before the latest implementation merge", () => {
    assert.equal(
      qaRunAppliesToMerge("2026-12-30T14:11:00Z", "2026-12-30T14:07:58Z"),
      true,
    );
    assert.equal(
      qaRunAppliesToMerge("2026-12-30T13:00:00Z", "2026-12-30T14:07:58Z"),
      false,
    );
  });

  it("includes video artifacts and media links in the orchestrator comment", () => {
    const body = formatOrchestratorQaComment({
      issue: 4,
      result: "pass",
      agentId: "bc-qa",
      runId: "run-123",
      agentResult: `## QA verdict: **pass**\n\n${FACTORY_QA_PASS}\nDemo: https://example.com/qa-demo.mp4`,
      artifacts: [
        { path: "artifacts/qa-demo.mp4" },
        { path: "artifacts/notes.png" },
      ],
    });

    assert.match(body, /<!-- factory-qa: pass -->/);
    assert.match(body, /<!-- factory-qa-run: run-123 -->/);
    assert.match(body, /https:\/\/cursor.com\/agents\/bc-qa/);
    assert.match(body, /Video: `artifacts\/qa-demo.mp4`/);
    assert.match(body, /Artifact: `artifacts\/notes.png`/);
    assert.match(body, /https:\/\/example.com\/qa-demo.mp4/);
    assert.match(body, /Refs #4/);
    assert.equal(body.includes("Closes #4"), false);
  });

  it("finds video artifacts and media URLs", () => {
    assert.deepEqual(
      videoArtifacts([
        { path: "artifacts/demo.webm" },
        { path: "artifacts/shot.png" },
      ]).map((item) => item.path),
      ["artifacts/demo.webm"],
    );
    assert.deepEqual(extractMediaLinks("see https://cdn.example/run.mp4."), [
      "https://cdn.example/run.mp4",
    ]);
  });
});
