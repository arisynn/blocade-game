import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { validateWallPlacement } from '../game/engine.js';
import {
  GRID_SIZE,
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
  type Position,
  type Wall,
} from '../game/types.js';
import { PawnIllustration, VictoryTrophyArt } from './Icons.js';

export type InputTool = 'auto' | 'move' | 'wall-h' | 'wall-v';

interface BoardProps {
  state: GameState;
  validMoves: Position[];
  canInteract: boolean;
  localPlayerLabel?: string;
  greenName?: string;
  redName?: string;
  inputTool: InputTool;
  invalidAlert: { r: number; c: number; orientation: Orientation; message: string } | null;
  countdown?: number | null;
  countdownSub?: string;
  xpReward?: number | null;
  greenDist: number;
  redDist: number;
  onAction: (action: GameAction) => void;
  onInvalidWall: (wall: Omit<Wall, 'owner'>, reason: string) => void;
  onRematch?: () => void;
  onOpenModes?: () => void;
}

const TRACK_COUNT = GRID_SIZE * 2 - 1;
const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;

const CONFETTI_PIECES = [
  { x: -112, y: -74, r: -38, color: '#6FD0AC', w: 9, h: 5 },
  { x: -78, y: -102, r: 24, color: '#F59A91', w: 7, h: 7 },
  { x: -32, y: -116, r: -54, color: '#F2C06B', w: 10, h: 5 },
  { x: 26, y: -118, r: 42, color: '#9D96EC', w: 8, h: 5 },
  { x: 74, y: -98, r: -28, color: '#6FD0AC', w: 7, h: 7 },
  { x: 114, y: -70, r: 52, color: '#F59A91', w: 10, h: 5 },
  { x: -124, y: -14, r: 30, color: '#F2C06B', w: 8, h: 5 },
  { x: 122, y: -12, r: -42, color: '#9D96EC', w: 9, h: 5 },
  { x: -96, y: 52, r: -24, color: '#9D96EC', w: 7, h: 7 },
  { x: 96, y: 54, r: 34, color: '#6FD0AC', w: 9, h: 5 },
];

function wallToGridStyle(wall: Omit<Wall, 'owner'>) {
  if (wall.orientation === 'h') {
    return {
      gridRow: `${wall.r * 2 + 2}`,
      gridColumn: `${wall.c * 2 + 1} / ${wall.c * 2 + 4}`,
    };
  }
  return {
    gridRow: `${wall.r * 2 + 1} / ${wall.r * 2 + 4}`,
    gridColumn: `${wall.c * 2 + 2}`,
  };
}

export function Board({
  state,
  validMoves,
  canInteract,
  localPlayerLabel,
  greenName = 'Mint',
  redName = 'Coral',
  inputTool,
  invalidAlert,
  countdown = null,
  countdownSub,
  xpReward = null,
  greenDist,
  redDist,
  onAction,
  onInvalidWall,
  onRematch,
  onOpenModes,
}: BoardProps) {
  const [hoverWall, setHoverWall] = useState<Omit<Wall, 'owner'> | null>(null);

  const validMoveSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of validMoves) {
      s.add(`${m.r},${m.c}`);
    }
    return s;
  }, [validMoves]);

  const hoverValidation = useMemo(() => {
    if (!hoverWall || !canInteract) return null;
    return validateWallPlacement(state, hoverWall, state.turn);
  }, [hoverWall, canInteract, state]);

  const allowWallHover = canInteract && inputTool !== 'move' && state.wallsLeft[state.turn] > 0;
  const allowPawnClick = canInteract && (inputTool === 'auto' || inputTool === 'move');

  function handleSlotHover(r: number, c: number, orientation: Orientation) {
    if (!allowWallHover) return;
    const clampedR = Math.min(Math.max(r, 0), GRID_SIZE - 2);
    const clampedC = Math.min(Math.max(c, 0), GRID_SIZE - 2);
    const resolvedOrientation =
      inputTool === 'wall-h' ? 'h' : inputTool === 'wall-v' ? 'v' : orientation;
    setHoverWall({ r: clampedR, c: clampedC, orientation: resolvedOrientation });
  }

  function handleSlotClick(r: number, c: number, orientation: Orientation) {
    if (!canInteract) return;
    if (inputTool === 'move') return;
    if (state.wallsLeft[state.turn] <= 0) {
      onInvalidWall({ r: 0, c: 0, orientation }, 'No walls remaining!');
      return;
    }
    const clampedR = Math.min(Math.max(r, 0), GRID_SIZE - 2);
    const clampedC = Math.min(Math.max(c, 0), GRID_SIZE - 2);
    const resolvedOrientation =
      inputTool === 'wall-h' ? 'h' : inputTool === 'wall-v' ? 'v' : orientation;
    const candidate = { r: clampedR, c: clampedC, orientation: resolvedOrientation };
    const check = validateWallPlacement(state, candidate, state.turn);
    if (!check.valid) {
      const msg =
        check.reason === 'no-path'
          ? 'Keep at least one open path to the goal!'
          : check.reason === 'crossing'
            ? 'Cannot cross an existing wall'
            : 'Cannot overlap another wall';
      onInvalidWall(candidate, msg);
      return;
    }
    setHoverWall(null);
    onAction({ type: 'wall', wall: candidate });
  }

  function renderPawn(player: Player) {
    const pos = state.pawns[player];
    const isTurn = state.turn === player && !state.winner;
    return (
      <motion.div
        key={`pawn-${player}`}
        layout
        layoutId={`pawn-${player}`}
        transition={{
          layout: { type: 'spring', stiffness: 320, damping: 25, mass: 0.72 },
          duration: 0.35,
          ease: SMOOTH_EASE,
        }}
        animate={
          isTurn
            ? { scale: 1.04, y: -1.5 }
            : { scale: 0.94, y: 0 }
        }
        className={`pawn pawn-${player} ${isTurn ? 'pawn-active' : ''}`}
        style={{
          gridRow: pos.r * 2 + 1,
          gridColumn: pos.c * 2 + 1,
        }}
        aria-label={`${player === 'green' ? 'Mint' : 'Coral'} pawn at row ${pos.r + 1} column ${pos.c + 1}`}
      >
        {isTurn && (
          <motion.span
            className={`pawn-halo pawn-halo-${player}`}
            initial={{ scale: 0.82, opacity: 0.4 }}
            animate={{ scale: [0.88, 1.24, 0.88], opacity: [0.5, 0.14, 0.5] }}
            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
        <PawnIllustration color={player} />
      </motion.div>
    );
  }

  const tracks = Array.from({ length: TRACK_COUNT }, (_, i) => i);
  const lastWallIndex = state.walls.length - 1;

  const activeName = state.turn === 'green' ? greenName : redName;
  const winnerName = state.winner === 'green' ? greenName : redName;

  const winHeadline = state.winner
    ? localPlayerLabel
      ? state.winner === (localPlayerLabel.toLowerCase() as Player)
        ? 'Victory!'
        : `${winnerName} Wins`
      : `${winnerName} Wins`
    : '';

  return (
    <motion.div
      className="board-shell"
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={
        invalidAlert
          ? { opacity: 1, y: 0, scale: 1, x: [0, -5, 5, -3, 3, 0] }
          : { opacity: 1, y: 0, scale: 1, x: 0 }
      }
      transition={{ duration: invalidAlert ? 0.28 : 0.42, ease: SMOOTH_EASE }}
    >
      <div className="board-brand-bar">
        <div className="board-title-wrap">
          <span className="blocade-badge">BLOCADE</span>
          <span className="board-move-counter">Move {state.moveCount}</span>
        </div>

        <div className="board-status-group">
          <AnimatePresence>
            {(greenDist <= 2 || redDist <= 2) && !state.winner && (
              <motion.span
                key="match-point"
                initial={{ scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.75, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                className="match-point-chip"
              >
                Match Point
              </motion.span>
            )}
          </AnimatePresence>
          <motion.span
            key={state.winner ? `win-${state.winner}` : `turn-${state.turn}`}
            initial={{ y: -4, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.22, ease: SMOOTH_EASE }}
            className={`board-turn-chip turn-chip-${state.winner ?? state.turn}`}
          >
            <span className={`dot dot-${state.winner ?? state.turn}`} />
            {state.winner ? `${winnerName} Won` : `${activeName}'s Turn`}
          </motion.span>
        </div>
      </div>

      <div
        className="board-grid"
        onMouseLeave={() => setHoverWall(null)}
        role="grid"
        aria-label="Blocade 9 by 9 board"
      >
        {tracks.map((tr) =>
          tracks.map((tc) => {
            const isCellRow = tr % 2 === 0;
            const isCellCol = tc % 2 === 0;

            if (isCellRow && isCellCol) {
              const r = tr / 2;
              const c = tc / 2;
              const isValidTarget = allowPawnClick && validMoveSet.has(`${r},${c}`);
              const zoneClass =
                r === 0
                  ? `cell-goal-green ${greenDist <= 2 ? 'cell-goal-pulse-green' : ''}`
                  : r === 8
                    ? `cell-goal-red ${redDist <= 2 ? 'cell-goal-pulse-red' : ''}`
                    : '';
              return (
                <motion.button
                  key={`c-${r}-${c}`}
                  type="button"
                  disabled={!isValidTarget}
                  whileHover={isValidTarget ? { scale: 1.05 } : undefined}
                  whileTap={isValidTarget ? { scale: 0.93 } : undefined}
                  onClick={() => {
                    if (isValidTarget) {
                      setHoverWall(null);
                      onAction({ type: 'move', to: { r, c } });
                    }
                  }}
                  className={`board-cell ${zoneClass} ${isValidTarget ? 'cell-valid' : ''}`}
                  style={{ gridRow: tr + 1, gridColumn: tc + 1 }}
                  aria-label={`Cell ${r + 1},${c + 1}${isValidTarget ? ' valid move' : ''}`}
                >
                  {isValidTarget && (
                    <motion.span
                      initial={{ scale: 0.35, opacity: 0 }}
                      animate={{ scale: [0.84, 1.08, 0.84], opacity: [0.78, 1, 0.78] }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                      className={`move-dot move-dot-${state.turn}`}
                    />
                  )}
                </motion.button>
              );
            }

            if (!isCellRow && isCellCol) {
              const r = (tr - 1) / 2;
              const c = tc / 2;
              return (
                <div
                  key={`gh-${r}-${c}`}
                  className={`groove-hit groove-h ${allowWallHover ? 'groove-interactive' : ''}`}
                  style={{ gridRow: tr + 1, gridColumn: tc + 1 }}
                  onMouseEnter={() => handleSlotHover(r, c, 'h')}
                  onClick={() => handleSlotClick(r, c, 'h')}
                />
              );
            }

            if (isCellRow && !isCellCol) {
              const r = tr / 2;
              const c = (tc - 1) / 2;
              return (
                <div
                  key={`gv-${r}-${c}`}
                  className={`groove-hit groove-v ${allowWallHover ? 'groove-interactive' : ''}`}
                  style={{ gridRow: tr + 1, gridColumn: tc + 1 }}
                  onMouseEnter={() => handleSlotHover(r, c, 'v')}
                  onClick={() => handleSlotClick(r, c, 'v')}
                />
              );
            }

            const r = (tr - 1) / 2;
            const c = (tc - 1) / 2;
            return (
              <div
                key={`gi-${r}-${c}`}
                className={`groove-hit groove-i ${allowWallHover ? 'groove-interactive' : ''}`}
                style={{ gridRow: tr + 1, gridColumn: tc + 1 }}
                onMouseEnter={() => handleSlotHover(r, c, inputTool === 'wall-v' ? 'v' : 'h')}
                onClick={() => handleSlotClick(r, c, inputTool === 'wall-v' ? 'v' : 'h')}
              />
            );
          }),
        )}

        {/* Placed walls with smooth tactile settle */}
        {state.walls.map((w, idx) => (
          <motion.div
            key={`wall-${idx}-${w.orientation}-${w.r}-${w.c}`}
            initial={idx === lastWallIndex ? { scale: 1.24, opacity: 0.25 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 23 }}
            className={`placed-wall wall-${w.owner} wall-${w.orientation} ${
              idx === lastWallIndex ? 'wall-latest' : ''
            }`}
            style={wallToGridStyle(w)}
          />
        ))}

        {/* Hover preview wall */}
        {hoverWall && hoverValidation && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.14 }}
            className={`placed-wall preview-wall wall-${state.turn} wall-${hoverWall.orientation} ${
              hoverValidation.valid ? 'preview-valid' : 'preview-invalid'
            }`}
            style={wallToGridStyle(hoverWall)}
          />
        )}

        {/* Gentle sky-blue illegal wall badge */}
        <AnimatePresence>
          {(invalidAlert || (hoverWall && hoverValidation && !hoverValidation.valid)) && (
            <motion.div
              key="illegal-bang"
              initial={{ scale: 0.35, rotate: -14, opacity: 0 }}
              animate={{ scale: [1.18, 0.95, 1], rotate: 0, opacity: 1 }}
              exit={{ scale: 0.45, opacity: 0 }}
              transition={{ duration: 0.2, ease: SMOOTH_EASE }}
              className="illegal-badge"
              style={{
                gridRow: (invalidAlert?.r ?? hoverWall!.r) * 2 + 2,
                gridColumn: (invalidAlert?.c ?? hoverWall!.c) * 2 + 2,
              }}
              title={invalidAlert?.message || 'Illegal wall placement'}
            >
              !
            </motion.div>
          )}
        </AnimatePresence>

        {/* Sculpted pastel pawns */}
        {renderPawn('red')}
        {renderPawn('green')}
      </div>

      {/* Floating in-board gentle warning pill (zero layout shift!) */}
      <AnimatePresence>
        {invalidAlert && (
          <motion.div
            initial={{ y: 12, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 8, opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2, ease: SMOOTH_EASE }}
            className="board-floating-alert"
            role="alert"
          >
            <span className="toast-bang">!</span>
            <span>{invalidAlert.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3-2-1-PLAY! Direct-Match Countdown Overlay */}
      <AnimatePresence>
        {countdown !== null && (
          <motion.div
            key="countdown-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="countdown-overlay"
            role="status"
            aria-live="assertive"
          >
            <motion.div
              key={`cd-${countdown}`}
              initial={{ scale: 0.45, opacity: 0, rotate: -10 }}
              animate={{ scale: [1.18, 0.96, 1], opacity: 1, rotate: 0 }}
              exit={{ scale: 1.35, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className={`countdown-badge ${countdown === 0 ? 'countdown-go' : ''}`}
            >
              {countdown === 0 ? 'PLAY!' : countdown}
            </motion.div>
            <motion.div
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="countdown-sub"
            >
              {countdownSub || `${greenName} vs ${redName}`}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pastel Motion-Graphic Victory Celebration Overlay */}
      <AnimatePresence>
        {state.winner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="win-overlay"
            role="dialog"
            aria-live="polite"
          >
            <div className="win-starburst" aria-hidden="true" />
            {/* Pastel Confetti Ribbons */}
            <div className="win-confetti-layer" aria-hidden="true">
              {CONFETTI_PIECES.map((c, idx) => (
                <motion.span
                  key={idx}
                  className="confetti-piece"
                  style={{ background: c.color, width: c.w, height: c.h }}
                  initial={{ x: 0, y: 0, scale: 0.2, rotate: 0, opacity: 0 }}
                  animate={{
                    x: c.x,
                    y: c.y,
                    scale: [0.4, 1.15, 0.95],
                    rotate: c.r,
                    opacity: [0, 1, 0.85],
                  }}
                  transition={{
                    duration: 0.72,
                    delay: 0.05 + idx * 0.025,
                    ease: SMOOTH_EASE,
                  }}
                />
              ))}
            </div>

            <motion.div
              initial={{ scale: 0.82, y: 20, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 330, damping: 24 }}
              className="win-card"
            >
              <motion.div
                initial={{ y: -16, scale: 0.72, rotate: -6 }}
                animate={{ y: 0, scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20, delay: 0.08 }}
              >
                <VictoryTrophyArt winner={state.winner} />
              </motion.div>

              <motion.h2
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.28, ease: SMOOTH_EASE, delay: 0.14 }}
                className="win-title"
              >
                {winHeadline}
              </motion.h2>
              <div className={`win-underline win-underline-${state.winner}`} />
              {xpReward !== null && xpReward > 0 && (
                <motion.div
                  initial={{ scale: 0.6, y: 8, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 20, delay: 0.2 }}
                  className="xp-reward-pill"
                >
                  +{xpReward} XP Earned
                </motion.div>
              )}
              <p className="win-sub">
                Finished in <strong>{state.moveCount}</strong> moves · {winnerName} reached the goal row
              </p>
              <div className="win-actions">
                {onRematch && (
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    className="btn-primary"
                    onClick={onRematch}
                  >
                    Play Again
                  </motion.button>
                )}
                {onOpenModes && (
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    className="btn-secondary"
                    onClick={onOpenModes}
                  >
                    Change Mode
                  </motion.button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
