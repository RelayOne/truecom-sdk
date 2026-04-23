export interface AgentCard {
    name: string;
    description: string;
    url: string;
    version: string;
    capabilities: Record<string, boolean>;
    securitySchemes: Record<string, SecurityScheme>;
    skills: Skill[];
}
export interface SecurityScheme {
    type: string;
    scheme?: string;
    description: string;
}
export interface Skill {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}
export declare function generateAgentCard(baseUrl: string, version: string): AgentCard;
//# sourceMappingURL=a2a.d.ts.map