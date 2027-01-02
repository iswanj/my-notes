---
name: factory-address-review
description: Address Lead engineer and human review comments on a factory pull request. Use when the factory state is addressing-review.
---

# Address factory review comments

1. Read every unresolved review comment on the current spec or implementation PR.
2. Make the smallest correct change for each comment. Human requests for clearer setup docs (secrets, env vars, Turso/encryption operator steps, e2e-only flags, **Deployment** limits for interim local/sidecar persistence on serverless, **`pnpm notes:migrate`** when a spec adds SQL migrations) can be satisfied by updating the spec, PR description, `README.md`, `FACTORY.md`, and/or committed `.env.example` without expanding product scope. Lead review on autosave may flag **dual unload writes** or **markDeleted before server success**—fix ordering/guards in product code, not docs alone. On **overlap** spec review, update the scenario table and waits section together: delayed `saveNote` on overlap/hide/net rows, in-flight assertions, caret-at-end expected text, fast suffix typing for net-count rows, and `waitForIdle` rules for note switch.
3. If a comment is unclear, reply on the thread and ask for clarification. Do not guess.
4. Push to the existing PR branch. After QA-failed fixes, re-run `pnpm build` when Server Actions or auth typing changed. Do not open a new PR.
5. Reply on each thread with what changed.
6. Do not merge. Do not dismiss human reviews.
