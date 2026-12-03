import type { RealtimeChannel } from '@supabase/supabase-js';
import type { GameAction, GameState, Player } from '../game/types.js';
import { supabase } from './supabase.js';

export interface AgentThoughtPacket {
  thought: string;
  thinkMs: number;
  speculativeHit: boolean;
  directive: string;
  moveCount: number;
}

export interface AgentActionPacket {
  player: Player;
  action: GameAction;
  nextState: GameState;
  thought: string;
  thinkMs: number;
  speculativeHit: boolean;
}

export interface AgentLinkHandle {
  emitPlayerAction: (packet: {
    player: Player;
    action: GameAction;
    nextState: GameState;
  }) => void;
  emitRematch: () => void;
  close: () => void;
}

export function connectAgentLink(
  roomCode: string,
  handlers: {
    onAgentOnline?: (online: boolean, directive?: string) => void;
    onAgentAction?: (packet: AgentActionPacket) => void;
    onAgentThought?: (packet: AgentThoughtPacket) => void;
  },
): AgentLinkHandle | null {
  if (!supabase) return null;

  const channel: RealtimeChannel = supabase.channel(`agent-link:${roomCode.toUpperCase()}`, {
    config: {
      broadcast: { self: false },
    },
  });

  channel
    .on('broadcast', { event: 'agent_presence' }, ({ payload }) => {
      handlers.onAgentOnline?.(Boolean(payload?.online), payload?.directive as string | undefined);
    })
    .on('broadcast', { event: 'agent_action' }, ({ payload }) => {
      if (payload?.nextState && payload?.action) {
        handlers.onAgentAction?.(payload as AgentActionPacket);
      }
    })
    .on('broadcast', { event: 'agent_thought' }, ({ payload }) => {
      if (payload?.thought) {
        handlers.onAgentThought?.(payload as AgentThoughtPacket);
      }
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void channel.send({
          type: 'broadcast',
          event: 'human_ping',
          payload: { ts: Date.now() },
        });
      }
    });

  return {
    emitPlayerAction(packet) {
      void channel.send({
        type: 'broadcast',
        event: 'player_action',
        payload: packet,
      });
    },
    emitRematch() {
      void channel.send({
        type: 'broadcast',
        event: 'rematch',
        payload: { ts: Date.now() },
      });
    },
    close() {
      void channel.unsubscribe();
    },
  };
}
