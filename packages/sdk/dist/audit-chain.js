"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stableStringify = stableStringify;
/**
 * Deterministic canonical JSON per TrustPlane Contract F.
 * Keys sorted alphabetically, no whitespace, null values included.
 */
function stableStringify(value) {
    if (value === null || value === undefined)
        return 'null';
    if (typeof value === 'boolean')
        return value.toString();
    if (typeof value === 'number')
        return value.toString();
    if (typeof value === 'string')
        return JSON.stringify(value);
    if (Array.isArray(value)) {
        return '[' + value.map(stableStringify).join(',') + ']';
    }
    if (typeof value === 'object') {
        const keys = Object.keys(value).sort();
        const entries = keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`);
        return '{' + entries.join(',') + '}';
    }
    return String(value);
}
//# sourceMappingURL=audit-chain.js.map