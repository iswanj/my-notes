import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deriveSnippetFromMarkdown, deriveTitleFromMarkdown } from "./title";

describe("deriveTitleFromMarkdown", () => {
  it("uses first heading", () => {
    assert.equal(
      deriveTitleFromMarkdown("# My first note\n\nbody"),
      "My first note",
    );
  });

  it("uses level-2 and level-3 ATX headings", () => {
    assert.equal(
      deriveTitleFromMarkdown("## Section title\n\nbody"),
      "Section title",
    );
    assert.equal(
      deriveTitleFromMarkdown("### Deep heading\nrest"),
      "Deep heading",
    );
  });

  it("falls back to first line", () => {
    assert.equal(deriveTitleFromMarkdown("Plain title\n\nmore"), "Plain title");
  });

  it("returns Untitled when empty", () => {
    assert.equal(deriveTitleFromMarkdown("  \n  "), "Untitled");
  });
});

describe("deriveSnippetFromMarkdown", () => {
  it("skips headings in snippet", () => {
    assert.equal(
      deriveSnippetFromMarkdown("# Title\n\nBody text here"),
      "Body text here",
    );
  });
});