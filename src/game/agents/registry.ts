import { antigravityAgent } from './antigravityAgent.js';
import { casualBot } from './casualBot.js';
import { codexAgent } from './codexAgent.js';
import type { BlocadeAgent } from './types.js';

export const BUILT_IN_AGENTS: BlocadeAgent[] = [antigravityAgent, codexAgent, casualBot];

export function getAgentById(id: string): BlocadeAgent {
  return BUILT_IN_AGENTS.find((a) => a.id === id) ?? antigravityAgent;
}
