---
name: factory-qa
description: Verify a merged factory issue against its spec using Playwright for web projects or Maestro for mobile projects. Use when the factory state is qa.
---

# Factory QA

1. Read `.factory/config.yml` and use `project.qaRunner`.
2. For `web`, run Playwright against the acceptance criteria in the merged spec.
3. For `mobile`, run Maestro flows against the same criteria.
4. Exercise the main path, empty states, and error states named in the spec.
5. Comment findings on the GitHub issue:
   - Pass: `<!-- factory-qa: pass -->`
   - Fail: `<!-- factory-qa: fail -->` plus repro steps
6. Do not merge, deploy, close the issue, or change factory labels. The orchestrator closes the issue after QA passes.
