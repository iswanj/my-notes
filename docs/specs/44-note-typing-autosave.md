# Spec: bug: typing in a note drops characters, deletes lines, and triggers API/RSC HTML reloads

- Issue: #44
- Author: Lead engineer agent
- Status: draft

## Goal

Make BlockNote typing on `/list` local-first and stable. Keystrokes stay in the live editor immediately. Autosave batches writes to Turso after idle (and on blur / note switch / unload). Background saves, tree updates, and `/list` RSC refreshes never remount BlockNote, never round-trip Markdown back into the focused editor, and never replace in-progress text with a stale snapshot.

## Relationship to earlier notes issues

This issue owns the **editor save loop** and the `/list` client/server contract that currently clobbers it. It builds on:

- [#14](14-blocknote-turso-editor.md) — BlockNote, Turso, encrypted envelope, `saveNote` / `getNote`
- [#18](18-notion-dark-workspace.md) / [#19](19-api-tree-turso-crud.md) — workspace shell, tree Server Actions, `revalidatePath("/list")`
- [#26](26-notes-blocknote-ui-fixes.md) — BlockNote theme, drag handle, sidebar titles

Do not reopen those issues’ layout, auth, or encryption designs. Change only what is required to stop dropped keystrokes, per-save RSC reloads, and stale save races.

## Current defects (must fix)

These are the concrete causes in the tree today. Implementation must remove them, not only add UI chrome.

1. **`saveNote` calls `revalidatePath("/list")`.** In this Next.js version, a Server Action that calls `revalidatePath` re-renders the current route and returns a new RSC payload in the same response. `/list` is a dynamic Server Component (`connection()` + `listTreeForUser`). That refresh replaces server-rendered HTML while the user is typing.
2. **Post-save `getNote` + `setSelectedNote`.** `handleNoteSaved` in `notes-app.tsx` refetches the note and writes the server `NoteDetail` back into React state. `useCreateBlockNote(..., [note.id, initialContent])` treats `initialContent` (parsed from `note.blocksJson`) as a recreate dependency, so a successful save remounts BlockNote from the last saved snapshot.
3. **Unmount flush during that remount.** The editor cleanup effect flushes when `unsavedChangesRef` is true. A remount caused by save can flush again, serialize Markdown, and fight the next keystrokes.
4. **Markdown hydration path.** When `blocksJson` is missing, the editor runs `tryParseMarkdownToBlocks`. After save, `blocksToMarkdownLossy` is lossy; feeding that Markdown (or a newly parsed block list) back into the live editor drops structure and can delete lines.
5. **No save serialization or revision guard.** Overlapping `saveNote` calls can complete out of order. An older snapshot can land in Turso after a newer one. The client also has no `noteId` / revision check before applying post-save UI updates.
6. **Tree mutations also `revalidatePath("/list")`.** Rename, create, and delete already patch local tree state, then still refresh `/list` HTML. Issue AC requires those background updates not remount BlockNote or replace the editor pane.
7. **`saveNote` ignores the e2e fail-next-mutation hook.** Failed-save QA cannot use `POST /api/test/notes/fail-next-mutation` until `saveNote` honors the same hook (or a dedicated fail-next-save hook with the same auth).

Debounce already exists (`SAVE_DEBOUNCE_MS = 650` in `block-note-editor-inner.tsx`). The bug is not “there is no timer.” The bug is that each save still revalidates `/list`, refetches the note, and recreates the editor.

## Scope

In scope:

- Keep live edits in the BlockNote instance. Serialize Markdown + `blocksJson` only when a save actually runs (debounce fire, blur, note switch, explicit retry, best-effort unload).
- Debounced autosave with idle window **650 ms** (inside the issue’s 500–1500 ms range; keep the current constant unless a measured flake forces a change inside that range).
- Flush on editor blur, note switch, **Add note** (which changes selection), and `pagehide` / `beforeunload` (best-effort).
- Save-state UI: **Unsaved changes**, **Saving...**, **Saved**, **Retry**. Must not steal focus from the editor.
- Stop `saveNote` from calling `revalidatePath("/list")`, `refresh()`, or any other immediate RSC re-render. Return metadata and patch the client tree.
- Stop other `/list` note/tree Server Actions from re-rendering `/list` HTML while the workspace is mounted. They already return payloads for local tree patches. A full reload still reads Turso through `listTreeForUser`.
- Keep BlockNote `key` / `useCreateBlockNote` deps scoped to **`noteId` only**. Do not recreate the editor when `updatedAt`, tree titles, snippets, or post-save `blocksJson` change.
- Do not call `replaceBlocks`, `tryParseMarkdownToBlocks`, or otherwise reset editor content from server props while the same `noteId` is mounted and the editor is dirty or focused.
- Concurrency: at most one in-flight save per note; queue the latest snapshot; monotonic `clientRevision`; ignore stale responses; `activeNoteIdRef` (or equivalent) so a late response for note A cannot update note B.
- Persist integer `notes.content_revision` (migration). `getNote` returns it. `saveNote` accepts `baseRevision` and rejects a write when `baseRevision` does not match the stored revision (`STALE_REVISION`) without changing ciphertext.
- Failed saves keep local editor content and show **Retry**.
- Extend Playwright waits and add #44 scenarios. Keep `workers: 1` (shared `file:` Turso DB).
- Operator note: run existing `pnpm notes:migrate` so `content_revision` exists. No new secrets or env vars.

Out of scope:

- Multi-user CRDT / Yjs / Hocuspocus.
- Durable offline queue across browser restarts.
- Multi-tab live sync (a second tab may hit `STALE_REVISION`; the open editor keeps local text and **Retry**).
- Changing encryption, image upload, Auth.js, factory board, or BlockNote theme/drag-handle behavior from #26.
- Replacing BlockNote or adding a manual Save button as the primary persistence path.

## Acceptance criteria

1. **No dropped typing** — Given an open note, when the user rapidly types a multi-paragraph document that includes an emoji, a heading, and a fenced code block, then every typed character remains visible in order, no line disappears, and the editor does not roll back to an earlier snapshot during or after autosave.

2. **Debounced network** — Given the user is typing continuously, when DevTools/Playwright records requests, then `saveNote` (Server Action POST) does **not** fire on each keystroke. After typing pauses for the debounce window, one save runs for the batched snapshot. Blur and note switch flush immediately without waiting out a leftover timer that would save the wrong note.

3. **Note switch isolation** — Given note A has unsaved edits, when the user selects note B, then A is flushed (or the flush is queued against A’s id), B’s editor shows only B’s content, and a late A response never inserts A’s text into B (or B’s text into A).

4. **No remount on save or tree update** — Given the editor is mounted for note N, when autosave completes, or the user renames a folder/note, or another tree mutation patches the sidebar, then the same BlockNote instance stays mounted (`key` remains N), the editor DOM is not replaced from RSC HTML, and caret/focus stay in the editor if they were there before the background update (rename inputs may take focus only while the rename field is active).

5. **Failed save is non-destructive** — Given the next save is forced to fail, when autosave runs, then the editor still shows the user’s local text, the status UI shows an error and **Retry**, and a successful retry persists the same local snapshot. Turso is unchanged by the failed attempt.

6. **Unload / reload** — Given unsaved or in-flight edits, when the user reloads or closes the tab, then the app attempts a best-effort flush and/or the browser `beforeunload` prompt. After a completed **Saved** state, reload shows the persisted Markdown/`blocksJson` with no truncated ciphertext payload.

7. **Stale write rejected** — Given two saves for the same note where the second is based on a newer `content_revision`, when an older `baseRevision` arrives late, then the server leaves the newer ciphertext in place and returns `STALE_REVISION`. The client ignores any response whose `noteId` or `clientRevision` is not current.

8. **Regression** — Existing Playwright notes coverage in `e2e/notes.spec.ts` (T1–T9, T11, T18*, T26*, R1–R12) and `e2e/factory-board.spec.ts` still passes. Auth fail-closed behavior for `saveNote` is unchanged.

## UI notes

Pages: `/list` only.

### Save status

Place a compact status control in the editor chrome (same row as **Delete**, left of that button). Use `data-testid="note-save-status"`.

| State | Visible text | When |
|-------|----------------|------|
| dirty | `Unsaved changes` | Editor changed; debounce pending or flush not started |
| saving | `Saving...` | Save in flight |
| saved | `Saved` | Last successful save matches the live `clientRevision` |
| error | `Could not save note.` plus a **Retry** button | Save threw, returned null, or `STALE_REVISION` after the client cannot silently rebase |

Rules:

- Status updates must not call `focus()` on the status node or **Retry** automatically.
- **Retry** is a real `<button>` with accessible name **Retry**. Activating it saves the current editor snapshot for the active `noteId`.
- Use `aria-live="polite"` on the status text. Do not use `assertive`.
- Keep the existing save-error banner behavior or fold it into this status row; do not show two competing error UIs. Prefer the status row as the single save-error surface.
- Empty / loading / no-selection editor pane states stay as they are. Status UI appears only when a note editor is mounted.

### Editor chrome

- Keep `data-testid="note-editor"` on the editor `<section>`.
- Keep BlockNote client-only: existing `dynamic(..., { ssr: false })` wrapper.
- **Add note** still creates the Turso row **before** the editor mounts, then focuses `[data-testid="note-editor"] .bn-editor`.
- Do not add a second contenteditable or Markdown preview that writes back into BlockNote.

### Focus

- Typing, autosave, **Saved**, and tree snippet/`updatedAt` patches must leave focus in the editor.
- Inline rename may focus the rename `<input>`; committing or cancelling rename must not remount the editor or reset its document.

## Implementation notes

Read `node_modules/next/dist/docs/` before changing Server Actions. In this Next.js version, a Server Action that calls `revalidatePath`, `refresh`, or cookie mutation includes a newly rendered RSC payload for the current route in the action response. `saveNote` and the other `/list` mutations must return data only.

### Local editor ownership

Files: `src/components/notes/block-note-editor-inner.tsx`, `block-note-editor.tsx`, `note-editor-pane.tsx`, `notes-app.tsx`.

- Mount BlockNote with `key={note.id}` (already on `BlockNoteEditor`). Pass `note` only as **initial** content for that mount.
- `useCreateBlockNote` dependency list must be `[note.id]` (plus stable upload callback identity). Remove `initialContent` from that list. Parse `blocksJson` once when the instance for that id is created.
- Keep `blocksJson` as the reopen source of truth. Use `tryParseMarkdownToBlocks` only on first mount when `blocksJson` is missing/empty.
- After mount, never `replaceBlocks` from `note.markdown` / `note.blocksJson` for the same id.
- Hold the editor in the hook/ref. On save, read `editor.document` at flush time. Do not mirror every keystroke into React state that flows back as `initialContent`.
- `onChange` may set dirty + restart the debounce timer. It must not call `saveNote`, `listTree`, `getNote`, or `router.refresh()`.

### Autosave controller

Implement a small client controller (same file or `src/lib/notes/note-autosave.ts`) with:

- `SAVE_DEBOUNCE_MS = 650`
- `clientRevision` integer, increment on each local change
- `dirty` flag
- at most one in-flight save
- `pendingSnapshot` = latest serialized `{ markdown, blocksJson, clientRevision }` if the user typed during an in-flight save
- `activeNoteIdRef` updated synchronously on selection change

Save algorithm:

1. Serialize from the live editor.
2. If a save is in flight, store this snapshot as pending and return.
3. Call `saveNote` with `{ markdown, blocksJson, clientRevision, baseRevision }`.
4. On response: if `noteId !== activeNoteIdRef` **or** `clientRevision` is older than the latest local revision, **do not** touch the editor document. If the response is for the active note and the revision is current, set status **Saved**, store returned `contentRevision` as the next `baseRevision`, and patch sidebar metadata.
5. If the user typed during the flight (`pendingSnapshot` or local revision advanced), immediately save the latest snapshot (still one in flight).
6. On failure: keep local document, status **Retry**, do not `getNote` into the editor.

Flush triggers:

- Debounce timer after idle
- Editor blur (`focusout` that leaves the editor root; ignore focus moves inside BlockNote menus)
- Note switch / **Add note** / delete of the current note: cancel the timer and flush the **previous** id before swapping the editor
- `Retry`
- `visibilitychange` → `hidden` and `pagehide`: best-effort flush
- `beforeunload`: if dirty or in flight, `preventDefault` so the browser can warn; also attempt flush

Unload flush cannot rely on an async Server Action finishing. Prefer a `fetch(..., { keepalive: true })` Route Handler **only if** needed for unload; otherwise document best-effort + `beforeunload` prompt. If a Route Handler is added, it must use the same session/allowlist checks as `saveNote`, live under `/api/notes/` (already session-gated in the action; proxy currently treats `/api/notes` as public at the edge and the handler must still fail closed), and must not `revalidatePath`.

### `saveNote` contract

Change `saveNote` to return `ActionResult<SaveNoteResult>` (or equivalent) instead of `NoteDetail | null`:

```ts
type SaveNoteResult = {
  id: string;
  updatedAt: string;
  snippet: string;
  titleDerived: string;
  contentRevision: number;
  clientRevision: number;
};
```

- Do **not** return `markdown` / `blocksJson` for the client to write into the editor. Omitting them is preferred.
- Do **not** call `revalidateList()` / `revalidatePath("/list")`.
- Honor `consumeFailNextMutation()` (same e2e flag as tree mutations) and return `{ ok: false, code: "FORCED_ERROR", message: "Could not save note." }` without writing.
- Auth: still `requireAuthorizedSession()` and scope by `session.user.id`.

`getNote` / `NoteDetail` must include `contentRevision`.

Sidebar tree rows keep using `notes.title` (rename title), not `titleDerived`. After save, patch the matching tree note’s `snippet` and `updatedAt` from `SaveNoteResult` so T4 ordering still works **without** `listTree()` or `getNote()`.

Stop `handleNoteSaved` from calling `refreshTree()` and `getNote()`.

### Stop `/list` RSC refresh on workspace mutations

`runMutation` in `src/app/notes/actions.ts` currently calls `revalidatePath("/list")` after create/rename/delete. Remove that immediate revalidation (and the same call from `deleteNote` / `importLegacyNotes`). Client code already applies returned tree payloads. `/list` remains `connection()`-dynamic, so a full navigation or reload still loads a fresh tree.

Do not add `router.refresh()` on the client after save or rename.

`NotesApp` must keep treating `initialTree` as mount-only state. Do not add an effect that copies a new `initialTree` prop into `folders` / `notes` / `selectedNote` while a note is open.

### Schema: `content_revision`

No new secrets. Existing Turso + encryption env vars stay as in [#14](14-blocknote-turso-editor.md). When `TURSO_DATABASE_URL` is set, keep fail-fast if the active `NOTES_ENCRYPTION_KEY_V*` is missing.

Add migration `003_content_revision` in `src/lib/notes/migrate.ts` (same boot path as `pnpm notes:migrate`):

```sql
ALTER TABLE notes ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 0;
```

Use `addColumnIfMissing`. Existing rows start at `0`. Each successful `saveNoteForUser` sets `content_revision = content_revision + 1` in the same `UPDATE` as ciphertext / `updated_at`.

Optimistic concurrency:

- Client sends `baseRevision` equal to the last `contentRevision` it loaded or saved for that note.
- Server writes only when `notes.content_revision = baseRevision` (and `id` + `user_github_id` match).
- If the row exists but the revision differs, return `{ ok: false, code: "STALE_REVISION", message: "..." }` and do not encrypt/write.
- If the row is missing, keep today’s null/not-found behavior.

`resetNotesDatabase()` does not need a new table; the column lives on `notes`. Delete order stays `note_images` → `notes` → `folders`.

Operator: local and e2e already run `pnpm notes:migrate` before `pnpm dev` in Playwright `webServer`. Production/preview must run the same migrate (or boot migrate) before serving traffic that saves notes. No `.env.example` change.

### Note switching

`notes-app.tsx` selection effect already uses a `cancelled` flag. Keep that, and also:

- Set `activeNoteIdRef` before starting `getNote`.
- Ignore `getNote` results whose id is not `activeNoteIdRef`.
- Flush the previous editor before `selectedNote` is replaced. If flush fails, stash the previous id’s unsaved snapshot in a `Map` keyed by `noteId` and restore it if the user returns to that note in the same page session. Never apply that snapshot to a different id.

### Files likely to change

- `src/components/notes/block-note-editor-inner.tsx`
- `src/components/notes/note-editor-pane.tsx`
- `src/components/notes/notes-app.tsx`
- `src/app/notes/actions.ts`
- `src/lib/notes/notes-service.ts`
- `src/lib/notes/types.ts`
- `src/lib/notes/migrate.ts`
- `src/lib/notes/e2e-hooks.ts` (only if save needs a distinct flag)
- Optional: `src/app/api/notes/save/route.ts` for keepalive unload
- Optional: `src/lib/notes/note-autosave.ts` + unit tests
- `e2e/notes.spec.ts`
- `e2e/factory-board.spec.ts` only if `/list` chrome assertions break (they currently check **Add note** and **My Notes**, which this issue should leave in place)

## Test notes

QA runner: Playwright (`project.qaRunner: playwright`). Shared `file:` DB: keep `workers: 1` and `fullyParallel: false`.

Auth: existing `e2e/auth.setup.ts` and `POST /api/test/auth`. Reset: existing `POST /api/test/notes/reset`.

### Autosave waits (flake avoidance)

Replace the fixed `waitForTimeout(950)` helper with a status wait:

1. After typing, keep the editor focused unless the scenario is blur-flush.
2. `await expect(page.getByTestId("note-save-status")).toHaveText("Saved", { timeout: 10_000 })`.
3. Then assert sidebar snippet/order or reload.

Debounce is 650 ms, so **Saved** should appear well inside 10 s on the local e2e server. Do not reload, switch notes, or assert Turso persistence before **Saved**, except in the explicit unsaved-unload scenario.

If a scenario must type without waiting for save (rapid-typing / no-per-keystroke), assert editor text **during** typing and only then wait for **Saved**.

### Network counting

Count POSTs whose URL is `/list` (Server Actions post to the current page). During a rapid `keyboard.type` burst with no pause longer than 650 ms, the save action count must stay **0**. After idle + **Saved**, the count may be ≥ 1. Tree `listTree` / `getNote` must not run as part of a successful autosave.

Implementation may expose `data-save-count` on the status node for a unit-stable assertion; network counting is still required for T44-net.

### Scenarios

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| T44-type | Rapid rich typing | Add note; type heading, blank line, paragraph with emoji `📝`, another paragraph, fenced code (` ``` `) and a third line, with `delay: 0` | Editor contains every typed line; no missing paragraph; then **Saved**; reload shows the same lines |
| T44-net | No per-keystroke save | Start request counter; type 40+ chars with `delay: 20`; assert during typing | Zero save POSTs until idle; after **Saved**, at least one save; editor text complete |
| T44-switch | A → B isolation | Two notes with distinct bodies; edit A without waiting for save; immediately open B; wait **Saved** on B; reopen A | B never shows A’s unique string; A still has its unsaved-then-flushed string |
| T44-rename | Rename during edit | Type unique body text; rename the note in the sidebar; keep/return focus to editor | Body text unchanged; editor still visible; no full document reset |
| T44-fail | Forced save failure | Arm `POST /api/test/notes/fail-next-mutation`; type; wait for error | Local text remains; **Retry** visible; after disarm/retry, **Saved** and reload keeps text |
| T44-remount | Save does not remount | Stamp `.bn-editor` with a JS expando or `data-t44-mount`; type; wait **Saved** | Same DOM node / stamp still present |
| T44-blur | Flush on blur | Type; click sidebar chrome that is not a note row (or Tab out); wait **Saved** without waiting an extra long idle | Persistence without requiring a second debounce cycle |
| R6 / T3 | Existing persistence | Keep current reload assertions | Still pass with the new **Saved** wait |

T44-fail needs `saveNote` to consume the e2e fail flag. Keep the route non-production and `E2E_AUTH_SECRET`-gated, same as today.

**Unit / API tests** (`pnpm test`), not Playwright:

- `saveNoteForUser` increments `content_revision` and rejects mismatched `baseRevision` without changing ciphertext.
- Autosave controller: overlapping saves keep one in flight; stale `clientRevision` is ignored; pending snapshot flushes after the in-flight save.
- Title/snippet derivation unchanged.

**What not to e2e:** Turso TLS, real unload `keepalive` reliability in every browser, multi-tab CRDT, encryption rotation.

`e2e/factory-board.spec.ts` “home page still renders at `/list`” should keep passing without selector changes if **Add note** stays.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
