import assert from 'node:assert/strict';
import { test } from 'node:test';
import { antigravityAgent } from '../src/game/agents/antigravityAgent.js';
import { casualBot } from '../src/game/agents/casualBot.js';
import { codexAgent } from '../src/game/agents/codexAgent.js';
import { chooseSearchedAction } from '../src/game/agents/codexSearch.js';
import { chooseAIMove } from '../src/game/ai.js';
import {
  applyAction,
  createInitialState,
  getValidPawnMoves,
  shortestPathLength,
  validateWallPlacement,
} from '../src/game/engine.js';
import type { Position } from '../src/game/types.js';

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
  const s1 = applyAction(s, { type: 'wall', wall: { r: 4, c: 3, orientation: 'h' } });
  assert.ok(s1);

  assert.equal(
    validateWallPlacement(s1, { r: 4, c: 3, orientation: 'v' }).reason,
    'crossing',
  );
  assert.equal(
    validateWallPlacement(s1, { r: 4, c: 4, orientation: 'h' }).reason,
    'overlap',
  );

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

test('Antigravity agent advances decisively without oscillating when row 0 is partially walled', () => {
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
  const res = antigravityAgent.chooseMove(s, 'green', {
    recentPositions: [{ r: 1, c: 3 }],
    moveHistory: [],
  });
  assert.equal(res.action.type, 'move');
  if (res.action.type === 'move') {
    assert.deepEqual(res.action.to, { r: 1, c: 1 });
  }
});

test('Antigravity defeats Casual Bot in a full simulated arena match', () => {
  let s = createInitialState();
  const recent: Record<'green' | 'red', Position[]> = {
    green: [s.pawns.green],
    red: [s.pawns.red],
  };

  for (let step = 0; step < 120 && !s.winner; step++) {
    const p = s.turn;
    const agent = p === 'green' ? antigravityAgent : casualBot;
    const res = agent.chooseMove(s, p, { recentPositions: recent[p], moveHistory: [] });
    const next = applyAction(s, res.action);
    assert.ok(next, `Step ${step}: ${agent.name} produced illegal move`);
    recent[p] = [...recent[p], next.pawns[p]].slice(-6);
    s = next;
  }

  assert.equal(s.winner, 'green', 'Antigravity should defeat Casual Bot cleanly');
});

test('Codex blocks an immediate win even when the search budget is exhausted', () => {
  const state = createInitialState();
  state.turn = 'red';
  state.pawns = { green: { r: 1, c: 4 }, red: { r: 4, c: 6 } };

  const action = chooseSearchedAction(state, 'red', 1.0, [], 0);
  assert.equal(action.type, 'wall');
  const defended = applyAction(state, action);
  assert.ok(defended);
  assert.ok(!getValidPawnMoves(defended, 'green').some(({ r }) => r === 0));
});

test('Codex accounts for the opponent jumping the pawn in a fixed maze', () => {
  const state = createInitialState();
  state.pawns = { green: { r: 5, c: 4 }, red: { r: 3, c: 4 } };
  state.wallsLeft = { green: 0, red: 0 };

  const action = chooseSearchedAction(state, 'green', 1.0, [], 0);
  assert.deepEqual(action, { type: 'move', to: { r: 6, c: 4 } });
});

test('Antigravity vs Codex full simulated AI Arena match finishes cleanly', () => {
  let s = createInitialState();
  const recent: Record<'green' | 'red', Position[]> = {
    green: [s.pawns.green],
    red: [s.pawns.red],
  };

  for (let step = 0; step < 180 && !s.winner; step++) {
    const p = s.turn;
    const agent = p === 'green' ? antigravityAgent : codexAgent;
    const res = agent.chooseMove(s, p, { recentPositions: recent[p], moveHistory: [] });
    const next = applyAction(s, res.action);
    assert.ok(next, `Step ${step}: ${agent.name} produced illegal move`);
    recent[p] = [...recent[p], next.pawns[p]].slice(-8);
    s = next;
  }

  assert.ok(s.winner === 'green' || s.winner === 'red', 'Duel must reach a legal winner');
});
