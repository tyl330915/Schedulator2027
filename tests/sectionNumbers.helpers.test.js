// Tests for stable section numbering helpers in schema.js.
// Run with: node tests/sectionNumbers.helpers.test.js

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
    console: console
};
vm.createContext(sandbox);
load(sandbox, 'app/js/schema.js');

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

// --- appendSectionNumbers: gap-first, lowest unused suffix, never renumbers ---

test('appends the next number when there are no gaps', function () {
    assert.deepEqual(
        sandbox.appendSectionNumbers('COR-110', ['COR-110-01', 'COR-110-02'], 1),
        ['COR-110-03']
    );
});

test('fills the lowest gap first after a middle section was removed', function () {
    // 05 was removed; numbers 01-04 and 06-10 remain untouched
    let existing = ['COR-110-01', 'COR-110-02', 'COR-110-03', 'COR-110-04',
        'COR-110-06', 'COR-110-07', 'COR-110-08', 'COR-110-09', 'COR-110-10'];
    assert.deepEqual(
        sandbox.appendSectionNumbers('COR-110', existing, 1),
        ['COR-110-05']
    );
});

test('fills the gap, then continues past the maximum', function () {
    assert.deepEqual(
        sandbox.appendSectionNumbers('COR-110', ['COR-110-01', 'COR-110-03'], 2),
        ['COR-110-02', 'COR-110-04']
    );
});

test('numbers a fresh course from 01', function () {
    assert.deepEqual(
        sandbox.appendSectionNumbers('COR-110', [], 3),
        ['COR-110-01', 'COR-110-02', 'COR-110-03']
    );
});

test('adding zero sections adds nothing', function () {
    assert.deepEqual(sandbox.appendSectionNumbers('COR-110', ['COR-110-01'], 0), []);
});

test('never mutates or renumbers the existing array', function () {
    let existing = ['COR-110-02'];
    sandbox.appendSectionNumbers('COR-110', existing, 1);
    assert.deepEqual(existing, ['COR-110-02']);
});

// --- compactSectionRange: display string showing gaps ---

test('compact range collapses consecutive numbers and shows gaps', function () {
    assert.strictEqual(
        sandbox.compactSectionRange(['COR-110-01', 'COR-110-02', 'COR-110-03']),
        '01-03'
    );
    assert.strictEqual(
        sandbox.compactSectionRange(['COR-110-01', 'COR-110-02', 'COR-110-03',
            'COR-110-05', 'COR-110-07', 'COR-110-08']),
        '01-03, 05, 07-08'
    );
});

test('compact range handles a single section and empty lists', function () {
    assert.strictEqual(sandbox.compactSectionRange(['COR-110-04']), '04');
    assert.strictEqual(sandbox.compactSectionRange([]), '');
    assert.strictEqual(sandbox.compactSectionRange(undefined), '');
});

// --- preserveAssignedFaculty: rebuilds must not wipe who teaches what ---

test('carries assignments over to the rebuilt section list by sectionNum', function () {
    let oldSections = [
        { baseNum: 'COR-110', sectionNum: 'COR-110-01', sectionIndex: 1, assignedFaculty: 'Smith, Amy' },
        { baseNum: 'COR-110', sectionNum: 'COR-110-02', sectionIndex: 2, assignedFaculty: null },
        { baseNum: 'COR-110', sectionNum: 'COR-110-05', sectionIndex: 5, assignedFaculty: 'Jones, Bob' }
    ];
    let rebuilt = [
        { baseNum: 'COR-110', sectionNum: 'COR-110-01', sectionIndex: 1, assignedFaculty: null },
        { baseNum: 'COR-110', sectionNum: 'COR-110-05', sectionIndex: 2, assignedFaculty: null },
        { baseNum: 'COR-110', sectionNum: 'COR-110-06', sectionIndex: 3, assignedFaculty: null }
    ];
    let out = sandbox.preserveAssignedFaculty(oldSections, rebuilt);
    assert.strictEqual(out[0].assignedFaculty, 'Smith, Amy');
    assert.strictEqual(out[1].assignedFaculty, 'Jones, Bob');
    assert.strictEqual(out[2].assignedFaculty, null); // fresh section stays unassigned
});

test('preservation tolerates missing/old-format data', function () {
    let rebuilt = [{ baseNum: 'X', sectionNum: 'X-01', sectionIndex: 1, assignedFaculty: null }];
    assert.deepEqual(sandbox.preserveAssignedFaculty(null, rebuilt), rebuilt);
    assert.deepEqual(sandbox.preserveAssignedFaculty(undefined, rebuilt), rebuilt);
    assert.deepEqual(sandbox.preserveAssignedFaculty([{ sections: 3 }], rebuilt), rebuilt);
});

process.exit(failures > 0 ? 1 : 0);
