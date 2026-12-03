import {
  applyAction,
  getGoalRow,
  getOpponent,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from './engine.ts';
import {
  GRID_SIZE,
  type AIDifficulty,
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
} from './types.ts';

function evaluateState(state: GameState, aiPlayer: Player): number {
  if (state.winner === aiPlayer) return 10000;
  const opp = getOpponent(aiPlayer);
  if (state.winner === opp) return -10000;

  const aiDist = shortestPathLength(state.pawns[aiPlayer], getGoalRow(aiPlayer), state.walls);
  const oppDist = shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls);
  const wallAdvantage = (state.wallsLeft[aiPlayer] - state.wallsLeft[opp]) * 0.45;

  // Favor shorter path for AI and longer path for opponent
  return (oppDist - aiDist) * 10 + wallAdvantage;
}

export function chooseAIMove(
  state: GameState,
  aiPlayer: Player = state.turn,
  difficulty: AIDifficulty = 'tactical',
): GameAction | null {
  if (state.winner || state.turn !== aiPlayer) return null;

  const pawnMoves = getValidPawnMoves(state, aiPlayer);
  if (pawnMoves.length === 0) return null;

  // Immediate winning move check
  const goalRow = getGoalRow(aiPlayer);
  const winningMove = pawnMoves.find((m) => m.r === goalRow);
  if (winningMove) {
    return { type: 'move', to: winningMove };
  }

  const opp = getOpponent(aiPlayer);
  const curAiDist = shortestPathLength(state.pawns[aiPlayer], goalRow, state.walls);
  const curOppDist = shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls);

  const candidates: { action: GameAction; score: number }[] = [];

  for (const to of pawnMoves) {
    const next = applyAction(state, { type: 'move', to });
    if (!next) continue;
    const score = evaluateState(next, aiPlayer) + (Math.random() - 0.5) * (difficulty === 'casual' ? 4 : 0.25);
    candidates.push({ action: { type: 'move', to }, score });
  }

  // Consider wall placements when tactical or when opponent is getting close
  const shouldConsiderWalls =
    state.wallsLeft[aiPlayer] > 0 &&
    (difficulty === 'tactical' || curOppDist <= 4) &&
    (curOppDist <= curAiDist + 1 || curOppDist <= 3);

  if (shouldConsiderWalls) {
    const oppPos = state.pawns[opp];
    const orientations: Orientation[] = ['h', 'v'];
    for (let r = 0; r < GRID_SIZE - 1; r++) {
      for (let c = 0; c < GRID_SIZE - 1; c++) {
        // Focus tactical wall search near opponent or existing walls to keep AI responsive (<15ms)
        const nearOpp = Math.abs(r - oppPos.r) <= 2 && Math.abs(c - oppPos.c) <= 2;
        const nearWall = state.walls.some(
          (w) => Math.abs(w.r - r) <= 1 && Math.abs(w.c - c) <= 1,
        );
        if (!nearOpp && !nearWall) continue;

        for (const orientation of orientations) {
          const wall = { r, c, orientation };
          if (!validateWallPlacement(state, wall, aiPlayer).valid) continue;
          const next = applyAction(state, { type: 'wall', wall });
          if (!next) continue;

          // 1-ply lookahead: assume opponent takes their best pawn move
          const oppMoves = getValidPawnMoves(next, opp);
          let worstScore = evaluateState(next, aiPlayer);
          for (const om of oppMoves) {
            const afterOpp = applyAction(next, { type: 'move', to: om });
            if (!afterOpp) continue;
            const s = evaluateState(afterOpp, aiPlayer);
            if (s < worstScore) worstScore = s;
          }

          // Only pick a wall if it noticeably hurts opponent without hurting AI proportionally
          const noise = (Math.random() - 0.5) * (difficulty === 'casual' ? 5 : 0.2);
          candidates.push({ action: { type: 'wall', wall }, score: worstScore + noise });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.action ?? { type: 'move', to: pawnMoves[0] };
}
