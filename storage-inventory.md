# Storage Inventory (Cloudflare Migration — Phase 0)

All browser persistence now goes through `app/js/storage.js`. This is the inventory of
what exists today and how each key maps onto the document naming scheme in
`scheduling-cloudplan.md`.

## Storage layers and keys

| Layer / location | Key | Contents | Synced to cloud? | Proposed D1 document |
|---|---|---|---|---|
| `localStorage` | `schedulator-theme` | `"light"` or `"dark"` | No (device preference) | — |
| `localStorage` | `schedulator:knownStores` | JSON array of semester store names opened on this device (discovery aid for Export All Data) | No (device-local) | — |
| localforage default DB `localforage` | `currentStore` | Active semester store name, e.g. `"COR Fall 2027"` | No (device UI state) | — |
| Semester DB `"<DEPT> <Semester> <Year>"` (e.g. `COR Fall 2027`) | `courses` | Course list (array of course records) | Yes | `COR/courses` (one per department) |
| Semester DB `"<DEPT> <Semester> <Year>"` | `faculty` | Faculty list, including `currentCourses` assignments | Yes | `COR/faculty` (one per department)* |
| Semester DB `"<DEPT> <Semester> <Year>"` | `semesterData` | Section list, assignments, registrar limits | Yes | `COR/schedule/Spring 2027` |
| Semester DB `"<DEPT> <Semester> <Year>"` | `facultyPreferences` | Survey responses for the semester | Yes | `COR/schedule/Spring 2027`** |
| Semester DB `"<DEPT> <Semester> <Year>"` | `_sectionNumberingMigrated` | One-time migration flag | No (local internal) | — |
| Semester DB `"<DEPT> <Semester> <Year>"` | `_autobackupMeta` | Rolling auto-backup index (max 5 snapshots) | No (local backup) | — |
| Semester DB `"<DEPT> <Semester> <Year>"` | `_autobackup:<ISO timestamp>` | Auto-backup snapshot of the four app keys | No (local backup) | — |

\* Currently `courses` and `faculty` are copied forward per semester within the same
department. The cloud model keeps one `COR/courses` and one `COR/faculty` document per
department. Because `faculty.currentCourses` holds semester-specific section assignments,
Phase 2/5 should confirm whether assignments move into the schedule document or whether
faculty remains semester-scoped in the cloud.

\** The migration plan names only `COR/schedule/<semester>`, `COR/courses`, and
`COR/faculty`; `facultyPreferences` is per-semester data and is grouped into the schedule
document here unless a separate document is preferred later.

## Store naming

- Local store name = `"<DEPT> <Semester> <Year>"`, e.g. `"COR Fall 2027"`.
- Cloud schedule document = `"<DEPT>/schedule/<Semester> <Year>"`, e.g. `"COR/schedule/Spring 2027"`.
- Cloud master lists = `"<DEPT>/courses"` and `"<DEPT>/faculty"`.

## Exports

`storage.exportAll()` (Backup page **Export All Data**) produces a `schedulator-collated`
JSON file:

```json
{
  "_type": "schedulator-collated",
  "_timestamp": "2026-12-20T...",
  "stores": {
    "COR Fall 2027": { "faculty": [], "courses": [], "semesterData": {}, "facultyPreferences": [] }
  },
  "_settings": { "currentStore": "COR Fall 2027", "theme": "dark" }
}
```

- Only the four application keys are included; internal keys (`_autobackup*`,
  `_sectionNumberingMigrated`) are omitted.
- The same file is accepted by **Restore From Backup** in one step
  (`collatedImportPlan()` / `restoreCollatedBackup()` in `schema.js`).

## Cloudflare mapping (Phase 1–3 target)

| Cloudflare table | Purpose |
|---|---|
| `documents (key, department, kind, json, version, updated_by, updated_at)` | One row per document key above |
| `users (email, is_admin)` | Access allow-list mirror and admin flag |
| `user_departments (email, department, role)` | Per-department viewer/editor roles |
| `audit_log (at, user_email, action, document_key, detail)` | Save history |

`storage.js` is the single file that will be changed in Phase 3 to call
`GET/PUT /api/doc?key=...` instead of localforage.
