import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assignTreeTitlesForBranch } from "./backfill-note-titles";

describe("assignTreeTitlesForBranch", () => {
  it("lowercases unique derived titles", () => {
    assert.deepEqual(
      assignTreeTitlesForBranch([
        { id: "a", titleDerived: "Meeting Notes" },
        { id: "b", titleDerived: "Roadmap" },
      ]),
      [
        { id: "a", title: "meeting notes" },
        { id: "b", title: "roadmap" },
      ],
    );
  });

  it("suffixes colliding untitled and duplicate derived titles", () => {
    assert.deepEqual(
      assignTreeTitlesForBranch([
        { id: "a", titleDerived: "Untitled" },
        { id: "b", titleDerived: "" },
        { id: "c", titleDerived: "Same" },
        { id: "d", titleDerived: "same" },
      ]),
      [
        { id: "a", title: "untitled" },
        { id: "b", title: "untitled 1" },
        { id: "c", title: "same" },
        { id: "d", title: "untitled 2" },
      ],
    );
  });
});
