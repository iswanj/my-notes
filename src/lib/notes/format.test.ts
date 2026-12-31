import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { displayTitle, snippet } from "./types";

describe("displayTitle", () => {
  it("returns Untitled for blank titles", () => {
    assert.equal(displayTitle({ title: "" }), "Untitled");
    assert.equal(displayTitle({ title: "   " }), "Untitled");
  });

  it("returns trimmed title", () => {
    assert.equal(displayTitle({ title: "  Hello  " }), "Hello");
  });

  it("strips Markdown heading markers from stored titles", () => {
    assert.equal(displayTitle({ title: "## Legacy title" }), "Legacy title");
  });
});

describe("snippet", () => {
  it("collapses whitespace", () => {
    assert.equal(snippet("  foo   bar  "), "foo bar");
  });

  it("truncates with ellipsis", () => {
    const long = "a".repeat(120);
    assert.equal(snippet(long, 10), `${"a".repeat(10)}…`);
  });
});