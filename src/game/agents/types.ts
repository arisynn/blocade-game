import type { GameAction, GameState, Player, Position } from '../types.js';

export interface AgentContext {
  recentPositions: Position[];
  moveHistory: GameAction[];
}

export interface AgentMoveResult {
  action: GameAction;
  thinkMs: number;
  note: string;
}

export interface BlocadeAgent {
  id: string;
  name: string;
  tagline: string;
  author: string;
  chooseMove: (state: GameState, player: Player, ctx: AgentContext) => AgentMoveResult;
}
