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
6. For server persistence (e.g. Turso) with app-layer encryption: include an **operator guide** (local `file:` DB vs cloud CLI, migration command, key generation, Vercel env checklist); require **fail-fast** if the DB URL is set but the active encryption key is missing; store plaintext **`title_derived` / `snippet_derived`** for list UI when bodies are encrypted (do not leave “decrypt every row for list” implicit).
7. For client-only rich editors (e.g. BlockNote): require `dynamic` + `ssr: false`, name the **focus target** after **New Note**, and state that any row needed by upload APIs (e.g. `noteId`) is created **before** the editor mounts — not on first autosave. When the shell follows `prefers-color-scheme`, require `BlockNoteView` to use the same signal (no hard-coded `theme="light"`). For drag-handle / side-menu bugs, contrast with [blocknotejs.org](https://www.blocknotejs.org/) defaults (Colors + Delete), and note checks for Mantine peer versions and `overflow-auto` clipping on the editor wrapper. For sidebar titles from Markdown, spec ATX headings `#`–`######` in `deriveTitleFromMarkdown`, legacy display stripping if needed, and unit cases for `##` / `###`.
8. In the test plan table, align limits with env defaults (e.g. max upload bytes), document **autosave/debounce waits** for Playwright, and mark scenarios that may be **unit or API tests** instead of browser e2e when the spec allows. When `/list` chrome or create affordances move (e.g. header **New Note** → sidebar **Add note**), list every Playwright file that asserts the old UI (`e2e/notes.spec.ts` and cross-page suites like `e2e/factory-board.spec.ts`).
9. When persistence is owned by a follow-up issue, add a **Relationship to #N** section: this spec owns UI/layout; the other issue owns SQL, Server Actions, and durable storage. Do not put migrations in a UI-only spec—point to the API spec instead. If coding may need a temporary adapter (root-only tree, gitignored JSON sidecar), document e2e reset hooks, that production deploy is incomplete until the follow-up lands, and orchestrator/QA sequencing.
10. For tree sidebars with inline rename: require `stopPropagation` on the edit control so row selection does not fire; preserve `focusEditorNoteId` (or equivalent) after **Add note**; call out title-only tree rows vs legacy list snippet assertions in updated Playwright rows.
11. Keep the spec implementable and testable. Do not write product code in this gate.
12. Open a spec PR using the factory GitHub conventions. Reference the issue with `Refs #<number>`. Do not use Resolves, Fixes, or Closes.
13. Stop after the PR is open. Wait for Lead review and one human review.
