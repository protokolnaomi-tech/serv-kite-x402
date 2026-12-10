/**
 * graph.ts — a runnable SERV Graph: an explicit, inspectable reasoning graph
 * (SERV v3 style) that plans a paid research call, scouts the Kite catalog,
 * gates the budget behind human passkey approval, and executes the paid call.
 *
 * Every node records its inputs/outputs into a trace — the trace file is the
 * evidence artifact for the SERV Graph deliverable (replaces a UI screenshot
 * when the no-code platform UI is unavailable).
 *
 * Run:
 *   SERV_API_KEY=serv_... npm run graph:demo
 */
import fs from "node:fs";
import { PaymentBridge } from "../../src/core.js";

const SERV_BASE = process.env.SERV_BASE_URL ?? "https://inference-api.openserv.ai/v1";
const MODEL = process.env.SERV_MODEL ?? "claude-haiku-4.5";

export type Trace = Array<{ node: string; input: unknown; output: unknown; at: string }>;

export class Graph {
  readonly trace: Trace = [];
  node(name: string, input: unknown, output: unknown) {
    this.trace.push({ node: name, input, output, at: new Date().toISOString() });
    console.error(`[graph] ${name} -> ${JSON.stringify(output).slice(0, 200)}`);
  }
  save(path: string) {
    fs.writeFileSync(path, JSON.stringify(this.trace, null, 2));
    console.error(`[graph] trace saved: ${path} (${this.trace.length} nodes)`);
  }
}

export async function serv(
  apiKey: string,
  system: string,
  user: string,
): Promise<string> {
  const res = await fetch(`${SERV_BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: Number(process.env.SERV_MAX_TOKENS ?? 300),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`SERV API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

export interface Plan {
  query: string;
  maxPerTx: number;
  maxTotal: number;
  ttlHours: number;
}

/** Node 1 — Planner: goal in, bounded plan out. JSON enforced by retry. */
export async function planNode(apiKey: string, graph: Graph, goal: string): Promise<Plan> {
  const system =
    "You turn research goals into bounded payment plans. Reply with ONLY compact JSON: " +
    '{"query": string (catalog search keywords, max 4 words), "maxPerTx": number (USD, <=1), ' +
    '"maxTotal": number (USD, <=5), "ttlHours": number (<=24)}. Never exceed the caps.';
  let raw = "";
  let plan: Plan | null = null;
  for (let attempt = 0; attempt < 3 && !plan; attempt++) {
    raw = await serv(apiKey, system, goal);
    try {
      const p = JSON.parse(raw.replace(/```json|```/g, "").trim()) as Plan;
      // Hard caps re-checked in code — model output can never raise them.
      plan = {
        query: String(p.query ?? "").slice(0, 60),
        maxPerTx: Math.min(Number(p.maxPerTx) || 1, Number(process.env.SERV_KITE_MAX_PER_TX ?? 1)),
        maxTotal: Math.min(Number(p.maxTotal) || 5, Number(process.env.SERV_KITE_MAX_TOTAL ?? 5)),
        ttlHours: Math.min(Number(p.ttlHours) || 24, Number(process.env.SERV_KITE_MAX_TTL_H ?? 24)),
      };
    } catch {
      plan = null;
    }
  }
  if (!plan) throw new Error(`planner produced non-JSON output 3x: ${raw}`);
  graph.node("plan", { goal }, plan);
  return plan;
}

/** Node 2 — Catalog scout: query in, chosen service out. */
export async function scoutNode(bridge: PaymentBridge, graph: Graph, plan: Plan) {
  const services = await bridge.searchServices(plan.query);
  const pick = Array.isArray(services) ? services[0] : undefined;
  graph.node("scout", { query: plan.query, candidates: services }, { picked: pick ?? null });
  if (!pick) throw new Error(`no service matched "${plan.query}" in the Kite catalog`);
  return pick;
}

/** Node 3 — Budget gate: plan in, approval URL out (human pauses here). */
export async function budgetGateNode(bridge: PaymentBridge, graph: Graph, plan: Plan, taskSummary: string) {
  const { approvalUrl, raw } = await bridge.requestSession({
    taskSummary,
    maxAmountPerTx: plan.maxPerTx,
    maxTotalAmount: plan.maxTotal,
    ttlHours: plan.ttlHours,
  });
  graph.node("budget_gate", { plan, taskSummary }, { approvalUrl, raw });
  return approvalUrl;
}

/** Node 4 — Paid executor: approved session + URL in, response + audit out. */
export async function executorNode(bridge: PaymentBridge, graph: Graph, url: string, method = "GET") {
  const response = await bridge.paidCall(url, method);
  const activity = await bridge.activity(5);
  graph.node("execute", { url, method }, { response, activity });
  return { response, activity };
}
