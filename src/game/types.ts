export const GRID_SIZE = 9;
export const WALLS_PER_PLAYER = 10;

export type Player = 'green' | 'red';
export type Orientation = 'h' | 'v';

export interface Position {
  r: number;
  c: number;
}

export interface Wall {
  r: number; // 0..7 (gap after row r for 'h', top row of 2-cell span for 'v')
  c: number; // 0..7 (left col of 2-cell span for 'h', gap after col c for 'v')
  orientation: Orientation;
  owner: Player;
}

export interface GameState {
  pawns: Record<Player, Position>;
  wallsLeft: Record<Player, number>;
  walls: Wall[];
  turn: Player;
  winner: Player | null;
  moveCount: number;
}

export type GameAction =
  | { type: 'move'; to: Position }
  | { type: 'wall'; wall: Omit<Wall, 'owner'> };

export type WallInvalidReason = 'no-walls' | 'out-of-bounds' | 'overlap' | 'crossing' | 'no-path';

export interface WallValidation {
  valid: boolean;
  reason?: WallInvalidReason;
}

export type GameMode = 'ai' | 'arena' | 'local' | 'online';
export type AIDifficulty = 'casual' | 'tactical';
