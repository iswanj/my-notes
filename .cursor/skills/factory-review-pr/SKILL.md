---
name: factory-review-pr
description: Review factory spec or code pull requests against the issue and merged spec. Use when the factory state is spec-review or code-review.
---

# Review a factory pull request

1. Read the issue, the PR diff, and the spec in `docs/specs/` when reviewing code.
2. Check correctness, scope, tests, and acceptance criteria. For implementation PRs, confirm the body uses `Refs #<number>` and does **not** contain `Resolves`, `Fixes`, or `Closes`.
3. When the spec calls for focus after a primary action, verify the implementation mounts the focus target before focus runs (watch for `startTransition` or async list refresh racing `requestAnimationFrame` focus).
4. For auth or route-protection PRs: confirm legacy password/session code is gone, the test session route is disabled in production, `/api/test` (or equivalent) is public only when the spec says so, and env docs (spec, `.env.example`, PR body) cover local vs production vs e2e-only vars. New Server Actions should use the project's authorized-session helper—not `Awaited<ReturnType<typeof auth>>`, which breaks production typecheck.
5. For Turso or encrypted note storage: confirm list queries use plaintext derived columns (not per-row decrypt), `createNote` (or equivalent) runs before upload routes need an id, encryption keys fail fast when the DB is configured, and server-only env vars do not appear in client bundles after `pnpm build`. Run `pnpm build` locally when reviewing implementation PRs—merge checks may not.
6. For BlockNote or other client-only editors: confirm `ssr: false`, debounced autosave matches the spec (including flush on note switch when required), and e2e/unit coverage matches the spec test table (including scenarios deferred to unit tests). On theme bugs, verify no hard-coded light theme when the app is dark. On drag-handle menus, verify Mantine peer versions, no clipping from parent `overflow-auto`, and Colors/Delete options. On list titles, verify `##`–`######` headings derive clean text, not raw Markdown prefixes. For **local-first autosave** PRs: no `revalidatePath("/list")` on `saveNote` or tree actions; editor not recreated from post-save `getNote`/`blocksJson`; `baseRevision` advances on every successful write; `STALE_REVISION` does not rehydrate the editor; `createNote` returns `contentRevision`; mount/hydration does not save or consume `fail-next-mutation`; unload uses a single write (no racing duplicate saves); delete/folder-delete marks ids deleted only after success; `data-testid="note-save-status"` targets status text. For **overlap / save-storm** fixes: completion must not start another save solely because `clientRevision` advanced during flight unless `pending` from `flush`; status leaves `Saving...` for **Unsaved changes** when newer edits exist; note switch `waitForIdle`. On **spec** PRs: overlap/hide/net rows must require delayed `saveNote` in the scenario table (local `file:` Turso is too fast otherwise), caret-at-end assertions, and fast suffix typing for net-count rows. Re-run **T44-*** and spec **T49-*** overlap Playwright locally—not only the author’s summary.
7. For workspace or tree UI PRs: verify shared `getNextUntitledName` (+ unit tests), rename `stopPropagation`, preserved editor `data-testid`s, sidebar create actions, and updates to **all** Playwright files the spec names (including `factory-board`). If persistence uses a **local JSON/gitignored sidecar** until a follow-up Turso issue lands, request a committed **Deployment** note (README/FACTORY) that folder CRUD is dev/e2e-only on serverless—not PR description alone.
8. On spec PRs that touch Turso folders: confirm migration phases (DDL → title backfill with `getNextUntitledName` per branch → unique index), `notes.folder_id` FK policy matches folder-delete AC (`ON DELETE CASCADE` vs explicit subtree delete + blob cleanup), migration runner ordering, `resetNotesDatabase()` FK delete order, Playwright worker/DB isolation when suites share `file:` Turso, and factory-board locator updates—or an explicit deferral to a linked API spec with no SQL in the UI spec.
9. Run or re-run the spec Playwright file locally when reviewing code; do not rely on the author's e2e summary alone for focus- or timing-sensitive scenarios.
10. Post a GitHub review:
   - Request changes for blocking issues, with inline comments where possible.
   - Comment when the work is ready for human review.
   - If the integration cannot submit a PR review (403), post the same body as a **pull request conversation comment** instead; the orchestrator treats either as lead review when the marker below is present.
11. Include this marker in the review body:

```
<!-- factory-review -->
```

12. Do not merge. Do not treat your comment as the required human approval.
13. Do not rewrite the PR yourself. Send findings back to the authoring agent.
