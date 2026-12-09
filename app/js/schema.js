//SINGLE SOURCE OF TRUTH FOR THE DATA MODEL AND STORE ACCESS.
//Loaded on every page, before currentStorage.js. Defines the record shapes for the four
//store keys, normalization/validation helpers, and the one store accessor openSemesterStore().

const Schema = {
    keys: ['faculty', 'courses', 'semesterData', 'facultyPreferences'],

    recordTypes: {
        faculty: {
            firstName: "",
            lastName: "",
            status: "PT",
            email: "",
            available: false,
            notes: "",
            currentCourses: []
        },
        courses: {
            div: "",
            num: "",
            title: "",
            loc: "",
            method: "",
            sem: "",
            sections: 0,
            sectionNumbers: []
        },
        semesterData: {
            currProf: "",
            currRequiredCoursesCount: 0,
            currSections: [],
            currSectionCount: 0,
            registrarMaxPerTimePeriod: 5
        },
        facultyPreferences: {
            prefEmail: "",
            name: "",
            factors: "",
            numBackToBack: "",
            singleDouble: "",
            PTThisYear: "",
            FTThisYear: "",
            PTSummer: "",
            FTSummer: "",
            whyNot4: "",
            overLoad: "",
            comments: "",
            dream: "",
            notAvail: "",
            past: "",
            wouldLike: "",
            shouldNot: ""
        }
    }
};

//""available"" is checked four different ways across the old code; this is the one canonical check.
function isAvailability(value) {
    return value === true || value === "true" || value === "TRUE";
}

function normalizeFacultyList(fac) {
    if (!Array.isArray(fac)) {
        return [];
    }
    return fac.map(function(f) {
        f = f || {};
        let currentCourses = Array.isArray(f.currentCourses) ? f.currentCourses : [];
        // Normalize each course entry: ensure consistent structure
        currentCourses = currentCourses.map(cc => {
            cc = cc || {};
            return {
                num: cc.num || "",
                days: cc.days || "",
                time: cc.time || "",
                method: cc.method || "",
                perWeek: cc.perWeek || 1
            };
        });
        return {
            firstName: f.firstName || "",
            lastName: f.lastName || "",
            status: f.status || "PT",
            email: f.email || "",
            available: isAvailability(f.available),
            notes: (typeof f.notes === "string") ? f.notes : "",
            currentCourses: currentCourses
        };
    });
}

function normalizeCourseList(courses) {
    if (!Array.isArray(courses)) {
        return [];
    }
    return courses.map(function(c) {
        c = c || {};
        let sections = (c.sections !== undefined && c.sections !== null) ? c.sections : 0;
        let sectionNumbers = Array.isArray(c.sectionNumbers) ? c.sectionNumbers : [];
        // Auto-generate if missing but sections > 0
        if (sectionNumbers.length === 0 && sections > 0) {
            sectionNumbers = generateSectionNumbers(c.num, Math.min(sections, MAX_SECTIONS_PER_COURSE));
        }
        return {
            div: c.div || "",
            num: c.num || "",
            title: c.title || "",
            loc: c.loc || "",
            method: c.method || c.meth || "",
            sem: c.sem || "",
            sections: sections,
            sectionNumbers: sectionNumbers
        };
    });
}

function defaultSemesterData() {
    return {
        currProf: "",
        currRequiredCoursesCount: 0,
        currSections: [],
        currSectionCount: 0,
        registrarMaxPerTimePeriod: 5
    };
}

function normalizeSemesterData(sd) {
    if (!sd || Array.isArray(sd)) {
        return defaultSemesterData();
    }
    
    let currSections = Array.isArray(sd.currSections) ? sd.currSections : [];
    
    // Detect old format and expand
    if (isOldSemesterDataFormat(sd)) {
        currSections = expandCourseSectionsToSectionObjects(currSections);
    }
    // Ensure new format entries have all required fields
    else {
        currSections = currSections.map(s => ({
            baseNum: s.baseNum || "",
            sectionNum: s.sectionNum || "",
            sectionIndex: s.sectionIndex || 0,
            assignedFaculty: s.assignedFaculty || null
        }));
    }
    
    return {
        currProf: sd.currProf || "",
        currRequiredCoursesCount: sd.currRequiredCoursesCount || 0,
        currSections: currSections,
        currSectionCount: sd.currSectionCount || currSections.length,
        registrarMaxPerTimePeriod: sd.registrarMaxPerTimePeriod || 5
    };
}

function normalizeByKey(key, value) {
    switch (key) {
        case 'faculty':
            return normalizeFacultyList(value);
        case 'courses':
            return normalizeCourseList(value);
        case 'semesterData':
            return normalizeSemesterData(value);
        default:
            return value;
    }
}

//Canonical course order: division, then course number, both case-insensitive. Shared so the
//spreadsheet loader (backupSpreadsheet.js) and the courses page (courses.js) agree.
function sortCoursesByDivNum(courses) {
    return courses.slice().sort(function(a, b) {
        let byDiv = (a.div || "").toLowerCase().localeCompare((b.div || "").toLowerCase());
        if (byDiv !== 0) return byDiv;
        return (a.num || "").toLowerCase().localeCompare((b.num || "").toLowerCase());
    });
}

//Canonical identity of a course number: trimmed and upper-case ("cor-100-01" === "COR-100-01").
//A section suffix is part of the number, so "COR-100" and "COR-100-01" are DIFFERENT courses;
//only the exact same number (e.g. two "COR-100" rows) is a duplicate.
function courseNumberKey(num) {
    return String(num === undefined || num === null ? "" : num).trim().toUpperCase();
}

//Index of the course in `courses` whose number matches `num`, or -1. `ignoreIndex` lets an
//inline edit compare a row against every course except itself.
function findCourseNumberMatch(courses, num, ignoreIndex) {
    if (!Array.isArray(courses)) {
        return -1;
    }
    let key = courseNumberKey(num);
    if (key === "") {
        return -1;
    }
    for (let i = 0; i < courses.length; i++) {
        if (i === ignoreIndex) {
            continue;
        }
        let course = courses[i] || {};
        if (courseNumberKey(course.num) === key) {
            return i;
        }
    }
    return -1;
}

//Explanation shown when a course number is rejected as a duplicate. A number with its own
//section suffix ("COR-100-01") can only be fixed by choosing a different section number; a
//bare number ("COR-100") can be given one.
function duplicateCourseNumberMessage(num) {
    let key = courseNumberKey(num);
    let hasSection = key.split("-").length > 2;
    if (hasSection) {
        return key + " is already in the course list. Use a different section number for this course.";
    }
    return key + " is already in the course list. If this is a different section, include its section number, e.g. '" + key + "-01'.";
}

// ========== SECTION NUMBERING HELPERS ==========

const MAX_SECTIONS_PER_COURSE = 40;

// Generate section numbers for a base course number (e.g., "COR-110", 7 -> ["COR-110-01", ..., "COR-110-07"])
function generateSectionNumbers(baseNum, count) {
    if (!baseNum || count <= 0) return [];
    let clamped = Math.min(count, MAX_SECTIONS_PER_COURSE);
    let result = [];
    for (let i = 1; i <= clamped; i++) {
        result.push(baseNum + "-" + String(i).padStart(2, "0"));
    }
    return result;
}

// Parse a full section number into its components
// "COR-110-01" -> { baseNum: "COR-110", sectionIndex: 1, suffix: "01" }
function parseSectionNumber(fullNum) {
    if (!fullNum || typeof fullNum !== "string") {
        return { baseNum: "", sectionIndex: 0, suffix: "" };
    }
    let parts = fullNum.split("-");
    if (parts.length < 3) {
        return { baseNum: fullNum, sectionIndex: 0, suffix: "" };
    }
    let suffix = parts[parts.length - 1];
    let sectionIndex = parseInt(suffix, 10) || 0;
    let baseNum = parts.slice(0, parts.length - 1).join("-");
    return { baseNum: baseNum, sectionIndex: sectionIndex, suffix: suffix };
}

//Numbers for ADDED sections: stable numbering means existing numbers never change,
//so new sections reuse the LOWEST unused number (filling gaps left by removals)
//and only continue past the maximum when there are no gaps. Never mutates `existing`.
//Returns only the numbers to ADD, e.g. (["C-01","C-03"], +2) -> ["C-02","C-04"].
function appendSectionNumbers(baseNum, existing, addCount) {
    if (!baseNum || !addCount || addCount <= 0) {
        return [];
    }
    let used = new Set();
    (Array.isArray(existing) ? existing : []).forEach(function (sn) {
        let parsed = parseSectionNumber(sn);
        if (parsed.sectionIndex > 0) {
            used.add(parsed.sectionIndex);
        }
    });
    let added = [];
    let candidate = 1;
    while (added.length < addCount && used.size + added.length < MAX_SECTIONS_PER_COURSE + 1) {
        if (!used.has(candidate)) {
            added.push(baseNum + "-" + String(candidate).padStart(2, "0"));
        }
        candidate++;
        if (candidate > MAX_SECTIONS_PER_COURSE * 10) {
            break; //defensive: cannot happen with the used.size guard above
        }
    }
    return added;
}

//Compact display of a course's section numbers, gaps visible:
//["C-01","C-02","C-03","C-05","C-07","C-08"] -> "01-03, 05, 07-08"
function compactSectionRange(sectionNumbers) {
    if (!Array.isArray(sectionNumbers) || sectionNumbers.length === 0) {
        return "";
    }
    let indexes = sectionNumbers.map(function (sn) {
        return parseSectionNumber(sn).sectionIndex;
    }).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
    if (indexes.length === 0) {
        return "";
    }
    let parts = [];
    let start = indexes[0];
    let prev = indexes[0];
    for (let i = 1; i <= indexes.length; i++) {
        if (i < indexes.length && indexes[i] === prev + 1) {
            prev = indexes[i];
        } else {
            parts.push(start === prev ? backupPad2(start) : backupPad2(start) + "-" + backupPad2(prev));
            if (i < indexes.length) {
                start = indexes[i];
                prev = indexes[i];
            }
        }
    }
    return parts.join(", ");
}

//When currSections is rebuilt from the courses list (courses.js getCurrentTotalSections),
//carry each section's assignedFaculty over from the previous list by sectionNum, so an
//ordinary courses-page save can never wipe who teaches what. Old-format entries (course
//objects with a `sections` count and no sectionNum) carry nothing.
function preserveAssignedFaculty(oldCurrSections, newCurrSections) {
    if (!Array.isArray(newCurrSections)) {
        return newCurrSections;
    }
    let byNum = {};
    if (Array.isArray(oldCurrSections)) {
        oldCurrSections.forEach(function (s) {
            if (s && s.sectionNum && s.assignedFaculty) {
                byNum[s.sectionNum] = s.assignedFaculty;
            }
        });
    }
    newCurrSections.forEach(function (s) {
        if (s && s.sectionNum) {
            s.assignedFaculty = (s.sectionNum in byNum) ? byNum[s.sectionNum] : (s.assignedFaculty || null);
        }
    });
    return newCurrSections;
}

// Detect old course format (has sections but no sectionNumbers)
function isOldCourseFormat(course) {
    return course && course.sections > 0 && (!course.sectionNumbers || course.sectionNumbers.length === 0);
}

// Detect old semesterData format (currSections has course-level entries with 'sections' property)
function isOldSemesterDataFormat(semData) {
    if (!semData || !Array.isArray(semData.currSections) || semData.currSections.length === 0) return false;
    return semData.currSections.some(s => s.sections !== undefined && s.sectionNum === undefined);
}

// Detect old faculty course format (num is base number without section suffix)
function isOldFacultyCourseFormat(courseEntry) {
    return courseEntry && courseEntry.num && !courseEntry.num.match(/-\d{2}$/);
}

// Expand old-format course sections array to new-format section objects
function expandCourseSectionsToSectionObjects(courseSections) {
    let result = [];
    for (let cs of courseSections) {
        if (!cs.num || !cs.sections) continue;
        let baseNum = cs.num;
        let sectionNumbers = (cs.sectionNumbers && cs.sectionNumbers.length > 0)
            ? cs.sectionNumbers
            : generateSectionNumbers(baseNum, Math.min(cs.sections, MAX_SECTIONS_PER_COURSE));
        for (let i = 0; i < sectionNumbers.length; i++) {
            result.push({
                baseNum: baseNum,
                sectionNum: sectionNumbers[i],
                sectionIndex: i + 1,
                assignedFaculty: null
            });
        }
    }
    return result;
}

//Escape strings before dropping them into innerHTML (see report.js, TableMaker.js, navbar.js).
function escapeHtmlUnsafe(text) {
    if (text === undefined || text === null) {
        return "";
    }
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

//Non-blocking replacement for the browser's alert(). Auto-dismissing toast; type: "info" | "error" | "success".
function showToast(message, type) {
    type = type || 'info';
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:10000;display:flex;flex-direction:column;gap:8px;max-width:320px;';
        document.body.appendChild(container);
    }
    let toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.textContent = message;
    toast.style.cssText = 'padding:10px 14px;border-radius:6px;color:#fff;font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,.35);opacity:0;transition:opacity .2s;';
    if (type === 'error') {
        toast.style.backgroundColor = '#c0392b';
    } else if (type === 'success') {
        toast.style.backgroundColor = '#27ae60';
    } else {
        toast.style.backgroundColor = '#2980b9';
    }
    container.appendChild(toast);
    requestAnimationFrame(function() {
        toast.style.opacity = '1';
    });
    setTimeout(function() {
        toast.style.opacity = '0';
        setTimeout(function() {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 200);
    }, 3500);
}

//THE ONE STORE ACCESSOR. Returns a localforage instance whose getItem/setItem keep an
//in-memory cache (normalized once on first read) and write straight through to storage.
function openSemesterStore(name) {
    const instance = localforage.createInstance({ name: name });
    const cache = {};

    //localforage OVERWRITES an instance's getItem/setItem with the raw driver methods the moment
    //the driver finishes initialising (setDriver -> extendSelfWithDriver -> _extend). That would
    //silently discard the normalising wrappers below, leaving getItem to return the raw value
    //(e.g. null for a missing key instead of []). So install the wrappers only once the driver is
    //ready, capturing the raw methods at that point. Before then localforage's own method stubs
    //queue every call and route it through these wrappers as soon as the driver is ready anyway.
    instance.ready().then(function() {
        const rawGet = instance.getItem.bind(instance);
        const rawSet = instance.setItem.bind(instance);

        instance.getItem = function(key, cb) {
            const read = function(resolve, reject) {
                try {
                    if (cache.hasOwnProperty(key)) {
                        resolve(cache[key]);
                    } else {
                        rawGet(key).then(function(value) {
                            cache[key] = normalizeByKey(key, value);
                            resolve(cache[key]);
                        }).catch(reject);
                    }
                } catch (e) {
                    reject(e);
                }
            };
            if (cb) {
                try {
                    read(
                        function(value) { cb(null, value); },
                        function(err) {
                            if (err) console.log(err);
                            cb(err);
                        }
                    );
                } catch (e) {
                    console.log(e);
                    cb(e);
                }
            } else {
                return new Promise(read);
            }
        };

        instance.setItem = function(key, value, cb) {
            const flush = function() {
                cache[key] = normalizeByKey(key, value);
                return rawSet(key, cache[key]);
            };
            if (cb) {
                flush().then(
                    function(saved) { cb(null, saved); },
                    function(err) {
                        console.log(err);
                        cb(err);
                    }
                );
            } else {
                return flush();
            }
        };
    });

    instance.clearCache = function(key) {
        if (key) {
            delete cache[key];
        } else {
            for (var k in cache) { delete cache[k]; }
        }
    };

    return instance;
}

/* ---------- Auto-backups ----------
   Every semester store keeps its own rolling set of snapshots (so COR, EHS and BUS never
   share a history). A snapshot is taken at most once every 30 minutes — checked whenever a
   page opens a store — and only the newest AUTO_BACKUP_MAX are kept. Snapshots stay inside
   the same localforage instance (keys prefixed "_autobackup:") so they survive reloads; the
   only thing that leaves the browser is the .json file the user downloads. */

const AUTO_BACKUP_INTERVAL_MS = 30 * 60 * 1000;
const AUTO_BACKUP_MAX = 5;
const AUTO_BACKUP_META_KEY = '_autobackupMeta';
const AUTO_BACKUP_SNAPSHOT_PREFIX = '_autobackup:';
const AUTO_BACKUP_TYPE = 'schedulator-backup';

function backupPad2(n) {
    return String(n).padStart(2, "0");
}

//Department shown in filenames/toasts: the first word of the store name ("COR Fall 2027" -> "COR").
function backupDepartment(storeName) {
    let dept = String(storeName === undefined || storeName === null ? "" : storeName).trim().split(/\s+/)[0];
    return dept || "Semester";
}

//Local-time snapshot id, e.g. "2026-10-23T14:30:05" (sortable, used as the storage key).
function backupIsoKey(date) {
    return date.getFullYear() + "-" + backupPad2(date.getMonth() + 1) + "-" + backupPad2(date.getDate()) +
        "T" + backupPad2(date.getHours()) + ":" + backupPad2(date.getMinutes()) + ":" + backupPad2(date.getSeconds());
}

//Human/filename stamp, e.g. "10-23-26 14-30" (month-day-year, 24h time).
function backupStampFromIso(iso) {
    let d = new Date(iso);
    if (isNaN(d.getTime())) {
        return String(iso);
    }
    return backupPad2(d.getMonth() + 1) + "-" + backupPad2(d.getDate()) + "-" + backupPad2(d.getFullYear() % 100) +
        " " + backupPad2(d.getHours()) + "-" + backupPad2(d.getMinutes());
}

//e.g. "CORbackup 10-23-26 14-30.json"
function backupFilename(storeName, iso) {
    return backupDepartment(storeName) + "backup " + backupStampFromIso(iso) + ".json";
}

//True when a snapshot came from a different department/semester than `storeName`. Used to
//stop (or at least loudly warn before) loading, say, a COR backup into EHS. Legacy files with
//no _store tag have nothing to compare against, so they are treated as matching.
function backupStoreDiffers(snapshot, storeName) {
    let snapStore = snapshot && snapshot._store ? String(snapshot._store).trim() : "";
    if (snapStore === "") {
        return false;
    }
    let target = String(storeName === undefined || storeName === null ? "" : storeName).trim();
    return snapStore.toUpperCase() !== target.toUpperCase();
}

//Departments are the hard boundary: a COR course list must never be loaded into EHS. A
//different semester of the SAME department is allowed (loading COR Fall 26 into COR Fall 27),
//but only after a warning.
function backupDepartmentDiffers(snapshot, storeName) {
    let snapStore = snapshot && snapshot._store ? String(snapshot._store).trim() : "";
    if (snapStore === "") {
        return false;
    }
    return backupDepartment(snapStore).toUpperCase() !== backupDepartment(storeName).toUpperCase();
}

//Plain-language explanation shown when a backup does not match the open semester.
function backupMismatchMessage(snapshot, storeName) {
    let snapStore = snapshot && snapshot._store ? String(snapshot._store).trim() : "";
    let snapDept = backupDepartment(snapStore);
    let targetDept = backupDepartment(storeName);
    if (snapDept.toUpperCase() === targetDept.toUpperCase()) {
        return "This backup is from " + snapStore + ", not " + storeName + ". Restoring it would replace " + storeName + " with data from a different semester.";
    }
    return "This is a " + snapDept + " backup (" + snapStore + "), not " + storeName + ". Restoring it would put " + snapDept + " data into " + targetDept + ".";
}

function backupSnapshotKey(iso) {
    return AUTO_BACKUP_SNAPSHOT_PREFIX + iso;
}

//{ snapshots: [iso, ...] (newest first), lastCreated: ms } — always a plain object.
async function getAutoBackupMeta(store) {
    if (!store) {
        return { snapshots: [], lastCreated: 0 };
    }
    let meta = await store.getItem(AUTO_BACKUP_META_KEY);
    if (!meta || typeof meta !== "object" || !Array.isArray(meta.snapshots)) {
        meta = { snapshots: [], lastCreated: 0 };
    }
    return meta;
}

//Snapshot ids, newest first.
async function getAutoBackupList(store) {
    let meta = await getAutoBackupMeta(store);
    return meta.snapshots.slice();
}

//Write one snapshot of every application key and prune older ones. Returns the snapshot id.
//`toastMessage` defaults to the automatic-backup wording; the manual button passes its own.
async function takeBackupSnapshot(store, storeName, nowMs, toastMessage) {
    let now = nowMs || Date.now();
    let iso = backupIsoKey(new Date(now));

    let snapshot = {
        _type: AUTO_BACKUP_TYPE,
        _timestamp: iso,
        _store: storeName || ""
    };
    for (let i = 0; i < Schema.keys.length; i++) {
        snapshot[Schema.keys[i]] = await store.getItem(Schema.keys[i]);
    }
    await store.setItem(backupSnapshotKey(iso), snapshot);

    let meta = await getAutoBackupMeta(store);
    meta.snapshots = [iso].concat(meta.snapshots.filter(function(t) { return t !== iso; }));
    while (meta.snapshots.length > AUTO_BACKUP_MAX) {
        let oldest = meta.snapshots.pop();
        await store.removeItem(backupSnapshotKey(oldest));
        store.clearCache(backupSnapshotKey(oldest));
    }
    meta.lastCreated = now;
    await store.setItem(AUTO_BACKUP_META_KEY, meta);

    showToast(toastMessage || (backupDepartment(storeName) + " auto-backup saved."), "success");
    document.dispatchEvent(new CustomEvent("autoBackupsChanged"));
    return iso;
}

//Guards against the same page resolving its store twice (e.g. courses.js also calls
//setCurrentStore) and taking two snapshots back to back.
let autoBackupInFlight = false;

//Called by currentStorage.js whenever a store is opened. Never throws, never blocks the page.
async function scheduleAutoBackup(store, storeName) {
    if (!store || autoBackupInFlight) {
        return;
    }
    autoBackupInFlight = true;
    let originalLastCreated;
    try {
        let keys = await store.keys();
        if (!keys || keys.indexOf("courses") === -1) {
            return; //nothing entered for this semester yet
        }
        let meta = await getAutoBackupMeta(store);
        let now = Date.now();
        if (meta.lastCreated && (now - meta.lastCreated) < AUTO_BACKUP_INTERVAL_MS) {
            return; //already backed up recently (possibly by another tab)
        }
        //Claim the slot BEFORE reading the data so a second tab loading at the same moment
        //sees a fresh lastCreated and skips instead of writing a duplicate snapshot.
        originalLastCreated = meta.lastCreated;
        meta.lastCreated = now;
        await store.setItem(AUTO_BACKUP_META_KEY, meta);
        await takeBackupSnapshot(store, storeName, now);
    } catch (err) {
        //The slot claim was persisted above so another tab would not duplicate a snapshot.
        //If the snapshot itself failed partway (e.g. a transient storage error), roll the
        //claim back so a momentary failure does NOT suppress all backups for the full
        //30-minute interval. The snapshot-list members were trimmed only right before the
        //final meta write, which never ran on this path, so the persisted snapshots list is
        //still intact; we only need to undo lastCreated.
        if (originalLastCreated !== undefined) {
            try {
                let m = await getAutoBackupMeta(store);
                m.lastCreated = originalLastCreated;
                await store.setItem(AUTO_BACKUP_META_KEY, m);
            } catch (e2) {
                console.log("Could not roll back auto-backup claim:", e2);
            }
        }
        console.log("Auto-backup skipped:", err);
    } finally {
        autoBackupInFlight = false;
    }
}

//Snapshot, then download it as "{DEPT}backup MM-DD-YY HH-MM.json".
async function backupAllDataNow(store, storeName) {
    let iso = await takeBackupSnapshot(store, storeName, Date.now(),
        backupDepartment(storeName) + " backup saved and downloaded.");
    await downloadBackupSnapshot(store, storeName, iso);
    return iso;
}

async function downloadBackupSnapshot(store, storeName, iso) {
    let snapshot = await store.getItem(backupSnapshotKey(iso));
    if (!snapshot) {
        showToast("That backup could not be found.", "error");
        return false;
    }
    let blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    let url = URL.createObjectURL(blob);
    let link = document.createElement("a");
    link.href = url;
    link.download = backupFilename(storeName || snapshot._store, iso);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 0);
    return true;
}

//Overwrite the semester's data from a snapshot (storage key) or a parsed .json object.
async function restoreBackupSnapshot(store, snapshotOrIso) {
    let snapshot = snapshotOrIso;
    if (typeof snapshotOrIso === "string") {
        snapshot = await store.getItem(backupSnapshotKey(snapshotOrIso));
    }
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
        showToast("That backup could not be read.", "error");
        return false;
    }

    let restored = 0;
    for (let i = 0; i < Schema.keys.length; i++) {
        let key = Schema.keys[i];
        if (snapshot[key] !== undefined) {
            await store.setItem(key, snapshot[key]);
            restored++;
        }
    }
    if (restored === 0) {
        showToast("That file does not contain Schedulator data.", "error");
        return false;
    }
    document.dispatchEvent(new CustomEvent("autoBackupsChanged"));
    return true;
}

async function deleteBackupSnapshot(store, iso) {
    await store.removeItem(backupSnapshotKey(iso));
    store.clearCache(backupSnapshotKey(iso));
    let meta = await getAutoBackupMeta(store);
    meta.snapshots = meta.snapshots.filter(function(t) { return t !== iso; });
    await store.setItem(AUTO_BACKUP_META_KEY, meta);
    document.dispatchEvent(new CustomEvent("autoBackupsChanged"));
}

// ========== CROSS-INSTANCE IMPORT (collated "all departments" export) ==========

//Validate a parsed uploaded file as a collated all-departments export (the file produced by
//the Backup page's "Export All Stores"). Returns {valid, stores:[{name, counts}]} — valid only
//when at least one named entry holds at least one application key. Pure, so it can decide the
//confirm-dialog text before anything is written.
function collatedImportPlan(payload) {
    let invalid = { valid: false, stores: [] };
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return invalid;
    }
    if (payload._type !== "schedulator-collated" || !payload.stores || typeof payload.stores !== "object" || Array.isArray(payload.stores)) {
        return invalid;
    }
    let stores = [];
    for (let name in payload.stores) {
        if (!Object.prototype.hasOwnProperty.call(payload.stores, name)) {
            continue;
        }
        if (!name || typeof name !== "string") {
            continue;
        }
        let rec = payload.stores[name];
        if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
            continue;
        }
        let hasAppKey = Schema.keys.some(function (k) { return rec[k] !== undefined; });
        if (!hasAppKey) {
            continue;
        }
        stores.push({
            name: name,
            counts: {
                faculty: Array.isArray(rec.faculty) ? rec.faculty.length : 0,
                courses: Array.isArray(rec.courses) ? rec.courses.length : 0,
                sections: (rec.semesterData && Array.isArray(rec.semesterData.currSections)) ? rec.semesterData.currSections.length : 0,
                prefs: Array.isArray(rec.facultyPreferences) ? rec.facultyPreferences.length : 0
            }
        });
    }
    return { valid: stores.length > 0, stores: stores };
}

//Import every semester store from a collated payload into THIS browser. Each store is written
//to the localforage instance NAMED for it (openSemesterStore), so the data lands where this
//instance's Home page would look for it. Before overwriting a store that already holds data,
//a safety auto-backup snapshot of the existing data is taken (same mechanism as the 30-minute
//backups), so an accidental import is reversible. Returns {imported:[names], skipped:[names]}.
async function restoreCollatedBackup(payload) {
    let out = { imported: [], skipped: [] };
    let plan = collatedImportPlan(payload);
    if (!plan.valid) {
        return out;
    }
    for (let i = 0; i < plan.stores.length; i++) {
        let name = plan.stores[i].name;
        try {
            //Reuse the page's open instance for the matching semester so its read cache stays coherent.
            let store = (typeof currStore !== "undefined" && currStore === name && typeof currentStore !== "undefined" && currentStore)
                ? currentStore
                : openSemesterStore(name);

            //Safety snapshot when the target already holds application data.
            let keys = await store.keys();
            let hasData = keys.some(function (k) { return Schema.keys.indexOf(k) !== -1; });
            if (hasData) {
                await takeBackupSnapshot(store, name, Date.now(),
                    backupDepartment(name) + " pre-import backup saved.");
            }

            let rec = payload.stores[name];
            for (let j = 0; j < Schema.keys.length; j++) {
                let key = Schema.keys[j];
                if (rec[key] !== undefined) {
                    await store.setItem(key, rec[key]);
                }
            }
            out.imported.push(name);
        } catch (err) {
            console.log("Could not import " + name + ":", err);
            out.skipped.push(name);
        }
    }
    document.dispatchEvent(new CustomEvent("autoBackupsChanged"));
    return out;
}

// ========== ORPHAN CLEANUP (course-list changes vs. faculty assignments) ==========

//Every course number that still exists. For a course WITH stable section numbers, ONLY those
//section numbers are valid — its bare base number was superseded by them, so old faculty
//entries pointing at the bare number (pre-numbering relics, e.g. "CDS-180" alongside
//"CDS-180-01…") are orphans. A course WITHOUT sectionNumbers keeps its bare base number
//valid (legacy/0-section data). All keys normalized via courseNumberKey (trim + upper-case).
//This is the "master data" index a faculty currentCourses entry must match to stay alive.
function buildValidCourseNumSet(courses) {
    let valid = new Set();
    if (!Array.isArray(courses)) {
        return valid;
    }
    courses.forEach(function (c) {
        if (!c) {
            return;
        }
        let sectionNumbers = Array.isArray(c.sectionNumbers) ? c.sectionNumbers : [];
        if (sectionNumbers.length > 0) {
            sectionNumbers.forEach(function (sn) {
                let key = courseNumberKey(sn);
                if (key) {
                    valid.add(key);
                }
            });
        } else {
            let base = courseNumberKey(c.num);
            if (base) {
                valid.add(base);
            }
        }
    });
    return valid;
}

//Remove every faculty currentCourses entry whose num is NOT in the valid set (i.e. the
//course was deleted, renamed, or replaced by a re-import). This drops the orphaned class
//WITH its days/time/method link. Matching is case-insensitive; surviving entries are left
//untouched; a faculty member left with nothing has currentCourses deleted outright (same
//shape killZeroSections leaves). Returns the number of orphaned entries removed.
function removeOrphanFacultyCourses(faculty, validNums) {
    //An EMPTY valid set is meaningful (no courses left -> every link is an orphan);
    //only a missing set cleans nothing, so a bad caller can't wipe data by accident.
    if (!Array.isArray(faculty) || !(validNums instanceof Set)) {
        return 0;
    }
    let removed = 0;
    faculty.forEach(function (f) {
        if (!f || !Array.isArray(f.currentCourses)) {
            return;
        }
        let kept = f.currentCourses.filter(function (cc) {
            let ok = cc && cc.num && validNums.has(courseNumberKey(cc.num));
            if (!ok) {
                removed++;
            }
            return ok;
        });
        if (kept.length > 0) {
            f.currentCourses = kept;
        } else {
            delete f.currentCourses;
        }
    });
    return removed;
}