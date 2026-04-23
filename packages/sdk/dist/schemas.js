"use strict";
/**
 * Comprehensive input validation pipeline for the Trustplane SDK.
 *
 * This module provides:
 * - sanitizeForLogging(): redacts sensitive fields before logging
 * - validateNoPrototypePollution(): blocks __proto__/constructor/prototype injection
 * - Max-length constraints on every string field across all schemas
 * - Re-exports of core Zod schemas with security hardening
 *
 * Threat model #20: input validation is the primary defense against prompt injection
 * reaching the payment system. Every field is constrained to a specific type, format,
 * and length. Zod .strict() ensures no extra fields are smuggled through.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditResponseSchema = exports.PaymentResponseSchema = exports.IdentityResponseSchema = exports.IdentityProvisionSchema = exports.AuditQuerySchema = exports.PaymentIntentSchema = exports.TrustplaneConfigSchema = exports.MAX_LENGTHS = void 0;
exports.sanitizeForLogging = sanitizeForLogging;
exports.validateNoPrototypePollution = validateNoPrototypePollution;
const zod_1 = require("zod");
// ---------------------------------------------------------------------------
// String max-length constants (documented, referenced from data-model spec)
// ---------------------------------------------------------------------------
/** Maximum field lengths for schema validation. These limits prevent resource exhaustion and are aligned with database column sizes. All values are in characters, not bytes. */
exports.MAX_LENGTHS = {
    apiEndpoint: 2048,
    spiffeId: 512,
    to: 256,
    agentName: 256,
    organizationId: 128,
    referenceValue: 256,
    idempotencyKey: 36, // UUID v4 exact length
    contextId: 36, // UUID v4 exact length
    transactionId: 36, // UUID v4 exact length
    currency: 3, // ISO 4217
    framework: 32,
    genericField: 4096, // catch-all for any other string fields
};
// ---------------------------------------------------------------------------
// Sensitive field pattern — used by sanitizeForLogging
// ---------------------------------------------------------------------------
const SENSITIVE_KEY_PATTERN = /(token|key|secret|password|credential|svid|certificate|private|authorization)/i;
/**
 * Recursively traverses an object and replaces values for keys matching
 * sensitive patterns with "[REDACTED]". Safe for logging and debug output.
 *
 * Never log raw request or response bodies — always pass through this first.
 */
function sanitizeForLogging(input) {
    try {
        return JSON.stringify(redactSensitiveFields(input));
    }
    catch {
        return '[UNSERIALIZABLE]';
    }
}
function redactSensitiveFields(value, depth = 0) {
    // Guard against excessive recursion (DoS via deeply nested objects)
    if (depth > 20)
        return '[MAX_DEPTH_EXCEEDED]';
    if (value === null || value === undefined)
        return value;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactSensitiveFields(item, depth + 1));
    }
    if (typeof value === 'object') {
        const result = {};
        for (const [key, val] of Object.entries(value)) {
            if (SENSITIVE_KEY_PATTERN.test(key)) {
                result[key] = '[REDACTED]';
            }
            else {
                result[key] = redactSensitiveFields(val, depth + 1);
            }
        }
        return result;
    }
    return String(value);
}
// ---------------------------------------------------------------------------
// Prototype pollution detection
// ---------------------------------------------------------------------------
const POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/**
 * Checks for prototype pollution keys (__proto__, constructor, prototype)
 * at any depth in a parsed JSON object.
 *
 * MUST be called on any externally-sourced JSON before processing — i.e.,
 * on every JSON.parse() result from network responses, webhook bodies,
 * inter-agent messages, or any other untrusted input — before passing the
 * value to Zod validation or any business logic.
 *
 * Returns true if the object is safe (no pollution detected).
 * Returns false if pollution keys are found OR if the object exceeds the
 * maximum allowed depth (treats excessive depth as a rejection, not a pass).
 */
function validateNoPrototypePollution(obj, depth = 0) {
    if (depth > 20)
        return false; // reject excessively deep objects rather than silently passing them
    if (obj === null || obj === undefined)
        return true;
    if (typeof obj !== 'object')
        return true;
    if (Array.isArray(obj)) {
        return obj.every((item) => validateNoPrototypePollution(item, depth + 1));
    }
    for (const key of Object.keys(obj)) {
        if (POLLUTION_KEYS.has(key)) {
            return false;
        }
        if (!validateNoPrototypePollution(obj[key], depth + 1)) {
            return false;
        }
    }
    return true;
}
// ---------------------------------------------------------------------------
// Hardened Zod schemas with explicit max-length on every string field
// ---------------------------------------------------------------------------
/**
 * SDK configuration schema with strict validation.
 */
exports.TrustplaneConfigSchema = zod_1.z
    .object({
    apiEndpoint: zod_1.z.string().url().max(exports.MAX_LENGTHS.apiEndpoint).default('https://api.trustplane.io'),
    spiffeId: zod_1.z
        .string()
        .max(exports.MAX_LENGTHS.spiffeId)
        .regex(/^spiffe:\/\/[a-z0-9._-]+\/[a-z0-9._\/-]+$/),
    framework: zod_1.z
        .enum(['mcp', 'langchain', 'a2a', 'autogen', 'crewai', 'elizaos', 'bedrock', 'direct'])
        .default('direct'),
    timeout: zod_1.z.number().min(1000).max(30000).default(10000),
})
    .strict();
/**
 * Payment intent schema with strict validation and max-length on all strings.
 */
exports.PaymentIntentSchema = zod_1.z
    .object({
    to: zod_1.z
        .string()
        .max(exports.MAX_LENGTHS.to)
        .regex(/^did:(webvh|web):.*$/),
    amount: zod_1.z.union([
        zod_1.z.number().positive().finite(),
        zod_1.z.string().regex(/^\d+(\.\d{1,18})?$/),
    ]),
    currency: zod_1.z
        .string()
        .max(exports.MAX_LENGTHS.currency)
        .transform((s) => s.toUpperCase())
        .pipe(zod_1.z.enum(['USD', 'EUR', 'GBP', 'USDC'])),
    reference: zod_1.z
        .object({
        type: zod_1.z.enum(['PURCHASE_ORDER', 'LICENSE_KEY', 'CONTRACT_REF', 'INVOICE_NUMBER']),
        value: zod_1.z
            .string()
            .max(exports.MAX_LENGTHS.referenceValue)
            .regex(/^[a-zA-Z0-9-]+$/),
    })
        .optional(),
    context_id: zod_1.z.string().length(exports.MAX_LENGTHS.contextId).uuid().optional(),
    idempotency_key: zod_1.z.string().length(exports.MAX_LENGTHS.idempotencyKey).uuid(),
})
    .strict();
/**
 * Audit query schema requiring at least one filter criterion.
 */
exports.AuditQuerySchema = zod_1.z
    .object({
    transaction_id: zod_1.z.string().length(exports.MAX_LENGTHS.transactionId).uuid().optional(),
    context_id: zod_1.z.string().length(exports.MAX_LENGTHS.contextId).uuid().optional(),
    from: zod_1.z.string().max(64).datetime().optional(),
    to: zod_1.z.string().max(64).datetime().optional(),
    include_receipt: zod_1.z.boolean().default(true),
    include_merkle_proof: zod_1.z.boolean().default(false),
    format: zod_1.z.enum(['json', 'spdx', 'cyclonedx']).default('json'),
})
    .strict()
    .refine((data) => data.transaction_id || data.context_id || (data.from && data.to), {
    message: 'At least one of transaction_id, context_id, or time range (from+to) required',
})
    .refine((data) => !data.from || !data.to || new Date(data.from) < new Date(data.to), {
    message: 'from must be before to',
});
/**
 * Identity provision schema with strict validation.
 */
exports.IdentityProvisionSchema = zod_1.z
    .object({
    organization_id: zod_1.z.string().max(exports.MAX_LENGTHS.organizationId).uuid(),
    agent_name: zod_1.z
        .string()
        .max(exports.MAX_LENGTHS.agentName)
        .regex(/^[a-zA-Z0-9._-]+$/),
    delegation_chain: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
    rar_constraints: zod_1.z
        .object({
        max_amount: zod_1.z.number().positive().finite(),
        currency: zod_1.z
            .string()
            .max(exports.MAX_LENGTHS.currency)
            .transform((s) => s.toUpperCase())
            .pipe(zod_1.z.enum(['USD', 'EUR', 'GBP', 'USDC'])),
        vendor_allowlist: zod_1.z.array(zod_1.z.string().max(exports.MAX_LENGTHS.to)).optional(),
        mcc_codes: zod_1.z.array(zod_1.z.number().int().min(0).max(9999)).optional(),
    })
        .strict(),
})
    .strict();
// ---------------------------------------------------------------------------
// Response schemas (validate server responses — never trust without validation)
// ---------------------------------------------------------------------------
exports.IdentityResponseSchema = zod_1.z.object({
    spiffe_id: zod_1.z.string().max(exports.MAX_LENGTHS.spiffeId),
    access_token: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
    delegation_chain: zod_1.z.object({
        root: zod_1.z.string().max(exports.MAX_LENGTHS.spiffeId).optional(),
        rootId: zod_1.z.string().max(exports.MAX_LENGTHS.spiffeId).optional(),
        depth: zod_1.z.number().int().min(0),
        scopes: zod_1.z.array(zod_1.z.string().max(128)).optional(),
        constraints: zod_1.z.record(zod_1.z.unknown()).optional(),
    }),
    trust_tier: zod_1.z.number().int().min(1).max(3),
    expires_at: zod_1.z.string().datetime(),
});
exports.PaymentResponseSchema = zod_1.z.object({
    authorization_token: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
    receipt: zod_1.z.object({
        id: zod_1.z.string().uuid(),
        hash: zod_1.z.string().max(256),
        timestamp: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
        batch_promise: zod_1.z.string().max(exports.MAX_LENGTHS.genericField).optional(),
    }),
    settlement_status: zod_1.z.enum(['pending', 'settled', 'failed']),
    estimated_settlement: zod_1.z.string().datetime().optional(),
});
exports.AuditResponseSchema = zod_1.z.object({
    records: zod_1.z.array(zod_1.z.object({
        id: zod_1.z.string().uuid(),
        hash: zod_1.z.string().max(256),
        prev_hash: zod_1.z.string().max(256),
        timestamp: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
        delegation_chain: zod_1.z.array(zod_1.z.string().max(exports.MAX_LENGTHS.genericField)),
        transaction: zod_1.z.record(zod_1.z.unknown()),
        contributions: zod_1.z.array(zod_1.z.object({
            agentSpiffeId: zod_1.z.string().max(exports.MAX_LENGTHS.spiffeId),
            type: zod_1.z.string().max(128),
            payload: zod_1.z.record(zod_1.z.unknown()),
            signature: zod_1.z.string().max(exports.MAX_LENGTHS.genericField),
        })),
    })),
    total_count: zod_1.z.number().int().min(0),
    chain_valid: zod_1.z.boolean(),
    merkle_proof: zod_1.z
        .object({
        root: zod_1.z.string().max(256),
        path: zod_1.z.array(zod_1.z.unknown()),
    })
        .nullable()
        .optional(),
    verification_url: zod_1.z.string().max(exports.MAX_LENGTHS.apiEndpoint).nullable().optional(),
});
//# sourceMappingURL=schemas.js.map