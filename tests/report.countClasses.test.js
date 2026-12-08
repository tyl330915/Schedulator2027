// Regression tests for the Report page section counting (report.js countClasses).
// Run with: node tests/report.countClasses.test.js
// Loads the REAL schema.js and report.js in a sandbox with a stubbed DOM.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');

function load(sandbox, rel) {
    const code = fs.readFileSync(path.join(root, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
}

function makeSandbox() {
    const sandbox = {
        document: {
            addEventListener: function () {},
            getElementById: function () { return null; },
            createElement: function () { return { style: {}, appendChild: function () {} }; },
            body: { appendChild: function () {} },
            dispatchEvent: function () {}
        },
        CustomEvent: function (name, opts) { this.type = name; this.detail = opts && opts.detail; },
        console: console
    };
    vm.createContext(sandbox);
    load(sandbox, 'app/js/schema.js');
    load(sandbox, 'app/js/report.js');
    return sandbox;
}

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

// Mirrors the Report page loop that compares counts against courses[i].num (base number)
function simulateMissing(counts, courses) {
    const ongoingArray = Object.keys(counts).map(key => ({ class: key, count: counts[key] }));
    let missing = [];
    for (const course of courses) {
        const ongoing = ongoingArray.find(item => item.class === course.num);
        const diff = ongoing ? course.sections - ongoing.count : course.sections;
        if (diff > 0) missing.push({ num: course.num, count: diff });
    }
    return missing;
}

test('counts section-numbered assignments under their BASE course number', function () {
    const sandbox = makeSandbox();
    // HUM-110: 15 sections, 4 filled with stable full section numbers
    const fac = [
        { lastName: 'Avery',  firstName: 'One',   currentCourses: [{ num: 'HUM-110-01' }] },
        { lastName: 'Brook',  firstName: 'Two',   currentCourses: [{ num: 'HUM-110-02' }] },
        { lastName: 'Chase',  firstName: 'Three', currentCourses: [{ num: 'HUM-110-03' }] },
        { lastName: 'Dwight', firstName: 'Four',  currentCourses: [{ num: 'HUM-110-04' }] }
    ];
    const counts = sandbox.countClasses(fac);
    assert.deepEqual(counts, { 'HUM-110': 4 });

    const missing = simulateMissing(counts, [{ num: 'HUM-110', sections: 15 }]);
    assert.deepEqual(missing, [{ num: 'HUM-110', count: 11 }],
        'Report must say HUM-110 is missing 11 (15 - 4), not 15');
});

test('still counts legacy base-number assignments (old data format)', function () {
    const sandbox = makeSandbox();
    const fac = [
        { lastName: 'Eaton', firstName: 'Five', currentCourses: [{ num: 'HUM-110' }] },
        { lastName: 'Fleur', firstName: 'Six',  currentCourses: [{ num: 'HUM-110' }] }
    ];
    const counts = sandbox.countClasses(fac);
    assert.deepEqual(counts, { 'HUM-110': 2 });
});

test('handles mixed old and new formats in the same dataset', function () {
    const sandbox = makeSandbox();
    const fac = [
        { lastName: 'Gable', firstName: 'Seven',  currentCourses: [{ num: 'HUM-110-01' }] },
        { lastName: 'Hayes', firstName: 'Eight',  currentCourses: [{ num: 'HUM-110' }] }
    ];
    const counts = sandbox.countClasses(fac);
    assert.deepEqual(counts, { 'HUM-110': 2 });
});

process.exit(failures > 0 ? 1 : 0);
