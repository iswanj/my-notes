# Spec: feat: dark-mode GitHub OAuth gate on / with redirect to /list (replace dashboard password gate)

- Issue: #16
- Author: Lead engineer agent
- Status: draft

## Goal

Replace the factory-dashboard password gate with **Auth.js v5 (GitHub OAuth)** across the whole app. Logged-out users land on a **dark-mode** sign-in screen at `/` with **Continue with GitHub**; authorized team members are redirected to **`/list`** (notes dashboard). `/factory` and all other app surfaces use the same GitHub session and server-side allowlist. Legacy `FACTORY_DASHBOARD_SECRET` / `factory_session` password auth is removed.

## Scope

In scope:

- **`/`** — Dark-themed login page: GitHub sign-in CTA, no password field. If the user already has a valid authorized session, redirect to `/list` (or a validated `callbackUrl`). If signed in but not on the allowlist, show access-denied (`403`-style) with sign-out.
- **`/list`** — Host the existing notes app (`NotesApp`) currently at `/`; add user badge (avatar/login or handle) and **Sign out** in the header shell, dark-mode consistent with the login experience.
- **App-wide protection** — Extend the Next.js request boundary (`src/proxy.ts`) so `/list`, `/factory`, and other non-public routes require an authorized GitHub session; preserve `callbackUrl` on redirect to `/`. Public: `/`, `/api/auth/*`, `/api/test/*` (only when the E2E test session route is enabled—see **E2E / CI test auth**), static assets, and Next internals per matcher.
- **Auth.js v5** — `next-auth` GitHub provider; route handlers under `src/app/api/auth/[...nextauth]/` (or Auth.js v5 equivalent); env: `AUTH_SECRET`, `AUTH_URL`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` (server-only).
- **Allowlist** — Server-side check on every protected page, Server Action, and API route (defense in depth). Config via env (e.g. comma-separated GitHub logins and/or numeric user IDs; optional org membership check if implementer chooses one mechanism documented in code).
- **Open-redirect guard** — `callbackUrl` query param: only allow relative paths starting with `/` that do not start with `//`; default `/list`.
- **Remove legacy password gate** — Delete `/factory/login`, `loginFactory`, HMAC `factory_session` cookie flow, `FACTORY_DASHBOARD_SECRET` usage in app code and docs; update `deployFactory` and factory page to use GitHub session + allowlist instead of `isDashboardAuthorized()` from password auth.
- **OAuth callback URLs** — Document local `http://localhost:3000/api/auth/callback/github` and production `https://notes.iswanjumat.com/api/auth/callback/github` for the GitHub OAuth app settings.
- **E2E / CI test auth** — A **non-production** test session helper (e.g. `POST /api/test/auth`) so Playwright can mint a session **without** going through GitHub OAuth; the route must be listed as a **public** path in `proxy.ts` so the helper is reachable before any session exists. Route returns **404** when `E2E_AUTH_SECRET` is unset or in production (see test notes).

Out of scope:

- Multi-role RBAC, per-note sharing, self-service signup, billing, audit/SIEM export.
- Moving notes from IndexedDB to a server database (notes remain client-only after login).
- Changing factory orchestrator scripts’ use of `FACTORY_GITHUB_TOKEN` (server-to-GitHub API only).

## Acceptance criteria

1. **Login screen** — Given no app session, when the user visits `/`, then a dark-themed page is shown with a **Continue with GitHub** (or equivalent) control and no password input.

2. **OAuth success** — Given a GitHub user on the allowlist, when they complete OAuth from `/`, then they land on `/list` with the notes shell visible (heading **Notes**, **New Note**).

3. **Deep link callback** — Given no session, when the user visits `/factory` (or `/list`), then they are redirected to `/` with `callbackUrl` set to the original path; after authorized OAuth, they land on that path (not hard-coded `/list` only when callback was requested).

4. **Authenticated shortcut** — Given an authorized session, when the user visits `/` without a `callbackUrl`, then they are redirected to `/list` without showing the login card; when they visit `/?callbackUrl=/factory` (or another valid internal path), then they are redirected to that path instead.

5. **Allowlist deny** — Given a GitHub session for a user **not** on the allowlist, when they complete OAuth or visit `/list` or `/factory`, then they see an access-denied state (clear copy, HTTP semantic 403 page or equivalent) and a **Sign out** action; they cannot successfully run `deployFactory` or other protected Server Actions.

6. **Sign out** — Given an authorized session on `/list`, when the user signs out, then the session is cleared and they see the dark-mode `/` login screen; visiting `/list` again redirects to `/`.

7. **Legacy removal** — Given the codebase and deployed config, when searching for password-gate artifacts, then `FACTORY_DASHBOARD_SECRET`, `factory_session`, `/factory/login`, and `loginFactory` are removed from product paths; factory board auth uses GitHub session + allowlist only.

8. **Env vars** — Given deployment docs / `.env.example`, then `AUTH_SECRET`, `AUTH_URL`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and allowlist configuration are documented for local and production; GitHub OAuth callback URLs match the environments above.

9. **Notes regression** — Given an authenticated Playwright context (test helper), when running the notes scenarios at `/list`, then existing behaviors from spec #4 (create, persist, delete, ordering, untitled) still pass.

10. **Factory regression** — Given an authenticated Playwright context, when visiting `/factory`, then **Task board** and columns load (same as today when `FACTORY_GITHUB_TOKEN` is available); unauthenticated visits redirect to `/` with callback.

## UI notes

### Visual theme (login + shell)

- Default the login route to **dark mode**: near-black background (`zinc-950` / `black`), light foreground, centered card with subtle border (`zinc-800`).
- Card content: product title (e.g. **My Notes**), short subtitle, primary **Continue with GitHub** button (GitHub mark optional), link or note that access is team-only.
- Respect `prefers-color-scheme` on `/list` as today (notes shell already supports dark); login page should read as intentionally dark even in light OS preference (issue asks for dark-mode login screen).

### `/` states

| State | UI |
|-------|-----|
| Logged out | Login card + GitHub button |
| Logged in, authorized | Server redirect to `/list` or safe `callbackUrl` |
| Logged in, not allowlisted | Full-page access denied: explanation, GitHub identity if available, **Sign out** |

### `/list` header

- Keep existing **Notes** title and **New Note**; add on the right (or adjacent): user badge (GitHub avatar image + `@login` or name) and **Sign out** (button or form POST via Auth.js `signOut`).
- **Factory board** link remains; hits same auth gate as `/factory`.

### Accessibility

- Login: single logical heading (`h1`), button has accessible name **Continue with GitHub**.
- Access denied: `h1` explains denial; sign-out control keyboard reachable.
- Sign out: visible focus ring; does not rely on hover-only cues.

### Error / edge

- OAuth error query params from Auth.js: show concise inline error on `/` with retry via GitHub button.
- Missing `AUTH_*` in production build: fail fast at startup or show configuration error on `/` (implementer choice; must not silently leave app open).

## Implementation notes

### Dependencies

- Add `next-auth` (Auth.js v5) per [Next.js / Auth.js integration docs](https://authjs.dev); read `node_modules/next/dist/docs/` for this repo’s Next.js 16 App Router patterns before editing routing.

### Suggested module layout

| Path | Role |
|------|------|
| `src/auth.ts` | Auth.js config: GitHub provider, callbacks (`jwt` / `session`), sign-in page path |
| `src/app/api/auth/[...nextauth]/route.ts` | Auth.js HTTP handlers |
| `src/lib/auth/allowlist.ts` | Parse env allowlist; `isUserAllowed(profile \| session)` |
| `src/lib/auth/session.ts` | `getAppSession()`, `requireAuthorizedSession()` for RSC / actions |
| `src/lib/auth/callback-url.ts` | `sanitizeCallbackUrl(input): string` → `/list` default |
| `src/app/page.tsx` | Login / access-denied / redirect logic (Server Component) |
| `src/app/list/page.tsx` | Renders `<NotesApp />`; optional server guard |
| `src/components/auth/github-sign-in.tsx` | Client or server wrapper for `signIn("github", { callbackUrl })` |
| `src/components/auth/user-menu.tsx` | Badge + sign out for `/list` header |
| `src/components/notes/notes-app.tsx` | Import and render `user-menu` in the existing header next to **New Note** / **Factory board** |
| `src/app/api/test/auth/route.ts` | Non-production Playwright session minting (optional if using Credentials E2E provider) |
| `src/proxy.ts` | Replace factory-only cookie check with session + allowlist; broaden matcher |

### Request boundary (`src/proxy.ts`)

Current behavior only guards `/factory` with `factory_session`. Replace with:

- **Public paths:** `/`, `/api/auth`, static files (`_next`, favicon, etc.), and **`/api/test`** when `E2E_AUTH_SECRET` is set (so Playwright can call the test session endpoint before any cookie exists). In production or without that env var, `/api/test/*` is not registered or responds **404** and need not be public.
- **Protected:** `/list`, `/factory`, and any future app routes.
- **Logged out:** redirect to `/?callbackUrl=<encoded-path>`.
- **Logged in, not allowed:** redirect to `/` with a query flag or dedicated `/unauthorized` route that renders access-denied (issue allows `403` view on `/` for unauthorized users).

Use Auth.js middleware helpers if compatible with Next.js 16 `proxy` export; otherwise read session token in `proxy` consistently with Auth.js docs.

### Allowlist configuration

Pick one primary mechanism and document in `README` / `FACTORY.md`:

- **Option A (recommended):** `AUTH_ALLOWED_GITHUB_LOGINS=iswanj,other` (case-insensitive) plus optional `AUTH_ALLOWED_GITHUB_IDS=7093947`.
- **Option B:** `AUTH_GITHUB_ORG=my-org` — user allowed if GitHub API org membership succeeds (requires token scope; heavier).

Re-check allowlist in:

- `proxy.ts` (coarse gate),
- `src/app/list/page.tsx`, `src/app/factory/page.tsx`,
- `src/app/factory/actions.ts` (`deployFactory`),
- any new shared `assertAuthorized()` used by future APIs.

### Routing migration

- Move `src/app/page.tsx` notes entry to `src/app/list/page.tsx`.
- Implement new `src/app/page.tsx` as auth entry.
- Add redirect from old bookmarks: optional `next.config` redirect `/` → only when authenticated is wrong — **do not** add a global `/` → `/list` redirect without auth; unauthenticated `/` stays login.

### Remove legacy auth

Delete or rewrite:

- `src/app/factory/login/page.tsx`
- `loginFactory` in `src/app/factory/actions.ts`
- Password-specific exports in `src/lib/factory/auth.ts` (`FACTORY_COOKIE`, `sessionToken`, `dashboardSecret`, `loginFactory` callers) — replace with thin re-exports from `src/lib/auth/*` or inline session checks.

Update `FACTORY.md` required secrets: drop `FACTORY_DASHBOARD_SECRET`; add Auth.js vars and allowlist.

### `deployFactory` Server Action

Replace `isDashboardAuthorized()` with `requireAuthorizedSession()` (same allowlist as pages). Unauthorized → throw or return error; no password fallback.

### Playwright `webServer` env (`playwright.config.ts`)

- Remove filtering of `FACTORY_DASHBOARD_SECRET`.
- Pass `AUTH_SECRET`, allowlist, and test-bypass vars needed for e2e (see test notes).

### Environment matrix

| Variable | Local | Production (Vercel) |
|----------|-------|-------------------|
| `AUTH_URL` | `http://localhost:3000` | `https://notes.iswanjumat.com` |
| `AUTH_SECRET` | random 32+ bytes | GitHub Actions / Vercel secret |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | OAuth app | same app or prod client |
| Allowlist env | team logins | same |

### Local development and QA (where to set env)

Next.js reads env from the **repository root**. For local dev and manual QA:

| File | Use |
|------|-----|
| **`.env.local`** | Real secrets on your machine (gitignored via `.env*` in `.gitignore`). **This is where you set Auth.js vars today.** |
| **`.env.example`** | Committed template with empty/placeholder values (implementation PR should add `!.env.example` to `.gitignore` or equivalent so the file can be tracked). |

**Required for interactive GitHub login (`pnpm dev`):**

```bash
# .env.local (do not commit)

# Auth.js — https://authjs.dev/getting-started/deployment#environment-variables
AUTH_SECRET=                          # openssl rand -base64 32
AUTH_URL=http://localhost:3000        # must match the URL you open in the browser
AUTH_GITHUB_ID=                         # GitHub OAuth App Client ID
AUTH_GITHUB_SECRET=                   # GitHub OAuth App Client Secret

# Allowlist (example; names TBD in implementation)
AUTH_ALLOWED_GITHUB_LOGINS=iswanj
```

**GitHub OAuth app (local):**

1. GitHub → **Settings** → **Developer settings** → **OAuth Apps** → **New OAuth App** (or edit an existing app).
2. **Homepage URL:** `http://localhost:3000`
3. **Authorization callback URL:** `http://localhost:3000/api/auth/callback/github`
4. Copy **Client ID** → `AUTH_GITHUB_ID`, generate **Client secret** → `AUTH_GITHUB_SECRET`.

Use the same callback path in production with `https://notes.iswanjumat.com` as the host (second callback URL on the same app, or a separate production OAuth app).

**`AUTH_SECRET`:** Generate once per environment, e.g. `openssl rand -base64 32`. Never commit it.

**`AUTH_URL`:** Must be the canonical origin users hit (local: `http://localhost:3000`; prod: `https://notes.iswanjumat.com`). Auth.js uses it for callbacks and CSRF.

**Playwright / factory QA (no interactive GitHub):** The implementation should document passing env into the dev server started by `playwright.config.ts` `webServer.env` (today it forwards most `process.env`). Minimum for automated tests:

- `AUTH_SECRET`, allowlist vars (same as dev).
- `E2E_AUTH_SECRET` — shared secret for the test session endpoint (see **Test notes**); set in CI secrets or your shell when running `pnpm test:e2e` locally.

`FACTORY_GITHUB_TOKEN` remains separate (factory board loads issues from GitHub API); it is unrelated to user login OAuth.

**Production (Vercel):** **Project → Settings → Environment Variables** — same variable names, with production `AUTH_URL` and secrets. Do not set `E2E_AUTH_SECRET` in production.

### Security

- Never expose `AUTH_GITHUB_SECRET` or `AUTH_SECRET` to the client bundle.
- `callbackUrl` must reject `//evil.com`, `https://`, and encoded bypasses.
- Test session bypass route/action must be compiled out or return 404 in production.

### Unit tests (encouraged)

- `sanitizeCallbackUrl` cases: default, valid `/factory`, reject external URLs.
- `isUserAllowed` with fixture env strings.

## Test notes

Playwright (`pnpm test:e2e`). Split auth from notes:

### Test session (required for CI / factory QA)

Interactive GitHub OAuth is not feasible in headless CI or factory QA VMs. Implement **one** of:

- **Preferred:** `src/app/api/test/auth/route.ts` that sets a valid Auth.js session cookie only when `process.env.E2E_AUTH_SECRET` is set and the request includes a matching secret header/body; route returns **404** when unset or in production. **`proxy.ts` must treat `/api/test` as public** (see Request boundary) so this endpoint is not redirected to `/` before it runs. Playwright `globalSetup` or `beforeEach` calls it once per context.
- **Alternative:** Auth.js **Credentials** provider registered only when `E2E_AUTH_SECRET` is set, accepting a fixed test login that maps to an allowlisted user.

Document required env in spec PR and `.env.example`: `E2E_AUTH_SECRET`, `AUTH_SECRET`, allowlist including a test login if using Credentials.

### Files

| File | Purpose |
|------|---------|
| `e2e/auth.spec.ts` | New: logged-out `/`, redirect from `/list` and `/factory`, login UI, callbackUrl in URL |
| `e2e/notes.spec.ts` | Change `goto('/')` → `goto('/list')`; use authenticated `storageState` from setup |
| `e2e/factory-board.spec.ts` | Authenticated setup; unauthenticated test for redirect; home smoke uses `/list` |
| `e2e/auth.setup.ts` | Optional: create `storageState` via test session endpoint |

### Scenario table

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| A1 | Login screen | Fresh context → `goto('/')` | **Continue with GitHub** visible; no password field |
| A2 | Protect list | Fresh context → `goto('/list')` | URL is `/` with `callbackUrl` containing `/list` |
| A3 | Protect factory | Fresh context → `goto('/factory')` | Redirect to `/` with `callbackUrl` for `/factory` |
| A4 | Authorized notes | Auth setup → `goto('/list')` | T1–T8 from spec #4 pass at `/list` (keep debounce `waitForAutosave` ~600ms) |
| A5 | Factory board | Auth setup → `goto('/factory')` | **Task board** visible (skip pipeline row if no PR on board, as today) |
| A6 | Sign out | Auth setup → `/list` → sign out | Land on `/`; `/list` redirects to login |
| A7 | Open redirect | Manually hit `/api/auth/signin?callbackUrl=https://evil.com` or app equivalent | User ends on `/list` or safe path only |
| A8 | Deny allowlist (optional in CI) | Session for non-allowlisted user via test endpoint flag, second test identity, or unit tests on `isUserAllowed` | Access denied + sign out; Server Action unauthorized. QA may skip A8 in Playwright when only one test user is configured; cover deny path with unit tests or manual QA. |

**Debounced save:** Unchanged from spec #4 — wait ~600ms or assert list preview before reload in T3/T4/T6.

**Markers:** QA agent runs full `e2e` per factory QA skill; auth setup must work without `FACTORY_DASHBOARD_SECRET`.

Optional: unit tests for `callback-url` and allowlist with `pnpm test`.

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope