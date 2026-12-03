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
  onAction: (action: GameAction) => void;
  onInvalidWall: (wall: Omit<Wall, 'owner'>, reason: string) => void;
  onRematch?: () => void;
}

const TRACK_COUNT = GRID_SIZE * 2 - 1; // 17 tracks: 9 cells + 8 gaps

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
  onAction,
  onInvalidWall,
  onRematch,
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
          ? 'Illegal wall: cannot block all paths to goal!'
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
      <div
        key={`pawn-${player}`}
        className={`pawn pawn-${player} ${isTurn ? 'pawn-active' : ''}`}
        style={{
          gridRow: pos.r * 2 + 1,
          gridColumn: pos.c * 2 + 1,
        }}
        aria-label={`${player} pawn at row ${pos.r + 1} column ${pos.c + 1}`}
      >
        <span className="pawn-shine" />
      </div>
    );
  }

  const tracks = Array.from({ length: TRACK_COUNT }, (_, i) => i);

  return (
    <div className="board-shell">
      <div className="board-brand-bar">
        <span className="blocade-badge">BLOCADE</span>
        <span className="board-turn-chip">
          <span className={`dot dot-${state.turn}`} />
          {state.winner
            ? `${state.winner === 'green' ? 'Green' : 'Red'} Wins`
            : `${state.turn === 'green' ? 'Green' : 'Red'}'s Turn`}
        </span>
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
              const zoneClass = r === 0 ? 'cell-goal-green' : r === 8 ? 'cell-goal-red' : '';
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
                  {isValidTarget && <span className={`move-dot move-dot-${state.turn}`} />}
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

        {/* Placed walls */}
        {state.walls.map((w, idx) => (
          <div
            key={`wall-${idx}-${w.orientation}-${w.r}-${w.c}`}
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

        {/* Blue ! illegal wall warning badge (matching video) */}
        {(invalidAlert || (hoverWall && hoverValidation && !hoverValidation.valid)) && (
          <div
            className="illegal-badge"
            style={{
              gridRow: (invalidAlert?.r ?? hoverWall!.r) * 2 + 2,
              gridColumn: (invalidAlert?.c ?? hoverWall!.c) * 2 + 2,
            }}
            title={invalidAlert?.message || 'Illegal wall placement'}
          >
            !
          </div>
        )}

        {/* Pawns */}
        {renderPawn('red')}
        {renderPawn('green')}
      </div>

      {/* Victory Overlay matching video */}
      {state.winner && (
        <div className="win-overlay" role="dialog" aria-live="polite">
          <div className="win-card">
            <svg className="win-crown" viewBox="0 0 64 48" fill="none" aria-hidden="true">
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
            </svg>
            <h2 className="win-title">
              {localPlayerLabel
                ? state.winner === (localPlayerLabel.toLowerCase() as Player)
                  ? 'You win'
                  : `${state.winner === 'green' ? 'Green' : 'Red'} wins`
                : state.winner === 'green'
                  ? 'You win'
                  : 'Red wins'}
            </h2>
            <div className={`win-underline win-underline-${state.winner}`} />
            <p className="win-sub">
              Completed in {state.moveCount} moves ·{' '}
              {state.winner === 'green' ? 'Green' : 'Red'} reached the goal row
            </p>
            {onRematch && (
              <button type="button" className="btn-primary" onClick={onRematch}>
                Play Again
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
