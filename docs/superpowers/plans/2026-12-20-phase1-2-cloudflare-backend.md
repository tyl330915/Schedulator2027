# Phase 1–2 Cloudflare Backend Implementation Plan

> **For agentic workers:** Execute tasks in order; steps use checkbox (`- [ ]`) syntax.

**Goal:** Local Cloudflare Pages Functions + D1 + backup Worker scaffold matching Phases 1–2 of `scheduling-cloudplan.md`.

**Architecture:** Static Pages site on root, Functions under `functions/`, shared logic under `functions/_lib/`, D1 via migrations, separate cron Worker under `workers/backup/`.

**Tech Stack:** Wrangler 4, Cloudflare Pages Functions (ESM), D1 SQLite, R2, WebCrypto, Node 24 (`node:sqlite` in tests).

---

### Task 1: Tests first

**Files:** Create `tests/backend.api.test.js`, `tests/backupWorker.test.js`.

- [ ] Build a D1 adapter over `node:sqlite` (`prepare().bind().first()/all()/run()` + `batch`), applying `migrations/0001_initial.sql`.
- [ ] Generate an RSA keypair in tests, export a JWK with `kid: 'test-key-1'`, sign Access-style JWTs (`email`, `aud`, `iss`, `exp`), mock `fetch` for the JWKS URL.
- [ ] API tests: invalid key/body (400), missing/expired/bad-aud/bad-signature JWT (401), unknown user (403), viewer read ok/write 403, editor create/update, stale version conflict (409 with current doc), cross-department denial, admin cross-department + admin endpoints, audit rows/detail, export shape.
- [ ] Worker tests: successful `backup-YYYY-MM-DD.json` write with parsed payload; R2 failure triggers `ALERT_WEBHOOK_URL` POST and rejects; `default.scheduled` exists.
- [ ] Run tests; expect module-not-found failures (RED).

### Task 2: Tooling, config, migration

**Files:** Create `package.json`, `.gitignore`, `.dev.vars.example`, `wrangler.toml`, `migrations/0001_initial.sql`.

- [ ] `package.json` with scripts (`test`, `cf:dev`, `cf:migrate:local`, `cf:migrate:remote`, `cf:deploy`, `cf:backup:deploy`) and `wrangler` devDependency; run `npm install`.
- [ ] `.gitignore`: `node_modules/`, `.wrangler/`, `.dev.vars`, `*.bak`.
- [ ] D1 migration with the four tables, indexes, and CHECK constraints from the design.
- [ ] `wrangler.toml` Pages config with `pages_build_output_dir = "."` and `DB` binding placeholder.

### Task 3: Backend implementation

**Files:** Create `functions/_lib/{http,keys,access,users,audit,api}.js` and route wrappers `functions/api/doc.js`, `functions/api/admin/schedules.js`, `functions/api/admin/export.js`.

- [ ] `keys.js`: strict key regex, `parseDocKey`, `parseTerm`.
- [ ] `access.js`: header/cookie token extraction, base64url decode, JWKS fetch+cache (`<team>/cdn-cgi/access/certs`), RS256 verify, `iss`/`aud`/`exp` checks, email claim; fail closed.
- [ ] `users.js`: `loadUser`, `canReadDepartment`, `canWriteDepartment`, email normalization.
- [ ] `audit.js`: `summarizeChanges`, `writeAudit`.
- [ ] `api.js`: handlers with status codes and response shapes from the spec; atomic conditional update/insert; audit after successful save; admin schedules/export.
- [ ] Route wrappers export `onRequestGet`/`onRequestPut`.
- [ ] Run `node tests/backend.api.test.js` — pass.

### Task 4: Backup Worker

**Files:** Create `workers/backup/wrangler.toml`, `workers/backup/src/index.js`.

- [ ] `backupKeyForDate` (UTC), `buildBackupPayload`, `runBackup` (R2 put, webhook alert on failure), `export default { scheduled }`.
- [ ] Worker config: main `src/index.js`, D1 binding placeholder, R2 binding `BACKUPS` bucket `schedulator-backups`, cron `0 7 * * *`.
- [ ] Run `node tests/backupWorker.test.js` — pass.

### Task 5: Docs, verification, commit

- [ ] Write docs in `docs/superpowers/{specs,plans}/2026-12-20-phase1-2-cloudflare-backend-*.md`.
- [ ] Append `changes.md` entry `## 73. ... (2026-12-20)`.
- [ ] `node --check` every touched JS; run all `tests/*.test.js`; `git add` explicit paths; commit and push to `origin master`.
