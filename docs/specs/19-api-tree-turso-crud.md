# Spec: integrate folder/note tree CRUD, inline rename, and BlockNote persistence with Turso

- Issue: #19
- Author: Lead engineer agent
- Status: draft

## Goal

Wire the **Story 1** folder/note tree UI ([#18](https://github.com/iswanj/my-notes/issues/18)) to **authenticated Server Actions** and **Turso**, so create/rename/select/save flows persist across reloads for allowlisted GitHub users. Reuse the existing BlockNote envelope encryption ([#14](https://github.com/iswanj/my-notes/issues/14)), image upload route, and Auth.js gate ([#16](https://github.com/iswanj/my-notes/issues/16)). Server enforces branch-scoped **`untitled` / `untitled N`** names under concurrency; the client reconciles optimistic tree updates on failure.

## Scope

In scope:

- **Turso schema v2:** `folders` table; extend `notes` with `folder_id` and tree **`title`** (sidebar label distinct from editor-derived fields).
- **Shared naming:** `getNextUntitledName(siblings, base = "untitled")` in `src/lib/notes/untitled.ts` (exported for #18 UI + server).
- **Folders — Server Actions:** `createFolder`, `renameFolder`, `deleteFolder`; optional `moveFolder` (`parent_id` patch) if low effort.
- **Tree + notes — Server Actions:** `listTree` (folders + note metadata for `/list`), `getNote` (existing, unchanged contract), `createNote({ folderId?: string | null })`, `renameNote`, `saveNote` (existing), `deleteNote` (existing).
- **Authorization:** Every action and existing `/api/notes/images/*` calls `requireAuthorizedSession()` + allowlist (same as today). Unauthorized Server Actions redirect; new **route handlers** (if any) return **401**; allowlisted deny **403**.
- **Race-safe untitled:** Create folder/note uses DB uniqueness + retry loop (or single transaction + conflict retry) scoped by `(user, parent branch)` for folders and `(user, folder_id)` for notes.
- **Delete policy:** `deleteFolder` removes the subtree in one transaction; `notes.folder_id` uses **`ON DELETE CASCADE`** so rows are not orphaned at root. **Image/storage cleanup** is not automatic via FK — `deleteFolder` must call the same image/blob cleanup as `deleteNoteForUser` for every note in the subtree (walk note ids before or after folder row deletes).
- **`revalidatePath('/list')`** (or `revalidateTag` if a list cache tag is introduced) after successful mutations.
- **Stale load guard:** Document client pattern (existing `cancelled` flag in `notes-app.tsx`) for rapid note switching; optional server-side note version is out of scope.
- **Optimistic UI contract:** New tree/folder mutations return **`ActionResult<T>`** `{ ok: true, data: T } | { ok: false, code: string, message: string }`; existing `getNote` / `saveNote` / `deleteNote` / `listNotes` keep current throw-or-return shapes until #18 refactors callers.
- **E2E reset:** Extend `POST /api/test/notes/reset` to clear `folders` and reset `notes.folder_id`.
- **Tests:** Unit tests for `untitled` + allowlist deny on new actions; Playwright scenarios for tree CRUD once #18 components exist (or thin test harness).

Out of scope:

- Public share links, CRDT/multi-user merge, Turso Pro+ BYOK.
- Building the sidebar/header components themselves ([#18](https://github.com/iswanj/my-notes/issues/18)).
- Drag-and-drop reorder (`sort_order` column may be added with default `0`; reorder UI not required).
- Changing Auth providers or factory orchestrator tokens.

## Acceptance criteria

1. **Auth on all mutations** — Given no session or a non-allowlisted session, when any new folder/note Server Action runs or `POST /api/notes/images` runs, then Turso is not modified and the caller gets redirect (actions) or **401/403** (HTTP routes).

2. **Branch-scoped untitled (folders)** — Given siblings under the same `parent_id` (including root `NULL`) already include `untitled`, when `createFolder` runs twice concurrently for that branch, then the user ends with `untitled` and `untitled 1` (then `untitled 2`, …); names are compared **case-insensitively**.

3. **Branch-scoped untitled (notes)** — Same as (2) for `createNote` scoped to the same `folder_id` (root = `NULL`).

4. **Tree list** — Given an authorized user with folders and notes, when `/list` loads or `listTree` runs, then the client receives all folders and note rows needed to render the tree (ids, parent/folder linkage, titles, `updated_at`, `sort_order`).

5. **Inline rename persists** — Given a folder or note, when `renameFolder` / `renameNote` commits a non-empty trimmed name, then Turso updates the row and a full page reload still shows the new name in the sidebar.

6. **Select note loads editor** — Given a note id, when `getNote` runs after selection, then decrypted `markdown` / `blocksJson` load into BlockNote; `saveNote` updates ciphertext envelope and `updated_at` (and `title_derived` / `snippet_derived` per #14).

7. **Failed mutation safety** — Given a rejected create/rename/delete (simulated Turso error or validation failure), when the UI applied optimism ([#18](https://github.com/iswanj/my-notes/issues/18)), then the client restores the prior tree and shows a visible error without orphaned fake ids.

8. **Folder delete cascade** — Given a folder with nested subfolders and notes, when `deleteFolder` succeeds, then those rows are gone from Turso and images for deleted notes are cleaned up best-effort.

9. **Regression** — Existing flat notes at `folder_id IS NULL` remain visible at the tree root; BlockNote autosave, image upload, factory board, and auth flows from #14/#16 still pass.

## UI notes

This issue is **backend/integration**; layout and interaction live in #18. Server contracts must support:

| UI action (#18) | Server call |
|-----------------|-------------|
| Initial load | RSC: `listTreeForUser` → pass `initialTree` to client; keep `getNote` on select |
| Add folder (toolbar or on folder) | `createFolder({ parentId?: null \| string })` |
| Add note (toolbar or in folder) | `createNote({ folderId?: null \| string })` |
| Inline rename commit | `renameFolder({ id, name })` / `renameNote({ id, title })` |
| Click note row | Client `getNote(id)` (no tree mutation) |
| BlockNote edit | Existing `saveNote` debounce ~650ms |
| Delete note | Existing `deleteNote` |
| Delete folder (when UI adds it) | `deleteFolder({ id })` — if #18 defers delete UI, expose action anyway for QA |

**Display title in tree:** Use `folders.name` and `notes.title`. Empty trim → show **`untitled`** in UI via shared `displayTitle` helper (update default string to lowercase **`untitled`** for new rows; existing `Untitled` rows may remain until renamed).

**Empty / loading / error (client, #18):**

- Tree loading skeleton until `listTree` resolves.
- Mutation errors: non-blocking banner (reuse `saveError` pattern in `notes-app.tsx`).
- Editor pane: unchanged loading state while `getNote` runs.

**Accessibility:** No change required in this PR; #18 owns tree `aria-label`s.

## Implementation notes

### Prerequisites

- [#14](https://github.com/iswanj/my-notes/issues/14) landed: Turso client, encryption, `notes` + `note_images`, `saveNote` / `getNote`, image API.
- [#16](https://github.com/iswanj/my-notes/issues/16) landed: `requireAuthorizedSession()`, allowlist, E2E `POST /api/test/auth`.
- [#18](https://github.com/iswanj/my-notes/issues/18) implements UI; this issue can merge first if actions/DTOs are stable and `/list` wires `listTree` behind a feature flag or parallel to flat list until #18 lands.

Read `node_modules/next/dist/docs/` before changing Server Actions and `revalidatePath`.

### Schema migration `002_tree.sql`

Apply via existing `turso.ts` boot migrate + `pnpm notes:migrate`. Migration runs in **three phases** (order matters):

#### Phase A — DDL without note title uniqueness

```sql
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL,
  parent_id TEXT,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS folders_user_parent ON folders(user_github_id, parent_id);
CREATE UNIQUE INDEX IF NOT EXISTS folders_user_parent_name_ci
  ON folders(user_github_id, parent_id, lower(name));

ALTER TABLE notes ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE CASCADE;
ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT 'untitled';
CREATE INDEX IF NOT EXISTS notes_user_folder ON notes(user_github_id, folder_id);
```

**`notes.folder_id` FK:** use **`ON DELETE CASCADE`** (not `SET NULL`). When a folder row is removed, note rows in that folder are removed with it. **Do not rely on FK for blob cleanup** — see `deleteFolder` below.

#### Phase B — Backfill `notes.title` (TypeScript, before unique index)

Pure SQL `UPDATE notes SET title = lower(title_derived)` can violate a future unique index when many legacy rows share the same `title_derived` under the same `folder_id` (all `NULL` at migration).

Run **`backfillNoteTitlesForTree()`** from `src/lib/notes/migrations/backfill-note-titles.ts` immediately after Phase A:

1. For each distinct `(user_github_id, folder_id)` (including `folder_id IS NULL`), load notes ordered by `updated_at ASC` (stable tie-breaker: `id`).
2. For each row, compute the next tree title:
   - Start from `lower(trim(title_derived))`, or `untitled` if empty / equals `untitled` (case-insensitive).
   - If that candidate collides with a title already assigned in this branch during the pass, assign `getNextUntitledName(alreadyAssignedInBranch)` instead (preserves readable names when unique; suffixes when not).
3. `UPDATE notes SET title = ? WHERE id = ?`.

`title_derived` / `snippet_derived` are unchanged (still updated on `saveNote`).

#### Phase C — Unique index on tree titles

After Phase B completes on the database:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS notes_user_folder_title_ci
  ON notes(user_github_id, folder_id, lower(title));
```

Record phase completion in `schema_migrations` (or equivalent) so boot migrate does not re-run backfill.

**SQLite/libSQL note:** If `ADD COLUMN` with `NOT NULL DEFAULT` runs on DBs that already have rows, verify migration order on `file:` and e2e DB. Parent `NULL` uniqueness: SQLite treats each `NULL` as distinct in unique indexes — **enforce root sibling uniqueness in application retry**, not only the index, for `parent_id IS NULL` and `folder_id IS NULL`.

### Untitled helper

`src/lib/notes/untitled.ts`:

```ts
export function getNextUntitledName(existingNames: string[], base = "untitled"): string
```

- Normalize comparison with `toLowerCase().trim()`.
- First free slot: `untitled`, `untitled 1`, `untitled 2`, …
- Server: load sibling names in a transaction, compute name, `INSERT`; on unique violation, retry (max ~5).

### DTO shapes (client ↔ server)

```ts
type TreeFolder = {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  updatedAt: string;
};

type TreeNote = {
  id: string;
  folderId: string | null;
  title: string;
  snippet: string;
  updatedAt: string;
};

type TreePayload = { folders: TreeFolder[]; notes: TreeNote[] };
```

`listTree` returns `TreePayload` sorted: folders by `sort_order`, then `name`; notes by `updated_at` desc within each folder (client may re-sort).

`getNote` / `saveNote` / encryption envelope unchanged from #14.

**Rename vs editor title:** `renameNote` updates `notes.title` only. `saveNote` continues to update `title_derived`, `snippet_derived`, and ciphertext from editor Markdown per [#14](https://github.com/iswanj/my-notes/blob/main/docs/specs/14-blocknote-turso-editor.md) and ATX heading rules from [#26](https://github.com/iswanj/my-notes/blob/main/docs/specs/26-notes-blocknote-ui-fixes.md); it **does not** overwrite `notes.title` in this issue (tree label stays as renamed unless product later syncs heading → title).

### Module layout

| Path | Role |
|------|------|
| `src/lib/notes/migrations/002_tree.sql` | DDL |
| `src/lib/notes/untitled.ts` | Shared naming |
| `src/lib/notes/folders-service.ts` | Folder CRUD + subtree delete |
| `src/lib/notes/migrations/backfill-note-titles.ts` | Phase B title backfill |
| `src/lib/notes/tree-service.ts` | `listTreeForUser` |
| `src/lib/notes/notes-service.ts` | Extend create/list/delete for `folder_id` + `title` |
| `src/app/notes/actions.ts` | Export new actions; call `revalidatePath("/list")` |
| `src/app/list/page.tsx` | `listTreeForUser` + pass props to `NotesApp` / future `NotesWorkspace` |

Optional thin REST (only if #18 prefers `fetch`): `src/app/api/folders/route.ts`, `src/app/api/notes/[id]/route.ts` with JSON `PATCH` — **prefer Server Actions** for consistency with #14.

### `deleteFolder` (cascade + images)

1. In a transaction: collect all note ids in the folder subtree (depth-first or single recursive query).
2. For each note id, run image/storage cleanup identical to `deleteNoteForUser` (Turso `note_images` rows + storage adapter delete).
3. Delete the target folder row; **`ON DELETE CASCADE`** removes child folders and remaining note rows.

FK cascade alone satisfies AC 8 for row removal; step 2 is required so blobs are not orphaned.

### `renameFolder` / `renameNote` collisions

After trim, reject empty names. If the case-insensitive name already exists among siblings in the same branch, return `{ ok: false, code: "NAME_CONFLICT", message: "…" }` — **do not** auto-suffix on rename (distinct from create-time `getNextUntitledName`). Client rolls back optimistic UI (AC 7).

### `createNote` defaults

New rows use lowercase **`untitled`** for `notes.title` and initial **`title_derived`** (replace today’s `"Untitled"` insert). `snippet_derived` remains empty until first save.

### Server Action result shapes

| Action | Shape |
|--------|--------|
| `createFolder`, `renameFolder`, `deleteFolder`, `createNote`, `renameNote`, `listTree` | `ActionResult<T>` (see scope) |
| `getNote`, `saveNote`, `deleteNote`, `importLegacyNotes` | Unchanged from #14 (throw / nullable return) |

### Authorization

Mirror `src/app/notes/actions.ts`: `requireAuthorizedSession()` at top; scope every SQL query with `user_github_id = session.user.id`. Re-check allowlist in image routes (already present). For unit tests, cover deny path on one folder action with mocked session.

### `revalidatePath`

After `createFolder`, `renameFolder`, `deleteFolder`, `createNote`, `renameNote`, `deleteNote`, `saveNote` (save already refreshes client list today — add path revalidation for RSC initial props).

### Move folder (optional)

`moveFolder({ id, parentId })`: reject if `parentId` is descendant of `id`; update `parent_id` + `updated_at`; re-run uniqueness check on `name` in new branch (auto-rename on conflict).

### Concurrency / stale `getNote`

Client ([#18](https://github.com/iswanj/my-notes/issues/18) / `notes-app.tsx`):

- Keep `let cancelled = false` cleanup on `selectedId` change.
- On `saveNote`, ignore response if `noteId !== selectedId`.
- Optional: pass monotonic `loadRequestId` in client state only.

### Environment variables

No new secrets. Use existing entries in [`.env.example`](../../.env.example):

| Variable | Where |
|----------|--------|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Server; Playwright `webServer.env` |
| `NOTES_ENCRYPTION_*` | Server; required when Turso configured |
| `AUTH_*`, allowlist | Server + Playwright |
| `E2E_AUTH_SECRET` | Non-production; test auth + reset routes |

Separate **user session** (`AUTH_*`, E2E helper) from **`FACTORY_GITHUB_TOKEN`** (factory API).

### E2E reset

`src/app/api/test/notes/reset/route.ts`: `DELETE FROM note_images; DELETE FROM notes; DELETE FROM folders;` + clear local upload dir (order respects FKs).

### Wiring with #18

When sidebar lands:

- Replace `listNotes` + flat `NotesList` with `listTree` + tree components.
- `createNote()` → `createNote({ folderId: selectedFolderId })`.
- Import `getNextUntitledName` only for **optimistic** UI labels before server response; **server name wins** on reconcile.

Until #18 merges, implementation may keep flat list UI but must ship migrations + actions + unit tests; QA gate adds Playwright tree tests when UI is present.

### Files likely touched

- `src/lib/notes/migrations/002_tree.sql`, `turso.ts`, `scripts/notes-migrate.ts`
- `src/lib/notes/notes-service.ts`, `folders-service.ts`, `tree-service.ts`, `untitled.ts`
- `src/app/notes/actions.ts`, `src/app/list/page.tsx`
- `src/components/notes/notes-app.tsx` (wire tree data — minimal if #18 parallel)
- `src/app/api/test/notes/reset/route.ts`
- `e2e/notes.spec.ts` or new `e2e/tree.spec.ts`
- `src/lib/notes/untitled.test.ts`

## Test notes

### Unit (`pnpm test`)

| Area | Cases |
|------|--------|
| `getNextUntitledName` | empty siblings → `untitled`; `untitled` → `untitled 1`; case-insensitive collision |
| Folder service | Rename trim/reject empty; delete removes children (in-memory SQLite or mocked db) |

### Playwright (`pnpm test:e2e`)

**Auth:** existing `auth.setup.ts` + `storageState`.

**Reset:** `POST /api/test/notes/reset` before each serial tree scenario.

**Prerequisite:** Tree toolbar/selectors from #18 (`data-testid` on sidebar, folder rows, rename input). If #18 is not merged at QA time, skip tree file with documented dependency; still run regression block in `notes.spec.ts`.

**Autosave / debounce:** After BlockNote typing, wait **≥900 ms** (650 ms debounce + buffer) or assert snippet/`updated_at` in tree before `reload`.

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| R1 | Tree load | Reset → `goto('/list')` | Folders/notes from server render at root |
| R2 | Create folder untitled | Add folder twice at root | `untitled`, `untitled 1` |
| R3 | Create note in folder | Select folder → add note twice | Same untitled pattern inside folder |
| R4 | Rename note | Rename → reload | New title in sidebar |
| R5 | Rename folder | Rename folder → reload | New name; children still nested |
| R6 | Select + persist body | Select note → type in editor → wait autosave → reload | Body + title unchanged unless edited |
| R7 | Rapid switch | Type in note A, quickly select note B | B's content shown; A's save does not overwrite B |
| R8 | Delete folder cascade | Folder with note → delete folder → reload | Folder and note gone |
| R9 | Mutation error | Force failure (e.g. invalid id via test hook) | Banner + tree rolled back |
| R10 | Auth deny | Unit test or API test without session | 401/403 / no DB change |
| R11 | Image regression | Small PNG upload in note | Still works (#14) |
| R12 | Factory regression | `goto('/factory')` | Task board visible |

**Allowlist deny in Playwright:** Optional A8 from #16; prefer unit test on `requireAuthorizedSession` failure for new actions.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope