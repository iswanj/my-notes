---
name: factory-github
description: Follow software factory GitHub conventions for issues, branches, pull requests, labels, and comments. Use when working a factory issue, opening a spec or implementation PR, or updating factory state.
---

# Factory GitHub conventions

## Issue marker

Every factory PR body must include:

```
Factory-Issue: #<number>
```

## Branches and titles

- Spec branch: `factory/<issue>-spec`
- Implementation branch: `factory/<issue>-impl`
- Skill improvement branch: `factory/<issue>-skills`
- Spec PR title: `spec(#<issue>): <short title>`
- Implementation PR title: `feat(#<issue>): <short title>`
- Skill PR title: `chore(#<issue>): improve factory skills`

## Rules

- Do not merge pull requests.
- Do not approve your own work as a substitute for the human reviewer.
- Do not change factory labels; the orchestrator owns state.
- Link the issue in the PR body.
- Keep one concern per PR: spec, implementation, or skill improvement.
