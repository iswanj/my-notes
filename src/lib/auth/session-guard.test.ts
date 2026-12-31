import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Session } from "next-auth";

import { authorizeSession, httpStatusForAuthFailure } from "./session-guard";

const env = process.env;

function session(partial: {
  id?: string;
  login?: string;
}): Session {
  return {
    user: {
      id: partial.id,
      name: partial.login ?? null,
    },
    expires: new Date(Date.now() + 60_000).toISOString(),
  } as Session;
}

describe("authorizeSession", () => {
  beforeEach(() => {
    process.env = { ...env };
    process.env.AUTH_ALLOWED_GITHUB_LOGINS = "e2e-user";
    process.env.AUTH_ALLOWED_GITHUB_IDS = "42";
  });

  afterEach(() => {
    process.env = env;
  });

  it("denies a missing session as unauthenticated", () => {
    assert.deepEqual(authorizeSession(null), {
      ok: false,
      reason: "unauthenticated",
    });
    assert.equal(httpStatusForAuthFailure("unauthenticated"), 401);
  });

  it("denies a signed-in user who is not allowlisted", () => {
    const result = authorizeSession(session({ id: "99", login: "intruder" }));
    assert.deepEqual(result, { ok: false, reason: "forbidden" });
    assert.equal(httpStatusForAuthFailure("forbidden"), 403);
  });

  it("allows an allowlisted GitHub user", () => {
    assert.deepEqual(authorizeSession(session({ id: "42", login: "e2e-user" })), {
      ok: true,
      userId: "42",
    });
  });
});
