import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getNextUntitledName } from "./untitled-name";

describe("getNextUntitledName", () => {
  it("returns untitled when there are no siblings", () => {
    assert.equal(getNextUntitledName([]), "untitled");
  });

  it("returns untitled 1 when untitled already exists", () => {
    assert.equal(getNextUntitledName(["untitled"]), "untitled 1");
  });

  it("is case-insensitive across mixed sibling names", () => {
    assert.equal(
      getNextUntitledName(["Untitled", "UNTITLED 1"]),
      "untitled 2",
    );
  });

  it("treats folders and notes in one sibling list", () => {
    assert.equal(
      getNextUntitledName(["Meeting notes", "untitled", "untitled 1"]),
      "untitled 2",
    );
  });

  it("fills the lowest free suffix", () => {
    assert.equal(getNextUntitledName(["untitled 1"]), "untitled");
    assert.equal(
      getNextUntitledName(["untitled", "untitled 2"]),
      "untitled 1",
    );
  });
});
