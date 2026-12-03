import {
  GRID_SIZE,
  WALLS_PER_PLAYER,
  type GameAction,
  type GameState,
  type Player,
  type Position,
  type Wall,
  type WallValidation,
} from './types.js';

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

const CELL_COUNT = GRID_SIZE * GRID_SIZE;
const [BLOCK_UP, BLOCK_DOWN, BLOCK_LEFT, BLOCK_RIGHT] = [1, 2, 4, 8];
const NEIGHBORS = Array.from({ length: CELL_COUNT }, (_, cell) => {
  const r = Math.floor(cell / GRID_SIZE);
  const c = cell % GRID_SIZE;
  return [
    r > 0 ? cell - GRID_SIZE : -1,
    r < GRID_SIZE - 1 ? cell + GRID_SIZE : -1,
    c > 0 ? cell - 1 : -1,
    c < GRID_SIZE - 1 ? cell + 1 : -1,
  ];
});

export type GoalDistances = Record<Player, Int8Array>;
export type WallDistanceCache = WeakMap<Wall[], Map<number, GoalDistances>>;

function blockedEdges(walls: readonly Wall[]): Uint8Array {
  const edges = new Uint8Array(CELL_COUNT);
  for (const { r, c, orientation } of walls) {
    const cell = r * GRID_SIZE + c;
    if (orientation === 'h') {
      edges[cell] |= BLOCK_DOWN;
      edges[cell + 1] |= BLOCK_DOWN;
      edges[cell + GRID_SIZE] |= BLOCK_UP;
      edges[cell + GRID_SIZE + 1] |= BLOCK_UP;
    } else {
      edges[cell] |= BLOCK_RIGHT;
      edges[cell + GRID_SIZE] |= BLOCK_RIGHT;
      edges[cell + 1] |= BLOCK_LEFT;
      edges[cell + GRID_SIZE + 1] |= BLOCK_LEFT;
    }
  }
  return edges;
}

/** Distances for every square, measured from a goal row outwards. */
function distancesFromGoal(edges: Uint8Array, goalRow: number): Int8Array {
  const distances = new Int8Array(CELL_COUNT).fill(-1);
  if (goalRow < 0 || goalRow >= GRID_SIZE || !Number.isInteger(goalRow)) return distances;
  const queue = new Uint8Array(CELL_COUNT);
  const goalStart = goalRow * GRID_SIZE;
  for (let c = 0; c < GRID_SIZE; c++) {
    queue[c] = goalStart + c;
    distances[goalStart + c] = 0;
  }

  let tail = GRID_SIZE;
  for (let head = 0; head < tail; head++) {
    const cell = queue[head];
    const neighbors = NEIGHBORS[cell];
    for (let direction = 0; direction < neighbors.length; direction++) {
      const next = neighbors[direction];
      if (next < 0 || distances[next] >= 0 || (edges[cell] & (1 << direction))) continue;
      distances[next] = distances[cell] + 1;
      queue[tail++] = next;
    }
  }
  return distances;
}

export function getGoalDistances(walls: readonly Wall[]): GoalDistances {
  const edges = blockedEdges(walls);
  return {
    green: distancesFromGoal(edges, getGoalRow('green')),
    red: distancesFromGoal(edges, getGoalRow('red')),
  };
}

export function pathDistance(distances: Int8Array, { r, c }: Position): number {
  const distance = distances[r * GRID_SIZE + c];
  return distance >= 0 ? distance : Infinity;
}

/** Shortest orthogonal path to a goal row. Pawn jumps are handled separately. */
export function shortestPathLength(start: Position, goalRow: number, walls: readonly Wall[]): number {
  return pathDistance(distancesFromGoal(blockedEdges(walls), goalRow), start);
}

type AnalyzedWall =
  | { valid: true; walls: Wall[]; paths: GoalDistances }
  | (WallValidation & { valid: false });

function analyzeWallPlacement(
  state: GameState,
  candidate: Omit<Wall, 'owner'>,
  player: Player = state.turn,
  cachedDistances?: Map<number, GoalDistances>,
): AnalyzedWall {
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

  const walls = [...state.walls, { ...candidate, owner: player }];
  const key = (candidate.r * GRID_SIZE + candidate.c) * 2 + (candidate.orientation === 'h' ? 0 : 1);
  let paths = cachedDistances?.get(key);
  if (!paths) {
    paths = getGoalDistances(walls);
    cachedDistances?.set(key, paths);
  }
  if (
    !Number.isFinite(pathDistance(paths.green, state.pawns.green)) ||
    !Number.isFinite(pathDistance(paths.red, state.pawns.red))
  ) {
    return { valid: false, reason: 'no-path' };
  }
  return { valid: true, walls, paths };
}

export function validateWallPlacement(
  state: GameState,
  candidate: Omit<Wall, 'owner'>,
  player: Player = state.turn,
): WallValidation {
  const result = analyzeWallPlacement(state, candidate, player);
  return result.valid ? { valid: true } : result;
}

function advanceAfterWall(state: GameState, walls: Wall[]): GameState {
  const player = state.turn;
  return {
    ...state,
    wallsLeft: { ...state.wallsLeft, [player]: state.wallsLeft[player] - 1 },
    walls,
    turn: getOpponent(player),
    moveCount: state.moveCount + 1,
  };
}

export function* getLegalWallMoves(state: GameState, cache: WallDistanceCache) {
  if (state.winner || state.wallsLeft[state.turn] <= 0) return;
  let cachedDistances = cache.get(state.walls);
  if (!cachedDistances) {
    cachedDistances = new Map();
    cache.set(state.walls, cachedDistances);
  }
  for (let r = 0; r < GRID_SIZE - 1; r++) {
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      for (const orientation of ['h', 'v'] as const) {
        const wall = { r, c, orientation };
        const result = analyzeWallPlacement(state, wall, state.turn, cachedDistances);
        if (result.valid) {
          yield {
            action: { type: 'wall', wall } as const,
            state: advanceAfterWall(state, result.walls),
            paths: result.paths,
          };
        }
      }
    }
  }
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

  const result = analyzeWallPlacement(state, action.wall, player);
  return result.valid ? advanceAfterWall(state, result.walls) : null;
}
