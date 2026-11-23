import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkers, sqIndex, replay, IllegalAction, type CheckersState, type Cell } from '../src/index.ts';

function position(pieces: Record<string, Cell>, turn: 0 | 1 = 0): CheckersState {
  const board: Cell[] = Array(64).fill(0);
  for (const [sq, p] of Object.entries(pieces)) board[sqIndex(sq)] = p;
  return { board, turn, quiet: 0, history: [board.join('') + turn] };
}

test('opening: red has 7 moves, all forward steps', () => {
  const s = checkers.init({}, 's');
  assert.equal(checkers.toAct(s), 0);
  assert.deepEqual(checkers.legalActions(s), ['a3-b4', 'c3-b4', 'c3-d4', 'e3-d4', 'e3-f4', 'g3-f4', 'g3-h4']);
  assert.equal(s.board.filter((c) => c === 1).length, 12);
  assert.equal(s.board.filter((c) => c === 3).length, 12);
});

test('captures are mandatory', () => {
  const s = position({ c3: 1, d4: 3, h8: 3 });
  assert.deepEqual(checkers.legalActions(s), ['c3xe5']);
  assert.throws(() => checkers.apply(s, 'c3-b4'), IllegalAction);
});

test('multi-jump must be completed and removes every captured piece', () => {
  const s = position({ a1: 1, b2: 3, d4: 3, h8: 3 });
  assert.deepEqual(checkers.legalActions(s), ['a1xc3xe5']);
  const n = checkers.apply(s, 'a1xc3xe5');
  assert.equal(n.board[sqIndex('b2')], 0);
  assert.equal(n.board[sqIndex('d4')], 0);
  assert.equal(n.board[sqIndex('e5')], 1);
});

test('men cannot capture backwards; kings can', () => {
  const man = position({ d4: 1, c3: 3, h8: 3 });
  assert.ok(!checkers.legalActions(man).some((a) => a.includes('x')));
  const king = position({ d4: 2, c3: 3, h8: 3 });
  assert.deepEqual(checkers.legalActions(king), ['d4xb2']);
});

test('crowning ends the move even if a further jump exists', () => {
  // Red man jumps c7 to land on d8 ... use b6 -> d8 over c7, then a king could jump e7, but the move ends.
  const s = position({ b6: 1, c7: 3, e7: 3, a1: 3 });
  assert.deepEqual(checkers.legalActions(s), ['b6xd8']);
  const n = checkers.apply(s, 'b6xd8');
  assert.equal(n.board[sqIndex('d8')], 2);
  assert.equal(n.turn, 1);
});

test('a player with no moves loses', () => {
  const s = position({ a1: 1, h8: 3 });
  const after = checkers.apply(position({ c3: 1, d4: 3 }), 'c3xe5');
  assert.deepEqual(checkers.outcome(after), { over: true, winners: [0], reason: 'no legal moves' });
  assert.equal(checkers.outcome(s).over, false);
});

test('replay of a short game', () => {
  const actions = ['c3-d4', 'f6-e5', 'd4xf6', 'g7xe5'];
  const states = replay(checkers, { game: 'checkers', config: {}, seed: 's', actions });
  assert.equal(states.length, 5);
  assert.equal(states[4].board.filter((c) => c === 1).length, 11);
  assert.equal(states[4].board.filter((c) => c === 3).length, 11);
});
