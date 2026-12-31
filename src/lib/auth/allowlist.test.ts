import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { isUserAllowed } from "./allowlist.js";

const env = process.env;

describe("isUserAllowed", () => {
  beforeEach(() => {
    process.env = { ...env };
    delete process.env.AUTH_ALLOWED_GITHUB_LOGINS;
    delete process.env.AUTH_ALLOWED_GITHUB_IDS;
  });

  afterEach(() => {
    process.env = env;
  });

  it("allows listed logins (case insensitive)", () => {
    process.env.AUTH_ALLOWED_GITHUB_LOGINS = "Alice,BOB";
    assert.equal(isUserAllowed({ login: "alice" }), true);
    assert.equal(isUserAllowed({ login: "bob" }), true);
    assert.equal(isUserAllowed({ login: "carol" }), false);
  });

  it("allows listed ids", () => {
    process.env.AUTH_ALLOWED_GITHUB_IDS = "123,456";
    assert.equal(isUserAllowed({ id: "123" }), true);
    assert.equal(isUserAllowed({ id: "999" }), false);
  });

  it("denies everyone when allowlist empty in production", () => {
    const previous = process.env.NODE_ENV;
    Object.defineProperty(process.env, "NODE_ENV", {
      value: "production",
      writable: true,
      configurable: true,
    });
    assert.equal(isUserAllowed({ login: "anyone" }), false);
    Object.defineProperty(process.env, "NODE_ENV", {
      value: previous,
      writable: true,
      configurable: true,
    });
  });
});