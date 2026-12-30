---
name: factory-implement
description: Implement a factory issue from a merged spec, including tests. Use when the factory state is coding or qa-failed.
---

# Implement a factory issue

1. Read the merged spec in `docs/specs/` and the GitHub issue.
2. Implement only the spec. Match existing Next.js App Router patterns.
3. Read `node_modules/next/dist/docs/` before writing Next.js code.
4. Add or update Playwright coverage for the acceptance criteria when the project type is web.
5. Run lint and the relevant tests before opening or updating the PR.
6. Open or update the implementation PR using factory GitHub conventions. Reference the issue with `Refs #<number>`. Do not use Resolves, Fixes, or Closes.
7. If this is a QA failure, fix the reported issues and add a regression test.
