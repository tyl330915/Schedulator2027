// Cloudflare Access JWT validation. Verifies the RS256 signature against the team's JWKS,
// then checks issuer, audience, and expiry. Never trusts unverified headers.

const JWKS_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map();

export function resetJwksCache() {
    jwksCache.clear();
}

function normalizeTeamDomain(raw) {
    return String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function base64UrlToBytes(input) {
    const b64 = String(input).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

function decodeJsonSegment(segment) {
    return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
}

async function loadJwks(jwksUrl, options) {
    const now = Date.now();
    if (!options.forceRefresh) {
        const cached = jwksCache.get(jwksUrl);
        if (cached && (now - cached.fetchedAt) < JWKS_TTL_MS) {
            return cached.keys;
        }
    }
    const fetchImpl = options.fetchImpl || fetch;
    const res = await fetchImpl(jwksUrl, { headers: { accept: 'application/json' } });
    if (!res.ok) {
        throw new Error('JWKS fetch failed: ' + res.status);
    }
    const body = await res.json();
    if (!body || !Array.isArray(body.keys)) {
        throw new Error('Invalid JWKS response');
    }
    jwksCache.set(jwksUrl, { keys: body.keys, fetchedAt: now });
    return body.keys;
}

export async function verifyAccessJwt(token, env, options = {}) {
    if (!token || typeof token !== 'string') {
        throw new Error('Missing token');
    }
    const teamDomain = normalizeTeamDomain(env && env.ACCESS_TEAM_DOMAIN);
    const audienceRaw = String((env && env.ACCESS_AUD) || '').trim();
    if (!teamDomain || !audienceRaw) {
        throw new Error('Access configuration missing');
    }
    const issuer = 'https://' + teamDomain;
    const allowedAudiences = audienceRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);

    const parts = token.split('.');
    if (parts.length !== 3) {
        throw new Error('Malformed token');
    }
    const header = decodeJsonSegment(parts[0]);
    const payload = decodeJsonSegment(parts[1]);
    if (!header || header.alg !== 'RS256') {
        throw new Error('Unsupported token algorithm');
    }
    const nowMs = options.now !== undefined ? options.now : Date.now();
    if (String(payload.iss || '').replace(/\/+$/, '') !== issuer) {
        throw new Error('Invalid issuer');
    }
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.some(function (a) { return allowedAudiences.indexOf(a) !== -1; })) {
        throw new Error('Invalid audience');
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= nowMs) {
        throw new Error('Token expired');
    }
    if (typeof payload.nbf === 'number' && payload.nbf * 1000 > nowMs + 60000) {
        throw new Error('Token not yet valid');
    }

    const jwksUrl = issuer + '/cdn-cgi/access/certs';
    let keys = await loadJwks(jwksUrl, options);
    let jwk = keys.find(function (k) { return k && k.kid === header.kid; });
    if (!jwk && !options.forceRefresh) {
        keys = await loadJwks(jwksUrl, Object.assign({}, options, { forceRefresh: true }));
        jwk = keys.find(function (k) { return k && k.kid === header.kid; });
    }
    if (!jwk) {
        throw new Error('No matching signing key');
    }
    const key = await crypto.subtle.importKey(
        'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']
    );
    const signedData = new TextEncoder().encode(parts[0] + '.' + parts[1]);
    const signature = base64UrlToBytes(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signedData);
    if (!valid) {
        throw new Error('Invalid signature');
    }
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (!email || email.indexOf('@') === -1) {
        throw new Error('Token is missing an email');
    }
    return payload;
}

function extractToken(request) {
    const header = request.headers.get('Cf-Access-Jwt-Assertion');
    if (header && header.trim()) {
        return header.trim();
    }
    const cookie = request.headers.get('Cookie') || '';
    const match = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(cookie);
    if (match) {
        try {
            return decodeURIComponent(match[1]).trim();
        } catch (e) {
            return match[1].trim();
        }
    }
    return null;
}

export async function authenticateRequest(request, env) {
    const token = extractToken(request);
    if (!token) {
        return { ok: false, status: 401, error: 'unauthenticated', message: 'Missing Access token.' };
    }
    try {
        const payload = await verifyAccessJwt(token, env);
        return { ok: true, email: payload.email.trim().toLowerCase() };
    } catch (err) {
        return { ok: false, status: 401, error: 'unauthenticated', message: 'Invalid Access token.' };
    }
}
