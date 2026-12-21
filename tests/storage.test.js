// Tests for the single storage layer (app/js/storage.js) together with schema.js.
// Run with: node tests/storage.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');

// ---- fake localforage: one in-memory DB per name, plus a default settings instance ----
const fakeStores = {};
const settings = {};
const localforage = {
    createInstance: function (opts) {
        const name = opts.name;
        if (!fakeStores[name]) fakeStores[name] = { data: {} };
        const s = fakeStores[name];
        return {
            ready: async function () { return true; },
            getItem: async function (k) { return (k in s.data ? JSON.parse(JSON.stringify(s.data[k])) : null); },
            setItem: async function (k, v) { s.data[k] = JSON.parse(JSON.stringify(v)); return s.data[k]; },
            removeItem: async function (k) { delete s.data[k]; },
            keys: async function () { return Object.keys(s.data); }
        };
    },
    getItem: async function (k) { return (k in settings ? JSON.parse(JSON.stringify(settings[k])) : null); },
    setItem: async function (k, v) { settings[k] = JSON.parse(JSON.stringify(v)); return v; },
    keys: async function () { return Object.keys(settings); }
};

const localData = {};
const localStorage = {
    getItem: function (k) { return (k in localData ? localData[k] : null); },
    setItem: function (k, v) { localData[k] = String(v); },
    removeItem: function (k) { delete localData[k]; }
};

const indexedDbNames = ['localforage', 'COR Fall 2027', 'EHS Fall 2027', 'unrelated'];
const indexedDB = {
    databases: async function () { return indexedDbNames.map(function (n) { return { name: n }; }); }
};

const sandbox = {
    localforage: localforage,
    localStorage: localStorage,
    indexedDB: indexedDB,
    document: {
        addEventListener: function () {},
        dispatchEvent: function () {},
        getElementById: function () { return null; },
        createElement: function () { return { style: {}, appendChild: function () {}, remove: function () {}, click: function () {} }; },
        body: { appendChild: function () {} }
    },
    CustomEvent: function (name) { this.type = name; },
    requestAnimationFrame: function () {},
    setTimeout: function () {},
    console: console
};
vm.createContext(sandbox);
function load(rel) {
    vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8'), sandbox, { filename: rel });
}
load('app/js/storage.js');
load('app/js/schema.js');
const storage = vm.runInContext('storage', sandbox);

function flush() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
}

let failures = 0;
async function test(name, fn) {
    try { await fn(); console.log('PASS: ' + name); }
    catch (err) { failures++; console.log('FAIL: ' + name); console.log('      ' + (err && err.message || err)); }
}

(async function () {
    let corStore;

    await test('openSemesterStore keeps schema normalization and callbacks', async function () {
        corStore = sandbox.openSemesterStore('COR Fall 2027');
        await flush();
        await corStore.setItem('courses', [{ num: 'COR-110', sections: 2 }]);
        const courses = await corStore.getItem('courses');
        assert.strictEqual(courses[0].sections, 2);
        assert.strictEqual(courses[0].sectionNumbers.join(','), 'COR-110-01,COR-110-02');
        const viaCb = await new Promise(function (resolve, reject) {
            corStore.getItem('courses', function (err, value) { return err ? reject(err) : resolve(value); });
        });
        assert.strictEqual(viaCb[0].sectionNumbers.join(','), 'COR-110-01,COR-110-02');
    });

    await test('active store load/save/remove/keys', async function () {
        storage.activate(corStore);
        await storage.save('faculty', [{ firstName: 'Ada', lastName: 'Lovelace' }]);
        const fac = await storage.load('faculty');
        assert.strictEqual(fac[0].lastName, 'Lovelace');
        assert.ok((await storage.keys()).indexOf('faculty') !== -1);
        await storage.remove('faculty');
        assert.ok((await storage.keys()).indexOf('faculty') === -1);
        assert.strictEqual((await storage.load('faculty')).length, 0);
    });

    await test('settings and localStorage helpers', async function () {
        await storage.setSetting('currentStore', 'COR Fall 2027');
        assert.strictEqual(await storage.getSetting('currentStore'), 'COR Fall 2027');
        assert.deepStrictEqual(await storage.getSettingKeys(), ['currentStore']);
        storage.setLocal('schedulator-theme', 'dark');
        assert.strictEqual(storage.getLocal('schedulator-theme'), 'dark');
    });

    await test('registry records opened stores and listing excludes the default DB', async function () {
        assert.ok(String(localData['schedulator:knownStores'] || '').indexOf('COR Fall 2027') !== -1);
        fakeStores['EHS Fall 2027'] = { data: {
            faculty: [{ firstName: 'Grace', lastName: 'Hopper' }],
            courses: [{ num: 'EDU-200', sections: 2 }],
            semesterData: { currSections: [] },
            facultyPreferences: []
        } };
        const names = await storage.listStoreNames();
        assert.ok(names.indexOf('COR Fall 2027') !== -1);
        assert.ok(names.indexOf('EHS Fall 2027') !== -1);
        assert.ok(names.indexOf('localforage') === -1);
    });

    let payload;

    await test('exportAll returns a collated payload with only app keys and settings', async function () {
        fakeStores['COR Fall 2027'] = { data: {
            faculty: [{ firstName: 'Ada', lastName: 'Lovelace' }],
            courses: [{ num: 'COR-110', divisions: 'COR', sections: 2, sectionNumbers: ['COR-110-01', 'COR-110-02'] }],
            semesterData: { currSections: [], currSectionCount: 0 },
            facultyPreferences: [],
            _sectionNumberingMigrated: true,
            _autobackupMeta: { snapshots: [], lastCreated: 0 },
            '_autobackup:2026-12-20T10:00:00': { _type: 'schedulator-backup' }
        } };
        fakeStores['unrelated'] = { data: { foo: 1 } };

        payload = await storage.exportAll();
        assert.strictEqual(payload._type, 'schedulator-collated');
        assert.deepStrictEqual(Object.keys(payload.stores).sort(), ['COR Fall 2027', 'EHS Fall 2027']);
        const cor = payload.stores['COR Fall 2027'];
        assert.deepStrictEqual(Object.keys(cor).sort(), ['courses', 'faculty', 'facultyPreferences', 'semesterData']);
        assert.ok(!('_autobackupMeta' in cor));
        assert.ok(!('_sectionNumberingMigrated' in cor));
        assert.strictEqual(payload._settings.currentStore, 'COR Fall 2027');
        assert.strictEqual(payload._settings.theme, 'dark');
        const plan = sandbox.collatedImportPlan(payload);
        assert.strictEqual(plan.valid, true);
        assert.strictEqual(plan.stores.length, 2);
    });

    await test('exportAll payload restores through restoreCollatedBackup', async function () {
        delete fakeStores['COR Fall 2027'];
        delete fakeStores['EHS Fall 2027'];
        const out = await sandbox.restoreCollatedBackup(payload);
        assert.strictEqual(JSON.stringify(out.imported.slice().sort()), JSON.stringify(['COR Fall 2027', 'EHS Fall 2027']));
        assert.strictEqual(fakeStores['COR Fall 2027'].data.courses[0].num, 'COR-110');
        assert.strictEqual(fakeStores['EHS Fall 2027'].data.faculty[0].lastName, 'Hopper');
    });

    console.log(failures === 0 ? 'All storage tests passed.' : failures + ' storage test(s) failed.');
    process.exitCode = failures === 0 ? 0 : 1;
})();
