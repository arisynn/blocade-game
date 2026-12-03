import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  applyAction,
  getGoalRow,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from '../src/game/engine.ts';
import {
  GRID_SIZE,
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
  type Wall,
} from '../src/game/types.ts';

interface RoomRow {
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
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

function getServerSupabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Server missing SUPABASE_URL or SUPABASE_SECRET_KEY');
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function toGameState(room: RoomRow): GameState {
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

function renderAsciiBoard(state: GameState): string {
  const lines: string[] = ['    0   1   2   3   4   5   6   7   8'];
  for (let r = 0; r < GRID_SIZE; r++) {
    let rowStr = `${r} `;
    for (let c = 0; c < GRID_SIZE; c++) {
      const isG = state.pawns.green.r === r && state.pawns.green.c === c;
      const isR = state.pawns.red.r === r && state.pawns.red.c === c;
      const cell = isG ? ' G ' : isR ? ' R ' : ' · ';
      rowStr += cell;
      if (c < GRID_SIZE - 1) {
        const hasV = state.walls.some(
          (w) => w.orientation === 'v' && w.c === c && (w.r === r || w.r === r - 1),
        );
        rowStr += hasV ? '┃' : ' ';
      }
    }
    lines.push(rowStr);
    if (r < GRID_SIZE - 1) {
      let gapStr = '  ';
      for (let c = 0; c < GRID_SIZE; c++) {
        const hasH = state.walls.some(
          (w) => w.orientation === 'h' && w.r === r && (w.c === c || w.c === c - 1),
        );
        gapStr += hasH ? '━━━' : '   ';
        if (c < GRID_SIZE - 1) gapStr += '+';
      }
      lines.push(gapStr);
    }
  }
  return lines.join('\n');
}

function formatStatePayload(room: RoomRow, note?: string) {
  const state = toGameState(room);
  const validMoves = state.winner ? [] : getValidPawnMoves(state, state.turn);
  return {
    ...(note ? { note } : {}),
    room_code: room.code,
    status: room.status,
    whose_turn: room.turn,
    winner: room.winner,
    move_count: room.move_count,
    players: {
      green: { name: room.host_name, pos: state.pawns.green, goal_row: 0, walls_left: state.wallsLeft.green, shortest_path: shortestPathLength(state.pawns.green, getGoalRow('green'), state.walls) },
      red: { name: room.guest_name, pos: state.pawns.red, goal_row: 8, walls_left: state.wallsLeft.red, shortest_path: shortestPathLength(state.pawns.red, getGoalRow('red'), state.walls) },
    },
    valid_pawn_moves_for_turn: validMoves,
    walls: state.walls,
    ascii_board: renderAsciiBoard(state),
  };
}

function genCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

const TOOLS = [
  {
    name: 'list_waiting_rooms',
    description: 'List open BLOCADE multiplayer rooms waiting for an opponent to join.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_room',
    description: 'Create a new BLOCADE room as Green (host) and return the room code and shareable URL for a human player to join.',
    inputSchema: {
      type: 'object',
      properties: {
        agent_name: { type: 'string', description: 'Display name for the AI player (max 24 chars).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'join_room',
    description: 'Join an existing waiting BLOCADE room by 6-character code as Red (guest).',
    inputSchema: {
      type: 'object',
      properties: {
        room_code: { type: 'string', description: '6-character room code (e.g. K7M9P2).' },
        agent_name: { type: 'string', description: 'Display name for the AI player (default: AI (MCP)).' },
      },
      required: ['room_code'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_game_state',
    description: 'Get the current 9x9 board state, ASCII map, pawn coordinates, remaining walls, legal pawn moves, and whose turn it is.',
    inputSchema: {
      type: 'object',
      properties: {
        room_code: { type: 'string', description: '6-character room code.' },
      },
      required: ['room_code'],
      additionalProperties: false,
    },
  },
  {
    name: 'make_move',
    description: 'Execute a move (step/jump pawn to row, col) or place a 2-cell wall (row 0..7, col 0..7, orientation h|v) for the active player.',
    inputSchema: {
      type: 'object',
      properties: {
        room_code: { type: 'string', description: '6-character room code.' },
        player: { type: 'string', enum: ['green', 'red'], description: 'Color you are playing as (green or red).' },
        action: { type: 'string', enum: ['move', 'wall'], description: 'Whether to move your pawn or place a wall.' },
        row: { type: 'integer', minimum: 0, maximum: 8, description: 'Target row (0..8 for move, 0..7 for wall).' },
        col: { type: 'integer', minimum: 0, maximum: 8, description: 'Target column (0..8 for move, 0..7 for wall).' },
        orientation: { type: 'string', enum: ['h', 'v'], description: 'Required when action is wall: h (horizontal) or v (vertical).' },
      },
      required: ['room_code', 'player', 'action', 'row', 'col'],
      additionalProperties: false,
    },
  },
];

async function handleToolCall(name: string, args: Record<string, unknown>) {
  const sb = getServerSupabase();

  if (name === 'list_waiting_rooms') {
    const { data, error } = await sb
      .from('blocade_rooms')
      .select('code, host_name, status, created_at')
      .eq('status', 'waiting')
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return { waiting_rooms: data ?? [] };
  }

  if (name === 'create_room') {
    const agentName = String(args.agent_name || 'AI (MCP)').trim().slice(0, 24) || 'AI (MCP)';
    const hostId = randomUUID();
    const code = genCode();
    const { data, error } = await sb
      .from('blocade_rooms')
      .insert({
        code,
        status: 'waiting',
        host_id: hostId,
        host_name: agentName,
      })
      .select()
      .single();
    if (error || !data) throw new Error(error?.message || 'Failed to create room');
    const room = data as RoomRow;
    return {
      player_color: 'green',
      agent_id: hostId,
      play_url: `https://blocade-game.vercel.app/?room=${room.code}`,
      ...formatStatePayload(room, 'Room created! Share the room_code or play_url with your human opponent.'),
    };
  }

  if (name === 'join_room') {
    const code = String(args.room_code || '').trim().toUpperCase();
    const agentName = String(args.agent_name || 'AI (MCP)').trim().slice(0, 24) || 'AI (MCP)';
    const { data: existing, error: fetchErr } = await sb
      .from('blocade_rooms')
      .select('*')
      .eq('code', code)
      .single();
    if (fetchErr || !existing) throw new Error(`Room ${code} not found`);
    const room = existing as RoomRow;
    if (room.status !== 'waiting' || room.guest_id !== null) {
      throw new Error(`Room ${code} is not open to join (status: ${room.status})`);
    }
    const guestId = randomUUID();
    const { data: updated, error: updErr } = await sb
      .from('blocade_rooms')
      .update({
        guest_id: guestId,
        guest_name: agentName,
        status: 'playing',
      })
      .eq('id', room.id)
      .is('guest_id', null)
      .select()
      .single();
    if (updErr || !updated) throw new Error(updErr?.message || 'Failed to join room');
    return {
      player_color: 'red',
      agent_id: guestId,
      ...formatStatePayload(updated as RoomRow, 'Joined as Red! Wait for Green to make the first move if turn is green.'),
    };
  }

  if (name === 'get_game_state') {
    const code = String(args.room_code || '').trim().toUpperCase();
    const { data, error } = await sb
      .from('blocade_rooms')
      .select('*')
      .eq('code', code)
      .single();
    if (error || !data) throw new Error(`Room ${code} not found`);
    return formatStatePayload(data as RoomRow);
  }

  if (name === 'make_move') {
    const code = String(args.room_code || '').trim().toUpperCase();
    const player = args.player as Player;
    const actionType = args.action as 'move' | 'wall';
    const row = Number(args.row);
    const col = Number(args.col);

    const { data, error } = await sb
      .from('blocade_rooms')
      .select('*')
      .eq('code', code)
      .single();
    if (error || !data) throw new Error(`Room ${code} not found`);
    const room = data as RoomRow;

    if (room.status !== 'playing') {
      throw new Error(`Match is not active (status: ${room.status})`);
    }
    if (room.turn !== player) {
      throw new Error(`Not ${player}'s turn (current turn: ${room.turn})`);
    }

    const state = toGameState(room);
    let gameAction: GameAction;
    if (actionType === 'move') {
      gameAction = { type: 'move', to: { r: row, c: col } };
    } else {
      const orientation = args.orientation as Orientation;
      if (orientation !== 'h' && orientation !== 'v') {
        throw new Error('orientation must be "h" or "v" for wall actions');
      }
      const wall = { r: row, c: col, orientation };
      const check = validateWallPlacement(state, wall, player);
      if (!check.valid) {
        throw new Error(`Invalid wall placement (${check.reason})`);
      }
      gameAction = { type: 'wall', wall };
    }

    const next = applyAction(state, gameAction);
    if (!next) {
      throw new Error('Illegal move! Call get_game_state to inspect valid_pawn_moves_for_turn.');
    }

    const { data: updated, error: updErr } = await sb
      .from('blocade_rooms')
      .update({
        green_row: next.pawns.green.r,
        green_col: next.pawns.green.c,
        red_row: next.pawns.red.r,
        red_col: next.pawns.red.c,
        green_walls_left: next.wallsLeft.green,
        red_walls_left: next.wallsLeft.red,
        walls: next.walls,
        turn: next.turn,
        winner: next.winner,
        status: next.winner ? 'finished' : 'playing',
        move_count: next.moveCount,
      })
      .eq('id', room.id)
      .eq('move_count', room.move_count)
      .select()
      .single();

    if (updErr || !updated) {
      throw new Error(updErr?.message || 'Concurrent update conflict, fetch state and retry.');
    }

    await sb.from('blocade_moves').insert({
      room_id: room.id,
      move_number: next.moveCount,
      player,
      action_type: gameAction.type,
      payload: gameAction.type === 'move' ? gameAction.to : gameAction.wall,
    });

    return formatStatePayload(updated as RoomRow, next.winner ? `${next.winner} wins!` : 'Move applied.');
  }

  throw new Error(`Unknown tool: ${name}`);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return Response.json(
    {
      name: 'blocade-mcp',
      version: '1.0.0',
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      tools: TOOLS.map((t) => t.name),
    },
    { headers: CORS_HEADERS },
  );
}

export async function POST(request: Request) {
  const sessionId = request.headers.get('mcp-session-id') || randomUUID();
  const headers = {
    ...CORS_HEADERS,
    'Content-Type': 'application/json',
    'Mcp-Session-Id': sessionId,
  };

  let body: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers },
    );
  }

  const id = body.id ?? null;
  const method = body.method;

  if (method === 'notifications/initialized') {
    return new Response(null, { status: 202, headers });
  }

  if (method === 'ping') {
    return Response.json({ jsonrpc: '2.0', id, result: {} }, { headers });
  }

  if (method === 'initialize') {
    return Response.json(
      {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'blocade-mcp', version: '1.0.0' },
        },
      },
      { headers },
    );
  }

  if (method === 'tools/list') {
    return Response.json({ jsonrpc: '2.0', id, result: { tools: TOOLS } }, { headers });
  }

  if (method === 'tools/call') {
    const params = (body.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
    try {
      const payload = await handleToolCall(params.name || '', params.arguments ?? {});
      return Response.json(
        {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
          },
        },
        { headers },
      );
    } catch (err) {
      console.error('MCP tool error:', err);
      const message = err instanceof Error ? err.message : 'Tool execution error';
      return Response.json(
        {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: message }],
          },
        },
        { headers },
      );
    }
  }

  return Response.json(
    { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } },
    { status: 400, headers },
  );
}
