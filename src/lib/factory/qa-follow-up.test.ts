import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  qaFollowUpNeedsHarvest,
  qaFollowUpNeedsWait,
  qaFollowUpTimedOutStillActive,
  type QaFollowUpIssue,
} from "./qa-follow-up";

const finishedAt = "2026-12-31T00:21:00Z";

function issue(overrides: Partial<QaFollowUpIssue> = {}): QaFollowUpIssue {
  return {
    issueNumber: 16,
    harvested: false,
    agentStatus: "IDLE",
    runFinished: true,
    runFinishedAt: finishedAt,
    ...overrides,
  };
}

describe("QA harvest follow-up", () => {
  it("waits while the QA agent is still running", () => {
    assert.equal(
      qaFollowUpNeedsWait([issue({ agentStatus: "ACTIVE", runFinished: false })]),
      true,
    );
    assert.equal(qaFollowUpNeedsWait([issue()]), false);
    assert.equal(qaFollowUpNeedsWait([issue({ harvested: true, agentStatus: "ACTIVE" })]), false);
  });

  it("harvests a finished QA run the orchestrator has not seen yet", () => {
    assert.equal(qaFollowUpNeedsHarvest([issue()], "2026-12-31T00:19:17Z"), true);
    assert.equal(qaFollowUpNeedsHarvest([issue()], null), true);
  });

  it("does not re-harvest after the orchestrator already ran past QA finish", () => {
    assert.equal(qaFollowUpNeedsHarvest([issue()], "2026-12-31T00:22:08Z"), false);
    assert.equal(
      qaFollowUpNeedsHarvest([issue({ harvested: true })], "2026-12-31T00:19:17Z"),
      false,
    );
    assert.equal(
      qaFollowUpNeedsHarvest(
        [issue({ agentStatus: "ACTIVE", runFinished: false, runFinishedAt: null })],
        "2026-12-31T00:19:17Z",
      ),
      false,
    );
  });

  it("keeps following up when the wait times out with QA still active", () => {
    assert.equal(
      qaFollowUpTimedOutStillActive({
        timedOut: true,
        issues: [issue({ agentStatus: "ACTIVE", runFinished: false })],
      }),
      true,
    );
    assert.equal(
      qaFollowUpTimedOutStillActive({
        timedOut: true,
        issues: [issue()],
      }),
      false,
    );
  });
});
