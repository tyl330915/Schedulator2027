# Migration Plan: Scheduling App to Cloudflare Pages + D1

## Summary

Move the vanilla-JS scheduling app from browser localStorage to Cloudflare, with shared data, required login, department-level access, and automated backups.

**Design decisions**

| Area | Decision |
|---|---|
| Hosting | Cloudflare Pages (front end) + Pages Functions (API) |
| Data | D1, one JSON document per department/semester store, plus per-department Course List and Faculty List documents |
| Login | Cloudflare Access (Zero Trust) with Google; one-time email PIN for anyone without a Google account |
| Permissions | Enforced in the API, per department (viewer or editor), plus an admin flag that sees everything |
| Users | Roughly 4 or 5; the app owner administers users |
| Address | `*.pages.dev` for now; custom domain later |
| Backups | D1 Time Travel, nightly export to R2, weekly off-Cloudflare copy |
| Out of scope for now | Rooms list (can be added later as one more document per department) |

**Document naming (proposed)**

- `COR/schedule/Spring 2027`
- `COR/courses`
- `COR/faculty`

---

## Phase 0: Prepare the existing app (no Cloudflare yet)

1. **Back up everything.** Add an "Export all data" button that downloads every localStorage key as one JSON file. This is the input for the import and your safety net.
2. **Centralize storage access.** Find every `localStorage.getItem/setItem/removeItem` call and route them through one `storage.js` module (`load(key)`, `save(key, data)`). Confirm the app still works.
3. **Make `storage.js` async.** Return promises (still backed by localStorage) and add `await` at every call site. This is the most tedious step, and it is much easier to debug locally than mid-migration.
4. **Inventory the keys.** List every localStorage key (each department/semester store, each Course List, each Faculty List) and map each to the document naming scheme above.

## Phase 1: Set up Cloudflare

5. Create a Cloudflare account (if needed) and install **Wrangler**.
6. Create a **Pages project**, connected to a Git repo so each push deploys. Deploy the current front end as-is to confirm hosting works.
7. Create the **D1 database** with these tables:
   - `documents`: `key`, `department`, `kind`, `json`, `version`, `updated_by`, `updated_at`
   - `users`: `email`, `is_admin`
   - `user_departments`: `email`, `department`, `role` (viewer or editor)
   - `audit_log`: `at`, `user_email`, `action`, `document_key`, `detail`
8. Create the **R2 bucket** for backups, with a lifecycle rule that deletes files older than about 90 days.
9. Bind the D1 database to the Pages project.

## Phase 2: Build the backend

10. **API (Pages Functions):**
    - `GET /api/doc?key=...` loads a document and its version.
    - `PUT /api/doc?key=...` saves a document; requires the version you loaded and returns a conflict error if someone else saved first.
    - `GET /api/admin/schedules?term=...` returns all departments (admins only).
    - `GET /api/admin/export` downloads everything as JSON (admins only), for manual backups.
11. **Auth helper.** Validate the Cloudflare Access JWT on every request, extract the email, and look up the user's role. Every endpoint calls it first.
    - A person who passes Access but is not in the `users` table gets **no access**, never a default role.
    - Viewers can read, editors can read and write, admins can do everything.
12. **Audit logging.** Every save records who, when, which document, and what changed.
13. **Backup Worker.** A separate Worker with a **Cron Trigger** (Pages Functions cannot run on a schedule), bound to the same D1 database and R2 bucket:
    - Runs nightly and writes a dated JSON file (for example `backup-2027-01-15.json`) to R2.
    - Sends an alert or email if a run fails, since cron jobs otherwise fail silently.
14. **Test the API** with curl or Postman before touching the front end.

## Phase 3: Connect the front end

15. Change `storage.js` internals from localStorage to `fetch()` calls. Because Phase 0 made it async and centralized, this should be a change to one file.
16. **Optimistic updates.** The UI changes instantly on each drop, saves in the background, and reverts with a short message if the server rejects the save.
17. **Version conflicts.** If a save is rejected because someone else saved first, reload that document and tell the user.
18. **Periodic refresh** (about every 30 seconds) so users see each other's changes.
19. Build the **admin all-departments view** on the admin endpoint.

## Phase 4: Lock it down

20. Set up **Cloudflare Zero Trust / Access** with Google as the identity provider, plus one-time email PIN for anyone without a Google account.
21. Create the Access application so it covers the main address **and** the wildcard preview URLs (`*.yourproject.pages.dev`), so there is no side door.
22. Add each user's email to the Access allow-list **and** to the `users` / `user_departments` tables. Adding a person is always two steps; removing a person is also two.
23. **Test the negative cases by calling the API directly, not only through the UI:**
    - A user cannot read or write a department they are not assigned to.
    - A viewer cannot save.
    - A logged-out request is rejected.
    - A person in Access but not in the tables gets no access.

## Phase 5: Backups and import

24. **Off-Cloudflare copy.** Set up a weekly job (for example a GitHub Actions workflow running `wrangler d1 export`) that saves a copy somewhere you control, such as a private repo, cloud drive, or your own computer.
25. Write a **one-time import script** that reads the exported JSON and inserts each document into D1 (via Wrangler or a temporary admin-only endpoint, removed afterward).
26. Import into a **staging copy** first (separate D1 database and Pages preview deployment) and compare what the app shows against the old version.
27. **Practice a restore.** Restore from a backup file into staging and confirm the app works with it.
28. Have one or two real users try realistic tasks: drag-and-drop, moving courses, two people editing at once.

## Phase 6: Cutover

29. Choose a quiet time and ask users to stop editing the old version.
30. Take a **fresh export** from the old app and import it into production D1. Verify counts and spot-check several schedules.
31. Run one backup and confirm the file appears in R2.
32. Send users the new URL. Keep the old local version untouched as a fallback for a few weeks, and make it clear it is no longer the source of truth, since edits there will not sync.

## Phase 7: After launch

33. **Monthly reminder:** confirm backups are still appearing in R2 and the weekly off-Cloudflare copy is arriving.
34. **User changes:** when staff change, update both Access and the tables. A short checklist is enough; a small admin-only screen can come later if it gets tedious.
35. Review the audit log occasionally.
36. **When moving to a custom domain:** add it to the Access application, then retire or protect the `pages.dev` address.
37. Revisit the data model only if you hit real limits (frequent edit conflicts or a need for cross-department queries). The API can keep returning the same shape, so the front end would not change.
38. **Rooms list:** add as one more document per department when ready.

---

## Backup layers

| Layer | What it covers | Effort |
|---|---|---|
| D1 Time Travel | "Someone broke something an hour ago"; restore to a recent point in time (retention depends on plan, so check the current limit) | Built in |
| Nightly export to R2 | Day-by-day history, about 90 days | Small Worker with cron |
| Weekly off-Cloudflare copy | Account-level problems | Small scheduled job |
| Restore practice | Proves the backups actually work | Once before launch |

Code is backed up by Git. The layers above cover the data.

## Security checklist

- Validate the Access JWT on every request; never trust headers blindly.
- Check permissions server-side on every read and write (the UI is not a security boundary).
- Use parameterized queries with D1.
- Keep secrets in Cloudflare environment variables, never in front-end code.
- Keep the audit log: with several editors, it answers "who changed this?"
- Cover both the main address and preview URLs with Access.

## Rough time estimate

| Phase | Effort |
|---|---|
| 0: Prepare existing app | 1 to 3 days (depends on how scattered storage calls are) |
| 1 to 2: Cloudflare setup, API, backup Worker | 2 to 3 days |
| 3: Front-end connection | 1 to 2 days |
| 4: Access and security testing | half a day to 1 day |
| 5 to 6: Backups, import, testing, cutover | 2 to 3 days |

Roughly **1.5 to 2.5 weeks** of part-time work. Phase 0 carries the most uncertainty, and it also makes everything after it smoother.

## Next step

Start with Phase 0: share the current code that calls `localStorage` and the refactor can begin there.
