# Spec: feat(ui): build Notion-style dark workspace with header, folder tree sidebar, and editor pane

- Issue: #18
- Author: Lead engineer agent
- Status: draft

## Goal

On `/list`, replace the flat notes list with a **dark Notion-like three-region workspace**: a shared header, a collapsible **folder/note tree** sidebar (inline rename, branch-scoped `untitled` defaults), and a right-hand **editor pane** that hosts the existing BlockNote surface. Signed-in users organize and edit notes without leaving the screen. Existing note autosave, delete, BlockNote behavior, and migration flows from specs [#14](14-blocknote-turso-editor.md) and [#16](16-github-oauth-gate.md) remain intact inside the new shell.

## Relationship to #19

Issue [#19](https://github.com/iswanj/my-notes/issues/19) owns **Turso schema**, **Server Actions** (`listTree`, folder CRUD, `createNote({ folderId })`, rename persistence, race-safe `untitled`, migration `002_tree.sql`, and **E2E reset** extensions for `folders`. This spec (#18) owns **components, layout, client interaction, and Playwright locator updates**. UI must call the #19 action contracts (see [#19 spec](19-api-tree-turso-crud.md) UI table); do not duplicate SQL or encryption design here.

Until #19 lands, implementers may temporarily map existing `listNotes` / `createNote` into a **root-only** tree for layout work; full acceptance of criteria involving folders, rename after reload, and branch-scoped server naming requires #19 wired on `/list`.

## Scope

In scope:

- **Header components** under `src/components/` (e.g. `src/components/notes/workspace-header.tsx`):
  - Cohesive **dark** chrome (`zinc-950` / `zinc-900`, high-contrast text).
  - **App name aligned on the right** of the header bar (per issue; left side may hold a mobile sidebar toggle).
  - Working link to **Factory Dashboard** at `/factory` (visible text or icon+label; `Factory` from `lucide-react` acceptable).
  - **Logout** control (reuse `signOutAction` from `src/app/auth/actions.ts`; label **Sign out** and/or icon `LogOut` with `aria-label`).
- **Sidebar tree** (`src/components/notes/notes-sidebar.tsx`, `tree-node-row.tsx`, or equivalent):
  - Nested **folders** and **notes** in one tree (expand/collapse via `ChevronRight` / `ChevronDown`).
  - Top toolbar: two distinct icon buttons — **Add folder** (`FolderPlus`) and **Add note** (`FilePlus2`) — each with `aria-label`.
  - Per-row **rename**: right-aligned **Edit** (`Pencil`) toggles inline `<input>`; **Enter** commits, **Escape** cancels, **blur** commits when value changed (or cancel when unchanged/empty — pick one rule and apply consistently); edit control must **`stopPropagation`** so note rows are not selected when renaming.
  - Call #19 `renameFolder` / `renameNote` on commit (optimistic UI with rollback per #19).
  - **`getNextUntitledName(siblings, base = "untitled")`** in shared lib (e.g. `src/lib/notes/untitled-name.ts`) with unit tests: case-insensitive collision across sibling **folder and note display names** in the same parent branch; yields `untitled`, `untitled 1`, `untitled 2`, … (exported for #19 server reuse).
  - Add folder/note at **root** when no folder is selected; when a **folder row** is selected or focused as the add target, new items are created **under that folder** (document selection rules in `NotesApp`).
- **Editor pane** (`note-editor-pane.tsx`):
  - **Loading** (note detail fetch), **empty / no selection**, and **active note** (existing `BlockNoteEditor` + delete dialog wiring).
  - Preserve `data-testid="note-editor"` on the editor region for Playwright.
- **Workspace composition**: Refactor `NotesApp` to compose header, sidebar, and editor pane; remove duplicated inline header / flat `NotesList` markup.
- **Responsive**: Below `md`, sidebar in a **drawer** (overlay or push) toggled from header; desktop keeps stable three-column balance (sidebar fixed width ~280–320px, editor flex-1).
- **State boundary**: Tree expansion, selection, inline-edit mode, and drawer open state stay in Client Components; **mutations** delegate to #19 Server Actions via thin wrappers in `src/app/notes/actions.ts`.
- Add **`lucide-react`** dependency for icons named in the issue.
- Update **`e2e/notes.spec.ts`** and **`e2e/factory-board.spec.ts`** selectors/helpers for the new shell (sidebar **Add note** instead of header **New Note**); add scenarios T18a–f for tree/rename/untitled UI.
- **Factory regression**: `/factory` board page unchanged; shared header is fine if it only appears on `/list`.

Out of scope:

- Real-time multi-user cursors, drag-and-drop reorder, or cross-tab sync.
- Turso migrations, folder tables, new encryption fields, image upload routes, or env vars (see issue “Story 2” / [#19](19-api-tree-turso-crud.md)).
- Full-text search, tags, trash/archive, or sharing.
- Keyboard-driven tree drag reorder or multi-select.

## Acceptance criteria

1. **Header** — Given an authorized session on `/list`, when the page renders, then a header from `src/components/` shows the **app name on the right**, a **Factory Dashboard** link to `/factory` that navigates successfully, and a **logout** control that clears the session and returns the user to `/` on success.

2. **Sidebar chrome** — Given `/list` loaded, when the user views the sidebar, then **Add folder** and **Add note** icon buttons are visible at the top of the sidebar (not duplicated as primary create actions in the editor pane), each with a unique `aria-label`.

3. **Tree structure** — Given folders and notes returned from `listTree` (#19), when the user expands a folder, then child folders and notes render nested with chevron affordances; collapsing hides descendants without deleting data.

4. **Untitled numbering** — Given a parent branch already contains an item named `untitled` (folder or note, any casing), when the user adds another folder or note in that branch (via #19 create actions), then the new item’s default name is `untitled 1`; if `untitled` and `untitled 1` exist, the next is `untitled 2`, etc. (**Unit tests** on `getNextUntitledName` are required; **Playwright** T18a–b cover visible tree labels after create.)

5. **Inline rename isolation** — Given a note row in the tree, when the user activates the row’s edit icon, then an inline input is focused and **does not** load the note in the editor until the user clicks the row label/selection target outside rename mode; **Escape** restores the previous name without persisting; **Enter** commits via rename actions when #19 is wired.

6. **Note selection** — Given multiple notes in the tree, when the user clicks a note (outside rename controls), then that row shows active styling (`aria-current="true"` or equivalent), the editor pane loads BlockNote for that note, and `getNote` runs as today.

7. **Editor states** — Given no note selected (empty tree or explicit none), when the editor pane renders, then a clear empty state appears (no BlockNote toolbar); given a slow fetch, **Loading** copy is shown; given fetch failure, a non-destructive error state may appear without wiping the tree.

8. **Accessibility** — Given icon-only controls in the workspace, when inspecting the DOM, then each has an **`aria-label`**; focus rings meet contrast on dark backgrounds (`focus-visible` outlines).

9. **Responsive drawer** — Given viewport width below the `md` breakpoint, when the user toggles the sidebar control, then the tree is reachable and can be closed without losing selection; at `md+`, sidebar and editor are both visible without overlay blocking interaction.

10. **Regression** — Given authenticated Playwright setup (`e2e/auth.setup.ts`, test auth route), when running updated `e2e/notes.spec.ts`, then create, autosave, persistence across reload, delete confirm/cancel, multi-note selection, rich blocks, migration dialog, and T26 BlockNote fixes still pass with updated locators.

11. **Auth regression** — Covered by #19 for new Server Actions; #18 must not expose tree mutations outside existing auth-gated action entry points.

## UI notes

### Visual theme

- Workspace **defaults to dark** Notion-like chrome: page background `zinc-950`, panes `zinc-900`/`zinc-950`, borders `zinc-800`, primary text `zinc-50`, muted `zinc-400`.
- BlockNote keeps theme behavior from [#26](26-notes-blocknote-ui-fixes.md) (`prefers-color-scheme`); sidebar/header should match the dark shell even if OS prefers light (issue intent). Login `/` unchanged.

### Header layout

| Region | Content |
|--------|---------|
| Left (mobile) | Button to open/close sidebar drawer (`aria-label` e.g. **Open sidebar** / **Close sidebar**) |
| Right cluster | Factory link, logout, then **app title** (rightmost), spacing consistent with `gap-3` |

App title string: **My Notes** (single visible heading in the header).

### Sidebar tree row

| Element | Behavior |
|---------|----------|
| Chevron | Toggles folder expanded state (folders only); notes use spacer for alignment |
| Label button | Folder: select folder context for adds; Note: select note for editor |
| Edit icon | Enters rename mode; `aria-label` **Rename folder** / **Rename note** |

Active note row: background `zinc-800` or similar; `aria-current="true"` on the selectable control.

Tree rows are **title-only** (no body snippet in the tree); preview text stays in the editor pane.

### Empty states

- **No items**: Sidebar shows short copy (e.g. “No folders or notes yet”) and the two add buttons remain enabled.
- **No selection**: Editor pane copy e.g. “Select a note or create one with **Add note**.”

### Delete & migration

- Keep **Delete** + `DeleteNoteDialog` accessible from the active note editor chrome.
- Keep `MigrationDialog` behavior when IndexedDB legacy notes exist.

## Implementation notes

### Suggested files

| Area | Files |
|------|--------|
| Header | `src/components/notes/workspace-header.tsx` |
| Sidebar | `src/components/notes/notes-sidebar.tsx`, `src/components/notes/tree-node-row.tsx` |
| Editor shell | `src/components/notes/note-editor-pane.tsx` |
| Naming | `src/lib/notes/untitled-name.ts`, `src/lib/notes/untitled-name.test.ts` |
| Types | `src/lib/notes/tree-types.ts` — DTOs aligned with #19 `listTree` |
| App | `src/components/notes/notes-app.tsx` — orchestrate tree state, wire #19 callbacks |
| Page | `src/app/list/page.tsx` — load `listTree` / initial props when #19 available |

Do **not** add SQL migrations in this issue; see [#19](19-api-tree-turso-crud.md) for `002_tree.sql`, migration runner changes, and `resetNotesDatabase()` folder deletes.

### `getNextUntitledName` algorithm

- Normalize sibling names with `trim()` and `toLowerCase()` for comparison.
- Match base exactly or regex `^untitled(?: (\d+))?$` (case-insensitive).
- Return lowest free suffix: none → `untitled`, else smallest positive integer not used.

#19 server create paths must use the same helper (or shared module) with sibling names from the DB.

### State ownership

- Client: `expandedFolderIds`, `selectedFolderId`, `selectedNoteId`, `editingNodeId`, sidebar drawer open, optimistic tree patches.
- Server (#19): folder/note names, hierarchy, note bodies (existing encrypt/save path).

### Autosave / E2E timing

- Keep **~950ms** debounce wait after typing in BlockNote (`waitForAutosave` in `e2e/notes.spec.ts`) unless the debounce constant changes in code.
- After inline rename commit, assert updated name in tree with `expect(locator).toHaveText(..., { timeout: 10_000 })` or wait for mutation success, not only `waitForTimeout`.

### Editor focus after Add note

Preserve the existing `focusEditorNoteId` pattern in `NotesApp`: after sidebar **Add note**, select the new note, load detail, and focus the BlockNote root on mount (same as header **New Note** today). Do not defer note row + editor mount with `startTransition` on create in a way that drops focus (#14 / factory-implement skill).

### Default title casing vs editor derivation

- **Sidebar create** (#18 UI + #19 create): new folder/note rows use lowercase **`untitled`** / **`untitled N`** from `getNextUntitledName`.
- **`deriveTitleFromMarkdown`** on autosave may still update `title_derived` / snippet per #14; tree label uses `notes.title` from #19 after rename or create; empty editor keeps sidebar default until content implies a heading.

### Dependencies

- Add `lucide-react` to `package.json`; tree-shake per-icon imports.

## Test notes

### Unit

- `getNextUntitledName`: empty siblings → `untitled`; `untitled` → `untitled 1`; mixed case `Untitled` + `UNTITLED 1` → `untitled 2`; folders and notes in one sibling list.

### Playwright (`e2e/notes.spec.ts`)

| ID | Scenario | Steps | Assert |
|----|----------|-------|--------|
| T1 (update) | Empty load | `goto /list` | Sidebar visible; empty copy; **Add note** in sidebar; no editor blocks |
| T2 (update) | Create note | **Add note** in sidebar | Editor loads; type heading; tree row shows title. **Do not** assert body snippet under `aside` (title-only tree). |
| T3–T4, T6–T11, T26-* | Regression | Locators: sidebar **Add note** (`aria-label`), not banner **New Note** | Same behaviors as current suite |
| T18a | Add folder default | **Add folder** at root twice | Names `untitled` then `untitled 1` |
| T18b | Sibling collision | Rename folder to `untitled`, add note in same folder | Note defaults to `untitled 1` |
| T18c | Inline rename | Edit icon on note, rename, Enter | New name in tree; click row loads editor |
| T18d | Edit icon no select | Click edit icon only | Editor does not switch to that note’s content until row selected |
| T18e | Factory link | Click Factory link in header | URL `/factory`, **Task board** visible |
| T18f | Mobile drawer | Viewport `375px` | Toggle sidebar; add note still works |

Auth: `storageState` from `e2e/auth.setup.ts` and `POST /api/test/auth`. Reset DB via `POST /api/test/notes/reset` in `beforeEach` (must clear folders when #19 schema exists — implemented in #19).

### Playwright (`e2e/factory-board.spec.ts`)

Update **`home page still renders at /list`**:

| Before | After |
|--------|--------|
| `heading` **Notes** | App title in header (e.g. **My Notes**) |
| Banner button **New Note** | Sidebar control **Add note** (`aria-label` on icon button) |

Keep **Sign out**, factory board, and pipeline tests unchanged.

### Not Playwright

- Allowlist deny and open-redirect: remain covered by unit tests in `src/lib/auth/` per #16.
- Turso migration runner ordering and E2E reset FK order: documented in [#19](19-api-tree-turso-crud.md).

## Review checklist

- Spec matches issue #18 (header right-aligned title, tree, untitled rules, dark workspace)
- Acceptance criteria are testable (unit + Playwright called out)
- Clear split from #19 (no SQL in #18)
- Does not duplicate #14 encryption pipelines or #16 auth design
- Regression path for existing note e2e scenarios documented
- `e2e/factory-board.spec.ts` updates included in test plan