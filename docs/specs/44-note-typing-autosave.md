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

This spec keeps those issues’ layout, auth, and encryption designs. Change only what is required to stop dropped keystrokes, per-save RSC reloads, and stale save races.

## Current defects (must fix)

These are the concrete causes in the tree today. Implementation must remove them, not only add UI chrome.

1. **`saveNote` calls `revalidatePath("/list")`.** In this Next.js version, a Server Action that calls `revalidatePath` re-renders the current route and returns a new RSC payload in the same response. `/list` is a dynamic Server Component (`connection()` + `listTreeForUser`). That refresh replaces server-rendered HTML while the user is typing.
2. **Post-save `getNote` + `setSelectedNote`.** `handleNoteSaved` in `notes-app.tsx` refetches the note and writes the server `NoteDetail` back into React state. `useCreateBlockNote(..., [note.id, initialContent])` treats `initialContent` (parsed from `note.blocksJson`) as a recreate dependency, so a successful save remounts BlockNote from the last saved snapshot.
3. **Unmount flush during that remount.** The editor cleanup effect flushes when `unsavedChangesRef` is true. A remount caused by save can flush again, serialize Markdown, and fight the next keystrokes.
4. **Markdown hydration path.** When `blocksJson` is missing, the editor runs `tryParseMarkdownToBlocks`. After save, `blocksToMarkdownLossy` is lossy; feeding that Markdown (or a newly parsed block list) back into the live editor drops structure and can delete lines.
5. **No save serialization or revision guard.** Overlapping `saveNote` calls can complete out of order. An older snapshot can land in Turso after a newer one. The client also has no `noteId` / revision check before applying post-save UI updates.
6. **Tree mutations also `revalidatePath("/list")`.** Rename, create, and delete already patch local tree state, then still refresh `/list` HTML. Issue AC requires those background updates to leave BlockNote mounted and the editor pane intact.
7. **`saveNote` ignores the e2e fail-next-mutation hook.** Failed-save QA needs a dedicated fail-next-save hook (same auth as fail-next-mutation) so R9 rename failures are not consumed by autosave.

Debounce already exists (`SAVE_DEBOUNCE_MS = 650` in `block-note-editor-inner.tsx`). Each save still revalidates `/list`, refetches the note, and recreates the editor.

## Scope

In scope:

- Keep live edits in the BlockNote instance. Serialize Markdown + `blocksJson` only when a save actually runs (debounce fire after a user edit, blur, note switch, explicit retry, best-effort unload).
- Debounced autosave with idle window **650 ms** (inside the issue’s 500–1500 ms range; keep the current constant unless a measured flake forces a change inside that range).
- Flush on editor blur, note switch, **Add note** (which changes selection), and `pagehide` / `beforeunload` (best-effort).
- Save-state UI: **Unsaved changes**, **Saving...**, **Saved**, **Retry**. Must not steal focus from the editor.
- Stop `saveNote` from calling `revalidatePath("/list")`, `refresh()`, or any other immediate RSC re-render. Return metadata and patch the client tree.
- Stop other `/list` note/tree Server Actions from re-rendering `/list` HTML while the workspace is mounted. They already return payloads for local tree patches. A full reload still reads Turso through `listTreeForUser`.
- Keep BlockNote `key` / `useCreateBlockNote` deps scoped to **`noteId` only**. Recreate the editor when `noteId` changes. Leave it mounted when `updatedAt`, tree titles, snippets, or post-save `blocksJson` change.
- After the same `noteId` is mounted, leave editor content alone: no `replaceBlocks` / `tryParseMarkdownToBlocks` from server props while dirty or focused.
- Concurrency: at most one in-flight save per note; queue the latest snapshot; monotonic `clientRevision`; ignore stale responses for editor updates; always advance `baseRevision` after a successful write; `activeNoteIdRef` (or equivalent) so a late response for note A cannot update note B.
- Persist integer `notes.content_revision` (migration). `getNote`, `createNote`, and `NoteDetail` return it (`0` for a new row). `saveNote` accepts `baseRevision` and rejects a write when `baseRevision` does not match the stored revision (`STALE_REVISION`) without changing ciphertext. The error payload includes the current `contentRevision`.
- Failed saves keep local editor content and show **Retry**.
- First paint, `initialContent`, and Markdown `replaceBlocks` hydration must not mark the note dirty or call `saveNote`.
- On delete of the current note, cancel or ignore in-flight saves for that id so a late `saveNote` cannot revive deleted content.
- Extend Playwright waits and add #44 scenarios. Keep `workers: 1` (shared `file:` Turso DB).
- Operator note: run existing `pnpm notes:migrate` so `content_revision` exists. No new secrets or env vars.

Out of scope:

- Multi-user CRDT / Yjs / Hocuspocus.
- Durable offline queue across browser restarts.
- Multi-tab live sync (a second tab may hit `STALE_REVISION`; the open editor keeps local text, refreshes `baseRevision` from metadata, and **Retry** writes the local snapshot).
- Changing encryption, image upload, Auth.js, factory board, or BlockNote theme/drag-handle behavior from #26.
- Replacing BlockNote or adding a manual Save button as the primary persistence path.

## Acceptance criteria

1. **No dropped typing** — Given an open note, when the user rapidly types a multi-paragraph document that includes an emoji, a heading, and a code block, then the visible heading text, emoji paragraph, and code-block body remain in order, no line disappears, and the editor does not roll back to an earlier snapshot during or after autosave.

2. **Debounced network** — Given the user is typing continuously, when Playwright records Server Action POSTs, then `saveNote` does **not** fire on each keystroke. After typing pauses for the debounce window, one save runs for the batched snapshot. Blur and note switch flush immediately without waiting out a leftover timer that would save the wrong note.

3. **Note switch isolation** — Given note A has unsaved edits, when the user selects note B, then A is flushed (or the flush is queued against A’s id), B’s editor shows only B’s content, and a late A response never inserts A’s text into B (or B’s text into A).

4. **No remount on save or tree update** — Given the editor is mounted for note N, when autosave completes, or the user renames a folder/note, or another tree mutation patches the sidebar, then the same BlockNote instance stays mounted (`key` remains N), the editor DOM is not replaced from RSC HTML, and caret/focus stay in the editor if they were there before the background update (rename inputs may take focus only while the rename field is active).

5. **Failed save is non-destructive** — Given the next save is forced to fail, when autosave runs, then the editor still shows the user’s local text, the status UI shows an error and **Retry**, and a successful retry persists the same local snapshot. Turso is unchanged by the failed attempt.

6. **Unload / reload** — Given unsaved or in-flight edits, when the user reloads, then Playwright observes a `beforeunload` dialog and/or the unique typed text is present after reload (best-effort flush). After a completed **Saved** state, reload shows the persisted content with no truncated ciphertext payload.

7. **Stale write rejected** — Given two saves for the same note where the second is based on a newer `content_revision`, when an older `baseRevision` arrives late, then the server leaves the newer ciphertext in place and returns `STALE_REVISION` plus the current `contentRevision`. The client keeps the local document, stores that revision as `baseRevision`, and does not write `markdown` / `blocksJson` into BlockNote. A later **Retry** saves the local snapshot against the refreshed revision.

8. **Revision advances while typing** — Given a save is in flight and the user keeps typing, when the in-flight save succeeds, then the client stores the returned `contentRevision` as that note’s next `baseRevision` even if the response `clientRevision` is older than the live editor, and the queued snapshot is saved with that new `baseRevision` (no single-tab `STALE_REVISION`).

9. **Regression** — Existing Playwright notes coverage in `e2e/notes.spec.ts` (T1–T9, T11, T18*, T26*, R1–R12) and `e2e/factory-board.spec.ts` still passes. Auth fail-closed behavior for `saveNote` is unchanged. R9 still fails the rename mutation, not a mount-time save.

## UI notes

Pages: `/list` only.

### Save status

Place a compact status control in the editor chrome (same row as **Delete**, left of that button). Put `data-testid="note-save-status"` on the **status text node** (not a wrapper that also contains **Retry**), so Playwright `toHaveText("Saved")` stays exact.

| State | Visible text | When |
|-------|----------------|------|
| dirty | `Unsaved changes` | User edited; debounce pending or flush not started |
| saving | `Saving...` | Save in flight |
| saved | `Saved` | Last successful save matches the live `clientRevision` |
| error | `Could not save note.` plus a **Retry** button | Save threw, returned not-found, or `STALE_REVISION` |

Rules:

- Status updates must not call `focus()` on the status node or **Retry** automatically.
- **Retry** is a real `<button>` with accessible name **Retry**. Activating it saves the current editor snapshot for the active `noteId` using the latest stored `baseRevision`.
- Use `aria-live="polite"` on the status text. Use `polite`, not `assertive`.
- Prefer the status row as the single save-error surface. Avoid a second competing save-error banner.
- Empty / loading / no-selection editor pane states stay as they are. Status UI appears only when a note editor is mounted.
- First mount of a clean note may show `Saved` or no dirty status. It must not show `Unsaved changes` solely because BlockNote hydrated.

### Editor chrome

- Keep `data-testid="note-editor"` on the editor `<section>`.
- Keep BlockNote client-only: existing `dynamic(..., { ssr: false })` wrapper.
- **Add note** still creates the Turso row **before** the editor mounts, then focuses `[data-testid="note-editor"] .bn-editor`. Seed `baseRevision` from the create payload’s `contentRevision` (`0`).
- Keep a single BlockNote surface. Do not add a Markdown preview that writes back into BlockNote.

### Focus

- Typing, autosave, **Saved**, and tree snippet/`updatedAt` patches must leave focus in the editor.
- Inline rename may focus the rename `<input>`; committing or cancelling rename must leave the editor mounted and its document intact.

## Implementation notes

Read `node_modules/next/dist/docs/` before changing Server Actions. In this Next.js version, a Server Action that calls `revalidatePath`, `refresh`, or cookie mutation includes a newly rendered RSC payload for the current route in the action response. `saveNote` and the other `/list` mutations must return data only.

### Local editor ownership

Files: `src/components/notes/block-note-editor-inner.tsx`, `block-note-editor.tsx`, `note-editor-pane.tsx`, `notes-app.tsx`.

- Mount BlockNote with `key={note.id}` (already on `BlockNoteEditor`). Pass `note` only as **initial** content for that mount.
- `useCreateBlockNote` dependency list must be `[note.id]` (plus stable upload callback identity). Remove `initialContent` from that list. Parse `blocksJson` once when the instance for that id is created.
- Keep `blocksJson` as the reopen source of truth. Use `tryParseMarkdownToBlocks` only on first mount when `blocksJson` is missing/empty.
- After mount, never `replaceBlocks` from `note.markdown` / `note.blocksJson` for the same id.
- Hold the editor in the hook/ref. On save, read `editor.document` at flush time. Keep keystroke state inside BlockNote; do not feed it back as `initialContent`.
- Ignore `onChange` until the editor has finished first paint / initial hydration for that `noteId`. Hydration `replaceBlocks` must not set dirty, start the debounce timer, or call `saveNote`.
- After hydration, user `onChange` may set dirty + restart the debounce timer. It must not call `saveNote`, `listTree`, `getNote`, or `router.refresh()` directly.

### Autosave controller

Implement a small client controller (same file or `src/lib/notes/note-autosave.ts`) with:

- `SAVE_DEBOUNCE_MS = 650`
- `clientRevision` integer, increment on each **user** change after hydration
- per-note `baseRevision` (from `createNote` / `getNote` / last successful save / `STALE_REVISION` metadata)
- `dirty` flag
- at most one in-flight save
- `pendingSnapshot` = latest serialized `{ markdown, blocksJson, clientRevision }` if the user typed during an in-flight save
- `activeNoteIdRef` updated synchronously on selection change
- a deleted-id set (or equivalent) so late saves for a removed note are ignored

Save algorithm:

1. Serialize from the live editor.
2. If a save is in flight, store this snapshot as pending and return.
3. Call `saveNote` with `{ markdown, blocksJson, clientRevision, baseRevision }` using the **current** stored `baseRevision` for that `noteId`.
4. On **success** for that `noteId`:
   - Always store the returned `contentRevision` as that note’s next `baseRevision`, even when the response `clientRevision` is older than the live editor because the user kept typing.
   - Patch sidebar metadata for that id when the note still exists.
   - Do **not** write response body fields into the editor document.
   - If `noteId !== activeNoteIdRef` or `clientRevision` is older than the latest local revision, leave status/editor as-is except for the `baseRevision` update above.
   - If the response is for the active note and `clientRevision` is current, set status **Saved**.
5. If the user typed during the flight (`pendingSnapshot` or local revision advanced), immediately save the latest snapshot with the **updated** `baseRevision` (still one in flight).
6. On `STALE_REVISION`: keep the local document; set `baseRevision` from the error payload’s current `contentRevision` (required on that payload); do not call `getNote` to rehydrate BlockNote; show **Retry**. **Retry** saves the local snapshot against the refreshed `baseRevision`.
7. On other failure: keep local document, status **Retry**, do not `getNote` into the editor.

Flush triggers:

- Debounce timer after idle, and only after a user edit
- Editor blur (`focusout` that leaves the editor root; ignore focus moves inside BlockNote menus), only if dirty
- Note switch / **Add note** / delete of the current note: cancel the timer and flush the **previous** id before swapping the editor (skip flush if that id was deleted)
- `Retry`
- `visibilitychange` → `hidden` and `pagehide`: best-effort flush if dirty
- `beforeunload`: if dirty or in flight, `preventDefault` so the browser can warn; also attempt flush

Unload flush cannot rely on an async Server Action finishing. Prefer a `fetch(..., { keepalive: true })` Route Handler **only if** needed for unload; otherwise document best-effort + `beforeunload` prompt. If a Route Handler is added, it must use the same session/allowlist checks as `saveNote`, live under `/api/notes/` (proxy currently treats `/api/notes` as public at the edge and the handler must still fail closed), and must not `revalidatePath`.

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

`STALE_REVISION` failures must use `ActionResult` with `code: "STALE_REVISION"` and include the row’s current `contentRevision` (extend the error object or put the number in a documented field). Do not include `markdown` / `blocksJson` on that error.

- Return metadata only. Omit `markdown` / `blocksJson` so the client cannot write them into the live editor.
- Skip `revalidateList()` / `revalidatePath("/list")`.
- Use a dedicated e2e fail-next-save flag (see Test notes). On that forced failure return `{ ok: false, code: "FORCED_ERROR", message: "Could not save note." }` without writing. Leave `forcedMutationFailure()` / fail-next-mutation for tree rename (R9).
- If the note row is gone, return not-found and write nothing (a late save must not recreate a deleted note).
- Auth: still `requireAuthorizedSession()` and scope by `session.user.id`.

`getNote`, `createNote`, and `NoteDetail` must include `contentRevision`. New rows start at `0`. `handleAddNote` must seed the autosave controller from the create payload; it does not call `getNote` today.

Sidebar tree rows keep using `notes.title` (rename title), not `titleDerived`. After save, patch the matching tree note’s `snippet` and `updatedAt` from `SaveNoteResult` so T4 ordering still works **without** `listTree()` or `getNote()`.

Stop `handleNoteSaved` from calling `refreshTree()` and `getNote()`.

### Stop `/list` RSC refresh on workspace mutations

`runMutation` in `src/app/notes/actions.ts` currently calls `revalidatePath("/list")` after create/rename/delete. Remove that immediate revalidation (and the same call from `deleteNote` / `importLegacyNotes`). Client code already applies returned tree payloads. `/list` remains `connection()`-dynamic, so a full navigation or reload still loads a fresh tree.

Skip `router.refresh()` on the client after save or rename.

`NotesApp` must keep treating `initialTree` as mount-only state. Do not add an effect that copies a new `initialTree` prop into `folders` / `notes` / `selectedNote` while a note is open.

### Schema: `content_revision`

No new secrets. Existing Turso + encryption env vars stay as in [#14](14-blocknote-turso-editor.md). When `TURSO_DATABASE_URL` is set, keep fail-fast if the active `NOTES_ENCRYPTION_KEY_V*` is missing.

Add migration `003_content_revision` in `src/lib/notes/migrate.ts` (same boot path as `pnpm notes:migrate`):

```sql
ALTER TABLE notes ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 0;
```

Use `addColumnIfMissing`. Record `003_content_revision` in `schema_migrations`, matching the `002_tree_phase_*` runner. Existing rows start at `0`. Each successful `saveNoteForUser` sets `content_revision = content_revision + 1` in the same `UPDATE` as ciphertext / `updated_at`.

Optimistic concurrency:

- Client sends `baseRevision` equal to the last `contentRevision` it loaded, created, saved, or refreshed from `STALE_REVISION` for that note.
- Server writes only when `notes.content_revision = baseRevision` (and `id` + `user_github_id` match).
- If the row exists but the revision differs, return `STALE_REVISION` with the current `contentRevision` and do not encrypt/write.
- If the row is missing, keep today’s null/not-found behavior and do not insert.

`resetNotesDatabase()` does not need a new table; the column lives on `notes`. Delete order stays `note_images` → `notes` → `folders`. Clear the fail-next-save flag in the same reset path that already clears fail-next-mutation.

Operator: local and e2e already run `pnpm notes:migrate` before `pnpm dev` in Playwright `webServer`. Production/preview must run the same migrate (or boot migrate) before serving traffic that saves notes. No `.env.example` change.

### Note switching and delete

`notes-app.tsx` selection effect already uses a `cancelled` flag. Keep that, and also:

- Set `activeNoteIdRef` before starting `getNote`.
- Ignore `getNote` results whose id is not `activeNoteIdRef`.
- Flush the previous editor before `selectedNote` is replaced. If flush fails, stash the previous id’s unsaved snapshot in a `Map` keyed by `noteId` and restore it if the user returns to that note in the same page session. Apply that snapshot only to the same id.
- On confirm delete of the current note: mark that id deleted, drop pending snapshots for it, ignore in-flight save responses for it, and do not let a late `saveNote` recreate the row.

### Files likely to change

- `src/components/notes/block-note-editor-inner.tsx`
- `src/components/notes/note-editor-pane.tsx`
- `src/components/notes/notes-app.tsx`
- `src/app/notes/actions.ts`
- `src/lib/notes/notes-service.ts`
- `src/lib/notes/types.ts`
- `src/lib/notes/migrate.ts`
- `src/lib/notes/e2e-hooks.ts`
- `src/app/api/test/notes/fail-next-save/route.ts` (new, same guard as fail-next-mutation)
- `src/app/api/test/notes/reset/route.ts` (clear the new flag)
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

Debounce is 650 ms, so **Saved** should appear well inside 10 s on the local e2e server. Reload, switch notes, or assert Turso persistence only after **Saved**, except in T44-unload.

If a scenario must type without waiting for save (rapid-typing / no-per-keystroke), assert editor text **during** typing and only then wait for **Saved**.

After **Add note**, wait until the editor is visible and `note-save-status` is not `Saving...` before arming fail-next-save or starting a network counter. Mount must not consume a save.

### Network counting

Every Server Action POSTs to `/list`. Start the counter **after** the editor is mounted and idle. Identify **save** POSTs by the `Next-Action` header (map the action id to `saveNote` if needed) or by an equivalent save-only signal. Do not treat every `/list` POST as a save.

During a rapid `keyboard.type` burst with no pause longer than 650 ms, the save action count must stay **0**. After idle + **Saved**, the count may be ≥ 1. A successful autosave must not call `listTree` or `getNote`.

Implementation may expose `data-save-count` on the editor chrome for a stable assertion; T44-net still identifies save POSTs, not all `/list` traffic.

### Fail hooks

- Keep `POST /api/test/notes/fail-next-mutation` for tree mutations (R9).
- Add `POST /api/test/notes/fail-next-save`, guarded like the existing test routes (`E2E_AUTH_SECRET`, non-production). T44-fail arms this route, not fail-next-mutation.
- `/api/test/*` stays public at the proxy only when `E2E_AUTH_SECRET` is set; handlers still 401 without the secret.

### Scenarios

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| T44-type | Rapid rich typing | Add note; wait editor idle; type a heading line, blank line, paragraph with emoji `📝`, another paragraph, a code block whose **body** is a unique string, and a following paragraph, with `delay: 0` | Visible heading text, emoji paragraph, code-block body, and following paragraph are all present; no missing line. Do **not** require raw ` ``` ` fence markers after BlockNote input rules. Then **Saved**; reload shows the same visible lines |
| T44-net | No per-keystroke save | Mount editor and wait idle; start save-POST counter; type 40+ chars with `delay: 20`; assert during typing | Zero **save** POSTs until idle; after **Saved**, at least one save; editor text complete |
| T44-switch | A → B isolation | Two notes with distinct bodies; edit A without waiting for save; immediately open B; wait **Saved** on B; reopen A | B never shows A’s unique string; A still has its unsaved-then-flushed string |
| T44-rename | Rename during edit | Type unique body text; rename the note in the sidebar; keep/return focus to editor | Body text unchanged; editor still visible; document not reset |
| T44-fail | Forced save failure | Wait editor idle; arm `POST /api/test/notes/fail-next-save`; type; wait for error | Local text remains; **Retry** visible; after retry, **Saved** and reload keeps text |
| T44-remount | Save does not remount | Stamp `.bn-editor` with a JS expando or `data-t44-mount`; type; wait **Saved** | Same DOM node / stamp still present |
| T44-blur | Flush on blur | Type; click sidebar chrome that is not a note row (or Tab out); wait **Saved** without an extra long idle | Persistence without requiring a second debounce cycle |
| T44-unload | Dirty reload | Type a unique string; do **not** wait for **Saved**; `page.reload()` with a `dialog` listener | A `beforeunload` dialog is accepted and/or the unique string is visible after reload |
| R6 / T3 | Existing persistence | Keep current reload assertions | Still pass with the new **Saved** wait |
| R9 | Failed rename | Keep arming fail-next-mutation after the editor is idle | Rename rolls back; mount/hydration did not consume the flag |

**Unit / API tests** (`pnpm test`), not Playwright:

- `saveNoteForUser` increments `content_revision` and rejects mismatched `baseRevision` without changing ciphertext; `STALE_REVISION` returns the current revision.
- `createNoteForUser` / `getNoteForUser` expose `contentRevision` (`0` on create).
- Autosave controller: overlapping saves keep one in flight; a successful save advances `baseRevision` even when `clientRevision` is stale; pending snapshot uses the new `baseRevision`; `STALE_REVISION` refreshes `baseRevision` without applying body fields; hydration does not enqueue a save; deleted ids ignore late saves.
- Title/snippet derivation unchanged.

**What not to e2e:** Turso TLS, `keepalive` unload reliability in every browser beyond T44-unload, multi-tab CRDT, encryption rotation.

`e2e/factory-board.spec.ts` “home page still renders at `/list`” should keep passing without selector changes if **Add note** stays.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
