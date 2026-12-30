import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findIssuePull, pullMatchesIssueKind } from "./pulls";
import {
  factoryPrTitleExample,
  formatFactoryPrTitle,
  stripFactoryPrRolePrefix,
} from "./titles";

describe("factory PR titles", () => {
  it("prefixes spec, implementation, and skill titles with the role", () => {
    assert.equal(
      formatFactoryPrTitle({
        role: "lead-spec",
        kind: "spec",
        issue: 4,
        summary: "basic note-taking MVP",
      }),
      "[lead-spec] spec(#4): basic note-taking MVP",
    );
    assert.equal(
      formatFactoryPrTitle({
        role: "software-engineer",
        kind: "impl",
        issue: 4,
        summary: "store notes in IndexedDB",
      }),
      "[software-engineer] feat(#4): store notes in IndexedDB",
    );
    assert.equal(
      formatFactoryPrTitle({
        role: "ui-engineer",
        kind: "impl",
        issue: 4,
        summary: "note editor layout",
      }),
      "[ui-engineer] feat(#4): note editor layout",
    );
    assert.equal(
      factoryPrTitleExample("lead-spec", "skills", 4),
      "[lead-spec] chore(#4): improve factory skills",
    );
    assert.equal(
      factoryPrTitleExample("qa-engineer", "impl", 4),
      "[qa-engineer] feat(#4): <short title>",
    );
    assert.equal(
      factoryPrTitleExample("lead-review", "spec", 4),
      "[lead-review] spec(#4): <short title>",
    );
  });

  it("strips a leading role label from a title", () => {
    assert.equal(
      stripFactoryPrRolePrefix("[lead-spec] spec(#4): basic note-taking MVP"),
      "spec(#4): basic note-taking MVP",
    );
    assert.equal(stripFactoryPrRolePrefix("spec(#4): legacy title"), "spec(#4): legacy title");
  });
});

describe("factory PR matching", () => {
  it("matches role-prefixed titles and legacy titles", () => {
    const spec = {
      title: "[lead-spec] spec(#4): basic note-taking MVP",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/factory-4-lead-spec-93f6" },
    };
    const impl = {
      title: "[software-engineer] feat(#4): store notes in IndexedDB",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/factory-4-software-engineer-abcd" },
    };
    const legacy = {
      title: "feat(#4): store notes in IndexedDB",
      body: "Factory-Issue: #4",
      head: { ref: "cursor/old-impl-branch" },
    };

    assert.equal(pullMatchesIssueKind(spec, 4, "spec"), true);
    assert.equal(pullMatchesIssueKind(impl, 4, "impl"), true);
    assert.equal(pullMatchesIssueKind(legacy, 4, "impl"), true);
    assert.equal(findIssuePull([spec, impl], 4, "impl")?.title, impl.title);
  });
});
