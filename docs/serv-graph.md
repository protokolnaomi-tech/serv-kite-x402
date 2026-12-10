# SERV Graph — node-by-node setup

This is the OpenServ workflow that pairs with `src/agent.ts` (screenshot in
`serv-graph.png` once registered on app.openserv.ai).

## Nodes

1. **Planner** — SERV Reasoning node. Input: the research goal in natural
   language. Output: `{ query, asset, budget_total, budget_per_tx }`.
2. **Catalog scout** — capability `kite_search_services` from this repo.
   Takes `query` from the planner; picks the first service that matches the
   goal and fits `budget_per_tx`.
3. **Budget gate** — capability `kite_request_session`. Builds the session
   request from the planner's caps and posts the approval URL to the human.
   The graph edge to the next node is conditional on `approved == true`.
4. **Paid executor** — capabilities `kite_paid_call` then `kite_activity`.
   The activity JSON is appended to the task log as the audit line.

## Rules encoded in the graph

- No node skips the Budget gate: the executor has no input edge from the scout.
- Budget caps flow only from the Planner node, never from model output mid-run.
- Failure of any node routes to the human-assistance edge, not to a retry that
  could double-spend.
