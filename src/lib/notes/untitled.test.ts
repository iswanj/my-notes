import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getNextUntitledName } from "./untitled";

describe("getNextUntitledName (untitled.ts)", () => {
  it("returns untitled when there are no siblings", () => {
    assert.equal(getNextUntitledName([]), "untitled");
  });

  it("returns untitled 1 when untitled already exists", () => {
    assert.equal(getNextUntitledName(["untitled"]), "untitled 1");
  });

  it("is case-insensitive across mixed sibling names", () => {
    assert.equal(getNextUntitledName(["Untitled", "UNTITLED 1"]), "untitled 2");
  });
});
