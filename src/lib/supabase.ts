import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { GameAction, GameState, Player, Wall } from '../game/types.ts';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export interface BlocadeRoomRow {
  id: number;
  code: string;
  status: 'waiting' | 'playing' | 'finished';
  host_id: string;
  host_name: string;
  guest_id: string | null;
  guest_name: string | null;
  green_row: number;
  green_col: number;
  red_row: number;
  red_col: number;
  green_walls_left: number;
  red_walls_left: number;
  walls: Wall[];
  turn: Player;
  winner: Player | null;
  move_count: number;
  created_at: string;
  updated_at: string;
}

export function roomToGameState(room: BlocadeRoomRow): GameState {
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

export async function ensureSignedIn(): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase belum dikonfigurasi.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user?.id) {
    return sessionData.session.user.id;
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) {
    throw new Error(error?.message || 'Gagal autentikasi anonymous ke Supabase.');
  }
  return data.user.id;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function createOnlineRoom(playerName: string): Promise<BlocadeRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const userId = await ensureSignedIn();
  const cleanName = playerName.trim().slice(0, 24) || 'Green';

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode();
    const { data, error } = await supabase
      .from('blocade_rooms')
      .insert({
        code,
        status: 'waiting',
        host_id: userId,
        host_name: cleanName,
      })
      .select()
      .single();

    if (!error && data) {
      return data as BlocadeRoomRow;
    }
    if (error && !error.message.toLowerCase().includes('duplicate')) {
      throw new Error(error.message);
    }
  }
  throw new Error('Gagal membuat kode room unik, coba lagi.');
}

export async function joinOnlineRoom(codeInput: string, playerName: string): Promise<BlocadeRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const userId = await ensureSignedIn();
  const code = codeInput.trim().toUpperCase();
  const cleanName = playerName.trim().slice(0, 24) || 'Red';

  const { data: existing, error: fetchError } = await supabase
    .from('blocade_rooms')
    .select('*')
    .eq('code', code)
    .maybeSingle();

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  // Instant Inline-Card Auto-Create: first player to click an inline duel card creates the room as Host!
  if (!existing) {
    const { data: created, error: createError } = await supabase
      .from('blocade_rooms')
      .insert({
        code,
        status: 'waiting',
        host_id: userId,
        host_name: cleanName,
      })
      .select()
      .single();

    if (!createError && created) {
      return created as BlocadeRoomRow;
    }

    // Handle exact simultaneous click race: another player just created it, so fetch & join!
    const { data: raced } = await supabase
      .from('blocade_rooms')
      .select('*')
      .eq('code', code)
      .single();
    if (!raced) {
      throw new Error(createError?.message || `Room "${code}" tidak ditemukan.`);
    }
    const racedRoom = raced as BlocadeRoomRow;
    if (racedRoom.host_id === userId || racedRoom.guest_id === userId || racedRoom.guest_id !== null) {
      return racedRoom;
    }
    const { data: joinedRaced, error: joinRaceErr } = await supabase
      .from('blocade_rooms')
      .update({
        guest_id: userId,
        guest_name: cleanName,
        status: 'playing',
      })
      .eq('id', racedRoom.id)
      .is('guest_id', null)
      .select()
      .single();
    if (joinRaceErr || !joinedRaced) {
      throw new Error(joinRaceErr?.message || 'Gagal bergabung ke room.');
    }
    return joinedRaced as BlocadeRoomRow;
  }

  const room = existing as BlocadeRoomRow;
  if (room.host_id === userId || room.guest_id === userId) {
    return room;
  }

  if (room.status !== 'waiting' || room.guest_id !== null) {
    // Allow live spectating when a match (e.g. Agent vs Agent) is already running
    return room;
  }

  const { data: updated, error: updateError } = await supabase
    .from('blocade_rooms')
    .update({
      guest_id: userId,
      guest_name: cleanName,
      status: 'playing',
    })
    .eq('id', room.id)
    .is('guest_id', null)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || 'Gagal bergabung ke room.');
  }

  return updated as BlocadeRoomRow;
}

export async function fetchWaitingRooms(): Promise<BlocadeRoomRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('blocade_rooms')
    .select('*')
    .eq('status', 'waiting')
    .order('created_at', { ascending: false })
    .limit(10);

  if (error || !data) return [];
  return data as BlocadeRoomRow[];
}

export async function submitOnlineMove(
  roomId: number,
  expectedMoveCount: number,
  player: Player,
  action: GameAction,
  nextState: GameState,
): Promise<BlocadeRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');

  // Monotonic update first: 1 fast round-trip, never overwrites a faster AgentLink reply
  const { data: updated, error: updateError } = await supabase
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
    .eq('id', roomId)
    .lt('move_count', nextState.moveCount)
    .select()
    .maybeSingle();

  if (updateError) {
    throw new Error(updateError.message);
  }

  // Record move history asynchronously in background (never block turn progression)
  void supabase.from('blocade_moves').upsert(
    {
      room_id: roomId,
      move_number: nextState.moveCount,
      player,
      action_type: action.type,
      payload: action.type === 'move' ? action.to : action.wall,
    },
    { onConflict: 'room_id,move_number', ignoreDuplicates: true },
  );

  if (updated) {
    return updated as BlocadeRoomRow;
  }

  // If 0 rows matched, check whether AgentLink already advanced Postgres past our move_count
  const { data: current, error: fetchErr } = await supabase
    .from('blocade_rooms')
    .select('*')
    .eq('id', roomId)
    .single();

  if (fetchErr || !current) {
    throw new Error(fetchErr?.message || 'Gagal sinkronisasi room.');
  }
  const curRoom = current as BlocadeRoomRow;
  if (curRoom.move_count >= nextState.moveCount) {
    return curRoom;
  }
  if (curRoom.move_count !== expectedMoveCount) {
    throw new Error('State sudah berubah, sinkronkan ulang.');
  }

  throw new Error('Gagal menyimpan langkah ke database.');
}

export async function resetOnlineMatch(room: BlocadeRoomRow): Promise<BlocadeRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await supabase
    .from('blocade_rooms')
    .update({
      green_row: 8,
      green_col: 4,
      red_row: 0,
      red_col: 4,
      green_walls_left: 10,
      red_walls_left: 10,
      walls: [],
      turn: 'green',
      winner: null,
      status: room.guest_id ? 'playing' : 'waiting',
      move_count: 0,
    })
    .eq('id', room.id)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Gagal mereset match.');
  }
  return data as BlocadeRoomRow;
}

export function subscribeToRoom(
  roomId: number,
  onUpdate: (room: BlocadeRoomRow) => void,
): RealtimeChannel | null {
  if (!supabase) return null;
  const client = supabase;

  const channel = client
    .channel(`blocade-room-${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'blocade_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        if (payload.new) {
          onUpdate(payload.new as BlocadeRoomRow);
        }
      },
    )
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        // Catch up any state transition that happened during WebSocket handshake
        const { data } = await client
          .from('blocade_rooms')
          .select('*')
          .eq('id', roomId)
          .single();
        if (data) {
          onUpdate(data as BlocadeRoomRow);
        }
      }
    });

  return channel;
}

export interface BlocadeProfileRow {
  id: number;
  user_id: string;
  telegram_id: number | null;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  xp: number;
  wins: number;
  losses: number;
  matches_played: number;
  streak: number;
  best_streak: number;
  created_at: string;
  updated_at: string;
}

export interface PlayerIdentityInput {
  displayName: string;
  telegramId?: number | null;
  username?: string | null;
  avatarUrl?: string | null;
  hubKey?: string | null;
}

export function levelFromXp(xp: number): {
  level: number;
  title: string;
  currentInLevel: number;
  neededForNext: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 60)) + 1;
  const floorXp = (level - 1) * (level - 1) * 60;
  const nextXp = level * level * 60;
  const neededForNext = Math.max(60, nextXp - floorXp);
  const currentInLevel = safeXp - floorXp;
  const progressPct = Math.min(100, Math.round((currentInLevel / neededForNext) * 100));

  const title =
    level >= 12
      ? 'Legend'
      : level >= 8
        ? 'Grandmaster'
        : level >= 5
          ? 'Strategist'
          : level >= 3
            ? 'Tactician'
            : level >= 2
              ? 'Scout'
              : 'Rookie';

  return { level, title, currentInLevel, neededForNext, progressPct };
}

export async function syncPlayerProfile(
  identity: PlayerIdentityInput,
): Promise<BlocadeProfileRow | null> {
  if (!supabase) return null;
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('upsert_blocade_profile', {
    p_display_name: identity.displayName.trim().slice(0, 32) || 'Player',
    p_telegram_id: identity.telegramId ?? null,
    p_username: identity.username ?? null,
    p_avatar_url: identity.avatarUrl ?? null,
    p_hub_key: identity.hubKey ?? null,
  });
  if (error || !data) return null;
  return data as BlocadeProfileRow;
}

export async function recordMatchXp(params: {
  mode: 'ai' | 'online';
  opponent: string;
  won: boolean;
  identity: PlayerIdentityInput;
}): Promise<{ xpDelta: number; profile: BlocadeProfileRow | null }> {
  if (!supabase) return { xpDelta: 0, profile: null };
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('record_blocade_match_result', {
    p_mode: params.mode,
    p_opponent: params.opponent,
    p_won: params.won,
    p_display_name: params.identity.displayName.trim().slice(0, 32) || 'Player',
    p_telegram_id: params.identity.telegramId ?? null,
    p_username: params.identity.username ?? null,
    p_avatar_url: params.identity.avatarUrl ?? null,
    p_hub_key: params.identity.hubKey ?? null,
  });

  if (error || !data) {
    return { xpDelta: 0, profile: null };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { xpDelta: 0, profile: null };
  return {
    xpDelta: Number(row.xp_delta ?? 0),
    profile: (row.profile as BlocadeProfileRow) ?? null,
  };
}

export async function fetchLeaderboard(limit = 25): Promise<BlocadeProfileRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('blocade_profiles')
    .select('*')
    .order('xp', { ascending: false })
    .order('wins', { ascending: false })
    .order('updated_at', { ascending: true })
    .limit(limit);

  if (error || !data) return [];
  return data as BlocadeProfileRow[];
}
