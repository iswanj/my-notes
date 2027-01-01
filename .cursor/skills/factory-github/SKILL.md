---
name: factory-github
description: Follow software factory GitHub conventions for issues, branches, pull requests, labels, and comments. Use when working a factory issue, opening a spec or implementation PR, or updating factory state.
---

# Factory GitHub conventions

## Issue marker

Every factory PR body must include:

```
Factory-Issue: #<number>
Refs #<number>
```

Do not use `Resolves`, `Fixes`, `Closes`, or other GitHub closing keywords in the PR body or commit messages. Those keywords close the issue on merge and skip QA. The orchestrator closes a factory issue only after QA passes.

Before opening or updating any factory PR, scan the body for closing keywords and confirm both `Factory-Issue: #<number>` and `Refs #<number>` are present.

## Branches and titles

- Spec branch: `factory/<issue>-spec`
- Implementation branch: `factory/<issue>-impl`
- Skill improvement branch: `factory/<issue>-skills`
- Spec PR title: `[lead-spec] spec(#<issue>): <short title>`
- Implementation PR title: `[software-engineer] feat(#<issue>): <short title>` or `[ui-engineer] feat(#<issue>): <short title>`
- QA-fix implementation PRs keep that same `feat(#<issue>)` title. Do not retitle them `fix(#<issue>)`.
- Skill PR title: `[lead-spec] chore(#<issue>): improve factory skills`
- If another role opens a PR, start the title with that role in brackets, for example `[qa-engineer]` or `[lead-review]`, and keep the rest of the title useful.

The orchestrator matches an implementation PR when the body has `Factory-Issue: #<issue>` or the title contains `#<issue>`, and the PR is not a spec (`spec(`) or skill (`chore(`) PR. Implementation matches include a `feat(` or `fix(` title after the optional `[role]` prefix, an `-impl` branch, or a Cursor engineer branch such as `cursor/factory-<issue>-software-engineer-...`. Matching still accepts `fix(#<issue>)` so a mistitled QA-fix PR cannot stick the loop.

## Rules

- Do not merge pull requests.
- Do not approve your own work as a substitute for the human reviewer.
- Do not change factory labels; the orchestrator owns state.
- Link the issue in the PR body with `Refs #<number>`. Do not close the issue from a spec, implementation, or skill PR.
- Keep one concern per PR: spec, implementation, or skill improvement.
