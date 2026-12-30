This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

Factory setup, models, skills, and the task board are documented in [FACTORY.md](FACTORY.md).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Tests

```bash
pnpm lint
pnpm test
```

GitHub Actions runs those lint and unit test commands on pull requests and on `main`.

## Deploy on Vercel

Production does not deploy on merge. You deploy manually.

GitHub Actions CI runs lint and unit tests. Production deploys run from the **Deploy Vercel** workflow.

### One-time setup

1. Turn off Vercel automatic production deploys:
   - Open the project on the [Vercel dashboard](https://vercel.com/dashboard).
   - Go to **Settings → Build and Deployment**.
   - Under **Ignored Build Step**, choose **Only build pre-production**.
   - Alternative: set `"git": { "deploymentEnabled": { "main": false } }` in `vercel.json`.
2. Create a token at [vercel.com/account/tokens](https://vercel.com/account/tokens).
3. Copy `orgId` and `projectId` from `.vercel/project.json` after `vercel link`, or from the Vercel project settings.
4. Add these GitHub Actions secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

### Run a production deploy

After the commit you want is on `main`:

1. GitHub: **Actions → Deploy Vercel → Run workflow**, branch `main`.
2. CLI: `gh workflow run deploy-vercel.yml --ref main`
3. Factory board: **Deploy to Vercel** on a Ready to deploy card.
4. Vercel dashboard: **Redeploy** the current production deployment to republish that same build. A new commit on `main` is shipped by running **Deploy Vercel**. Instant Rollback of an earlier production deployment still works from the Vercel dashboard.

See [FACTORY.md](FACTORY.md) for factory board setup.

Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
