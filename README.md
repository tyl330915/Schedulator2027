# Schedulator

A vanilla-JavaScript single-page-application for building faculty teaching schedules.
Backed by [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) via
[localforage](https://localforage.github.io/localForage/). No build step — open `index.html`
in a browser (or wrap in Electron). All JS lives in `app/js/`, all pages in `app/html/`.

## Data model (single source of truth: `app/js/schema.js`)

Every semester is its own localforage database named `"<DIVISION> <Semester> <Year>"` (e.g. `BUS Fall 2026`).
The name of the currently-selected database is stored under the `currentStore` key in the default
localforage database. One shared accessor, `openSemesterStore(name)`, opens any semester database
and wraps `getItem`/`setItem` with an in-memory cache and schema normalization. Within each semester
database there are four keys:

### `faculty` — array of faculty records
```
firstName      string   e.g. "Jane"
lastName       string   e.g. "Smith"
status         "PT" | "FT"
email          string
available      boolean  (the ONLY truthy form; see isAvailability())
notes          string   free-form notes (preserved on save)
currentCourses array    one entry per class assigned this semester:
                          { num, days, time, method, ... }
```
- `days` is `"M/TH"` (twice a week) or `"M"` (once a week). `time` is a block string such as
  `"Block 1: 8:30 AM-9:45 AM"`; see `parseBlockTime.js` (`classBlocks`) for all block names and
  `reverseBlockTime` for the inverse.
- A class whose time/days are empty is "unscheduled" and appears in the holding pen.

### `courses` — array of course records
```
div      string   division, e.g. "BUS"
num      string   course number, e.g. "BUS-101" (hyphenated, no spaces)
title    string
loc      string   "General Classroom" | "DBL" | "FLD" | "MONT" | "OFF" | "OL" | "HYBRD"
method   string   "STN" | "IND" | "LAB" | "FLD" | "STU" | "ONL" | "ONLSY" | "HYB"
sem      string   "FA" | "SP" | "SU"
sections number   number of sections offered this semester
```

### `semesterData` — a SINGLE object (never an array)
```
currProf                  string   currently-selected professor name ("Last, First")
currRequiredCoursesCount  number   total sections required (sum of course sections > 0)
currSections              array    the courses that have sections > 0 (with their .sections value)
currSectionCount          number   count of sections that have a faculty name assigned
registrarMaxPerTimePeriod number   the target number of classes per time slot (default 5)
```
Older versions of the app accidentally wrote `semesterData` as an array; `normalizeSemesterData`
upgrades a stored array to this object automatically on read.

### `facultyPreferences` — array of survey results, one per faculty respondent
```
prefEmail   string   respondent email (used to match to faculty by email)
name        string   "Last, First"
factors     string   unavailability reasons
numBackToBack, singleDouble, PTThisYear, FTThisYear, PTSummer, FTSummer,
whyNot4, overLoad, comments
dream       string   ";"-separated desired time blocks
notAvail    string   ";"-separated unwanted time blocks
past        string   ";"-separated course numbers taught before
wouldLike   string   ";"-separated course numbers willing to teach
shouldNot   string   ";"-separated course numbers to avoid
```

## Pages

| Page                     | Purpose                                                       |
|--------------------------|---------------------------------------------------------------|
| index.html               | pick division / semester / year, create or switch semesters   |
| app/html/faculty.html    | add/edit/delete faculty, load from CSV, set availability      |
| app/html/courses.html    | add/edit/delete courses, set section counts, load from CSV    |
| app/html/survey.html     | load the faculty-preference survey CSV                        |
| app/html/assignCourses.html | drag faculty names onto course boxes                        |
| app/html/scheduleIndividuals.html | one professor's week grid, drag classes into time slots |
| app/html/weekGrid.html   | whole-department week grid                                    |
| app/html/spreadsheet.html| export the full schedule in registrar format                  |
| app/html/report.html     | "who is missing / overloaded" report                          |
| app/html/backup.html     | back up & restore the localforage databases                   |

## Shared grid component

Both scheduling views render the same weekly grid via `app/js/grid.js`
(`buildWeekGrid({ tableId, showCounters, chartInW230, dayHeaders })`). The single-instructor view
(`scheduleIndividuals`) and department view (`weekGrid`) differ only in the options passed — the
`<td>` markup is no longer hand-duplicated.

## Noteworthy conventions

- All storage access goes through a wrapped instance from `openSemesterStore(name)`, so reads are
  cached in memory and writes go straight through to IndexedDB.
- Message dialogs: `showToast(message, type)` (in `schema.js`) replaces `alert()`. Destructive
  confirmations still use the native `confirm()`.
- Escape anything dynamic before `innerHTML`: `escapeHtmlUnsafe()` in `schema.js`.

## Theming & CSS

- **Light/dark mode.** Every page loads `app/css/base.css`, which defines theme tokens as CSS
  custom properties under `:root` (light) and `[data-theme="dark"]` (dark). `app/js/theme.js`
  applies the stored choice before first paint (key `schedulator-theme` in localStorage) and
  injects a sun/moon toggle at the far right of the navbar (or fixed top-right on the home page).
- **One shared foundation.** `base.css` is the single source for the shared components that used to
  be copy-pasted into every page stylesheet: buttons, tables, dialogs, scheduling draggers,
  right-click menus, form controls, and the `.row` layout helper. Page stylesheets (`faculty.css`,
  `weekGrid.css`, …) only contain rules specific to that page and override the shared colors.
  Load order is always `base.css` → `navbar.css` → page css, so keep page-specific overrides in the
  page file.