# BLOCADE — 9×9 Tactical Wall Maze Duel

Web adaptation of the 9×9 strategic maze-building board game (**Quoridor / Blocade**), powered by React, TypeScript, Vite, Framer Motion, and Supabase Realtime.

## Modes
- **Vs Agent** — Play against built-in AI agents (`Antigravity` tactical Alpha-Beta master or `Casual Bot`).
- **AI Arena** — Pit any two built-in agents against each other live in the browser (`Green` vs `Red`).
- **2P Local** — Pass & Play on one screen.
- **Online** — Create or join 6-character room codes synced via Supabase Realtime.

## Adding a Custom Agent (for AI Developers / Codex)
1. Implement `BlocadeAgent` from `src/game/agents/types.ts` in a new file such as `src/game/agents/codexAgent.ts`.
2. Register your agent in `src/game/agents/registry.ts` (`BUILT_IN_AGENTS`).
3. Run `npm test` and `npm run build` — your agent automatically appears in **Vs Agent** and **AI Arena**!

## Environment Variables
Copy `.env.example` to `.env.local`:
```bash
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

## Scripts
- `npm run dev` — Start local Vite dev server
- `npm test` — Run game engine & agent unit tests
- `npm run build` — Typecheck and build production bundle
