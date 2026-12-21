import { jsonResponse, errorResponse } from './http.js';
import { parseDocKey, parseTerm } from './keys.js';
import { authenticateRequest } from './access.js';
import { loadUser, canReadDepartment, canWriteDepartment } from './users.js';
import { summarizeChanges, writeAudit } from './audit.js';

const MAX_DOCUMENT_BYTES = 1000000;

async function authenticate(context) {
    const auth = await authenticateRequest(context.request, context.env);
    if (!auth.ok) {
        return { error: errorResponse(auth.status, auth.error, auth.message) };
    }
    const user = await loadUser(context.env.DB, auth.email);
    if (!user) {
        return { error: errorResponse(403, 'forbidden', 'User is not authorized.') };
    }
    return { user: user };
}

function parseJsonColumn(text) {
    try {
        return JSON.parse(text);
    } catch (e) {
        return null;
    }
}

function serializeDocument(row) {
    return {
        key: row.key,
        department: row.department,
        kind: row.kind,
        json: parseJsonColumn(row.json),
        version: row.version,
        updated_by: row.updated_by || null,
        updated_at: row.updated_at || null
    };
}

async function fetchDocument(db, key) {
    return db.prepare('SELECT key, department, kind, json, version, updated_by, updated_at FROM documents WHERE key = ?')
        .bind(key).first();
}

function conflictResponse(key, current) {
    if (current) {
        return jsonResponse({
            error: 'conflict',
            message: 'Document was changed by someone else.',
            key: current.key,
            department: current.department,
            kind: current.kind,
            json: parseJsonColumn(current.json),
            version: current.version,
            updated_by: current.updated_by || null,
            updated_at: current.updated_at || null
        }, 409);
    }
    return jsonResponse({
        error: 'conflict',
        message: 'Document was changed by someone else.',
        key: key,
        json: null,
        version: 0,
        updated_by: null,
        updated_at: null
    }, 409);
}

async function recordAudit(db, entry) {
    try {
        await writeAudit(db, entry);
    } catch (err) {
        console.error('Audit log write failed:', err);
    }
}

export async function handleGetDoc(context) {
    const auth = await authenticate(context);
    if (auth.error) {
        return auth.error;
    }
    const user = auth.user;
    const url = new URL(context.request.url);
    const key = url.searchParams.get('key');
    const parsed = parseDocKey(key);
    if (!parsed) {
        return errorResponse(400, 'invalid_key', 'Document key is missing or invalid.');
    }
    if (!canReadDepartment(user, parsed.department)) {
        return errorResponse(403, 'forbidden', 'You do not have access to this department.');
    }
    const row = await fetchDocument(context.env.DB, key);
    if (!row) {
        return errorResponse(404, 'not_found', 'Document not found.', { key: key });
    }
    return jsonResponse(serializeDocument(row));
}

export async function handlePutDoc(context) {
    const auth = await authenticate(context);
    if (auth.error) {
        return auth.error;
    }
    const user = auth.user;
    const url = new URL(context.request.url);
    const key = url.searchParams.get('key');
    const parsed = parseDocKey(key);
    if (!parsed) {
        return errorResponse(400, 'invalid_key', 'Document key is missing or invalid.');
    }
    if (!canWriteDepartment(user, parsed.department)) {
        return errorResponse(403, 'forbidden', 'You do not have write access to this department.');
    }

    let body;
    try {
        body = await context.request.json();
    } catch (e) {
        return errorResponse(400, 'invalid_body', 'Request body must be valid JSON.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return errorResponse(400, 'invalid_body', 'Request body must be a JSON object.');
    }
    if (!Object.prototype.hasOwnProperty.call(body, 'json')) {
        return errorResponse(400, 'invalid_body', 'Missing "json" field.');
    }
    if (!Number.isInteger(body.version) || body.version < 0) {
        return errorResponse(400, 'invalid_body', 'Missing or invalid "version" field.');
    }

    const jsonText = JSON.stringify(body.json);
    if (jsonText === undefined) {
        return errorResponse(400, 'invalid_body', 'The "json" field is not serializable.');
    }
    if (new TextEncoder().encode(jsonText).length > MAX_DOCUMENT_BYTES) {
        return errorResponse(413, 'payload_too_large', 'Document exceeds the 1,000,000-byte limit.');
    }

    const db = context.env.DB;
    const existing = await fetchDocument(db, key);
    const now = new Date().toISOString();

    if (existing) {
        if (existing.version !== body.version) {
            return conflictResponse(key, existing);
        }
        const nextVersion = existing.version + 1;
        const result = await db.prepare(
            'UPDATE documents SET json = ?, version = ?, updated_by = ?, updated_at = ? WHERE key = ? AND version = ?'
        ).bind(jsonText, nextVersion, user.email, now, key, body.version).run();
        if (!result || !result.meta || result.meta.changes !== 1) {
            const current = await fetchDocument(db, key);
            return conflictResponse(key, current);
        }
        await recordAudit(db, {
            at: now,
            userEmail: user.email,
            action: 'save',
            documentKey: key,
            detail: summarizeChanges(parseJsonColumn(existing.json), body.json)
        });
        return jsonResponse({
            key: key,
            department: existing.department,
            kind: existing.kind,
            version: nextVersion,
            updated_by: user.email,
            updated_at: now
        });
    }

    if (body.version !== 0) {
        return conflictResponse(key, null);
    }
    try {
        await db.prepare(
            'INSERT INTO documents (key, department, kind, json, version, updated_by, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
        ).bind(key, parsed.department, parsed.kind, jsonText, user.email, now).run();
    } catch (err) {
        const current = await fetchDocument(db, key);
        if (current) {
            return conflictResponse(key, current);
        }
        throw err;
    }
    await recordAudit(db, {
        at: now,
        userEmail: user.email,
        action: 'create',
        documentKey: key,
        detail: summarizeChanges(undefined, body.json)
    });
    return jsonResponse({
        key: key,
        department: parsed.department,
        kind: parsed.kind,
        version: 1,
        updated_by: user.email,
        updated_at: now
    });
}

export async function handleAdminSchedules(context) {
    const auth = await authenticate(context);
    if (auth.error) {
        return auth.error;
    }
    if (!auth.user.isAdmin) {
        return errorResponse(403, 'forbidden', 'Admin access required.');
    }
    const url = new URL(context.request.url);
    const term = url.searchParams.get('term');
    if (!parseTerm(term)) {
        return errorResponse(400, 'invalid_term', 'Provide term as "Fall 2027", "Spring 2027", or "Summer 2027".');
    }
    const res = await context.env.DB.prepare(
        "SELECT key, department, kind, json, version, updated_by, updated_at FROM documents WHERE kind = 'schedule' ORDER BY department ASC, key ASC"
    ).all();
    const rows = ((res && res.results) || []).filter(function (row) {
        const parsed = parseDocKey(row.key);
        return parsed && parsed.kind === 'schedule' && parsed.term === term;
    });
    return jsonResponse({ term: term, schedules: rows.map(serializeDocument) });
}

export async function handleAdminExport(context) {
    const auth = await authenticate(context);
    if (auth.error) {
        return auth.error;
    }
    if (!auth.user.isAdmin) {
        return errorResponse(403, 'forbidden', 'Admin access required.');
    }
    const db = context.env.DB;
    const docs = await db.prepare(
        'SELECT key, department, kind, json, version, updated_by, updated_at FROM documents ORDER BY key ASC'
    ).all();
    const users = await db.prepare('SELECT email, is_admin FROM users ORDER BY email ASC').all();
    const roles = await db.prepare(
        'SELECT email, department, role FROM user_departments ORDER BY email ASC, department ASC'
    ).all();
    const now = new Date();
    const payload = {
        exported_at: now.toISOString(),
        exported_by: auth.user.email,
        documents: ((docs && docs.results) || []).map(serializeDocument),
        users: ((users && users.results) || []).map(function (u) {
            return { email: u.email, is_admin: !!u.is_admin };
        }),
        user_departments: ((roles && roles.results) || []).map(function (r) {
            return { email: r.email, department: r.department, role: r.role };
        })
    };
    const stamp = now.toISOString().slice(0, 10);
    return jsonResponse(payload, 200, {
        'content-disposition': 'attachment; filename="schedulator-export-' + stamp + '.json"'
    });
}
