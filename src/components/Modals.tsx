import { AnimatePresence, motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import type { AIDifficulty, GameMode } from '../game/types.ts';
import type { BlocadeRoomRow } from '../lib/supabase.ts';

import {
  IconBot,
  IconClose,
  IconGlobe,
  IconLocal2P,
} from './Icons.tsx';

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
  difficulty: AIDifficulty;
  onSelectMode: (m: GameMode) => void;
  onSelectDifficulty: (d: AIDifficulty) => void;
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
  onOpenMcp: () => void;
}

export function ModeLobbyModal({
  open,
  onClose,
  mode,
  difficulty,
  onSelectMode,
  onSelectDifficulty,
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
  onOpenMcp,
}: ModeLobbyModalProps) {
  return (
    <ModalShell open={open} title="Game Mode & Multiplayer" onClose={onClose}>
      <div className="modal-section">
        <div className="mode-grid">
          <button
            type="button"
            className={`mode-card ${mode === 'ai' ? 'active' : ''}`}
            onClick={() => {
              onSelectMode('ai');
              onClose();
            }}
          >
            <span className="mode-icon"><IconBot /></span>
            <strong>Vs Bot AI</strong>
            <span>Built-in smart solver</span>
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
            <span>Pass & play on 1 screen</span>
          </button>
          <button
            type="button"
            className={`mode-card ${mode === 'online' ? 'active' : ''}`}
            onClick={() => onSelectMode('online')}
          >
            <span className="mode-icon"><IconGlobe /></span>
            <strong>Online / AI MCP</strong>
            <span>Supabase Realtime room</span>
          </button>
        </div>
      </div>

      {mode === 'ai' && (
        <div className="modal-section">
          <span className="section-label">Bot Difficulty</span>
          <div className="segmented">
            <button
              type="button"
              className={difficulty === 'casual' ? 'active' : ''}
              onClick={() => onSelectDifficulty('casual')}
            >
              Casual
            </button>
            <button
              type="button"
              className={difficulty === 'tactical' ? 'active' : ''}
              onClick={() => onSelectDifficulty('tactical')}
            >
              Tactical (Hard)
            </button>
          </div>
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

              <div className="create-actions-row">
                <button
                  type="button"
                  className="btn-primary flex-1"
                  disabled={onlineBusy}
                  onClick={onCreateRoom}
                >
                  {onlineBusy ? 'Creating...' : 'Create Room'}
                </button>
                <button type="button" className="btn-secondary" onClick={onOpenMcp}>
                  AI MCP Setup
                </button>
              </div>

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
                  <p className="muted small">No rooms waiting. Create one or invite an AI via MCP!</p>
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
                  ? `Waiting for friend or MCP AI to join code ${activeRoom.code}...`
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

interface McpModalProps {
  open: boolean;
  onClose: () => void;
  activeRoomCode?: string;
}

export function McpModal({ open, onClose, activeRoomCode }: McpModalProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const mcpUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/mcp`
      : 'https://blocade-game.vercel.app/api/mcp';
  const cliCmd = `agy mcp add blocade "${mcpUrl}"`;

  function copyCmd() {
    void navigator.clipboard.writeText(cliCmd);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1800);
  }

  return (
    <ModalShell open={open} title="Play vs AI via MCP Server" onClose={onClose}>
      <div className="mcp-info">
        <p className="muted small">
          Connect any AI agent (Antigravity, Claude Code, Cursor, Gemini CLI) to play live against you in an Online room!
        </p>

        <div className="code-block-box">
          <div className="code-block-header">
            <span>Remote MCP Endpoint (Streamable HTTP)</span>
            <button type="button" className="link-btn" onClick={copyCmd}>
              {copiedCmd ? 'Copied!' : 'Copy CLI Cmd'}
            </button>
          </div>
          <code>{cliCmd}</code>
        </div>

        {activeRoomCode && (
          <div className="status-pill">
            Tell your AI agent: <strong>&ldquo;Join BLOCADE room {activeRoomCode} and play against me!&rdquo;</strong>
          </div>
        )}

        <div className="section-label">Available MCP Tools</div>
        <ul className="rules-list">
          <li>
            <code>list_waiting_rooms</code> — Find open rooms waiting for an opponent
          </li>
          <li>
            <code>create_room</code> — Host a new room as Green and return play URL
          </li>
          <li>
            <code>join_room</code> — Join a room code as Red (e.g., AI Agent)
          </li>
          <li>
            <code>get_game_state</code> — Read 9×9 ASCII board, legal moves &amp; shortest paths
          </li>
          <li>
            <code>make_move</code> — Move pawn or place a wall (synced live via Supabase Realtime!)
          </li>
        </ul>
      </div>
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
          <strong>Place Wall (10 each):</strong> Tap any groove (or select <strong>Wall ━ / ┃</strong> below the board) to block 2 cells.
        </li>
        <li>
          <strong>Fair Play (!):</strong> You cannot place a wall that cuts off a player&apos;s last remaining path to their goal row.
        </li>
      </ul>
    </ModalShell>
  );
}
