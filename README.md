# serv-kite-x402

**Give your OpenServ (SERV) agent a wallet.** This bridge lets any OpenServ agent —
or any MCP-capable agent — pay for x402 services through **Kite Passport**, with
human-approved, hard-capped budgets.

Built for the **Kite × SERV Builder Rewards** program (December 2026 – February 2027).
It integrates **SERV** (OpenServ agent infrastructure + SERV Reasoning) and **Kite**
(Agent Passport + x402 payments) end to end.

## What it does

```
OpenServ agent (SERV)  ──▶  serv-kite-x402 bridge  ──▶  Kite Passport (kpass/ksearch)
        │                            │                          │
   decides & plans        budget caps + audit trail       x402 payment → service
```

Two entry points over one shared core (`src/core.ts`):

1. **OpenServ agent capability** (`src/agent.ts`) — drop-in capabilities for an
   `@openserv-labs/sdk` agent: search the Kite catalog, request a bounded spending
   session, make paid calls, and produce an audit trail.
2. **MCP server** (`src/mcp.ts`) — the same four tools exposed over MCP stdio, so
   Claude, Hermes, or any MCP client gets Kite payments with one config block.

## Why it's safe by default

- **Human approval is mandatory**: `kite_request_session` returns an approval URL;
  nothing moves until the human approves it with their passkey (Kite Passport flow).
- **Host-side hard caps**: per-tx, per-session-total, and TTL caps are enforced in
  code *before* the CLI is ever invoked (see `SERV_KITE_MAX_*` env vars).
- **No shell injection**: every CLI call passes arguments as argv elements, never
  through a shell.
- **Audit trail**: `kite_activity` returns recent payments for the task log.

## Quick start

```bash
npm install && npm run build

# 1) Install the Kite Passport CLI: https://docs.gokite.ai/passport/install
# 2) Run the MCP server (point your agent at it):
node dist/mcp.js

# 3) Or run the OpenServ agent:
OPENSERV_API_KEY=... npm run agent
```

MCP config example:

```json
{
  "mcpServers": {
    "serv-kite-x402": {
      "command": "node",
      "args": ["/path/to/serv-kite-x402/dist/mcp.js"],
      "env": { "SERV_KITE_MAX_TOTAL": "5" }
    }
  }
}
```

## Tools / capabilities

| Name | What it does |
|------|--------------|
| `kite_search_services` | Search the Kite Passport catalog for paid x402 services |
| `kite_request_session` | Create a bounded spending session → returns the passkey approval URL |
| `kite_paid_call` | Execute one paid call to an x402 service inside an approved session |
| `kite_activity` | Recent payments and session spending (audit trail) |
| `kite_budget` (agent only) | Show the host-side caps this agent enforces |

## SERV Graph

The accompanying OpenServ workflow is a four-node SERV Graph:

1. **Planner** (SERV Reasoning) — turns the user's research goal into a service query
2. **Catalog scout** — `kite_search_services`, picks the cheapest matching service
3. **Budget gate** — `kite_request_session`, pauses for the human's passkey approval
4. **Paid executor** — `kite_paid_call`, then `kite_activity` writes the audit line

Screenshot: `docs/serv-graph.png` (see `docs/serv-graph.md` for the node-by-node setup).

## Development

```bash
npm test      # vitest: caps enforcement, argv safety, JSON contract
npm run build # tsc -> dist/
```

## License

MIT
