# Phase 0: Storage Preparation (localforage-adapted) — Design

## Goal

Prepare the Schedulator app for the Cloudflare migration plan (`scheduling-cloudplan.md`, Phase 0) by putting every browser-persistence access behind one `app/js/storage.js` module, adding a complete "Export All Data" JSON download, and documenting the storage-key inventory with its cloud document mapping.

## Constraint discovered

The plan was written against `localStorage`, but the app actually stores data in per-semester **localforage/IndexedDB** databases (e.g. `COR Fall 2027`) created by `openSemesterStore()` in `app/js/schema.js`, with a few global keys (`currentStore` in localforage's default database, `schedulator-theme` in `localStorage`). The refactor adapts Phase 0 to this reality while preserving the plan's goal: Phase 3 should only need to change `storage.js` internals.

## Architecture

- New `app/js/storage.js`, a plain global script loaded immediately after `localforage.js` and before `schema.js`, `theme.js`, and `currentStorage.js` on every page (`index.html` and all `app/html/*.html`).
- It is the only file allowed to touch `localforage` and `localStorage`.
- Global `storage` object:
  - `openSemesterStore(name, normalize)` — owns the caching/normalizing localforage facade previously in `schema.js`; also attaches `load(key)`, `save(key, data)`, `remove(key)` and records the name in a `schedulator:knownStores` localStorage registry.
  - `activate(store)`, `load(key)`, `save(key, data)`, `remove(key)`, `keys()` — operate on the active semester store.
  - `getSetting(key)`, `setSetting(key, value)`, `getSettingKeys()` — localforage's default instance (`currentStore`).
  - `getLocal(key)`, `setLocal(key, value)` — guarded `localStorage` access (theme).
  - `rememberStoreName(name)`, `listStoreNames()` — enumerates known stores by merging the registry, the saved `currentStore`, and `indexedDB.databases()` where available (excluding the default `localforage` database).
  - `exportAll()` — returns a `schedulator-collated` payload compatible with the existing `collatedImportPlan()` / `restoreCollatedBackup()` functions: `stores` maps each store name to only its four `Schema.keys` entries (internal `_autobackup*` / migration keys stripped) and `_settings` holds `currentStore` + `theme`.
- `schema.js`'s `openSemesterStore(name)` becomes a thin delegate: `storage.openSemesterStore(name, normalizeByKey)`. Existing `currentStore.getItem/setItem` call sites keep working unchanged.
- `theme.js`, `currentStorage.js`, `index.js`, and `backup.js` replace direct `localStorage` / `localforage('currentStore')` calls with `storage.*`.

## UI

- Backup page adds an **Export All Data** card/button that downloads `Schedulator all departments MM-DD-YY HH-MM.json` from `storage.exportAll()`. The existing Restore dialog's collated branch already imports this format.

## Inventory

- New `storage-inventory.md` lists settings, registry, per-semester stores, internal keys, and maps each to the proposed D1 document names (`COR/schedule/Spring 2027`, `COR/courses`, `COR/faculty`).

## Error handling

- All `localStorage` access is try/catch guarded (private mode / missing storage).
- `indexedDB.databases()` is feature-detected and failure-tolerant.
- `exportAll()` skips any store that fails to read, logs it, and only includes stores containing at least one application key.
- Active-store helpers reject with a clear error if no store is active.

## Testing

- New `tests/storage.test.js` (vm sandbox + fake localforage/localStorage/indexedDB):
  1. `openSemesterStore` keeps schema normalization and cache behavior.
  2. Active-store `load`/`save`/`remove`/`keys`.
  3. Settings and local-storage helpers.
  4. Registry and `listStoreNames` enumeration (excludes default database).
  5. `exportAll()` payload shape, internal-key stripping, non-app store filtering, `_settings`.
  6. `exportAll()` round-trip through `restoreCollatedBackup()`.
- `tests/collatedImport.test.js` loads `storage.js` before `schema.js`.
- All existing suites run plus `node --check` on every touched JS file.
- `changes.md` gains entry #72.
