import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sanitizeCallbackUrl } from "./callback-url.js";

describe("sanitizeCallbackUrl", () => {
  it("defaults to /list", () => {
    assert.equal(sanitizeCallbackUrl(undefined), "/list");
    assert.equal(sanitizeCallbackUrl(""), "/list");
  });

  it("allows internal paths", () => {
    assert.equal(sanitizeCallbackUrl("/factory"), "/factory");
    assert.equal(sanitizeCallbackUrl("/list"), "/list");
  });

  it("rejects external and protocol-relative URLs", () => {
    assert.equal(sanitizeCallbackUrl("https://evil.com"), "/list");
    assert.equal(sanitizeCallbackUrl("//evil.com"), "/list");
    assert.equal(sanitizeCallbackUrl("/\\evil.com"), "/list");
  });
});