import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { implLoopGate, latestQaResult } from "./impl-gate";
import { latestMergedIssuePull } from "./pulls";

const firstMerge = "2026-12-30T09:43:21Z";
const qaFailAt = "2026-12-30T13:13:37Z";
const fixMerge = "2026-12-30T14:00:00Z";
const qaPassAt = "2026-12-30T14:20:00Z";

describe("factory QA markers", () => {
  it("returns the latest pass or fail marker with its timestamp", () => {
    const comments = [
      { body: "unrelated", created_at: "2026-12-30T09:00:00Z" },
      { body: `QA failed\n<!-- factory-qa: fail -->`, created_at: qaFailAt },
      { body: "agent launch", created_at: "2026-12-30T13:14:08Z" },
    ];

    assert.deepEqual(latestQaResult(comments), {
      result: "fail",
      createdAt: qaFailAt,
    });
  });
});

describe("factory implementation loop", () => {
  it("sends a merged implementation with no QA result to QA", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: firstMerge,
        latestQa: null,
      }),
      "qa",
    );
  });

  it("moves QA fail back to qa-failed so coding can resume", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: firstMerge,
        latestQa: { result: "fail", createdAt: qaFailAt },
      }),
      "qa-failed",
    );
  });

  it("moves an open QA-fix PR to review even when an earlier impl is merged and QA failed", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: true,
        latestImplMergedAt: firstMerge,
        latestQa: { result: "fail", createdAt: qaFailAt },
      }),
      "open-impl",
    );
  });

  it("runs QA again after the QA-fix PR merges", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: fixMerge,
        latestQa: { result: "fail", createdAt: qaFailAt },
      }),
      "qa",
    );
  });

  it("moves to ready-to-deploy only when QA passed after the latest merge", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: fixMerge,
        latestQa: { result: "pass", createdAt: qaPassAt },
      }),
      "ready-to-deploy",
    );
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: fixMerge,
        latestQa: { result: "pass", createdAt: "2026-12-30T10:00:00Z" },
      }),
      "qa",
    );
  });

  it("walks coding, review, QA, QA fail, coding, review, and QA again", () => {
    const afterFirstMerge = implLoopGate({
      hasOpenImpl: false,
      latestImplMergedAt: firstMerge,
      latestQa: null,
    });
    const afterQaFail = implLoopGate({
      hasOpenImpl: false,
      latestImplMergedAt: firstMerge,
      latestQa: { result: "fail", createdAt: qaFailAt },
    });
    const afterFixPrOpened = implLoopGate({
      hasOpenImpl: true,
      latestImplMergedAt: firstMerge,
      latestQa: { result: "fail", createdAt: qaFailAt },
    });
    const afterFixPrMerged = implLoopGate({
      hasOpenImpl: false,
      latestImplMergedAt: fixMerge,
      latestQa: { result: "fail", createdAt: qaFailAt },
    });

    assert.deepEqual(
      [afterFirstMerge, afterQaFail, afterFixPrOpened, afterFixPrMerged],
      ["qa", "qa-failed", "open-impl", "qa"],
    );
  });
});

describe("latest merged implementation PR", () => {
  it("picks the newest merged impl PR for the issue", () => {
    const first = {
      title: "[software-engineer] feat(#4): implement IndexedDB note-taking MVP",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/factory-4-impl" },
      merged_at: firstMerge,
    };
    const closedUnmerged = {
      title: "[software-engineer] feat(#4): abandoned attempt",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/factory-4-impl-old" },
      merged_at: null,
    };
    const fix = {
      title: "[software-engineer] feat(#4): fix New Note title focus (QA)",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/factory-4-software-engineer-704a" },
      merged_at: fixMerge,
    };

    assert.equal(latestMergedIssuePull([first, closedUnmerged, fix], 4, "impl")?.title, fix.title);
    assert.equal(latestMergedIssuePull([fix, first], 4, "impl")?.merged_at, fixMerge);
  });
});
