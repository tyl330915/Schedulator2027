export function jsonResponse(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), {
        status: status,
        headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, headers)
    });
}

export function errorResponse(status, error, message, extra = {}) {
    return jsonResponse(Object.assign({ error: error, message: message }, extra), status);
}
