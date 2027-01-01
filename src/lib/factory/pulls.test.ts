import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { implLoopGate } from "./impl-gate";
import { findIssuePull, latestMergedIssuePull, pullMatchesIssueKind } from "./pulls";

const originalImpl = {
  number: 38,
  title: "[software-engineer] feat(#19): Turso folder/note tree CRUD and BlockNote persistence",
  body: "Factory-Issue: #19\nRefs #19",
  head: { ref: "cursor/factory-19-software-engineer-e21a" },
  merged_at: "2026-12-31T20:56:17Z",
};

const qaFix = {
  number: 40,
  title: "[software-engineer] fix(#19): restore production build for folder actions",
  body: "Factory-Issue: #19\nRefs #19",
  head: { ref: "cursor/factory-19-software-engineer-e21a" },
  merged_at: "2027-01-01T01:30:43Z",
};

const specPr = {
  number: 35,
  title: "[lead-spec] spec(#19): tree CRUD, rename, and Turso persistence APIs",
  body: "Factory-Issue: #19\nRefs #19",
  head: { ref: "cursor/factory-19-lead-spec-f290" },
  merged_at: "2026-12-31T20:15:32Z",
};

const skillPr = {
  number: 41,
  title: "[lead-spec] chore(#19): improve factory skills",
  body: "Factory-Issue: #19\nRefs #19",
  head: { ref: "cursor/factory-19-lead-spec-5c38" },
  merged_at: "2027-01-01T03:23:48Z",
};

const qaFailAt = "2026-12-31T21:04:42Z";
const qaFailAgainAt = "2027-01-01T02:10:00Z";
const qaPassAt = "2027-01-01T02:20:00Z";

describe("implementation PR matching", () => {
  it("matches the real QA-fix PR #40 title and Cursor engineer branch", () => {
    assert.equal(pullMatchesIssueKind(qaFix, 19, "impl"), true);
    assert.equal(pullMatchesIssueKind(originalImpl, 19, "impl"), true);
  });

  it("matches a fix( title even when the branch is not an engineer branch", () => {
    const mistitled = {
      title: "fix(#19): restore production build for folder actions",
      body: "Factory-Issue: #19",
      head: { ref: "cursor/qa-build-restore" },
    };
    assert.equal(pullMatchesIssueKind(mistitled, 19, "impl"), true);
  });

  it("matches a Cursor software-engineer or ui-engineer branch for the issue", () => {
    const software = {
      title: "restore production build for folder actions",
      body: "Factory-Issue: #19",
      head: { ref: "cursor/factory-19-software-engineer-e21a" },
    };
    const ui = {
      title: "restore folder tree layout",
      body: "Factory-Issue: #19",
      head: { ref: "cursor/factory-19-ui-engineer-abcd" },
    };
    assert.equal(pullMatchesIssueKind(software, 19, "impl"), true);
    assert.equal(pullMatchesIssueKind(ui, 19, "impl"), true);
  });

  it("does not treat spec or skill PRs as implementation PRs", () => {
    assert.equal(pullMatchesIssueKind(specPr, 19, "impl"), false);
    assert.equal(pullMatchesIssueKind(skillPr, 19, "impl"), false);
    assert.equal(pullMatchesIssueKind(specPr, 19, "spec"), true);
    assert.equal(pullMatchesIssueKind(skillPr, 19, "skills"), true);
  });

  it("still requires Factory-Issue or #N in the title", () => {
    const unrelated = {
      title: "[software-engineer] fix(#18): restore production build",
      body: "Factory-Issue: #18",
      head: { ref: "cursor/factory-18-software-engineer-6d19" },
    };
    assert.equal(pullMatchesIssueKind(unrelated, 19, "impl"), false);
  });

  it("picks PR #40 as the latest merged implementation after the original feat PR", () => {
    assert.equal(
      latestMergedIssuePull([skillPr, qaFix, originalImpl, specPr], 19, "impl")?.number,
      40,
    );
  });

  it("finds an open QA-fix PR so the factory stays on the open implementation path", () => {
    const openFix = { ...qaFix, merged_at: null };
    assert.equal(findIssuePull([openFix, specPr], 19, "impl")?.number, 40);
  });
});

describe("QA retest loop after a recognized fix merge", () => {
  const latestImplMergedAt =
    latestMergedIssuePull([qaFix, originalImpl, specPr], 19, "impl")?.merged_at ?? null;

  it("returns qa after the QA-fix PR merges later than the latest QA fail", () => {
    assert.equal(latestImplMergedAt, qaFix.merged_at);
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt,
        latestQa: { result: "fail", createdAt: qaFailAt },
      }),
      "qa",
    );
  });

  it("returns qa-failed when the new QA run fails after the fix merge", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt,
        latestQa: { result: "fail", createdAt: qaFailAgainAt },
      }),
      "qa-failed",
    );
  });

  it("returns ready-to-deploy only after a QA pass newer than the fix merge", () => {
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt,
        latestQa: { result: "pass", createdAt: qaPassAt },
      }),
      "ready-to-deploy",
    );
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt,
        latestQa: { result: "pass", createdAt: "2026-12-31T21:30:00Z" },
      }),
      "qa",
    );
  });

  it("stays on the open implementation path while the fix PR is open", () => {
    const openFix = { ...qaFix, merged_at: null };
    assert.equal(Boolean(findIssuePull([openFix], 19, "impl")), true);
    assert.equal(
      implLoopGate({
        hasOpenImpl: true,
        latestImplMergedAt: originalImpl.merged_at,
        latestQa: { result: "fail", createdAt: qaFailAt },
      }),
      "open-impl",
    );
  });
});
