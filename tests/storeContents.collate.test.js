// Tests for the cross-department collation builder in storeContents.js.
// Run with: node tests/storeContents.collate.test.js
// Loads the REAL schema.js + storeContents.js in a sandbox with a stubbed DOM.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');

function load(sandbox, rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
}

const sandbox = {
    document: { addEventListener: function () {} },
    localStorage: { getItem: function () { return null; }, setItem: function () {} },
    console: console
};
vm.createContext(sandbox);
load(sandbox, 'app/js/schema.js');
load(sandbox, 'app/js/storeContents.js');

let failures = 0;
function test(name, fn) {
    try {
        fn();
        console.log("PASS: " + name);
    } catch (err) {
        failures++;
        console.log("FAIL: " + name);
        console.log("      " + err.message);
    }
}

const COR = {
    faculty: [{ lastName: 'Avery', firstName: 'One' }],
    courses: [{ num: 'HUM-110', sections: 15 }],
    semesterData: { currSections: [{ baseNum: 'HUM-110', assignedFaculty: 'Avery, One' }], currSectionCount: 1 },
    facultyPreferences: [{ prefEmail: 'a@x.edu' }]
};
const EHS = {
    faculty: [], courses: [{ num: 'EDU-200', sections: 3 }], semesterData: { currSections: [] }, facultyPreferences: []
};
const BUS = {
    faculty: [{ lastName: 'Zeta', firstName: 'Nine' }],
    courses: [],
    semesterData: { currSections: [] },
    facultyPreferences: [],
    // Extra internal keys must never leak into the collated export
    _autobackupMeta: { snapshots: ['2026-12-08T09:00:00'], lastCreated: 1 }
};

test('buildCollatedExport bundles every store under its exact name', function () {
    const out = sandbox.buildCollatedExport({ 'COR Fall 2027': COR, 'EHS Fall 2027': EHS, 'BUS Fall 2027': BUS });
    assert.deepEqual(Object.keys(out.stores).sort(), ['BUS Fall 2027', 'COR Fall 2027', 'EHS Fall 2027']);
    assert.deepEqual(out.stores['COR Fall 2027'].courses, COR.courses);
    assert.strictEqual(out.stores['BUS Fall 2027'].faculty.length, 1);
});

test('collated payload is tagged and timestamped', function () {
    const out = sandbox.buildCollatedExport({ 'COR Fall 2027': COR });
    assert.strictEqual(out._type, 'schedulator-collated');
    assert.ok(out._timestamp, 'missing _timestamp');
    assert.ok(typeof out._timestamp === 'string' && out._timestamp.length > 0);
});

test('internal underscore keys are stripped from the export', function () {
    const out = sandbox.buildCollatedExport({ 'BUS Fall 2027': BUS });
    const bus = out.stores['BUS Fall 2027'];
    assert.strictEqual(bus._autobackupMeta, undefined);
    assert.deepEqual(Object.keys(bus).sort(), ['courses', 'faculty', 'facultyPreferences', 'semesterData']);
});

test('no stores and empty records are handled cleanly', function () {
    const empty = sandbox.buildCollatedExport({});
    assert.deepEqual(empty.stores, {});
    const blanks = sandbox.buildCollatedExport({ 'X Fall 2027': { faculty: null, courses: undefined } });
    assert.deepEqual(blanks.stores['X Fall 2027'].faculty, []);
    assert.deepEqual(blanks.stores['X Fall 2027'].courses, []);
});

test('summary line describes a store readably', function () {
    const line = sandbox.storeSummaryLine('COR Fall 2027', COR, false);
    assert.ok(line.indexOf('COR Fall 2027') > -1, 'should name the store');
    assert.ok(line.indexOf('1 faculty') > -1, 'should count faculty');
    assert.ok(line.indexOf('1 course') > -1, 'should count courses');
    assert.ok(line.indexOf('1 section') > -1, 'should count sections');
    assert.ok(line.indexOf('1 assigned') > -1, 'should count assigned sections');
});

process.exit(failures > 0 ? 1 : 0);
