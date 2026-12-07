// Article numbers refer to the FMJD's Annex 1, "Official FMJD rules for international draughts" (2024 edition).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTERNATIONAL, draughts, draughtsMoves, draughtsPosition as pos, afterDraughts, cellOf, squareNo, engineFor, ratingKey, replay, hash32, isKing, checkersOwner, type DraughtsState } from '../src/index.ts';

const legal = (s: DraughtsState) => draughts.legalActions(s);
const play = (s: DraughtsState, ...moves: string[]) => moves.reduce((x, m) => draughts.apply(x, draughts.decode(m)), s);

test('board: 50 dark squares numbered from the top left, long diagonal 5-46, 20 men each, White first [2.6-2.8, 3.3]', () => {
  for (let n = 1; n <= 50; n++) {
    const i = cellOf(n);
    assert.equal(squareNo(i), n);
    assert.equal((Math.floor(i / 10) + (i % 10)) % 2, 1);
  }
  assert.deepEqual([cellOf(1), cellOf(5), cellOf(6), cellOf(46), cellOf(50)], [1, 9, 10, 90, 98]);
  const s = draughts.init({}, '');
  assert.equal(s.turn, 0);
  for (let n = 1; n <= 50; n++) assert.equal(s.board[cellOf(n)], n <= 20 ? 3 : n >= 31 ? 1 : 0);
  assert.deepEqual(legal(s), ['31-26', '31-27', '32-27', '32-28', '33-28', '33-29', '34-29', '34-30', '35-30']);
});

test('move generation matches the published counts from the start position', () => {
  const perft = (board: any, turn: 0 | 1, d: number): number => {
    const ms = draughtsMoves({ board, turn, rules: INTERNATIONAL });
    return d === 1 ? ms.length : ms.reduce((n, m) => n + perft(afterDraughts(board, m), turn === 0 ? 1 : 0, d - 1), 0);
  };
  const b = draughts.init({}, '').board;
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((d) => perft(b, 0, d)), [9, 81, 658, 4265, 27117, 167140]);
});

test('men step forward only but capture both ways, and capturing is mandatory [3.4, 4.1, 4.2]', () => {
  assert.deepEqual(legal(pos({ white: [28], black: [1] })), ['28-22', '28-23']);
  assert.deepEqual(legal(pos({ black: [23], white: [50], turn: 1 })), ['23-28', '23-29']);
  assert.deepEqual(legal(pos({ white: [28, 45], black: [33, 1] })), ['28x39']); // backwards, and the only legal move
});

test('the largest capture is compulsory; men and kings count the same; equal captures are free choice [4.13, 4.14]', () => {
  // 28 could take 22 alone, or 23 and then 13: only the pair is legal.
  assert.deepEqual(legal(pos({ white: [28], black: [22, 23, 13] })), ['28x19x8']);
  // With a fourth piece on 12 the man takes all four and ends where it began. Both directions are one move.
  const ring = draughtsMoves(pos({ white: [28], black: [22, 23, 13, 12] }));
  assert.equal(ring.length, 1);
  assert.equal(ring[0].captures.length, 4);
  assert.equal(ring[0].path.at(-1), cellOf(28));
  // A king may take one king; a man may take two men: the man must capture.
  const t = pos({ white: [42, 19], whiteKings: [5], black: [38, 28], blackKings: [10] });
  assert.ok(draughtsMoves(t).every((m) => m.path[0] === cellOf(42) && m.captures.length === 2));
  // One each way: both allowed, whatever is taken.
  assert.deepEqual(legal(pos({ white: [28], black: [22], blackKings: [23] })), ['28x17', '28x19']);
});

test('kings fly: any distance, capture from afar, land on any free square beyond [3.9, 4.3]', () => {
  assert.equal(legal(pos({ whiteKings: [28], black: [5] })).length, 16); // four squares each way; 5 is occupied
  assert.deepEqual(legal(pos({ whiteKings: [46], black: [28] })), ['46x10', '46x14', '46x19', '46x23', '46x5']);
// Two on one diagonal: the stop between them is free choice, so only the final square tells the moves apart.
  const line = draughtsMoves(pos({ whiteKings: [46], black: [28, 14] }));
  assert.deepEqual(line.map((m) => squareNo(m.path.at(-1)!)).sort((a, b) => a - b), [5, 10]);
  assert.ok(line.every((m) => m.captures.length === 2));
  // Two pieces back to back cannot be jumped.
  assert.ok(legal(pos({ whiteKings: [46], black: [28, 23] })).every((m) => !m.includes('x')));
});

test('a piece cannot be jumped twice, and captured pieces block until the move ends [4.8, 4.11]', () => {
  // Every capture sequence in many king positions uses each piece once.
  for (let k = 0; k < 400; k++) {
    const sq = [...Array(50).keys()].map((x) => x + 1).sort((a, b) => hash32(`${k}:${a}`) - hash32(`${k}:${b}`));
    const s = pos({ whiteKings: [sq[0]], black: sq.slice(1, 9), blackKings: sq.slice(9, 11) });
    for (const m of draughtsMoves(s)) assert.equal(new Set(m.captures).size, m.captures.length);
  }
  // The classic "Turkish stroke": the king must stop in front of a piece it has already captured,
  // which then takes it. Kings sweep 4 pieces and the fifth is out of reach behind a captured one.
  const s = pos({ whiteKings: [47], black: [9, 13, 14, 18, 20, 33] });
  const ms = draughtsMoves(s);
  assert.ok(ms.every((m) => m.captures.length === ms[0].captures.length));
  for (const m of ms) {
    let from = m.path[0];
    const gone: number[] = [];
    m.path.slice(1).forEach((to, i) => {
      const dr = Math.sign(Math.floor(to / 10) - Math.floor(from / 10)), dc = Math.sign((to % 10) - (from % 10));
      const met: number[] = [];
      for (let p = from + dr * 10 + dc; p !== to; p += dr * 10 + dc) if (s.board[p] !== 0) met.push(p);
      assert.deepEqual(met, [m.captures[i]]); // exactly one piece per jump, never one already taken
      assert.ok(!gone.includes(met[0]));
      gone.push(met[0]);
      from = to;
    });
  }
});

test('a man is crowned only when its move ends on the far row [3.5, 4.15]', () => {
  const s = play(pos({ white: [7], black: [45] }), '7-1');
  assert.equal(s.board[cellOf(1)], 2);
  // 13 takes 8 landing on 2 (far row), then must continue backwards over 7... to 11: it stays a man.
  const p = pos({ white: [13], black: [8, 7, 45] });
  assert.deepEqual(legal(p), ['13x2x11']);
  const after = play(p, '13x2x11');
  assert.equal(after.board[cellOf(11)], 1);
  assert.equal(after.board[cellOf(2)], 0);
  assert.ok(!isKing(after.board[cellOf(11)]));
  // Stopping there crowns it.
  assert.equal(play(pos({ white: [13], black: [8, 45] }), '13x2').board[cellOf(2)], 2);
});

test('no pieces or no move loses [7.2]', () => {
  const s = play(pos({ white: [28], black: [23] }), '28x19');
  assert.deepEqual(draughts.outcome(s), { over: true, winners: [0], reason: 'all pieces captured' });
  const blocked = pos({ white: [46, 41, 37], black: [32], turn: 0 });
  assert.equal(draughts.outcome(blocked).over, false);
  assert.deepEqual(draughts.outcome(pos({ black: [46], white: [1], turn: 1 })), { over: true, winners: [0], reason: 'no legal moves' });
});

test('draw: the same position three times with the same player to move [6.1]', () => {
  let s = pos({ whiteKings: [47], white: [35, 50], blackKings: [4], black: [16, 1] });
  const cycle = ['47-42', '4-9', '42-47', '9-4'];
  s = play(s, ...cycle);
  assert.equal(draughts.outcome(s).over, false);
  s = play(s, ...cycle);
  assert.equal(draughts.outcome(s).reason, 'threefold repetition');
});

/** Plays quiet king moves that avoid repeating positions, until the game ends. */
function shuffle(s: DraughtsState, limit = 80) {
  let n = 0;
  while (!draughts.outcome(s).over && n < limit) {
    const options = legal(s).filter((a) => !a.includes('x')).map((a) => draughts.apply(s, a))
      .filter((x) => x.quiet > 0 && legal(x).every((b) => !b.includes('x')) && draughts.outcome(x).reason !== 'threefold repetition');
    if (!options.length) return { s, n, stuck: true };
    const count = (x: DraughtsState) => x.history.filter((h) => h === x.history.at(-1)).length;
    options.sort((a, b) => count(a) - count(b));
    s = options[0];
    n++;
  }
  return { s, n, stuck: false };
}

test('draw: 25 moves each with only kings moving and no capture [6.2]', () => {
  const r = shuffle(pos({ whiteKings: [47], white: [45], blackKings: [4], black: [6] }));
  assert.equal(r.stuck, false);
  assert.equal(r.n, 50);
  assert.equal(draughts.outcome(r.s).reason, '25 king moves each');
  // A man move or a capture restarts the count.
  assert.equal(play(pos({ whiteKings: [47], white: [35], blackKings: [4], black: [16] }), '47-42', '4-9', '35-30').quiet, 0);
});

test('draw: endgames against a lone king, 16 or 5 moves each [6.3, 6.4]', () => {
  const two = shuffle(pos({ whiteKings: [47, 41], blackKings: [4] }));
  assert.equal(two.n, 10);
  assert.equal(draughts.outcome(two.s).reason, '5 moves each against a lone king');
  const one = shuffle(pos({ whiteKings: [47], blackKings: [4] }));
  assert.equal(one.n, 10);
  const base = pos({ whiteKings: [47, 41, 36], blackKings: [4] });
  assert.equal(base.endgame?.kind, 'three');
  assert.equal(pos({ whiteKings: [47], white: [41, 36], blackKings: [4] }).endgame?.kind, 'three'); // a king and two men
  assert.equal(pos({ white: [47, 41, 36], blackKings: [4] }).endgame, null); // no king on the stronger side
  assert.equal(pos({ whiteKings: [47, 41, 36, 31], blackKings: [4] }).endgame, null);
  const at31 = { ...base, endgame: { kind: 'three' as const, plies: 31, diagonal: null } };
  assert.equal(draughts.outcome(at31).over, false);
  assert.equal(draughts.outcome(draughts.apply(at31, legal(at31)[0])).over, true);
  // A lone king on the long diagonal shortens it to 5 each.
  const held = pos({ whiteKings: [47, 48, 49], blackKings: [46] });
  assert.equal(held.endgame?.diagonal, 0);
  assert.equal(draughts.outcome({ ...held, endgame: { kind: 'three', plies: 12, diagonal: 10 } }).reason, 'lone king held the long diagonal');
});

test('draw: a capture inside the 16 moves keeps the limit, and winning on the last move still wins [6.3, 6.4]', () => {
  const s: DraughtsState = { ...pos({ whiteKings: [47, 41], white: [28], blackKings: [5], turn: 1 }), endgame: { kind: 'three', plies: 20, diagonal: null } };
  const cap = legal(s).find((a) => a.includes('x'));
  assert.ok(cap);
  const n = draughts.apply(s, cap!);
  assert.equal(n.endgame?.kind, 'three');
  assert.equal(n.endgame?.plies, 21);
  const last: DraughtsState = { ...pos({ whiteKings: [46, 47], blackKings: [28] }), endgame: { kind: 'two', plies: 9, diagonal: null } };
  const win = draughts.apply(last, legal(last).find((a) => a.startsWith('46x'))!);
  assert.deepEqual(draughts.outcome(win), { over: true, winners: [0], reason: 'all pieces captured' });
});

test('bad input is refused; the ruleset picks the engine and rating key', () => {
  for (const t of ['0-5', '51-46', '32', '32-28-23', 'c3-d4', '32x', '']) assert.throws(() => draughts.decode(t));
  assert.throws(() => play(draughts.init({}, ''), '32-23'), /legal/);
  assert.equal(engineFor('checkers', { ruleset: 'international' }), draughts);
  assert.notEqual(engineFor('checkers', {}), draughts);
  assert.equal(ratingKey('checkers', { ruleset: 'international' }), 'checkers:international');
});

test('fuzz: random games stay legal, finish, and replay exactly', () => {
  const reasons = new Set<string>();
  for (let g = 0; g < 150; g++) {
    let s = draughts.init({}, '');
    const actions: string[] = [];
    while (draughts.toAct(s) !== null) {
      const l = legal(s);
      const a = l[hash32(`${g}/${actions.length}`) % l.length];
      const men = [0, 1].map((x) => s.board.filter((p) => checkersOwner(p) === x).length);
      const taken = a.split('x').length - 1;
      const mover = s.turn;
      s = play(s, a);
      actions.push(a);
      const now = [0, 1].map((x) => s.board.filter((p) => checkersOwner(p) === x).length);
      assert.equal(now[mover], men[mover]);
      assert.equal(now[1 - mover], men[1 - mover] - taken);
      assert.ok(s.board.every((p, i) => p === 0 || (Math.floor(i / 10) + (i % 10)) % 2 === 1));
      assert.ok(actions.length < 2000, 'game does not end');
    }
    reasons.add(draughts.outcome(s).reason!);
    assert.deepEqual(replay(draughts, { game: 'checkers', config: {}, seed: '', actions }).at(-1), s);
  }
  assert.ok(reasons.size >= 3, [...reasons].join(', '));
});
