# Spec: feat: replace dual inputs with BlockNote WYSIWYG editor and migrate storage to Turso

- Issue: #14
- Author: Lead engineer agent
- Status: draft

## Goal

Upgrade the notes experience at `/list` from separate title/body plain-text fields backed by IndexedDB (Dexie) to a single **BlockNote** WYSIWYG surface (Notion-style blocks, emojis, rich Markdown, inline images). Persist notes on the server in **Turso** (`@libsql/client`) with **application-level AES-256-GCM** encryption for note payloads, scoped to the signed-in GitHub user from the existing Auth.js gate (#16). Provide a one-time **import path** for legacy browser-only notes. Secrets (`TURSO_*`, encryption keys, object-storage credentials) stay server-only; clients never receive decryption keys or Turso tokens.

## Scope

In scope:

- Replace `NoteEditor` title input + body textarea with one **BlockNote** editor (dynamic import, `ssr: false`, Client Component only).
- **Derive list title** from editor content (first top-level heading block, else first non-empty line, else **Untitled**); remove the dedicated title field.
- **Server persistence** via Next.js **Server Actions** (preferred) and/or route handlers; remove Dexie/IndexedDB as the source of truth for notes.
- Turso schema + migrations (SQL checked into repo); parameterized queries only; TLS for remote Turso URLs.
- **Encrypted storage envelope** for note body data (`blocks_json` + exported Markdown/MDX-compatible string + image reference metadata) using AES-256-GCM, with per-row `iv`, `key_version`, and support for multiple key versions (rotation-ready).
- Plaintext **`title_derived`** and **`snippet_derived`** columns for list UI without decrypting every row (documented tradeoff; full body remains in the ciphertext envelope).
- **Image uploads**: validated `POST` route, binaries in object storage (S3-compatible / R2 in production; local filesystem adapter for dev/e2e), URLs served back to BlockNote; delete note removes Turso row and **best-effort** cleanup of that note’s uploaded images.
- **Markdown round-trip**: save using BlockNote `blocksToMarkdownLossy` (or current API equivalent); reopen with `tryParseMarkdownToBlocks` plus retained `blocks_json` when present; document known lossy cases in code comments.
- **Legacy migration UX**: detect prior IndexedDB notes; offer import to Turso (per user session) then clear local DB / set completion flag; allow dismiss (“keep local only” with warning that server is canonical).
- Update **`e2e/notes.spec.ts`** for BlockNote + server persistence; add E2E reset helper and Turso/encryption env for Playwright `webServer`.
- Update **`.env.example`** and README deployment notes for Turso, encryption, and image storage.
- Factory board (`/factory`) and Auth.js flows unchanged except any shared env documentation.

Out of scope:

- New authentication providers, RBAC, per-note sharing, or org-wide note libraries beyond “notes belong to the logged-in GitHub user.”
- Real-time collaboration / CRDT sync.
- Executing MDX components on pages; only storing MDX-compatible Markdown strings.
- Turso Cloud BYOK (Pro+); document as future infra migration with re-encryption job, not implemented here.
- Full-text search across decrypted note bodies.
- Playwright in GitHub Actions CI (still local + factory QA gate); optional follow-up workflow is not part of this issue.

## Acceptance criteria

1. **Single WYSIWYG surface** — Given an authorized session on `/list`, when the user selects or creates a note, then exactly one BlockNote editing surface is shown (no separate title field), the editor is client-only (no SSR of BlockNote DOM), and the browser console shows no React hydration errors attributable to the editor on load.

2. **Rich formatting** — Given the editor focused, when the user applies heading, bullet/numbered list, block quote, code block, table (via BlockNote UI or Markdown shortcuts), and inserts an emoji, then the content is visible in the editor and survives save/reopen.

3. **Image upload** — Given a supported image file (JPEG/PNG/WebP/GIF within configured max size), when the user uploads via the editor, then the server validates MIME and size, stores the binary in configured storage, returns a stable HTTPS URL (or same-origin URL in dev), and the image renders in the block; oversize or wrong MIME is rejected with user-visible error and no Turso write for the image.

4. **Server persistence** — Given edits in the editor, when autosave completes (see implementation notes), then a Turso row exists for the note scoped to **`session.user.id`**, `updated_at` advances, and reloading `/list` shows the same content without corruption.

5. **Encryption at rest (app layer)** — Given `NOTES_ENCRYPTION_ACTIVE_KEY_VERSION` and the matching `NOTES_ENCRYPTION_KEY_V*` env var are set, when a note is saved, then the Turso row stores ciphertext + iv + key_version for the encrypted envelope, **`title_derived` / `snippet_derived` may be plaintext** for list UI, Turso auth token and encryption keys are not present in client bundles (verify via build: no `TURSO_*` / `NOTES_ENCRYPTION_*` in client chunks), and full-body decrypt-on-read occurs only on the server (e.g. `getNote`), not for list.

6. **Delete** — Given a note with images, when the user confirms delete, then the Turso note row is removed, associated image objects are deleted or marked for cleanup per implementation, and the list updates accordingly after reload.

7. **Legacy migration** — Given IndexedDB still contains MVP notes and migration not completed, when the user opens `/list`, then a modal or banner offers import; on confirm, notes appear in the server-backed list with reasonable mapping (old `title` → heading or first line, old `content` → paragraph/body Markdown); on success, local IndexedDB notes are cleared or migration flag set so the prompt does not repeat.

8. **IndexedDB removal** — Given a successful deploy, when searching product code paths, then Dexie is not used for note CRUD (dependency may be removed); no code path treats IndexedDB as canonical storage after migration flag is set.

9. **Auth regression** — Given unauthenticated requests, when calling note Server Actions or upload API, then they fail closed (redirect or 401/403); allowlist rules from #16 still apply.

10. **Factory regression** — Given an authenticated Playwright context, when visiting `/factory`, then the task board still loads (existing `e2e/factory-board.spec.ts`).

## UI notes

### Layout (unchanged structure)

- Keep `/list` master–detail: left list, right editor; header with **Notes**, **New Note**, user menu, factory link (#16).
- **Delete** remains outside the editor toolbar (header row or editor chrome) with existing `DeleteNoteDialog` pattern.

### List item content

| Field | Source |
|-------|--------|
| Title | `title_derived` from server (same rules as `displayTitle`: trim; empty → **Untitled**) |
| Snippet | Plaintext `snippet_derived` from server (computed on save from editor plaintext/Markdown using existing `snippet()` rules, max ~100 chars; same column as list query—no per-row decrypt for list) |
| Updated | `updated_at` formatted like today (`formatUpdatedAt`) |
| Order | `updated_at` descending |

### BlockNote editor

- Minimum editor height similar to current textarea (~280px mobile / flex on desktop).
- Placeholder when empty (e.g. “Start writing…”).
- Slash menu / formatting toolbar per BlockNote defaults; theme aligned with existing zinc light/dark tokens.
- **Focus after New Note**: focus inside the BlockNote root contenteditable (not a removed title field).

### Loading / empty / error

1. **Loading** — “Loading notes…” until first server list fetch completes (copy may match existing test string).
2. **Empty list** — “No notes yet” + **New Note**.
3. **Save error** — Non-blocking inline message near editor (network/Turso failure); editor content retained locally in React state until retry succeeds.
4. **Upload error** — Toast or inline alert; editor remains editable.

### Migration modal

- `role="dialog"` with title such as **Import browser notes**
- Body explains notes will be copied to the server and local-only copies removed on success.
- Actions: **Import** (primary), **Not now** (secondary), optional **Don’t ask again** if dismissing without import (still allow server notes).

### Accessibility

- Editor region: `aria-label` e.g. **Note content** on a wrapping `section`.
- List: preserve `ul` / `button` list items with `aria-current` on selection.
- Delete dialog: unchanged accessible names **Confirm delete** / **Cancel**.
- Keyboard: list navigation and **New Note** reachable; BlockNote native keyboard shortcuts for formatting.

## Implementation notes

### Dependencies

Add (versions chosen by implementer; pin in `package.json`):

- `@blocknote/core`, `@blocknote/react`, and a matching UI package (e.g. `@blocknote/mantine` or documented BlockNote + Tailwind setup).
- `@libsql/client` for Turso.
- Remove `dexie` once IndexedDB path is removed (or keep briefly only for migration reader).

Read `node_modules/next/dist/docs/` before App Router Server Actions + dynamic imports.

### Environment variables

Commit **`.env.example`** entries (values empty); document local vs production:

| Variable | Where set | Purpose |
|----------|-----------|---------|
| `TURSO_DATABASE_URL` | Server only; Vercel env; Playwright `webServer.env` | `libsql` URL (`libsql://…` remote or `file:./.data/notes.db` local) |
| `TURSO_AUTH_TOKEN` | Server only; empty for `file:` URLs | Turso auth |
| `NOTES_ENCRYPTION_ACTIVE_KEY_VERSION` | Server; default `1` | Active key id |
| `NOTES_ENCRYPTION_KEY_V1` (and `V2`, …) | Server; **never** client | Base64-encoded 32-byte AES keys |
| `NOTES_IMAGE_STORAGE` | Server | `local` or `s3` |
| `NOTES_LOCAL_UPLOAD_DIR` | Server | Directory for local adapter (default `.data/uploads`) |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT` (optional) | Server; production | S3/R2 uploads |
| `NOTES_MAX_IMAGE_BYTES` | Server optional | Default e.g. 5_242_880 (5 MiB) |

Keep existing Auth.js and E2E vars separate (`AUTH_*`, `E2E_AUTH_SECRET` — user session vs `FACTORY_GITHUB_TOKEN` — factory API).

**Playwright** (`playwright.config.ts` `webServer.env`): set `TURSO_DATABASE_URL=file:./.data/e2e-notes.db`, generate or fix a test `NOTES_ENCRYPTION_KEY_V1`, `NOTES_IMAGE_STORAGE=local`, and run DB migrate before dev server if needed.

**Encryption required:** Production and Playwright `webServer` must set `NOTES_ENCRYPTION_KEY_V*` for the active `NOTES_ENCRYPTION_ACTIVE_KEY_VERSION`. When `TURSO_DATABASE_URL` is configured, the server must **fail fast at startup** (or first notes module import) if the active encryption key is missing—do not persist notes in plaintext.

### Database and encryption setup (operator guide)

Copy values into **`.env.local`** for development or **Vercel → Project → Settings → Environment Variables** for production. Never commit secrets; see [`.env.example`](../../.env.example) for variable names only.

Free-tier Turso does **not** include self-service BYOK; use **app-layer** encryption (`NOTES_ENCRYPTION_KEY_*`) on top of Turso storage.

#### 1. Generate note encryption keys (required)

AES-256-GCM needs a **32-byte** key per version, stored as **base64** in `NOTES_ENCRYPTION_KEY_V{version}`.

```bash
openssl rand -base64 32
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Example (generate your own; do not reuse placeholders in production):

```env
NOTES_ENCRYPTION_ACTIVE_KEY_VERSION=1
NOTES_ENCRYPTION_KEY_V1=<paste output here>
```

**Rotation (later):** add `NOTES_ENCRYPTION_KEY_V2`, set `NOTES_ENCRYPTION_ACTIVE_KEY_VERSION=2`, keep `V1` until a re-encryption job runs (out of scope for #14).

#### 2. Local development (SQLite file, no Turso Cloud)

Data lives under `.data/` (gitignored). Leave `TURSO_AUTH_TOKEN` empty for `file:` URLs.

```bash
mkdir -p .data
```

```env
TURSO_DATABASE_URL=file:./.data/notes.db
TURSO_AUTH_TOKEN=
NOTES_ENCRYPTION_ACTIVE_KEY_VERSION=1
NOTES_ENCRYPTION_KEY_V1=<from step 1>
NOTES_IMAGE_STORAGE=local
NOTES_LOCAL_UPLOAD_DIR=.data/uploads
```

#### 3. Turso Cloud (production / shared dev)

1. Install the CLI: [Turso installation](https://docs.turso.tech/cli/installation).
2. Create a database and credentials:

```bash
turso auth login
turso db create my-notes --location <nearest-region>   # e.g. sjc, iad, fra
turso db show my-notes --url
turso db tokens create my-notes
```

3. Set env (production example):

```env
TURSO_DATABASE_URL=libsql://my-notes-<org>.turso.io
TURSO_AUTH_TOKEN=<token from tokens create>
NOTES_ENCRYPTION_ACTIVE_KEY_VERSION=1
NOTES_ENCRYPTION_KEY_V1=<from step 1>
NOTES_IMAGE_STORAGE=s3
S3_BUCKET=…
S3_REGION=auto
S3_ACCESS_KEY_ID=…
S3_SECRET_ACCESS_KEY=…
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
```

Turso uses TLS for `libsql://` URLs. Application code must use **parameterized** SQL only. Optional inspect: `turso db shell my-notes`.

When `NOTES_IMAGE_STORAGE=s3`, use S3 or **Cloudflare R2** (S3-compatible API + `S3_ENDPOINT`).

#### 4. Apply schema

Implementation ships SQL (e.g. `src/lib/notes/migrations/001_initial.sql`) and:

```bash
pnpm notes:migrate
```

Run **once per environment** (local file DB, Turso Cloud, first production deploy) before `pnpm dev` / deploy. Alternative: `turso db shell my-notes < path/to/001_initial.sql`. Same DDL as [Turso schema](#turso-schema-suggested) below.

#### 5. Playwright / e2e

In `playwright.config.ts` `webServer.env` (isolated DB + fixed test key only):

```env
TURSO_DATABASE_URL=file:./.data/e2e-notes.db
NOTES_ENCRYPTION_KEY_V1=<fixed test key, not production>
NOTES_IMAGE_STORAGE=local
```

#### 6. Vercel checklist

| Variable | Notes |
|----------|--------|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Production; Preview too if previews share the notes DB |
| `NOTES_ENCRYPTION_*` | Production (+ Preview if using remote DB) |
| `NOTES_IMAGE_STORAGE`, `S3_*` | Production: object storage; local dev: `local` |

Redeploy after env changes. Do not use `NEXT_PUBLIC_*` for any of these. `README.md` includes a quick start linked to this section (extend in the implementation PR if deploy steps change).

### Turso schema (suggested)

```sql
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL,
  title_derived TEXT NOT NULL,
  snippet_derived TEXT NOT NULL DEFAULT '',
  ciphertext BLOB NOT NULL,
  iv BLOB NOT NULL,
  key_version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX notes_user_updated ON notes(user_github_id, updated_at DESC);

CREATE TABLE note_images (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  user_github_id TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);
```

- Apply migrations via a small script or boot-time check (`src/lib/notes/migrate.ts`).

### Encryption envelope

Server-only module `src/lib/notes/crypto.ts`:

- Algorithm: **AES-256-GCM**; random 12-byte IV per write; auth tag included in ciphertext blob layout (document byte layout).
- Payload JSON (UTF-8, then encrypt): `{ markdown: string, blocksJson?: string, imageIds?: string[] }`.
- `encrypt(payload, keyVersion)` / `decrypt(row)` using `NOTES_ENCRYPTION_KEY_V{version}`.
- **Rotation**: new writes use `NOTES_ENCRYPTION_ACTIVE_KEY_VERSION`; decrypt uses row’s `key_version`. Future re-encryption job out of scope but comment in crypto module.

### Repository / Server Actions

| Module | Role |
|--------|------|
| `src/lib/notes/turso.ts` | Singleton `@libsql/client`; server-only import guard |
| `src/lib/notes/crypto.ts` | Encrypt/decrypt envelope |
| `src/lib/notes/notes-service.ts` | CRUD with `user_github_id` scoping from session |
| `src/lib/notes/title.ts` | Derive `title_derived` and `snippet_derived` from Markdown/blocks on save |
| `src/lib/notes/images/storage.ts` | `LocalImageStorage` / `S3ImageStorage` interface |
| `src/app/notes/actions.ts` | `"use server"` — `listNotes`, `getNote`, `createNote`, `saveNote`, `deleteNote`, `importLegacyNotes` |
| `src/app/api/notes/images/route.ts` | `POST` multipart upload; session + allowlist |

Replace `src/lib/notes/notes-repository.ts` Dexie implementation with server action calls from client components (thin client wrapper optional).

**Authorization**: Every action calls `requireAuthorizedSession()` (or equivalent) and scopes rows by **`session.user.id`** — the GitHub numeric user id string set from Auth.js `token.sub` (same identifier family as `AUTH_ALLOWED_GITHUB_IDS` in `src/lib/auth/allowlist.ts`). Store it in `user_github_id`.

### Create note before edit/upload

**New Note** must call the `createNote` Server Action **immediately** when activated (same as today’s client flow with IndexedDB), select the returned id, then mount the BlockNote editor. Image `POST` requires a persisted `noteId`; do not defer row creation until first autosave.

### BlockNote integration

- `src/components/notes/block-note-editor.tsx` — `"use client"`; dynamic import wrapper:

  ```ts
  const BlockNoteEditor = dynamic(() => import("./block-note-editor-inner"), { ssr: false });
  ```

- Inner component creates `useCreateBlockNote`, loads initial content from `blocksJson` if present else `tryParseMarkdownToBlocks(markdown)`.
- On change (debounced ~500–800ms): serialize blocks → Markdown + JSON string → `saveNote` Server Action.
- **Image upload handler**: POST `FormData` to `/api/notes/images` with `noteId`; return URL for BlockNote `uploadFile` API.

### Autosave timing

- Debounce **500–800 ms** after last change; cancel pending on unmount/switch note (flush optional on note switch — implementer should flush save when `selectedId` changes).
- Client shows no required **Save** button.

### Legacy IndexedDB migration

- Reuse read-only Dexie schema from MVP (`MyNotesDB` / `notes` store) in `src/lib/notes/legacy-import.ts`.
- `importLegacyNotes` action: accept array of `{ id, title, content, updatedAt }`, map to Markdown (`# title\n\ncontent`), create server notes (new ids or preserve ids if UUID — prefer **new server ids**, keep mapping in response only).
- Client: `localStorage` key `notes-migration-prompt-v1` / `notes-migration-done-v1`.
- After success: `Dexie.delete()` or clear store.

### Request boundary

- Ensure `src/proxy.ts` treats `/api/notes/*` as **protected** (session required), except no change to `/api/test/*` when E2E enabled.

### Image URL serving

- **Local**: serve via `GET /api/notes/images/[id]` (authorized, same user) or static route under `/uploads/...` with auth check — **must not** expose other users’ files.
- **S3**: public CDN URL or signed URLs (signed preferred if bucket private).

### Lossy Markdown edges

Document in `block-note-editor.tsx` or `notes-service.ts`: tables, custom blocks, and nested structures may lose fidelity on Markdown-only round trip; **`blocks_json` in the envelope is source of truth** for reopening; Markdown is for export/interop.

### Files likely touched

- `src/components/notes/note-editor.tsx` — replace or rename to BlockNote wrapper.
- `src/components/notes/notes-app.tsx` — server list fetch, migration modal, remove Dexie imports.
- `src/lib/notes/db.ts`, `dexie` usage — remove after migration.
- `src/lib/notes/types.ts` — adjust `Note` shape returned to client (markdown/blocks fields decrypted server-side; client receives safe DTO).
- `e2e/notes.spec.ts` — new selectors and waits.
- `e2e/factory-board.spec.ts` — only if copy/landmarks change.
- `.gitignore` — `.data/` for local DB/uploads.
- **`README.md`** — Deployment checklist (implementation PR): Turso URL/token, encryption key generation, image storage mode, Vercel env vars, local `file:` dev setup.

### Future: Turso BYOK

Comment in `crypto.ts` or `README`: migrating to Turso-managed encryption requires decrypt-with-app-key → re-encrypt or plaintext load → Turso BYOK, **not** nesting app ciphertext inside BYOK without a migration job.

## Test notes

### Playwright (`pnpm test:e2e`)

**Auth**: Existing `auth.setup.ts` + `/list` routes (no change to sign-in flow).

**E2E-only reset** (recommended): `POST /api/test/notes/reset` guarded like `/api/test/auth` (`E2E_AUTH_SECRET`, non-production) truncates Turso tables and local upload dir. Call in `test.beforeEach` for isolation.

**BlockNote interaction**: Prefer stable `data-testid="note-editor"` on wrapper; type content with `keyboard`; for headings use Markdown shortcut (e.g. `# Title` + Enter) or toolbar role buttons from BlockNote.

**Autosave / server round-trip** (flake avoidance):

- After typing, wait **≥900 ms** or wait for network idle / response from Server Action if instrumented.
- Before `page.reload()`, assert list snippet/title already updated (implies save completed).

| ID | Scenario | Steps | Expected |
|----|----------|-------|----------|
| T1 | Initial empty load | Reset DB → `goto('/list')` | **New Note** visible; empty message; no starter page heading |
| T2 | Create + heading title | New note → type `# My first note` + body line | List shows **My first note**; snippet shows body text |
| T3 | Server persistence | T2 → wait autosave → reload | Same title and body visible in editor |
| T4 | Ordering | Two notes, edit second with new content | Second sorts above first by `updated_at` |
| T5 | Untitled | New note, body only (no heading) | List shows **Untitled** |
| T6 | Delete confirm | Create → Delete → confirm → reload | Note absent |
| T7 | Delete cancel | Create → Delete → cancel | Note remains |
| T8 | Multi-select | Two notes, switch list selection | Editor content matches |
| T9 | Rich block | Add fenced code block or quote | After reload, block still present (via blocks_json) |
| T10 | Image upload | Attach small PNG via editor | Image visible; reject file over `NOTES_MAX_IMAGE_BYTES` (default 5 MiB) in unit or API test |
| T11 | Migration | Seed IndexedDB in `page.evaluate` before load | Import dialog → import → note on server list |
| T12 | Factory regression | `goto('/factory')` | Task board visible |

**Unit tests** (`pnpm test`):

- `crypto.ts` encrypt/decrypt round-trip with fixed key.
- `title.ts` derivation cases (heading, plain line, empty).
- Upload MIME/size validation helper.
- Optional: Markdown title derivation from fixtures.

**What not to e2e**: Turso TLS, real S3 (use local adapter); encryption key rotation (unit test only).

## Review checklist

- Spec matches the issue
- Acceptance criteria are testable
- No extra scope
