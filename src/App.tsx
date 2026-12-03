import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, type InputTool } from './components/Board.js';
import {
  IconArena,
  IconChevronDown,
  IconHelp,
  IconMovePawn,
  IconPause,
  IconPlay,
  IconReset,
  IconSmart,
  IconUndo,
  IconVolume,
  IconWallH,
  IconWallV,
} from './components/Icons.js';
import { ModeLobbyModal, RulesModal } from './components/Modals.js';
import { getAgentById } from './game/agents/registry.js';
import {
  applyAction,
  createInitialState,
  getGoalRow,
  getValidPawnMoves,
  shortestPathLength,
} from './game/engine.js';
import { sfx } from './game/sound.js';
import {
  WALLS_PER_PLAYER,
  type GameAction,
  type GameMode,
  type GameState,
  type Orientation,
  type Player,
  type Position,
  type Wall,
} from './game/types.js';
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
} from './lib/supabase.js';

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
  const [selectedAgentId, setSelectedAgentId] = useState('antigravity');
  const [arenaGreenId, setArenaGreenId] = useState('antigravity');
  const [arenaRedId, setArenaRedId] = useState('casual');
  const [arenaSpeedMs, setArenaSpeedMs] = useState(450);
  const [arenaPaused, setArenaPaused] = useState(false);

  const [history, setHistory] = useState<GameState[]>([createInitialState()]);
  const [moveHistory, setMoveHistory] = useState<GameAction[]>([]);
  const [inputTool, setInputTool] = useState<InputTool>('auto');
  const [muted, setMuted] = useState(false);
  const [invalidAlert, setInvalidAlert] = useState<{
    r: number;
    c: number;
    orientation: Orientation;
    message: string;
  } | null>(null);
  const [agentNotes, setAgentNotes] = useState<{ green?: string; red?: string }>({});

  // Modals
  const [lobbyModalOpen, setLobbyModalOpen] = useState(false);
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
  const recentPosRef = useRef<{ green: Position[]; red: Position[] }>({
    green: [{ r: 8, c: 4 }],
    red: [{ r: 0, c: 4 }],
  });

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
    if (mode === 'arena') return false;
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

  const selectedAgent = useMemo(() => getAgentById(selectedAgentId), [selectedAgentId]);
  const arenaGreenAgent = useMemo(() => getAgentById(arenaGreenId), [arenaGreenId]);
  const arenaRedAgent = useMemo(() => getAgentById(arenaRedId), [arenaRedId]);

  const showInvalidWall = useCallback((wall: Omit<Wall, 'owner'>, message: string) => {
    sfx.playInvalid();
    setInvalidAlert({ ...wall, message });
    if (invalidTimerRef.current) window.clearTimeout(invalidTimerRef.current);
    invalidTimerRef.current = window.setTimeout(() => setInvalidAlert(null), 1600);
  }, []);

  // Auto-detect ?room=CODE in URL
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

  // Subscribe to Realtime DB updates on active online room
  useEffect(() => {
    if (mode !== 'online' || !activeRoom) return;
    const channel = subscribeToRoom(activeRoom.id, (updated) => {
      setActiveRoom((prev) => {
        if (prev && updated.move_count < prev.move_count && updated.move_count !== 0) {
          return prev;
        }
        return updated;
      });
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

  // Built-in Agent turn execution (both Vs Agent mode and Agent Arena AI-vs-AI mode)
  useEffect(() => {
    if (localState.winner) return;
    if (mode !== 'ai' && mode !== 'arena') return;
    if (mode === 'ai' && localState.turn !== 'red') return;
    if (mode === 'arena' && arenaPaused) return;

    const activePlayer = localState.turn;
    const agent =
      mode === 'ai'
        ? selectedAgent
        : activePlayer === 'green'
          ? arenaGreenAgent
          : arenaRedAgent;

    const delay = mode === 'arena' ? arenaSpeedMs : 140;
    const timer = window.setTimeout(() => {
      const result = agent.chooseMove(localState, activePlayer, {
        recentPositions: recentPosRef.current[activePlayer],
        moveHistory,
      });
      const next = applyAction(localState, result.action);
      if (!next) return;

      recentPosRef.current[activePlayer] = [
        ...recentPosRef.current[activePlayer],
        next.pawns[activePlayer],
      ].slice(-6);

      if (next.winner) sfx.playWin();
      else if (result.action.type === 'wall') sfx.playWall();
      else sfx.playMove();

      setAgentNotes((prev) => ({ ...prev, [activePlayer]: result.note }));
      setMoveHistory((prev) => [...prev, result.action]);
      setHistory((prev) => [...prev, next]);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    mode,
    localState,
    arenaPaused,
    arenaSpeedMs,
    selectedAgent,
    arenaGreenAgent,
    arenaRedAgent,
    moveHistory,
  ]);

  async function handleAction(action: GameAction) {
    setInvalidAlert(null);
    const next = applyAction(gameState, action);
    if (!next) return;

    if (next.winner) sfx.playWin();
    else if (action.type === 'wall') sfx.playWall();
    else sfx.playMove();

    if (mode === 'online') {
      if (!activeRoom || !myOnlineColor) return;
      if (activeRoom.turn !== myOnlineColor) return;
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
        setActiveRoom((cur) => (cur && cur.move_count > synced.move_count ? cur : synced));
        setOnlineError(null);
      } catch (err) {
        setActiveRoom((cur) => (cur && cur.move_count > next.moveCount ? cur : prevRoom));
        setOnlineError(err instanceof Error ? err.message : 'Gagal mengirim langkah.');
      }
      return;
    }

    const activePlayer = gameState.turn;
    recentPosRef.current[activePlayer] = [
      ...recentPosRef.current[activePlayer],
      next.pawns[activePlayer],
    ].slice(-6);
    setMoveHistory((prev) => [...prev, action]);
    setHistory((prev) => [...prev, next]);
  }

  function handleResetLocal() {
    setHistory([createInitialState()]);
    setMoveHistory([]);
    setInvalidAlert(null);
    setAgentNotes({});
    setArenaPaused(false);
    recentPosRef.current = { green: [{ r: 8, c: 4 }], red: [{ r: 0, c: 4 }] };
  }

  function handleUndo() {
    if (mode === 'online' || mode === 'arena') return;
    setInvalidAlert(null);
    setHistory((prev) => {
      if (mode === 'ai') {
        return prev.length > 2 ? prev.slice(0, -2) : [createInitialState()];
      }
      return prev.length > 1 ? prev.slice(0, -1) : prev;
    });
    setMoveHistory((prev) => (mode === 'ai' ? prev.slice(0, -2) : prev.slice(0, -1)));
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
      ? `Vs ${selectedAgent.name}`
      : mode === 'arena'
        ? `${arenaGreenAgent.name} vs ${arenaRedAgent.name}`
        : mode === 'local'
          ? '2P Local'
          : activeRoom
            ? myOnlineColor
              ? `Online · ${activeRoom.code}`
              : `Watching · ${activeRoom.code}`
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
            title="Switch game mode or open AI Arena / Online lobby"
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
            onClick={() => {
              setMode('arena');
              setLobbyModalOpen(true);
            }}
            title="Agent vs Agent Arena"
          >
            <IconArena size={14} />
            <span>Arena</span>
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
        {/* Rival / Top Fighter HUD Strip */}
        <div className={`fighter-strip ${gameState.turn === 'red' && !gameState.winner ? 'strip-active-red' : ''}`}>
          <div className="fighter-meta">
            <span className="dot dot-red" />
            <div className="fighter-text-col">
              <div className="fighter-name-row">
                <span className="fighter-name">
                  {mode === 'ai'
                    ? selectedAgent.name
                    : mode === 'arena'
                      ? arenaRedAgent.name
                      : mode === 'online'
                        ? activeRoom?.guest_name || 'Waiting Rival...'
                        : 'Red Player'}
                </span>
                <span className="step-pill">{redDist} steps</span>
              </div>
              {agentNotes.red && (mode === 'ai' || mode === 'arena') && (
                <div className="agent-thought-line">{agentNotes.red}</div>
              )}
            </div>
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

        {/* Bottom Fighter HUD Strip */}
        <div className={`fighter-strip ${gameState.turn === 'green' && !gameState.winner ? 'strip-active-green' : ''}`}>
          <div className="fighter-meta">
            <span className="dot dot-green" />
            <div className="fighter-text-col">
              <div className="fighter-name-row">
                <span className="fighter-name">
                  {mode === 'ai'
                    ? 'You (Green)'
                    : mode === 'arena'
                      ? arenaGreenAgent.name
                      : mode === 'online'
                        ? activeRoom?.host_name || 'Green'
                        : 'Green Player'}
                </span>
                <span className="step-pill">{greenDist} steps</span>
              </div>
              {agentNotes.green && mode === 'arena' && (
                <div className="agent-thought-line hit">{agentNotes.green}</div>
              )}
            </div>
          </div>
          <WallPips count={gameState.wallsLeft.green} color="green" />
        </div>
      </main>

      {/* Bottom Compact Action Dock */}
      <footer className="bottom-dock">
        {mode === 'arena' ? (
          <>
            <div className="arena-dock-status">
              <button
                type="button"
                className="dock-util-btn"
                onClick={() => setArenaPaused((p) => !p)}
              >
                {arenaPaused ? <IconPlay /> : <IconPause />}
                <span>{arenaPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                className="dock-util-btn"
                onClick={() => setArenaSpeedMs((s) => (s >= 400 ? 160 : 450))}
              >
                {arenaSpeedMs < 400 ? 'Speed: Turbo' : 'Speed: Normal'}
              </button>
            </div>
            <button
              type="button"
              className="dock-util-icon"
              onClick={handleResetLocal}
              title="Restart Arena"
              aria-label="Restart Arena"
            >
              <IconReset />
            </button>
          </>
        ) : (
          <>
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
          </>
        )}
      </footer>

      {/* Popup Modals */}
      <ModeLobbyModal
        open={lobbyModalOpen}
        onClose={() => setLobbyModalOpen(false)}
        mode={mode}
        onSelectMode={(m) => {
          setMode(m);
          if (m === 'arena' || m === 'ai' || m === 'local') {
            handleResetLocal();
          }
        }}
        selectedAgentId={selectedAgentId}
        onSelectAgentId={(id) => {
          setSelectedAgentId(id);
          handleResetLocal();
        }}
        arenaGreenId={arenaGreenId}
        arenaRedId={arenaRedId}
        onSelectArenaGreen={setArenaGreenId}
        onSelectArenaRed={setArenaRedId}
        arenaSpeedMs={arenaSpeedMs}
        onSelectArenaSpeed={setArenaSpeedMs}
        onStartArena={() => handleResetLocal()}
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
      />

      <RulesModal open={rulesModalOpen} onClose={() => setRulesModalOpen(false)} />
    </div>
  );
}
