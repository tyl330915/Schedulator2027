// Tests for cross-instance collated-backup import (schema.js).
// Run with: node tests/collatedImport.test.js
// Loads REAL schema.js with a fake localforage so openSemesterStore works in the sandbox.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');

// ---- fake localforage: one in-memory store per name ----
const fakeStores = {};
function fakeLocalforage() {
    return {
        createInstance: function (opts) {
            const name = opts.name;
            if (!fakeStores[name]) fakeStores[name] = { data: {}, snapshots: [] };
            const s = fakeStores[name];
            return {
                getItem: async k => (k in s.data ? JSON.parse(JSON.stringify(s.data[k])) : null),
                setItem: async (k, v) => { s.data[k] = JSON.parse(JSON.stringify(v)); },
                removeItem: async k => { delete s.data[k]; },
                keys: async () => Object.keys(s.data),
                ready: async () => true
            };
        }
    };
}

const sandbox = {
    localforage: fakeLocalforage(),
    document: {
        addEventListener: function () {},
        dispatchEvent: function () {},
        getElementById: function () { return null; },
        createElement: function () { return { style: { cssText: '' }, appendChild: function () {}, remove: function () {}, click: function () {}, classList: { add: function () {}, remove: function () {} }, set className(v) {}, set textContent(v) {}, set id(v) {} }; },
        body: { appendChild: function () {} }
    },
    CustomEvent: function (name) { this.type = name; },
    requestAnimationFrame: function () {},
    setTimeout: function () {},
    showToast: function () {},
    URL: { createObjectURL: function () { return 'blob:x'; }, revokeObjectURL: function () {} },
    Blob: function () {},
    console: console
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'app/js/storage.js'), 'utf8'), sandbox, { filename: 'storage.js' });
vm.runInContext(fs.readFileSync(path.join(root, 'app/js/schema.js'), 'utf8'), sandbox, { filename: 'schema.js' });

let failures = 0;
async function test(name, fn) {
    try { await fn(); console.log("PASS: " + name); }
    catch (err) { failures++; console.log("FAIL: " + name); console.log("      " + (err && err.message || err)); }
}

function collated(stores) {
    return { _type: 'schedulator-collated', _timestamp: '2026-12-08T10:00:00', stores: stores };
}
const COR_DATA = {
    faculty: [{ lastName: 'Avery', firstName: 'One' }],
    courses: [{ num: 'HUM-110', sections: 15 }],
    semesterData: { currSections: [{ baseNum: 'HUM-110', sectionNum: 'HUM-110-01', sectionIndex: 1, assignedFaculty: 'Avery, One' }], currSectionCount: 1 },
    facultyPreferences: []
};

// ---- collatedImportPlan (pure validation) ----

(async function () {

    await test('plan accepts a collated payload and summarizes its stores', function () {
    const plan = sandbox.collatedImportPlan(collated({ 'COR Fall 2027': COR_DATA }));
    assert.strictEqual(plan.valid, true);
    assert.strictEqual(plan.stores.length, 1);
    assert.strictEqual(plan.stores[0].name, 'COR Fall 2027');
    assert.strictEqual(plan.stores[0].counts.faculty, 1);
    assert.strictEqual(plan.stores[0].counts.sections, 1);
});

    await test('plan rejects per-semester backups, garbage and empty payloads', function () {
        assert.strictEqual(sandbox.collatedImportPlan({ _type: 'schedulator-backup', faculty: [] }).valid, false);
        assert.strictEqual(sandbox.collatedImportPlan({}).valid, false);
        assert.strictEqual(sandbox.collatedImportPlan(null).valid, false);
        assert.strictEqual(sandbox.collatedImportPlan(collated({})).valid, false, 'no stores -> invalid');
        assert.strictEqual(sandbox.collatedImportPlan(collated({ 'X': { unrelated: 1 } })).valid, false, 'stores without Schedulator keys are not importable');
    });
})();

// ---- restoreCollatedBackup (writes named stores) ----

(async function () {
    await test('import writes every store under its exact name', async function () {
        const out = await sandbox.restoreCollatedBackup(collated({
            'COR Fall 2027': COR_DATA,
            'EHS Fall 2027': { faculty: [], courses: [{ num: 'EDU-200', sections: 2 }], semesterData: { currSections: [] }, facultyPreferences: [] }
        }));
        assert.deepEqual(out.imported, ['COR Fall 2027', 'EHS Fall 2027']);
        const cor = fakeStores['COR Fall 2027'].data;
        assert.strictEqual(cor.courses.length, 1);
        assert.strictEqual(cor.faculty[0].lastName, 'Avery');
        assert.strictEqual(cor.semesterData.currSections[0].assignedFaculty, 'Avery, One');
        assert.ok(fakeStores['EHS Fall 2027'].data.courses[0].num === 'EDU-200');
    });

    await test('overwriting an existing semester takes a safety auto-backup first', async function () {
        // COR Fall 2027 now exists with data from the previous test
        const before = Object.keys(fakeStores['COR Fall 2027'].data).length;
        const out = await sandbox.restoreCollatedBackup(collated({ 'COR Fall 2027': COR_DATA }));
        assert.deepEqual(out.imported, ['COR Fall 2027']);
        const meta = fakeStores['COR Fall 2027'].data['_autobackupMeta'];
        assert.ok(meta && meta.snapshots.length === 1, 'safety snapshot must exist before overwrite');
        const snapKey = '_autobackup:' + meta.snapshots[0];
        assert.ok(fakeStores['COR Fall 2027'].data[snapKey], 'snapshot payload stored');
        assert.ok(Object.keys(fakeStores['COR Fall 2027'].data).length > before, 'nothing lost');
    });

    await test('invalid payloads import nothing and report it', async function () {
        const out = await sandbox.restoreCollatedBackup({ garbage: true });
        assert.deepEqual(out.imported, []);
        assert.deepEqual(out.skipped, []);
        const out2 = await sandbox.restoreCollatedBackup(null);
        assert.deepEqual(out2.imported, []);
    });

    process.exitCode = failures > 0 ? 1 : 0;
    if (failures > 0) console.log(failures + ' test(s) FAILED');
})();
