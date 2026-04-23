import { z } from 'zod';
export interface TrustplaneLangChainTool {
    name: string;
    description: string;
    schema: z.ZodTypeAny;
}
export declare const TrustplaneIdentifyTool: TrustplaneLangChainTool;
export declare const TrustplanePayTool: TrustplaneLangChainTool;
export declare const TrustplaneAuditTool: TrustplaneLangChainTool;
export declare const ALL_TOOLS: TrustplaneLangChainTool[];
//# sourceMappingURL=langchain.d.ts.map