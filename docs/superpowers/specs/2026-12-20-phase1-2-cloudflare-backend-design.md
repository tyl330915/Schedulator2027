# Phase 1–2: Cloudflare Scaffold + Backend — Design

## Goal

Scaffold the Cloudflare Pages + D1 backend from `scheduling-cloudplan.md` Phases 1–2 locally (no Cloudflare login required): Wrangler configuration, D1 migration, Pages Functions API with Cloudflare Access JWT auth, per-department permissions, audit logging, admin endpoints, and a scheduled backup Worker. Account-level commands (login, D1/R2 creation, deploy, Access setup) remain for the user.

## Files

- `package.json`, `package-lock.json`, `.gitignore`, `.dev.vars.example`: Wrangler devDependency + scripts (`test`, `cf:dev`, `cf:migrate:local`, `cf:migrate:remote`, `cf:deploy`, `cf:backup:deploy`).
- `wrangler.toml`: Pages config (`pages_build_output_dir = "."`) with D1 binding `DB` (placeholder `database_id`).
- `migrations/0001_initial.sql`: `documents`, `users`, `user_departments`, `audit_log` + indexes and CHECK constraints.
- `functions/api/doc.js`, `functions/api/admin/schedules.js`, `functions/api/admin/export.js`: thin Pages Functions route wrappers.
- `functions/_lib/`:
  - `http.js` — JSON/error responses.
  - `keys.js` — document key parsing/validation (`DEPT/schedule/<Fall|Spring|Summer> <YYYY>`, `DEPT/courses`, `DEPT/faculty`).
  - `access.js` — Cloudflare Access JWT verification (RS256 via WebCrypto + JWKS cache, issuer/audience/expiry checks, `Cf-Access-Jwt-Assertion` header with `CF_Authorization` cookie fallback).
  - `users.js` — `users`/`user_departments` lookup, normalized emails, `canReadDepartment`/`canWriteDepartment`/admin check. Not in `users` → no access.
  - `audit.js` — `summarizeChanges()` and audit row insert.
  - `api.js` — `handleGetDoc`, `handlePutDoc`, `handleAdminSchedules`, `handleAdminExport`.
- `workers/backup/wrangler.toml` + `workers/backup/src/index.js` — cron Worker bound to D1 (`DB`) and R2 (`BACKUPS`); optional `ALERT_WEBHOOK_URL`.
- `tests/backend.api.test.js`, `tests/backupWorker.test.js` — Node tests using in-memory `node:sqlite` with the real migration SQL, real WebCrypto RSA keys + mocked JWKS fetch, and a fake R2 bucket.

## API contract

- `GET /api/doc?key=...` → 200 `{key, department, kind, json, version, updated_by, updated_at}`; 404 if absent.
- `PUT /api/doc?key=...` body `{version, json}` → optimistic concurrency:
  - `version: 0` creates version 1; stale/missing version → 409 with the current document (or `json: null, version: 0` if gone).
  - 200 `{key, department, kind, version: new, updated_by, updated_at}`; 1,000,000-byte document limit → 413.
  - Audit row (`action` `create`/`save`) with JSON detail summarizing changed top-level keys/counts.
- `GET /api/admin/schedules?term=Fall 2027` (admin) → `{term, schedules: [...]}` sorted by department.
- `GET /api/admin/export` (admin) → JSON attachment `{exported_at, exported_by, documents, users, user_departments}`.
- Auth/permission failures: 401 (missing/invalid token or missing Access config), 403 (not in `users`, wrong department, viewer write), 400 invalid key/body/term.

## Backup Worker

- Cron `0 7 * * *` (UTC) writes `backup-YYYY-MM-DD.json` to R2 with documents/users/user_departments; on error logs and POSTs JSON to `ALERT_WEBHOOK_URL` if set, then rethrows.

## Verification

New tests cover JWT accept/reject, permission matrix, create/update/conflict, audit details, admin endpoints, key/body validation, and backup success/failure. Existing suites still pass; `changes.md` entry #73; commit and push.
