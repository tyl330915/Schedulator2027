-- Cloudflare D1 schema for Schedulator.
-- Applied with: wrangler d1 migrations apply schedulator-db --local|--remote

CREATE TABLE IF NOT EXISTS documents (
    key TEXT PRIMARY KEY,
    department TEXT NOT NULL,
    kind TEXT NOT NULL,
    json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT,
    updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_documents_kind_department
    ON documents (kind, department);

CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1))
);

CREATE TABLE IF NOT EXISTS user_departments (
    email TEXT NOT NULL,
    department TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
    PRIMARY KEY (email, department)
);

CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    user_email TEXT NOT NULL,
    action TEXT NOT NULL,
    document_key TEXT,
    detail TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_log_at
    ON audit_log (at);

CREATE INDEX IF NOT EXISTS idx_audit_log_document_key
    ON audit_log (document_key);
