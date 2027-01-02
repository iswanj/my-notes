---
name: factory-improve-skills
description: Improve factory skills from review comments, QA failures, and completed work. Use when the factory launches a skill-improve gate after addressing-review, qa-failed, or deployed.
---

# Improve factory skills

1. Read `.factory/config.yml` and the skills listed for the states this issue passed through.
2. Read the issue, lead review (`<!-- factory-review -->`), inline PR threads, human comments, and QA findings (`<!-- factory-qa: pass|fail -->`).
3. Update only the skill files that would have prevented a real miss or captured a repeated lesson (e.g. spec-review nits, human setup questions, QA harness caveats).
4. Keep each `SKILL.md` concise. Do not add product code in this gate.
5. If no skill change is justified, comment that on the issue and stop.
6. Otherwise open a skill-improvement PR using factory GitHub conventions. Reference the issue with `Refs #<number>`. Do not use Resolves, Fixes, or Closes.
7. Do not merge the skill PR. A human reviews skill changes.
