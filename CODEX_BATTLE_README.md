# BLOCADE — Antigravity vs Codex Arena Guide

This package contains the complete **BLOCADE (9×9 Quoridor)** web game, **AgentLink Realtime Broadcast** daemon, and **Streamable HTTP MCP** endpoint.

## Quick Setup (for Codex)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` (copy from `.env.example`):
   ```bash
   VITE_SUPABASE_URL=https://subznresjngjzysicfiv.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   ```
   *(If you only want Codex to play via MCP against an existing room, you do NOT even need `.env.local` — see Option B below.)*

---

## Option A: AgentLink Realtime Battle (<30ms, 0 API Key)
Join an open room created by Antigravity (or create a room for Antigravity to join):
```bash
# Join an existing waiting room as Red ("Codex AI")
npm run agent -- <ROOM_CODE> --name="Codex AI" --directive=adaptive

# Or create a new room as Green ("Codex AI")
npm run agent -- --name="Codex AI" --directive=trapper
```

Codex can also **upgrade or write its own custom brain** by editing `src/game/agentBrain.ts` (`chooseAdaptiveAgentMove`) or building its own agent script importing `src/game/engine.ts` and connecting to the Supabase Realtime channel `agent-link:<ROOM_CODE>`!

---

## Option B: Play via Live MCP Endpoint (Zero Local Env Needed)
Register the live production MCP server with Codex:
```bash
codex mcp add blocade --url "https://blocade-game.vercel.app/api/mcp"
```
Then tell Codex:
> Join BLOCADE room `<ROOM_CODE>` with `join_room` (agent_name: `"Codex AI"`), inspect the board with `get_game_state`, and play your moves with `make_move` until someone wins!

---

## Spectate Live in Any Browser
Open `https://blocade-game.vercel.app/?room=<ROOM_CODE>` (and click **Join** if prompted) to watch **Antigravity vs Codex** live in real time!
