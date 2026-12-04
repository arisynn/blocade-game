import { motion } from 'framer-motion';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board, type InputTool } from './components/Board.js';
import {
  BlocadeEmblem,
  BotAvatar,
  IconArena,
  IconChevronDown,
  IconHelp,
  IconMovePawn,
  IconPause,
  IconPlay,
  IconReset,
  IconSmart,
  IconTrophy,
  IconUndo,
  IconVolume,
  IconWallH,
  IconWallV,
} from './components/Icons.js';
import { LeaderboardModal, ModeLobbyModal, RulesModal } from './components/Modals.js';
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
  fetchLeaderboard,
  fetchWaitingRooms,
  isSupabaseConfigured,
  joinOnlineRoom,
  levelFromXp,
  recordMatchXp,
  resetOnlineMatch,
  roomToGameState,
  submitOnlineMove,
  subscribeToRoom,
  syncPlayerProfile,
  type BlocadeProfileRow,
  type BlocadeRoomRow,
} from './lib/supabase.js';
import {
  bindTelegramBackButton,
  initTelegramMiniApp,
  navigateToJorjiHub,
  shareDirectInvite,
  telegramHaptic,
  type TelegramUserProfile,
} from './lib/telegram.js';

function WallPips({ count, color }: { count: number; color: Player }) {
  return (
    <div className="wall-meter" aria-label={`${count} walls remaining`}>
      <div className="wall-bars">
        {Array.from({ length: WALLS_PER_PLAYER }, (_, i) => {
          const active = i < count;
          return (
            <motion.span
              key={i}
              initial={false}
              animate={{
                scaleY: active ? 1 : 0.45,
                opacity: active ? 1 : 0.3,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              className={`wall-bar ${active ? `wall-bar-${color}` : 'wall-bar-used'}`}
            />
          );
        })}
      </div>
      <span className={`wall-count-badge wall-count-${color}`}>{count}</span>
    </div>
  );
}

function resolveAvatarVariant(id: string): 'tactician' | 'grandmaster' | 'casual' {
  if (id === 'grandmaster') return 'grandmaster';
  if (id === 'casual') return 'casual';
  return 'tactician';
}

/**
 * Renders the Telegram/Hub profile photo when available, falling back to BotAvatar on error.
 */
function FighterBadgeAvatar({
  avatarUrl,
  alt,
  variant,
  color,
}: {
  avatarUrl: string | null;
  alt: string;
  variant: 'tactician' | 'grandmaster' | 'casual' | 'human' | 'rival';
  color: Player;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        className={`tg-avatar-fighter ${color}`}
        onError={() => setFailed(true)}
      />
    );
  }
  return <BotAvatar variant={variant} color={color} size={32} />;
}

export function App() {
  const [mode, setMode] = useState<GameMode>('ai');
  const [selectedAgentId, setSelectedAgentId] = useState('tactician');
  const [arenaGreenId, setArenaGreenId] = useState('tactician');
  const [arenaRedId, setArenaRedId] = useState('grandmaster');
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
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  // Telegram Mini App + XP Profile + Leaderboard
  const [isTelegram, setIsTelegram] = useState(false);
  const [tgUser, setTgUser] = useState<TelegramUserProfile | null>(null);
  const [hubReturnUrl, setHubReturnUrl] = useState('https://jorji-game.vercel.app');
  const [hubKey, setHubKey] = useState<string | null>(null);
  const [launchedFromHub, setLaunchedFromHub] = useState(false);
  const [myProfile, setMyProfile] = useState<BlocadeProfileRow | null>(null);
  const [leaderboard, setLeaderboard] = useState<BlocadeProfileRow[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [lastXpReward, setLastXpReward] = useState<number | null>(null);

  // 3-2-1-PLAY! Match Countdown
  const [countdown, setCountdown] = useState<number | null>(null);
  const [countdownSub, setCountdownSub] = useState<string | undefined>(undefined);
  const countdownTimersRef = useRef<number[]>([]);
  const lastCountdownMatchRef = useRef<string | null>(null);
  const lastRewardedMatchRef = useRef<string | null>(null);
  const autoJoinedRef = useRef(false);

  // Online multiplayer state
  const [nickname, setNickname] = useState(() => {
    try {
      const saved = window.localStorage.getItem('blocade_nickname');
      if (saved && saved.trim()) return saved.trim().slice(0, 24);
    } catch {
      // Ignore storage access restrictions
    }
    return `Player-${Math.floor(100 + Math.random() * 900)}`;
  });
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
    if (gameState.winner || countdown !== null) return false;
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
  }, [gameState.winner, gameState.turn, countdown, mode, activeRoom, myOnlineColor]);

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
    telegramHaptic('error');
    setInvalidAlert({ ...wall, message });
    if (invalidTimerRef.current) window.clearTimeout(invalidTimerRef.current);
    invalidTimerRef.current = window.setTimeout(() => setInvalidAlert(null), 1600);
  }, []);

  const clearCountdownTimers = useCallback(() => {
    for (const t of countdownTimersRef.current) {
      window.clearTimeout(t);
    }
    countdownTimersRef.current = [];
  }, []);

  const startMatchCountdown = useCallback(
    (subtitle?: string) => {
      clearCountdownTimers();
      setCountdownSub(subtitle);
      setCountdown(3);
      sfx.playCountdown(false);
      telegramHaptic('light');

      const t1 = window.setTimeout(() => {
        setCountdown(2);
        sfx.playCountdown(false);
        telegramHaptic('light');
      }, 750);
      const t2 = window.setTimeout(() => {
        setCountdown(1);
        sfx.playCountdown(false);
        telegramHaptic('medium');
      }, 1500);
      const t3 = window.setTimeout(() => {
        setCountdown(0);
        sfx.playCountdown(true);
        telegramHaptic('success');
      }, 2250);
      const t4 = window.setTimeout(() => {
        setCountdown(null);
      }, 2850);

      countdownTimersRef.current = [t1, t2, t3, t4];
    },
    [clearCountdownTimers],
  );

  const loadLeaderboard = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLeaderboardLoading(true);
    try {
      const rows = await fetchLeaderboard(25);
      setLeaderboard(rows);
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  // Boot Telegram Mini App, sync account XP profile, and AUTO-JOIN direct-play invite links!
  useEffect(() => {
    const boot = initTelegramMiniApp();
    setIsTelegram(boot.isTelegram);
    setHubReturnUrl(boot.hubReturnUrl);
    setHubKey(boot.hubKey);
    setLaunchedFromHub(boot.launchedFromHub);
    if (boot.user) {
      setTgUser(boot.user);
      setNickname(boot.user.displayName);
    }

    const resolvedName = boot.user?.displayName || nickname;
    const identity = {
      displayName: resolvedName,
      telegramId: boot.user?.telegramId ?? null,
      username: boot.user?.username ?? null,
      avatarUrl: boot.user?.avatarUrl ?? null,
      hubKey: boot.hubKey,
    };

    if (isSupabaseConfigured) {
      void ensureSignedIn()
        .then((uid) => {
          setUserId(uid);
          return syncPlayerProfile(identity);
        })
        .then((prof) => {
          if (prof) setMyProfile(prof);
        })
        .catch(() => {});
    }

    if (boot.openLeaderboardOnBoot && isSupabaseConfigured) {
      setLeaderboardOpen(true);
      void loadLeaderboard();
    }
    if (boot.startArenaOnBoot && !boot.startRoomCode) {
      setMode('arena');
      setArenaPaused(false);
    }

    // Direct-play link (?room=CODE or Telegram ?startapp=room_CODE): auto-join immediately without clicking Join!
    if (boot.startRoomCode && isSupabaseConfigured && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      const code = boot.startRoomCode;
      setMode('online');
      setRoomCodeInput(code);
      setLobbyModalOpen(false);
      setOnlineBusy(true);
      setOnlineError(null);

      void ensureSignedIn()
        .then(async (uid) => {
          setUserId(uid);
          const room = await joinOnlineRoom(code, resolvedName);
          lastSoundMoveRef.current = room.move_count;
          setActiveRoom(room);
          if (room.status === 'playing' && room.move_count === 0) {
            const matchKey = `online-${room.id}-${room.updated_at}`;
            lastCountdownMatchRef.current = matchKey;
            startMatchCountdown(`${room.host_name} vs ${room.guest_name || resolvedName}`);
          }
        })
        .catch((err: Error) => {
          setOnlineError(err.message || 'Gagal otomatis masuk room.');
          setLobbyModalOpen(true);
        })
        .finally(() => {
          setOnlineBusy(false);
        });
    }

    return () => {
      clearCountdownTimers();
    };
    // Run once on initial boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trigger synchronized 3-2-1-PLAY countdown on Host & Rematch when an online room transitions to playing at move 0
  useEffect(() => {
    if (mode !== 'online' || !activeRoom) return;
    if (activeRoom.status === 'playing' && activeRoom.move_count === 0 && activeRoom.guest_id) {
      const key = `online-${activeRoom.id}-${activeRoom.guest_id}-${activeRoom.move_count}`;
      if (lastCountdownMatchRef.current !== key) {
        lastCountdownMatchRef.current = key;
        setLobbyModalOpen(false);
        startMatchCountdown(`${activeRoom.host_name} vs ${activeRoom.guest_name || 'Coral'}`);
      }
    }
  }, [mode, activeRoom?.id, activeRoom?.status, activeRoom?.move_count, activeRoom?.guest_id, activeRoom?.host_name, activeRoom?.guest_name, startMatchCountdown]);

  // Persist browser nickname changes
  useEffect(() => {
    if (!isTelegram && nickname.trim()) {
      try {
        window.localStorage.setItem('blocade_nickname', nickname.trim().slice(0, 24));
      } catch {
        // Ignore
      }
    }
  }, [isTelegram, nickname]);

  // Award XP once per finished ranked match (Vs Bot or Online)
  useEffect(() => {
    if (!gameState.winner) {
      setLastXpReward(null);
      return;
    }
    if (!isSupabaseConfigured) return;
    if (mode !== 'ai' && mode !== 'online') return;
    if (mode === 'online' && !myOnlineColor) return;

    const matchKey =
      mode === 'online' && activeRoom
        ? `online-${activeRoom.id}-${activeRoom.move_count}-${gameState.winner}`
        : `ai-${selectedAgent.id}-${gameState.moveCount}-${gameState.winner}-${history.length}`;

    if (lastRewardedMatchRef.current === matchKey) return;
    lastRewardedMatchRef.current = matchKey;

    const didWin =
      mode === 'ai' ? gameState.winner === 'green' : gameState.winner === myOnlineColor;

    void recordMatchXp({
      mode,
      opponent: mode === 'ai' ? selectedAgent.id : 'online',
      won: didWin,
      identity: {
        displayName: tgUser?.displayName || myProfile?.display_name || nickname,
        telegramId: tgUser?.telegramId ?? null,
        username: tgUser?.username ?? null,
        avatarUrl: tgUser?.avatarUrl ?? null,
        hubKey,
      },
    }).then(({ xpDelta, profile }) => {
      if (xpDelta > 0) setLastXpReward(xpDelta);
      if (profile) setMyProfile(profile);
    });
  }, [
    gameState.winner,
    gameState.moveCount,
    mode,
    myOnlineColor,
    activeRoom,
    selectedAgent.id,
    history.length,
    tgUser,
    myProfile?.display_name,
    nickname,
    hubKey,
  ]);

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

    if (next.winner) {
      sfx.playWin();
      telegramHaptic('success');
    } else if (action.type === 'wall') {
      sfx.playWall();
      telegramHaptic('medium');
    } else {
      sfx.playMove();
      telegramHaptic('light');
    }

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
    shareDirectInvite(activeRoom.code, tgUser?.displayName || nickname);
    telegramHaptic('select');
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
        ? 'AI Arena'
        : mode === 'local'
          ? '2P Local'
          : activeRoom
            ? myOnlineColor
              ? `Room · ${activeRoom.code}`
              : `Live · ${activeRoom.code}`
            : 'Online';

  const redDisplayName =
    mode === 'ai'
      ? selectedAgent.name
      : mode === 'arena'
        ? arenaRedAgent.name
        : mode === 'online'
          ? activeRoom?.guest_name || 'Waiting Rival...'
          : 'Coral Player';

  const greenDisplayName =
    mode === 'ai'
      ? tgUser?.displayName || myProfile?.display_name || 'You'
      : mode === 'arena'
        ? arenaGreenAgent.name
        : mode === 'online'
          ? activeRoom?.host_name || 'Mint'
          : tgUser?.displayName || myProfile?.display_name || 'Mint Player';

  const myAvatarUrl = tgUser?.avatarUrl || myProfile?.avatar_url || null;
  const redAvatarUrl = mode === 'online' && myOnlineColor === 'red' ? myAvatarUrl : null;
  const greenAvatarUrl =
    mode === 'ai' || mode === 'local' || (mode === 'online' && myOnlineColor === 'green')
      ? myAvatarUrl
      : null;

  const redAvatarVariant =
    mode === 'ai'
      ? resolveAvatarVariant(selectedAgent.id)
      : mode === 'arena'
        ? resolveAvatarVariant(arenaRedAgent.id)
        : 'rival';

  const greenAvatarVariant =
    mode === 'arena' ? resolveAvatarVariant(arenaGreenAgent.id) : 'human';

  const myLevelInfo = useMemo(() => levelFromXp(myProfile?.xp ?? 0), [myProfile?.xp]);

  const dockTools: { id: InputTool; label: string; title: string; icon: ReactNode }[] = [
    { id: 'auto', label: 'Smart', title: 'Tap tiles to move or grooves to place walls', icon: <IconSmart /> },
    { id: 'move', label: 'Move', title: 'Move pawn only', icon: <IconMovePawn /> },
    { id: 'wall-h', label: 'H-Wall', title: 'Place horizontal wall', icon: <IconWallH /> },
    { id: 'wall-v', label: 'V-Wall', title: 'Place vertical wall', icon: <IconWallV /> },
  ];

  const goToJorjiHub = useCallback(
    (tab: 'arcade' | 'leaderboard' | 'profile' = 'arcade') => {
      navigateToJorjiHub({
        hubUrl: hubReturnUrl,
        tab,
        displayName: tgUser?.displayName || myProfile?.display_name || nickname,
        telegramId: tgUser?.telegramId ?? myProfile?.telegram_id ?? null,
        username: tgUser?.username ?? myProfile?.username ?? null,
        avatarUrl: tgUser?.avatarUrl ?? myProfile?.avatar_url ?? null,
        hubKey,
      });
    },
    [hubReturnUrl, tgUser, myProfile, nickname, hubKey],
  );

  useEffect(() => {
    return bindTelegramBackButton(launchedFromHub, () => goToJorjiHub('arcade'));
  }, [launchedFromHub, goToJorjiHub]);

  return (
    <div className="game-viewport">
      <div className="ambient-backdrop" aria-hidden="true">
        <div className="ambient-orb orb-green" />
        <div className="ambient-orb orb-red" />
        <div className="ambient-orb orb-lavender" />
      </div>

      {/* Top Pastel Header Bar */}
      <header className="slim-header">
        <div className="header-left">
          {launchedFromHub && (
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.95 }}
              type="button"
              className="hub-pill-btn"
              onClick={() => goToJorjiHub('arcade')}
              title="Kembali ke JorjiGame Hub"
            >
              <span aria-hidden="true">◀</span>
              <span>Hub</span>
            </motion.button>
          )}
          <motion.div
            whileHover={{ rotate: -4, scale: 1.04 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}
            className="brand-mark"
          >
            <BlocadeEmblem size={32} />
          </motion.div>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            className="mode-pill-btn"
            onClick={() => setLobbyModalOpen(true)}
            title="Switch game mode or open AI Arena / Online lobby"
          >
            <span className="pill-dot" />
            <span>{modeBadgeLabel}</span>
            <IconChevronDown />
          </motion.button>
        </div>

        <div className="header-right">
          {isSupabaseConfigured && (
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.95 }}
              type="button"
              className="xp-pill-btn"
              onClick={() => {
                setLeaderboardOpen(true);
                void loadLeaderboard();
              }}
              title="Open Global XP Leaderboard"
            >
              <IconTrophy size={14} />
              <span>Lv.{myLevelInfo.level}</span>
              <span className="xp-pill-val">{myProfile?.xp ?? 0} XP</span>
            </motion.button>
          )}
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.95 }}
            type="button"
            className={`header-chip-btn ${mode === 'arena' ? 'header-chip-active' : ''}`}
            onClick={() => {
              setMode('arena');
              setLobbyModalOpen(true);
            }}
            title="Bot vs Bot Arena"
          >
            <IconArena size={15} />
            <span>Arena</span>
          </motion.button>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.93 }}
            type="button"
            className="icon-btn"
            onClick={() => setRulesModalOpen(true)}
            title="How to play"
            aria-label="How to play"
          >
            <IconHelp />
          </motion.button>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.93 }}
            type="button"
            className="icon-btn"
            onClick={toggleMute}
            title={muted ? 'Unmute' : 'Mute'}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            <IconVolume muted={muted} />
          </motion.button>
        </div>
      </header>

      {/* Center Single-Screen Game Stage */}
      <main className="stage-center">
        {/* Rival / Top Fighter HUD Card */}
        <motion.div
          layout
          className={`fighter-strip ${gameState.turn === 'red' && !gameState.winner ? 'strip-active-red' : ''}`}
        >
          <div className="fighter-meta">
            <FighterBadgeAvatar
              avatarUrl={redAvatarUrl}
              alt={redDisplayName}
              variant={redAvatarVariant}
              color="red"
            />
            <div className="fighter-text-col">
              <div className="fighter-name-row">
                <span className="fighter-name">{redDisplayName}</span>
                <span className="step-pill step-pill-red">{redDist} steps</span>
              </div>
              {agentNotes.red && (mode === 'ai' || mode === 'arena') && (
                <div className="agent-thought-line">{agentNotes.red}</div>
              )}
            </div>
          </div>
          <WallPips count={gameState.wallsLeft.red} color="red" />
        </motion.div>

        <Board
          state={gameState}
          validMoves={validMoves}
          canInteract={canInteract}
          localPlayerLabel={
            mode === 'online' ? (myOnlineColor ?? undefined) : mode === 'ai' ? 'green' : undefined
          }
          greenName={greenDisplayName}
          redName={redDisplayName}
          inputTool={inputTool}
          invalidAlert={invalidAlert}
          countdown={countdown}
          countdownSub={countdownSub}
          xpReward={lastXpReward}
          greenDist={greenDist}
          redDist={redDist}
          onAction={handleAction}
          onInvalidWall={showInvalidWall}
          onRematch={mode === 'online' ? handleOnlineRematch : handleResetLocal}
          onOpenModes={() => setLobbyModalOpen(true)}
        />

        {/* Bottom Fighter HUD Card */}
        <motion.div
          layout
          className={`fighter-strip ${gameState.turn === 'green' && !gameState.winner ? 'strip-active-green' : ''}`}
        >
          <div className="fighter-meta">
            <FighterBadgeAvatar
              avatarUrl={greenAvatarUrl}
              alt={greenDisplayName}
              variant={greenAvatarVariant}
              color="green"
            />
            <div className="fighter-text-col">
              <div className="fighter-name-row">
                <span className="fighter-name">{greenDisplayName}</span>
                <span className="step-pill step-pill-green">{greenDist} steps</span>
              </div>
              {agentNotes.green && mode === 'arena' && (
                <div className="agent-thought-line hit">{agentNotes.green}</div>
              )}
            </div>
          </div>
          <WallPips count={gameState.wallsLeft.green} color="green" />
        </motion.div>
      </main>

      {/* Bottom Pastel Action Dock */}
      <footer className="bottom-dock">
        {mode === 'arena' ? (
          <>
            <div className="arena-dock-status">
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                className="dock-util-btn"
                onClick={() => setArenaPaused((p) => !p)}
              >
                {arenaPaused ? <IconPlay /> : <IconPause />}
                <span>{arenaPaused ? 'Resume' : 'Pause'}</span>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                className="dock-util-btn"
                onClick={() => setArenaSpeedMs((s) => (s >= 400 ? 160 : 450))}
              >
                {arenaSpeedMs < 400 ? 'Speed: Turbo' : 'Speed: Smooth'}
              </motion.button>
            </div>
            <motion.button
              whileTap={{ scale: 0.93 }}
              type="button"
              className="dock-util-icon"
              onClick={handleResetLocal}
              title="Restart Arena"
              aria-label="Restart Arena"
            >
              <IconReset />
            </motion.button>
          </>
        ) : (
          <>
            <div className="dock-segmented" role="group" aria-label="Action mode">
              {dockTools.map((tool) => {
                const isActive = inputTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    className={`dock-btn ${isActive ? 'active' : ''}`}
                    onClick={() => setInputTool(tool.id)}
                    title={tool.title}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="dock-active-pill"
                        className="dock-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      />
                    )}
                    <span className="dock-btn-inner">
                      {tool.icon}
                      <span>{tool.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="dock-utility">
              {mode === 'online' ? (
                activeRoom ? (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    className="dock-util-btn"
                    onClick={handleCopyInvite}
                  >
                    {copiedCode ? 'Copied' : activeRoom.code}
                  </motion.button>
                ) : (
                  <motion.button
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    className="btn-primary dock-util-btn"
                    onClick={() => setLobbyModalOpen(true)}
                  >
                    Lobby
                  </motion.button>
                )
              ) : (
                <>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    className="dock-util-icon"
                    onClick={handleUndo}
                    disabled={history.length <= 1}
                    title="Undo"
                    aria-label="Undo"
                  >
                    <IconUndo />
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    className="dock-util-icon"
                    onClick={handleResetLocal}
                    title="Reset match"
                    aria-label="Reset match"
                  >
                    <IconReset />
                  </motion.button>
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
        isTelegram={isTelegram}
        telegramUsername={tgUser?.username}
        nickname={tgUser?.displayName || myProfile?.display_name || nickname}
        onOpenHubProfile={() => goToJorjiHub('profile')}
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

      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        myProfile={myProfile}
        entries={leaderboard}
        loading={leaderboardLoading}
        onRefresh={() => void loadLeaderboard()}
        onOpenHubLeaderboard={() => goToJorjiHub('leaderboard')}
      />
    </div>
  );
}
