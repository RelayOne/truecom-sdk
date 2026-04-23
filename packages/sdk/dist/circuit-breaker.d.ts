export type Framework = 'mcp' | 'langchain' | 'a2a' | 'autogen' | 'crewai' | 'elizaos' | 'bedrock' | 'direct';
export interface CircuitBreakerState {
    framework: Framework;
    isOpen: boolean;
    openedAt?: Date;
    reason?: string;
    drainDeadline?: Date;
}
/**
 * Tracks open/closed state for each AI framework integration.
 *
 * Security requirement: framework detection MUST come from verified token claims
 * (e.g., DPoP-bound identity tokens), NOT from client-supplied headers such as
 * X-Trustplane-Framework. Relying on unverified headers allows clients to bypass
 * circuit breaker enforcement by spoofing the framework identifier.
 *
 * Production: /admin/circuit-breaker/* endpoints MUST require platform-admin DPoP authentication.
 *
 * NOTE: Not safe for concurrent mutation from multiple async chains sharing
 * one instance. Use one instance per async context, or serialize access
 * externally.
 */
export declare class FrameworkCircuitBreaker {
    private states;
    private readonly maxDrainDurationMs;
    constructor(maxDrainDurationMs?: number);
    /**
     * Check whether the breaker is open for a given framework.
     *
     * @param framework - Framework identifier.
     * @param frameworkFromToken - Optional framework identifier extracted from a
     *   verified DPoP/identity token. When provided, this value is used in
     *   preference to `framework` to prevent spoofing via client-supplied headers.
     */
    isOpen(framework: Framework, frameworkFromToken?: Framework): boolean;
    trip(framework: Framework, reason: string): void;
    /**
     * Atomically check whether the breaker is open and, if not, execute `fn`
     * in the same synchronous turn. This eliminates the TOCTOU window that exists
     * when callers call `isOpen()` separately and then act on the result.
     *
     * Callers MUST use `guardedExecute` instead of bare `isOpen()` checks
     * whenever the guarded action cannot be inlined into the same synchronous turn.
     *
     * @throws {FrameworkSuspendedError} when the breaker is open for `framework`.
     */
    guardedExecute<T>(framework: Framework, fn: () => T, frameworkFromToken?: Framework): T;
    reset(framework: Framework): void;
    getState(framework: Framework): CircuitBreakerState | undefined;
    getAllStates(): CircuitBreakerState[];
}
//# sourceMappingURL=circuit-breaker.d.ts.map