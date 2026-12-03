import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  boardKey,
  chooseAdaptiveAgentMove,
  createAgentProfile,
  decodeCompactAction,
  encodeCompactAction,
  precomputeSpeculativeCache,
  recordAgentPosition,
} from '../src/game/agentBrain.js';
import { chooseAIMove } from '../src/game/ai.js';
import {
  applyAction,
  createInitialState,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from '../src/game/engine.js';

test('initial state starts green at bottom center and red at top center', () => {
  const s = createInitialState();
  assert.deepEqual(s.pawns.green, { r: 8, c: 4 });
  assert.deepEqual(s.pawns.red, { r: 0, c: 4 });
  assert.equal(s.turn, 'green');
  assert.equal(shortestPathLength(s.pawns.green, 0, s.walls), 8);
  assert.equal(shortestPathLength(s.pawns.red, 8, s.walls), 8);
});

test('pawn jumps straight over adjacent opponent when unblocked', () => {
  const s = createInitialState();
  s.pawns.green = { r: 4, c: 4 };
  s.pawns.red = { r: 3, c: 4 };
  const moves = getValidPawnMoves(s, 'green');
  assert.ok(moves.some((m) => m.r === 2 && m.c === 4), 'should allow straight jump to (2,4)');
  assert.ok(!moves.some((m) => m.r === 3 && m.c === 4), 'cannot land on opponent');
});

test('pawn side-steps diagonally when straight jump is blocked by a wall', () => {
  const s = createInitialState();
  s.pawns.green = { r: 4, c: 4 };
  s.pawns.red = { r: 3, c: 4 };
  s.walls.push({ r: 2, c: 4, orientation: 'h', owner: 'red' });
  const moves = getValidPawnMoves(s, 'green');
  assert.ok(!moves.some((m) => m.r === 2 && m.c === 4), 'straight jump blocked by wall');
  assert.ok(moves.some((m) => m.r === 3 && m.c === 3), 'diagonal left allowed');
  assert.ok(moves.some((m) => m.r === 3 && m.c === 5), 'diagonal right allowed');
});

test('wall validation rejects crossing, overlap, and total path blocking', () => {
  const s = createInitialState();
  // Place horizontal wall at (4, 3)
  const s1 = applyAction(s, { type: 'wall', wall: { r: 4, c: 3, orientation: 'h' } });
  assert.ok(s1);

  // Crossing at exact intersection (4, 3) vertical must fail
  assert.equal(
    validateWallPlacement(s1, { r: 4, c: 3, orientation: 'v' }).reason,
    'crossing',
  );

  // Overlapping horizontal at (4, 4) must fail
  assert.equal(
    validateWallPlacement(s1, { r: 4, c: 4, orientation: 'h' }).reason,
    'overlap',
  );

  // Build an enclosure around red at (0,4) except bottom exit, then close it with h(1,3)
  const trapState = createInitialState();
  trapState.walls.push(
    { r: 0, c: 3, orientation: 'v', owner: 'green' },
    { r: 0, c: 4, orientation: 'v', owner: 'green' },
  );
  const check = validateWallPlacement(trapState, { r: 1, c: 3, orientation: 'h' });
  assert.equal(check.valid, false);
  assert.equal(check.reason, 'no-path');
});

test('reaching goal row triggers win', () => {
  const s = createInitialState();
  s.pawns.red = { r: 0, c: 0 };
  s.pawns.green = { r: 1, c: 4 };
  const next = applyAction(s, { type: 'move', to: { r: 0, c: 4 } });
  assert.ok(next);
  assert.equal(next.winner, 'green');
});

test('AI chooses a valid legal action', () => {
  const s = createInitialState();
  s.turn = 'red';
  const action = chooseAIMove(s, 'red', 'tactical');
  assert.ok(action);
  const next = applyAction(s, action);
  assert.ok(next);
});

test('AgentLink speculative precompute produces cache hit and compact tokens round-trip', () => {
  const s = createInitialState();
  const afterGreen = applyAction(s, { type: 'move', to: { r: 7, c: 4 } });
  assert.ok(afterGreen);
  const profile = createAgentProfile('adaptive');
  const cache = precomputeSpeculativeCache(afterGreen, 'green', profile);
  assert.ok(cache.size >= 3, 'precomputed replies for human pawn moves');

  const humanMove = applyAction(afterGreen, { type: 'move', to: { r: 1, c: 4 } });
  assert.ok(humanMove);
  const hit = cache.get(boardKey(humanMove));
  assert.ok(hit, 'cache hit for predicted move');
  assert.equal(hit.speculativeHit, true);
  assert.ok(applyAction(humanMove, hit.action));

  const decision = chooseAdaptiveAgentMove(humanMove, 'green', profile);
  assert.ok(applyAction(humanMove, decision.action));

  const tok = encodeCompactAction({ type: 'wall', wall: { r: 3, c: 4, orientation: 'h' } }, 7);
  assert.equal(tok, '7:WH34');
  assert.deepEqual(decodeCompactAction(tok), {
    moveCount: 7,
    action: { type: 'wall', wall: { r: 3, c: 4, orientation: 'h' } },
  });
});

test('AgentLink does not oscillate backwards when row 0 is partially walled', () => {
  const s = createInitialState();
  s.pawns.green = { r: 1, c: 2 };
  s.pawns.red = { r: 5, c: 0 };
  s.wallsLeft.green = 0;
  s.wallsLeft.red = 7;
  s.walls.push(
    { r: 0, c: 1, orientation: 'h', owner: 'red' },
    { r: 0, c: 3, orientation: 'h', owner: 'red' },
    { r: 0, c: 5, orientation: 'h', owner: 'red' },
  );
  let profile = createAgentProfile('adaptive');
  profile = recordAgentPosition(profile, { r: 1, c: 3 });
  const decision = chooseAdaptiveAgentMove(s, 'green', profile);
  assert.equal(decision.action.type, 'move');
  if (decision.action.type === 'move') {
    assert.deepEqual(decision.action.to, { r: 1, c: 1 });
  }
});
