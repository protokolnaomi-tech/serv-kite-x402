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
import { KitePassport, KpassError } from "./kpass.js";

export interface PaymentBridgeOptions {
  /** Host-side hard caps (mirrored in kpass.ts). */
  maxAmountPerTx?: number;
  maxTotalAmount?: number;
  maxTtlHours?: number;
  kpassBin?: string;
  ksearchBin?: string;
  exec?: NonNullable<ConstructorParameters<typeof KitePassport>[0]>["exec"];
}

export class PaymentBridge {
  readonly kpass: KitePassport;

  constructor(opts: PaymentBridgeOptions = {}) {
    this.kpass = new KitePassport(opts);
  }

  async searchServices(query: string, asset?: string, limit?: number) {
    return this.kpass.searchServices(query, asset, limit);
  }

  async requestSession(p: {
    taskSummary: string;
    maxAmountPerTx: number;
    maxTotalAmount: number;
    ttlHours: number;
    assets?: string;
  }) {
    const res = await this.kpass.createSession(p);
    // Normalize the approval URL out of whatever shape the CLI returned.
    const approvalUrl =
      (res as Record<string, unknown>).approvalUrl ??
      ((res as Record<string, unknown>).approval_url as string | undefined) ??
      null;
    if (!approvalUrl) {
      throw new KpassError("session create returned no approvalUrl", JSON.stringify(res), "", 0);
    }
    return { approvalUrl, raw: res };
  }

  async paidCall(url: string, method = "GET") {
    return this.kpass.sessionExecute(url, method);
  }

  async activity(limit?: number) {
    return this.kpass.recentActivity(limit);
  }
}
