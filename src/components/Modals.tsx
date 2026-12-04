import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { BUILT_IN_AGENTS, getAgentById } from '../game/agents/registry.js';
import type { GameMode } from '../game/types.js';
import {
  levelFromXp,
  type BlocadeProfileRow,
  type BlocadeRoomRow,
} from '../lib/supabase.js';
import {
  BotAvatar,
  IconArena,
  IconBot,
  IconClose,
  IconGlobe,
  IconLocal2P,
  IconShare,
  IconTelegram,
  IconTrophy,
  RulesDiagram,
} from './Icons.js';

function agentVariant(id: string): 'tactician' | 'grandmaster' | 'casual' {
  if (id === 'grandmaster') return 'grandmaster';
  if (id === 'casual') return 'casual';
  return 'tactician';
}

interface ModalShellProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalShell({ open, title, subtitle, onClose, children }: ModalShellProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.div
            className="modal-card"
            initial={{ scale: 0.9, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.94, y: 12, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div className="modal-header">
              <div>
                <h3>{title}</h3>
                {subtitle && <p className="modal-subtitle">{subtitle}</p>}
              </div>
              <motion.button
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                type="button"
                className="modal-close"
                onClick={onClose}
                aria-label="Close"
              >
                <IconClose />
              </motion.button>
            </div>
            <div className="modal-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ModeLobbyModalProps {
  open: boolean;
  onClose: () => void;
  mode: GameMode;
  onSelectMode: (m: GameMode) => void;
  selectedAgentId: string;
  onSelectAgentId: (id: string) => void;
  arenaGreenId: string;
  arenaRedId: string;
  onSelectArenaGreen: (id: string) => void;
  onSelectArenaRed: (id: string) => void;
  arenaSpeedMs: number;
  onSelectArenaSpeed: (ms: number) => void;
  onStartArena: () => void;
  isSupabaseConfigured: boolean;
  isTelegram: boolean;
  telegramUsername?: string | null;
  nickname: string;
  onOpenHubProfile: () => void;
  roomCodeInput: string;
  onRoomCodeChange: (code: string) => void;
  activeRoom: BlocadeRoomRow | null;
  waitingRooms: BlocadeRoomRow[];
  onlineBusy: boolean;
  onlineError: string | null;
  copiedCode: boolean;
  onCreateRoom: () => void;
  onJoinRoom: (code?: string) => void;
  onRefreshRooms: () => void;
  onCopyInvite: () => void;
  onLeaveRoom: () => void;
  onRematchOnline: () => void;
}

export function ModeLobbyModal({
  open,
  onClose,
  mode,
  onSelectMode,
  selectedAgentId,
  onSelectAgentId,
  arenaGreenId,
  arenaRedId,
  onSelectArenaGreen,
  onSelectArenaRed,
  arenaSpeedMs,
  onSelectArenaSpeed,
  onStartArena,
  isSupabaseConfigured,
  isTelegram,
  telegramUsername,
  nickname,
  onOpenHubProfile,
  roomCodeInput,
  onRoomCodeChange,
  activeRoom,
  waitingRooms,
  onlineBusy,
  onlineError,
  copiedCode,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onCopyInvite,
  onLeaveRoom,
  onRematchOnline,
}: ModeLobbyModalProps) {
  const greenPreview = getAgentById(arenaGreenId);
  const redPreview = getAgentById(arenaRedId);

  return (
    <ModalShell
      open={open}
      title="Play BLOCADE"
      subtitle="Choose a mode or watch a live bot showdown"
      onClose={onClose}
    >
      <div className="modal-section">
        <div className="mode-grid-4">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            className={`mode-card mode-card-mint ${mode === 'ai' ? 'active' : ''}`}
            onClick={() => onSelectMode('ai')}
          >
            <span className="mode-icon"><IconBot /></span>
            <strong>Vs Bot</strong>
            <span>Solo challenge</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            className={`mode-card mode-card-lavender ${mode === 'arena' ? 'active' : ''}`}
            onClick={() => onSelectMode('arena')}
          >
            <span className="mode-icon"><IconArena /></span>
            <strong>AI Arena</strong>
            <span>Bot vs Bot</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            className={`mode-card mode-card-peach ${mode === 'local' ? 'active' : ''}`}
            onClick={() => {
              onSelectMode('local');
              onClose();
            }}
          >
            <span className="mode-icon"><IconLocal2P /></span>
            <strong>2P Local</strong>
            <span>Pass & play</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            className={`mode-card mode-card-sky ${mode === 'online' ? 'active' : ''}`}
            onClick={() => onSelectMode('online')}
          >
            <span className="mode-icon"><IconGlobe /></span>
            <strong>Online</strong>
            <span>Live room</span>
          </motion.button>
        </div>
      </div>

      {mode === 'ai' && (
        <motion.div
          key="section-ai"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="modal-section"
        >
          <span className="section-label">Choose Opponent</span>
          <div className="agent-list">
            {BUILT_IN_AGENTS.map((agent) => (
              <motion.button
                key={agent.id}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                className={`agent-pick-card ${selectedAgentId === agent.id ? 'active' : ''}`}
                onClick={() => {
                  onSelectAgentId(agent.id);
                  onClose();
                }}
              >
                <div className="agent-pick-left">
                  <BotAvatar variant={agentVariant(agent.id)} color="red" size={36} />
                  <div>
                    <strong>{agent.name}</strong>
                    <span className="agent-sub">{agent.tagline}</span>
                  </div>
                </div>
                <span className={`agent-tier tier-${agent.id}`}>{agent.author}</span>
              </motion.button>
            ))}
          </div>
        </motion.div>
      )}

      {mode === 'arena' && (
        <motion.div
          key="section-arena"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="modal-section"
        >
          <div className="arena-versus-banner">
            <div className="versus-side">
              <BotAvatar variant={agentVariant(greenPreview.id)} color="green" size={34} />
              <div>
                <span className="versus-color-tag tag-green">Mint</span>
                <strong>{greenPreview.name}</strong>
              </div>
            </div>
            <span className="versus-pill">VS</span>
            <div className="versus-side versus-right">
              <div>
                <span className="versus-color-tag tag-red">Coral</span>
                <strong>{redPreview.name}</strong>
              </div>
              <BotAvatar variant={agentVariant(redPreview.id)} color="red" size={34} />
            </div>
          </div>

          <div className="arena-selectors">
            <label className="field-label">
              Mint Bot (Bottom → Top)
              <select
                className="text-input"
                value={arenaGreenId}
                onChange={(e) => onSelectArenaGreen(e.target.value)}
              >
                {BUILT_IN_AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.author})
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Coral Bot (Top → Bottom)
              <select
                className="text-input"
                value={arenaRedId}
                onChange={(e) => onSelectArenaRed(e.target.value)}
              >
                {BUILT_IN_AGENTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.author})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <span className="section-label">Playback Speed</span>
          <div className="segmented">
            <button
              type="button"
              className={arenaSpeedMs >= 400 ? 'active' : ''}
              onClick={() => onSelectArenaSpeed(450)}
            >
              Smooth (Normal)
            </button>
            <button
              type="button"
              className={arenaSpeedMs < 400 ? 'active' : ''}
              onClick={() => onSelectArenaSpeed(160)}
            >
              Turbo (Fast)
            </button>
          </div>

          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            className="btn-primary full-width"
            onClick={() => {
              onStartArena();
              onClose();
            }}
          >
            Start Arena Duel
          </motion.button>
        </motion.div>
      )}

      {mode === 'online' && (
        <motion.div
          key="section-online"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="modal-section"
        >
          {!isSupabaseConfigured ? (
            <p className="muted">Online service is not configured in this environment.</p>
          ) : !activeRoom ? (
            <div className="online-setup">
              <div className="tg-connected-pill" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconTelegram size={15} />
                  <strong>{nickname}</strong>
                  <span>
                    {isTelegram && telegramUsername
                      ? `· @${telegramUsername}`
                      : '· JorjiGame Hub'}
                  </span>
                </span>
                <button type="button" className="link-btn" onClick={onOpenHubProfile}>
                  Profil Hub ↗
                </button>
              </div>

              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                className="btn-primary full-width"
                disabled={onlineBusy}
                onClick={onCreateRoom}
              >
                {onlineBusy ? 'Creating room...' : 'Create Direct-Play Room'}
              </motion.button>

              <p className="muted small">
                Share the room link — friends auto-join with a 3-2-1 countdown, zero extra clicks!
              </p>

              <div className="join-row">
                <input
                  className="text-input code-input"
                  value={roomCodeInput}
                  maxLength={6}
                  onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                />
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  className="btn-secondary"
                  disabled={onlineBusy}
                  onClick={() => onJoinRoom()}
                >
                  Join
                </motion.button>
              </div>

              {onlineError && <p className="error-text">{onlineError}</p>}

              <div className="lobby-list">
                <div className="lobby-header">
                  <span>Open Waiting Rooms</span>
                  <button type="button" className="link-btn" onClick={onRefreshRooms}>
                    Refresh
                  </button>
                </div>
                {waitingRooms.length === 0 ? (
                  <p className="muted small">No rooms waiting right now. Create one to invite a friend!</p>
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
                        onClick={() => {
                          onJoinRoom(r.code);
                          onClose();
                        }}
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
                  <span className="muted small">Direct-Play Room Code</span>
                  <div className="room-code">{activeRoom.code}</div>
                </div>
                <button type="button" className="btn-primary btn-inline-icon" onClick={onCopyInvite}>
                  {isTelegram ? <IconTelegram size={15} /> : <IconShare size={15} />}
                  <span>{copiedCode ? 'Copied!' : isTelegram ? 'Share TG' : 'Share Link'}</span>
                </button>
              </div>
              <p className="status-pill">
                {activeRoom.status === 'waiting'
                  ? `Waiting for rival to join code ${activeRoom.code}...`
                  : activeRoom.status === 'playing'
                    ? `Live: ${activeRoom.host_name} (Mint) vs ${activeRoom.guest_name || 'Coral'}`
                    : `Finished · ${activeRoom.winner === 'green' ? 'Mint' : 'Coral'} wins!`}
              </p>
              {onlineError && <p className="error-text">{onlineError}</p>}
              <div className="room-actions">
                {activeRoom.winner && (
                  <button type="button" className="btn-primary" onClick={onRematchOnline}>
                    Rematch
                  </button>
                )}
                <button type="button" className="btn-secondary" onClick={onLeaveRoom}>
                  Leave
                </button>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Back to Board
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </ModalShell>
  );
}

export function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ModalShell
      open={open}
      title="How to Play BLOCADE"
      subtitle="Learn the three core tactics in 10 seconds"
      onClose={onClose}
    >
      <div className="visual-rules-list">
        <div className="visual-rule-card">
          <RulesDiagram kind="goal" />
          <div>
            <strong>1. Race Across the Board</strong>
            <p>
              Guide your pastel pawn to the opposite tinted row first — <strong>Mint</strong> races to the top,{' '}
              <strong>Coral</strong> races to the bottom.
            </p>
          </div>
        </div>
        <div className="visual-rule-card">
          <RulesDiagram kind="wall" />
          <div>
            <strong>2. Carve Clever Mazes (10 Walls)</strong>
            <p>
              On your turn, either move 1 step or drop a 2-cell wooden wall in any groove. You must always leave
              at least one open path to the goal.
            </p>
          </div>
        </div>
        <div className="visual-rule-card">
          <RulesDiagram kind="jump" />
          <div>
            <strong>3. Leap & Side-Step</strong>
            <p>
              Face-to-face with your rival? Hop straight over them! If a wall blocks behind them, you can
              side-step diagonally around them.
            </p>
          </div>
        </div>
      </div>
      <motion.button
        whileTap={{ scale: 0.97 }}
        type="button"
        className="btn-primary full-width"
        onClick={onClose}
      >
        Got It, Let&apos;s Play
      </motion.button>
    </ModalShell>
  );
}

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  myProfile: BlocadeProfileRow | null;
  entries: BlocadeProfileRow[];
  loading: boolean;
  onRefresh: () => void;
  onOpenHubLeaderboard: () => void;
}

export function LeaderboardModal({
  open,
  onClose,
  myProfile,
  entries,
  loading,
  onRefresh,
  onOpenHubLeaderboard,
}: LeaderboardModalProps) {
  const myLevel = levelFromXp(myProfile?.xp ?? 0);
  const myRankIdx = myProfile ? entries.findIndex((e) => e.id === myProfile.id) : -1;

  return (
    <ModalShell
      open={open}
      title="Global XP Leaderboard"
      subtitle="Win vs Bots or Online rivals to climb ranks"
      onClose={onClose}
    >
      {myProfile && (
        <div className="leaderboard-my-card">
          <div className="lb-my-top">
            <div className="lb-player-left">
              {myProfile.avatar_url ? (
                <img
                  src={myProfile.avatar_url}
                  alt={myProfile.display_name}
                  className="tg-avatar-img"
                />
              ) : (
                <BotAvatar variant="human" color="green" size={40} />
              )}
              <div>
                <div className="lb-my-name">
                  <strong>{myProfile.display_name}</strong>
                  {myRankIdx >= 0 && <span className="lb-rank-chip">#{myRankIdx + 1}</span>}
                </div>
                <span className="muted small">
                  Lv. {myLevel.level} {myLevel.title} · {myProfile.wins}W / {myProfile.losses}L
                  {myProfile.streak >= 2 ? ` · ${myProfile.streak} Streak` : ''}
                </span>
              </div>
            </div>
            <div className="lb-xp-big">{myProfile.xp} XP</div>
          </div>

          <div className="xp-progress-track">
            <motion.div
              className="xp-progress-fill"
              initial={{ width: 0 }}
              animate={{ width: `${myLevel.progressPct}%` }}
              transition={{ duration: 0.45 }}
            />
          </div>
          <div className="xp-progress-meta">
            <span>{myLevel.currentInLevel} / {myLevel.neededForNext} XP to Lv. {myLevel.level + 1}</span>
            <span>Online +120 · Master +100 · Pro +75</span>
          </div>
        </div>
      )}

      <div className="lobby-header">
        <span className="section-label">Top Strategists</span>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button type="button" className="link-btn" onClick={onOpenHubLeaderboard}>
            Global Hub ↗
          </button>
          <button type="button" className="link-btn" onClick={onRefresh} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="leaderboard-list">
        {entries.length === 0 ? (
          <div className="lb-empty">
            <IconTrophy size={26} />
            <p className="muted small">
              {loading
                ? 'Loading leaderboard...'
                : 'No ranked matches yet — win a game to claim #1!'}
            </p>
          </div>
        ) : (
          entries.map((entry, idx) => {
            const lvl = levelFromXp(entry.xp);
            const isMe = myProfile?.id === entry.id;
            const rankClass =
              idx === 0 ? 'rank-gold' : idx === 1 ? 'rank-silver' : idx === 2 ? 'rank-bronze' : '';
            return (
              <div key={entry.id} className={`leaderboard-row ${isMe ? 'lb-row-me' : ''}`}>
                <div className="lb-row-left">
                  <span className={`rank-badge ${rankClass}`}>{idx + 1}</span>
                  {entry.avatar_url ? (
                    <img src={entry.avatar_url} alt={entry.display_name} className="tg-avatar-sm" />
                  ) : (
                    <BotAvatar
                      variant={lvl.level >= 8 ? 'grandmaster' : lvl.level >= 3 ? 'tactician' : 'human'}
                      color={idx % 2 === 0 ? 'green' : 'red'}
                      size={30}
                    />
                  )}
                  <div className="lb-row-meta">
                    <div className="lb-row-name">
                      <strong>{entry.display_name}</strong>
                      {entry.telegram_id && <span className="tg-mini-tag">TG</span>}
                    </div>
                    <span className="muted tiny">
                      Lv.{lvl.level} {lvl.title} · {entry.wins}W-{entry.losses}L
                    </span>
                  </div>
                </div>
                <div className="lb-row-xp">{entry.xp} XP</div>
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
}
