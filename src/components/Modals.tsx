import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { BUILT_IN_AGENTS } from '../game/agents/registry.js';
import type { GameMode } from '../game/types.js';
import type { BlocadeRoomRow } from '../lib/supabase.js';
import {
  IconArena,
  IconBot,
  IconClose,
  IconGlobe,
  IconLocal2P,
} from './Icons.js';

interface ModalShellProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalShell({ open, title, onClose, children }: ModalShellProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        >
          <motion.div
            className="modal-card"
            initial={{ scale: 0.88, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, y: 12, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div className="modal-header">
              <h3>{title}</h3>
              <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
                <IconClose />
              </button>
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
  nickname: string;
  onNicknameChange: (name: string) => void;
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
  nickname,
  onNicknameChange,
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
  return (
    <ModalShell open={open} title="Game Mode & Arena" onClose={onClose}>
      <div className="modal-section">
        <div className="mode-grid-4">
          <button
            type="button"
            className={`mode-card ${mode === 'ai' ? 'active' : ''}`}
            onClick={() => onSelectMode('ai')}
          >
            <span className="mode-icon"><IconBot /></span>
            <strong>Vs Agent</strong>
            <span>Challenge AI</span>
          </button>
          <button
            type="button"
            className={`mode-card ${mode === 'arena' ? 'active' : ''}`}
            onClick={() => onSelectMode('arena')}
          >
            <span className="mode-icon"><IconArena /></span>
            <strong>AI Arena</strong>
            <span>Agent vs Agent</span>
          </button>
          <button
            type="button"
            className={`mode-card ${mode === 'local' ? 'active' : ''}`}
            onClick={() => {
              onSelectMode('local');
              onClose();
            }}
          >
            <span className="mode-icon"><IconLocal2P /></span>
            <strong>2P Local</strong>
            <span>1 screen duel</span>
          </button>
          <button
            type="button"
            className={`mode-card ${mode === 'online' ? 'active' : ''}`}
            onClick={() => onSelectMode('online')}
          >
            <span className="mode-icon"><IconGlobe /></span>
            <strong>Online</strong>
            <span>Room multiplayer</span>
          </button>
        </div>
      </div>

      {mode === 'ai' && (
        <div className="modal-section">
          <span className="section-label">Choose Opponent Agent</span>
          <div className="agent-list">
            {BUILT_IN_AGENTS.map((agent) => (
              <button
                key={agent.id}
                type="button"
                className={`agent-pick-card ${selectedAgentId === agent.id ? 'active' : ''}`}
                onClick={() => {
                  onSelectAgentId(agent.id);
                  onClose();
                }}
              >
                <div>
                  <strong>{agent.name}</strong>
                  <span className="agent-sub">{agent.tagline}</span>
                </div>
                <span className="agent-author">{agent.author}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'arena' && (
        <div className="modal-section">
          <span className="section-label">Arena Matchup (AI vs AI)</span>
          <div className="arena-selectors">
            <label className="field-label">
              Green (Bottom → Top)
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
              Red (Top → Bottom)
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
              Normal (450ms)
            </button>
            <button
              type="button"
              className={arenaSpeedMs < 400 ? 'active' : ''}
              onClick={() => onSelectArenaSpeed(160)}
            >
              Turbo (160ms)
            </button>
          </div>

          <button
            type="button"
            className="btn-primary full-width"
            onClick={() => {
              onStartArena();
              onClose();
            }}
          >
            Start Arena Battle
          </button>
        </div>
      )}

      {mode === 'online' && (
        <div className="modal-section">
          {!isSupabaseConfigured ? (
            <p className="muted">Supabase env vars belum terpasang.</p>
          ) : !activeRoom ? (
            <div className="online-setup">
              <label className="field-label">
                Your Nickname
                <input
                  className="text-input"
                  value={nickname}
                  maxLength={24}
                  onChange={(e) => onNicknameChange(e.target.value)}
                  placeholder="Player name"
                />
              </label>

              <button
                type="button"
                className="btn-primary full-width"
                disabled={onlineBusy}
                onClick={onCreateRoom}
              >
                {onlineBusy ? 'Creating...' : 'Create Room'}
              </button>

              <div className="join-row">
                <input
                  className="text-input code-input"
                  value={roomCodeInput}
                  maxLength={6}
                  onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={onlineBusy}
                  onClick={() => onJoinRoom()}
                >
                  Join
                </button>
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
                  <p className="muted small">No rooms waiting. Create one to invite a friend!</p>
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
                  <span className="muted small">Active Room Code</span>
                  <div className="room-code">{activeRoom.code}</div>
                </div>
                <button type="button" className="btn-secondary" onClick={onCopyInvite}>
                  {copiedCode ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
              <p className="status-pill">
                {activeRoom.status === 'waiting'
                  ? `Waiting for opponent to join code ${activeRoom.code}...`
                  : activeRoom.status === 'playing'
                    ? `Match live: ${activeRoom.host_name} (Green) vs ${activeRoom.guest_name || 'Red'}`
                    : `Finished · ${activeRoom.winner === 'green' ? 'Green' : 'Red'} wins!`}
              </p>
              {onlineError && <p className="error-text">{onlineError}</p>}
              <div className="room-actions">
                {activeRoom.winner && (
                  <button type="button" className="btn-primary" onClick={onRematchOnline}>
                    Rematch
                  </button>
                )}
                <button type="button" className="btn-secondary" onClick={onLeaveRoom}>
                  Leave Room
                </button>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Back to Board
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}

export function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ModalShell open={open} title="How to Play BLOCADE" onClose={onClose}>
      <ul className="rules-list">
        <li>
          <strong>Objective:</strong> Race to the opposite tinted row first (<strong>Green</strong> → Top Row 1, <strong>Red</strong> → Bottom Row 9).
        </li>
        <li>
          <strong>Move Pawn:</strong> Tap a highlighted square to step 1 tile orthogonally, or <strong>jump over</strong> an adjacent rival pawn (diagonal side-step if blocked behind).
        </li>
        <li>
          <strong>Place Wall (10 each):</strong> Tap any groove (or select <strong>H-Wall / V-Wall</strong> below the board) to block 2 cells.
        </li>
        <li>
          <strong>Fair Play (!):</strong> You cannot place a wall that cuts off a player&apos;s last remaining path to their goal row.
        </li>
      </ul>
    </ModalShell>
  );
}
