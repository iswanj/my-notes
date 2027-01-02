# My Notes

My Notes is a private notes app: you sign in with GitHub (only allowlisted accounts get in), organize notes in a folder tree, and write in a BlockNote editor that autosaves as you type. Notes belong to the signed-in person, note bodies are encrypted with AES-256-GCM, and they are stored in Turso. The app is built with Next.js, React, TypeScript, and Tailwind CSS, and it also hosts a factory board for the team's software work.

## Software factory

This repository also runs a **software factory**: a set of helpers that take a GitHub issue (a written request for a change) and walk it through planning, coding, review, testing, and a later production release. People still decide what to build, review the work, merge it, and ship it. Automated agents do the drafting, coding, checking, and browser testing in between.

A **label** is a tag on a GitHub issue. Adding the `factory` label puts the issue on the factory board. An **orchestrator** is a GitHub Actions job that watches those issues and starts the next step. A **pull request** is a proposed change that waits for review before it can be merged into `main`, the shared main line of the project. A **spec** is a written plan for the change, saved as a document, so coding has a clear target. **QA** means quality assurance: someone (here, a testing agent) uses the running app in a browser and checks it against that plan.

Agents never merge pull requests. A human reviews each spec and each code change, and a human merges. Production does not go live when a change is merged. Someone starts a deploy by hand.

### How a request moves

```mermaid
flowchart TD
  issue[Someone opens a GitHub issue] --> label[Add the factory label]
  label --> take[Take: accepted, waiting to start]
  take --> specWrite[Lead agent writes a spec]
  specWrite --> specReview[Lead agent and a human review the spec]
  specReview -->|changes requested| specFix[Lead agent updates the spec]
  specFix --> specReview
  specReview -->|human merges the spec| coding[Engineer agent implements the spec]
  coding --> codeReview[Lead agent and a human review the code]
  codeReview -->|changes requested| codeFix[Engineer agent addresses review comments]
  codeFix --> codeReview
  codeReview -->|human merges the code| qa[QA agent tests the app with Playwright]
  qa -->|fail| qaFix[Engineer agent fixes the findings]
  qaFix --> codeReview
  qa -->|pass| ready[Ready to deploy]
  ready --> manual[A person starts production deploy]
  manual --> done[Done: production is updated]
```

Playwright is a browser-testing tool. The QA agent uses it to click through the app the way a person would, then records whether the change matches the spec. If QA fails, the engineer agent fixes the findings on a new pull request. That fix goes through review again, a human merges it, and QA runs again. The loop continues until QA passes.

### Who does what

```mermaid
flowchart LR
  human[Human] -->|opens issue, reviews, merges, deploys| factory[Factory]
  factory --> lead[Lead agents: write and review the spec, review the code]
  factory --> engineer[Engineer agents: build the change and fix review or QA findings]
  factory --> qaAgent[QA agent: tests the merged app]
  engineer -->|UI label| ui[UI engineer]
  engineer -->|otherwise| software[Software engineer]
```

If the issue also has the `factory:ui` label, the factory sends implementation to the UI engineer. Otherwise it uses the software engineer. After some steps, the factory may also open a separate pull request that improves its own working instructions. A human reviews that too. Those instruction updates do not change the notes app.

### The factory board

Signed-in people can open the factory board at `/factory`. Each card is one factory issue. The board groups work into six columns. Finer labels on the issue say which step is happening inside a column.

| Board column | What it means |
| --- | --- |
| Take | The issue was accepted and is waiting for a spec |
| In Progress | An agent is writing a spec, coding, fixing review comments, or fixing a QA failure |
| Review | A spec or code pull request is waiting for lead and human review |
| QA | The code is merged, and the QA agent is testing the app |
| Ready to deploy | QA passed. Production is waiting for a person to start the deploy |
| Done | Production deploy finished |

```mermaid
flowchart LR
  takeCol[Take] --> progressCol[In Progress]
  progressCol --> reviewCol[Review]
  reviewCol --> progressCol
  reviewCol --> qaCol[QA]
  qaCol -->|fail| progressCol
  qaCol -->|pass| readyCol[Ready to deploy]
  readyCol -->|manual deploy| doneCol[Done]
```

On each pull request, the board shows whether lint (a code-style check) and unit tests (small automated checks of pieces of the code) are running, passed, or failed. GitHub Actions runs those two checks on pull requests and on `main`. Browser tests are part of the QA step, not that automatic check.

### Deploy is manual

Merging to `main` does not publish the live site. After QA passes, the card sits in **Ready to deploy** until someone starts production deploy. You can do that from the **Deploy to Vercel** button on that card, by commenting `/deploy` on the merged code pull request or the factory issue, or by running the **Deploy Vercel** workflow in GitHub Actions. The workflow only deploys from `main`. When it finishes, the factory marks the issue deployed and the card moves to **Done**.

Operator setup for labels, secrets, the board, and Vercel is in [FACTORY.md](FACTORY.md).
