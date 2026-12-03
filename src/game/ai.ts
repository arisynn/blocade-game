import { antigravityAgent } from './agents/antigravityAgent.js';
import { casualBot } from './agents/casualBot.js';
import type { AIDifficulty, GameAction, GameState, Player } from './types.js';

export function chooseAIMove(
  state: GameState,
  aiPlayer: Player = state.turn,
  difficulty: AIDifficulty = 'tactical',
): GameAction | null {
  if (state.winner || state.turn !== aiPlayer) return null;
  const agent = difficulty === 'tactical' ? antigravityAgent : casualBot;
  return agent.chooseMove(state, aiPlayer, { recentPositions: [], moveHistory: [] }).action;
}
