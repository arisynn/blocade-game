import { getGoalRow, getOpponent, getValidPawnMoves } from '../engine.js';
import {
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
  type Position,
} from '../types.js';
import type { AgentContext, AgentMoveResult, BlocadeAgent } from './types.js';

// Directional bitflags on the 9x9 grid (81 cells)
const BIT_N = 1;
const BIT_S = 2;
const BIT_W = 4;
const BIT_E = 8;

// Cumulative utility curve for remaining walls [0..10].
// Marginal value rises as walls grow scarce:
// 10th wall ≈ 18 pts, 5th ≈ 23 pts, 2nd ≈ 32 pts, last wall ≈ 38 pts (step = 20 pts).
const WALL_CUMULATIVE_VALUE = [0, 38, 70, 98, 123, 146, 168, 189, 209, 228, 246];

// Pre-allocated BFS scratch buffers (zero GC churn inside search)
const bfsVisited = new Uint8Array(81);
const bfsQueue = new Int8Array(81);
const bfsDist = new Int8Array(81);
const bfsParent = new Int8Array(81);

// Deterministic 64-bit Zobrist keys for transposition table
const ZOBRIST_TURN = 0x9e3779b97f4a7c15n;
const ZOBRIST_PAWN0: bigint[] = [];
const ZOBRIST_PAWN1: bigint[] = [];
const ZOBRIST_WALL_H: bigint[] = [];
const ZOBRIST_WALL_V: bigint[] = [];
const ZOBRIST_WLEFT0: bigint[] = [];
const ZOBRIST_WLEFT1: bigint[] = [];

{
  let seed = 0x243f6a8885a308d3n;
  const nextRand = (): bigint => {
    seed ^= seed >> 12n;
    seed ^= (seed << 25n) & 0xffffffffffffffffn;
    seed ^= seed >> 27n;
    return ((seed * 0x2545f4914f6cdd1dn) & 0xffffffffffffffffn) || 1n;
  };
  for (let i = 0; i < 81; i++) {
    ZOBRIST_PAWN0.push(nextRand());
    ZOBRIST_PAWN1.push(nextRand());
  }
  for (let i = 0; i < 64; i++) {
    ZOBRIST_WALL_H.push(nextRand());
    ZOBRIST_WALL_V.push(nextRand());
  }
  for (let i = 0; i <= 10; i++) {
    ZOBRIST_WLEFT0.push(nextRand());
    ZOBRIST_WLEFT1.push(nextRand());
  }
}

interface FastBoard {
  p0: number; // Green pawn idx (goal row 0 -> cells 0..8)
  p1: number; // Red pawn idx (goal row 8 -> cells 72..80)
  w0: number; // Green wallsLeft
  w1: number; // Red wallsLeft
  turn: 0 | 1; // 0 = green, 1 = red
  mask: Uint8Array; // 81 blocked-edge bitmasks
  hGrid: Uint8Array; // 64 horizontal wall anchors (8x8)
  vGrid: Uint8Array; // 64 vertical wall anchors (8x8)
  hash: bigint;
}

const EXACT = 0;
const LOWER = 1;
const UPPER = 2;

interface TTEntry {
  depth: number;
  flag: number;
  score: number;
  bestKey: number;
}

interface SearchDeadline {
  stopAt: number;
  nodes: number;
  aborted: boolean;
  tt: Map<bigint, TTEntry>;
}

const WIN_SCORE = 100000;

function buildFastBoard(state: GameState): FastBoard {
  const mask = new Uint8Array(81);
  const hGrid = new Uint8Array(64);
  const vGrid = new Uint8Array(64);
  let hash = 0n;

  for (let i = 0; i < state.walls.length; i++) {
    const w = state.walls[i];
    const gIdx = w.r * 8 + w.c;
    const cIdx = w.r * 9 + w.c;
    if (w.orientation === 'h') {
      hGrid[gIdx] = 1;
      mask[cIdx] |= BIT_S;
      mask[cIdx + 1] |= BIT_S;
      mask[cIdx + 9] |= BIT_N;
      mask[cIdx + 10] |= BIT_N;
      hash ^= ZOBRIST_WALL_H[gIdx];
    } else {
      vGrid[gIdx] = 1;
      mask[cIdx] |= BIT_E;
      mask[cIdx + 9] |= BIT_E;
      mask[cIdx + 1] |= BIT_W;
      mask[cIdx + 10] |= BIT_W;
      hash ^= ZOBRIST_WALL_V[gIdx];
    }
  }

  const p0 = state.pawns.green.r * 9 + state.pawns.green.c;
  const p1 = state.pawns.red.r * 9 + state.pawns.red.c;
  const w0 = state.wallsLeft.green;
  const w1 = state.wallsLeft.red;
  const turn: 0 | 1 = state.turn === 'green' ? 0 : 1;

  hash ^= ZOBRIST_PAWN0[p0] ^ ZOBRIST_PAWN1[p1] ^ ZOBRIST_WLEFT0[w0] ^ ZOBRIST_WLEFT1[w1];
  if (turn === 1) hash ^= ZOBRIST_TURN;

  return { p0, p1, w0, w1, turn, mask, hGrid, vGrid, hash };
}

function bfsDistance(startIdx: number, goalRow: number, mask: Uint8Array): number {
  const startR = (startIdx / 9) | 0;
  if (startR === goalRow) return 0;

  bfsVisited.fill(0);
  let head = 0;
  let tail = 0;
  bfsVisited[startIdx] = 1;
  bfsDist[startIdx] = 0;
  bfsQueue[tail++] = startIdx;

  while (head < tail) {
    const cur = bfsQueue[head++];
    const r = (cur / 9) | 0;
    const c = cur % 9;
    const d = bfsDist[cur] + 1;
    const m = mask[cur];

    if (goalRow === 0) {
      if (r > 0 && !(m & BIT_N)) {
        const nxt = cur - 9;
        if (r - 1 === 0) return d;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (c > 0 && !(m & BIT_W)) {
        const nxt = cur - 1;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (c < 8 && !(m & BIT_E)) {
        const nxt = cur + 1;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (r < 8 && !(m & BIT_S)) {
        const nxt = cur + 9;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
    } else {
      if (r < 8 && !(m & BIT_S)) {
        const nxt = cur + 9;
        if (r + 1 === 8) return d;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (c > 0 && !(m & BIT_W)) {
        const nxt = cur - 1;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (c < 8 && !(m & BIT_E)) {
        const nxt = cur + 1;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
      if (r > 0 && !(m & BIT_N)) {
        const nxt = cur - 9;
        if (!bfsVisited[nxt]) {
          bfsVisited[nxt] = 1;
          bfsDist[nxt] = d;
          bfsQueue[tail++] = nxt;
        }
      }
    }
  }

  return 999;
}

interface PathTrace {
  dist: number;
  cells: Set<number>;
  edges: Set<number>; // encoded directed edge key min(u,v)*100 + max(u,v)
}

function edgeKey(a: number, b: number): number {
  return a < b ? a * 100 + b : b * 100 + a;
}

function bfsTrace(startIdx: number, goalRow: number, mask: Uint8Array): PathTrace {
  const cells = new Set<number>();
  const edges = new Set<number>();
  const startR = (startIdx / 9) | 0;
  if (startR === goalRow) {
    cells.add(startIdx);
    return { dist: 0, cells, edges };
  }

  bfsVisited.fill(0);
  bfsParent.fill(-1);
  let head = 0;
  let tail = 0;
  bfsVisited[startIdx] = 1;
  bfsDist[startIdx] = 0;
  bfsQueue[tail++] = startIdx;

  let goalIdx = -1;

  while (head < tail) {
    const cur = bfsQueue[head++];
    const r = (cur / 9) | 0;
    const c = cur % 9;
    const d = bfsDist[cur] + 1;
    const m = mask[cur];

    const step = (nxt: number, nr: number): boolean => {
      if (!bfsVisited[nxt]) {
        bfsVisited[nxt] = 1;
        bfsParent[nxt] = cur;
        bfsDist[nxt] = d;
        if (nr === goalRow) {
          goalIdx = nxt;
          return true;
        }
        bfsQueue[tail++] = nxt;
      }
      return false;
    };

    if (goalRow === 0) {
      if (r > 0 && !(m & BIT_N) && step(cur - 9, r - 1)) break;
      if (c > 0 && !(m & BIT_W) && step(cur - 1, r)) break;
      if (c < 8 && !(m & BIT_E) && step(cur + 1, r)) break;
      if (r < 8 && !(m & BIT_S) && step(cur + 9, r + 1)) break;
    } else {
      if (r < 8 && !(m & BIT_S) && step(cur + 9, r + 1)) break;
      if (c > 0 && !(m & BIT_W) && step(cur - 1, r)) break;
      if (c < 8 && !(m & BIT_E) && step(cur + 1, r)) break;
      if (r > 0 && !(m & BIT_N) && step(cur - 9, r - 1)) break;
    }
  }

  if (goalIdx === -1) return { dist: 999, cells, edges };

  let cur = goalIdx;
  cells.add(cur);
  while (bfsParent[cur] !== -1) {
    const prev = bfsParent[cur];
    cells.add(prev);
    edges.add(edgeKey(cur, prev));
    cur = prev;
  }

  return { dist: bfsDist[goalIdx], cells, edges };
}

function getFastPawnMoves(board: FastBoard, turn: 0 | 1): number[] {
  const myIdx = turn === 0 ? board.p0 : board.p1;
  const oppIdx = turn === 0 ? board.p1 : board.p0;
  const r = (myIdx / 9) | 0;
  const c = myIdx % 9;
  const m = board.mask[myIdx];
  const moves: number[] = [];

  const tryDir = (dr: number, dc: number, bit: number) => {
    if (m & bit) return;
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) return;
    const nIdx = nr * 9 + nc;

    if (nIdx !== oppIdx) {
      moves.push(nIdx);
      return;
    }

    // Jump over opponent
    const om = board.mask[oppIdx];
    const jr = nr + dr;
    const jc = nc + dc;
    if (!(om & bit) && jr >= 0 && jr < 9 && jc >= 0 && jc < 9) {
      moves.push(jr * 9 + jc);
      return;
    }

    // Diagonal jump around opponent when straight jump is blocked
    if (dr !== 0) {
      if (!(om & BIT_W) && nc - 1 >= 0) moves.push(nr * 9 + (nc - 1));
      if (!(om & BIT_E) && nc + 1 < 9) moves.push(nr * 9 + (nc + 1));
    } else {
      if (!(om & BIT_N) && nr - 1 >= 0) moves.push((nr - 1) * 9 + nc);
      if (!(om & BIT_S) && nr + 1 < 9) moves.push((nr + 1) * 9 + nc);
    }
  };

  // Prioritize goal direction first for faster move ordering
  if (turn === 0) {
    tryDir(-1, 0, BIT_N);
    tryDir(0, -1, BIT_W);
    tryDir(0, 1, BIT_E);
    tryDir(1, 0, BIT_S);
  } else {
    tryDir(1, 0, BIT_S);
    tryDir(0, -1, BIT_W);
    tryDir(0, 1, BIT_E);
    tryDir(-1, 0, BIT_N);
  }

  return moves;
}

function canPlaceWallGeometry(board: FastBoard, r: number, c: number, ori: Orientation): boolean {
  const gIdx = r * 8 + c;
  if (ori === 'h') {
    if (board.hGrid[gIdx] || board.vGrid[gIdx]) return false;
    if (c > 0 && board.hGrid[gIdx - 1]) return false;
    if (c < 7 && board.hGrid[gIdx + 1]) return false;
    return true;
  }
  if (board.vGrid[gIdx] || board.hGrid[gIdx]) return false;
  if (r > 0 && board.vGrid[gIdx - 8]) return false;
  if (r < 7 && board.vGrid[gIdx + 8]) return false;
  return true;
}

function applyWallOnBoard(board: FastBoard, r: number, c: number, ori: Orientation): void {
  const gIdx = r * 8 + c;
  const cIdx = r * 9 + c;
  if (ori === 'h') {
    board.hGrid[gIdx] = 1;
    board.mask[cIdx] |= BIT_S;
    board.mask[cIdx + 1] |= BIT_S;
    board.mask[cIdx + 9] |= BIT_N;
    board.mask[cIdx + 10] |= BIT_N;
    board.hash ^= ZOBRIST_WALL_H[gIdx];
  } else {
    board.vGrid[gIdx] = 1;
    board.mask[cIdx] |= BIT_E;
    board.mask[cIdx + 9] |= BIT_E;
    board.mask[cIdx + 1] |= BIT_W;
    board.mask[cIdx + 10] |= BIT_W;
    board.hash ^= ZOBRIST_WALL_V[gIdx];
  }
}

function unapplyWallOnBoard(board: FastBoard, r: number, c: number, ori: Orientation): void {
  const gIdx = r * 8 + c;
  const cIdx = r * 9 + c;
  if (ori === 'h') {
    board.hGrid[gIdx] = 0;
    board.mask[cIdx] &= ~BIT_S;
    board.mask[cIdx + 1] &= ~BIT_S;
    board.mask[cIdx + 9] &= ~BIT_N;
    board.mask[cIdx + 10] &= ~BIT_N;
    board.hash ^= ZOBRIST_WALL_H[gIdx];
  } else {
    board.vGrid[gIdx] = 0;
    board.mask[cIdx] &= ~BIT_E;
    board.mask[cIdx + 9] &= ~BIT_E;
    board.mask[cIdx + 1] &= ~BIT_W;
    board.mask[cIdx + 10] &= ~BIT_W;
    board.hash ^= ZOBRIST_WALL_V[gIdx];
  }
}

function isChainedWall(board: FastBoard, r: number, c: number, ori: Orientation): boolean {
  if (ori === 'h') {
    if (c === 0 || c === 7) return true;
    const g = r * 8 + c;
    if (c >= 2 && board.hGrid[g - 2]) return true;
    if (c <= 5 && board.hGrid[g + 2]) return true;
    if (board.vGrid[g - 1] || board.vGrid[g + 1]) return true;
    if (r > 0 && (board.vGrid[g - 8] || board.vGrid[g - 9] || board.vGrid[g - 7])) return true;
    if (r < 7 && (board.vGrid[g + 8] || board.vGrid[g + 7] || board.vGrid[g + 9])) return true;
    return false;
  }
  if (r === 0 || r === 7) return true;
  const g = r * 8 + c;
  if (r >= 2 && board.vGrid[g - 16]) return true;
  if (r <= 5 && board.vGrid[g + 16]) return true;
  if (board.hGrid[g - 8] || board.hGrid[g + 8]) return true;
  if (c > 0 && (board.hGrid[g - 1] || board.hGrid[g - 9] || board.hGrid[g + 7])) return true;
  if (c < 7 && (board.hGrid[g + 1] || board.hGrid[g - 7] || board.hGrid[g + 9])) return true;
  return false;
}

function countOpenExits(idx: number, mask: Uint8Array): number {
  const m = mask[idx];
  const r = (idx / 9) | 0;
  const c = idx % 9;
  let exits = 0;
  if (r > 0 && !(m & BIT_N)) exits++;
  if (r < 8 && !(m & BIT_S)) exits++;
  if (c > 0 && !(m & BIT_W)) exits++;
  if (c < 8 && !(m & BIT_E)) exits++;
  return exits;
}

/**
 * Evaluate board from the perspective of `board.turn` (the side TO MOVE).
 * Includes turn-order tempo (+10), non-linear wall utility, center control, and pocket safety.
 */
function evaluateFast(board: FastBoard, depthRemaining: number): number {
  const p0Row = (board.p0 / 9) | 0;
  const p1Row = (board.p1 / 9) | 0;

  if (p0Row === 0) {
    return board.turn === 0 ? WIN_SCORE + depthRemaining * 100 : -WIN_SCORE - depthRemaining * 100;
  }
  if (p1Row === 8) {
    return board.turn === 1 ? WIN_SCORE + depthRemaining * 100 : -WIN_SCORE - depthRemaining * 100;
  }

  const myTurn = board.turn;
  const myIdx = myTurn === 0 ? board.p0 : board.p1;
  const oppIdx = myTurn === 0 ? board.p1 : board.p0;
  const myWalls = myTurn === 0 ? board.w0 : board.w1;
  const oppWalls = myTurn === 0 ? board.w1 : board.w0;
  const myGoal = myTurn === 0 ? 0 : 8;
  const oppGoal = myTurn === 0 ? 8 : 0;

  const myDist = bfsDistance(myIdx, myGoal, board.mask);
  const oppDist = bfsDistance(oppIdx, oppGoal, board.mask);

  // Instant forced check: on empty/wall-less races or 1 step from goal
  if (myDist === 1 && canWinNextMove(board, myTurn)) {
    return WIN_SCORE - 50 + depthRemaining * 100;
  }

  // Pure race evaluation: if opponent has 0 walls and myDist <= oppDist, guaranteed race win!
  if (oppWalls === 0 && myDist <= oppDist) {
    return 4000 + (oppDist - myDist) * 20 + myWalls * 25;
  }
  if (myWalls === 0 && oppDist < myDist) {
    return -4000 - (myDist - oppDist) * 20 - oppWalls * 25;
  }

  const distScore = (oppDist - myDist) * 20;
  // Tempo bonus (+10 = 0.5 steps) eliminates odd/even horizon jitter completely
  const tempoScore = 10;
  const wallScore = WALL_CUMULATIVE_VALUE[myWalls] - WALL_CUMULATIVE_VALUE[oppWalls];

  // Subtle positional heuristics (never outweighs 1 full step of 20 pts)
  const myCol = myIdx % 9;
  const oppCol = oppIdx % 9;
  const centerBonus = (4 - Math.abs(myCol - 4)) * 0.7 - (4 - Math.abs(oppCol - 4)) * 0.5;

  const myExits = countOpenExits(myIdx, board.mask);
  const oppExits = countOpenExits(oppIdx, board.mask);
  const mobilityBonus = (myExits >= 3 ? 1.5 : myExits === 1 ? -4.5 : 0) - (oppExits === 1 ? -4.0 : 0);

  return Math.round((distScore + tempoScore + wallScore + centerBonus + mobilityBonus) * 10) / 10;
}

function canWinNextMove(board: FastBoard, turn: 0 | 1): boolean {
  const goalRow = turn === 0 ? 0 : 8;
  const moves = getFastPawnMoves(board, turn);
  for (let i = 0; i < moves.length; i++) {
    if (((moves[i] / 9) | 0) === goalRow) return true;
  }
  return false;
}

interface SearchMove {
  key: number; // < 81 for pawn move `toIdx`, >= 1000 for wall: 1000 + (ori==='h'?0:100) + r*8 + c
  isWall: boolean;
  toIdx: number;
  r: number;
  c: number;
  ori: Orientation;
  orderScore: number;
}

function encodePawnKey(toIdx: number): number {
  return toIdx;
}

function encodeWallKey(r: number, c: number, ori: Orientation): number {
  return 1000 + (ori === 'h' ? 0 : 100) + r * 8 + c;
}

function generateOrderedMoves(
  board: FastBoard,
  maxWalls: number,
  pvKey: number,
): SearchMove[] {
  const myTurn = board.turn;
  const myIdx = myTurn === 0 ? board.p0 : board.p1;
  const oppIdx = myTurn === 0 ? board.p1 : board.p0;
  const myWalls = myTurn === 0 ? board.w0 : board.w1;
  const oppWalls = myTurn === 0 ? board.w1 : board.w0;
  const myGoal = myTurn === 0 ? 0 : 8;
  const oppGoal = myTurn === 0 ? 8 : 0;

  const myTrace = bfsTrace(myIdx, myGoal, board.mask);
  const oppTrace = bfsTrace(oppIdx, oppGoal, board.mask);

  const pawnMoves = getFastPawnMoves(board, myTurn);
  const list: SearchMove[] = [];

  for (let i = 0; i < pawnMoves.length; i++) {
    const toIdx = pawnMoves[i];
    const d = bfsDistance(toIdx, myGoal, board.mask);
    const k = encodePawnKey(toIdx);
    const center = (4 - Math.abs((toIdx % 9) - 4)) * 0.4;
    const isPv = k === pvKey ? 50000 : 0;
    const isWin = ((toIdx / 9) | 0) === myGoal ? 90000 : 0;
    list.push({
      key: k,
      isWall: false,
      toIdx,
      r: 0,
      c: 0,
      ori: 'h',
      orderScore: isWin + isPv + (myTrace.dist - d) * 20 + center + (myWalls === 0 ? 10 : 0),
    });
  }

  if (maxWalls <= 0 || myWalls <= 0) {
    list.sort((a, b) => b.orderScore - a.orderScore);
    return list;
  }

  // If opponent has 0 walls and we already win the race cleanly, don't waste search budget on walls
  if (oppWalls === 0 && myTrace.dist <= oppTrace.dist) {
    list.sort((a, b) => b.orderScore - a.orderScore);
    return list;
  }

  const wallCandidates: SearchMove[] = [];
  const oppR = (oppIdx / 9) | 0;
  const oppC = oppIdx % 9;
  const myR = (myIdx / 9) | 0;
  const myC = myIdx % 9;
  const wallMarginalCost =
    WALL_CUMULATIVE_VALUE[myWalls] - WALL_CUMULATIVE_VALUE[myWalls - 1];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const c00 = r * 9 + c;
      const c01 = c00 + 1;
      const c10 = c00 + 9;
      const c11 = c10 + 1;

      const nearOpp = Math.abs(r - oppR) <= 2 && Math.abs(c - oppC) <= 2;
      const nearMe = Math.abs(r - myR) <= 1 && Math.abs(c - myC) <= 1;
      const touchesOppTrace =
        oppTrace.cells.has(c00) ||
        oppTrace.cells.has(c01) ||
        oppTrace.cells.has(c10) ||
        oppTrace.cells.has(c11);

      if (!touchesOppTrace && !nearOpp && !nearMe) continue;

      for (let o = 0; o < 2; o++) {
        const ori: Orientation = o === 0 ? 'h' : 'v';
        if (!canPlaceWallGeometry(board, r, c, ori)) continue;

        // Exact edge-cut check: avoid BFS completely if neither shortest path touches cut edges!
        let cutsOppEdge: boolean;
        let cutsMyEdge: boolean;
        if (ori === 'h') {
          const e1 = edgeKey(c00, c10);
          const e2 = edgeKey(c01, c11);
          cutsOppEdge = oppTrace.edges.has(e1) || oppTrace.edges.has(e2);
          cutsMyEdge = myTrace.edges.has(e1) || myTrace.edges.has(e2);
        } else {
          const e1 = edgeKey(c00, c01);
          const e2 = edgeKey(c10, c11);
          cutsOppEdge = oppTrace.edges.has(e1) || oppTrace.edges.has(e2);
          cutsMyEdge = myTrace.edges.has(e1) || myTrace.edges.has(e2);
        }

        const chained = isChainedWall(board, r, c, ori);
        // If wall doesn't cut opponent's path and isn't close to opp or chained, skip
        if (!cutsOppEdge && !(nearOpp && chained) && encodeWallKey(r, c, ori) !== pvKey) {
          continue;
        }

        applyWallOnBoard(board, r, c, ori);
        const newOppDist = cutsOppEdge ? bfsDistance(oppIdx, oppGoal, board.mask) : oppTrace.dist;
        const newMyDist = cutsMyEdge ? bfsDistance(myIdx, myGoal, board.mask) : myTrace.dist;
        unapplyWallOnBoard(board, r, c, ori);

        // Illegal move check: both pawns must retain a path to goal
        if (newOppDist >= 999 || newMyDist >= 999) continue;

        const oppGain = newOppDist - oppTrace.dist;
        const myCost = newMyDist - myTrace.dist;
        const netGain = oppGain - myCost;

        const k = encodeWallKey(r, c, ori);
        if (k !== pvKey) {
          // Prune obviously unhelpful self-hurting or zero-gain walls unless forcing/chained near opp goal
          if (netGain < 1 && !(oppTrace.dist <= 3 && oppGain >= 1 && myCost === 0)) {
            if (!(nearOpp && chained && oppGain === 0 && myCost === 0 && oppTrace.dist <= 4)) {
              continue;
            }
          }
        }

        const gainPts = netGain * 20 - wallMarginalCost;
        const chainPts = chained ? 6 : 0;
        const trapPts = oppGain >= 3 ? 12 : 0;
        const kBonus = k === pvKey ? 50000 : 0;

        wallCandidates.push({
          key: k,
          isWall: true,
          toIdx: 0,
          r,
          c,
          ori,
          orderScore: kBonus + gainPts + chainPts + trapPts - myCost * 6,
        });
      }
    }
  }

  wallCandidates.sort((a, b) => b.orderScore - a.orderScore);
  const limit = Math.min(maxWalls, wallCandidates.length);
  for (let i = 0; i < limit; i++) {
    list.push(wallCandidates[i]);
  }

  list.sort((a, b) => b.orderScore - a.orderScore);
  return list;
}

function makeMove(board: FastBoard, mv: SearchMove): number {
  const prevPos = board.turn === 0 ? board.p0 : board.p1;
  if (!mv.isWall) {
    if (board.turn === 0) {
      board.hash ^= ZOBRIST_PAWN0[board.p0] ^ ZOBRIST_PAWN0[mv.toIdx];
      board.p0 = mv.toIdx;
    } else {
      board.hash ^= ZOBRIST_PAWN1[board.p1] ^ ZOBRIST_PAWN1[mv.toIdx];
      board.p1 = mv.toIdx;
    }
  } else {
    if (board.turn === 0) {
      board.hash ^= ZOBRIST_WLEFT0[board.w0] ^ ZOBRIST_WLEFT0[board.w0 - 1];
      board.w0--;
    } else {
      board.hash ^= ZOBRIST_WLEFT1[board.w1] ^ ZOBRIST_WLEFT1[board.w1 - 1];
      board.w1--;
    }
    applyWallOnBoard(board, mv.r, mv.c, mv.ori);
  }
  board.turn = board.turn === 0 ? 1 : 0;
  board.hash ^= ZOBRIST_TURN;
  return prevPos;
}

function unmakeMove(board: FastBoard, mv: SearchMove, prevPos: number): void {
  board.hash ^= ZOBRIST_TURN;
  board.turn = board.turn === 0 ? 1 : 0;
  if (!mv.isWall) {
    if (board.turn === 0) {
      board.hash ^= ZOBRIST_PAWN0[board.p0] ^ ZOBRIST_PAWN0[prevPos];
      board.p0 = prevPos;
    } else {
      board.hash ^= ZOBRIST_PAWN1[board.p1] ^ ZOBRIST_PAWN1[prevPos];
      board.p1 = prevPos;
    }
  } else {
    unapplyWallOnBoard(board, mv.r, mv.c, mv.ori);
    if (board.turn === 0) {
      board.w0++;
      board.hash ^= ZOBRIST_WLEFT0[board.w0 - 1] ^ ZOBRIST_WLEFT0[board.w0];
    } else {
      board.w1++;
      board.hash ^= ZOBRIST_WLEFT1[board.w1 - 1] ^ ZOBRIST_WLEFT1[board.w1];
    }
  }
}

function negamax(
  board: FastBoard,
  depth: number,
  alpha: number,
  beta: number,
  ctrl: SearchDeadline,
): number {
  ctrl.nodes++;
  if ((ctrl.nodes & 63) === 0 && performance.now() >= ctrl.stopAt) {
    ctrl.aborted = true;
    return 0;
  }

  const p0Row = (board.p0 / 9) | 0;
  const p1Row = (board.p1 / 9) | 0;
  if (p0Row === 0 || p1Row === 8) {
    return evaluateFast(board, depth);
  }
  if (depth === 0) {
    return evaluateFast(board, 0);
  }

  const alphaOrig = alpha;
  const cached = ctrl.tt.get(board.hash);
  let pvKey = -1;
  if (cached) {
    pvKey = cached.bestKey;
    if (cached.depth >= depth) {
      if (cached.flag === EXACT) return cached.score;
      if (cached.flag === LOWER && cached.score > alpha) alpha = cached.score;
      else if (cached.flag === UPPER && cached.score < beta) beta = cached.score;
      if (alpha >= beta) return cached.score;
    }
  }

  // Tapered wall branching by remaining depth: deep threats seen accurately while fast!
  const maxWalls = depth >= 3 ? 6 : depth === 2 ? 4 : 3;
  const moves = generateOrderedMoves(board, maxWalls, pvKey);
  if (moves.length === 0) {
    return evaluateFast(board, depth);
  }

  let bestScore = -Infinity;
  let bestKey = moves[0].key;

  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i];
    const prevPos = makeMove(board, mv);
    const val = -negamax(board, depth - 1, -beta, -alpha, ctrl);
    unmakeMove(board, mv, prevPos);

    if (ctrl.aborted) return 0;

    if (val > bestScore) {
      bestScore = val;
      bestKey = mv.key;
    }
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }

  let flag = EXACT;
  if (bestScore <= alphaOrig) flag = UPPER;
  else if (bestScore >= beta) flag = LOWER;

  if (ctrl.tt.size < 25000) {
    ctrl.tt.set(board.hash, { depth, flag, score: bestScore, bestKey });
  }

  return bestScore;
}

function toGameAction(mv: SearchMove): GameAction {
  if (!mv.isWall) {
    return {
      type: 'move',
      to: { r: (mv.toIdx / 9) | 0, c: mv.toIdx % 9 },
    };
  }
  return {
    type: 'wall',
    wall: { r: mv.r, c: mv.c, orientation: mv.ori },
  };
}

function pickFastShortestPawnMove(
  board: FastBoard,
  player: Player,
  recentPositions: readonly Position[],
): Position {
  const turn: 0 | 1 = player === 'green' ? 0 : 1;
  const goalRow = getGoalRow(player);
  const moves = getFastPawnMoves(board, turn);
  const recentSet = new Set(recentPositions.slice(-4).map((p) => p.r * 9 + p.c));

  let bestIdx = moves[0];
  let bestScore = Infinity;

  for (let i = 0; i < moves.length; i++) {
    const idx = moves[i];
    const d = bfsDistance(idx, goalRow, board.mask);
    const penalty = recentSet.has(idx) ? 2.5 : 0;
    const center = Math.abs((idx % 9) - 4) * 0.05;
    const score = d + penalty + center;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return { r: (bestIdx / 9) | 0, c: bestIdx % 9 };
}

export const antigravityAgent: BlocadeAgent = {
  id: 'antigravity',
  name: 'Antigravity',
  tagline: 'Grandmaster Iterative Alpha-Beta',
  author: 'Gemini',

  chooseMove(state: GameState, player: Player, ctx: AgentContext): AgentMoveResult {
    const start = performance.now();
    const opp = getOpponent(player);
    const myGoal = getGoalRow(player);
    const oppGoal = getGoalRow(opp);

    const pawnMoves = getValidPawnMoves(state, player);

    // 1. Immediate win check
    const winMove = pawnMoves.find((m) => m.r === myGoal);
    if (winMove) {
      return {
        action: { type: 'move', to: winMove },
        thinkMs: Math.max(1, Math.round(performance.now() - start)),
        note: 'Goal open — winning move',
      };
    }

    const board = buildFastBoard(state);
    const myIdx = player === 'green' ? board.p0 : board.p1;
    const oppIdx = player === 'green' ? board.p1 : board.p0;
    const myDist = bfsDistance(myIdx, myGoal, board.mask);
    const oppDist = bfsDistance(oppIdx, oppGoal, board.mask);

    // 2. Race Sprint: out of walls OR opponent has 0 walls and we win the pure race
    if (state.wallsLeft[player] === 0 || (state.wallsLeft[opp] === 0 && myDist <= oppDist)) {
      const bestMove = pickFastShortestPawnMove(board, player, ctx.recentPositions);
      const nextDist = bfsDistance(bestMove.r * 9 + bestMove.c, myGoal, board.mask);
      return {
        action: { type: 'move', to: bestMove },
        thinkMs: Math.max(1, Math.round(performance.now() - start)),
        note: `Sprint (${nextDist} steps left)`,
      };
    }

    // 3. Opening discipline: advance centrally on first 2 turns before burning walls
    if (state.moveCount < 4 && state.walls.length === 0) {
      const bestOpen = pickFastShortestPawnMove(board, player, ctx.recentPositions);
      return {
        action: { type: 'move', to: bestOpen },
        thinkMs: Math.max(1, Math.round(performance.now() - start)),
        note: 'Opening center push',
      };
    }

    // 4. Iterative Deepening Alpha-Beta (Depth 2 guaranteed, Depth 3–4 within 85ms budget)
    const rootCandidates = generateOrderedMoves(board, 14, -1);
    const recentSet = new Set(ctx.recentPositions.slice(-4).map((p) => p.r * 9 + p.c));

    let bestMove: SearchMove = rootCandidates[0];
    let bestPvKey = rootCandidates[0].key;
    let reachedDepth = 1;

    const tt = new Map<bigint, TTEntry>();
    // Guarantee at least depth 2 completes cleanly even on slow CPUs, then push depth 3 & 4 up to 90ms
    const timeLimitMs = 90;

    for (let depth = 2; depth <= 4; depth++) {
      const ctrl: SearchDeadline = {
        stopAt: depth === 2 ? start + 400 : start + timeLimitMs,
        nodes: 0,
        aborted: false,
        tt,
      };

      // Put previous best move first for maximum alpha-beta pruning
      const ordered = [...rootCandidates].sort((a, b) => {
        if (a.key === bestPvKey) return -1;
        if (b.key === bestPvKey) return 1;
        return b.orderScore - a.orderScore;
      });

      let iterBest = ordered[0];
      let iterScore = -Infinity;
      let alpha = -Infinity;
      const beta = Infinity;

      for (let i = 0; i < ordered.length; i++) {
        const mv = ordered[i];
        const prevPos = makeMove(board, mv);
        let score = -negamax(board, depth - 1, -beta, -alpha, ctrl);
        unmakeMove(board, mv, prevPos);

        if (ctrl.aborted) break;

        // Small tie-breaker to avoid passive loops when scores are identical
        if (!mv.isWall && recentSet.has(mv.toIdx)) {
          score -= 3;
        }

        if (score > iterScore) {
          iterScore = score;
          iterBest = mv;
        }
        if (score > alpha) alpha = score;
      }

      if (ctrl.aborted) break;

      bestMove = iterBest;
      bestPvKey = iterBest.key;
      reachedDepth = depth;

      // Stop early if forced win/loss already proven
      if (Math.abs(iterScore) >= WIN_SCORE - 500) break;
      if (performance.now() - start > 55) break;
    }

    const chosenAction = toGameAction(bestMove);
    const thinkMs = Math.max(1, Math.round(performance.now() - start));

    let nextMyDist = myDist;
    let nextOppDist = oppDist;
    if (!bestMove.isWall) {
      nextMyDist = bfsDistance(bestMove.toIdx, myGoal, board.mask);
    } else {
      applyWallOnBoard(board, bestMove.r, bestMove.c, bestMove.ori);
      nextMyDist = bfsDistance(myIdx, myGoal, board.mask);
      nextOppDist = bfsDistance(oppIdx, oppGoal, board.mask);
      unapplyWallOnBoard(board, bestMove.r, bestMove.c, bestMove.ori);
    }

    let note: string;
    if (chosenAction.type === 'wall') {
      const dmg = nextOppDist - oppDist;
      note =
        dmg >= 2
          ? `D${reachedDepth} Cut (+${dmg} steps) · ${thinkMs}ms`
          : `D${reachedDepth} Trap wall · ${thinkMs}ms`;
    } else if (nextMyDist <= 2) {
      note = `D${reachedDepth} Sprint (${nextMyDist} left) · ${thinkMs}ms`;
    } else {
      note = `D${reachedDepth} Advance (${nextMyDist} vs ${nextOppDist}) · ${thinkMs}ms`;
    }

    return { action: chosenAction, thinkMs, note };
  },
};
