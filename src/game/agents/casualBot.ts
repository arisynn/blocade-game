import {
  applyAction,
  getGoalRow,
  getOpponent,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from '../engine.js';
import { GRID_SIZE, type GameAction, type GameState, type Orientation, type Player } from '../types.js';
import type { AgentContext, AgentMoveResult, BlocadeAgent } from './types.js';

export const casualBot: BlocadeAgent = {
  id: 'casual',
  name: 'Casual Bot',
  tagline: 'Friendly warm-up opponent',
  author: 'Built-in',

  chooseMove(state: GameState, player: Player, _ctx: AgentContext): AgentMoveResult {
    const start = performance.now();
    const pawnMoves = getValidPawnMoves(state, player);
    const myGoal = getGoalRow(player);
    const opp = getOpponent(player);
    const oppGoal = getGoalRow(opp);

    const winMove = pawnMoves.find((m) => m.r === myGoal);
    if (winMove) {
      return {
        action: { type: 'move', to: winMove },
        thinkMs: 1,
        note: 'Winning move',
      };
    }

    const oppDist = shortestPathLength(state.pawns[opp], oppGoal, state.walls);
    const candidates: { action: GameAction; score: number }[] = [];

    for (const to of pawnMoves) {
      const d = shortestPathLength(to, myGoal, state.walls);
      candidates.push({
        action: { type: 'move', to },
        score: (oppDist - d) * 10 + (Math.random() - 0.5) * 3.5,
      });
    }

    if (state.wallsLeft[player] > 0 && oppDist <= 4) {
      const oppPos = state.pawns[opp];
      const orientations: Orientation[] = ['h', 'v'];
      for (let r = Math.max(0, oppPos.r - 1); r <= Math.min(GRID_SIZE - 2, oppPos.r + 1); r++) {
        for (let c = Math.max(0, oppPos.c - 1); c <= Math.min(GRID_SIZE - 2, oppPos.c + 1); c++) {
          for (const orientation of orientations) {
            const wall = { r, c, orientation };
            if (!validateWallPlacement(state, wall, player).valid) continue;
            const next = applyAction(state, { type: 'wall', wall });
            if (!next) continue;
            const nextOpp = shortestPathLength(next.pawns[opp], oppGoal, next.walls);
            const nextMe = shortestPathLength(next.pawns[player], myGoal, next.walls);
            candidates.push({
              action: { type: 'wall', wall },
              score: (nextOpp - nextMe) * 9 + (Math.random() - 0.5) * 4,
            });
          }
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0]?.action ?? { type: 'move', to: pawnMoves[0] };
    const thinkMs = Math.max(1, Math.round(performance.now() - start));
    return { action: chosen, thinkMs, note: `Casual move · ${thinkMs}ms` };
  },
};
