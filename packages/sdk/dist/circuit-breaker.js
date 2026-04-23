"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FrameworkCircuitBreaker = void 0;
const errors_1 = require("./errors");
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
class FrameworkCircuitBreaker {
    states = new Map();
    maxDrainDurationMs;
    constructor(maxDrainDurationMs = 30_000) {
        if (!Number.isFinite(maxDrainDurationMs) || maxDrainDurationMs <= 0) {
            throw new errors_1.TrustplaneError('INVALID_DRAIN_DURATION', `maxDrainDurationMs must be a positive finite number, got: ${maxDrainDurationMs}`);
        }
        this.maxDrainDurationMs = maxDrainDurationMs;
    }
    /**
     * Check whether the breaker is open for a given framework.
     *
     * @param framework - Framework identifier.
     * @param frameworkFromToken - Optional framework identifier extracted from a
     *   verified DPoP/identity token. When provided, this value is used in
     *   preference to `framework` to prevent spoofing via client-supplied headers.
     */
    isOpen(framework, frameworkFromToken) {
        const effective = frameworkFromToken ?? framework;
        return this.states.get(effective)?.isOpen ?? false;
    }
    trip(framework, reason) {
        // Truncate reason to 512 characters to prevent unbounded memory growth from
        // large reason strings accumulating in the states map.
        const truncatedReason = reason.slice(0, 512);
        this.states.set(framework, {
            framework,
            isOpen: true,
            openedAt: new Date(),
            reason: truncatedReason,
            drainDeadline: new Date(Date.now() + this.maxDrainDurationMs),
        });
    }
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
    guardedExecute(framework, fn, frameworkFromToken) {
        const effective = frameworkFromToken ?? framework;
        if (this.states.get(effective)?.isOpen) {
            const state = this.states.get(effective);
            throw new errors_1.FrameworkSuspendedError(effective, `Framework "${effective}" is suspended (reason: ${state.reason ?? 'unknown'})`);
        }
        return fn();
    }
    reset(framework) {
        this.states.delete(framework);
    }
    getState(framework) {
        return this.states.get(framework);
    }
    getAllStates() {
        return Array.from(this.states.values());
    }
}
exports.FrameworkCircuitBreaker = FrameworkCircuitBreaker;
//# sourceMappingURL=circuit-breaker.js.map