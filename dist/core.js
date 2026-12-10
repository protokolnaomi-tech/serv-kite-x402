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
export class PaymentBridge {
    kpass;
    constructor(opts = {}) {
        this.kpass = new KitePassport(opts);
    }
    async searchServices(query, asset, limit) {
        return this.kpass.searchServices(query, asset, limit);
    }
    async requestSession(p) {
        const res = await this.kpass.createSession(p);
        // Normalize the approval URL out of whatever shape the CLI returned.
        const approvalUrl = res.approvalUrl ??
            res.approval_url ??
            null;
        if (!approvalUrl) {
            throw new KpassError("session create returned no approvalUrl", JSON.stringify(res), "", 0);
        }
        return { approvalUrl, raw: res };
    }
    async paidCall(url, method = "GET") {
        return this.kpass.sessionExecute(url, method);
    }
    async activity(limit) {
        return this.kpass.recentActivity(limit);
    }
}
