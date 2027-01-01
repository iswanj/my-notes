import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FACTORY_QA_FAIL, FACTORY_QA_PASS } from "./impl-gate";
import {
  alreadyPostedQaRun,
  commentsHaveLocalArtifactPaths,
  evidenceRawUrl,
  extractMediaLinks,
  formatOrchestratorQaComment,
  normalizeArtifactPath,
  parseQaVerdict,
  qaRunAppliesToMerge,
  qaRunMarker,
  rewriteLocalArtifactPaths,
  selectQaMediaArtifacts,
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

  it("embeds uploaded screenshots and video links in the orchestrator comment", () => {
    const imageUrl = evidenceRawUrl(
      "iswanj/my-notes",
      "qa-evidence/issue-4/run-123/notes.png",
    );
    const videoUrl =
      "https://github.com/iswanj/my-notes/blob/factory-qa-evidence/qa-evidence/issue-4/run-123/qa-demo.mp4";
    const body = formatOrchestratorQaComment({
      issue: 4,
      result: "pass",
      agentId: "bc-qa",
      runId: "run-123",
      agentResult: `## QA verdict: **pass**\n\n${FACTORY_QA_PASS}\nDemo: https://example.com/qa-demo.mp4`,
      uploaded: [
        {
          path: "artifacts/notes.png",
          url: imageUrl,
          kind: "image",
        },
        {
          path: "artifacts/qa-demo.mp4",
          url: videoUrl,
          downloadUrl: evidenceRawUrl(
            "iswanj/my-notes",
            "qa-evidence/issue-4/run-123/qa-demo.mp4",
          ),
          kind: "video",
        },
      ],
    });

    assert.match(body, /<!-- factory-qa: pass -->/);
    assert.match(body, /<!-- factory-qa-run: run-123 -->/);
    assert.match(body, /https:\/\/cursor.com\/agents\/bc-qa/);
    assert.match(body, /!\[notes\.png\]\(https:\/\/raw\.githubusercontent\.com\/iswanj\/my-notes\/factory-qa-evidence\/qa-evidence\/issue-4\/run-123\/notes\.png\)/);
    assert.match(body, /\[qa-demo\.mp4\]\(https:\/\/github\.com\/iswanj\/my-notes\/blob\/factory-qa-evidence\/qa-evidence\/issue-4\/run-123\/qa-demo\.mp4\)/);
    assert.match(body, /https:\/\/example.com\/qa-demo.mp4/);
    assert.match(body, /Refs #4/);
    assert.equal(body.includes("Closes #4"), false);
    assert.equal(body.includes("/opt/cursor/artifacts/"), false);
    assert.equal(body.includes("Video: `artifacts/qa-demo.mp4`"), false);
  });

  it("rewrites local artifact image paths to uploaded URLs", () => {
    const uploaded = [
      {
        path: "artifacts/workspace_empty_desktop.png",
        url: "https://raw.githubusercontent.com/iswanj/my-notes/factory-qa-evidence/qa-evidence/issue-18/run-1/workspace_empty_desktop.png",
      },
    ];
    const rewritten = rewriteLocalArtifactPaths(
      "![Empty workspace](/opt/cursor/artifacts/workspace_empty_desktop.png)",
      uploaded,
    );
    assert.equal(
      rewritten,
      "![Empty workspace](https://raw.githubusercontent.com/iswanj/my-notes/factory-qa-evidence/qa-evidence/issue-18/run-1/workspace_empty_desktop.png)",
    );

    const body = formatOrchestratorQaComment({
      issue: 18,
      result: "pass",
      agentId: "bc-qa",
      runId: "run-1",
      agentResult: `pass\n${FACTORY_QA_PASS}\n![Empty workspace](/opt/cursor/artifacts/workspace_empty_desktop.png)`,
      uploaded: [{ ...uploaded[0]!, kind: "image" }],
      qaAlreadyCommented: true,
    });
    assert.match(body, /QA validation record/);
    assert.equal(body.includes("](/opt/cursor/artifacts/"), false);
    assert.match(
      body,
      /!\[Empty workspace\]\(https:\/\/raw\.githubusercontent\.com\/iswanj\/my-notes\/factory-qa-evidence\/qa-evidence\/issue-18\/run-1\/workspace_empty_desktop\.png\)/,
    );
  });

  it("omits unreplaced local image sources instead of posting broken links", () => {
    const rewritten = rewriteLocalArtifactPaths(
      "![Empty workspace](/opt/cursor/artifacts/missing.png)",
      [],
    );
    assert.equal(rewritten.includes("](/opt/cursor/artifacts/missing.png)"), false);
    assert.match(rewritten, /local artifact path omitted/);
  });

  it("lists artifacts that could not be uploaded without dropping the text report", () => {
    const body = formatOrchestratorQaComment({
      issue: 4,
      result: "fail",
      agentId: "bc-qa",
      runId: "run-9",
      agentResult: `failed\n${FACTORY_QA_FAIL}`,
      failedUploads: [
        { path: "artifacts/notes.png", reason: "GitHub contents write was denied" },
      ],
    });
    assert.match(body, /<!-- factory-qa: fail -->/);
    assert.match(body, /could not be uploaded/);
    assert.match(body, /artifacts\/notes\.png/);
    assert.match(body, /GitHub contents write was denied/);
  });

  it("selects image and video artifacts and paths named in the result", () => {
    assert.deepEqual(
      videoArtifacts([
        { path: "artifacts/demo.webm" },
        { path: "artifacts/shot.png" },
      ]).map((item) => item.path),
      ["artifacts/demo.webm"],
    );
    assert.deepEqual(
      selectQaMediaArtifacts(
        [
          { path: "artifacts/demo.webm" },
          { path: "artifacts/shot.png" },
          { path: "artifacts/notes.zip" },
        ],
        "See /opt/cursor/artifacts/mobile.png and artifacts/flow.mp4",
      ).map((item) => item.path),
      [
        "artifacts/demo.webm",
        "artifacts/shot.png",
        "artifacts/mobile.png",
        "artifacts/flow.mp4",
      ],
    );
    assert.equal(
      normalizeArtifactPath("/opt/cursor/artifacts/workspace_empty_desktop.png"),
      "artifacts/workspace_empty_desktop.png",
    );
  });

  it("finds public media URLs and local artifact comments", () => {
    assert.deepEqual(extractMediaLinks("see https://cdn.example/run.mp4."), [
      "https://cdn.example/run.mp4",
    ]);
    assert.equal(
      commentsHaveLocalArtifactPaths([
        { body: "![Empty](/opt/cursor/artifacts/workspace_empty_desktop.png)" },
      ]),
      true,
    );
    assert.equal(commentsHaveLocalArtifactPaths([{ body: "plain QA pass" }]), false);
  });
});
