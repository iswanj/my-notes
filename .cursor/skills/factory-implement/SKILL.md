---
name: factory-implement
description: Implement a factory issue from a merged spec, including tests. Use when the factory state is coding or qa-failed.
---

# Implement a factory issue

1. Read the merged spec in `docs/specs/` and the GitHub issue.
2. Implement only the spec. Match existing Next.js App Router patterns.
3. Read `node_modules/next/dist/docs/` before writing Next.js code.
4. Add or update Playwright coverage for the acceptance criteria when the project type is web.
5. Run `pnpm lint`, `pnpm test`, and the full spec e2e file (e.g. `pnpm test:e2e`) before opening or updating the PR. Every numbered scenario in the spec test plan must pass locally.
6. Open or update the implementation PR using factory GitHub conventions. The body must include `Factory-Issue: #<number>` and `Refs #<number>`. Never use `Resolves`, `Fixes`, `Closes`, or similar closing keywords — they close the issue before QA runs. When the change needs secrets or OAuth setup, add a short **environment setup** section in the PR body (copy from `.env.example` / spec) so humans can configure local and production.
7. If this is a QA failure, read the latest `<!-- factory-qa: fail -->` comment on the issue, fix the reported scenarios, and keep or extend the matching e2e test.
8. When the spec requires focus after an action (e.g. **New Note** → BlockNote contenteditable or title input), ensure the focused element is mounted in the same commit as the click handler: avoid deferring the editor list update with `startTransition` on create, and prefer a mount-time `useEffect` on the target rather than `requestAnimationFrame` alone.
9. Replacing auth or moving primary routes: remove legacy env vars, cookies, and routes in the same PR; update every e2e `goto` and `auth.setup` path; gate the request boundary (`proxy.ts` / middleware) and re-check in Server Components, Server Actions, and route handlers. Add unit tests for allowlist and `callbackUrl` sanitization when Playwright cannot drive the real IdP.
10. Turso or server-backed notes: add SQL migrations + documented migrate script; wire Playwright `webServer.env` with `file:` DB and test encryption keys; add a gated `POST /api/test/notes/reset` (or spec equivalent) for isolation; call `createNote` before editor mount when uploads need `noteId`; prefer `blocks_json` in the encrypted envelope for lossless reopen per spec.
11. Client-only editors: wrap with `next/dynamic` and `ssr: false`; after `pnpm build`, confirm server tokens (e.g. `TURSO_*`, `NOTES_ENCRYPTION_*`) are absent from `.next/static`. When the spec allows unit tests for upload validation, document any omitted Playwright scenarios in the PR body.
12. BlockNote UI fixes: align `BlockNoteView` theme with `prefers-color-scheme` (remove forced light). Match `@mantine/core` / `@mantine/hooks` to `@blocknote/mantine` peer ranges so drag-handle menus render; keep `overflow-auto` off wrappers that clip Mantine dropdowns. Extend `deriveTitleFromMarkdown` for ATX `#`–`######` and strip legacy heading prefixes in `displayTitle` when the spec requires.
13. Workspace/tree UI: extract `getNextUntitledName` to shared lib with unit tests; inline rename uses `stopPropagation` on the edit icon; preserve `data-testid="note-editor"` and `focusEditorNoteId` after sidebar **Add note**. When a follow-up issue owns Turso folders, a gitignored JSON sidecar is OK for e2e if the spec allows—wire it into test reset and add a committed **Deployment** subsection (README/FACTORY) that folder tree persistence is not production-ready until that issue lands. Update `e2e/factory-board.spec.ts` whenever `/list` header or create locators change.
