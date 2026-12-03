import {
  applyAction,
  getGoalDistances,
  getLegalWallMoves,
  getOpponent,
  getValidPawnMoves,
  pathDistance,
  type GoalDistances,
  type WallDistanceCache,
} from '../engine.js';
import type { GameAction, GameState, Player } from '../types.js';
import { solvePawnRace } from './codexEndgame.js';

const WIN_SCORE = 10000;

interface SearchNode {
  state: GameState;
  paths: GoalDistances;
  score: number;
  children?: Candidate[];
}

interface Candidate extends SearchNode {
  action: GameAction;
  rootBias: number;
}

interface SearchContext {
  player: Player;
  wallAggression: number;
  deadline: number;
  wallDistances: WallDistanceCache;
}

function wallValue(count: number): number {
  return 9 * count + 21 * (1 - 0.67 ** count);
}

function scorePosition(state: GameState, paths: GoalDistances, context: SearchContext): number {
  const me = context.player;
  const opp = getOpponent(me);
  if (state.winner) return state.winner === me ? WIN_SCORE : -WIN_SCORE;

  let myDistance = pathDistance(paths[me], state.pawns[me]);
  let opponentDistance = pathDistance(paths[opp], state.pawns[opp]);
  const pawnsTouch =
    Math.abs(state.pawns[me].r - state.pawns[opp].r) +
    Math.abs(state.pawns[me].c - state.pawns[opp].c) === 1;

  if (pawnsTouch) {
    const myMoves = getValidPawnMoves(state, me);
    const opponentMoves = getValidPawnMoves(state, opp);
    // Replace the first orthogonal step with a legal jump or detour around the other pawn.
    myDistance = Math.min(myDistance + 2, ...myMoves.map((pos) => 1 + pathDistance(paths[me], pos)));
    opponentDistance = Math.min(
      opponentDistance + 2,
      ...opponentMoves.map((pos) => 1 + pathDistance(paths[opp], pos)),
    );
  }
  if (state.turn === me && myDistance === 1) return WIN_SCORE;
  if (state.turn === opp && opponentDistance === 1) return -WIN_SCORE;

  const reserveWeight = 1 + (context.wallAggression - 1) * 0.45;
  const wallAdvantage = wallValue(state.wallsLeft[me]) / reserveWeight - wallValue(state.wallsLeft[opp]);
  const turnAdvantage = state.turn === me ? 4 : -4;
  return 10 * (opponentDistance - myDistance) + wallAdvantage + turnAdvantage;
}

function listCandidates(
  node: SearchNode,
  context: SearchContext,
  wallLimit: number,
  recentPositions: readonly string[] = [],
): Candidate[] {
  const { state, paths } = node;
  const sign = state.turn === context.player ? 1 : -1;
  const moves: Candidate[] = [];
  for (const to of getValidPawnMoves(state)) {
    const action = { type: 'move', to } as const;
    const next = applyAction(state, action);
    if (!next) continue;
    const repeats = recentPositions.filter((pos) => pos === `${to.r},${to.c}`).length;
    const rootBias = 0.25 - repeats * (8 + 4 * repeats);
    const candidate = { action, state: next, paths, score: scorePosition(next, paths, context), rootBias };
    if (next.winner) return [candidate];
    moves.push(candidate);
  }

  const walls: Candidate[] = [];
  const opponent = state.pawns[getOpponent(state.turn)];
  for (const next of getLegalWallMoves(state, context.wallDistances)) {
    const { r, c } = next.action.wall;
    const proximity = Math.abs(r - opponent.r) + Math.abs(c - opponent.c);
    walls.push({ ...next, score: scorePosition(next.state, next.paths, context), rootBias: -0.015 * proximity });
  }
  walls.sort((a, b) => sign * (b.score - a.score) + b.rootBias - a.rootBias);
  moves.push(...walls.slice(0, wallLimit));
  return moves.sort((a, b) => sign * (b.score - a.score) + b.rootBias - a.rootBias);
}

function search(
  node: SearchNode,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  context: SearchContext,
): number | undefined {
  if (Math.abs(node.score) === WIN_SCORE) {
    const winIn = ply + (node.state.winner ? 0 : 1);
    return Math.sign(node.score) * (WIN_SCORE - winIn);
  }
  if (depth === 0) return node.score;
  if (performance.now() >= context.deadline) return undefined;

  const isMax = node.state.turn === context.player;
  let value = isMax ? -Infinity : Infinity;
  node.children ??= listCandidates(node, context, 9);
  if (node.children.length === 0) return node.score;
  for (const child of node.children) {
    const reply = search(child, depth - 1, ply + 1, alpha, beta, context);
    if (reply === undefined) return undefined;
    if (isMax) {
      value = Math.max(value, reply);
      alpha = Math.max(alpha, value);
    } else {
      value = Math.min(value, reply);
      beta = Math.min(beta, value);
    }
    if (alpha >= beta) break;
  }
  return value;
}

export function chooseSearchedAction(
  state: GameState,
  player: Player,
  wallAggression: number,
  recentPositions: readonly string[],
  budgetMs: number,
): GameAction {
  const context: SearchContext = {
    player,
    wallAggression,
    deadline: performance.now() + budgetMs,
    wallDistances: new WeakMap(),
  };
  const paths = getGoalDistances(state.walls);
  if (state.wallsLeft[getOpponent(player)] === 0) {
    const race = solvePawnRace(state, paths, recentPositions);
    if (race && (race.forcedWin || state.wallsLeft[player] === 0)) return race.action;
  }
  const root = { state, paths, score: scorePosition(state, paths, context) };
  const candidates = listCandidates(root, context, 26, recentPositions);
  if (candidates.length === 0) throw new Error('The agent needs an active turn with a legal action.');
  let best = candidates[0];
  if (best.state.winner || candidates.length === 1) return best.action;

  // Keep the result of the last fully searched depth if the time budget runs out.
  for (let depth = 2; depth <= 4; depth++) {
    let bestAtDepth = best;
    let bestScore = -Infinity;
    const ordered = [best, ...candidates.filter((candidate) => candidate !== best)];
    for (const candidate of ordered) {
      const alpha = Math.min(bestScore, bestScore - candidate.rootBias);
      const score = search(candidate, depth - 1, 1, alpha, Infinity, context);
      if (score === undefined) return best.action;
      const rankedScore = score + (Math.abs(score) < WIN_SCORE - 100 ? candidate.rootBias : 0);
      if (rankedScore > bestScore) {
        bestScore = rankedScore;
        bestAtDepth = candidate;
      }
    }
    best = bestAtDepth;
    if (Math.abs(bestScore) >= WIN_SCORE - 100) break;
  }
  return best.action;
}
