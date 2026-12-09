// Tests for orphaned faculty-course cleanup after course-list changes (schema.js).
// Run with: node tests/facultyOrphanCleanup.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');
const sandbox = {
    document: { addEventListener: function () {}, getElementById: function () { return null; }, dispatchEvent: function () {} },
    console: console
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'app/js/schema.js'), 'utf8'), sandbox, { filename: 'schema.js' });

let failures = 0;
async function test(name, fn) {
    try { await fn(); console.log("PASS: " + name); }
    catch (err) { failures++; console.log("FAIL: " + name); console.log("      " + (err && err.message || err)); }
}

(async function () {

    await test('valid number set: sections always valid; bare base valid only without sections', function () {
        const set = sandbox.buildValidCourseNumSet([
            { num: 'COR-100', sectionNumbers: ['COR-100-01', 'COR-100-02'] },
            { num: 'COR-110', sections: 2, sectionNumbers: [] }
        ]);
        assert.ok(set.has('COR-100-01'));
        assert.ok(set.has('COR-100-02'));
        assert.ok(set.has('COR-110'), 'course without sectionNumbers keeps its bare base number');
        assert.strictEqual(set.has('COR-100'), false, 'base of a sectioned course is superseded by its section numbers');
        assert.strictEqual(set.size, 3);
    });

    await test('matching is trimmed and case-insensitive', function () {
        const set = sandbox.buildValidCourseNumSet([{ num: ' cor-100 ', sectionNumbers: [' cor-100-01 '], sections: 1 }]);
        assert.ok(set.has('COR-100-01'), 'section numbers trimmed + upper-cased');
        assert.strictEqual(set.size, 1);
    });

    await test('bare-base entries of sectioned courses are orphans (the CDS-180 case)', function () {
        const fac = [{
            lastName: 'Avery', firstName: 'One',
            currentCourses: [
                { num: 'CDS-180', days: 'M/TH', time: 'Block 1: 8:30 AM-9:45 AM', method: 'STN', perWeek: 2 },
                { num: 'CDS-180-03', days: 'T/F', time: 'Block 1: 8:30 AM-9:45 AM', method: 'STN', perWeek: 2 }
            ]
        }];
        const valid = sandbox.buildValidCourseNumSet([
            { num: 'CDS-180', sectionNumbers: ['CDS-180-01', 'CDS-180-02', 'CDS-180-03'] }
        ]);
        const removed = sandbox.removeOrphanFacultyCourses(fac, valid);
        assert.strictEqual(removed, 1, 'old bare CDS-180 entry removed');
        assert.deepEqual(fac[0].currentCourses.map(c => c.num), ['CDS-180-03']);
    });

    await test('orphaned entries are removed, valid ones kept, count returned', function () {
        const fac = [{
            lastName: 'Avery', firstName: 'One',
            currentCourses: [
                { num: 'COR-110-01', days: 'M/TH', time: 'Block 1: 8:30 AM-9:45 AM', method: 'STN', perWeek: 2 },
                { num: 'OLD-201', days: 'W', time: 'Block A', method: 'STN', perWeek: 1 },
                { num: 'COR-100-02', days: 'T', time: 'Block 3', method: 'ONL', perWeek: 1 },
                { num: 'GONE-300-07', days: 'F', time: 'Block 5', method: 'STN', perWeek: 1 }
            ]
        }];
        const valid = sandbox.buildValidCourseNumSet([
            { num: 'COR-110', sectionNumbers: ['COR-110-01'] },
            { num: 'COR-100', sectionNumbers: ['COR-100-02'] }
        ]);
        const removed = sandbox.removeOrphanFacultyCourses(fac, valid);
        assert.strictEqual(removed, 2, 'OLD-201 and GONE-300-07 removed');
        assert.deepEqual(fac[0].currentCourses.map(c => c.num), ['COR-110-01', 'COR-100-02']);
        assert.strictEqual(fac[0].currentCourses[0].time, 'Block 1: 8:30 AM-9:45 AM', 'surviving entry untouched');
    });

    await test('matching is case-insensitive on the faculty side too', function () {
        const fac = [{ lastName: 'B', firstName: 'Two', currentCourses: [{ num: 'cor-110-01' }] }];
        const valid = sandbox.buildValidCourseNumSet([{ num: 'COR-110', sectionNumbers: ['COR-110-01'] }]);
        const removed = sandbox.removeOrphanFacultyCourses(fac, valid);
        assert.strictEqual(removed, 0);
        assert.strictEqual(fac[0].currentCourses.length, 1);
    });

    await test('a faculty member left with no courses has currentCourses cleared', function () {
        const fac = [
            { lastName: 'C', firstName: 'Three', currentCourses: [{ num: 'GONE-400' }] },
            { lastName: 'D', firstName: 'Four' }
        ];
        const removed = sandbox.removeOrphanFacultyCourses(fac, sandbox.buildValidCourseNumSet([]));
        assert.strictEqual(removed, 1);
        assert.strictEqual(fac[0].currentCourses, undefined, 'property deleted like killZeroSections');
        assert.strictEqual(fac[1].currentCourses, undefined, 'faculty without courses untouched');
    });

    await test('empty or missing inputs are handled cleanly', function () {
        assert.strictEqual(sandbox.removeOrphanFacultyCourses([], sandbox.buildValidCourseNumSet([{ num: 'X' }])), 0);
        assert.strictEqual(sandbox.removeOrphanFacultyCourses(null, sandbox.buildValidCourseNumSet([{ num: 'X' }])), 0);
        const fac = [{ lastName: 'E', firstName: 'Five', currentCourses: [{ num: 'X' }] }];
        assert.strictEqual(sandbox.removeOrphanFacultyCourses(fac, null), 0, 'no valid set -> clean nothing');
        assert.strictEqual(fac[0].currentCourses.length, 1);
    });

    process.exitCode = failures > 0 ? 1 : 0;
    if (failures > 0) console.log(failures + ' test(s) FAILED');
})();
