# Phase 0 Storage Preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route all browser persistence through `app/js/storage.js`, add an all-departments export on the Backup page, and document the storage inventory (Cloudflare migration Phase 0, adapted to localforage).

**Architecture:** New `app/js/storage.js` global loaded after `localforage.js` and before `schema.js` on every page. It owns semester-store wrapping (moved from `schema.js`'s `openSemesterStore`), settings (`currentStore`), localStorage (`theme`, known-store registry), and collated export. `schema.js` keeps `openSemesterStore(name)` as a thin delegate so existing call sites do not change.

**Tech Stack:** Vanilla JS globals, localforage/IndexedDB, localStorage, Node vm-sandbox tests (no framework).

---

### Task 1: Failing storage tests

**Files:**
- Create: `tests/storage.test.js`
- Modify: `tests/collatedImport.test.js` (load `storage.js` before `schema.js`)

- [ ] Write `tests/storage.test.js` with fake localforage (per-name instances + default settings instance), fake `localStorage`, fake `indexedDB.databases()`, loading `app/js/storage.js` then `app/js/schema.js`.
- [ ] Cover: normalized/cached store wrapper; active-store `load/save/remove/keys`; settings + local helpers; registry + `listStoreNames` (excludes default `localforage` DB); `exportAll` payload (only four app keys, internal keys stripped, non-app stores skipped, `_settings` included, `collatedImportPlan(payload).valid === true`); round-trip via `restoreCollatedBackup`.
- [ ] Run `node tests/storage.test.js` — expect failure because `app/js/storage.js` does not exist.

### Task 2: Implement storage.js and delegate schema.js

**Files:**
- Create: `app/js/storage.js`
- Modify: `app/js/schema.js:419-496`

- [ ] `app/js/storage.js` exposes `storage.openSemesterStore(name, normalize)` with original cache/normalizing wrappers, plus `load/save/remove` aliases on the store, and `storage.{activate,load,save,remove,keys,getSetting,setSetting,getSettingKeys,getLocal,setLocal,rememberStoreName,listStoreNames,exportAll}`.
- [ ] `rememberStoreName` stores names in `localStorage` key `schedulator:knownStores` (guarded).
- [ ] `listStoreNames()` merges registry + `currentStore` setting + `indexedDB.databases()` names, skipping `localforage`.
- [ ] `exportAll()` reads each candidate store's keys, keeps only `Schema.keys` present, skips stores with none, and returns `{_type:'schedulator-collated', _timestamp, stores, _settings:{currentStore, theme}}`.
- [ ] Replace `schema.js` `openSemesterStore` body with `return storage.openSemesterStore(name, normalizeByKey);`.
- [ ] Add `storage.js` load before `schema.js` in `tests/collatedImport.test.js`.
- [ ] Run `node tests/storage.test.js` and `node tests/collatedImport.test.js` — all pass.

### Task 3: Route direct storage calls and load script on every page

**Files:**
- Modify: `app/js/theme.js`, `app/js/currentStorage.js`, `app/js/index.js`, `app/js/backup.js`
- Modify: `index.html`, `app/html/{assignCourses,backup,courses,faculty,report,scheduleIndividuals,spreadsheet,survey,weekGrid}.html`

- [ ] `theme.js`: `localStorage.getItem/setItem` → `storage.getLocal/setLocal`.
- [ ] `currentStorage.js`: `localforage.getItem/setItem('currentStore')` → `storage.getSetting/setSetting`; call `storage.activate(currentStore)` after opening.
- [ ] `index.js`: replace the three `localforage.getItem/setItem('currentStore')` calls and debug `localforage.keys()` with `storage.*`; call `storage.activate(currentStore)` after `openSemesterStore(savedStore)`.
- [ ] `backup.js`: `localforage.getItem('currentStore')` → `storage.getSetting`.
- [ ] Insert `<script src=".../storage.js">` right after `localforage.js` in all 10 HTML pages.

### Task 4: Export All Data button

**Files:**
- Modify: `app/html/backup.html`, `app/js/backup.js`

- [ ] Add "Export All Data" card/button after the Backup All Data card.
- [ ] Add `exportAllData()` in `backup.js`: calls `storage.exportAll()`, downloads `Schedulator all departments MM-DD-YY HH-MM.json`, toasts count or error.

### Task 5: Inventory doc, changelog, verification

**Files:**
- Create: `storage-inventory.md`
- Modify: `changes.md`

- [ ] Document storage layers/keys and cloud mapping (`COR/schedule/Spring 2027`, `COR/courses`, `COR/faculty`).
- [ ] Append `## 72. ...` entry to `changes.md`.
- [ ] Run `node --check` on every touched JS file and all test files:
  `node tests/report.countClasses.test.js`, `node tests/collatedImport.test.js`, `node tests/sectionNumbers.helpers.test.js`, `node tests/courseReduceSection.test.js`, `node tests/facultyOrphanCleanup.test.js`, `node tests/storage.test.js`.
- [ ] Note: folder has no `.git`, so no commit/push is possible here.
