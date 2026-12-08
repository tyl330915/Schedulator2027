# Section Numbering Redesign Plan (Updated)

## Executive Summary

Move section number generation from the Spreadsheet page (runs every export) → Courses page (runs once when user sets section count). Sections get persistent identifiers (e.g., `COR-110-01` through `COR-110-07`) that flow through Assign Courses → Spreadsheet → Week Grid / Schedule Individuals without renumbering.

**Simplified for v1**: No location-based reassignment (50/70/71/81 ranges deferred). Just **sequential numbering 01–40** assigned at course entry, stable thereafter.

---

## 1. Data Model Changes

### 1.1 Schema Updates (`schema.js`)

**Course record** — add `sectionNumbers` array:
```javascript
courses: {
    div: "",
    num: "",           // base number, e.g. "COR-110"
    title: "",
    loc: "",
    method: "",
    sem: "",
    sections: 0,       // user-entered count (max 40)
    sectionNumbers: [] // generated: ["COR-110-01", "COR-110-02", ...]
}
```

**SemesterData record** — `currSections` becomes array of *individual section objects*:
```javascript
semesterData: {
    currProf: "",
    currRequiredCoursesCount: 0,
    currSections: [     // one entry PER SECTION (not per course)
        { baseNum: "COR-110", sectionNum: "COR-110-01", sectionIndex: 1, assignedFaculty: null },
        { baseNum: "COR-110", sectionNum: "COR-110-02", sectionIndex: 2, assignedFaculty: null },
        ...
    ],
    currSectionCount: 0,
    registrarMaxPerTimePeriod: 5
}
```

**Faculty.currentCourses** — store **full section number** (e.g., `COR-110-01`) in `num` field. No separate `baseNum` needed — can parse from `num` via `parseSectionNumber()`.

### 1.2 Normalization Helpers (add to `schema.js`)

- `generateSectionNumbers(baseNum, count)` → returns `["baseNum-01", ..., "baseNum-NN"]` (zero-padded, max 40)
- `parseSectionNumber(fullNum)` → returns `{ baseNum, sectionIndex, suffix }` (e.g., `"COR-110-01"` → `{ baseNum: "COR-110", sectionIndex: 1, suffix: "01" }`)
- `MAX_SECTIONS_PER_COURSE = 40`

---

## 2. Courses Page (`courses.js`, `coursesCRUD.js`, `courses.html`)

### 2.1 Add Course Flow
1. User fills form, enters `sections` count (1–40)
2. On submit (`addCourse()`):
   - Validate base number format (existing logic)
   - Call `generateSectionNumbers(baseNum, sections)` → `["COR-110-01", ..., "COR-110-07"]`
   - Save course record with `sectionNumbers` array
3. `saveData()` → `getCurrentTotalSections()` expands course into individual sections in `semesterData.currSections`

### 2.2 Edit Course Flow (Inline Editing)
- When user changes `sections` count:
  - **Increase**: append new section numbers (`COR-110-08`, `COR-110-09`…)
  - **Decrease**: show modal listing sections that would be removed (highest indices first), let user confirm each orphaned faculty assignment
  - Update `sectionNumbers` array and `semesterData.currSections`

### 2.3 Delete Course
- Before deleting, check `semesterData.currSections` for any assigned faculty on that course's sections
- Show modal with list of affected assignments, let user decide (reassign / unassign / cancel)
- Call existing `killZeroSections()` but pass full section numbers

### 2.4 Display (No UI Change to Table Structure)
- Table still shows **one row per course**
- "Sections" column shows count + range: `7 (01–07)`
- `generateTable()` reads `sectionNumbers.length` for display

### 2.5 CSV Import (`parseCSV.js`)
- If CSV has `Sections` column, parse it and call `generateSectionNumbers()` for each row (clamp to 40)
- If no `Sections` column, default to 0 (user edits later)

---

## 3. Assign Courses Page (`assignCoursesBuild.js`, `assignCoursesDND.js`, `assignCoursesSingleNames.js`)

### 3.1 Data Source
- Read `semesterData.currSections` (one entry per section)
- Each entry: `{ baseNum, sectionNum, sectionIndex, assignedFaculty }`

### 3.2 UI Changes
- **One drop box per section** (not per course)
- Label shows `sectionNum` (e.g., `COR-110-01`) + course title
- **Visual grouping**: sections of same base course grouped together (e.g., `COR-110-01`, `COR-110-02` then `COR-111-01`, `COR-111-02`)
  - Add a header row or visual separator per base course

### 3.3 Drag-Drop Logic (`assignCoursesDND.js`)
- When faculty dropped on a section box:
  - Update `section.assignedFaculty = facultyName`
  - Update `faculty.currentCourses` → push `{ num: sectionNum, days, time, method, ... }` (full section number!)
  - **No reassignment of section numbers** — numbers are stable once generated
  - Show toast: "Assigned [faculty] to [sectionNum]"

### 3.4 Section Number Reassignment
- **NOT in v1** — deferred per user request
- Section numbers never change after generation

---

## 4. Spreadsheet Page (`spreadsheetSortSchedule.js`)

### 4.1 Remove `addSectionNumbers()`
- **Delete entirely** — no longer needed

### 4.2 Use Existing Section Numbers
- `assembleData()` reads `faculty.currentCourses[j].num` (already `COR-110-01`)
- Pass directly to `createFinalForm()` → `sectionName` column
- No modification of course numbers

### 4.3 Sorting
- Keep existing sort (by faculty name, then section number, then time)
- Section numbers now stable across exports

---

## 5. Week Grid Page (`weekGrid.js` / related) & Schedule Individuals (`scheduleIndividuals.js`)

### 5.1 Display Section Numbers
- Both pages read `faculty.currentCourses` which now has full section numbers
- Update display to show section number (e.g., `COR-110-01`) instead of base number
- No logic changes needed — just display the `num` field

---

## 6. Backup/Restore & CSV Load (`backupSpreadsheet.js`)

### 6.1 `loadSpreadsheet()` → `updateCourseCounts()`
- When loading registrar CSV:
  - Count sections per base course (existing `countCourses()`)
  - For each course, call `generateSectionNumbers(baseNum, count)` (clamp to 40)
  - Save course with `sectionNumbers` array
  - Expand into `semesterData.currSections`

### 6.2 `setFacultyCourses()`
- Registrar CSV includes `Section Name` with suffix (e.g., `COR-110-01`)
- Parse and store **full section number** in `faculty.currentCourses[num]`
- Match against `semesterData.currSections` to set `assignedFaculty`

### 6.3 Restore Backup
- Snapshots already store full `courses` and `semesterData` — no changes needed
- Ensure `schema.js` normalization handles new fields

---

## 7. Migration Strategy (Existing Data) — **Critical for Backward Compatibility**

### 7.1 Detection Logic: Old vs New Format

| Data | Old Format (pre-migration) | New Format (post-migration) |
|------|---------------------------|----------------------------|
| **Course** | `{ num: "COR-110", sections: 7 }` | `{ num: "COR-110", sections: 7, sectionNumbers: ["COR-110-01",...] }` |
| **semesterData.currSections** | `[{ num: "COR-110", sections: 7, ... }]` (course objects) | `[{ baseNum: "COR-110", sectionNum: "COR-110-01", sectionIndex: 1, assignedFaculty: null }, ...]` (section objects) |
| **faculty.currentCourses[i].num** | `"COR-110"` (base number) | `"COR-110-01"` (full section number) |

**Detection functions** (add to `schema.js`):
```javascript
function isOldCourseFormat(course) {
    return course && course.sections > 0 && (!course.sectionNumbers || course.sectionNumbers.length === 0);
}

function isOldSemesterDataFormat(semData) {
    if (!semData || !Array.isArray(semData.currSections) || semData.currSections.length === 0) return false;
    // Old format: entries have 'sections' property (course-level)
    // New format: entries have 'sectionNum' property (section-level)
    return semData.currSections.some(s => s.sections !== undefined && s.sectionNum === undefined);
}

function isOldFacultyCourseFormat(courseEntry) {
    // Old: num is base (e.g., "COR-110" - no section suffix)
    // New: num has section suffix (e.g., "COR-110-01")
    return courseEntry && courseEntry.num && !courseEntry.num.match(/-\d{2}$/);
}
```

### 7.2 Normalization (Runs on EVERY Load — `schema.js`)

**`normalizeCourseList()`** — ensure `sectionNumbers` exists:
```javascript
function normalizeCourseList(courses) {
    if (!Array.isArray(courses)) return [];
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
```

**`normalizeSemesterData()`** — expand old course-format `currSections` to section objects:
```javascript
function normalizeSemesterData(sd) {
    if (!sd || Array.isArray(sd)) return defaultSemesterData();
    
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

function expandCourseSectionsToSectionObjects(courseSections) {
    // Convert [{ num: "COR-110", sections: 7, ... }, ...] 
    // to [{ baseNum, sectionNum, sectionIndex, assignedFaculty }, ...]
    let result = [];
    for (let cs of courseSections) {
        if (!cs.num || !cs.sections) continue;
        let baseNum = cs.num;
        let sectionNumbers = cs.sectionNumbers && cs.sectionNumbers.length > 0 
            ? cs.sectionNumbers 
            : generateSectionNumbers(baseNum, Math.min(cs.sections, MAX_SECTIONS_PER_COURSE));
        for (let i = 0; i < sectionNumbers.length; i++) {
            result.push({
                baseNum: baseNum,
                sectionNum: sectionNumbers[i],
                sectionIndex: i + 1,
                assignedFaculty: null  // old format had no per-section assignment
            });
        }
    }
    return result;
}
```

**`normalizeFacultyList()`** — handle both old and new `currentCourses` format:
```javascript
function normalizeFacultyList(fac) {
    if (!Array.isArray(fac)) return [];
    return fac.map(function(f) {
        f = f || {};
        let currentCourses = Array.isArray(f.currentCourses) ? f.currentCourses : [];
        // Normalize each course entry: ensure num is full section number if possible
        currentCourses = currentCourses.map(cc => {
            cc = cc || {};
            // If old format (base num only), we can't auto-convert without semesterData context
            // Leave as-is; migration will fix when semesterData is available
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
```

### 7.3 One-Time Migration (Runs Once Per Semester — `currentStorage.js`)

In `openCurrentStore()`, after store is ready:
```javascript
async function openCurrentStore(name) {
    currStore = name;
    currentStore = openSemesterStore(name);
    // ... existing UI update code ...

    // === ONE-TIME MIGRATION ===
    await migrateSemesterDataIfNeeded(currentStore, name);
    // ===========================

    document.dispatchEvent(new CustomEvent("storeReady", { detail: { name: name } }));
    // ... auto-backup code ...
    return currentStore;
}

async function migrateSemesterDataIfNeeded(store, storeName) {
    const MIGRATION_FLAG = '_sectionNumberingMigrated';
    
    // Check if already migrated
    let migrated = await store.getItem(MIGRATION_FLAG);
    if (migrated === true) return; // already done

    try {
        // Load raw (unnormalized) data to detect old format
        let rawCourses = await store._driver.getItem('courses');
        let rawSemData = await store._driver.getItem('semesterData');
        let rawFaculty = await store._driver.getItem('faculty');
        
        let needsMigration = false;
        
        // Check courses
        if (Array.isArray(rawCourses)) {
            for (let c of rawCourses) {
                if (isOldCourseFormat(c)) { needsMigration = true; break; }
            }
        }
        // Check semesterData
        if (!needsMigration && rawSemData && isOldSemesterDataFormat(rawSemData)) {
            needsMigration = true;
        }
        // Check faculty (has old format currentCourses)
        if (!needsMigration && Array.isArray(rawFaculty)) {
            for (let f of rawFaculty) {
                if (Array.isArray(f.currentCourses)) {
                    for (let cc of f.currentCourses) {
                        if (isOldFacultyCourseFormat(cc)) { needsMigration = true; break; }
                    }
                }
                if (needsMigration) break;
            }
        }
        
        if (!needsMigration) {
            await store.setItem(MIGRATION_FLAG, true);
            return;
        }

        console.log(`[Migration] Migrating semester "${storeName}" to section numbering v2...`);

        // 1. Get normalized courses (will have sectionNumbers generated)
        let courses = await store.getItem('courses'); // uses normalized version
        
        // 2. Rebuild semesterData.currSections from courses
        let semData = await store.getItem('semesterData'); // normalized
        let newCurrSections = [];
        for (let c of courses) {
            if (c.sectionNumbers && c.sectionNumbers.length > 0) {
                for (let i = 0; i < c.sectionNumbers.length; i++) {
                    newCurrSections.push({
                        baseNum: c.num,
                        sectionNum: c.sectionNumbers[i],
                        sectionIndex: i + 1,
                        assignedFaculty: null
                    });
                }
            }
        }
        
        // 3. Update faculty.currentCourses: convert base num to full section num where possible
        // Strategy: for each faculty course with base num, find matching section in newCurrSections
        // that doesn't have assignedFaculty yet, assign it, and use that sectionNum
        let faculty = await store.getItem('faculty');
        let sectionAssignmentIndex = {}; // baseNum -> next unassigned section index
        
        for (let f of faculty) {
            if (Array.isArray(f.currentCourses)) {
                for (let cc of f.currentCourses) {
                    if (isOldFacultyCourseFormat(cc)) {
                        let baseNum = cc.num;
                        // Find first unassigned section for this baseNum
                        let sectionIdx = sectionAssignmentIndex[baseNum] || 0;
                        let targetSection = newCurrSections.find((s, idx) => 
                            s.baseNum === baseNum && s.assignedFaculty === null && idx >= sectionIdx
                        );
                        if (targetSection) {
                            targetSection.assignedFaculty = f.lastName + ", " + f.firstName;
                            cc.num = targetSection.sectionNum; // Convert to full section number
                            sectionAssignmentIndex[baseNum] = newCurrSections.indexOf(targetSection) + 1;
                        }
                        // If no unassigned section found, leave as base num (will show as unassigned in UI)
                    }
                }
            }
        }
        
        // 4. Save all migrated data
        await store.setItem('courses', courses);           // now has sectionNumbers
        await store.setItem('semesterData', {              // now has expanded currSections
            ...semData,
            currSections: newCurrSections,
            currSectionCount: newCurrSections.length
        });
        await store.setItem('faculty', faculty);           // now has full section numbers
        
        // 5. Mark migration complete
        await store.setItem(MIGRATION_FLAG, true);
        console.log(`[Migration] Completed for "${storeName}"`);
        
        // Notify UI if on courses page
        document.dispatchEvent(new CustomEvent("migrationComplete", { detail: { storeName } }));
        
    } catch (err) {
        console.error("[Migration] Failed:", err);
        // Don't set flag on failure - will retry next load
    }
}
```

### 7.4 User Workflow After Migration

1. **User opens app** → migration runs silently in background
2. **Courses page** → shows one row per course with "Sections: 7 (01–07)"
3. **User sees old duplicate course entries** (e.g., "COR-110-01", "COR-110-02" as separate rows from old CSV import)
4. **User deletes unnecessary rows** using existing Delete button → `killZeroSections()` cleans up faculty assignments
5. **Assign Courses page** → shows one drop box per section (COR-110-01, COR-110-02...)
6. **Spreadsheet/Week Grid/Schedule Individuals** → display full section numbers

### 7.5 Edge Cases Handled

| Edge Case | Handling |
|-----------|----------|
| Course has `sections: 5` but only 3 sectionNumbers | Normalization generates missing 2 |
| semesterData has mix of old/new format entries | `expandCourseSectionsToSectionObjects` processes all |
| Faculty has base num but no matching section in newCurrSections | Left as base num; shows as unassigned in Assign Courses |
| Migration runs twice (two tabs) | `MIGRATION_FLAG` prevents duplicate work |
| Migration fails mid-way | Flag not set; retries on next load |
| User never had sections > 0 | No migration needed; flag set immediately |

---

## 8. Files to Modify

| File | Changes |
|------|---------|
| `schema.js` | Add `sectionNumbers` to course record; expand `currSections` to section objects; add helpers (`generateSectionNumbers`, `parseSectionNumber`, `MAX_SECTIONS_PER_COURSE=40`); **update normalization functions** (`normalizeCourseList`, `normalizeSemesterData`, `normalizeFacultyList`); add format detection functions |
| `courses.js` | `getCurrentTotalSections()` expands to section objects; `showAllCourses()` displays range |
| `coursesCRUD.js` | `addCourse()` generates section numbers; edit/delete handles section-level changes with modals |
| `parseCSV.js` | Import generates section numbers from Sections column (max 40) |
| `assignCoursesBuild.js` | Read `currSections` (sections), render one box per section, grouped by base course |
| `assignCoursesDND.js` | Drop handler updates `assignedFaculty`, stores full sectionNum in faculty, shows toast |
| `assignCoursesSingleNames.js` | Update to work with section-level data |
| `spreadsheetSortSchedule.js` | **Remove `addSectionNumbers()`**; use `num` directly |
| `backupSpreadsheet.js` | `updateCourseCounts()` generates section numbers (max 40); `setFacultyCourses()` uses full sectionNum |
| `currentStorage.js` | Add **one-time migration logic** in `openCurrentStore()` (`migrateSemesterDataIfNeeded`) |
| `weekGrid.js` / `weekFillClasses.js` / `weekDragAndDrop.js` | Display section numbers (read `num` field) |
| `scheduleIndividuals.js` / `schedFillClasses.js` / `schedDragAndDrop.js` | Display section numbers |

---

## 9. Anticipated Problems & Mitigations

| Problem | Mitigation |
|---------|------------|
| **Old faculty.currentCourses has base num** | Migration normalizes on load. `killZeroSections()` updated to match full sectionNum. |
| **CSV import doesn't have Sections column** | Default to 0; user edits on Courses page. |
| **Range collision (two courses both want COR-110-01)** | Numbers are **per base course** — `COR-110-01` and `BUS-200-01` are independent. |
| **Deleting a course with assigned sections** | Modal shows affected faculty/sections; user chooses reassign/unassign/cancel before delete commits. |
| **User enters >40 sections** | Clamp to 40 in `generateSectionNumbers()` and UI validation; show toast. |
| **Performance with many sections** | `currSections` array grows (e.g., 200 courses × 5 sections = 1000 entries). Still trivial for JS. |

---

## 10. Testing Checklist

### New Functionality
- [ ] Add course with 5 sections → verify `sectionNumbers` = 01–05, `currSections` has 5 entries
- [ ] Add course with 45 sections → clamped to 40, toast shown
- [ ] Edit course: 5 → 7 sections → two new sections appended (06, 07)
- [ ] Edit course: 7 → 4 sections → modal shows sections 05,06,07 with assigned faculty; user decides
- [ ] Delete course with assigned sections → modal shows assignments, user chooses action
- [ ] Assign Courses page: one drop box per section, labeled with full sectionNum, grouped by base course
- [ ] Drag faculty to section → faculty.currentCourses gets full sectionNum, toast shown
- [ ] Spreadsheet export → sectionName column shows stable, correct numbers
- [ ] CSV import with Sections column → generates section numbers (max 40)
- [ ] Week Grid → displays section numbers (e.g., `COR-110-01`)
- [ ] Schedule Individuals → displays section numbers
- [ ] Backup/restore → section numbers persist

### Migration / Backward Compatibility
- [ ] **Fresh semester** (no data) → works normally, no migration flag set
- [ ] **Existing semester with old format** (courses have `sections` but no `sectionNumbers`, semesterData has course-format `currSections`, faculty has base nums) → migration runs, generates sectionNumbers, expands currSections, converts faculty.currentCourses.num to full section numbers, sets migration flag
- [ ] **Existing semester already migrated** → migration flag detected, skips migration
- [ ] **Partial migration** (some courses have sectionNumbers, some don't) → normalization fills in missing, migration expands currSections
- [ ] **Faculty has base num but no matching section** (e.g., assigned to deleted course) → left as base num, shows in Assign Courses as unassigned
- [ ] **Two tabs open same semester** → first tab migrates, second tab sees flag and skips
- [ ] **Migration failure** (storage error) → flag not set, retries on next load, console error logged
- [ ] **CSV import after migration** → generates sectionNumbers for new courses, expands currSections
- [ ] **Restore backup from pre-migration** → normalization handles old format, migration runs on next open

---

## 11. Implementation Order

1. **Schema & Helpers** (`schema.js`) — foundation
2. **Courses Page CRUD** (`coursesCRUD.js`, `courses.js`) — generate numbers, expand to semesterData
3. **Assign Courses Page** (`assignCoursesBuild.js`, `assignCoursesDND.js`) — render sections grouped, handle drops
4. **Spreadsheet Page** (`spreadsheetSortSchedule.js`) — remove renumbering
5. **Week Grid / Schedule Individuals** — display section numbers
6. **Backup/CSV** (`backupSpreadsheet.js`, `parseCSV.js`) — import/export consistency
7. **Migration** (`currentStorage.js`) — one-time upgrade for existing data
8. **Testing** — run through checklist

---

## 12. Deferred (Future Enhancement)

- Location-based numbering ranges (50=evening, 70=hybrid, 80=online)
- Section number reassignment when assignment type changes
- Visual indicators for section type in Assign Courses

*Plan ready for implementation.*