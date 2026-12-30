import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  closingIssueNumbers,
  factoryIssueRef,
  prBodyClosesIssue,
  qaHasFinished,
  shouldCloseFactoryIssue,
  shouldProcessFactoryIssue,
  shouldReopenFactoryIssue,
} from "./issue-lifecycle";

describe("factory issue references", () => {
  it("formats a non-closing issue reference", () => {
    assert.equal(factoryIssueRef(4), "Refs #4");
  });

  it("detects GitHub closing keywords for a factory issue", () => {
    assert.equal(prBodyClosesIssue("Resolves #4", 4), true);
    assert.equal(prBodyClosesIssue("Fixes #4", 4), true);
    assert.equal(prBodyClosesIssue("Closes #4", 4), true);
    assert.equal(prBodyClosesIssue("closed: #4", 4), true);
    assert.equal(prBodyClosesIssue("This PR fixes #4 and refs #5", 4), true);
    assert.deepEqual(closingIssueNumbers("Resolves #4\nFixes #5"), [4, 5]);
  });

  it("does not treat Refs or Factory-Issue as closing keywords", () => {
    assert.equal(prBodyClosesIssue("Refs #4\nFactory-Issue: #4", 4), false);
    assert.equal(prBodyClosesIssue("Implements #4", 4), false);
    assert.equal(prBodyClosesIssue("Resolves #5", 4), false);
    assert.equal(prBodyClosesIssue(null, 4), false);
  });
});

describe("factory issue close and reopen", () => {
  it("closes an open issue only after QA passes into ready-to-deploy or deployed", () => {
    assert.equal(
      shouldCloseFactoryIssue({
        qaPass: true,
        state: "ready-to-deploy",
        issueState: "open",
      }),
      true,
    );
    assert.equal(
      shouldCloseFactoryIssue({
        qaPass: true,
        state: "deployed",
        issueState: "open",
      }),
      true,
    );
    assert.equal(
      shouldCloseFactoryIssue({
        qaPass: true,
        state: "qa",
        issueState: "open",
      }),
      false,
    );
    assert.equal(
      shouldCloseFactoryIssue({
        qaPass: false,
        state: "ready-to-deploy",
        issueState: "open",
      }),
      false,
    );
    assert.equal(
      shouldCloseFactoryIssue({
        qaPass: true,
        state: "ready-to-deploy",
        issueState: "closed",
      }),
      false,
    );
  });

  it("reopens a factory issue that closed before QA finished", () => {
    assert.equal(
      shouldReopenFactoryIssue({
        qaPass: false,
        state: "code-review",
        issueState: "closed",
      }),
      true,
    );
    assert.equal(
      shouldReopenFactoryIssue({
        qaPass: false,
        state: "qa",
        issueState: "closed",
      }),
      true,
    );
    assert.equal(
      shouldReopenFactoryIssue({
        qaPass: true,
        state: "qa",
        issueState: "closed",
      }),
      true,
    );
    assert.equal(
      shouldReopenFactoryIssue({
        qaPass: true,
        state: "ready-to-deploy",
        issueState: "closed",
      }),
      false,
    );
    assert.equal(
      shouldReopenFactoryIssue({
        qaPass: false,
        state: "qa",
        issueState: "open",
      }),
      false,
    );
  });

  it("keeps processing closed issues until they are deployed", () => {
    assert.equal(qaHasFinished({ qaPass: true, state: "ready-to-deploy" }), true);
    assert.equal(qaHasFinished({ qaPass: true, state: "qa" }), false);
    assert.equal(
      shouldProcessFactoryIssue({ issueState: "closed", state: "ready-to-deploy" }),
      true,
    );
    assert.equal(
      shouldProcessFactoryIssue({ issueState: "closed", state: "deployed" }),
      false,
    );
    assert.equal(
      shouldProcessFactoryIssue({ issueState: "open", state: "deployed" }),
      true,
    );
  });
});
