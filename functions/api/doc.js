import { handleGetDoc, handlePutDoc } from '../_lib/api.js';

export async function onRequestGet(context) {
    return handleGetDoc(context);
}

export async function onRequestPut(context) {
    return handlePutDoc(context);
}
