import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { validateWallPlacement } from '../game/engine.ts';
import {
  GRID_SIZE,
  type GameAction,
  type GameState,
  type Orientation,
  type Player,
  type Position,
  type Wall,
} from '../game/types.ts';

export type InputTool = 'auto' | 'move' | 'wall-h' | 'wall-v';

interface BoardProps {
  state: GameState;
  validMoves: Position[];
  canInteract: boolean;
  localPlayerLabel?: string;
  inputTool: InputTool;
  invalidAlert: { r: number; c: number; orientation: Orientation; message: string } | null;
  greenDist: number;
  redDist: number;
  onAction: (action: GameAction) => void;
  onInvalidWall: (wall: Omit<Wall, 'owner'>, reason: string) => void;
  onRematch?: () => void;
  onOpenModes?: () => void;
}

const TRACK_COUNT = GRID_SIZE * 2 - 1;
const SNAP_EASE = [0.16, 1, 0.3, 1] as const;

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
  inputTool,
  invalidAlert,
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
          ? 'Illegal wall: cannot trap a player with zero path!'
          : check.reason === 'crossing'
            ? 'Illegal wall: crosses an existing wall'
            : 'Illegal wall: overlaps another wall';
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
          type: 'spring',
          stiffness: 430,
          damping: 25,
          mass: 0.65,
        }}
        animate={
          isTurn
            ? { scale: [1, 1.08, 1.04], y: [0, -2, 0] }
            : { scale: 0.96, y: 0 }
        }
        className={`pawn pawn-${player} ${isTurn ? 'pawn-active' : ''}`}
        style={{
          gridRow: pos.r * 2 + 1,
          gridColumn: pos.c * 2 + 1,
        }}
        aria-label={`${player} pawn at row ${pos.r + 1} column ${pos.c + 1}`}
      >
        <span className="pawn-shine" />
        {isTurn && <span className={`pawn-ring pawn-ring-${player}`} />}
      </motion.div>
    );
  }

  const tracks = Array.from({ length: TRACK_COUNT }, (_, i) => i);
  const lastWallIndex = state.walls.length - 1;

  return (
    <motion.div
      className="board-shell"
      animate={
        invalidAlert
          ? { x: [0, -6, 6, -4, 4, 0] }
          : { scale: state.walls.length > 0 ? [1, 0.993, 1] : 1 }
      }
      transition={{ duration: invalidAlert ? 0.28 : 0.22, ease: SNAP_EASE }}
    >
      <div className="board-brand-bar">
        <span className="blocade-badge">BLOCADE</span>
        <div className="board-status-group">
          {(greenDist <= 2 || redDist <= 2) && !state.winner && (
            <motion.span
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="match-point-chip"
            >
              MATCH POINT
            </motion.span>
          )}
          <span className="board-turn-chip">
            <span className={`dot dot-${state.turn}`} />
            {state.winner
              ? `${state.winner === 'green' ? 'Green' : 'Red'} Wins`
              : `${state.turn === 'green' ? 'Green' : 'Red'} Turn`}
          </span>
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
                <button
                  key={`c-${r}-${c}`}
                  type="button"
                  disabled={!isValidTarget}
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
                      initial={{ scale: 0.3, opacity: 0 }}
                      animate={{ scale: [0.88, 1.12, 0.92], opacity: 0.92 }}
                      transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
                      className={`move-dot move-dot-${state.turn}`}
                    />
                  )}
                </button>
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

        {/* Placed walls with slam kinetic spring */}
        {state.walls.map((w, idx) => (
          <motion.div
            key={`wall-${idx}-${w.orientation}-${w.r}-${w.c}`}
            initial={idx === lastWallIndex ? { scale: 1.35, opacity: 0.5 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
            className={`placed-wall wall-${w.owner} wall-${w.orientation}`}
            style={wallToGridStyle(w)}
          />
        ))}

        {/* Hover preview wall */}
        {hoverWall && hoverValidation && (
          <div
            className={`placed-wall preview-wall wall-${state.turn} wall-${hoverWall.orientation} ${
              hoverValidation.valid ? 'preview-valid' : 'preview-invalid'
            }`}
            style={wallToGridStyle(hoverWall)}
          />
        )}

        {/* Blue ! illegal wall warning badge */}
        <AnimatePresence>
          {(invalidAlert || (hoverWall && hoverValidation && !hoverValidation.valid)) && (
            <motion.div
              key="illegal-bang"
              initial={{ scale: 0.3, rotate: -18, opacity: 0 }}
              animate={{ scale: [1.25, 0.95, 1], rotate: 0, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={{ duration: 0.2, ease: SNAP_EASE }}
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

        {/* Pawns */}
        {renderPawn('red')}
        {renderPawn('green')}
      </div>

      {/* Floating in-board illegal banner (zero layout shift!) */}
      <AnimatePresence>
        {invalidAlert && (
          <motion.div
            initial={{ y: 12, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 8, opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.18, ease: SNAP_EASE }}
            className="board-floating-alert"
            role="alert"
          >
            <span className="toast-bang">!</span> {invalidAlert.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Motion-Graphic Victory Overlay */}
      <AnimatePresence>
        {state.winner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="win-overlay"
            role="dialog"
            aria-live="polite"
          >
            <div className="win-starburst" aria-hidden="true" />
            <motion.div
              initial={{ scale: 0.72, y: 24, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 22 }}
              className="win-card"
            >
              <motion.svg
                initial={{ y: -22, rotate: -10, scale: 0.6 }}
                animate={{ y: 0, rotate: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.08 }}
                className="win-crown"
                viewBox="0 0 64 48"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 38L2 14L19 25L32 8L45 25L62 14L58 38H6Z"
                  fill="url(#crownGrad)"
                  stroke="#FDE68A"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <rect x="6" y="40" width="52" height="5" rx="2.5" fill="#D97706" />
                <circle cx="32" cy="6" r="3" fill="#FEF08A" />
                <circle cx="2" cy="12" r="2.5" fill="#FEF08A" />
                <circle cx="62" cy="12" r="2.5" fill="#FEF08A" />
                <defs>
                  <linearGradient id="crownGrad" x1="32" y1="8" x2="32" y2="38" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FDE047" />
                    <stop offset="1" stopColor="#D97706" />
                  </linearGradient>
                </defs>
              </motion.svg>
              <motion.h2
                initial={{ scale: 1.25, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.28, ease: SNAP_EASE, delay: 0.12 }}
                className="win-title"
              >
                {localPlayerLabel
                  ? state.winner === (localPlayerLabel.toLowerCase() as Player)
                    ? 'You win'
                    : `${state.winner === 'green' ? 'Green' : 'Red'} wins`
                  : state.winner === 'green'
                    ? 'You win'
                    : 'Red wins'}
              </motion.h2>
              <div className={`win-underline win-underline-${state.winner}`} />
              <p className="win-sub">
                {state.moveCount} moves · {state.winner === 'green' ? 'Green' : 'Red'} reached the goal row
              </p>
              <div className="win-actions">
                {onRematch && (
                  <button type="button" className="btn-primary" onClick={onRematch}>
                    Play Again
                  </button>
                )}
                {onOpenModes && (
                  <button type="button" className="btn-secondary" onClick={onOpenModes}>
                    Change Mode
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
