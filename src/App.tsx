import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, type InputTool } from './components/Board.tsx';
import {
  IconChevronDown,
  IconCpuChip,
  IconHelp,
  IconMovePawn,
  IconReset,
  IconSmart,
  IconUndo,
  IconVolume,
  IconWallH,
  IconWallV,
} from './components/Icons.tsx';
import { McpModal, ModeLobbyModal, RulesModal } from './components/Modals.tsx';
import { chooseAIMove } from './game/ai.ts';
import {
  applyAction,
  createInitialState,
  getGoalRow,
  getValidPawnMoves,
  shortestPathLength,
} from './game/engine.ts';
import { sfx } from './game/sound.ts';
import {
  WALLS_PER_PLAYER,
  type AIDifficulty,
  type GameAction,
  type GameMode,
  type GameState,
  type Orientation,
  type Player,
  type Wall,
} from './game/types.ts';
import {
  createOnlineRoom,
  ensureSignedIn,
  fetchWaitingRooms,
  isSupabaseConfigured,
  joinOnlineRoom,
  resetOnlineMatch,
  roomToGameState,
  submitOnlineMove,
  subscribeToRoom,
  type BlocadeRoomRow,
} from './lib/supabase.ts';

function WallPips({ count, color }: { count: number; color: Player }) {
  return (
    <div className="wall-bars" aria-label={`${count} walls remaining`}>
      {Array.from({ length: WALLS_PER_PLAYER }, (_, i) => (
        <span
          key={i}
          className={`wall-bar ${i < count ? `wall-bar-${color}` : 'wall-bar-used'}`}
        />
      ))}
    </div>
  );
}

export function App() {
  const [mode, setMode] = useState<GameMode>('ai');
  const [difficulty, setDifficulty] = useState<AIDifficulty>('tactical');
  const [history, setHistory] = useState<GameState[]>([createInitialState()]);
  const [inputTool, setInputTool] = useState<InputTool>('auto');
  const [muted, setMuted] = useState(false);
  const [invalidAlert, setInvalidAlert] = useState<{
    r: number;
    c: number;
    orientation: Orientation;
    message: string;
  } | null>(null);

  // Modals
  const [lobbyModalOpen, setLobbyModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  // Online multiplayer state
  const [nickname, setNickname] = useState(() => `Player-${Math.floor(100 + Math.random() * 900)}`);
  const [userId, setUserId] = useState<string | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoom, setActiveRoom] = useState<BlocadeRoomRow | null>(null);
  const [waitingRooms, setWaitingRooms] = useState<BlocadeRoomRow[]>([]);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const invalidTimerRef = useRef<number | null>(null);
  const lastSoundMoveRef = useRef(0);

  const localState = history[history.length - 1];
  const gameState: GameState = useMemo(() => {
    if (mode === 'online' && activeRoom) {
      return roomToGameState(activeRoom);
    }
    return localState;
  }, [mode, activeRoom, localState]);

  const myOnlineColor: Player | null = useMemo(() => {
    if (mode !== 'online' || !activeRoom || !userId) return null;
    if (activeRoom.host_id === userId) return 'green';
    if (activeRoom.guest_id === userId) return 'red';
    return null;
  }, [mode, activeRoom, userId]);

  const canInteract = useMemo(() => {
    if (gameState.winner) return false;
    if (mode === 'ai') return gameState.turn === 'green';
    if (mode === 'local') return true;
    if (mode === 'online') {
      return Boolean(
        activeRoom &&
          activeRoom.status === 'playing' &&
          myOnlineColor &&
          gameState.turn === myOnlineColor,
      );
    }
    return false;
  }, [gameState.winner, gameState.turn, mode, activeRoom, myOnlineColor]);

  const validMoves = useMemo(
    () => (canInteract ? getValidPawnMoves(gameState, gameState.turn) : []),
    [canInteract, gameState],
  );

  const greenDist = useMemo(
    () => shortestPathLength(gameState.pawns.green, getGoalRow('green'), gameState.walls),
    [gameState.pawns.green, gameState.walls],
  );
  const redDist = useMemo(
    () => shortestPathLength(gameState.pawns.red, getGoalRow('red'), gameState.walls),
    [gameState.pawns.red, gameState.walls],
  );

  const showInvalidWall = useCallback((wall: Omit<Wall, 'owner'>, message: string) => {
    sfx.playInvalid();
    setInvalidAlert({ ...wall, message });
    if (invalidTimerRef.current) window.clearTimeout(invalidTimerRef.current);
    invalidTimerRef.current = window.setTimeout(() => setInvalidAlert(null), 1600);
  }, []);

  // Auto-detect ?room=CODE in URL and open lobby/room
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && isSupabaseConfigured) {
      setMode('online');
      setRoomCodeInput(code.toUpperCase());
      setLobbyModalOpen(true);
    }
  }, []);

  // Initialize anonymous Supabase Auth + waiting room list when entering online mode
  useEffect(() => {
    if (mode !== 'online' || !isSupabaseConfigured) return;
    let active = true;
    ensureSignedIn()
      .then((uid) => {
        if (active) setUserId(uid);
        return fetchWaitingRooms();
      })
      .then((rooms) => {
        if (active) setWaitingRooms(rooms);
      })
      .catch((err: Error) => {
        if (active) setOnlineError(err.message);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  // Subscribe to Realtime updates on active online room
  useEffect(() => {
    if (mode !== 'online' || !activeRoom) return;
    const channel = subscribeToRoom(activeRoom.id, (updated) => {
      setActiveRoom(updated);
      if (updated.move_count > lastSoundMoveRef.current) {
        lastSoundMoveRef.current = updated.move_count;
        if (updated.winner) sfx.playWin();
        else sfx.playMove();
      }
    });
    return () => {
      void channel?.unsubscribe();
    };
  }, [mode, activeRoom?.id]);

  // Trigger AI move when it's Red's turn in AI mode
  useEffect(() => {
    if (mode !== 'ai' || localState.winner || localState.turn !== 'red') return;
    const timer = window.setTimeout(() => {
      const aiAction = chooseAIMove(localState, 'red', difficulty);
      if (!aiAction) return;
      const next = applyAction(localState, aiAction);
      if (!next) return;
      if (next.winner) sfx.playWin();
      else if (aiAction.type === 'wall') sfx.playWall();
      else sfx.playMove();
      setHistory((prev) => [...prev, next]);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [mode, localState, difficulty]);

  async function handleAction(action: GameAction) {
    setInvalidAlert(null);
    const next = applyAction(gameState, action);
    if (!next) return;

    if (next.winner) sfx.playWin();
    else if (action.type === 'wall') sfx.playWall();
    else sfx.playMove();

    if (mode === 'online') {
      if (!activeRoom || !myOnlineColor) return;
      const prevRoom = activeRoom;
      lastSoundMoveRef.current = next.moveCount;
      setActiveRoom({
        ...activeRoom,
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
      });
      try {
        const synced = await submitOnlineMove(
          activeRoom.id,
          gameState.moveCount,
          myOnlineColor,
          action,
          next,
        );
        setActiveRoom(synced);
        setOnlineError(null);
      } catch (err) {
        setActiveRoom(prevRoom);
        setOnlineError(err instanceof Error ? err.message : 'Gagal mengirim langkah.');
      }
      return;
    }

    setHistory((prev) => [...prev, next]);
  }

  function handleResetLocal() {
    setHistory([createInitialState()]);
    setInvalidAlert(null);
  }

  function handleUndo() {
    if (mode === 'online') return;
    setInvalidAlert(null);
    setHistory((prev) => {
      if (mode === 'ai') {
        return prev.length > 2 ? prev.slice(0, -2) : [createInitialState()];
      }
      return prev.length > 1 ? prev.slice(0, -1) : prev;
    });
  }

  async function handleCreateRoom() {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const uid = await ensureSignedIn();
      setUserId(uid);
      const room = await createOnlineRoom(nickname);
      lastSoundMoveRef.current = 0;
      setActiveRoom(room);
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Gagal membuat room.');
    } finally {
      setOnlineBusy(false);
    }
  }

  async function handleJoinRoom(codeToJoin?: string) {
    const code = (codeToJoin ?? roomCodeInput).trim().toUpperCase();
    if (!code) {
      setOnlineError('Masukkan kode room terlebih dahulu.');
      return;
    }
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const uid = await ensureSignedIn();
      setUserId(uid);
      const room = await joinOnlineRoom(code, nickname);
      lastSoundMoveRef.current = room.move_count;
      setActiveRoom(room);
      setLobbyModalOpen(false);
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      window.history.replaceState({}, '', url.toString());
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Gagal masuk room.');
    } finally {
      setOnlineBusy(false);
    }
  }

  async function handleOnlineRematch() {
    if (!activeRoom) return;
    setOnlineBusy(true);
    try {
      const reset = await resetOnlineMatch(activeRoom);
      lastSoundMoveRef.current = 0;
      setActiveRoom(reset);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Gagal rematch.');
    } finally {
      setOnlineBusy(false);
    }
  }

  function handleCopyInvite() {
    if (!activeRoom) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${activeRoom.code}`;
    void navigator.clipboard.writeText(shareUrl);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  }

  function handleLeaveRoom() {
    setActiveRoom(null);
    setOnlineError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    void fetchWaitingRooms().then(setWaitingRooms);
  }

  function toggleMute() {
    sfx.muted = !muted;
    setMuted(!muted);
  }

  const modeBadgeLabel =
    mode === 'ai'
      ? `Vs Bot (${difficulty === 'tactical' ? 'Hard' : 'Casual'})`
      : mode === 'local'
        ? '2P Local'
        : activeRoom
          ? `Online · ${activeRoom.code}`
          : 'Online Lobby';

  return (
    <div className="game-viewport">
      <div className="ambient-backdrop" aria-hidden="true">
        <div className="ambient-orb orb-green" />
        <div className="ambient-orb orb-red" />
      </div>

      {/* Slim Top Arcade Bar */}
      <header className="slim-header">
        <div className="header-left">
          <div className="brand-mark">
            <span className="mini-pawn mini-green" />
            <span className="mini-pawn mini-red" />
          </div>
          <button
            type="button"
            className="mode-pill-btn"
            onClick={() => setLobbyModalOpen(true)}
            title="Switch game mode or open online lobby"
          >
            <span className="pill-dot" />
            <span>{modeBadgeLabel}</span>
            <IconChevronDown />
          </button>
        </div>

        <div className="header-right">
          <button
            type="button"
            className="header-chip-btn"
            onClick={() => setMcpModalOpen(true)}
            title="Connect an AI agent via MCP to play together"
          >
            <IconCpuChip />
            <span>AI MCP</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setRulesModalOpen(true)}
            title="How to play"
            aria-label="How to play"
          >
            <IconHelp />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            <IconVolume muted={muted} />
          </button>
        </div>
      </header>

      {/* Center Single-Screen Game Stage */}
      <main className="stage-center">
        {/* Rival HUD Strip */}
        <div className={`fighter-strip ${gameState.turn === 'red' && !gameState.winner ? 'strip-active-red' : ''}`}>
          <div className="fighter-meta">
            <span className="dot dot-red" />
            <span className="fighter-name">
              {mode === 'ai'
                ? `Bot AI (${difficulty === 'tactical' ? 'Hard' : 'Casual'})`
                : mode === 'online'
                  ? activeRoom?.guest_name || 'Waiting Rival...'
                  : 'Red Player'}
            </span>
            <span className="step-pill">{redDist} steps</span>
          </div>
          <WallPips count={gameState.wallsLeft.red} color="red" />
        </div>

        <Board
          state={gameState}
          validMoves={validMoves}
          canInteract={canInteract}
          localPlayerLabel={
            mode === 'online' ? (myOnlineColor ?? undefined) : mode === 'ai' ? 'green' : undefined
          }
          inputTool={inputTool}
          invalidAlert={invalidAlert}
          greenDist={greenDist}
          redDist={redDist}
          onAction={handleAction}
          onInvalidWall={showInvalidWall}
          onRematch={mode === 'online' ? handleOnlineRematch : handleResetLocal}
          onOpenModes={() => setLobbyModalOpen(true)}
        />

        {/* Player HUD Strip */}
        <div className={`fighter-strip ${gameState.turn === 'green' && !gameState.winner ? 'strip-active-green' : ''}`}>
          <div className="fighter-meta">
            <span className="dot dot-green" />
            <span className="fighter-name">
              {mode === 'ai'
                ? 'You (Green)'
                : mode === 'online'
                  ? activeRoom?.host_name || 'Green'
                  : 'Green Player'}
            </span>
            <span className="step-pill">{greenDist} steps</span>
          </div>
          <WallPips count={gameState.wallsLeft.green} color="green" />
        </div>
      </main>

      {/* Bottom Compact Action Dock */}
      <footer className="bottom-dock">
        <div className="dock-segmented" role="group" aria-label="Action mode">
          <button
            type="button"
            className={`dock-btn ${inputTool === 'auto' ? 'active' : ''}`}
            onClick={() => setInputTool('auto')}
            title="Smart tap: tap tiles to move or grooves to place walls"
          >
            <IconSmart />
            <span>Auto</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${inputTool === 'move' ? 'active' : ''}`}
            onClick={() => setInputTool('move')}
            title="Move pawn only"
          >
            <IconMovePawn />
            <span>Move</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${inputTool === 'wall-h' ? 'active' : ''}`}
            onClick={() => setInputTool('wall-h')}
            title="Place horizontal blockade"
          >
            <IconWallH />
            <span>H-Wall</span>
          </button>
          <button
            type="button"
            className={`dock-btn ${inputTool === 'wall-v' ? 'active' : ''}`}
            onClick={() => setInputTool('wall-v')}
            title="Place vertical blockade"
          >
            <IconWallV />
            <span>V-Wall</span>
          </button>
        </div>

        <div className="dock-utility">
          {mode === 'online' ? (
            activeRoom ? (
              <button type="button" className="dock-util-btn" onClick={handleCopyInvite}>
                {copiedCode ? 'Copied' : activeRoom.code}
              </button>
            ) : (
              <button type="button" className="btn-primary dock-util-btn" onClick={() => setLobbyModalOpen(true)}>
                Lobby
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                className="dock-util-icon"
                onClick={handleUndo}
                disabled={history.length <= 1}
                title="Undo"
                aria-label="Undo"
              >
                <IconUndo />
              </button>
              <button
                type="button"
                className="dock-util-icon"
                onClick={handleResetLocal}
                title="Reset match"
                aria-label="Reset match"
              >
                <IconReset />
              </button>
            </>
          )}
        </div>
      </footer>

      {/* Popup Modals */}
      <ModeLobbyModal
        open={lobbyModalOpen}
        onClose={() => setLobbyModalOpen(false)}
        mode={mode}
        difficulty={difficulty}
        onSelectMode={(m) => {
          setMode(m);
          if (m !== 'online') setInvalidAlert(null);
        }}
        onSelectDifficulty={setDifficulty}
        isSupabaseConfigured={isSupabaseConfigured}
        nickname={nickname}
        onNicknameChange={setNickname}
        roomCodeInput={roomCodeInput}
        onRoomCodeChange={setRoomCodeInput}
        activeRoom={activeRoom}
        waitingRooms={waitingRooms}
        onlineBusy={onlineBusy}
        onlineError={onlineError}
        copiedCode={copiedCode}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onRefreshRooms={() => void fetchWaitingRooms().then(setWaitingRooms)}
        onCopyInvite={handleCopyInvite}
        onLeaveRoom={handleLeaveRoom}
        onRematchOnline={handleOnlineRematch}
        onOpenMcp={() => {
          setLobbyModalOpen(false);
          setMcpModalOpen(true);
        }}
      />

      <McpModal
        open={mcpModalOpen}
        onClose={() => setMcpModalOpen(false)}
        activeRoomCode={activeRoom?.code}
      />

      <RulesModal open={rulesModalOpen} onClose={() => setRulesModalOpen(false)} />
    </div>
  );
}
