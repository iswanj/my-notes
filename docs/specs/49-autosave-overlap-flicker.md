# Spec: bug: typed text flickers, disappears, and snaps back during debounced autosave

- Issue: #49
- Author: Lead engineer agent
- Status: draft

## Goal

Keep BlockNote uncontrolled and visually stable on `/list` when the user pauses long enough for debounced autosave to start, then immediately keeps typing. In-flight saves must not remount the editor, re-hydrate stale content, steal the caret, or start a save storm. Overlapping edits persist as one latest snapshot after idle (or on blur / hide / note switch), and an older payload never replaces newer local text.

## Relationship to #44

[#44](44-note-typing-autosave.md) already landed local-first autosave on `main`:

- Debounce `SAVE_DEBOUNCE_MS = 650`
- `NoteAutosaveController` with one in-flight save, `clientRevision` / `baseRevision`, and `STALE_REVISION`
- `saveNote` returns metadata only and does **not** call `revalidatePath("/list")`
- Editor `key` and `useCreateBlockNote` deps scoped to `noteId`
- Save status UI (`Unsaved changes` / `Saving...` / `Saved` / `Retry`)
- Flush on blur, note switch, `visibilitychange` (`hidden`), `pagehide`, and best-effort unload

This issue owns the **remaining overlap bug** after that work. Keep #44’s layout, revision contract, encryption, and status chrome. Change the save-queue policy and any remaining editor sync path that still lets an in-flight save disturb live typing.

Verified on current `main` while reproducing the issue steps:

- `saveNote` responses are small `text/x-component` action results (~300 bytes). They do **not** include a `/list` RSC HTML refresh or `initialTree`.
- `BlockNoteEditor` already uses `key={note.id}`. `useCreateBlockNote` deps are `[note.id, uploadFile]`.
- Post-save `getNote` / `replaceBlocks` from the save response is already gone.
- Headless sampling did **not** always catch a full text rollback, but it **did** catch a save storm: after the first debounced save started, continued typing produced **7** `saveNote` POSTs in ~200 ms, with each payload growing by about one character. `data-save-count` climbed in lockstep. Status flipped `Saving...` → `Unsaved changes` while the user was still typing.

## Current defect (must fix)

`NoteAutosaveController.enqueue` treats any `clientRevision` bump during flight as a reason to **immediately** serialize and save again when the in-flight request resolves:

```ts
const typedDuringFlight =
  pending !== null || record.clientRevision > snapshot.clientRevision;
if (typedDuringFlight) {
  // serialize live editor and enqueue immediately
}
```

Local Turso saves often finish faster than the gap between keystrokes. The sequence becomes:

1. User pauses; debounce fires; save N starts (`Saving...`).
2. User types another character; `clientRevision` advances; debounce timer restarts.
3. Save N finishes in tens of milliseconds.
4. Controller immediately starts save N+1 with the live document, even though the 650 ms idle window is still open.
5. Repeat for later keystrokes whenever save RTT is shorter than typing cadence.

That violates debounce, floods Server Actions (Next.js dispatches them sequentially on the client), re-renders editor chrome and sidebar snippet/`updatedAt` on every completion, and matches the issue report: flicker / disappear / snap-back risk around save start and resolve. A slower network widens the same window: the user types while `Saving...` is showing, then the completion path writes again without waiting for idle.

`onSaveStart` also lifts `saveCount` into `NotesApp` state, so every save re-renders the editor wrapper. That re-render must stay harmless, but the storm multiplies it.

## Scope

In scope:

- Keep the live BlockNote document as the only source of truth while the same `noteId` is mounted.
- After an in-flight save succeeds, **do not** start another save solely because the user typed during the request.
- If the user typed during flight and no flush was requested, set status **Unsaved changes**, leave the debounce timer in charge, and persist only after idle, blur, hide, note switch, **Retry**, or unload.
- If a flush **was** requested during flight (debounce already fired, blur, hide, note switch, **Retry**), keep the latest pending snapshot and write it immediately after the in-flight save finishes, still one request at a time, using the updated `baseRevision`.
- Preserve #44 invariants: no `revalidatePath` / `router.refresh()` on background autosave; no post-save `getNote` into the editor; no `replaceBlocks` from server props for the mounted `noteId`; `key` and `useCreateBlockNote` deps stay `noteId`-scoped.
- Keep save status local to the editor chrome. Status and `data-save-count` updates must not remount `BlockNoteView` or recreate the editor instance.
- Hide-tab / navigate-away must flush the **latest** dirty snapshot without racing a second write at the same `baseRevision`.
- Update unit tests whose current expectation is “revision bump during flight immediately saves again”.
- Add Playwright coverage for the pause → save starts → keep typing overlap, including a delayed save so the in-flight window is reliable.

Out of scope:

- Replacing BlockNote, changing debounce outside 500–1500 ms, or adding a manual Save button.
- Multi-tab CRDT, durable offline queues, encryption changes, image upload, Auth.js, factory board.
- Re-implementing #44’s revision column, fail-next-save hook, or status labels except as needed to keep them correct.
- New secrets or env vars.

## Acceptance criteria

1. **No flicker across overlapping save cycles** — Given an existing note open in BlockNote, when the user types a sentence, pauses until `note-save-status` is `Saving...`, then immediately types a unique suffix before that request finishes, then the editor text never loses the suffix or earlier sentence, the caret stays at the end of the typed text, focus stays in `.bn-editor`, and the same `.bn-editor` DOM node remains mounted.

2. **Debounce still batches while a save is in flight** — Given that overlap, when Playwright counts `saveNote` POSTs (`clientRevision` + `baseRevision` in the action body) from the first `Saving...` until typing stops, then the count does **not** rise once per character. At most the already in-flight save runs during the burst. After idle, one follow-up save may persist the latest snapshot, then status becomes `Saved`.

3. **Latest snapshot wins** — Given two overlapping saves for the same note, when an older payload is in flight and the user has typed newer text, then Turso ends with the newest document after idle/flush. An older completion must not call `replaceBlocks`, reset `initialContent`, or write stale Markdown/blocks into the live editor. `baseRevision` still advances on every successful write.

4. **Queued flush during flight** — Given a save in flight, when debounce fires again or the editor blurs, then the controller stores the latest snapshot as pending and does not start a second concurrent write. When the in-flight save succeeds, that pending snapshot is saved with the new `baseRevision`.

5. **Hide / navigate away** — Given dirty edits, including the case where a save is still in flight and newer text was typed after that save started, when the tab becomes `hidden` or the user reloads, then the latest local snapshot is flushed (keepalive `/api/notes/save` and/or controller flush) without data loss, and a completed **Saved** state still reloads the persisted text. Unload must not start two writes with the same `baseRevision`.

6. **Regression** — Existing Playwright notes coverage, including T44-type/net/switch/rename/fail/remount/blur/unload, still passes. Failed save + **Retry** still keeps local text. Auth for `saveNote` is unchanged.

## UI notes

Pages: `/list` only.

- Keep BlockNote client-only: existing `dynamic(..., { ssr: false })` wrapper in `block-note-editor.tsx`.
- Keep `data-testid="note-editor"` on the editor `<section>` and `data-testid="note-save-status"` on the status text node.
- Keep `data-save-count` on the editor section for overlap assertions.
- Status may change `Saving...` → `Unsaved changes` when a save completes and newer local edits exist. That label change must not move focus, remount the editor, or rewrite document text.
- **Add note** still creates the Turso row **before** the editor mounts, then focuses `[data-testid="note-editor"] .bn-editor`.
- Empty / loading / no-selection pane states stay as they are.
- Do not add a second save-error banner. **Retry** remains the existing error action.

## Implementation notes

Read `node_modules/next/dist/docs/` before changing Server Actions. An action that does not call `revalidatePath`, `refresh`, cookie mutation, or `redirect` returns only its value. Keep `saveNote` on that path.

### Save-queue policy

File: `src/lib/notes/note-autosave.ts`.

Keep one in-flight save per note. Change completion handling:

1. On success, always store returned `contentRevision` as `baseRevision` and patch sidebar metadata. Never write response bodies into BlockNote.
2. If `pending` is set, immediately enqueue that latest pending snapshot with the updated `baseRevision`. Pending means a flush was requested during flight.
3. If `pending` is empty and `clientRevision` is newer than the saved snapshot, **do not** serialize-and-save immediately. Mark dirty and, when this note is active, set status to **Unsaved changes** (`dirty`). Do not leave status on `Saving...`. This must happen even if a later serialize would return null. Rely on the existing debounce timer (restarted by `onUserChange`) or a later explicit flush.
4. If the saved `clientRevision` is still current, set **Saved**.
5. Failure / `STALE_REVISION` behavior stays as in #44: keep local text, refresh `baseRevision` from the error payload when present, show **Retry**, do not rehydrate the editor.

`onUserChange` during flight still increments `clientRevision`, sets dirty, and restarts the 650 ms timer. It must not call `saveNote` directly.

If the debounce timer fires during flight, `flush` already stores `pending` and returns. After the in-flight save, step 2 writes that snapshot. That is the only automatic immediate follow-up.

Blur, note switch, **Add note**, **Retry**, `visibilitychange` → `hidden`, and `pagehide` still flush. If a save is already in flight, `flush` / `enqueue` records the latest serialize result as `pending` and returns immediately. That must not start a parallel `saveNote`.

Await rules:

- **Blur** and **Retry**: recording `pending` is enough. The in-flight completion writes that snapshot.
- **Hide / `pagehide` / unload**: recording `pending` is enough for the controller, but the latest snapshot must still be written after the in-flight save finishes. Do not start a second keepalive write at the same `baseRevision`. The UI does not need to block on that queued write.
- **Note switch** and **Add note**: recording `pending` is **not** enough. Await the previous note’s in-flight save and any pending follow-up (`waitForIdle` or equivalent) before mounting the next editor, so a late write cannot race the next note’s load.

### Editor ownership

Files: `src/components/notes/block-note-editor-inner.tsx`, `block-note-editor.tsx`, `note-editor-pane.tsx`, `notes-app.tsx`.

- Keep `key={note.id}` on `BlockNoteEditor`.
- Keep `useCreateBlockNote(..., [note.id, uploadFile])`. Do not add `note`, `blocksJson`, `updatedAt`, save status, or `saveCount` to that list.
- Parse `blocksJson` / Markdown only on mount for that id, plus the existing same-session stash restore when returning to a note whose flush failed.
- After mount, do not `replaceBlocks` from save results or refreshed `selectedNote` props.
- `saveStatus` / `saveCount` may re-render the wrapper. They must not change `key`, recreate the editor, or reset selection.
- Prefer keeping `data-save-count` without forcing a `NotesApp` re-render on every save if that can be done without losing the Playwright hook. If `saveCount` stays in React state, the editor instance must still survive those renders.
- Selection/`getNote` loading must not flip the pane to **Loading notes…** for the already mounted `noteId` when a save completes.

### Hide / unload

File: `src/components/notes/notes-app.tsx`.

Keep a single unload write path. If the controller already has a save in flight, do not start a keepalive POST with the same `baseRevision`. Instead, record that a hide/unload flush is needed and send the **latest** snapshot after the in-flight save finishes, or keepalive the latest snapshot only when nothing is in flight. `acknowledgeExternalSave` still advances `baseRevision` and must not rehydrate the editor.

### Files likely to change

- `src/lib/notes/note-autosave.ts`
- `src/lib/notes/note-autosave.test.ts`
- `src/components/notes/notes-app.tsx`
- `src/components/notes/block-note-editor-inner.tsx` only if a remaining remount/re-hydrate path is found
- `e2e/notes.spec.ts`

No migration. No `.env.example` change.

## Test notes

QA runner: Playwright (`project.qaRunner: playwright`). Shared `file:` DB: keep `workers: 1` and `fullyParallel: false`.

Auth: existing `e2e/auth.setup.ts` and `POST /api/test/auth`. Reset: existing `POST /api/test/notes/reset`.

### Autosave waits (flake avoidance)

Keep the #44 status wait:

1. After typing that should persist, keep the editor focused unless the scenario is blur/hide.
2. `await expect(page.getByTestId("note-save-status")).toHaveText("Saved", { timeout: 10_000 })`.
3. Reload or assert Turso persistence only after **Saved**, except unload/hide cases.

Debounce is 650 ms. For overlap tests, delay save POSTs first, wait until status is `Saving...` after the first pause (`timeout: 10_000`), then type the suffix immediately. Do **not** wait for **Saved** before the suffix. After the suffix, assert editor text **during** typing, then wait for **Saved**.

Local Turso saves often finish in tens of milliseconds. Without a delay, `toHaveText("Saving...")` can observe the status after the first save has already completed, and the overlap/hide scenarios can pass on the current bug. **T49-overlap, T49-net, T49-delay, and T49-hide must all delay `saveNote`.** Intercept `POST` `/list` requests whose body contains both `clientRevision` and `baseRevision`, and continue them after ~1000–1500 ms. Do not delay `createNote` / `getNote` / tree actions. A dedicated delay hook is optional; route delay is enough if the matcher stays save-only.

When the suffix is typed or the tab is hidden, assert the first save is still in flight: `note-save-status` is still `Saving...`, **or** the delayed save route has not yet been continued. If that assertion fails, the scenario did not cover overlap.

T49-net suffix typing must use `delay: 0` and must finish in less than `SAVE_DEBOUNCE_MS` (650 ms). A slow suffix can let the debounce timer fire during the delayed flight, store `pending`, and start the follow-up write before typing ends.

Count saves the same way as T44-net: start the counter after the editor is idle; identify save POSTs by `clientRevision` + `baseRevision`, not by every `/list` action.

### Scenarios

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| T49-overlap | Type during in-flight save | Delay save POSTs ~1200 ms. Create/open a note; wait idle; stamp `.bn-editor` with `data-t49-mount`; type a unique first sentence; wait until status is `Saving...`; assert the delayed save is still pending; immediately type a unique suffix; poll editor text while typing | First save still in flight when the suffix starts. Suffix and first sentence stay visible on every poll. Caret stays at the end of the typed text. Focus stays in `.bn-editor`. Mount stamp survives. Text never shrinks or drops the suffix |
| T49-net | No save storm during overlap | Same overlap with save POSTs delayed ~1200 ms. Type the suffix with `delay: 0` and finish before 650 ms. Count save POSTs from first `Saving...` until suffix typing ends | First save still in flight when the suffix starts. Save POST count stays 1 during the typing burst. After idle + **Saved**, at most one follow-up save. Reload shows first sentence + suffix |
| T49-delay | Slow save does not clobber | Delay save POSTs ~1200 ms; wait `Saving...`; assert the delayed save is still pending; type suffix; keep polling until the delayed response returns and the follow-up save completes | No remount, no text rollback, caret stays at the end of the typed text, final **Saved** document is the latest local text |
| T49-hide | Hide flushes latest edits | Delay save POSTs ~1200 ms. Type first sentence; wait `Saving...`; assert the delayed save is still pending; type suffix; hide the tab (`visibilitychange` / `document.visibilityState = "hidden"` or equivalent) while that save is still in flight; restore visible; wait **Saved**; reload | Hide happens during the in-flight save. Reloaded editor contains the first sentence and the suffix |
| T49-queue | Flush during flight writes latest once | Unit or e2e: start save; type; blur or let debounce fire during flight | Only one save in flight; after completion the pending latest snapshot is written with the advanced `baseRevision` |
| T44-* | Existing autosave suite | Keep current T44 and notes tests | Still pass with the new queue policy |

**Unit tests** (`pnpm test`), not Playwright:

- `onUserChange` during an in-flight save does **not** start a second save when the first save resolves, unless `flush` ran during flight.
- After that completion, status leaves `saving` and becomes `dirty` (`Unsaved changes`), `baseRevision` advanced, and a later timer/`flush` writes the latest serialize result with the new `baseRevision`. This still holds if serialize is unavailable.
- `flush` during flight still queues one pending snapshot; completion writes it immediately.
- Existing revision tests that currently expect an automatic second save after a bare `onUserChange` during flight must advance timers or call `flush` instead of assuming an immediate follow-up. `waitForIdle` must not hang: dirty-but-not-in-flight is idle for waiters, or the test flushes explicitly.
- Hydration still does not enqueue a save. Deleted ids still ignore late saves. `STALE_REVISION` still refreshes `baseRevision` without applying body fields.

**What not to e2e:** Turso TLS, multi-tab CRDT, encryption rotation, visual screenshot diffs of every keystroke. T49-overlap must still poll live editor text, not only the final string.

`e2e/factory-board.spec.ts` should keep passing if `/list` chrome is unchanged.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
