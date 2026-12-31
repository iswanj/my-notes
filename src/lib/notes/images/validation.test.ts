import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { validateImageUpload } from "./validation";

describe("validateImageUpload", () => {
  it("rejects unsupported mime", () => {
    const result = validateImageUpload({
      type: "application/pdf",
      size: 100,
    });
    assert.equal(result.ok, false);
  });

  it("rejects oversize files", () => {
    process.env.NOTES_MAX_IMAGE_BYTES = "10";
    const result = validateImageUpload({
      type: "image/png",
      size: 100,
    });
    assert.equal(result.ok, false);
    delete process.env.NOTES_MAX_IMAGE_BYTES;
  });

  it("accepts valid png", () => {
    const result = validateImageUpload({
      type: "image/png",
      size: 1024,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.mime, "image/png");
    }
  });
});