//CROSS-DEPARTMENT STORE CONTENTS (Backup page only).
//Every department/semester is a separate named IndexedDB database on this origin
//("COR Fall 2027", "EHS Fall 2027", ...). This file enumerates them, shows what each
//contains, and downloads ONE collated .json holding every store — for offline
//collation across departments. Read-only: nothing here writes to any semester store.
//The pure helpers (buildCollatedExport / storeSummaryLine) are unit-tested in
//tests/storeContents.collate.test.js via Node + vm.

const STORE_REGISTRY_KEY = 'schedulator:knownStores';
const COLLATED_TYPE = 'schedulator-collated';

// ============================ PURE HELPERS ============================

//{ "<store name>": {faculty, courses, semesterData, facultyPreferences}, ... }
//  -> one tagged payload for download. Only the four Schema keys are kept, so
//  internal bookkeeping keys (e.g. _autobackupMeta) can never leak into a file.
function buildCollatedExport(storeDataMap) {
    let stores = {};
    for (let name in storeDataMap) {
        if (!Object.prototype.hasOwnProperty.call(storeDataMap, name)) {
            continue;
        }
        let rec = storeDataMap[name] || {};
        let clean = {};
        for (let i = 0; i < Schema.keys.length; i++) {
            let key = Schema.keys[i];
            let val = rec[key];
            if (key === 'semesterData') {
                clean[key] = (val && typeof val === "object" && !Array.isArray(val)) ? val : {};
            } else {
                clean[key] = Array.isArray(val) ? val : [];
            }
        }
        stores[name] = clean;
    }
    return {
        _type: COLLATED_TYPE,
        _timestamp: backupIsoKey(new Date()),
        stores: stores
    };
}

function plural(n, word) {
    return n + " " + word + (n === 1 ? "" : "s");
}

//One human-readable line describing what a store holds, e.g.
//"COR Fall 2027 — 12 faculty · 31 courses · 48 sections (12 assigned) · 2 prefs · 3 backups"
function storeSummaryLine(storeName, rec, isCurrent) {
    rec = rec || {};
    let facCount = Array.isArray(rec.faculty) ? rec.faculty.length : 0;
    let courseCount = Array.isArray(rec.courses) ? rec.courses.length : 0;

    let sections = 0, assigned = 0;
    let sd = rec.semesterData;
    if (sd && Array.isArray(sd.currSections)) {
        //New format: one entry per section. Old (pre-migration) format: course-level
        //entries carrying a sections count — sum those instead so the line is still true.
        let oldFormat = sd.currSections.some(function (s) { return s && s.sections !== undefined && s.sectionNum === undefined; });
        if (oldFormat) {
            sections = sd.currSections.reduce(function (sum, s) { return sum + (s.sections || 0); }, 0);
        } else {
            sections = sd.currSections.length;
            assigned = sd.currSections.filter(function (s) { return s && s.assignedFaculty; }).length;
        }
    }

    let prefCount = Array.isArray(rec.facultyPreferences) ? rec.facultyPreferences.length : 0;
    let backupCount = rec.backupCount || 0;

    let parts = [
        plural(facCount, "faculty"),
        plural(courseCount, "course"),
        plural(sections, "section")
    ];
    if (sections > 0) {
        parts.push("(" + assigned + " assigned)");
    }
    parts.push(plural(prefCount, "pref"));
    if (backupCount > 0) {
        parts.push(plural(backupCount, "backup"));
    }

    let label = storeName + (isCurrent ? " (current)" : "");
    return "<b>" + escapeHtmlUnsafe(label) + "</b> &mdash; " + parts.join(" &middot; ");
}

//Remember a semester name so browsers without indexedDB.databases() (older Firefox)
//can still enumerate stores this device has actually used. Never throws.
function rememberStoreName(name) {
    if (!name) {
        return;
    }
    try {
        let reg = JSON.parse(localStorage.getItem(STORE_REGISTRY_KEY) || "[]");
        if (!Array.isArray(reg)) {
            reg = [];
        }
        if (reg.indexOf(name) === -1) {
            reg.push(name);
            localStorage.setItem(STORE_REGISTRY_KEY, JSON.stringify(reg));
        }
    } catch (e) {
        console.log("Store registry unavailable:", e);
    }
}

// ============================ BROWSER SIDE ============================

//All candidate database names: indexedDB.databases() when available, plus the
//registry of names this device has opened (covers browsers without databases()).
async function discoverStoreNames() {
    let names = [];
    try {
        if (typeof indexedDB !== "undefined" && indexedDB.databases) {
            let dbs = await indexedDB.databases();
            (dbs || []).forEach(function (d) {
                if (d && d.name && names.indexOf(d.name) === -1) {
                    names.push(d.name);
                }
            });
        }
    } catch (e) {
        console.log("indexedDB.databases() unavailable:", e);
    }
    try {
        let reg = JSON.parse(localStorage.getItem(STORE_REGISTRY_KEY) || "[]");
        (Array.isArray(reg) ? reg : []).forEach(function (n) {
            if (names.indexOf(n) === -1) {
                names.push(n);
            }
        });
    } catch (e) { /* registry unreadable — databases() list is enough on Chrome/Edge */ }
    return names.sort();
}

//Read every key/value of a semester database RAW (no localforage wrappers, no writes).
//Resolves null when the database isn't a Schedulator store or can't be read.
//indexedDB.open() on a missing name would create an empty database, so an
//upgrade-needed (i.e. it didn't exist) aborts the transaction instead.
function readRawStore(name) {
    return new Promise(function (resolve) {
        let openReq;
        try {
            openReq = indexedDB.open(name);
        } catch (e) {
            resolve(null);
            return;
        }
        openReq.onupgradeneeded = function (ev) {
            try { ev.target.transaction.abort(); } catch (e2) { /* already failing */ }
        };
        openReq.onsuccess = function (ev) {
            let db = ev.target.result;
            let tx;
            try {
                tx = db.transaction("keyvaluepairs", "readonly");
            } catch (e) {
                db.close();
                resolve(null);
                return;
            }
            let keysReq = tx.objectStore("keyvaluepairs").getAllKeys();
            let valsReq = tx.objectStore("keyvaluepairs").getAll();
            tx.oncomplete = function () {
                db.close();
                let map = {};
                keysReq.result.forEach(function (k, i) { map[k] = valsReq.result[i]; });
                resolve(map);
            };
            tx.onerror = function () { db.close(); resolve(null); };
            tx.onabort = function () { db.close(); resolve(null); };
        };
        openReq.onerror = function () { resolve(null); };
        openReq.onblocked = function () { resolve(null); };
    });
}

//A database counts as a semester store only if it holds at least one of our
//application keys — this filters out localforage's own default DB and strangers.
function isSemesterStore(map) {
    if (!map) {
        return false;
    }
    for (let i = 0; i < Schema.keys.length; i++) {
        if (map[Schema.keys[i]] !== undefined) {
            return true;
        }
    }
    return map[AUTO_BACKUP_META_KEY] !== undefined;
}

function countBackups(map) {
    let meta = map ? map[AUTO_BACKUP_META_KEY] : null;
    if (meta && meta && Array.isArray(meta.snapshots)) {
        return meta.snapshots.length;
    }
    return 0;
}

//Inspect every candidate and keep the real semester stores, sorted.
//Resolves [{ name, data, backupCount, lastBackupStamp, readable }].
async function inspectAllStores() {
    let names = await discoverStoreNames();
    let results = [];
    for (let i = 0; i < names.length; i++) {
        let map = await readRawStore(names[i]);
        if (!isSemesterStore(map)) {
            continue;
        }
        let meta = map[AUTO_BACKUP_META_KEY];
        let stamp = "";
        if (meta && meta.lastCreated) {
            stamp = backupStampFromIso(backupIsoKey(new Date(meta.lastCreated)));
        }
        results.push({
            name: names[i],
            data: {
                faculty: map.faculty,
                courses: map.courses,
                semesterData: map.semesterData,
                facultyPreferences: map.facultyPreferences
            },
            backupCount: countBackups(map),
            lastBackupStamp: stamp,
            readable: true
        });
    }
    results.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    return results;
}

function currentStoreName() {
    return (typeof currStore !== "undefined" && currStore) ? currStore : "";
}

async function renderStoreContents() {
    let list = document.getElementById("storeContentsList");
    if (!list) {
        return;
    }
    list.innerHTML = "<div class='store-row'>Reading stores&hellip;</div>";
    let stores = await inspectAllStores();
    if (stores.length === 0) {
        list.innerHTML = "<div class='store-row'>No semester stores found in this browser yet. " +
            "Stores appear here once a department/semester has been set up on the Home page.</div>";
        return;
    }
    let current = currentStoreName();
    let html = "";
    for (let i = 0; i < stores.length; i++) {
        let s = stores[i];
        html += "<div class='store-row'>" +
            "<div class='store-line'>" + storeSummaryLine(s.name, s.data, s.name === current) + "</div>";
        if (s.lastBackupStamp) {
            html += "<div class='store-subline'>Last auto-backup: " + escapeHtmlUnsafe(s.lastBackupStamp) + "</div>";
        }
        html += "</div>";
    }
    list.innerHTML = html;
}

//Download ONE .json containing every semester store on this origin. Read-only:
//stores are read raw and nothing is written to any of them.
async function exportAllStores() {
    let stores = await inspectAllStores();
    if (stores.length === 0) {
        showToast("No semester stores found to export.", "error");
        return;
    }
    let map = {};
    for (let i = 0; i < stores.length; i++) {
        map[stores[i].name] = stores[i].data;
    }
    let payload = buildCollatedExport(map);
    let fname = "Schedulator all departments " + backupStampFromIso(payload._timestamp) + ".json";
    let blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    let url = URL.createObjectURL(blob);
    let link = document.createElement("a");
    link.href = url;
    link.download = fname;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    showToast("Exported " + stores.length + " semester " + (stores.length === 1 ? "store" : "stores") + " to " + fname, "success");
}

document.addEventListener("DOMContentLoaded", function () {
    if (document.getElementById("storeContentsList")) {
        renderStoreContents();
    }
});
