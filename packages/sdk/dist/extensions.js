"use strict";
/**
 * Extension stubs for third-party agent frameworks.
 *
 * Each stub documents the planned integration surface and throws a clear error
 * if called before the extension is implemented. This lets dependent code
 * reference the extensions at design time without pulling in heavy framework
 * dependencies.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXTENSION_STUBS = void 0;
exports.listExtensions = listExtensions;
const errors_1 = require("./errors");
const KNOWN_FRAMEWORKS = [
    'mcp',
    'langchain',
    'a2a',
    'autogen',
    'crewai',
    'elizaos',
    'bedrock',
    'direct',
];
function notImplemented(framework) {
    if (!framework || !KNOWN_FRAMEWORKS.includes(framework)) {
        throw new errors_1.TrustplaneError('INVALID_FRAMEWORK', `Invalid framework: "${framework}". Must be one of: ${KNOWN_FRAMEWORKS.join(', ')}`);
    }
    throw new Error(`The ${framework} extension is pending release. ` +
        `Track progress at https://github.com/trustplane/trustplane/issues?q=label:${encodeURIComponent(framework)}`);
}
exports.EXTENSION_STUBS = {
    autogen: {
        framework: 'autogen',
        plannedPackage: '@trustplane/autogen',
        description: 'Microsoft AutoGen integration — wraps Trustplane SDK as an AutoGen Tool that can ' +
            'be registered with AssistantAgent. Provides automatic DPoP handling, Zod validation, ' +
            'and framework circuit breaker header injection.',
        create: (..._args) => notImplemented('autogen'),
    },
    elizaos: {
        framework: 'elizaos',
        plannedPackage: '@trustplane/elizaos',
        description: 'ElizaOS plugin — exposes identify/pay/audit as ElizaOS actions with built-in ' +
            'evaluators for spend-limit enforcement. Supports ElizaOS memory integration for ' +
            'transaction history.',
        create: (..._args) => notImplemented('elizaos'),
    },
    crewai: {
        framework: 'crewai',
        plannedPackage: 'trustplane-crewai',
        description: 'CrewAI tool adapter — implements the CrewAI BaseTool interface so Trustplane ' +
            'pay/audit/identify can be assigned to Crew agents. Handles multi-agent context ' +
            'propagation across Crew tasks automatically.',
        create: (..._args) => notImplemented('crewai'),
    },
    bedrock: {
        framework: 'bedrock',
        plannedPackage: '@trustplane/bedrock',
        description: 'Amazon Bedrock Agents integration — provides an Action Group definition ' +
            'compatible with Bedrock Agent OpenAPI schema format. Includes Lambda handler ' +
            'template for Bedrock-to-Trustplane gateway bridging with IAM-to-DPoP credential ' +
            'exchange.',
        create: (..._args) => notImplemented('bedrock'),
    },
};
/** List all known extension stubs. */
function listExtensions() {
    return Object.values(exports.EXTENSION_STUBS);
}
//# sourceMappingURL=extensions.js.map