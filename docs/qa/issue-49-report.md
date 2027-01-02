# QA report: Factory issue #49

**Spec:** `docs/specs/49-autosave-overlap-flicker.md`  
**Target:** `main` @ `42fb9ad` (implementation PR #53 merged)  
**Runner:** Playwright (`workers: 1`, shared `file:` Turso DB)  
**Auth:** `e2e/auth.setup.ts` + `POST /api/test/auth` (not production GitHub OAuth)

## Result

**PASS** — acceptance criteria met on `main`.

## Commands

| Command | Result |
|---------|--------|
| `pnpm test` | 111 passed |
| `pnpm build` | OK |
| `pnpm test:e2e --workers=1 e2e/notes.spec.ts e2e/factory-board.spec.ts` | 49 passed |

## Acceptance criteria → tests

| # | Criterion | Coverage |
|---|-----------|----------|
| 1 | No flicker across overlapping save cycles | T49-overlap, T49-delay |
| 2 | Debounce batches while save in flight (no per-char storm) | T49-net |
| 3 | Latest snapshot wins; no stale re-hydrate | T49-delay, T44-* unit + e2e |
| 4 | Flush during flight queues latest once | Unit: `NoteAutosaveController` pending snapshot tests |
| 5 | Hide / navigate flushes latest | T49-hide, T44-unload |
| 6 | Regression | Full `e2e/notes.spec.ts` T44 suite + T1–T18/R*, `e2e/factory-board.spec.ts` |

## Unit coverage (#49 queue policy)

- `does not start a second save after a bare onUserChange during flight`
- `marks dirty after flight even when serialize is unavailable, then flush writes the latest snapshot`
- `does not hang waitForIdle when the note is dirty but not in flight`

## Environment caveats

- E2e uses local `file:` Turso and test-session auth; not production Turso Cloud or live OAuth.
- Overlap scenarios depend on delayed `saveNote` POSTs (~1200 ms) per spec test notes.

## Manual artifacts (orchestrator upload)

- `issue-49-empty-workspace.png`
- `issue-49-saving-in-flight.png`
- `issue-49-overlap-typing.png`
- `issue-49-saved-after-overlap.png`
- `issue-49-persisted-after-reload.png`
- `issue-49-overlap-demo.webm`

<!-- factory-qa: pass -->