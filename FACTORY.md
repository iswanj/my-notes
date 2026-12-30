# Software factory

This repo runs a GitHub-issue factory. Label an issue `factory` to put it on the board.

## Board states

| Label | Column | Meaning |
| --- | --- | --- |
| `factory:take` | Take | Accepted, waiting for spec |
| `factory:spec-writing` | In Progress | Lead agent writing the spec |
| `factory:spec-review` | Review | Spec PR needs Lead + human review |
| `factory:coding` | In Progress | UI or Software engineer implementing |
| `factory:code-review` | Review | Code PR needs Lead + human review |
| `factory:addressing-review` | In Progress | Authoring agent fixing review comments |
| `factory:qa` | QA | QA agent testing with Playwright |
| `factory:qa-failed` | In Progress | Engineer fixing QA findings |
| `factory:ready-to-deploy` | Ready to deploy | QA passed; merge to `main` deploys on Vercel |
| `factory:deployed` | Done | Production deploy finished |

Optional label `factory:ui` routes implementation to the UI engineer.

## Config

Edit [`.factory/config.yml`](.factory/config.yml) to change:

- model id for each gate (`models.gates`)
- skills used in each state (`skills.byState`)
- skill auto-improve (`skills.autoImprove`)
- concurrency and QA runner

Confirm model ids with `GET https://api.cursor.com/v1/models`.

## Skills

Project skills live in [`.cursor/skills/`](.cursor/skills/). The orchestrator tells each agent which skill files to read for the current state.

When `skills.autoImprove.enabled` is true, the factory launches a skill-improve agent after the configured trigger states. That agent opens a skill PR. A human reviews it.

## Dashboard

Open `/factory`. Set `FACTORY_GITHUB_TOKEN` to load issues. Set `FACTORY_DASHBOARD_SECRET` in production.

## Deploy

A merge to `main` deploys automatically on Vercel. You can also deploy from the Vercel dashboard.

GitHub Actions runs lint and unit tests only. Production deploys are handled by Vercel, not a GitHub workflow.

## Pull requests

The orchestrator launches Cloud Agents with `openAsCursorGithubApp: true`, so Cursor opens factory PRs as `cursor[bot]` instead of the API-key owner. Spec, implementation, and skill PR titles start with the launching role in brackets, for example `[lead-spec] spec(#4): basic note-taking MVP`.

## Required secrets

- `CURSOR_API_KEY`
- `FACTORY_GITHUB_TOKEN` with issues and pull requests permissions
- `FACTORY_DASHBOARD_SECRET` for the deployed board

## First run

1. Connect this GitHub repo to Cursor Cloud Agents.
2. Create labels: `pnpm factory:labels`
3. Protect `main`: require 1 human approval. Agents never merge.
4. Create an issue and add the `factory` label.
5. Watch `/factory` as the orchestrator moves the card.

## Local commands

```bash
pnpm factory:orchestrate
pnpm factory:labels
pnpm lint
pnpm test
pnpm test:e2e
```

Set `FACTORY_DRY_RUN=1` to walk the state machine without launching agents.
