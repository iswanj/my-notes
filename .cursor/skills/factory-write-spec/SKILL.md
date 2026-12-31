---
name: factory-write-spec
description: Write a factory spec from a GitHub issue and open a spec pull request. Use when the factory state is spec-writing or when asked to draft docs/specs for a factory issue.
---

# Write a factory spec

1. Read the GitHub issue, comments, and `.factory/config.yml`.
2. Copy `docs/specs/TEMPLATE.md` to `docs/specs/<issue>-<slug>.md`.
3. Fill goal, scope, acceptance criteria, UI notes, implementation notes, and test notes. If autosave uses debounce, document how e2e should wait for persistence (timeout after typing or assert stable UI) to avoid flake.
4. When the issue adds secrets, OAuth, or env vars: spell out where they are set (e.g. `.env.local`, production host, Playwright `webServer.env` / CI), point to a committed `.env.example`, and separate end-user auth from server-to-API tokens (e.g. user GitHub OAuth vs `FACTORY_GITHUB_TOKEN`).
5. For auth or global route protection, specify how Playwright gets a session without the real IdP (e.g. non-production `POST /api/test/auth` with `E2E_AUTH_SECRET`, listed public in the request boundary) and which scenarios use unit tests instead (allowlist deny, open redirect).
6. Keep the spec implementable and testable. Do not write product code in this gate.
7. Open a spec PR using the factory GitHub conventions. Reference the issue with `Refs #<number>`. Do not use Resolves, Fixes, or Closes.
8. Stop after the PR is open. Wait for Lead review and one human review.
