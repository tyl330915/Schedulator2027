import { handleAdminSchedules } from '../../_lib/api.js';

export async function onRequestGet(context) {
    return handleAdminSchedules(context);
}
