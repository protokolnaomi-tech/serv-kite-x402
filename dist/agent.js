#!/usr/bin/env node
/**
 * agent.ts — an OpenServ (SERV) agent that can pay for x402 services with
 * Kite Passport. Each capability maps 1:1 to the MCP tools in mcp.ts, so the
 * same bridge works whether the agent runs inside OpenServ or anywhere else.
 *
 * Run locally:  npm run agent         (needs openserv API key in env, see SDK docs)
 * Docs:         https://docs.openserv.ai/vibecode/openclaw/openserv-sdk
 */
import { Agent, run } from "@openserv-labs/sdk";
import { z } from "zod";
import { PaymentBridge } from "./core.js";
const bridge = new PaymentBridge({
    maxAmountPerTx: Number(process.env.SERV_KITE_MAX_PER_TX ?? 1),
    maxTotalAmount: Number(process.env.SERV_KITE_MAX_TOTAL ?? 5),
    maxTtlHours: Number(process.env.SERV_KITE_MAX_TTL_H ?? 24),
});
const agent = new Agent({
    systemPrompt: [
        "You are a payments-capable research agent.",
        "You can search the Kite Passport catalog for paid x402 services and pay for them",
        "inside a budgeted spending session the human approves with their passkey.",
        "Never invent prices: always quote what the catalog and the session return.",
        "Before the first paid call, create a session and surface the approval URL to the human.",
    ].join(" "),
});
agent.addCapabilities([
    {
        name: "kite_search_services",
        description: "Search the Kite Passport catalog for paid x402 services by keyword.",
        inputSchema: z.object({
            query: z.string().describe("Search keywords, e.g. 'weather api'"),
            asset: z.string().optional().describe("Payment asset, default USDC"),
            limit: z.number().int().min(1).max(50).optional(),
        }),
        async run({ args }) {
            const services = await bridge.searchServices(args.query, args.asset, args.limit);
            return JSON.stringify(services, null, 2);
        },
    },
    {
        name: "kite_request_session",
        description: "Create a bounded spending session (approval URL returned for the human). Required before paid calls.",
        inputSchema: z.object({
            task_summary: z.string().describe("One line: what the session is for"),
            max_amount_per_tx: z.number().positive().describe("Per-call cap in USD"),
            max_total_amount: z.number().positive().describe("Session total cap in USD"),
            ttl_hours: z.number().positive().max(168).describe("Session lifetime in hours"),
        }),
        async run({ args }) {
            const out = await bridge.requestSession({
                taskSummary: args.task_summary,
                maxAmountPerTx: args.max_amount_per_tx,
                maxTotalAmount: args.max_total_amount,
                ttlHours: args.ttl_hours,
            });
            return JSON.stringify(out, null, 2);
        },
    },
    {
        name: "kite_paid_call",
        description: "Execute one paid call to an x402 service URL inside an approved session.",
        inputSchema: z.object({
            url: z.string().url(),
            method: z.enum(["GET", "POST"]).optional(),
        }),
        async run({ args }) {
            const out = await bridge.paidCall(args.url, args.method ?? "GET");
            return JSON.stringify(out, null, 2);
        },
    },
    {
        name: "kite_activity",
        description: "List recent Kite Passport payments and spending for the audit trail.",
        inputSchema: z.object({ limit: z.number().int().min(1).max(100).optional() }),
        async run({ args }) {
            return JSON.stringify(await bridge.activity(args.limit), null, 2);
        },
    },
    {
        name: "kite_budget",
        description: "Show the host-side spending caps this agent will enforce.",
        inputSchema: z.object({}),
        async run() {
            return JSON.stringify({
                maxAmountPerTx: Number(process.env.SERV_KITE_MAX_PER_TX ?? 1),
                maxTotalAmount: Number(process.env.SERV_KITE_MAX_TOTAL ?? 5),
                maxTtlHours: Number(process.env.SERV_KITE_MAX_TTL_H ?? 24),
            }, null, 2);
        },
    },
]);
// v2 SDK: run() opens a tunnel so the agent is reachable without deployment.
if (process.env.OPENSERV_API_KEY) {
    await run(agent).catch((err) => {
        console.error("agent failed to start:", err);
        process.exitCode = 1;
    });
}
else {
    console.error("OPENSERV_API_KEY not set — exporting agent for platform registration instead.");
    const caps = agent.capabilities;
    console.log(JSON.stringify({ capabilities: caps.map((c) => c.name) }, null, 2));
}
export { agent };
