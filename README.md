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

## Notes storage (Turso + encryption)

Server-backed notes use Turso (`@libsql/client`) and **application-level AES-256-GCM** for note bodies. Full schema and behavior: [`docs/specs/14-blocknote-turso-editor.md`](docs/specs/14-blocknote-turso-editor.md).

### Quick local setup

1. Copy `.env.example` to `.env.local` and fill Auth.js vars (see spec #16).
2. Generate an encryption key and add Turso settings:

```bash
openssl rand -base64 32
mkdir -p .data
```

```text
TURSO_DATABASE_URL=file:./.data/notes.db
TURSO_AUTH_TOKEN=
NOTES_ENCRYPTION_ACTIVE_KEY_VERSION=1
NOTES_ENCRYPTION_KEY_V1=<paste openssl output>
NOTES_IMAGE_STORAGE=local
NOTES_LOCAL_UPLOAD_DIR=.data/uploads
```

3. Run migrations once, then `pnpm dev`:

```bash
pnpm notes:migrate
```

### Turso Cloud + Vercel

Create a database and token with the [Turso CLI](https://docs.turso.tech/cli/installation):

```bash
turso auth login
turso db create my-notes --location <region>
turso db show my-notes --url
turso db tokens create my-notes
```

Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and the same `NOTES_ENCRYPTION_*` values in Vercel environment variables. Step-by-step operator notes (keys, R2/S3, e2e): **Database and encryption setup** in the spec above.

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

### Folder tree persistence (#18)

The `/list` workspace can create folders and rename tree items, but **folder hierarchy and tree titles currently persist in a local JSON sidecar** (`.data/tree-workspace.json`). That path is for **dev and Playwright e2e only**. Vercel/serverless filesystems are ephemeral and not shared across instances, so folders and tree placement can disappear after deploy or reload on production.

**Do not treat production folder CRUD as complete until [#19](https://github.com/iswanj/my-notes/issues/19)** replaces `src/lib/notes/tree-workspace.ts` with Turso `listTree` and folder Server Actions. Note bodies in Turso are unaffected.

Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
