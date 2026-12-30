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
| `factory:ready-to-deploy` | Ready to deploy | Waiting for manual Vercel deploy |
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

## Manual deploy

Production deploy is manual:

```bash
gh workflow run deploy-vercel.yml --ref main
```

Or use **Deploy to Vercel** on a Ready to deploy card.

Disable Vercel automatic production deploys so merges do not ship themselves.

## Required secrets

- `CURSOR_API_KEY`
- `FACTORY_GITHUB_TOKEN` with issues, pull requests, and actions permissions
- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`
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
pnpm test:e2e
```

Set `FACTORY_DRY_RUN=1` to walk the state machine without launching agents.
