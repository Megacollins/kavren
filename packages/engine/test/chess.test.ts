import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chess, replay, IllegalAction, type ChessState } from '../src/index.ts';

const play = (moves: string[], start?: string) => moves.reduce<ChessState>((s, m) => chess.apply(s, m), chess.init(start ? { start } : {}, 'seed'));

test('20 opening moves, white to act', () => {
  const s = chess.init({}, 'x');
  assert.equal(chess.legalActions(s).length, 20);
  assert.equal(chess.toAct(s), 0);
});

test('illegal moves are rejected and state is not mutated', () => {
  const s = chess.init({}, 'x');
  assert.throws(() => chess.apply(s, 'e2e5'), IllegalAction);
  assert.throws(() => chess.decode('castle'), IllegalAction);
  chess.apply(s, 'e2e4');
  assert.equal(s.moves.length, 0);
});

test("fool's mate", () => {
  const s = play(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(chess.outcome(s), { over: true, winners: [1], reason: 'checkmate' });
  assert.equal(chess.toAct(s), null);
  assert.throws(() => chess.apply(s, 'a2a3'), IllegalAction);
});

test('castling, en passant and promotion', () => {
  const castle = play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']);
  assert.ok(chess.legalActions(castle).includes('e1g1'));
  const ep = play(['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  assert.ok(chess.legalActions(ep).includes('e5d6'));
  const promo = chess.init({ start: '8/P6k/8/8/8/8/8/K7 w - - 0 1' }, 's');
  for (const p of ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n']) assert.ok(chess.legalActions(promo).includes(p));
});

test('stalemate is a draw', () => {
  const s = chess.init({ start: 'k7/8/1Q6/8/8/8/8/7K b - - 0 1' }, 's');
  assert.deepEqual(chess.outcome(s), { over: true, winners: [], reason: 'stalemate' });
});

test('threefold repetition is a draw (needs move history, not just the position)', () => {
  const s = play(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
  assert.equal(chess.outcome(s).reason, 'threefold repetition');
});

test('replay reproduces the game from its record', () => {
  const actions = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
  const states = replay(chess, { game: 'chess', config: {}, seed: 's', actions });
  assert.equal(states.length, 5);
  assert.deepEqual(states[4].moves, actions);
  assert.throws(() => replay(chess, { game: 'chess', config: {}, seed: 's', actions: ['e2e4', 'e2e4'] }), IllegalAction);
});
