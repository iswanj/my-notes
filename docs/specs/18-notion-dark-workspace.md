# Spec: feat(ui): build Notion-style dark workspace with header, folder tree sidebar, and editor pane

- Issue: #18
- Author: Lead engineer agent
- Status: draft

## Goal

On `/list`, replace the flat notes list with a **dark Notion-like three-region workspace**: a shared header, a collapsible **folder/note tree** sidebar (inline rename, branch-scoped `untitled` defaults), and a right-hand **editor pane** that hosts the existing BlockNote surface. Signed-in users organize and edit notes without leaving the screen. Existing note CRUD, autosave, delete, and migration flows from specs #14 and #16 continue to work within the new shell.

## Scope

In scope:

- **Header components** under `src/components/` (e.g. `app-header.tsx` or `notes/workspace-header.tsx`):
  - Cohesive **dark** chrome (`zinc-950` / `zinc-900`, high-contrast text).
  - **App name aligned on the right** of the header bar (per issue; left side may hold a mobile sidebar toggle).
  - Working link to **Factory Dashboard** at `/factory` (visible text or icon+label; icon `Factory` from `lucide-react` acceptable).
  - **Logout** control (reuse `signOutAction` from `src/app/auth/actions.ts`; label **Sign out** or icon `LogOut` with `aria-label`).
- **Sidebar tree** (`src/components/notes/notes-sidebar.tsx`, `tree-node-row.tsx`, or equivalent):
  - Nested **folders** and **notes** in one tree (expand/collapse via `ChevronRight` / `ChevronDown`).
  - Top toolbar: two distinct icon buttons — **Add folder** (`FolderPlus`) and **Add note** (`FilePlus2`) — each with `aria-label`.
  - Per-row **rename**: right-aligned **Edit** (`Pencil`) toggles inline `<input>`; **Enter** commits, **Escape** cancels, **blur** commits when value changed (or cancel when unchanged/invalid per implementation); edit control must **`stopPropagation`** so note rows are not selected when renaming.
  - **`getNextUntitledName(siblings, base = "untitled")`** in shared lib (e.g. `src/lib/notes/untitled-name.ts`) with unit tests: case-insensitive collision across sibling **folder and note display names** in the same parent branch; yields `untitled`, `untitled 1`, `untitled 2`, …
  - Add folder/note at **root** when no folder selected; when a folder row is selected/focused, new items are created **under that folder** (document selection rules in implementation).
- **Editor pane** (`note-editor-pane.tsx`):
  - **Loading** (note detail fetch), **empty / no selection**, and **active note** (existing `BlockNoteEditor` + delete dialog wiring).
  - Preserve `data-testid="note-editor"` on the editor region for Playwright.
- **Workspace composition**: Refactor `NotesApp` to compose header, sidebar, and editor pane; remove duplicated inline header/list markup.
- **Responsive**: Below `md`, sidebar in a **drawer** (overlay or push) toggled from header; desktop keeps stable three-column balance (sidebar fixed width ~280–320px, editor flex-1).
- **Persistence boundary**: Tree expansion, selection, and inline-edit UI state stay in Client Components; **mutations** (create/rename folder, create note in folder, rename note display name, move note optional if needed for tree consistency) go through **Server Actions** (extend `src/app/notes/actions.ts` + `notes-service`) using the same auth allowlist as today.
- **Minimal server model** for folders (required so reload shows the tree; not a re-spec of #14 crypto/images):
  - SQL migration: `folders` table (`id`, `user_github_id`, `parent_id` nullable self-FK, `name`, `sort_order`, `updated_at`); `notes.folder_id` nullable FK to `folders`.
  - List API returns a **tree DTO** (folders + note refs) for the user; existing notes with `folder_id` NULL appear at **root** of the tree.
  - New note from sidebar uses `getNextUntitledName` for initial `title_derived` (`untitled` series) until editor derivation updates title on save (implementer: on first save, `deriveTitleFromMarkdown` may replace default if user typed content; inline rename sets `title_derived` directly).
- Add **`lucide-react`** dependency for icons named in the issue.
- Update **`e2e/notes.spec.ts`** selectors/helpers for the new shell (sidebar **Add note** instead of header **New Note** where applicable) and add scenarios for tree/rename/untitled numbering; keep existing T1–T11 behaviors passing where they still apply.
- **Factory regression**: `/factory` unchanged by this work except shared header patterns if extracted (board must still load).

Out of scope:

- Real-time multi-user cursors, drag-and-drop reorder across tabs, or cross-tab sync.
- Re-architecting Turso connectivity, AES-GCM envelope format, image upload/storage, or new env vars beyond what #14 already documents (issue “Story 2” items).
- Full-text search, tags, trash/archive, or sharing.
- Keyboard-driven tree drag reorder or multi-select.

## Acceptance criteria

1. **Header** — Given an authorized session on `/list`, when the page renders, then a header from `src/components/` shows the **app name on the right**, a **Factory Dashboard** link to `/factory` that navigates successfully, and a **logout** control that clears the session and returns the user to `/` on success.

2. **Sidebar chrome** — Given `/list` loaded, when the user views the sidebar, then **Add folder** and **Add note** icon buttons are visible at the top of the sidebar (not duplicated in the editor pane), each with a unique `aria-label`.

3. **Tree structure** — Given folders and notes exist, when the user expands a folder, then child folders and notes render nested with chevron affordances; collapsing hides descendants without deleting data.

4. **Untitled numbering** — Given a parent branch already contains an item named `untitled` (folder or note, any casing), when the user adds another folder or note in that branch, then the new item’s default name is `untitled 1`; if `untitled` and `untitled 1` exist, the next is `untitled 2`, etc. (verified by unit tests on `getNextUntitledName` and one Playwright case).

5. **Inline rename isolation** — Given a note row in the tree, when the user activates the row’s edit icon, then an inline input is focused and **does not** load the note in the editor until the user clicks the row label/selection target outside rename mode; **Escape** restores the previous name without side effects.

6. **Note selection** — Given multiple notes in the tree, when the user clicks a note (outside rename controls), then that row shows active styling (`aria-current="true"` or equivalent), the editor pane loads BlockNote for that note, and a network round-trip fetches note detail as today.

7. **Editor states** — Given no note selected (empty tree or explicit none), when the editor pane renders, then a clear empty state appears (no BlockNote toolbar); given a slow fetch, **Loading** copy is shown; given fetch failure, a non-destructive error state may appear without wiping the tree.

8. **Accessibility** — Given icon-only controls in the workspace, when inspecting the DOM, then each has an **`aria-label`**; focus rings meet contrast on dark backgrounds (`focus-visible` outlines).

9. **Responsive drawer** — Given viewport width below the `md` breakpoint, when the user toggles the sidebar control, then the tree is reachable and can be closed without losing selection; at `md+`, sidebar and editor are both visible without overlay blocking interaction.

10. **Regression** — Given authenticated Playwright setup (`e2e/auth.setup.ts`, test auth route), when running updated `e2e/notes.spec.ts`, then create, autosave, persistence across reload, delete confirm/cancel, multi-note selection, rich blocks, and migration dialog scenarios still pass with updated locators.

11. **Auth regression** — Given no session, when calling new tree Server Actions, then they fail closed like existing note actions.

## UI notes

### Visual theme

- Workspace **defaults to dark** Notion-like chrome: page background `zinc-950`, panes `zinc-900`/`zinc-950`, borders `zinc-800`, primary text `zinc-50`, muted `zinc-400`.
- BlockNote may keep its existing theme tokens; sidebar/header should match the dark shell even if OS prefers light (issue intent). Login `/` unchanged.

### Header layout

| Region | Content |
|--------|---------|
| Left (mobile) | Button to open/close sidebar drawer (`aria-label` e.g. **Open sidebar** / **Close sidebar**) |
| Right cluster | Factory link, logout, then **app title** (rightmost), spacing consistent with `gap-3` |

App title string: **My Notes** (or existing product string used on `/`) — single visible heading in the header.

### Sidebar tree row

| Element | Behavior |
|---------|----------|
| Chevron | Toggles folder expanded state (folders only); notes omit chevron or use spacer for alignment |
| Label button | Folder: expand/select folder context for adds; Note: select note for editor |
| Edit icon | Enters rename mode; `aria-label` **Rename folder** / **Rename note** |

Active note row: background `zinc-800` or similar; `aria-current="true"` on the selectable control.

### Empty states

- **No items**: Sidebar shows short copy (e.g. “No folders or notes yet”) and the two add buttons remain enabled.
- **No selection**: Editor pane copy e.g. “Select a note or create one with **Add note**.”

### Delete & migration

- Keep **Delete** + `DeleteNoteDialog` accessible from the active note editor chrome (not removed by this issue).
- Keep `MigrationDialog` behavior when IndexedDB legacy notes exist.

## Implementation notes

### Suggested files

| Area | Files |
|------|--------|
| Header | `src/components/notes/workspace-header.tsx` (or `src/components/app-header.tsx`) |
| Sidebar | `src/components/notes/notes-sidebar.tsx`, `src/components/notes/tree-node-row.tsx` |
| Editor shell | `src/components/notes/note-editor-pane.tsx` |
| Naming | `src/lib/notes/untitled-name.ts`, `src/lib/notes/untitled-name.test.ts` |
| Data | `src/lib/notes/migrations/002_folders.sql`, **`src/lib/notes/turso.ts`** (migration runner), extend `notes-service.ts`, `types.ts` (tree types) |
| E2E reset | `resetNotesDatabase()` in `notes-service.ts`, `src/app/api/test/notes/reset/route.ts` (caller unchanged) |
| Actions | `src/app/notes/actions.ts` — `listWorkspaceTree`, `createFolder`, `createNoteInFolder`, `renameFolder`, `renameNoteTitle`, optional `deleteFolder` only if empty |
| Page | `src/app/list/page.tsx` — pass initial tree + notes into `NotesApp` |
| App | `src/components/notes/notes-app.tsx` — orchestrate state, wire callbacks |

### `getNextUntitledName` algorithm

- Normalize sibling names with `trim()` and `toLowerCase()` for comparison.
- Match base exactly or regex `^untitled(?: (\d+))?$` (case-insensitive).
- Return lowest free suffix: none → `untitled`, else smallest positive integer not used.

Server-side create paths must call the same helper with sibling names from the DB for the target parent to avoid UI/server drift.

### State ownership

- Client: `expandedFolderIds`, `selectedFolderId`, `selectedNoteId`, `editingNodeId`, sidebar drawer open.
- Server: folder/note names, hierarchy, note bodies (existing encrypt/save path).

### Autosave / E2E timing

- Keep **~950ms** debounce wait after typing in BlockNote (`waitForAutosave` in `e2e/notes.spec.ts`) unless debounce constant changes in code.
- After inline rename commit, wait for Server Action round-trip: assert updated name in tree with `expect(locator).toHaveText(..., { timeout: 10_000 })` or network idle, not only `waitForTimeout`.

### Existing notes migration path

- Notes created before folders ship: `folder_id` NULL, shown at tree root in stable order (`updated_at` desc within root notes unless `sort_order` added later).

### Turso migration runner (required)

Today `src/lib/notes/turso.ts` runs only `001_initial.sql` by hard-coded path. Shipping `002_folders.sql` without changing the runner leaves dev/e2e databases without `folders` / `notes.folder_id`.

**Requirement:** Update `runMigrations` to apply **all** SQL files under `src/lib/notes/migrations/` in lexicographic order (e.g. `001_initial.sql`, then `002_folders.sql`), splitting each file on `;` and executing non-empty statements—the same pattern as today, iterated per file. `scripts/notes-migrate.ts` (if present) should use the same ordered runner or call `getTursoClient()` so CLI and runtime stay aligned.

### E2E database reset (required)

`resetNotesDatabase()` currently deletes `note_images` then `notes` only. With `notes.folder_id` → `folders`, reset must respect FK order:

1. `DELETE FROM note_images`
2. `DELETE FROM notes`
3. `DELETE FROM folders`

Implement in `resetNotesDatabase()` so `e2e/notes.spec.ts` `beforeEach` and any tree scenarios start from an empty hierarchy. No change to the reset route contract beyond what the helper does.

### Default title casing vs editor derivation

- **Sidebar create** (this issue): new folder/note rows use lowercase **`untitled`** / **`untitled N`** from `getNextUntitledName`, persisted as `folders.name` or `notes.title_derived`.
- **Legacy `createNoteForUser`** today seeds **`Untitled`**; refactor create paths used by the sidebar to use the helper instead. **`deriveTitleFromMarkdown`** on autosave may still update `title_derived` when the user adds a heading or first line (spec #14 behavior); empty editor keeps the sidebar default until content implies a title.

### Editor focus after Add note

Preserve the existing `focusEditorNoteId` pattern in `NotesApp`: after sidebar **Add note**, select the new note, load detail, and focus the BlockNote root on mount so keyboard users can type immediately (same as header **New Note** today).

### Dependencies

- Add `lucide-react` to `package.json`; tree-shake per-icon imports.

## Test notes

### Unit

- `getNextUntitledName`: empty siblings → `untitled`; `untitled` → `untitled 1`; mixed case `Untitled` + `UNTITLED 1` → `untitled 2`; folders and notes in one sibling list.

### Playwright (`e2e/notes.spec.ts`)

| ID | Scenario | Steps | Assert |
|----|----------|-------|--------|
| T1 (update) | Empty load | `goto /list` | Sidebar visible; empty copy; **Add note** in sidebar; no editor blocks |
| T2 (update) | Create note | **Add note** in sidebar | Editor loads; type heading; tree row shows title. **Do not** require snippet/preview text under `aside` if tree rows are title-only (drop or move body assertion to editor pane only). |
| T3–T4, T6–T9 | Regression | Update locators from `banner` **New Note** to sidebar **Add note** | Same assertions as current spec #14 table |
| T18a | Add folder default | **Add folder** at root twice | Names `untitled` then `untitled 1` |
| T18b | Sibling collision | Rename folder to `untitled`, add note in same folder | Note defaults to `untitled 1` |
| T18c | Inline rename | Edit icon on note, rename, Enter | New name in tree; click row loads editor |
| T18d | Edit icon no select | Click edit icon only | Editor does not switch to that note’s content until row selected |
| T18e | Factory link | Click Factory link in header | URL `/factory`, **Task board** visible |
| T18f | Mobile drawer | Viewport `375px` | Toggle sidebar; add note still works |

Auth: continue using `storageState` from `e2e/auth.setup.ts` and `POST /api/test/auth` (no GitHub OAuth in tests). Reset DB via `POST /api/test/notes/reset` in `beforeEach` (must clear folders per **E2E database reset** above).

### Playwright (`e2e/factory-board.spec.ts`)

Update **`home page still renders at /list`** (and any other `/list` chrome assertions in this file):

| Before | After |
|--------|--------|
| `heading` **Notes** | App title in header (e.g. **My Notes** — match implementation) |
| Banner button **New Note** | Sidebar control **Add note** (`aria-label` on icon button) |

Keep **Sign out**, factory board, and pipeline tests unchanged. Run the full `e2e/` suite in QA so both files pass.

### Not Playwright

- Allowlist deny and open-redirect: remain covered by unit tests in `src/lib/auth/` per #16.

## Review checklist

- Spec matches issue #18 (header right-aligned title, tree, untitled rules, dark workspace)
- Acceptance criteria are testable (unit + Playwright called out)
- Does not duplicate #14 encryption/image pipelines or #16 auth design
- Regression path for existing note e2e scenarios documented
- Turso migration runner and e2e reset requirements documented for implementers