/**
 * Extension stubs for third-party agent frameworks.
 *
 * Each stub documents the planned integration surface and throws a clear error
 * if called before the extension is implemented. This lets dependent code
 * reference the extensions at design time without pulling in heavy framework
 * dependencies.
 */
export interface ExtensionStub {
    /** Framework identifier matching the `Framework` type in circuit-breaker.ts. */
    framework: string;
    /** NPM package (or PyPI / crate) that will ship the real implementation. */
    plannedPackage: string;
    /** Short description of the integration approach. */
    description: string;
    /** Placeholder factory — throws until the real extension is published. */
    create: (...args: unknown[]) => never;
}
export declare const EXTENSION_STUBS: Record<string, ExtensionStub>;
/** List all known extension stubs. */
export declare function listExtensions(): ExtensionStub[];
//# sourceMappingURL=extensions.d.ts.map