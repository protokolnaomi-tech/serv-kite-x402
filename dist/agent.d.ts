#!/usr/bin/env node
/**
 * agent.ts — an OpenServ (SERV) agent that can pay for x402 services with
 * Kite Passport. Each capability maps 1:1 to the MCP tools in mcp.ts, so the
 * same bridge works whether the agent runs inside OpenServ or anywhere else.
 *
 * Run locally:  npm run agent         (needs openserv API key in env, see SDK docs)
 * Docs:         https://docs.openserv.ai/vibecode/openclaw/openserv-sdk
 */
import { Agent } from "@openserv-labs/sdk";
declare const agent: Agent<string>;
export { agent };
