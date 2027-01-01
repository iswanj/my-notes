import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { implLoopGate, latestQaResult } from "./impl-gate";
import { alreadyPostedQaRun, qaRunMarker } from "./qa-harvest";
import {
  listClosedPulls,
  listComments,
  listFactoryIssues,
  listOpenPulls,
  listReviews,
} from "../../../scripts/factory/github";

const PAGE_SIZE = 100;
const ISSUE = 19;
const RUN_ID = "run-qa-pass-19";
const QA_FAIL_AT = "2026-12-31T21:04:42Z";
const IMPL_MERGED_AT = "2027-01-01T04:40:00Z";
const QA_PASS_AT = "2027-01-01T04:45:05Z";

type FetchCall = { url: string };

const originalFetch = globalThis.fetch;
const originalToken = process.env.FACTORY_GITHUB_TOKEN;
const originalRepo = process.env.FACTORY_GITHUB_REPO;

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function comment(id: number, body: string, createdAt: string) {
  return {
    id,
    body,
    created_at: createdAt,
    user: { login: "factory" },
  };
}

function pageFromUrl(url: string) {
  return Number(new URL(url).searchParams.get("page") ?? "1");
}

describe("factory GitHub comment pagination", () => {
  const fetchCalls: FetchCall[] = [];

  beforeEach(() => {
    fetchCalls.length = 0;
    process.env.FACTORY_GITHUB_TOKEN = "test-token";
    process.env.FACTORY_GITHUB_REPO = "iswanj/my-notes";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) {
      delete process.env.FACTORY_GITHUB_TOKEN;
    } else {
      process.env.FACTORY_GITHUB_TOKEN = originalToken;
    }
    if (originalRepo === undefined) {
      delete process.env.FACTORY_GITHUB_REPO;
    } else {
      process.env.FACTORY_GITHUB_REPO = originalRepo;
    }
  });

  it("keeps a QA pass after comment 100 as the latest result", async () => {
    const page1 = Array.from({ length: PAGE_SIZE }, (_, index) => {
      if (index === 40) {
        return comment(index + 1, "QA failed\n<!-- factory-qa: fail -->", QA_FAIL_AT);
      }
      return comment(index + 1, `older comment ${index + 1}`, "2026-12-31T20:00:00Z");
    });
    const page2 = [
      comment(101, `QA passed\n<!-- factory-qa: pass -->\n${qaRunMarker(RUN_ID)}`, QA_PASS_AT),
    ];

    globalThis.fetch = (async (input) => {
      const url = String(input);
      fetchCalls.push({ url });
      assert.match(url, /\/repos\/iswanj\/my-notes\/issues\/19\/comments/);
      const page = pageFromUrl(url);
      if (page === 1) {
        return jsonResponse(page1);
      }
      if (page === 2) {
        return jsonResponse(page2);
      }
      return jsonResponse([]);
    }) as typeof fetch;

    const comments = await listComments(ISSUE);
    const latestQa = latestQaResult(comments);

    assert.equal(comments.length, PAGE_SIZE + 1);
    assert.equal(fetchCalls.length, 2);
    assert.deepEqual(latestQa, { result: "pass", createdAt: QA_PASS_AT });
    assert.equal(
      implLoopGate({
        hasOpenImpl: false,
        latestImplMergedAt: IMPL_MERGED_AT,
        latestQa,
      }),
      "ready-to-deploy",
    );
  });

  it("does not treat an already harvested QA run as unposted when the marker is past the first page", async () => {
    const page1 = Array.from({ length: PAGE_SIZE }, (_, index) =>
      comment(index + 1, `older comment ${index + 1}`, "2026-12-31T20:00:00Z"),
    );
    const page2 = [
      comment(
        101,
        `harvested pass\n<!-- factory-qa: pass -->\n${qaRunMarker(RUN_ID)}`,
        QA_PASS_AT,
      ),
    ];

    globalThis.fetch = (async (input) => {
      const url = String(input);
      fetchCalls.push({ url });
      const page = pageFromUrl(url);
      if (page === 1) {
        return jsonResponse(page1);
      }
      if (page === 2) {
        return jsonResponse(page2);
      }
      return jsonResponse([]);
    }) as typeof fetch;

    const comments = await listComments(ISSUE);

    assert.equal(alreadyPostedQaRun(comments.slice(0, PAGE_SIZE), RUN_ID), false);
    assert.equal(alreadyPostedQaRun(comments, RUN_ID), true);
    assert.equal(fetchCalls.length, 2);
  });
});

describe("factory GitHub list pagination", () => {
  beforeEach(() => {
    process.env.FACTORY_GITHUB_TOKEN = "test-token";
    process.env.FACTORY_GITHUB_REPO = "iswanj/my-notes";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) {
      delete process.env.FACTORY_GITHUB_TOKEN;
    } else {
      process.env.FACTORY_GITHUB_TOKEN = originalToken;
    }
    if (originalRepo === undefined) {
      delete process.env.FACTORY_GITHUB_REPO;
    } else {
      process.env.FACTORY_GITHUB_REPO = originalRepo;
    }
  });

  it("concatenates every page of factory issues, pulls, and reviews", async () => {
    globalThis.fetch = (async (input) => {
      const url = String(input);
      const parsed = new URL(url);
      const page = pageFromUrl(url);

      if (parsed.pathname.endsWith("/issues")) {
        if (page === 1) {
          return jsonResponse(
            Array.from({ length: PAGE_SIZE }, (_, index) => ({
              number: index + 1,
              title: `issue ${index + 1}`,
              body: null,
              html_url: `https://example.test/${index + 1}`,
              labels: [{ name: "factory" }],
              updated_at: "2027-01-01T00:00:00Z",
              state: "open",
            })),
          );
        }
        return jsonResponse([
          {
            number: 101,
            title: "issue 101",
            body: null,
            html_url: "https://example.test/101",
            labels: [{ name: "factory" }],
            updated_at: "2027-01-01T00:00:00Z",
            state: "open",
          },
        ]);
      }

      if (parsed.pathname.endsWith("/pulls")) {
        const state = parsed.searchParams.get("state");
        if (page === 1) {
          return jsonResponse(
            Array.from({ length: PAGE_SIZE }, (_, index) => ({
              number: index + 1,
              title: `${state} pull ${index + 1}`,
              body: null,
              html_url: `https://example.test/pull/${index + 1}`,
              state,
              merged_at: state === "closed" ? "2027-01-01T00:00:00Z" : null,
              head: { ref: "branch", sha: "abc" },
              requested_reviewers: [],
            })),
          );
        }
        return jsonResponse([
          {
            number: 101,
            title: `${state} pull 101`,
            body: null,
            html_url: "https://example.test/pull/101",
            state,
            merged_at: state === "closed" ? "2027-01-01T01:00:00Z" : null,
            head: { ref: "branch", sha: "def" },
            requested_reviewers: [],
          },
        ]);
      }

      if (parsed.pathname.endsWith("/reviews")) {
        if (page === 1) {
          return jsonResponse(
            Array.from({ length: PAGE_SIZE }, () => ({
              user: { login: "reviewer" },
              state: "COMMENTED",
              body: "note",
            })),
          );
        }
        return jsonResponse([
          {
            user: { login: "lead" },
            state: "APPROVED",
            body: "<!-- factory-review -->",
          },
        ]);
      }

      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    const issues = await listFactoryIssues("factory");
    const openPulls = await listOpenPulls();
    const closedPulls = await listClosedPulls();
    const reviews = await listReviews(40);

    assert.equal(issues.length, PAGE_SIZE + 1);
    assert.equal(issues.at(-1)?.number, 101);
    assert.equal(openPulls.length, PAGE_SIZE + 1);
    assert.equal(openPulls.at(-1)?.number, 101);
    assert.equal(closedPulls.length, PAGE_SIZE + 1);
    assert.equal(closedPulls.at(-1)?.number, 101);
    assert.equal(reviews.length, PAGE_SIZE + 1);
    assert.equal(reviews.at(-1)?.state, "APPROVED");
  });
});
