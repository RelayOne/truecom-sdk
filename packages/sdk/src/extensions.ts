/**
 * Extension stubs for third-party agent frameworks.
 *
 * Each stub documents the planned integration surface. Calling `create()` on any
 * stub returns `null` and emits a `console.warn` — it does NOT throw — so that
 * importing this module at design time is always safe. The real packages will be
 * published under the `plannedPackage` names listed below.
 *
 * @remarks All stubs are `@experimental` and subject to breaking changes before
 * their corresponding packages are released.
 */

import { type Framework } from './circuit-breaker';
import { TrustplaneError } from './errors';

export interface ExtensionStub {
  /** Framework identifier matching the `Framework` type in circuit-breaker.ts. */
  framework: string;
  /** NPM package (or PyPI / crate) that will ship the real implementation. */
  plannedPackage: string;
  /** Short description of the integration approach. */
  description: string;
  /**
   * Pre-release factory — returns `null` and emits a `console.warn` until the
   * real extension package is published. Safe to call; never throws.
   *
   * @experimental
   */
  create: (...args: unknown[]) => null;
}

const KNOWN_FRAMEWORKS: readonly Framework[] = [
  'mcp',
  'langchain',
  'a2a',
  'autogen',
  'crewai',
  'elizaos',
  'bedrock',
  'direct',
];

function warnNotImplemented(extensionName: string, framework: string): null {
  if (!framework || !(KNOWN_FRAMEWORKS as readonly string[]).includes(framework)) {
    throw new TrustplaneError(
      'INVALID_FRAMEWORK',
      `Invalid framework: "${framework}". Must be one of: ${KNOWN_FRAMEWORKS.join(', ')}`,
    );
  }
  console.warn(
    `[TrustPlane] ${extensionName} extension is @experimental and not yet released. ` +
    `Install ${framework === 'elizaos' ? '@trustplane/elizaos' : framework === 'crewai' ? 'trustplane-crewai' : `@trustplane/${framework}`} ` +
    `when it becomes available. Track progress at https://github.com/trustplane/trustplane/issues?q=label:${encodeURIComponent(framework)}`,
  );
  return null;
}

/**
 * Registry of pre-release extension stubs for third-party agent frameworks.
 *
 * @experimental All entries are pre-release. Do not use in production.
 */
export const EXTENSION_STUBS: Record<string, ExtensionStub> = {
  /**
   * Microsoft AutoGen integration.
   * @experimental Not yet released — install `@trustplane/autogen` when available.
   */
  autogen: {
    framework: 'autogen',
    plannedPackage: '@trustplane/autogen',
    description:
      'Microsoft AutoGen integration — wraps Trustplane SDK as an AutoGen Tool that can ' +
      'be registered with AssistantAgent. Provides automatic DPoP handling, Zod validation, ' +
      'and framework circuit breaker header injection.',
    create: (..._args: unknown[]) => warnNotImplemented('AutoGen', 'autogen'),
  },

  /**
   * ElizaOS plugin.
   * @experimental Not yet released — install `@trustplane/elizaos` when available.
   */
  elizaos: {
    framework: 'elizaos',
    plannedPackage: '@trustplane/elizaos',
    description:
      'ElizaOS plugin — exposes identify/pay/audit as ElizaOS actions with built-in ' +
      'evaluators for spend-limit enforcement. Supports ElizaOS memory integration for ' +
      'transaction history.',
    create: (..._args: unknown[]) => warnNotImplemented('ElizaOS', 'elizaos'),
  },

  /**
   * CrewAI tool adapter.
   * @experimental Not yet released — install `trustplane-crewai` when available.
   */
  crewai: {
    framework: 'crewai',
    plannedPackage: 'trustplane-crewai',
    description:
      'CrewAI tool adapter — implements the CrewAI BaseTool interface so Trustplane ' +
      'pay/audit/identify can be assigned to Crew agents. Handles multi-agent context ' +
      'propagation across Crew tasks automatically.',
    create: (..._args: unknown[]) => warnNotImplemented('CrewAI', 'crewai'),
  },

  /**
   * Amazon Bedrock Agents integration.
   * @experimental Not yet released — install `@trustplane/bedrock` when available.
   */
  bedrock: {
    framework: 'bedrock',
    plannedPackage: '@trustplane/bedrock',
    description:
      'Amazon Bedrock Agents integration — provides an Action Group definition ' +
      'compatible with Bedrock Agent OpenAPI schema format. Includes Lambda handler ' +
      'template for Bedrock-to-Trustplane gateway bridging with IAM-to-DPoP credential ' +
      'exchange.',
    create: (..._args: unknown[]) => warnNotImplemented('Bedrock', 'bedrock'),
  },
};

/** List all known extension stubs. */
export function listExtensions(): ExtensionStub[] {
  return Object.values(EXTENSION_STUBS);
}
