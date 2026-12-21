// Look up a user's account row and department roles. A person who is not in `users`
// gets no access — never a default role.

export function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
}

export async function loadUser(db, email) {
    const normalized = normalizeEmail(email);
    if (!normalized) {
        return null;
    }
    const row = await db.prepare('SELECT email, is_admin FROM users WHERE lower(email) = ?')
        .bind(normalized).first();
    if (!row) {
        return null;
    }
    const roleRows = await db.prepare('SELECT department, role FROM user_departments WHERE lower(email) = ?')
        .bind(normalized).all();
    const roles = {};
    const list = (roleRows && roleRows.results) || [];
    for (let i = 0; i < list.length; i++) {
        const r = list[i];
        roles[String(r.department || '').trim().toUpperCase()] = r.role;
    }
    return {
        email: normalized,
        isAdmin: !!row.is_admin,
        roles: roles
    };
}

export function canReadDepartment(user, department) {
    if (!user) {
        return false;
    }
    if (user.isAdmin) {
        return true;
    }
    return !!user.roles[department];
}

export function canWriteDepartment(user, department) {
    if (!user) {
        return false;
    }
    if (user.isAdmin) {
        return true;
    }
    return user.roles[department] === 'editor';
}
