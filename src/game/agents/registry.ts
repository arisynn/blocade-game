import { antigravityAgent } from './antigravityAgent.js';
import { casualBot } from './casualBot.js';
import { codexAgent } from './codexAgent.js';
import type { BlocadeAgent } from './types.js';

export const BUILT_IN_AGENTS: BlocadeAgent[] = [antigravityAgent, codexAgent, casualBot];

const LEGACY_ID_MAP: Record<string, string> = {
  antigravity: 'tactician',
  codex: 'grandmaster',
};

export function getAgentById(id: string): BlocadeAgent {
  const resolved = LEGACY_ID_MAP[id] ?? id;
  return BUILT_IN_AGENTS.find((a) => a.id === resolved) ?? antigravityAgent;
}
