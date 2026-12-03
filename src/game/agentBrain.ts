import {
  applyAction,
  getGoalRow,
  getOpponent,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from './engine.js';
import {
  GRID_SIZE,
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
  type Position,
} from './types.js';

export type AgentDirective = 'adaptive' | 'rusher' | 'trapper';

export interface AgentProfile {
  directive: AgentDirective;
  wallAggression: number; // 0.6 (rush) .. 1.5 (heavy trapper)
  humanWallCount: number;
  lastHumanDist: number;
  recentAgentKeys: string[];
}

export interface AgentDecision {
  action: GameAction;
  thinkMs: number;
  speculativeHit: boolean;
  thought: string;
  myDist: number;
  oppDist: number;
}

export function createAgentProfile(directive: AgentDirective = 'adaptive'): AgentProfile {
  return {
    directive,
    wallAggression: directive === 'trapper' ? 1.4 : directive === 'rusher' ? 0.65 : 1.0,
    humanWallCount: 0,
    lastHumanDist: 8,
    recentAgentKeys: [],
  };
}

export function updateAgentProfile(
  profile: AgentProfile,
  state: GameState,
  humanPlayer: Player,
  lastHumanActionType?: 'move' | 'wall',
): AgentProfile {
  const humanDist = shortestPathLength(
    state.pawns[humanPlayer],
    getGoalRow(humanPlayer),
    state.walls,
  );
  let wallAggression = profile.wallAggression;
  let humanWallCount = profile.humanWallCount;

  if (lastHumanActionType === 'wall') {
    humanWallCount += 1;
  }

  if (profile.directive === 'adaptive') {
    // If human builds lots of walls, counter-trap; if human races fast, tighten wall defense
    if (humanWallCount >= 3) {
      wallAggression = Math.min(1.45, wallAggression + 0.08);
    } else if (humanDist <= 4) {
      wallAggression = Math.min(1.35, wallAggression + 0.12);
    }
  } else if (profile.directive === 'rusher') {
    wallAggression = 0.65;
  } else {
    wallAggression = 1.4;
  }

  return {
    ...profile,
    wallAggression,
    humanWallCount,
    lastHumanDist: humanDist,
  };
}

export function recordAgentPosition(profile: AgentProfile, pos: Position): AgentProfile {
  const key = `${pos.r},${pos.c}`;
  const next = [...profile.recentAgentKeys, key].slice(-6);
  return { ...profile, recentAgentKeys: next };
}

function evaluateBoard(state: GameState, agentPlayer: Player, profile: AgentProfile): number {
  if (state.winner === agentPlayer) return 100000;
  const opp = getOpponent(agentPlayer);
  if (state.winner === opp) return -100000;

  const myGoal = getGoalRow(agentPlayer);
  const myDist = shortestPathLength(state.pawns[agentPlayer], myGoal, state.walls);
  const oppDist = shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls);

  const wallDiff = (state.wallsLeft[agentPlayer] - state.wallsLeft[opp]) * (0.55 / profile.wallAggression);
  const tempoBonus = state.turn === opp ? 0 : 0.4;
  // Tie-break slightly toward goal row so agent doesn't stall sideways
  const rowProgress = (GRID_SIZE - 1 - Math.abs(state.pawns[agentPlayer].r - myGoal)) * 0.15;
  return (oppDist - myDist) * 12 + wallDiff + tempoBonus + rowProgress;
}

function listCandidateActions(state: GameState, player: Player, maxWalls = 24): GameAction[] {
  const actions: GameAction[] = [];
  const pawnMoves = getValidPawnMoves(state, player);
  const goalRow = getGoalRow(player);

  // Order pawn moves closest to goal first for stronger pruning
  pawnMoves.sort((a, b) => Math.abs(a.r - goalRow) - Math.abs(b.r - goalRow));
  for (const to of pawnMoves) {
    actions.push({ type: 'move', to });
  }

  if (state.wallsLeft[player] <= 0) return actions;

  const opp = getOpponent(player);
  const oppPos = state.pawns[opp];
  const oppGoal = getGoalRow(opp);
  const myPos = state.pawns[player];
  const wallCandidates: { action: GameAction; priority: number }[] = [];
  const orientations: Orientation[] = ['h', 'v'];

  for (let r = 0; r < GRID_SIZE - 1; r++) {
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      const distToOpp = Math.abs(r - oppPos.r) + Math.abs(c - oppPos.c);
      const nearOppGoal =
        (oppGoal === 0 ? r <= 1 : r >= GRID_SIZE - 3) && Math.abs(oppPos.r - oppGoal) <= 3;
      const nearWall = state.walls.some((w) => Math.abs(w.r - r) <= 1 && Math.abs(w.c - c) <= 1);
      const nearMe = Math.abs(r - myPos.r) <= 1 && Math.abs(c - myPos.c) <= 1;
      if (distToOpp > 4 && !nearOppGoal && !nearWall && !nearMe) continue;

      for (const orientation of orientations) {
        const wall = { r, c, orientation };
        if (!validateWallPlacement(state, wall, player).valid) continue;
        // Prioritize walls directly in front of opponent or guarding goal row
        const priority = (6 - distToOpp) + (nearOppGoal ? 2 : 0) + (nearWall ? 1.2 : 0);
        wallCandidates.push({ action: { type: 'wall', wall }, priority });
      }
    }
  }

  wallCandidates.sort((a, b) => b.priority - a.priority);
  for (let i = 0; i < Math.min(wallCandidates.length, maxWalls); i++) {
    actions.push(wallCandidates[i].action);
  }
  return actions;
}

export function chooseAdaptiveAgentMove(
  state: GameState,
  agentPlayer: Player,
  profile: AgentProfile,
): AgentDecision {
  const start = performance.now();
  const opp = getOpponent(agentPlayer);
  const goalRow = getGoalRow(agentPlayer);
  const pawnMoves = getValidPawnMoves(state, agentPlayer);

  // Immediate win check
  const winMove = pawnMoves.find((m) => m.r === goalRow);
  if (winMove) {
    return {
      action: { type: 'move', to: winMove },
      thinkMs: Math.max(1, Math.round(performance.now() - start)),
      speculativeHit: false,
      thought: 'Goal open — sealing the win!',
      myDist: 0,
      oppDist: shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls),
    };
  }

  const curMyDist = shortestPathLength(state.pawns[agentPlayer], goalRow, state.walls);
  const curOppDist = shortestPathLength(state.pawns[opp], getGoalRow(opp), state.walls);

  const candidates = listCandidateActions(state, agentPlayer, 20);
  let bestAction: GameAction = candidates[0] ?? { type: 'move', to: pawnMoves[0] };
  let bestScore = -Infinity;

  for (const act of candidates) {
    const afterMe = applyAction(state, act);
    if (!afterMe) continue;

    // Evaluate against opponent's best pawn replies (avoids 1-ply hypothetical-wall retreat loops)
    const oppReplies = listCandidateActions(afterMe, opp, 0);
    let worstForMe = Infinity;
    for (const rep of oppReplies) {
      const afterOpp = applyAction(afterMe, rep);
      if (!afterOpp) continue;
      const score = evaluateBoard(afterOpp, agentPlayer, profile);
      if (score < worstForMe) {
        worstForMe = score;
      }
      if (worstForMe <= bestScore) {
        break; // alpha-beta cutoff
      }
    }

    if (worstForMe === Infinity) {
      worstForMe = evaluateBoard(afterMe, agentPlayer, profile);
    }

    // Slight preference to save walls when ahead, and strongly penalize oscillating back to recent squares
    const wallSaveBias =
      act.type === 'wall' && curMyDist < curOppDist ? -1.4 / profile.wallAggression : 0;
    const revisitPenalty =
      act.type === 'move' && profile.recentAgentKeys.includes(`${act.to.r},${act.to.c}`) ? -28 : 0;
    const totalScore = worstForMe + wallSaveBias + revisitPenalty + (Math.random() - 0.5) * 0.08;

    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestAction = act;
    }
  }

  const nextState = applyAction(state, bestAction) ?? state;
  const nextMyDist = shortestPathLength(nextState.pawns[agentPlayer], goalRow, nextState.walls);
  const nextOppDist = shortestPathLength(nextState.pawns[opp], getGoalRow(opp), nextState.walls);
  const thinkMs = Math.max(1, Math.round(performance.now() - start));

  let thought: string;
  if (bestAction.type === 'wall') {
    const gain = nextOppDist - curOppDist;
    thought =
      gain >= 2
        ? `Cut your route (+${gain} steps) · ${thinkMs}ms`
        : `Tightening maze corridor · ${thinkMs}ms`;
  } else if (nextMyDist <= 2) {
    thought = `Sprint to goal (${nextMyDist} left) · ${thinkMs}ms`;
  } else if (nextMyDist < curMyDist) {
    thought = `Advancing (${nextMyDist} vs ${nextOppDist} steps) · ${thinkMs}ms`;
  } else {
    thought = `Repositioning around wall · ${thinkMs}ms`;
  }

  return {
    action: bestAction,
    thinkMs,
    speculativeHit: false,
    thought,
    myDist: nextMyDist,
    oppDist: nextOppDist,
  };
}

export function actionSignature(action: GameAction): string {
  if (action.type === 'move') {
    return `M:${action.to.r},${action.to.c}`;
  }
  return `W:${action.wall.orientation}:${action.wall.r},${action.wall.c}`;
}

export function boardKey(state: GameState): string {
  return `${state.moveCount}|${state.pawns.green.r},${state.pawns.green.c}|${state.pawns.red.r},${state.pawns.red.c}|${state.walls.length}`;
}

/**
 * Pre-computes optimal agent replies for all legal opponent pawn moves while the human thinks.
 */
export function precomputeSpeculativeCache(
  stateAfterAgentMove: GameState,
  agentPlayer: Player,
  profile: AgentProfile,
): Map<string, AgentDecision> {
  const cache = new Map<string, AgentDecision>();
  if (stateAfterAgentMove.winner) return cache;

  const opp = getOpponent(agentPlayer);
  const oppMoves = getValidPawnMoves(stateAfterAgentMove, opp);

  for (const pos of oppMoves) {
    const oppAction: GameAction = { type: 'move', to: pos };
    const predictedState = applyAction(stateAfterAgentMove, oppAction);
    if (!predictedState || predictedState.winner) continue;

    const reply = chooseAdaptiveAgentMove(predictedState, agentPlayer, profile);
    cache.set(boardKey(predictedState), {
      ...reply,
      speculativeHit: true,
      thinkMs: 1,
      thought: `Predicted your move (cache hit) · 1ms`,
    });
  }

  return cache;
}

export function encodeCompactAction(action: GameAction, moveCount: number): string {
  if (action.type === 'move') {
    return `${moveCount}:M${action.to.r}${action.to.c}`;
  }
  return `${moveCount}:W${action.wall.orientation.toUpperCase()}${action.wall.r}${action.wall.c}`;
}

export function decodeCompactAction(token: string): { moveCount: number; action: GameAction } | null {
  const parts = token.split(':');
  if (parts.length !== 2) return null;
  const moveCount = Number(parts[0]);
  const code = parts[1];
  if (!Number.isInteger(moveCount)) return null;

  if (code.startsWith('M') && code.length === 3) {
    const r = Number(code[1]);
    const c = Number(code[2]);
    if (Number.isInteger(r) && Number.isInteger(c)) {
      return { moveCount, action: { type: 'move', to: { r, c } } };
    }
  }
  if (code.startsWith('W') && code.length === 4) {
    const orientation = code[1].toLowerCase() as Orientation;
    const r = Number(code[2]);
    const c = Number(code[3]);
    if ((orientation === 'h' || orientation === 'v') && Number.isInteger(r) && Number.isInteger(c)) {
      return { moveCount, action: { type: 'wall', wall: { r, c, orientation } } };
    }
  }
  return null;
}

export function inferLastHumanAction(prev: GameState, curr: GameState, human: Player): 'move' | 'wall' | undefined {
  if (curr.walls.length > prev.walls.length) return 'wall';
  if (
    curr.pawns[human].r !== prev.pawns[human].r ||
    curr.pawns[human].c !== prev.pawns[human].c
  ) {
    return 'move';
  }
  return undefined;
}

export function formatPosLabel(p: Position): string {
  return `(${p.r},${p.c})`;
}
