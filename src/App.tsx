import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, type InputTool } from './components/Board.tsx';
import { chooseAIMove } from './game/ai.ts';
import {
  applyAction,
  createInitialState,
  getGoalRow,
  getValidPawnMoves,
  shortestPathLength,
} from './game/engine.ts';
import { sfx } from './game/sound.ts';
import type {
  AIDifficulty,
  GameAction,
  GameMode,
  GameState,
  Orientation,
  Player,
  Wall,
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

  // Auto-detect ?room=CODE in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && isSupabaseConfigured) {
      setMode('online');
      setRoomCodeInput(code.toUpperCase());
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
      // Optimistic local update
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

  function toggleMute() {
    sfx.muted = !muted;
    setMuted(!muted);
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark">
            <span className="mini-pawn mini-green" />
            <span className="mini-pawn mini-red" />
          </div>
          <div>
            <h1>BLOCADE</h1>
            <p className="tagline">9×9 Tactical Wall Maze Duel</p>
          </div>
        </div>

        <nav className="mode-tabs" aria-label="Game modes">
          <button
            type="button"
            className={`mode-tab ${mode === 'ai' ? 'active' : ''}`}
            onClick={() => setMode('ai')}
          >
            Vs Bot AI
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'local' ? 'active' : ''}`}
            onClick={() => setMode('local')}
          >
            2P Local
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'online' ? 'active' : ''}`}
            onClick={() => setMode('online')}
          >
            Online
          </button>
        </nav>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleMute}
          title={muted ? 'Unmute sounds' : 'Mute sounds'}
          aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </header>

      <main className="arena-layout">
        <section className="board-column">
          {/* Player Cards HUD */}
          <div className="hud-strip">
            <div className={`player-card ${gameState.turn === 'red' && !gameState.winner ? 'card-active-red' : ''}`}>
              <div className="player-id">
                <span className="dot dot-red" />
                <div>
                  <div className="player-name">
                    {mode === 'ai'
                      ? `Bot (${difficulty === 'tactical' ? 'Hard' : 'Casual'})`
                      : mode === 'online'
                        ? activeRoom?.guest_name || 'Waiting...'
                        : 'Red Player'}
                  </div>
                  <div className="player-sub">Goal: Row 9 · {redDist} steps</div>
                </div>
              </div>
              <div className="wall-pips" title={`${gameState.wallsLeft.red} walls left`}>
                <span className="wall-count">{gameState.wallsLeft.red}</span>
                <span className="wall-label">walls</span>
              </div>
            </div>

            <div className={`player-card ${gameState.turn === 'green' && !gameState.winner ? 'card-active-green' : ''}`}>
              <div className="player-id">
                <span className="dot dot-green" />
                <div>
                  <div className="player-name">
                    {mode === 'ai'
                      ? 'You (Green)'
                      : mode === 'online'
                        ? activeRoom?.host_name || 'Green'
                        : 'Green Player'}
                  </div>
                  <div className="player-sub">Goal: Row 1 · {greenDist} steps</div>
                </div>
              </div>
              <div className="wall-pips" title={`${gameState.wallsLeft.green} walls left`}>
                <span className="wall-count">{gameState.wallsLeft.green}</span>
                <span className="wall-label">walls</span>
              </div>
            </div>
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
            onAction={handleAction}
            onInvalidWall={showInvalidWall}
            onRematch={mode === 'online' ? handleOnlineRematch : handleResetLocal}
          />

          {invalidAlert && (
            <div className="toast-error" role="alert">
              <span className="toast-bang">!</span> {invalidAlert.message}
            </div>
          )}

          {/* Action / Tool Bar */}
          <div className="controls-bar">
            <div className="tool-group" role="group" aria-label="Placement tool">
              <button
                type="button"
                className={`tool-btn ${inputTool === 'auto' ? 'active' : ''}`}
                onClick={() => setInputTool('auto')}
              >
                Smart
              </button>
              <button
                type="button"
                className={`tool-btn ${inputTool === 'move' ? 'active' : ''}`}
                onClick={() => setInputTool('move')}
              >
                Move
              </button>
              <button
                type="button"
                className={`tool-btn ${inputTool === 'wall-h' ? 'active' : ''}`}
                onClick={() => setInputTool('wall-h')}
              >
                Wall ━
              </button>
              <button
                type="button"
                className={`tool-btn ${inputTool === 'wall-v' ? 'active' : ''}`}
                onClick={() => setInputTool('wall-v')}
              >
                Wall ┃
              </button>
            </div>

            {mode !== 'online' && (
              <div className="action-group">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleUndo}
                  disabled={history.length <= 1}
                >
                  Undo
                </button>
                <button type="button" className="btn-secondary" onClick={handleResetLocal}>
                  Reset
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="side-panel">
          {mode === 'ai' && (
            <div className="panel-card">
              <h3>Bot Difficulty</h3>
              <div className="segmented">
                <button
                  type="button"
                  className={difficulty === 'casual' ? 'active' : ''}
                  onClick={() => setDifficulty('casual')}
                >
                  Casual
                </button>
                <button
                  type="button"
                  className={difficulty === 'tactical' ? 'active' : ''}
                  onClick={() => setDifficulty('tactical')}
                >
                  Tactical
                </button>
              </div>
            </div>
          )}

          {mode === 'online' && (
            <div className="panel-card">
              <h3>Online Multiplayer</h3>
              {!isSupabaseConfigured ? (
                <p className="muted">Supabase env vars belum terpasang.</p>
              ) : !activeRoom ? (
                <div className="online-setup">
                  <label className="field-label">
                    Nickname
                    <input
                      className="text-input"
                      value={nickname}
                      maxLength={24}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="Your name"
                    />
                  </label>

                  <button
                    type="button"
                    className="btn-primary full-width"
                    disabled={onlineBusy}
                    onClick={handleCreateRoom}
                  >
                    {onlineBusy ? 'Creating...' : 'Create New Room'}
                  </button>

                  <div className="join-row">
                    <input
                      className="text-input code-input"
                      value={roomCodeInput}
                      maxLength={6}
                      onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                      placeholder="ROOM CODE"
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={onlineBusy}
                      onClick={() => handleJoinRoom()}
                    >
                      Join
                    </button>
                  </div>

                  {onlineError && <p className="error-text">{onlineError}</p>}

                  <div className="lobby-list">
                    <div className="lobby-header">
                      <span>Open Rooms</span>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => void fetchWaitingRooms().then(setWaitingRooms)}
                      >
                        Refresh
                      </button>
                    </div>
                    {waitingRooms.length === 0 ? (
                      <p className="muted small">Belum ada room menunggu. Buat room baru!</p>
                    ) : (
                      waitingRooms.map((r) => (
                        <div key={r.id} className="lobby-item">
                          <div>
                            <strong>{r.code}</strong>
                            <span className="muted small"> · {r.host_name}</span>
                          </div>
                          <button
                            type="button"
                            className="btn-mini"
                            disabled={onlineBusy}
                            onClick={() => handleJoinRoom(r.code)}
                          >
                            Join
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="room-info">
                  <div className="room-code-box">
                    <div>
                      <span className="muted small">Room Code</span>
                      <div className="room-code">{activeRoom.code}</div>
                    </div>
                    <button type="button" className="btn-secondary" onClick={handleCopyInvite}>
                      {copiedCode ? 'Copied!' : 'Copy Link'}
                    </button>
                  </div>

                  <p className="status-pill">
                    {activeRoom.status === 'waiting'
                      ? 'Menunggu lawan masuk ke room...'
                      : activeRoom.status === 'playing'
                        ? myOnlineColor
                          ? `Kamu bermain sebagai ${myOnlineColor === 'green' ? 'Green' : 'Red'}`
                          : 'Spectator mode'
                        : `Match selesai · ${activeRoom.winner === 'green' ? 'Green' : 'Red'} menang`}
                  </p>

                  {onlineError && <p className="error-text">{onlineError}</p>}

                  <div className="room-actions">
                    {activeRoom.winner && (
                      <button type="button" className="btn-primary" onClick={handleOnlineRematch}>
                        Rematch
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setActiveRoom(null);
                        setOnlineError(null);
                        const url = new URL(window.location.href);
                        url.searchParams.delete('room');
                        window.history.replaceState({}, '', url.toString());
                        void fetchWaitingRooms().then(setWaitingRooms);
                      }}
                    >
                      Leave Room
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="panel-card">
            <h3>How to Play</h3>
            <ul className="rules-list">
              <li>
                <strong>Goal:</strong> Reach the opposite tinted row first (Green → Top, Red → Bottom).
              </li>
              <li>
                <strong>Move:</strong> Tap a highlighted square to step, or jump over an adjacent rival.
              </li>
              <li>
                <strong>Build Maze:</strong> Place 2-cell walls in the grooves (10 walls each).
              </li>
              <li>
                <strong>Fair Play (!):</strong> You cannot place a wall that traps a player with zero path.
              </li>
            </ul>
          </div>
        </aside>
      </main>
    </div>
  );
}
