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

import { z } from 'zod';

// ---------------------------------------------------------------------------
// String max-length constants (documented, referenced from data-model spec)
// ---------------------------------------------------------------------------

/** Maximum field lengths for schema validation. These limits prevent resource exhaustion and are aligned with database column sizes. All values are in characters, not bytes. */
export const MAX_LENGTHS = {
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
} as const;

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
export function sanitizeForLogging(input: unknown): string {
  try {
    return JSON.stringify(redactSensitiveFields(input));
  } catch {
    return '[UNSERIALIZABLE]';
  }
}

function redactSensitiveFields(value: unknown, depth = 0): unknown {
  // Guard against excessive recursion (DoS via deeply nested objects)
  if (depth > 20) return '[MAX_DEPTH_EXCEEDED]';

  if (value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveFields(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = '[REDACTED]';
      } else {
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
export function validateNoPrototypePollution(obj: unknown, depth = 0): boolean {
  if (depth > 20) return false; // reject excessively deep objects rather than silently passing them
  if (obj === null || obj === undefined) return true;
  if (typeof obj !== 'object') return true;

  if (Array.isArray(obj)) {
    return obj.every((item) => validateNoPrototypePollution(item, depth + 1));
  }

  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (POLLUTION_KEYS.has(key)) {
      return false;
    }
    if (!validateNoPrototypePollution((obj as Record<string, unknown>)[key], depth + 1)) {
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
export const TrustplaneConfigSchema = z
  .object({
    apiEndpoint: z.string().url().max(MAX_LENGTHS.apiEndpoint).default('https://api.trustplane.io'),
    spiffeId: z
      .string()
      .max(MAX_LENGTHS.spiffeId)
      .regex(/^spiffe:\/\/[a-z0-9._-]+\/[a-z0-9._\/-]+$/),
    framework: z
      .enum(['mcp', 'langchain', 'a2a', 'autogen', 'crewai', 'elizaos', 'bedrock', 'direct'])
      .default('direct'),
    timeout: z.number().min(1000).max(30000).default(10000),
  })
  .strict();

export type TrustplaneConfig = z.infer<typeof TrustplaneConfigSchema>;

/**
 * Payment intent schema with strict validation and max-length on all strings.
 */
export const PaymentIntentSchema = z
  .object({
    to: z
      .string()
      .max(MAX_LENGTHS.to)
      .regex(/^did:(webvh|web):.*$/),
    amount: z.union([
      z.number().positive().finite(),
      z.string().regex(/^\d+(\.\d{1,18})?$/),
    ]),
    currency: z
      .string()
      .max(MAX_LENGTHS.currency)
      .transform((s) => s.toUpperCase())
      .pipe(z.enum(['USD', 'EUR', 'GBP', 'USDC'])),
    reference: z
      .object({
        type: z.enum(['PURCHASE_ORDER', 'LICENSE_KEY', 'CONTRACT_REF', 'INVOICE_NUMBER']),
        value: z
          .string()
          .max(MAX_LENGTHS.referenceValue)
          .regex(/^[a-zA-Z0-9-]+$/),
      })
      .optional(),
    context_id: z.string().length(MAX_LENGTHS.contextId).uuid().optional(),
    idempotency_key: z.string().length(MAX_LENGTHS.idempotencyKey).uuid(),
  })
  .strict();

export type PaymentIntent = z.infer<typeof PaymentIntentSchema>;

/**
 * Audit query schema requiring at least one filter criterion.
 */
export const AuditQuerySchema = z
  .object({
    transaction_id: z.string().length(MAX_LENGTHS.transactionId).uuid().optional(),
    context_id: z.string().length(MAX_LENGTHS.contextId).uuid().optional(),
    from: z.string().max(64).datetime().optional(),
    to: z.string().max(64).datetime().optional(),
    include_receipt: z.boolean().default(true),
    include_merkle_proof: z.boolean().default(false),
    format: z.enum(['json', 'spdx', 'cyclonedx']).default('json'),
  })
  .strict()
  .refine((data) => data.transaction_id || data.context_id || (data.from && data.to), {
    message: 'At least one of transaction_id, context_id, or time range (from+to) required',
  })
  .refine((data) => !data.from || !data.to || new Date(data.from) < new Date(data.to), {
    message: 'from must be before to',
  });

export type AuditQuery = z.infer<typeof AuditQuerySchema>;

/**
 * Identity provision schema with strict validation.
 */
export const IdentityProvisionSchema = z
  .object({
    organization_id: z.string().max(MAX_LENGTHS.organizationId).uuid(),
    agent_name: z
      .string()
      .max(MAX_LENGTHS.agentName)
      .regex(/^[a-zA-Z0-9._-]+$/),
    delegation_chain: z.string().max(MAX_LENGTHS.genericField),
    rar_constraints: z
      .object({
        max_amount: z.number().positive().finite(),
        currency: z
          .string()
          .max(MAX_LENGTHS.currency)
          .transform((s) => s.toUpperCase())
          .pipe(z.enum(['USD', 'EUR', 'GBP', 'USDC'])),
        vendor_allowlist: z.array(z.string().max(MAX_LENGTHS.to)).optional(),
        mcc_codes: z.array(z.number().int().min(0).max(9999)).optional(),
      })
      .strict(),
  })
  .strict();

export type IdentityProvision = z.infer<typeof IdentityProvisionSchema>;

// ---------------------------------------------------------------------------
// Response schemas (validate server responses — never trust without validation)
// ---------------------------------------------------------------------------

export const IdentityResponseSchema = z.object({
  spiffe_id: z.string().max(MAX_LENGTHS.spiffeId),
  access_token: z.string().max(MAX_LENGTHS.genericField),
  delegation_chain: z.object({
    root: z.string().max(MAX_LENGTHS.spiffeId).optional(),
    rootId: z.string().max(MAX_LENGTHS.spiffeId).optional(),
    depth: z.number().int().min(0),
    scopes: z.array(z.string().max(128)).optional(),
    constraints: z
      .object({
        max_amount: z.number().positive().optional(),
        currency: z.string().length(3).optional(),
        vendor_allowlist: z.array(z.string()).optional(),
        not_before: z.string().datetime().optional(),
        not_after: z.string().datetime().optional(),
      })
      .strict()
      .optional(),
  }),
  trust_tier: z.number().int().min(1).max(3),
  expires_at: z.string().datetime(),
});

export const PaymentResponseSchema = z.object({
  authorization_token: z.string().max(MAX_LENGTHS.genericField),
  receipt: z.object({
    receipt_id: z.string().uuid(),
    intent_id: z.string().uuid(),
    authorization_token_hash: z.string().max(256),
    amount: z.string().max(MAX_LENGTHS.genericField),
    currency: z.string().max(8),
    vendor_did: z.string().max(MAX_LENGTHS.genericField),
    agent_id: z.string().max(MAX_LENGTHS.genericField),
    timestamp: z.string().max(MAX_LENGTHS.genericField),
    promise_of_batch_inclusion: z.boolean(),
    nonce: z.string().max(MAX_LENGTHS.genericField),
    signature: z.string().max(MAX_LENGTHS.genericField),
  }),
  settlement_status: z.enum(['pending', 'settled', 'failed']),
  estimated_settlement: z.string().datetime().optional(),
});

export const AuditResponseSchema = z.object({
  records: z.array(
    z.object({
      id: z.string().uuid(),
      hash: z.string().max(256),
      prev_hash: z.string().max(256),
      timestamp: z.string().max(MAX_LENGTHS.genericField),
      delegation_chain: z.array(z.string().max(MAX_LENGTHS.genericField)),
      transaction: z.record(z.unknown()),
      contributions: z.array(
        z.object({
          agent_spiffe_id: z.string().max(MAX_LENGTHS.spiffeId),
          type: z.string().max(128),
          payload: z.record(z.unknown()),
          signature: z.string().max(MAX_LENGTHS.genericField),
        }),
      ),
    }),
  ),
  total_count: z.number().int().min(0),
  chain_valid: z.boolean(),
  merkle_proof: z
    .object({
      root: z.string().max(256),
      path: z.array(z.unknown()),
    })
    .nullable()
    .optional(),
  verification_url: z.string().max(MAX_LENGTHS.apiEndpoint).nullable().optional(),
});
