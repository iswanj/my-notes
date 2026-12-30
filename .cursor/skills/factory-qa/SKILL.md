---
name: factory-qa
description: Verify a merged factory issue against its spec using Playwright for web projects or Maestro for mobile projects. Use when the factory state is qa.
---

# Factory QA

1. Read `.factory/config.yml` and use `project.qaRunner`.
2. For `web`, run the full Playwright file named in the spec test plan (e.g. `pnpm test:e2e`). Re-run scenarios that previously failed on timing or focus at least once before marking pass.
3. For `mobile`, run Maestro flows against the same criteria.
4. Exercise the main path, empty states, and error states named in the spec.
5. Put the pass or fail marker in your final result, even if GitHub commenting fails:
   - Pass: `<!-- factory-qa: pass -->`
   - Fail: `<!-- factory-qa: fail -->` plus repro steps
6. Try to comment those findings on the GitHub issue. If commenting returns 403, still finish with the marker in the final result. The orchestrator reads that result and posts the issue comment with the workflow token.
7. If you produced a video or other artifact, name its path in the final result so the orchestrator can link it.
8. Do not merge, deploy, close the issue, or change factory labels. The orchestrator closes the issue after QA passes.
