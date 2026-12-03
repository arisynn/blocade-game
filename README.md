# BLOCADE — 9×9 Tactical Wall Maze Duel

Web adaptation of the 9×9 strategic maze-building board game (**Quoridor / Blocade**), powered by React, TypeScript, Vite, and Supabase Realtime.

## Modes
- **Vs Bot AI** (`Casual` / `Tactical` shortest-path heuristic AI)
- **2P Local** (Pass & Play on one screen)
- **Online Multiplayer** (Create or join 6-character room codes synced via Supabase Database + Realtime, with Anonymous Auth & Row-Level Security)

## Environment Variables
Copy `.env.example` to `.env.local`:
```bash
VITE_SUPABASE_URL=https://subznresjngjzysicfiv.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

## Scripts
- `npm run dev` — Start local Vite dev server
- `npm test` — Run game engine & AI unit tests
- `npm run build` — Typecheck and build production bundle
