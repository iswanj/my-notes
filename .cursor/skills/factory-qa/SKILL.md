---
name: factory-qa
description: Verify a merged factory issue against its spec using Playwright for web projects or Maestro for mobile projects. Use when the factory state is qa.
---

# Factory QA

1. Read `.factory/config.yml` and use `project.qaRunner`.
2. For `web`, run the full Playwright file named in the spec test plan (e.g. `pnpm test:e2e`). Re-run scenarios that previously failed on timing or focus at least once before marking pass (e.g. note **ordering** after blur autosave when `updated_at` can tie within the same second). If specs share one `file:` Turso path, parallel workers can flake (stray tree rows after reset)—re-run with `--workers=1` before failing; call out worker/DB isolation in the report.
3. For `mobile`, run Maestro flows against the same criteria.
4. Exercise the main path, empty states, and error states named in the spec.
5. For auth changes: run the spec's auth e2e file (e.g. `e2e/auth.spec.ts`) plus updated routes after login; map each acceptance criterion to a test ID in the QA report. If the harness uses a test session endpoint instead of real OAuth, state that interactive GitHub login and production URLs were not exercised and what manual smoke remains post-deploy.
6. For Turso or encrypted storage: map numbered spec scenarios (e.g. T1–T12) in the QA report; run `pnpm build` (treat TypeScript failures as blocking even when CI only runs lint/test) and note whether server env prefixes appear under `.next/static`; state when a scenario is covered by unit tests only (per spec). Caveat that `file:` Turso, local image storage, and test-session auth are not production Turso Cloud / S3 / live OAuth. Confirm **`pnpm notes:migrate`** (or spec migrate script) ran so new columns such as `content_revision` exist. For BlockNote UI fixes, map acceptance criteria to spec test IDs (dark canvas with `emulateMedia`, drag-handle Delete/Color, sidebar without raw `##`), plus unit title-derivation tests when the spec names them. For **local-first autosave**, map **T44-type / T44-net / T44-switch / T44-remount / T44-rename / T44-fail / T44-unload** (or equivalent) to acceptance criteria; cite unit tests for `STALE_REVISION` and autosave queue/revision logic; capture screenshots of **Unsaved changes**, **Saved**, and **Retry** states when the spec requires save-status UI. For workspace/tree UI, map T18-style scenarios (untitled numbering, rename isolation, selection, mobile drawer) and note when folder metadata uses a temporary sidecar until a follow-up Turso issue ships.
7. Capture screenshots of the main validated UI states (main path, empty, and error or mobile states named in the spec). When the flow is visual, also save a short screen recording. Store them as agent artifacts under `artifacts/`. Name those artifact paths in the final result. Do not put `/opt/cursor/artifacts/...` or other local filesystem paths in markdown image tags.
8. Put the pass or fail marker in your final result, even if GitHub commenting fails:
   - Pass: `<!-- factory-qa: pass -->`
   - Fail: `<!-- factory-qa: fail -->` plus repro steps
9. Try to comment those findings on the GitHub issue. If commenting returns 403, still finish with the marker in the final result. The orchestrator reads that result, downloads the named artifacts, uploads them, and posts the issue comment with working screenshot and video URLs.
10. Do not merge, deploy, close the issue, or change factory labels. The orchestrator closes the issue after QA passes.