import { handleAdminExport } from '../../_lib/api.js';

export async function onRequestGet(context) {
    return handleAdminExport(context);
}
