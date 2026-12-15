
import { normalizeResponseEnums } from '../helper/casing.helper.js';

export function returnFormatter(status, message, data) {
    return { status, message, data: normalizeResponseEnums(data) };
}
