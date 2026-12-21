//Nightly backup Worker: exports all D1 documents/users/roles to R2 as backup-YYYY-MM-DD.json.
//On failure, logs the error and optionally POSTs it to ALERT_WEBHOOK_URL (Slack/Discord style).

function pad2(n) {
    return String(n).padStart(2, '0');
}

export function backupKeyForDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    return 'backup-' + d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + '.json';
}

export async function buildBackupPayload(db, now = new Date()) {
    const docs = await db.prepare(
        'SELECT key, department, kind, json, version, updated_by, updated_at FROM documents ORDER BY key ASC'
    ).all();
    const users = await db.prepare('SELECT email, is_admin FROM users ORDER BY email ASC').all();
    const roles = await db.prepare(
        'SELECT email, department, role FROM user_departments ORDER BY email ASC, department ASC'
    ).all();
    return {
        exported_at: now.toISOString(),
        documents: ((docs && docs.results) || []).map(function (row) {
            let parsed = null;
            try {
                parsed = JSON.parse(row.json);
            } catch (e) {
                parsed = null;
            }
            return {
                key: row.key,
                department: row.department,
                kind: row.kind,
                json: parsed,
                version: row.version,
                updated_by: row.updated_by || null,
                updated_at: row.updated_at || null
            };
        }),
        users: ((users && users.results) || []).map(function (u) {
            return { email: u.email, is_admin: !!u.is_admin };
        }),
        user_departments: ((roles && roles.results) || []).map(function (r) {
            return { email: r.email, department: r.department, role: r.role };
        })
    };
}

async function sendAlert(env, message, key, now) {
    if (!env.ALERT_WEBHOOK_URL) {
        return;
    }
    try {
        await fetch(env.ALERT_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                text: message,
                content: message,
                key: key,
                at: now.toISOString()
            })
        });
    } catch (alertErr) {
        console.error('Schedulator backup alert webhook failed:', alertErr);
    }
}

export async function runBackup(env, now = new Date()) {
    const key = backupKeyForDate(now);
    try {
        const payload = await buildBackupPayload(env.DB, now);
        await env.BACKUPS.put(key, JSON.stringify(payload), {
            httpMetadata: { contentType: 'application/json' }
        });
        return { ok: true, key: key, count: payload.documents.length };
    } catch (err) {
        console.error('Schedulator backup failed:', err);
        const message = 'Schedulator backup failed (' + key + '): ' + (err && err.message ? err.message : String(err));
        await sendAlert(env, message, key, now);
        throw err;
    }
}

export default {
    async scheduled(event, env, ctx) {
        await runBackup(env, new Date());
    }
};
