/**
 * core.ts — the shared payment bridge used by both the OpenServ agent
 * (agent.ts) and the MCP server (mcp.ts).
 *
 * Flow (matches https://docs.gokite.ai/passport/payments):
 *   1. searchServices   — find an x402 service in the Kite catalog
 *   2. requestSession   — ask the human to approve a bounded budget
 *   3. paidCall         — execute the paid request inside the session
 *   4. activity         — prove what was spent
 */
import { KitePassport } from "./kpass.js";
export interface PaymentBridgeOptions {
    /** Host-side hard caps (mirrored in kpass.ts). */
    maxAmountPerTx?: number;
    maxTotalAmount?: number;
    maxTtlHours?: number;
    kpassBin?: string;
    ksearchBin?: string;
    exec?: NonNullable<ConstructorParameters<typeof KitePassport>[0]>["exec"];
}
export declare class PaymentBridge {
    readonly kpass: KitePassport;
    constructor(opts?: PaymentBridgeOptions);
    searchServices(query: string, asset?: string, limit?: number): Promise<unknown[]>;
    requestSession(p: {
        taskSummary: string;
        maxAmountPerTx: number;
        maxTotalAmount: number;
        ttlHours: number;
        assets?: string;
    }): Promise<{
        approvalUrl: {};
        raw: {
            [k: string]: unknown;
            approvalUrl: string;
        };
    }>;
    paidCall(url: string, method?: string): Promise<unknown>;
    activity(limit?: number): Promise<unknown>;
}
