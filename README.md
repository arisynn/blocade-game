# BLOCADE — 9×9 Pastel Tactical Maze Duel

Cozy pastel web adaptation of the 9×9 strategic maze-building board game (**Quoridor / Blocade**), built with React, TypeScript, Vite, Framer Motion, and Supabase Realtime.

## Modes
- **Vs Bot** — Challenge BLOCADE's built-in bots: **Casual** (Easy), **Tactician** (Pro — fast Iterative Alpha-Beta), and **Grandmaster** (Master — deep Alpha-Beta + exact endgame solver).
- **AI Arena** — Watch any two built-in bots duel live in the browser (`Mint` vs `Coral`) with Smooth/Turbo speed and Pause/Resume controls.
- **2P Local** — Pass & Play on one screen.
- **Online** — Create or join 6-character room codes synced via Supabase Realtime.

## Environment Variables
Copy `.env.example` to `.env.local`:
```bash
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

## Scripts
- `npm run dev` — Start local Vite dev server
- `npm test` — Run game engine & bot unit tests
- `npm run build` — Typecheck and build production bundle
