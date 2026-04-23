# @trustplane/sdk

TypeScript SDK for Trustplane — agent identity, payments, audit, and delegation.

## Installation

```bash
npm install @trustplane/sdk
```

## Quick start

```ts
import { TrustplaneClient } from '@trustplane/sdk';

const client = new TrustplaneClient({ baseUrl: 'https://api.trustplane.ai', apiKey: '...' });
```

## Framework integrations

The following framework extension stubs are exported from this package as
**pre-release placeholders only**. They are tagged `@experimental` and their
`create()` factory always returns `null` with a `console.warn`. Do not use them
in production.

| Extension | Planned package | Status |
|-----------|----------------|--------|
| AutoGen   | `@trustplane/autogen` | Pre-release |
| ElizaOS   | `@trustplane/elizaos` | Pre-release |
| CrewAI    | `trustplane-crewai`   | Pre-release |
| Bedrock   | `@trustplane/bedrock` | Pre-release |

When these packages are published they will replace the stubs and provide full
framework integration. Until then, calling `EXTENSION_STUBS.autogen.create()`
(or any other stub) logs a warning and returns `null` — it will not crash your
application.

Track release progress:
https://github.com/trustplane/trustplane/issues?q=label:extensions

## License

Proprietary — TrustPlane, Inc.
