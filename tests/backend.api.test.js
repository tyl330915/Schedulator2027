// Tests for the Cloudflare Pages Functions API (documents, permissions, audit, admin).
// Run with: node tests/backend.api.test.js
// Uses real migration SQL via node:sqlite and real RS256 JWTs signed with a generated keypair.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const assert = require('assert');
const { makeD1, seedUser, seedRole, root } = require('./helpers/backendHarness');

const TEAM = 'test-team.cloudflareaccess.com';
const ISS = 'https://' + TEAM;
const AUD = 'test-aud';

function b64url(input) {
    const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

let failures = 0;
async function test(name, fn) {
    try { await fn(); console.log('PASS: ' + name); }
    catch (err) { failures++; console.log('FAIL: ' + name); console.log('      ' + (err && err.stack || err)); }
}

(async function () {
    // ---- RS256 keypair + JWKS mock ----
    const keyPair = await crypto.subtle.generateKey(
        { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
        true, ['sign', 'verify']
    );
    const exported = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    const publicJwk = { kty: exported.kty, n: exported.n, e: exported.e, kid: 'test-key-1', alg: 'RS256', use: 'sig' };

    const originalFetch = globalThis.fetch;
    let jwksRequests = 0;
    globalThis.fetch = async function (url, init) {
        if (String(url) === 'https://' + TEAM + '/cdn-cgi/access/certs') {
            jwksRequests++;
            return new Response(JSON.stringify({ keys: [publicJwk] }), {
                status: 200, headers: { 'content-type': 'application/json' }
            });
        }
        return originalFetch(url, init);
    };

    async function signJwt(email, overrides, opts) {
        opts = opts || {};
        const now = Math.floor(Date.now() / 1000);
        const payload = Object.assign({
            email: email,
            aud: AUD,
            iss: ISS,
            iat: now,
            exp: now + 3600
        }, overrides || {});
        const header = { alg: opts.alg || 'RS256', typ: 'JWT', kid: opts.kid || 'test-key-1' };
        const h = b64url(JSON.stringify(header));
        const p = b64url(JSON.stringify(payload));
        const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', opts.key || keyPair.privateKey, new TextEncoder().encode(h + '.' + p));
        return h + '.' + p + '.' + b64url(new Uint8Array(sig));
    }

    // ---- database + users ----
    const d1 = makeD1();
    seedUser(d1, 'editor@example.com', false);
    seedRole(d1, 'editor@example.com', 'COR', 'editor');
    seedUser(d1, 'viewer@example.com', false);
    seedRole(d1, 'viewer@example.com', 'COR', 'viewer');
    seedUser(d1, 'ehs@example.com', false);
    seedRole(d1, 'ehs@example.com', 'EHS', 'editor');
    seedUser(d1, 'admin@example.com', true);

    const env = { DB: d1, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

    // ---- load real backend modules (ESM) ----
    const api = await import(pathToFileURL(path.join(root, 'functions/_lib/api.js')).href);
    const auditLib = await import(pathToFileURL(path.join(root, 'functions/_lib/audit.js')).href);

    function req(method, urlPath, token, body, extraHeaders) {
        const headers = Object.assign({}, extraHeaders || {});
        if (token) headers['Cf-Access-Jwt-Assertion'] = token;
        const init = { method: method, headers: headers };
        if (body !== undefined) {
            headers['content-type'] = 'application/json';
            init.body = typeof body === 'string' ? body : JSON.stringify(body);
        }
        return new Request('https://schedulator.pages.dev' + urlPath, init);
    }

    const tokens = {
        editor: await signJwt('editor@example.com'),
        viewer: await signJwt('viewer@example.com'),
        ehs: await signJwt('ehs@example.com'),
        admin: await signJwt('admin@example.com'),
        outsider: await signJwt('outsider@example.com')
    };

    async function getDoc(token, key) {
        return api.handleGetDoc({ request: req('GET', '/api/doc?key=' + encodeURIComponent(key), token), env: env });
    }
    async function putDoc(token, key, body) {
        return api.handlePutDoc({ request: req('PUT', '/api/doc?key=' + encodeURIComponent(key), token, body), env: env });
    }

    // ---- key / body validation ----

    await test('invalid or missing document keys are rejected with 400', async function () {
        assert.strictEqual((await getDoc(tokens.editor, '')).status, 400);
        assert.strictEqual((await capStatus(getDoc(tokens.editor, 'cor/courses'))).status, 400);
        assert.strictEqual((await capStatus(getDoc(tokens.editor, 'COR/bogus'))).status, 400);
        assert.strictEqual((await capStatus(getDoc(tokens.editor, 'COR/schedule/Fall 26'))).status, 400);
        assert.strictEqual((await getDoc(tokens.editor, 'COR/courses')).status, 404);
    });

    async function capStatus(promise) {
        return promise;
    }

    await test('invalid PUT bodies are rejected with 400', async function () {
        assert.strictEqual((await putDoc(tokens.editor, 'COR/courses', { json: [] })).status, 400, 'missing version');
        assert.strictEqual((await putDoc(tokens.editor, 'COR/courses', { version: 0 })).status, 400, 'missing json');
        assert.strictEqual((await putDoc(tokens.editor, 'COR/courses', '{not json')).status, 400, 'malformed JSON');
        assert.strictEqual((await putDoc(tokens.editor, 'COR/courses', { version: -1, json: [] })).status, 400, 'negative version');
        assert.strictEqual((await putDoc(tokens.editor, 'cor/courses', { version: 0, json: [] })).status, 400, 'bad key');
    });

    // ---- authentication ----

    await test('missing or invalid Access JWTs are rejected with 401', async function () {
        assert.strictEqual((await getDoc(null, 'COR/courses')).status, 401, 'missing token');
        const wrongAud = await signJwt('editor@example.com', { aud: 'other-app' });
        assert.strictEqual((await getDoc(wrongAud, 'COR/courses')).status, 401, 'wrong audience');
        const expired = await signJwt('editor@example.com', { exp: Math.floor(Date.now() / 1000) - 10 });
        assert.strictEqual((await getDoc(expired, 'COR/courses')).status, 401, 'expired');
        const wrongIss = await signJwt('editor@example.com', { iss: 'https://evil.cloudflareaccess.com' });
        assert.strictEqual((await getDoc(wrongIss, 'COR/courses')).status, 401, 'wrong issuer');
        const tampered = tokens.editor.slice(0, -4) + 'AAAA';
        assert.strictEqual((await getDoc(tampered, 'COR/courses')).status, 401, 'bad signature');
        const missingConfig = await api.handleGetDoc({
            request: req('GET', '/api/doc?key=' + encodeURIComponent('COR/courses'), tokens.editor),
            env: { DB: d1 }
        });
        assert.strictEqual(missingConfig.status, 401, 'missing Access config');
    });

    await test('JWKS is cached between requests', async function () {
        await getDoc(tokens.editor, 'COR/courses');
        const before = jwksRequests;
        await getDoc(tokens.editor, 'COR/courses');
        assert.strictEqual(jwksRequests, before, 'second request should reuse cached keys');
        assert.ok(before >= 1, 'keys were fetched at least once');
    });

    await test('CF_Authorization cookie is accepted as fallback token', async function () {
        const request = new Request('https://schedulator.pages.dev/api/doc?key=' + encodeURIComponent('COR/courses'), {
            method: 'GET', headers: { Cookie: 'other=1; CF_Authorization=' + tokens.editor }
        });
        const res = await api.handleGetDoc({ request: request, env: env });
        assert.strictEqual(res.status, 404, 'authenticated but doc missing');
    });

    await test('a valid Access user not in the users table gets 403', async function () {
        assert.strictEqual((await getDoc(tokens.outsider, 'COR/courses')).status, 403);
        assert.strictEqual((await putDoc(tokens.outsider, 'COR/courses', { version: 0, json: [] })).status, 403);
    });

    // ---- permissions ----

    await test('viewers can read their department but cannot write', async function () {
        assert.strictEqual((await getDoc(tokens.viewer, 'COR/courses')).status, 404);
        assert.strictEqual((await putDoc(tokens.viewer, 'COR/courses', { version: 0, json: [] })).status, 403);
    });

    await test('editors cannot touch other departments', async function () {
        assert.strictEqual((await getDoc(tokens.ehs, 'COR/courses')).status, 403);
        assert.strictEqual((await putDoc(tokens.ehs, 'COR/courses', { version: 0, json: [] })).status, 403);
        assert.strictEqual((await getDoc(tokens.ehs, 'EHS/courses')).status, 404, 'own dept allowed');
        assert.strictEqual((await putDoc(tokens.ehs, 'EHS/courses', { version: 0, json: [{ num: 'EDU-200' }] })).status, 200);
    });

    await test('admins can read and write every department', async function () {
        assert.strictEqual((await getDoc(tokens.admin, 'EHS/courses')).status, 200);
        assert.strictEqual((await putDoc(tokens.admin, 'BUS/faculty', { version: 0, json: [{ lastName: 'Admin' }] })).status, 200);
    });

    // ---- create / update / conflict / audit ----

    await test('editor creates version 1, updates to version 2, audit rows are recorded', async function () {
        const one = [{ num: 'COR-110', sections: 1 }];
        const two = [{ num: 'COR-110', sections: 1 }, { num: 'COR-120', sections: 2 }];
        let res = await putDoc(tokens.editor, 'COR/courses', { version: 0, json: one });
        assert.strictEqual(res.status, 200);
        let body = await res.json();
        assert.strictEqual(body.version, 1);
        assert.strictEqual(body.updated_by, 'editor@example.com');
        assert.strictEqual(body.key, 'COR/courses');
        assert.strictEqual(body.department, 'COR');
        assert.strictEqual(body.kind, 'courses');

        res = await getDoc(tokens.editor, 'COR/courses');
        assert.strictEqual(res.status, 200);
        body = await res.json();
        assert.strictEqual(body.version, 1);
        assert.deepStrictEqual(body.json, one);

        res = await putDoc(tokens.editor, 'COR/courses', { version: 1, json: two });
        assert.strictEqual(res.status, 200);
        body = await res.json();
        assert.strictEqual(body.version, 2);

        const rows = d1._raw.prepare("SELECT * FROM audit_log WHERE document_key = 'COR/courses' ORDER BY id").all();
        assert.strictEqual(rows.length, 2);
        assert.strictEqual(rows[0].user_email, 'editor@example.com');
        assert.strictEqual(rows[0].action, 'create');
        assert.strictEqual(rows[1].action, 'save');
        const createDetail = JSON.parse(rows[0].detail);
        assert.strictEqual(createDetail.created, true);
        const saveDetail = JSON.parse(rows[1].detail);
        assert.strictEqual(saveDetail.changed, true);
        assert.strictEqual(saveDetail.before.length, 1);
        assert.strictEqual(saveDetail.after.length, 2);
    });

    await test('stale version returns 409 with the current document', async function () {
        const current = [{ num: 'COR-110', sections: 1 }, { num: 'COR-120', sections: 2 }];
        const res = await putDoc(tokens.editor, 'COR/courses', { version: 1, json: [{ num: 'stale' }] });
        assert.strictEqual(res.status, 409);
        const body = await res.json();
        assert.strictEqual(body.error, 'conflict');
        assert.strictEqual(body.version, 2);
        assert.deepStrictEqual(body.json, current);
    });

    await test('creating with a non-zero version on a missing doc conflicts', async function () {
        const res = await putDoc(tokens.editor, 'COR/faculty', { version: 5, json: [] });
        assert.strictEqual(res.status, 409);
        const body = await res.json();
        assert.strictEqual(body.json, null);
        assert.strictEqual(body.version, 0);
    });

    await test('audit detail summarizes changed top-level fields for objects', async function () {
        let res = await putDoc(tokens.editor, 'COR/schedule/Fall 2027', {
            version: 0, json: { currProf: 'A', currSections: [] }
        });
        assert.strictEqual(res.status, 200);
        res = await putDoc(tokens.editor, 'COR/schedule/Fall 2027', {
            version: 1, json: { currProf: 'A', currSections: [{ sectionNum: 'COR-110-01' }] }
        });
        assert.strictEqual(res.status, 200);
        const row = d1._raw.prepare("SELECT detail FROM audit_log WHERE document_key = 'COR/schedule/Fall 2027' AND action = 'save'").get();
        const detail = JSON.parse(row.detail);
        assert.strictEqual(detail.changed, true);
        assert.ok(detail.fields.currSections, 'currSections changed');
        assert.strictEqual(detail.fields.currSections.before.type, 'array');
        assert.strictEqual(detail.fields.currSections.after.length, 1);
        assert.ok(!detail.fields.currProf, 'unchanged field omitted');
    });

    // ---- admin endpoints ----

    await test('admin schedules lists all departments for a term; non-admin gets 403', async function () {
        const res = await putDoc(tokens.ehs, 'EHS/schedule/Fall 2027', { version: 0, json: { currSections: [] } });
        assert.strictEqual(res.status, 200);

        const okRes = await api.handleAdminSchedules({
            request: req('GET', '/api/admin/schedules?term=' + encodeURIComponent('Fall 2027'), tokens.admin),
            env: env
        });
        assert.strictEqual(okRes.status, 200);
        const body = await okRes.json();
        assert.strictEqual(body.term, 'Fall 2027');
        const depts = body.schedules.map(function (s) { return s.department; });
        assert.ok(depts.indexOf('COR') !== -1);
        assert.ok(depts.indexOf('EHS') !== -1);
        assert.strictEqual(depts.indexOf('COR') < depts.indexOf('EHS'), true, 'sorted by department');

        const badTerm = await api.handleAdminSchedules({
            request: req('GET', '/api/admin/schedules?term=Fall%2026', tokens.admin), env: env
        });
        assert.strictEqual(badTerm.status, 400);
        const missingTerm = await api.handleAdminSchedules({
            request: req('GET', '/api/admin/schedules', tokens.admin), env: env
        });
        assert.strictEqual(missingTerm.status, 400);
        const forbidden = await api.handleAdminSchedules({
            request: req('GET', '/api/admin/schedules?term=Fall%202027', tokens.editor), env: env
        });
        assert.strictEqual(forbidden.status, 403);
    });

    await test('admin export returns documents, users, and roles as an attachment', async function () {
        const res = await api.handleAdminExport({
            request: req('GET', '/api/admin/export', tokens.admin), env: env
        });
        assert.strictEqual(res.status, 200);
        assert.ok(String(res.headers.get('content-disposition') || '').indexOf('attachment') !== -1);
        const body = await res.json();
        assert.ok(Array.isArray(body.documents));
        assert.ok(body.documents.some(function (d) { return d.key === 'COR/courses' && Array.isArray(d.json); }));
        assert.ok(body.users.some(function (u) { return u.email === 'admin@example.com' && u.is_admin === true; }));
        assert.ok(body.user_departments.some(function (r) { return r.email === 'editor@example.com' && r.department === 'COR' && r.role === 'editor'; }));
        assert.ok(body.exported_by === 'admin@example.com');
        const forbidden = await api.handleAdminExport({
            request: req('GET', '/api/admin/export', tokens.editor), env: env
        });
        assert.strictEqual(forbidden.status, 403);
    });

    await test('summarizeChanges reports unchanged, array, and object changes', async function () {
        assert.strictEqual(auditLib.summarizeChanges({ a: 1 }, { a: 1 }).changed, false);
        const arr = auditLib.summarizeChanges([1], [1, 2]);
        assert.strictEqual(arr.before.length, 1);
        assert.strictEqual(arr.after.length, 2);
        const obj = auditLib.summarizeChanges({ a: 1, b: 2 }, { a: 1, b: 3 });
        assert.ok(obj.fields.b);
        assert.ok(!obj.fields.a);
    });

    globalThis.fetch = originalFetch;
    console.log(failures === 0 ? 'All backend API tests passed.' : failures + ' backend API test(s) failed.');
    process.exitCode = failures === 0 ? 0 : 1;
})().catch(function (err) {
    console.error(err);
    process.exitCode = 1;
});
