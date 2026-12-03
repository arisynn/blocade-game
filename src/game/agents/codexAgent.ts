import { applyAction, getGoalRow, getOpponent, shortestPathLength } from '../engine.js';
import { WALLS_PER_PLAYER, type GameState, type Player } from '../types.js';
import { chooseSearchedAction } from './codexSearch.js';
import type { AgentContext, AgentMoveResult, BlocadeAgent } from './types.js';

export const codexAgent: BlocadeAgent = {
  id: 'grandmaster',
  name: 'Grandmaster',
  tagline: 'Deep search & exact endgame solver',
  author: 'Master',

  chooseMove(state: GameState, player: Player, ctx: AgentContext): AgentMoveResult {
    const start = performance.now();
    const opp = getOpponent(player);
    const goalRow = getGoalRow(player);
    const curMyDist = shortestPathLength(state.pawns[player], goalRow, state.walls);
    const curOppDist = shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls);

    // Reconstruct Codex adaptive wallAggression cleanly from board state
    const oppWallsUsed = WALLS_PER_PLAYER - state.wallsLeft[opp];
    let wallAggression = 1.0;
    if (oppWallsUsed >= 3) {
      wallAggression = Math.min(1.45, 1.0 + (oppWallsUsed - 2) * 0.08);
    } else if (curOppDist <= 4) {
      wallAggression = 1.12;
    }

    const recentKeys = ctx.recentPositions.slice(-8).map((p) => `${p.r},${p.c}`);
    const action = chooseSearchedAction(state, player, wallAggression, recentKeys, 140);

    const nextState = applyAction(state, action) ?? state;
    const nextMyDist = shortestPathLength(nextState.pawns[player], goalRow, nextState.walls);
    const nextOppDist = shortestPathLength(nextState.pawns[opp], getGoalRow(opp), nextState.walls);
    const thinkMs = Math.max(1, Math.round(performance.now() - start));

    let note: string;
    if (nextState.winner === player) {
      note = 'Goal open — sealing the win!';
    } else if (action.type === 'wall') {
      const gain = nextOppDist - curOppDist;
      note =
        gain >= 2
          ? `Cut route (+${gain} steps) · ${thinkMs}ms`
          : `Maze tightening · ${thinkMs}ms`;
    } else if (nextMyDist <= 2) {
      note = `Endgame sprint (${nextMyDist} left) · ${thinkMs}ms`;
    } else if (nextMyDist < curMyDist) {
      note = `Advancing (${nextMyDist} vs ${nextOppDist}) · ${thinkMs}ms`;
    } else {
      note = `Repositioning · ${thinkMs}ms`;
    }

    return { action, thinkMs, note };
  },
};
