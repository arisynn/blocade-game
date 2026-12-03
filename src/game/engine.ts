import {
  GRID_SIZE,
  WALLS_PER_PLAYER,
  type GameAction,
  type GameState,
  type Player,
  type Position,
  type Wall,
  type WallValidation,
} from './types.ts';

export function createInitialState(): GameState {
  return {
    pawns: {
      green: { r: 8, c: 4 },
      red: { r: 0, c: 4 },
    },
    wallsLeft: {
      green: WALLS_PER_PLAYER,
      red: WALLS_PER_PLAYER,
    },
    walls: [],
    turn: 'green',
    winner: null,
    moveCount: 0,
  };
}

export function getOpponent(player: Player): Player {
  return player === 'green' ? 'red' : 'green';
}

export function getGoalRow(player: Player): number {
  return player === 'green' ? 0 : GRID_SIZE - 1;
}

/**
 * Checks whether a wall blocks direct orthogonal movement between two adjacent cells.
 */
export function isBlockedBetween(a: Position, b: Position, walls: readonly Wall[]): boolean {
  const dr = b.r - a.r;
  const dc = b.c - a.c;

  if (Math.abs(dr) + Math.abs(dc) !== 1) return true;

  if (dr === 1) {
    // Moving down: from (a.r, a.c) to (a.r + 1, a.c) -> blocked by horizontal wall at row a.r, col a.c or a.c - 1
    return walls.some(
      (w) => w.orientation === 'h' && w.r === a.r && (w.c === a.c || w.c === a.c - 1),
    );
  }
  if (dr === -1) {
    // Moving up: from (a.r, a.c) to (a.r - 1, a.c) -> blocked by horizontal wall at row a.r - 1, col a.c or a.c - 1
    return walls.some(
      (w) => w.orientation === 'h' && w.r === a.r - 1 && (w.c === a.c || w.c === a.c - 1),
    );
  }
  if (dc === 1) {
    // Moving right: from (a.r, a.c) to (a.r, a.c + 1) -> blocked by vertical wall at col a.c, row a.r or a.r - 1
    return walls.some(
      (w) => w.orientation === 'v' && w.c === a.c && (w.r === a.r || w.r === a.r - 1),
    );
  }
  // Moving left: from (a.r, a.c) to (a.r, a.c - 1) -> blocked by vertical wall at col a.c - 1, row a.r or a.r - 1
  return walls.some(
    (w) => w.orientation === 'v' && w.c === a.c - 1 && (w.r === a.r || w.r === a.r - 1),
  );
}

const ORTHO_DIRS: readonly Position[] = [
  { r: -1, c: 0 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
  { r: 0, c: 1 },
];

export function inBounds(p: Position): boolean {
  return p.r >= 0 && p.r < GRID_SIZE && p.c >= 0 && p.c < GRID_SIZE;
}

/**
 * Returns all legal destination cells for the given player, including Quoridor jumps & diagonal side-steps.
 */
export function getValidPawnMoves(state: GameState, player: Player = state.turn): Position[] {
  if (state.winner) return [];

  const pos = state.pawns[player];
  const opp = state.pawns[getOpponent(player)];
  const moves: Position[] = [];

  for (const dir of ORTHO_DIRS) {
    const adj: Position = { r: pos.r + dir.r, c: pos.c + dir.c };
    if (!inBounds(adj) || isBlockedBetween(pos, adj, state.walls)) {
      continue;
    }

    if (adj.r === opp.r && adj.c === opp.c) {
      // Opponent occupies adj: try straight jump first
      const straight: Position = { r: adj.r + dir.r, c: adj.c + dir.c };
      if (inBounds(straight) && !isBlockedBetween(adj, straight, state.walls)) {
        moves.push(straight);
      } else {
        // Straight jump blocked by wall or board edge -> allow diagonal side-steps around opponent
        const perpDirs: Position[] =
          dir.r !== 0
            ? [
                { r: 0, c: -1 },
                { r: 0, c: 1 },
              ]
            : [
                { r: -1, c: 0 },
                { r: 1, c: 0 },
              ];
        for (const pDir of perpDirs) {
          const diag: Position = { r: adj.r + pDir.r, c: adj.c + pDir.c };
          if (inBounds(diag) && !isBlockedBetween(adj, diag, state.walls)) {
            moves.push(diag);
          }
        }
      }
    } else {
      moves.push(adj);
    }
  }

  return moves;
}

/**
 * Computes shortest path length (in steps) from player's current cell to their goal row via BFS.
 * Returns Infinity if completely trapped.
 */
export function shortestPathLength(
  start: Position,
  goalRow: number,
  walls: readonly Wall[],
): number {
  if (start.r === goalRow) return 0;

  const visited = new Uint8Array(GRID_SIZE * GRID_SIZE);
  const queueR = new Int8Array(GRID_SIZE * GRID_SIZE);
  const queueC = new Int8Array(GRID_SIZE * GRID_SIZE);
  const queueDist = new Int16Array(GRID_SIZE * GRID_SIZE);

  let head = 0;
  let tail = 0;
  visited[start.r * GRID_SIZE + start.c] = 1;
  queueR[tail] = start.r;
  queueC[tail] = start.c;
  queueDist[tail] = 0;
  tail++;

  while (head < tail) {
    const r = queueR[head];
    const c = queueC[head];
    const dist = queueDist[head];
    head++;

    for (const dir of ORTHO_DIRS) {
      const nr = r + dir.r;
      const nc = c + dir.c;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
      const idx = nr * GRID_SIZE + nc;
      if (visited[idx]) continue;
      if (isBlockedBetween({ r, c }, { r: nr, c: nc }, walls)) continue;
      if (nr === goalRow) return dist + 1;
      visited[idx] = 1;
      queueR[tail] = nr;
      queueC[tail] = nc;
      queueDist[tail] = dist + 1;
      tail++;
    }
  }

  return Infinity;
}

export function validateWallPlacement(
  state: GameState,
  candidate: Omit<Wall, 'owner'>,
  player: Player = state.turn,
): WallValidation {
  if (state.winner) {
    return { valid: false, reason: 'out-of-bounds' };
  }
  if (state.wallsLeft[player] <= 0) {
    return { valid: false, reason: 'no-walls' };
  }
  if (
    candidate.r < 0 ||
    candidate.r >= GRID_SIZE - 1 ||
    candidate.c < 0 ||
    candidate.c >= GRID_SIZE - 1
  ) {
    return { valid: false, reason: 'out-of-bounds' };
  }

  for (const w of state.walls) {
    if (w.orientation === candidate.orientation) {
      if (candidate.orientation === 'h' && w.r === candidate.r && Math.abs(w.c - candidate.c) <= 1) {
        return { valid: false, reason: 'overlap' };
      }
      if (candidate.orientation === 'v' && w.c === candidate.c && Math.abs(w.r - candidate.r) <= 1) {
        return { valid: false, reason: 'overlap' };
      }
    } else if (w.r === candidate.r && w.c === candidate.c) {
      return { valid: false, reason: 'crossing' };
    }
  }

  const nextWalls: Wall[] = [...state.walls, { ...candidate, owner: player }];
  const greenPath = shortestPathLength(state.pawns.green, getGoalRow('green'), nextWalls);
  const redPath = shortestPathLength(state.pawns.red, getGoalRow('red'), nextWalls);

  if (!Number.isFinite(greenPath) || !Number.isFinite(redPath)) {
    return { valid: false, reason: 'no-path' };
  }

  return { valid: true };
}

export function applyAction(state: GameState, action: GameAction): GameState | null {
  if (state.winner) return null;
  const player = state.turn;

  if (action.type === 'move') {
    const legal = getValidPawnMoves(state, player);
    if (!legal.some((m) => m.r === action.to.r && m.c === action.to.c)) {
      return null;
    }
    const nextPawns = {
      ...state.pawns,
      [player]: { r: action.to.r, c: action.to.c },
    };
    const won = action.to.r === getGoalRow(player);
    return {
      ...state,
      pawns: nextPawns,
      turn: won ? player : getOpponent(player),
      winner: won ? player : null,
      moveCount: state.moveCount + 1,
    };
  }

  const validation = validateWallPlacement(state, action.wall, player);
  if (!validation.valid) {
    return null;
  }

  return {
    ...state,
    wallsLeft: {
      ...state.wallsLeft,
      [player]: state.wallsLeft[player] - 1,
    },
    walls: [...state.walls, { ...action.wall, owner: player }],
    turn: getOpponent(player),
    moveCount: state.moveCount + 1,
  };
}
