"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const primitives_1 = require("./primitives");
const BASE_URL = 'https://api.trustplane.test';
const API_KEY = 'test-key-abc123';
const HIRE_PARAMS = {
    provider: 'did:tp:provider-001',
    task: { type: 'summarise', text: 'hello world' },
    maxCost: { value: '5', currency: 'USD' },
    payFrom: 'balance',
    verification: 'auto',
    idempotencyKey: 'idem-test-12345678',
};
const HIRE_RESPONSE = {
    contract_id: 'contract-uuid-0001',
    escrow_id: 'escrow-uuid-0001',
    fee_estimate_cents: 250,
    route_complexity: 'low',
    status: 'active',
};
const REGISTRY_WITH_REQUIRED = {
    did: 'did:tp:provider-001',
    registry_tier: 'verified',
    trust_score: 0.9,
    control_plane: {
        type: 'router-core',
        url: 'https://router.example.com',
        enforcement: 'required',
        healthy: true,
    },
};
const REGISTRY_WITH_PREFERRED = {
    did: 'did:tp:provider-001',
    registry_tier: 'verified',
    trust_score: 0.9,
    control_plane: {
        type: 'router-core',
        url: 'https://router.example.com',
        enforcement: 'preferred',
        healthy: true,
    },
};
const REGISTRY_NO_CP = {
    did: 'did:tp:provider-001',
    registry_tier: 'basic',
    trust_score: 0.5,
    control_plane: null,
};
function makeJsonResponse(body, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: () => Promise.resolve(body),
        text: () => Promise.resolve(JSON.stringify(body)),
        headers: new Headers(),
    };
}
function makeErrorResponse(status) {
    return {
        ok: false,
        status,
        json: () => Promise.resolve({ error: 'server error' }),
        text: () => Promise.resolve('error'),
        headers: new Headers(),
    };
}
describe('PrimitivesClient.hire — control plane routing', () => {
    let client;
    beforeEach(() => {
        client = new primitives_1.PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
        jest.restoreAllMocks();
    });
    it('routes required enforcement through Router-Core URL', async () => {
        const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const url = typeof input === 'string' ? input : input.toString();
            if (url.includes('/v1/registry/did/')) {
                return makeJsonResponse(REGISTRY_WITH_REQUIRED);
            }
            if (url.includes('router.example.com')) {
                return makeJsonResponse(HIRE_RESPONSE);
            }
            throw new Error(`Unexpected fetch to: ${url}`);
        });
        const result = await client.hire(HIRE_PARAMS);
        expect(result.contractId).toBe('contract-uuid-0001');
        expect(result.status).toBe('active');
        // Verify that Router-Core was called
        const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('router.example.com');
        });
        expect(routerCalls.length).toBe(1);
        // Verify that direct /v1/hire was NOT called
        const directCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('/v1/hire');
        });
        expect(directCalls.length).toBe(0);
    });
    it('falls back to direct when preferred Router-Core throws', async () => {
        const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const url = typeof input === 'string' ? input : input.toString();
            if (url.includes('/v1/registry/did/')) {
                return makeJsonResponse(REGISTRY_WITH_PREFERRED);
            }
            if (url.includes('router.example.com')) {
                return makeErrorResponse(503);
            }
            if (url.includes('/v1/hire')) {
                return makeJsonResponse(HIRE_RESPONSE);
            }
            throw new Error(`Unexpected fetch to: ${url}`);
        });
        const result = await client.hire(HIRE_PARAMS);
        expect(result.contractId).toBe('contract-uuid-0001');
        // Router-Core was attempted
        const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('router.example.com');
        });
        expect(routerCalls.length).toBe(1);
        // Direct hire was called as fallback
        const directCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('/v1/hire');
        });
        expect(directCalls.length).toBe(1);
    });
    it('uses direct path when control_plane is null', async () => {
        const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const url = typeof input === 'string' ? input : input.toString();
            if (url.includes('/v1/registry/did/')) {
                return makeJsonResponse(REGISTRY_NO_CP);
            }
            if (url.includes('/v1/hire')) {
                return makeJsonResponse(HIRE_RESPONSE);
            }
            throw new Error(`Unexpected fetch to: ${url}`);
        });
        const result = await client.hire(HIRE_PARAMS);
        expect(result.contractId).toBe('contract-uuid-0001');
        // No Router-Core calls
        const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('router.example.com');
        });
        expect(routerCalls.length).toBe(0);
        // Direct hire was called
        const directCalls = fetchSpy.mock.calls.filter(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('/v1/hire');
        });
        expect(directCalls.length).toBe(1);
    });
    it('sends X-TrustPlane headers to Router-Core', async () => {
        const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
            const url = typeof input === 'string' ? input : input.toString();
            if (url.includes('/v1/registry/did/'))
                return makeJsonResponse(REGISTRY_WITH_REQUIRED);
            if (url.includes('router.example.com'))
                return makeJsonResponse(HIRE_RESPONSE);
            throw new Error(`Unexpected fetch to: ${url}`);
        });
        await client.hire(HIRE_PARAMS);
        const routerCall = fetchSpy.mock.calls.find(([input]) => {
            const url = typeof input === 'string' ? input : input.toString();
            return url.includes('router.example.com');
        });
        expect(routerCall).toBeDefined();
        const headers = routerCall[1].headers;
        expect(headers['X-TrustPlane-DID']).toBe('did:tp:provider-001');
        expect(headers['X-TrustPlane-Timestamp']).toBeDefined();
        expect(headers['X-TrustPlane-Contract-ID']).toBe('pre-contract');
    });
});
//# sourceMappingURL=primitives.test.js.map