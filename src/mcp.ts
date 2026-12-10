#!/usr/bin/env node
/**
 * mcp.ts — MCP stdio server exposing Kite Passport x402 payments as tools,
 * so ANY MCP-capable agent (OpenServ agent, Claude, Hermes, …) can pay for
 * services. Kite Passport docs: https://docs.gokite.ai/passport
 *
 * Tools:
 *   kite_search_services  — search the Kite catalog for paid services
 *   kite_request_session  — create a spending session (returns approval URL for the human)
 *   kite_paid_call        — make one paid call inside an approved session
 *   kite_activity         — recent payments / spending
 *
 * Env:
 *   SERV_KITE_MAX_PER_TX   default 1
 *   SERV_KITE_MAX_TOTAL    default 5
 *   SERV_KITE_MAX_TTL_H    default 24
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { PaymentBridge } from "./core.js";

const bridge = new PaymentBridge({
  maxAmountPerTx: Number(process.env.SERV_KITE_MAX_PER_TX ?? 1),
  maxTotalAmount: Number(process.env.SERV_KITE_MAX_TOTAL ?? 5),
  maxTtlHours: Number(process.env.SERV_KITE_MAX_TTL_H ?? 24),
});

const server = new McpServer(
  { name: "serv-kite-x402", version: "0.1.0" },
  { instructions: "Pay for x402 services with Kite Passport. Always request a session before the first paid call and surface the approval URL to the human." },
);

server.tool(
  "kite_search_services",
  "Search the Kite Passport catalog for paid x402 services by keyword.",
  {
    query: z.string().min(1).describe("What the agent is looking for, e.g. 'weather'"),
    asset: z.string().default("USDC"),
    limit: z.number().int().min(1).max(50).default(10),
  },
  async ({ query, asset, limit }) => ({
    content: [{ type: "text", text: JSON.stringify(await bridge.searchServices(query, asset, limit), null, 2) }],
  }),
);

server.tool(
  "kite_request_session",
  "Create a bounded spending session. Returns an approval URL — the human must approve it with their passkey before any money moves.",
  {
    task_summary: z.string().min(1).max(200),
    max_amount_per_tx: z.number().positive(),
    max_total_amount: z.number().positive(),
    ttl_hours: z.number().positive().max(168),
  },
  async (p) => {
    const { approvalUrl, raw } = await bridge.requestSession({
      taskSummary: p.task_summary,
      maxAmountPerTx: p.max_amount_per_tx,
      maxTotalAmount: p.max_total_amount,
      ttlHours: p.ttl_hours,
    });
    return { content: [{ type: "text", text: JSON.stringify({ approvalUrl, raw }, null, 2) }] };
  },
);

server.tool(
  "kite_paid_call",
  "Execute one paid call to an x402 service URL inside an approved session.",
  {
    url: z.string().url(),
    method: z.enum(["GET", "POST"]).default("GET"),
  },
  async ({ url, method }) => ({
    content: [{ type: "text", text: JSON.stringify(await bridge.paidCall(url, method), null, 2) }],
  }),
);

server.tool(
  "kite_activity",
  "List recent Kite Passport payments and spending.",
  { limit: z.number().int().min(1).max(100).default(20) },
  async ({ limit }) => ({
    content: [{ type: "text", text: JSON.stringify(await bridge.activity(limit), null, 2) }],
  }),
);

await server.connect(new StdioServerTransport());
