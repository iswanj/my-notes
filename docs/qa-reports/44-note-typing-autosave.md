# QA report: #44 note typing / autosave

- **Issue:** #44
- **Branch tested:** `main` @ ab19878 (post–implementation merge)
- **Runner:** Playwright (`workers: 1`, shared `file:./.data/e2e-notes.db`)
- **Auth:** `POST /api/test/auth` test session (not live GitHub OAuth)

## Commands

| Command | Result |
|---------|--------|
| `pnpm test` | 108 passed |
| `pnpm build` | Success (TypeScript clean) |
| `CI=1 pnpm test:e2e` | 48 passed (~1.6m) |

No server env secret prefixes observed under `.next/static` (spot-check for `TURSO_` / `NOTES_ENCRYPTION`).

## Acceptance criteria → evidence

| AC | Spec / test | Result |
|----|-------------|--------|
| 1 No dropped typing | T44-type | Pass |
| 2 Debounced network | T44-net | Pass |
| 3 Note switch isolation | T44-switch | Pass |
| 4 No remount on save/tree | T44-remount, T44-rename | Pass |
| 5 Failed save non-destructive | T44-fail | Pass |
| 6 Unload / reload | T44-unload | Pass |
| 7 Stale write rejected | `note save revisions` + `NoteAutosaveController` unit tests | Pass |
| 8 Revision advances while typing | `NoteAutosaveController` unit tests | Pass |
| 9 Regression | T1–T9, T11, T18*, T26*, R1–R12, factory-board | Pass |

## Scenario map (spec T44-*)

All nine Playwright scenarios in `e2e/notes.spec.ts` executed as part of the full suite.

## Caveats

- E2E uses local `file:` Turso, local image storage, and test-session auth — not production Turso Cloud / S3 / live OAuth.
- `keepalive` unload beyond T44-unload best-effort not separately exercised in browsers other than Chromium headless.

## Artifacts (agent store)

- `artifacts/44-rich-typing-saved.png` — rich note content with **Saved** status
- `artifacts/44-typing-unsaved.png` — **Unsaved changes** during debounce
- `artifacts/44-save-error-retry.png` — failed save with **Retry**
- `artifacts/44-typing-autosave-demo.webm` — typing through **Saved**

<!-- factory-qa: pass -->