/**
 * @trustplane/sdk — Trustplane TypeScript SDK for agent identity, payments, audit, and delegation.
 *
 * Re-exports all public clients, types, schemas, and error classes.
 * @module @trustplane/sdk
 */

export { TrustplaneClient, TrustplaneConfig } from './identity';
export { DPoPManager } from './dpop';
export type { AgentCredential, IdentifyParams, IdentifyConstraints } from './identity';
export { TransactionContextManager } from './delegation';
export type { DelegateParams, TransactionContext, ContributeParams, SignedContribution } from './delegation';
export { RegistryClient } from './registry';
export type { RegistrySearchParams, RegistryEntry, RegistrySearchResult } from './registry';
export { AuditClient, AuditQuerySchema } from './audit';
export type { AuditRecord, AuditResult } from './audit';
export type { AuditQuery } from './schemas';
export { PaymentClient, PaymentIntentSchema } from './pay';
export type { AuthorizationResult } from './pay';
export type { PaymentIntent } from './schemas';
export { MppClient } from './mpp';
export type { MppChallenge, MppPaymentResult, MppSession } from './mpp';
export { AcpClient, type AcpCheckoutRequest, type AcpCheckoutSession } from './acp';
export { TapClient, type TapSignatureParams, type TapSignedRequest } from './tap';
export { Ap2Client, type PaymentMandate } from './ap2';
export { TrustplaneIdentifyTool, TrustplanePayTool, TrustplaneAuditTool, ALL_TOOLS } from './langchain';
export type { TrustplaneLangChainTool } from './langchain';
export { generateAgentCard } from './a2a';
export type { AgentCard, SecurityScheme, Skill } from './a2a';
export { FrameworkCircuitBreaker } from './circuit-breaker';
export type { Framework, CircuitBreakerState } from './circuit-breaker';
export { ReputationClient, type ReputationScore, type ReputationEvent, type FeedbackResult } from './reputation';
export { PrimitivesClient } from './primitives';
export type { DiscoverySpec, HireParams, Provider, HireResult, VerificationResult, SettleTicket, DisputeHandle, WrapParams, WrapResult } from './primitives';

// Error types
export {
  TrustplaneError,
  ValidationError,
  AuthError,
  PolicyDeniedError,
  VelocityExceededError,
  HitlRequiredError,
  FrameworkSuspendedError,
  ClockDriftError,
  NetworkError,
  RateLimitError,
  ServerError,
  PrototypePollutionError,
} from './errors';

// Validation & security
export {
  sanitizeForLogging,
  validateNoPrototypePollution,
  TrustplaneConfigSchema,
  IdentityProvisionSchema,
  IdentityResponseSchema,
  PaymentResponseSchema,
  AuditResponseSchema,
  MAX_LENGTHS,
} from './schemas';
export { validateBaseUrl } from './errors';

// Extension stubs
export { EXTENSION_STUBS, listExtensions } from './extensions';
export type { ExtensionStub } from './extensions';
