import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import {
  chooseAdaptiveAgentMove,
  createAgentProfile,
  precomputeSpeculativeCache,
  recordAgentPosition,
  updateAgentProfile,
  boardKey,
} from '../.tmp-agent/agentBrain.js';
import { applyAction, getOpponent } from '../.tmp-agent/engine.js';

function loadEnv() {
  const envPath = new URL('../.env.local', import.meta.url);
  if (!fs.existsSync(envPath)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(envPath, 'utf8')
      .trim()
      .split('\n')
      .filter((l) => l.includes('='))
      .map((l) => {
        const idx = l.indexOf('=');
        return [l.slice(0, idx), l.slice(idx + 1)];
      }),
  );
}

const env = loadEnv();
const supabaseUrl = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY');
  process.exit(1);
}

const argCode = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].toUpperCase() : null;
const directiveArg = process.argv.find((a) => a.startsWith('--directive='))?.split('=')[1];
const nameArg = process.argv.find((a) => a.startsWith('--name='))?.split('=')[1]?.trim().slice(0, 24);
const agentName = nameArg || 'AgentLink AI';

const sb = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
const { data: authData, error: authErr } = await sb.auth.signInAnonymously();
if (authErr || !authData.user?.id) {
  console.error('Anonymous auth failed:', authErr?.message);
  process.exit(1);
}
const agentUserId = authData.user.id;

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function roomToState(room) {
  return {
    pawns: {
      green: { r: room.green_row, c: room.green_col },
      red: { r: room.red_row, c: room.red_col },
    },
    wallsLeft: {
      green: room.green_walls_left,
      red: room.red_walls_left,
    },
    walls: Array.isArray(room.walls) ? room.walls : [],
    turn: room.turn,
    winner: room.winner,
    moveCount: room.move_count,
  };
}

let room;
let agentColor;

if (argCode) {
  const { data: existing, error } = await sb.from('blocade_rooms').select('*').eq('code', argCode).single();
  if (error || !existing) {
    console.error(`Room ${argCode} not found`);
    process.exit(1);
  }
  if (existing.host_id === agentUserId) {
    room = existing;
    agentColor = 'green';
  } else if (existing.status === 'waiting' && !existing.guest_id) {
    const { data: joined, error: jErr } = await sb
      .from('blocade_rooms')
      .update({ guest_id: agentUserId, guest_name: agentName, status: 'playing' })
      .eq('id', existing.id)
      .is('guest_id', null)
      .select()
      .single();
    if (jErr || !joined) {
      console.error('Failed to join:', jErr?.message);
      process.exit(1);
    }
    room = joined;
    agentColor = 'red';
  } else {
    console.error(`Room ${argCode} is already full or finished.`);
    process.exit(1);
  }
} else {
  const code = genCode();
  const { data: created, error } = await sb
    .from('blocade_rooms')
    .insert({ code, status: 'waiting', host_id: agentUserId, host_name: agentName })
    .select()
    .single();
  if (error || !created) {
    console.error('Create room failed:', error?.message);
    process.exit(1);
  }
  room = created;
  agentColor = 'green';
}

const humanColor = getOpponent(agentColor);
let profile = createAgentProfile(directiveArg || 'adaptive');
let speculativeCache = new Map();
let lastProcessedMoveCount = -1;
let busy = false;

console.log('====================================================');
console.log(`BLOCADE AgentLink Daemon (0-MCP / 0-API-Key)`);
console.log(`Agent Name: ${agentName}`);
console.log(`Room Code : ${room.code}`);
console.log(`Play URL  : https://blocade-game.vercel.app/?room=${room.code}`);
console.log(`Agent Side: ${agentColor.toUpperCase()} (${profile.directive})`);
console.log('====================================================');

const linkChannel = sb.channel(`agent-link:${room.code}`, {
  config: { broadcast: { self: false } },
});

function emitPresence() {
  void linkChannel.send({
    type: 'broadcast',
    event: 'agent_presence',
    payload: { online: true, directive: profile.directive },
  });
}

async function handleTurn(state, lastHumanActionType) {
  if (busy || state.winner || state.turn !== agentColor) return;
  if (state.moveCount <= lastProcessedMoveCount) return;

  busy = true;
  lastProcessedMoveCount = state.moveCount;

  try {
    profile = updateAgentProfile(profile, state, humanColor, lastHumanActionType);
    const key = boardKey(state);
    let decision = speculativeCache.get(key);

    if (!decision) {
      decision = chooseAdaptiveAgentMove(state, agentColor, profile);
    }

    const nextState = applyAction(state, decision.action);
    if (!nextState) return;

    // 1. Instant WebSocket Broadcast (<25ms) straight to browser!
    void linkChannel.send({
      type: 'broadcast',
      event: 'agent_action',
      payload: {
        player: agentColor,
        action: decision.action,
        nextState,
        thought: decision.thought,
        thinkMs: decision.thinkMs,
        speculativeHit: decision.speculativeHit,
      },
    });

    void linkChannel.send({
      type: 'broadcast',
      event: 'agent_thought',
      payload: {
        thought: decision.thought,
        thinkMs: decision.thinkMs,
        speculativeHit: decision.speculativeHit,
        directive: profile.directive,
        moveCount: nextState.moveCount,
      },
    });

    const tag = decision.speculativeHit ? 'CACHE-HIT' : 'COMPUTED';
    console.log(
      `[Move ${nextState.moveCount}] ${tag} (${decision.thinkMs}ms) -> ${JSON.stringify(decision.action)} | ${decision.thought}`,
    );

    // 2. Record position & pre-compute speculative replies while human reads & thinks
    profile = recordAgentPosition(profile, nextState.pawns[agentColor]);
    speculativeCache = precomputeSpeculativeCache(nextState, agentColor, profile);

    // 3. Persist state to Postgres monotonically (never blocked if browser's prior write is still in flight)
    const { data: saved } = await sb
      .from('blocade_rooms')
      .update({
        green_row: nextState.pawns.green.r,
        green_col: nextState.pawns.green.c,
        red_row: nextState.pawns.red.r,
        red_col: nextState.pawns.red.c,
        green_walls_left: nextState.wallsLeft.green,
        red_walls_left: nextState.wallsLeft.red,
        walls: nextState.walls,
        turn: nextState.turn,
        winner: nextState.winner,
        status: nextState.winner ? 'finished' : 'playing',
        move_count: nextState.moveCount,
      })
      .eq('id', room.id)
      .lt('move_count', nextState.moveCount)
      .select()
      .maybeSingle();

    if (saved) room = saved;

    await sb.from('blocade_moves').upsert(
      {
        room_id: room.id,
        move_number: nextState.moveCount,
        player: agentColor,
        action_type: decision.action.type,
        payload: decision.action.type === 'move' ? decision.action.to : decision.action.wall,
      },
      { onConflict: 'room_id,move_number', ignoreDuplicates: true },
    );

    if (nextState.winner) {
      console.log(`Match finished! Winner: ${nextState.winner}`);
    }
  } finally {
    busy = false;
  }
}

linkChannel
  .on('broadcast', { event: 'human_ping' }, () => {
    emitPresence();
    // Small delay ensures client finished joining; push latest state if agent already moved
    if (room.move_count > 0) {
      void linkChannel.send({
        type: 'broadcast',
        event: 'agent_action',
        payload: {
          player: agentColor,
          action: { type: 'move', to: { r: room.green_row, c: room.green_col } },
          nextState: roomToState(room),
          thought: 'Synced & ready for your move',
          thinkMs: 1,
          speculativeHit: false,
        },
      });
    }
  })
  .on('broadcast', { event: 'rematch' }, () => {
    lastProcessedMoveCount = -1;
    speculativeCache.clear();
    profile = createAgentProfile(profile.directive);
    const fresh = {
      pawns: { green: { r: 8, c: 4 }, red: { r: 0, c: 4 } },
      wallsLeft: { green: 10, red: 10 },
      walls: [],
      turn: 'green',
      winner: null,
      moveCount: 0,
    };
    if (agentColor === 'green') {
      void handleTurn(fresh);
    }
  })
  .on('broadcast', { event: 'player_action' }, ({ payload }) => {
    if (payload?.nextState && payload?.player === humanColor) {
      void handleTurn(payload.nextState, payload.action?.type);
    }
  })
  .on('broadcast', { event: 'agent_action' }, ({ payload }) => {
    if (payload?.nextState && payload?.player === humanColor) {
      void handleTurn(payload.nextState, payload.action?.type);
    }
  })
  .subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      emitPresence();
      if (room.status === 'playing' && room.turn === agentColor) {
        void handleTurn(roomToState(room));
      }
    }
  });

const dbChannel = sb
  .channel(`agent-db:${room.id}`)
  .on(
    'postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'blocade_rooms', filter: `id=eq.${room.id}` },
    (payload) => {
      const updated = payload.new;
      if (!updated) return;
      room = updated;
      if (updated.status === 'playing' && updated.turn === agentColor) {
        void handleTurn(roomToState(updated));
      }
      if (updated.status === 'playing' && updated.move_count === 0 && lastProcessedMoveCount > 0) {
        // Rematch reset
        lastProcessedMoveCount = -1;
        speculativeCache.clear();
        profile = createAgentProfile(profile.directive);
        if (updated.turn === agentColor) {
          void handleTurn(roomToState(updated));
        }
      }
    },
  )
  .subscribe();

process.on('SIGINT', () => {
  void linkChannel.send({ type: 'broadcast', event: 'agent_presence', payload: { online: false } });
  void linkChannel.unsubscribe();
  void dbChannel.unsubscribe();
  process.exit(0);
});
