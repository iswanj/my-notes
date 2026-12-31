import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeRenameName } from "./rename-name";

describe("normalizeRenameName", () => {
  it("rejects empty and whitespace names", () => {
    assert.equal(normalizeRenameName("").ok, false);
    assert.equal(normalizeRenameName("   ").ok, false);
  });

  it("trims a valid name", () => {
    assert.deepEqual(normalizeRenameName("  Notes  "), {
      ok: true,
      name: "Notes",
    });
  });
});
