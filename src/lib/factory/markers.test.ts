import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAgentComment,
  issueMarker,
  latestAgentRecord,
  parseAgentComment,
} from "./markers";
import type { FactoryAgentRecord } from "./types";

const record: FactoryAgentRecord = {
  issue: 12,
  role: "software-engineer",
  state: "coding",
  agentId: "bc-example",
  model: "composer-2.5",
  kind: "work",
};

describe("factory markers", () => {
  it("round-trips an agent comment", () => {
    const body = formatAgentComment(record);
    assert.deepEqual(parseAgentComment(body), record);
  });

  it("returns null for comments without a marker", () => {
    assert.equal(parseAgentComment("plain comment"), null);
  });

  it("returns the latest matching agent record", () => {
    const review: FactoryAgentRecord = { ...record, kind: "review", role: "lead-review" };
    const comments = [
      { body: formatAgentComment(record) },
      { body: "unrelated" },
      { body: formatAgentComment(review) },
    ];

    assert.deepEqual(latestAgentRecord(comments), review);
    assert.deepEqual(latestAgentRecord(comments, "work"), record);
  });

  it("formats the factory issue marker", () => {
    assert.equal(issueMarker(12), "Factory-Issue: #12");
  });
});
