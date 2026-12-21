// Document keys: "<DEPT>/schedule/<Fall|Spring|Summer> <YYYY>", "<DEPT>/courses", "<DEPT>/faculty".

const DOC_KEY_RE = /^([A-Z][A-Z0-9_-]{0,15})\/(?:schedule\/(Fall|Spring|Summer) (\d{4})|(courses)|(faculty))$/;
const TERM_RE = /^(Fall|Spring|Summer) \d{4}$/;

export function parseDocKey(key) {
    if (typeof key !== 'string') {
        return null;
    }
    const match = DOC_KEY_RE.exec(key);
    if (!match) {
        return null;
    }
    const department = match[1];
    if (match[2]) {
        return { key: key, department: department, kind: 'schedule', term: match[2] + ' ' + match[3] };
    }
    if (match[4]) {
        return { key: key, department: department, kind: 'courses' };
    }
    return { key: key, department: department, kind: 'faculty' };
}

export function parseTerm(term) {
    if (typeof term !== 'string') {
        return null;
    }
    return TERM_RE.test(term) ? term : null;
}
