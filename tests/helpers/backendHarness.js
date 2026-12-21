// Shared harness for backend tests: an in-memory D1-compatible adapter over node:sqlite,
// initialised with the real migration SQL.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const root = path.join(__dirname, '..', '..');

function makeD1() {
    const db = new DatabaseSync(':memory:');
    db.exec(fs.readFileSync(path.join(root, 'migrations/0001_initial.sql'), 'utf8'));

    function prepare(sql) {
        let params = [];
        const stmt = db.prepare(sql);
        const api = {
            bind: function () {
                params = Array.prototype.slice.call(arguments);
                return api;
            },
            first: async function (column) {
                const row = stmt.get.apply(stmt, params);
                if (row === undefined) return null;
                return column ? row[column] : row;
            },
            all: async function () {
                return { results: stmt.all.apply(stmt, params) };
            },
            run: async function () {
                const r = stmt.run.apply(stmt, params);
                return {
                    success: true,
                    meta: {
                        changes: Number(r.changes),
                        last_row_id: Number(r.lastInsertRowid)
                    }
                };
            }
        };
        return api;
    }

    return {
        prepare: prepare,
        batch: async function (statements) {
            return Promise.all(statements.map(function (s) { return s.run(); }));
        },
        _raw: db
    };
}

function seedUser(d1, email, isAdmin) {
    d1._raw.prepare('INSERT INTO users (email, is_admin) VALUES (?, ?)').run(email, isAdmin ? 1 : 0);
}

function seedRole(d1, email, department, role) {
    d1._raw.prepare('INSERT INTO user_departments (email, department, role) VALUES (?, ?, ?)')
        .run(email, department, role);
}

module.exports = { makeD1, seedUser, seedRole, root };
