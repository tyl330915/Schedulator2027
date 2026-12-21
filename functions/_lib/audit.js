// Audit helpers: summarize what changed between document versions and write the audit row.

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function describeValue(value) {
    if (Array.isArray(value)) {
        return { type: 'array', length: value.length };
    }
    if (isPlainObject(value)) {
        return { type: 'object', keys: Object.keys(value).length };
    }
    if (value === undefined) {
        return { type: 'undefined' };
    }
    if (value === null) {
        return { type: 'null' };
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return { type: typeof value, value: value };
    }
    return { type: 'string', length: String(value).length };
}

//Returns a small JSON-safe summary of what changed between two parsed document values.
export function summarizeChanges(oldJson, newJson) {
    if (oldJson === undefined) {
        return { created: true, summary: describeValue(newJson) };
    }
    if (JSON.stringify(oldJson) === JSON.stringify(newJson)) {
        return { changed: false };
    }
    if (isPlainObject(oldJson) && isPlainObject(newJson)) {
        const fields = {};
        const seen = {};
        Object.keys(oldJson).concat(Object.keys(newJson)).forEach(function (key) {
            if (seen[key]) {
                return;
            }
            seen[key] = true;
            if (JSON.stringify(oldJson[key]) !== JSON.stringify(newJson[key])) {
                fields[key] = {
                    before: describeValue(oldJson[key]),
                    after: describeValue(newJson[key])
                };
            }
        });
        return { changed: true, fields: fields };
    }
    return {
        changed: true,
        before: describeValue(oldJson),
        after: describeValue(newJson)
    };
}

export async function writeAudit(db, entry) {
    const detail = typeof entry.detail === 'string' ? entry.detail : JSON.stringify(entry.detail);
    await db.prepare('INSERT INTO audit_log (at, user_email, action, document_key, detail) VALUES (?, ?, ?, ?, ?)')
        .bind(entry.at, entry.userEmail, entry.action, entry.documentKey, detail)
        .run();
}
