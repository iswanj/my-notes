# Spec: bug: There are few issues with notes,

- Issue: #26
- Author: Lead engineer agent
- Status: draft

## Goal

Fix three BlockNote-related UX bugs on `/list`: the editor should respect the app’s dark color scheme, the block drag handle (six-dot icon) should open the standard drag-handle menu (colors and delete), and the notes sidebar should show human-readable titles without raw Markdown heading syntax.

## Scope

In scope:
- Sync BlockNote editor theme with `prefers-color-scheme` (and existing zinc light/dark shell on `/list`).
- Restore expected **drag handle menu** behavior per [BlockNote Side Menu docs](https://www.blocknotejs.org/docs/react/components/side-menu): clicking the drag handle opens a menu that includes block **Colors** and **Delete** (or equivalent default items), not only an unrelated block-type picker dialog.
- Fix **sidebar list title** so stored `title_derived` / displayed title strips ATX heading markers (`#` … `######`) and shows plain text (e.g. `My header`, not `## My header`).
- Unit tests for title derivation edge cases; Playwright coverage for dark editor chrome and drag-handle menu (when feasible in CI).

Out of scope:
- New note features, Turso/crypto changes, migration flow, or factory board work.
- Replacing BlockNote or switching UI packages away from `@blocknote/mantine`.
- Manual theme toggle (app continues to follow system color scheme only).
- Changing autosave interval or delete-note confirmation UX outside the drag-handle **Delete** item.

## Acceptance criteria

1. **Dark theme editor** — Given the OS/browser color scheme is **dark** (`prefers-color-scheme: dark`), when the user opens `/list` and focuses a note, then the BlockNote editing surface (background and default text) uses a dark palette consistent with the surrounding page (`dark:bg-zinc-950` shell), not a forced light/white editor canvas. Given **light** color scheme, the editor remains readable on a light background.

2. **Drag handle menu** — Given a note with at least one paragraph block, when the user hovers a block so the side menu appears and clicks the **drag handle** (six-dot / `⠿` control, not the `+` add block control), then a drag-handle menu opens with options that include **Colors** (text/background color picker) and **Delete** (remove block), matching the default behavior demonstrated on [blocknotejs.org](https://www.blocknotejs.org/). The menu is fully visible (not clipped below the fold of a broken layout) and keyboard-dismissible.

3. **Sidebar title without Markdown** — Given the user sets the note’s first line to a heading (via Markdown shortcut e.g. `## Section title` + Enter, or BlockNote heading block), when autosave completes and the note appears in the sidebar list, then the list item’s primary label shows `Section title` with **no** leading `##` (or any `#` heading prefix). Existing notes that already stored titles with `##` prefixes should display cleaned titles after the next save, or immediately if display-time stripping is applied.

4. **Regression** — Existing Playwright notes tests (`e2e/notes.spec.ts` T2–T8) continue to pass without weakening assertions (heading-based titles like `My first note` still appear correctly in the sidebar).

## UI notes

- **Pages**: `/list` only (authorized notes app).
- **Dark mode**: App already uses Tailwind `dark:` variants driven by `prefers-color-scheme` in `globals.css`; BlockNote must follow the same signal (today `BlockNoteView` is hard-coded `theme="light"` in `block-note-editor-inner.tsx`).
- **Drag handle**: Default side menu is `+` and drag handle on block hover. Wrong behavior reported: click opens a block-type dialog below the handle instead of the drag-handle dropdown. Check for overflow clipping on editor wrappers (`overflow-auto`), missing default `SideMenu` / `DragHandleMenu`, or z-index/portal issues with Mantine menus.
- **Sidebar**: `NotesList` renders `displayTitle(note)` from server `title_derived`; derivation lives in `deriveTitleFromMarkdown` and only treats a single `# ` line as a heading today—`##` lines fall through as raw text (root cause of issue 3).
- **Accessibility**: Drag-handle menu items should remain reachable via pointer; no new modal traps. Color picker, if present, should not remove focus outline from the editor permanently.

## Implementation notes

- **Theme**: Pass `theme="dark" | "light"` to `BlockNoteView` based on `matchMedia('(prefers-color-scheme: dark)')`, with a `change` listener (client component) so live OS theme changes update the editor without reload. Alternatively use documented BlockNote API if a `system` theme exists in 0.59.x—prefer matching installed package docs.
- **Drag handle**: Start from default `BlockNoteView` with side menu enabled (`sideMenu` not false). Compare behavior with BlockNote 0.59 defaults; only add custom `SideMenu` / `DragHandleMenu` if needed to restore `BlockColorsItem` and `RemoveBlockItem`. If `overflow-auto` on the editor container clips Mantine dropdowns, adjust layout (e.g. allow menu portal, or move overflow to an inner wrapper that does not clip the side menu).
- **Title derivation** (`src/lib/notes/title.ts`):
  - Extend heading detection to ATX headings `^#{1,6}\s+(.+)$` (trim captured text).
  - Optionally strip heading syntax from display in `displayTitle` as a safety net for legacy rows (prefer fixing derivation at save time in `notes-service` so API/list data stays clean).
  - Add unit cases for `##`, `###`, and mixed content.
- **Files likely touched**: `src/components/notes/block-note-editor-inner.tsx`, `src/lib/notes/title.ts`, `src/lib/notes/title.test.ts`, possibly `e2e/notes.spec.ts`.

## Test notes

**Playwright** (`project.qaRunner: playwright`):

- Use existing auth setup and `resetNotesDb` from `e2e/notes.spec.ts`.
- **Autosave**: Keep `waitForAutosave` pattern (~950 ms after typing) because save debounce is 650 ms in `block-note-editor-inner.tsx`.
- **T26-dark**: `await page.emulateMedia({ colorScheme: 'dark' })` before `goto('/list')`; create/open a note; assert the BlockNote root (`.bn-editor` or `[data-testid="note-editor"]` descendant) has a dark background via `toHaveCSS('background-color', ...)` against an expected dark computed value, or assert presence of BlockNote dark theme class/data attribute if the implementation sets one.
- **T26-drag-menu**: Type a paragraph; hover block to reveal side menu; click drag handle; expect menu with text matching `/delete/i` and `/color/i` (or accessible names from BlockNote defaults). Skip or use conditional if hover flakiness persists—prefer `locator` scoped under `[data-testid="note-editor"]`.
- **T26-sidebar-heading**: Type `## Sidebar title` + Enter, body line, wait for autosave; assert `getByRole('button', { name: 'Sidebar title' })` visible and no sidebar button text containing `##`.
- Extend `deriveTitleFromMarkdown` tests in `src/lib/notes/title.test.ts` for `##` / `###` (run via existing Node test script in CI if configured).

**Maestro**: N/A (web project).

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
