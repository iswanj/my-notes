---
name: factory-review-pr
description: Review factory spec or code pull requests against the issue and merged spec. Use when the factory state is spec-review or code-review.
---

# Review a factory pull request

1. Read the issue, the PR diff, and the spec in `docs/specs/` when reviewing code.
2. Check correctness, scope, tests, and acceptance criteria. For implementation PRs, confirm the body uses `Refs #<number>` and does **not** contain `Resolves`, `Fixes`, or `Closes`.
3. When the spec calls for focus after a primary action, verify the implementation mounts the focus target before focus runs (watch for `startTransition` or async list refresh racing `requestAnimationFrame` focus).
4. For auth or route-protection PRs: confirm legacy password/session code is gone, the test session route is disabled in production, `/api/test` (or equivalent) is public only when the spec says so, and env docs (spec, `.env.example`, PR body) cover local vs production vs e2e-only vars.
5. For Turso or encrypted note storage: confirm list queries use plaintext derived columns (not per-row decrypt), `createNote` (or equivalent) runs before upload routes need an id, encryption keys fail fast when the DB is configured, and server-only env vars do not appear in client bundles after `pnpm build`.
6. For BlockNote or other client-only editors: confirm `ssr: false`, debounced autosave matches the spec (including flush on note switch when required), and e2e/unit coverage matches the spec test table (including scenarios deferred to unit tests). On theme bugs, verify no hard-coded light theme when the app is dark. On drag-handle menus, verify Mantine peer versions, no clipping from parent `overflow-auto`, and Colors/Delete options. On list titles, verify `##`–`######` headings derive clean text, not raw Markdown prefixes.
7. Run or re-run the spec Playwright file locally when reviewing code; do not rely on the author's e2e summary alone for focus- or timing-sensitive scenarios.
8. Post a GitHub review:
   - Request changes for blocking issues, with inline comments where possible.
   - Comment when the work is ready for human review.
   - If the integration cannot submit a PR review (403), post the same body as a **pull request conversation comment** instead; the orchestrator treats either as lead review when the marker below is present.
9. Include this marker in the review body:

```
<!-- factory-review -->
```

10. Do not merge. Do not treat your comment as the required human approval.
11. Do not rewrite the PR yourself. Send findings back to the authoring agent.
