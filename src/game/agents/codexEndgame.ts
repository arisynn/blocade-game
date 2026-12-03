import { applyAction, getGoalRow, getValidPawnMoves, pathDistance, type GoalDistances } from '../engine.js';
import { GRID_SIZE, type GameAction, type GameState } from '../types.js';

const CELLS = GRID_SIZE * GRID_SIZE;
const STATE_COUNT = CELLS * CELLS * 2;

type PawnMove = Extract<GameAction, { type: 'move' }>;

interface PositionNode {
  state: GameState;
  parents: number[];
  moves: { action: PawnMove; nextId: number }[];
}

function positionId({ pawns, turn }: GameState): number {
  const green = pawns.green.r * GRID_SIZE + pawns.green.c;
  const red = pawns.red.r * GRID_SIZE + pawns.red.c;
  return (green * CELLS + red) * 2 + (turn === 'green' ? 0 : 1);
}

/** Solve the race assuming neither player changes the maze again. */
export function solvePawnRace(
  state: GameState,
  paths: GoalDistances,
  recentPositions: readonly string[],
): { action: PawnMove; forcedWin: boolean } | undefined {
  const rootId = positionId(state);
  const nodes: (PositionNode | undefined)[] = [];
  nodes[rootId] = { state, parents: [], moves: [] };
  const reachable = [rootId];
  const solved: number[] = [];
  const outcomes = new Int8Array(STATE_COUNT);
  const distance = new Uint16Array(STATE_COUNT);
  const unansweredMoves = new Uint8Array(STATE_COUNT);

  for (const id of reachable) {
    const node = nodes[id]!;
    const pawnMoves = getValidPawnMoves(node.state);
    const goalRow = getGoalRow(node.state.turn);
    const goal = pawnMoves.find((to) => to.r === goalRow);
    if (goal) {
      if (id === rootId) return { action: { type: 'move', to: goal }, forcedWin: true };
      outcomes[id] = 1;
      distance[id] = 1;
      solved.push(id);
      continue;
    }

    for (const to of pawnMoves) {
      const action = { type: 'move', to } as const;
      const next = applyAction(node.state, action)!;
      const nextId = positionId(next);
      if (!nodes[nextId]) {
        nodes[nextId] = { state: next, parents: [], moves: [] };
        reachable.push(nextId);
      }
      nodes[nextId]!.parents.push(id);
      node.moves.push({ action, nextId });
    }
    unansweredMoves[id] = node.moves.length;
  }

  // Working backwards, a loss for the next player proves a win. A loss is proven
  // once all available replies lead to wins for the next player.
  for (const id of solved) {
    for (const parentId of nodes[id]!.parents) {
      if (outcomes[parentId] !== 0) continue;
      if (outcomes[id] < 0) {
        outcomes[parentId] = 1;
      } else {
        unansweredMoves[parentId]--;
        if (unansweredMoves[parentId] > 0) continue;
        outcomes[parentId] = -1;
      }
      distance[parentId] = distance[id] + 1;
      solved.push(parentId);
    }
  }

  let best: PawnMove | undefined;
  let bestScore = -Infinity;
  for (const { action, nextId } of nodes[rootId]!.moves) {
    if (outcomes[nextId] !== -outcomes[rootId]) continue;
    const { r, c } = action.to;
    const repeats = recentPositions.filter((position) => position === `${r},${c}`).length;
    const routeScore = -pathDistance(paths[state.turn], action.to) - repeats * 3;
    // Among forced wins, finish as early as possible. In a forced loss, make the
    // other player find the longest winning line.
    const score = outcomes[rootId] === 0 ? routeScore : outcomes[nextId] * distance[nextId];
    if (score > bestScore) {
      best = action;
      bestScore = score;
    }
  }
  return best && { action: best, forcedWin: outcomes[rootId] === 1 };
}
