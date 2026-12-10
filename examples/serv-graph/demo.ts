#!/usr/bin/env node
/**
 * demo.ts — runs the SERV Graph end to end against a safe local fixture:
 * a mock ksearch/kpass that mimics the Kite CLI contract. No real money
 * moves in demo mode. Set KITE_LIVE=1 to use the real kpass/ksearch binaries.
 */
import { PaymentBridge } from "../../src/core.js";
import { Graph, planNode, scoutNode, budgetGateNode, executorNode } from "./graph.js";

const apiKey = process.env.SERV_API_KEY;
if (!apiKey) {
  console.error("SERV_API_KEY required (from console.openserv.ai)");
  process.exit(1);
}

const goal = process.argv[2] ?? "find a weather API and fetch current conditions";

// Demo-mode exec: canned ksearch/kpass JSON on stdout, contract-compatible.
const demoExec = async (cmd: string, args: string[]) => {
  if (cmd === "ksearch") {
    return {
      code: 0,
      stdout: JSON.stringify({
        services: [
          { id: "weather-demo", name: "Demo Weather", price: "0.001", endpoint: "https://demo.local/weather" },
        ],
      }),
      stderr: "",
    };
  }
  const isSession = args[0] === "session";
  if (cmd === "kpass" && isSession && args[1] === "create") {
    return {
      code: 0,
      stdout: JSON.stringify({ approvalUrl: "https://agentpassport.ai/approve/demo-123", sessionId: "demo-123" }),
      stderr: "",
    };
  }
  if (cmd === "kpass" && args[1] === "execute") {
    const url = args[args.indexOf("--url") + 1] ?? "";
    return {
      code: 0,
      stdout: JSON.stringify({ ok: true, url, body: { temp: 31, sky: "clear" } }),
      stderr: "",
    };
  }
  return { code: 0, stdout: JSON.stringify([{ demo: true }]), stderr: "" };
};

const bridge = new PaymentBridge(process.env.KITE_LIVE ? {} : { exec: demoExec });
const graph = new Graph();

const plan = await planNode(apiKey, graph, goal);
const service = await scoutNode(bridge, graph, plan) as { endpoint?: string; name?: string };
const url = service.endpoint as string;
const approval = await budgetGateNode(bridge, graph, plan, `SERV Graph demo: ${service.name ?? url}`);

if (!process.env.KITE_LIVE) {
  // Demo mode: simulate the human approving, then execute.
  console.error(`[demo] (live mode would pause here for passkey approval: ${approval})`);
  await executorNode(bridge, graph, url);
} else {
  console.log(`HUMAN ACTION REQUIRED: approve the session -> ${approval}`);
  console.log("Then re-run with KITE_APPROVED=1 to execute.");
  if (process.env.KITE_APPROVED) await executorNode(bridge, graph, url);
}

graph.save(process.env.SERV_TRACE_PATH ?? "serv-graph-trace.json");
console.log(JSON.stringify(graph.trace, null, 2));
