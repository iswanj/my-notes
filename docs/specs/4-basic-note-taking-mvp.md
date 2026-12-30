# Spec: feat: implement initial basic note-taking app (MVP with IndexedDB)

- Issue: #4
- Author: Lead engineer agent
- Status: draft

## Goal

Deliver a client-only note-taking experience at `/` where users can create, view, edit, and delete plain-text notes. All notes persist in the browser via IndexedDB (Dexie) and survive full page reloads. The UI includes loading, empty, and populated states, works on small and large viewports, and meets basic accessibility expectations without server APIs or authentication.

## Scope

In scope:

- Replace the default Next.js marketing content on `/` with the notes application shell (the `/factory` board and its routes remain unchanged).
- Master–detail layout: a notes list (title, body snippet, last-updated time) and an editor for the selected note (title field + plain-text body).
- **New Note** creates a note in IndexedDB, selects it, and moves keyboard focus into the title field.
- Selecting a list item loads that note in the editor; editing title or body updates the list preview and persists to IndexedDB.
- **Delete** for the selected note with a confirmation step before permanent removal from IndexedDB and the list.
- IndexedDB access isolated behind a small repository/adapter module; Dexie as the storage library.
- Initial hydration/loading state while the DB opens and notes load; empty state when zero notes exist.
- Responsive layout: usable on mobile (~375px) and desktop; list and editor remain reachable without horizontal scrolling for typical content.
- Graceful handling of blank titles (list shows **Untitled**) and blank bodies (snippet may be empty).
- Client-only data path: no SSR of note content; IndexedDB used only inside Client Components (`"use client"`).

Out of scope:

- User authentication, accounts, and multi-device sync.
- Rich text, Markdown rendering, tags, folders, or archives.
- Full-text search, filters, or sort options beyond default ordering (see implementation notes).
- REST/GraphQL APIs, server databases, or migrations.
- Offline service workers beyond what the browser provides for static assets.

## Acceptance criteria

1. **Home route UI** — Given a fresh browser profile, when the user navigates to `/`, then the note-taking shell is visible (not the default Next.js starter content), a loading indicator or skeleton appears briefly, and then either the empty state (no notes) or the notes list is shown with no React hydration errors and no console errors related to IndexedDB or SSR.

2. **Empty state** — Given no notes in IndexedDB, when `/` finishes loading, then copy explains there are no notes yet and a visible **New Note** control is available (button or link with an accessible name).

3. **Create note** — Given the notes UI is loaded, when the user activates **New Note**, then a new note is created in IndexedDB, appears in the list (as **Untitled** if the title is empty), is selected, and focus lands in the title input.

4. **Edit and persist** — Given a note exists, when the user changes the title and/or body and the app saves (per implementation notes), then the list shows the updated title (or **Untitled**), an updated snippet derived from the body, and an updated “last updated” time; reloading the page shows the same content.

5. **Select note** — Given multiple notes exist, when the user selects a different note in the list, then the editor shows that note’s title and body.

6. **Delete note** — Given a note is selected, when the user chooses delete and confirms in the confirmation step, then the note disappears from the list, is removed from IndexedDB, and another note is selected if any remain or the empty state appears if none remain.

7. **Delete cancel** — Given the delete confirmation is open, when the user cancels, then the note remains selected and unchanged in IndexedDB.

8. **Accessibility** — Given keyboard-only interaction, when the user tabs through the shell, then **New Note**, list items, title, body, delete, and confirmation actions are reachable and activatable; controls have discernible accessible names; primary actions are exposed as native buttons or inputs with associated labels.

9. **Factory board regression** — Given the implementation is deployed locally, when the user navigates to `/factory`, then the factory task board still loads as today (unaffected by notes work).

## UI notes

### Information architecture

- Single primary surface at `/` dedicated to notes. Optional low-priority link to `/factory` in a footer or header is acceptable but not required by this issue.

### Layout

| Viewport | Behavior |
|----------|----------|
| `md` and up | Two columns: list (~280–360px) on the left, editor flex-grows on the right. |
| Below `md` | Single column: list full width when no note is “in edit focus,” or list stacked above editor when a note is selected—implementer may use a simple stacked layout as long as list, editor, and primary actions remain usable. |

Use existing Tailwind v4 + `globals.css` tokens (`--background`, `--foreground`, Geist fonts). Prefer zinc/neutral palette consistent with current `page.tsx` styling.

### List item content

- **Title:** `note.title` trimmed; if empty after trim, display **Untitled**.
- **Snippet:** First ~80–120 characters of `note.content` with whitespace collapsed; ellipsis if truncated; empty snippet allowed.
- **Updated:** Human-readable relative or short absolute time from `note.updatedAt` (e.g. “Dec 30, 9:15 AM” or “2 min ago”); must update after edits when the list re-renders.

Default list order: `updatedAt` descending (most recently edited first).

### Editor

- Plain `<input>` or `<textarea>` (or both)—no rich-text toolbar.
- Title: single line; body: multi-line, minimum comfortable height (~12–20 rows on desktop).
- No explicit “Save” button required if persistence is automatic (see implementation notes); if autosave is debounced, optional subtle “Saved” feedback is nice-to-have, not required.

### States

1. **Loading** — Centered text or skeleton in list/editor areas until the first read from IndexedDB completes; do not flash empty state before load finishes.
2. **Empty** — Illustration optional; message such as “No notes yet” plus **New Note**.
3. **Populated** — List shows all notes; one selected (most recently updated on first load if none was selected, or first note after create).

### Delete flow

- **Delete** control visible when a note is selected (toolbar or editor footer).
- On activate: modal or `confirm()`-style dialog with clearly labeled **Confirm delete** and **Cancel** actions; copy warns the action cannot be undone (local delete only).
- Spec tests assume labeled buttons in a dialog (avoid bare `window.confirm` without test ids if it blocks Playwright—prefer an in-app dialog with `role="dialog"`).

### Accessibility

- `lang="en"` already on `<html>`; preserve it.
- List: use `<ul>`/`<li>` or a `listbox` pattern; selected note indicated visually and with `aria-current="true"` or `aria-selected` on the active item.
- Editor title: `<label>` associated with title input; body: `aria-label` or visible label.
- Focus management: after **New Note**, focus title input; after delete removing the selected note, move focus to **New Note** or the next list item.

## Implementation notes

### Dependencies

Add to `package.json`:

- `dexie` (required)
- `dexie-react-hooks` (optional; live queries simplify list refresh)

### Data model

```ts
export type Note = {
  id: string;       // crypto.randomUUID() on create
  title: string;    // raw user input; may be ""
  content: string;  // raw plain text; may be ""
  updatedAt: string; // ISO 8601 UTC, updated on every successful write
};
```

### Dexie schema

- Database name: e.g. `MyNotesDB`
- Version `1`: store `notes` with `id` as primary key; index `updatedAt` for sorting.
- Wrap Dexie in `src/lib/notes/db.ts` (singleton) and `src/lib/notes/notes-repository.ts` with async methods: `listNotes()`, `getNote(id)`, `createNote()`, `upsertNote(note)`, `deleteNote(id)`.

### App structure (suggested)

| Path | Role |
|------|------|
| `src/lib/notes/types.ts` | `Note` type and helpers (`displayTitle(note)`, `snippet(note)`) |
| `src/lib/notes/db.ts` | Dexie instance |
| `src/lib/notes/notes-repository.ts` | CRUD adapter |
| `src/components/notes/notes-app.tsx` | Top-level `"use client"` shell |
| `src/components/notes/notes-list.tsx` | List + empty/loading |
| `src/components/notes/note-editor.tsx` | Title/body inputs, delete |
| `src/components/notes/delete-note-dialog.tsx` | Confirmation dialog |
| `src/app/page.tsx` | Server component that renders `<NotesApp />` only |

### Rendering and hydration

- `page.tsx` must not import Dexie or read IndexedDB.
- All DB reads/writes happen inside client components after mount (`useEffect` and/or `dexie-react-hooks`).
- Avoid rendering note-specific HTML on the server that could differ from the client’s first paint; the server may render a static shell with loading placeholders.

### Persistence timing

Choose one approach and apply consistently:

- **Debounced autosave** (recommended): on title/body `onChange`, debounce ~300–500ms then `upsertNote` with fresh `updatedAt`.
- **Blur save**: save on field blur.

Creates call `createNote` immediately with empty title/content, then subsequent edits use `upsertNote`.

### Snippet and title helpers

Centralize in `types.ts` or `format.ts` so list and tests share rules:

- `displayTitle`: trim; if length 0, return `"Untitled"`.
- `snippet`: trim/collapse whitespace; slice with ellipsis.

### Routing

No dynamic routes required for MVP; selection is client state. Deep-linking to a note id is out of scope.

### CI impact

- Update `e2e/factory-board.spec.ts` home smoke test: it currently expects the Next.js starter heading; after implementation it should assert a notes-specific landmark (e.g. heading **Notes** or the **New Note** button).
- Add Dexie-friendly Playwright setup: use a fresh browser context per test file or clear IndexedDB in `test.beforeEach` via `page.evaluate` so tests are order-independent.

### Next.js

Read `node_modules/next/dist/docs/` before implementing App Router client boundaries.

## Test notes

Playwright (`pnpm test:e2e`), file: `e2e/notes.spec.ts` (new). Use roles and accessible names from the implementation.

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| T1 | Initial empty load | New context → `goto('/')` | **New Note** visible; empty-state message; no starter “edit the page.tsx” heading |
| T2 | Create note | Click **New Note** → type title & body | List shows title; editor focused; snippet reflects body |
| T3 | Persistence | Complete T2 → reload | Same title and body visible |
| T4 | Second note ordering | Create two notes, edit second | After edit, second note sorts above first (newer `updatedAt`) |
| T5 | Untitled fallback | Create note, leave title empty, set body only | List shows **Untitled** |
| T6 | Delete confirm | Select note → Delete → confirm | Note gone from list; reload still absent |
| T7 | Delete cancel | Select note → Delete → cancel | Note still in list |
| T8 | Multi-select | Two notes → click each in list | Editor content matches selection |
| T9 | Factory regression | `goto('/factory')` | **Task board** heading visible (keep or extend existing `e2e/factory-board.spec.ts`) |

**Debounced save (flake avoidance):** If implementation uses debounced autosave (~300–500ms), tests that assert persistence or sort order (T3, T4, T6 reload step) must wait for the write to finish before `page.reload()` or ordering assertions—for example `await page.waitForTimeout(600)` after the last keystroke, or an assertion that the list preview/snippet already reflects the typed text, which implies the debounced `upsertNote` has run.

Optional: assert no `console.error` for hydration on `/` via `page.on('console')` filtering known benign messages.

Unit tests: optional small tests for `displayTitle` / `snippet` in `src/lib/notes/*.test.ts` using `pnpm test` (tsx); not required if covered implicitly by e2e, but encouraged for helpers.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
