// Tests for the nightly backup Worker (workers/backup/src/index.js).
// Run with: node tests/backupWorker.test.js

const path = require('path');
const { pathToFileURL } = require('url');
const assert = require('assert');
const { makeD1, seedUser, seedRole, root } = require('./helpers/backendHarness');

let failures = 0;
async function test(name, fn) {
    try { await fn(); console.log('PASS: ' + name); }
    catch (err) { failures++; console.log('FAIL: ' + name); console.log('      ' + (err && err.stack || err)); }
}

(async function () {
    const d1 = makeD1();
    seedUser(d1, 'admin@example.com', true);
    seedRole(d1, 'editor@example.com', 'COR', 'editor');
    d1._raw.prepare('INSERT INTO documents (key, department, kind, json, version, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run('COR/courses', 'COR', 'courses', JSON.stringify([{ num: 'COR-110' }]), 3, 'editor@example.com', '2027-01-14T00:00:00.000Z');

    const mod = await import(pathToFileURL(path.join(root, 'workers/backup/src/index.js')).href);

    await test('backupKeyForDate uses the UTC date', function () {
        assert.strictEqual(mod.backupKeyForDate(new Date('2027-01-15T23:59:00Z')), 'backup-2027-01-15.json');
        assert.strictEqual(mod.backupKeyForDate(new Date('2027-12-31T00:00:00Z')), 'backup-2027-12-31.json');
    });

    await test('runBackup writes a dated JSON backup to R2', async function () {
        const puts = [];
        const env = {
            DB: d1,
            BACKUPS: {
                put: async function (key, value, opts) { puts.push({ key: key, value: value, opts: opts }); }
            }
        };
        const out = await mod.runBackup(env, new Date('2027-01-15T07:00:00Z'));
        assert.strictEqual(out.ok, true);
        assert.strictEqual(out.key, 'backup-2027-01-15.json');
        assert.strictEqual(puts.length, 1);
        assert.strictEqual(puts[0].key, 'backup-2027-01-15.json');
        const payload = JSON.parse(puts[0].value);
        assert.strictEqual(payload.exported_at, '2027-01-15T07:00:00.000Z');
        assert.strictEqual(payload.documents.length, 1);
        assert.strictEqual(payload.documents[0].key, 'COR/courses');
        assert.deepStrictEqual(payload.documents[0].json, [{ num: 'COR-110' }]);
        assert.strictEqual(payload.users[0].email, 'admin@example.com');
        assert.strictEqual(payload.user_departments[0].department, 'COR');
    });

    await test('runBackup alerts the webhook and rethrows when R2 fails', async function () {
        const originalFetch = globalThis.fetch;
        const alerts = [];
        globalThis.fetch = async function (url, init) {
            alerts.push({ url: url, body: JSON.parse(init.body) });
            return new Response('{}', { status: 200 });
        };
        const env = {
            DB: d1,
            BACKUPS: { put: async function () { throw new Error('R2 unavailable'); } },
            ALERT_WEBHOOK_URL: 'https://alerts.example/hook'
        };
        let failed = false;
        try {
            await mod.runBackup(env, new Date('2027-01-15T07:00:00Z'));
        } catch (e) {
            failed = true;
            assert.ok(String(e.message).indexOf('R2 unavailable') !== -1);
        }
        globalThis.fetch = originalFetch;
        assert.strictEqual(failed, true, 'runBackup must rethrow');
        assert.strictEqual(alerts.length, 1);
        assert.strictEqual(alerts[0].url, 'https://alerts.example/hook');
        assert.ok(String(alerts[0].body.text).indexOf('R2 unavailable') !== -1);
    });

    await test('worker exports a scheduled handler', function () {
        assert.strictEqual(typeof mod.default.scheduled, 'function');
    });

    console.log(failures === 0 ? 'All backup Worker tests passed.' : failures + ' backup Worker test(s) failed.');
    process.exitCode = failures === 0 ? 0 : 1;
})().catch(function (err) {
    console.error(err);
    process.exitCode = 1;
});
