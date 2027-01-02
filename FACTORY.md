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

- model id and params for each gate (`models.gates`)
- skills used in each state (`skills.byState`)
- skill auto-improve (`skills.autoImprove`)
- concurrency and QA runner

Confirm model ids with `GET https://api.cursor.com/v1/models`.

Current gate models:

| Gate | Model |
| --- | --- |
| `spec-writing` | `grok-4.7` |
| `spec-review` | `grok-4.7` |
| `coding` | `grok-4.7` |
| `code-review` | `grok-4.7` |
| `addressing-review` | `grok-4.7` |
| `qa` | `composer-2.5` |
| `qa-failed` | `composer-2.5` |
| `skill-improve` | `composer-2.5` |

UI coding uses the `coding` model. Unlisted gates fall back to `models.default` (`composer-2.5`).

The `grok-4.7` gates run with Fast off (`fast: false`) and `reasoning_effort: high`. Grok 4.7 defaults to Fast when `fast` is omitted, and Fast uses more usage. Composer gates stay on `composer-2.5` with no Fast param.

## Skills

Project skills live in [`.cursor/skills/`](.cursor/skills/). The orchestrator tells each agent which skill files to read for the current state.

When `skills.autoImprove.enabled` is true, the factory launches a skill-improve agent after the configured trigger states. That agent opens a skill PR. A human reviews it.

## Dashboard

Open `/factory` after signing in with GitHub on `/`. Set `FACTORY_GITHUB_TOKEN` to load issues. User access uses Auth.js (`AUTH_*`) and the GitHub allowlist — see `.env.example`.

Each pull request on a card shows **Lint** and **Unit tests** with status `running`, `passed`, or `failed`. After merge, a **Ready to deploy** card shows **Deploy to Vercel**, which starts the manual Deploy Vercel workflow.

GitHub pull requests cannot host a custom deploy button. After QA passes, the orchestrator comments on the merged code PR and the factory issue. Comment `/deploy` on that merged PR or the issue to start Deploy Vercel on `main`.

## Deploy

Production does not deploy on merge. You deploy manually.

GitHub Actions CI still runs lint and unit tests only. Production deploys run from the **Deploy Vercel** workflow on `main`.

### One-time setup

1. Turn off Vercel automatic production deploys so a merge to `main` does not ship itself:
   - Open the project on [Vercel](https://vercel.com/dashboard).
   - Go to **Settings → Build and Deployment**.
   - Under **Ignored Build Step**, choose **Only build pre-production**. Preview builds still run. Production Git builds are skipped.
   - Alternative: add this to `vercel.json` so Git never deploys `main`:

     ```json
     {
       "git": {
         "deploymentEnabled": {
           "main": false
         }
       }
     }
     ```

2. Create a Vercel access token at [vercel.com/account/tokens](https://vercel.com/account/tokens).
3. Copy `orgId` and `projectId` from `.vercel/project.json` after `vercel link`, or from the Vercel project settings.
4. In GitHub, open **Settings → Secrets and variables → Actions** and add:
   - `VERCEL_TOKEN`
   - `VERCEL_ORG_ID`
   - `VERCEL_PROJECT_ID`
5. Give `FACTORY_GITHUB_TOKEN` **Actions**, **Checks**, and **Contents** (read and write) permission as well as issues and pull requests, so the factory board can show CI status, start the workflow, and upload QA screenshots and video to the `factory-qa-evidence` branch.

### Run a production deploy

Use one of these after the commit you want is on `main`:

1. GitHub Actions: open **Actions → Deploy Vercel → Run workflow**, choose branch `main`, then **Run workflow**.
2. CLI:

   ```bash
   gh workflow run deploy-vercel.yml --ref main
   ```

3. Factory board: on a **Ready to deploy** card, click **Deploy to Vercel**.
4. Merged code PR or factory issue: after QA passes, comment `/deploy`. That one comment starts the Deploy Vercel workflow on `main`.
5. Vercel dashboard: open the project **Deployments** page and **Redeploy** the current production deployment if you only need to republish that same build. After automatic production Git deploys are off, a new commit on `main` is shipped by running **Deploy Vercel**. Instant Rollback of an earlier production deployment still works from the Vercel dashboard.

The workflow runs `vercel pull --yes --environment=production`, `vercel build --prod`, and `vercel deploy --prebuilt --prod`. It only deploys from `main`.

### Folder tree persistence

Folder hierarchy, tree titles, and note placement persist in Turso. Run `pnpm notes:migrate` so the `folders` table and `notes.folder_id` / `notes.title` columns exist before serving `/list`.

## Pull requests

The orchestrator launches Cloud Agents with `openAsCursorGithubApp: true`, so Cursor opens factory PRs as `cursor[bot]` instead of the API-key owner. Spec, implementation, and skill PR titles start with the launching role in brackets, for example `[lead-spec] spec(#4): basic note-taking MVP`.

QA Cloud Agent VMs do not receive `FACTORY_GITHUB_TOKEN` or `GITHUB_TOKEN`, so the QA agent often cannot comment on the issue. QA still captures screenshots of the main validated UI states, plus a short screen recording when the flow is visual, and names those artifact paths in the final result. After the QA agent finishes, the orchestrator reads the agent result. If it contains `<!-- factory-qa: pass -->` or `<!-- factory-qa: fail -->`, the orchestrator downloads image and video artifacts from the Cursor API (`GET /v1/agents/{id}/artifacts/download`), commits them to the `factory-qa-evidence` branch under `qa-evidence/issue-<n>/<run-id>/`, and posts the report on the issue with inline screenshot URLs (`https://raw.githubusercontent.com/<repo>/factory-qa-evidence/...`) and video links that open or download from GitHub. Evidence stays off `main`. If the QA agent already commented with local paths such as `/opt/cursor/artifacts/...`, harvest still posts this validation record with uploaded media. If an upload fails, the text report is still posted and names the artifacts that could not be uploaded. A pass marker then moves the issue to `factory:ready-to-deploy`. The orchestrator then comments on the merged code PR and the issue. Comment `/deploy` there to start Deploy Vercel. Production still deploys only when someone runs that workflow. The Factory orchestrator workflow uses `contents: write` so the workflow token can create the evidence branch when `FACTORY_GITHUB_TOKEN` is unset.

GitHub scheduled orchestrator runs are delayed and often skipped, so harvest cannot wait for the next cron or an unrelated comment. After each Factory orchestrator run, **Factory QA harvest** waits for a running QA agent, then dispatches the orchestrator so a finished pass or fail is posted, the card moves, and a passed issue closes without anyone commenting `/deploy` first.

If `/deploy` is commented while the card is not Ready to deploy, the Factory deploy comment workflow posts that refusal on the same pull request or issue. Jobs use `FACTORY_GITHUB_TOKEN` when that secret is set, and otherwise `GITHUB_TOKEN`.

Factory PR bodies must include `Factory-Issue: #<number>` and `Refs #<number>`. Do not use `Resolves`, `Fixes`, `Closes`, or other GitHub closing keywords. Those keywords close the issue on merge, and QA cannot start while the issue is closed. The orchestrator reopens a factory issue that closed too early, then closes it only after QA passes and the card reaches Ready to deploy.

Implementation PRs, including QA-fix PRs, should keep the `feat(#<number>)` title. The orchestrator also recognizes `fix(#<number>)` titles and Cursor engineer branches such as `cursor/factory-<number>-software-engineer-...`, so a mistitled fix PR still returns the issue to QA after merge. Spec (`spec(`) and skill (`chore(`) PRs are not treated as implementation PRs. Ready to deploy happens only after a QA pass newer than the latest implementation merge.

## Required secrets

- `CURSOR_API_KEY`
- `FACTORY_GITHUB_TOKEN` with issues, pull requests, checks, actions, and contents (read and write) permissions
- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`
- `AUTH_SECRET`, `AUTH_URL`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and allowlist env vars for app login
- GitHub OAuth callback URLs: `http://localhost:3000/api/auth/callback/github` and `https://notes.iswanjumat.com/api/auth/callback/github`

## First run

1. Connect this GitHub repo to Cursor Cloud Agents.
2. Create labels: `pnpm factory:labels`
3. Protect `main`: require 1 human approval. Agents never merge.
4. Create an issue and add the `factory` label.
5. Watch `/factory` as the orchestrator moves the card.

## Local commands

```bash
pnpm factory:orchestrate
pnpm factory:qa-follow-up
pnpm factory:labels
pnpm lint
pnpm test
pnpm test:e2e
```

Set `FACTORY_DRY_RUN=1` to walk the state machine without launching agents.
