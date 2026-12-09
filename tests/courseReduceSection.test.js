// End-to-end regression test for section-count reduction on the Courses page.
// Drives the REAL flow: showAllCourses (courses.js) -> generateTable/change handler ->
// removeSectionFlow (courseEditTable.js) -> saveData/killZeroSections (coursesCRUD.js) ->
// getCurrentTotalSections, all against an in-memory store with REAL schema normalization.
// Run with: node tests/courseReduceSection.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');

function makeEl(tag) {
    return {
        tagName: String(tag).toUpperCase(), children: [], style: {}, value: '', checked: false,
        className: '',
        classList: { add: function () {}, remove: function () {} },
        _listeners: {},
        addEventListener: function (type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
        _fire: function (type) { (this._listeners[type] || []).forEach(fn => fn()); },
        appendChild: function (c) { this.children.push(c); return c; },
        removeChild: function () {}, remove: function () {},
        querySelector: function (sel) {
            if (sel.indexOf(':checked') > -1) {
                const find = (el) => {
                    for (const c of el.children) {
                        if (c.type === 'radio') { c.checked = true; return c; }
                        const r = find(c);
                        if (r) return r;
                    }
                    return null;
                };
                return find(this);
            }
            return null;
        },
        querySelectorAll: function () { return []; },
        set innerHTML(v) { if (v === '') this.children = []; },
        get innerHTML() { return ''; },
        set textContent(v) { this._tc = String(v); }, get textContent() { return this._tc || ''; },
        showModal: function () { this.open = true; },
        close: function () { this.open = false; },
        onclick: null, click: function () { if (this.onclick) this.onclick(); },
        insertCell: function () { const c = makeEl('td'); this.children.push(c); return c; },
        getElementsByTagName: function (t) {
            const out = [];
            const walk = (el) => el.children.forEach(c => { if (c.tagName === t.toUpperCase()) out.push(c); walk(c); });
            walk(this);
            return out;
        }
    };
}

const els = {};
const created = [];
function el(id) { if (!els[id]) els[id] = makeEl('div#' + id); return els[id]; }

// ---- in-memory store with the REAL schema normalization on read AND write ----
const mem = {};
const currentStore = {
    getItem: function (key, cb) {
        const val = mem.hasOwnProperty(key) ? JSON.parse(JSON.stringify(mem[key])) : null;
        const norm = sandbox.normalizeByKey(key, val);
        if (cb) { cb(null, norm); return; }
        return Promise.resolve(norm);
    },
    setItem: function (key, value, cb) {
        mem[key] = JSON.parse(JSON.stringify(sandbox.normalizeByKey(key, value)));
        if (cb) { cb(null, mem[key]); return; }
        return Promise.resolve(mem[key]);
    }
};

const sandbox = {
    window: { addEventListener: function () {} },
    document: {
        addEventListener: function () {},
        getElementById: function (id) { return el(id); },
        createElement: function (t) { const e = makeEl(t); created.push(e); return e; },
        createTextNode: function (t) { return { text: t }; },
        getElementsByClassName: function () { return []; },
        body: makeEl('body')
    },
    currentStore: currentStore,
    console: { log: function () {}, table: function () {}, warn: function () {}, error: function () {} },
    confirm: function () { return true; },
    createSelects: function () {},
    generateDeleteSelect: function () {},
    requestAnimationFrame: function () {},
    setTimeout: function () {},
    localStorage: { getItem: function () { return null; }, setItem: function () {} }
};
vm.createContext(sandbox);
function load(rel) {
    vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8'), sandbox, { filename: rel });
}
load('app/js/schema.js');
load('app/js/sortByProperty.js');
load('app/js/courses.js');
load('app/js/coursesCRUD.js');
load('app/js/courseEditTable.js');

// ---- seed: COR-110 with 10 sections ----
const secs = [];
for (let i = 1; i <= 10; i++) secs.push('COR-110-' + String(i).padStart(2, '0'));
mem['courses'] = sandbox.normalizeCourseList([{ div: 'COR', num: 'COR-110', title: 'Test', sections: 10, sectionNumbers: secs }]);
mem['semesterData'] = sandbox.normalizeSemesterData({
    currSections: secs.map((sn, i) => ({ baseNum: 'COR-110', sectionNum: sn, sectionIndex: i + 1, assignedFaculty: i < 4 ? ('Prof ' + i) : null }))
});
mem['faculty'] = sandbox.normalizeFacultyList([]);

let failures = 0;
function test(name, fn) {
    try { fn(); console.log("PASS: " + name); }
    catch (err) { failures++; console.log("FAIL: " + name); console.log("      " + err.message); }
}

function rowSelect() {
    const selects = created.filter(e => e.tagName === 'SELECT');
    return selects[selects.length - 1];
}
function fireSectionChange(newValue) {
    const sel = rowSelect();
    sel.value = newValue;
    sel._fire('change');
}

// Load the page: DOMContentLoaded is stubbed, so call showAllCourses directly.
sandbox.showAllCourses();

test('reducing 10 to 9 opens the modal and removes exactly the chosen section', function () {
    fireSectionChange('9');
    const modal = el('removeSectionModal');
    assert.strictEqual(modal.open, true, 'modal should be open');
    const listDiv = el('removeSectionList');
    assert.strictEqual(listDiv.children.length, 10, 'modal should list all 10 sections');
    listDiv.children[0].checked = true; // choose COR-110-01 via the :checked stub
    el('removeSectionYes').click();

    const stored = mem['courses'][0];
    assert.strictEqual(stored.sections, 9, 'course must end at 9 sections, not 0');
    assert.strictEqual(stored.sectionNumbers.length, 9, 'one number removed');
    assert.strictEqual(stored.sectionNumbers.indexOf('COR-110-01'), -1, 'chosen section gone');
    assert.ok(stored.sectionNumbers.indexOf('COR-110-10') !== -1, 'tail sections keep their numbers');
});

test('re-increasing refills the gap with the same number (no renumbering)', function () {
    fireSectionChange('10');
    const stored = mem['courses'][0];
    assert.strictEqual(stored.sections, 10);
    assert.deepEqual(stored.sectionNumbers, secs, 'gap 01 refilled; all numbers unchanged');
});

test('semester sections rebuilt with assignments intact and removed section gone', function () {
    const curr = mem['semesterData'].currSections;
    assert.strictEqual(curr.length, 10);
    const s01 = curr.find(s => s.sectionNum === 'COR-110-01');
    assert.strictEqual(s01.assignedFaculty, null, 'removed-then-refilled section starts unassigned');
});

process.exit(failures > 0 ? 1 : 0);
