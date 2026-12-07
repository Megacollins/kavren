import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nigerianDraft as draft, draughts, draughtsMoves, draughtsPosition, cellOf, squareNo, engineFor, ratingKey, rulesConfig, rulesOf, replay, hash32, isKing, checkersOwner, DRAFT_RATED, type DraughtsState, type DraftOptions } from '../src/index.ts';

type P = Parameters<typeof draughtsPosition>[0];
const pos = (p: P, o?: Partial<DraftOptions>) => draughtsPosition(p, 'nigerian', o);
const legal = (s: DraughtsState) => draft.legalActions(s);
const play = (s: DraughtsState, ...moves: string[]) => moves.reduce((x, m) => draft.apply(x, draft.decode(m)), s);

test('10x10, 20 pieces each on the dark squares, White first, men step forward', () => {
  const s = draft.init({}, '');
  assert.equal(s.board.length, 100);
  assert.equal(s.board.filter((p) => p === 1).length, 20);
  assert.equal(s.board.filter((p) => p === 3).length, 20);
  assert.ok(s.board.every((p, i) => p === 0 || (Math.floor(i / 10) + (i % 10)) % 2 === 1));
  assert.equal(s.turn, 0);
  assert.deepEqual(legal(s), ['31-26', '31-27', '32-27', '32-28', '33-28', '33-29', '34-29', '34-30', '35-30']);
  assert.deepEqual(legal(pos({ white: [28], black: [1] })), ['28-22', '28-23']);
});

test('capturing is mandatory, and a capture must be continued to its end', () => {
  assert.deepEqual(legal(pos({ white: [28, 50], black: [22, 1] })), ['28x17']);
  const s = pos({ white: [28, 50], black: [23, 13, 1] });
  assert.deepEqual(legal(s), ['28x19x8']); // stopping on 19 is not allowed
  assert.throws(() => play(s, '28x19'), /legal/);
  assert.throws(() => play(s, '50-44'), /legal/);
});

test('no maximum-capture rule: any capture may be chosen', () => {
  const p = { white: [28], black: [22, 23, 13] };
  assert.deepEqual(legal(pos(p)), ['28x17', '28x19x8']);
  assert.deepEqual(draughts.legalActions(draughtsPosition(p)), ['28x19x8']); // International would force the pair
});

test('flying kings: any distance, capture from afar, any free landing square, and chains', () => {
  assert.equal(legal(pos({ whiteKings: [28], black: [5] })).length, 16);
  assert.deepEqual(legal(pos({ whiteKings: [46], black: [28] })), ['46x10', '46x14', '46x19', '46x23', '46x5']);
  assert.ok(legal(pos({ whiteKings: [46], black: [28, 23] })).every((m) => !m.includes('x'))); // two in a row block
  // 46 takes 28; stopping on 19 also takes 13 or 14... so landings with a further capture must go on, others may stop.
  const s = pos({ whiteKings: [46], black: [28, 13] });
  const ms = legal(s);
  assert.ok(ms.some((m) => m.split('x').length === 3), 'chain available');
  assert.ok(ms.includes('46x23') && ms.includes('46x5'), 'a shorter capture is still a free choice');
  assert.ok(!ms.includes('46x19'), 'but a sequence that can continue may not stop');
});

test('a piece is never jumped twice, and captured pieces stay until the move ends', () => {
  for (let k = 0; k < 300; k++) {
    const sq = [...Array(50).keys()].map((x) => x + 1).sort((a, b) => hash32(`d${k}:${a}`) - hash32(`d${k}:${b}`));
    const s = pos({ whiteKings: [sq[0]], black: sq.slice(1, 9) });
    for (const m of draughtsMoves(s)) {
      assert.equal(new Set(m.captures).size, m.captures.length);
      if (!m.captures.length) continue;
      const n = draft.apply(s, m.path.map(squareNo).join('x'));
      assert.equal(n.board.filter((p) => checkersOwner(p) === 1).length, 8 - m.captures.length);
    }
  }
});

test('promotion: a man reaching the far row in a capture stops there and is crowned', () => {
  // 13 takes 8 and lands on 2. Piece 7 could be taken next, but the man is crowned and the move is over.
  const p = { white: [13], black: [8, 7, 45] };
  assert.deepEqual(legal(pos(p)), ['13x2']);
  const s = play(pos(p), '13x2');
  assert.equal(s.board[cellOf(2)], 2);
  assert.equal(s.board[cellOf(7)], 3);
  assert.equal(s.turn, 1);
  assert.deepEqual(draughts.legalActions(draughtsPosition(p)), ['13x2x11']); // International passes through as a man
  assert.equal(play(pos({ white: [7], black: [45] }), '7-1').board[cellOf(1)], 2);
  assert.equal(play(pos({ black: [38], white: [42, 1], turn: 1 }), '38x47').board[cellOf(47)], 4);
});

test('option: men capture backward', () => {
  const p = { white: [28], black: [33] };
  assert.deepEqual(legal(pos(p)), ['28x39']);
  assert.deepEqual(legal(pos(p, { menCaptureBackward: false })), ['28-22', '28-23']);
  assert.deepEqual(legal(pos({ ...p, turn: 1 }, { menCaptureBackward: false })), ['33-38', '33-39']);
  assert.ok(legal(pos({ whiteKings: [28], black: [33] }, { menCaptureBackward: false })).includes('28x39')); // kings always can
});

test('option: a player reduced to one piece loses', () => {
  const p = { white: [28, 50], black: [23, 1] };
  assert.equal(draft.outcome(play(pos(p), '28x19')).over, false);
  assert.deepEqual(draft.outcome(play(pos(p, { onePieceLoses: true }), '28x19')), { over: true, winners: [0], reason: 'reduced to one piece' });
});

test('win: no pieces, or no legal move', () => {
  assert.deepEqual(draft.outcome(play(pos({ white: [28], black: [23] }), '28x19')), { over: true, winners: [0], reason: 'all pieces captured' });
  // Black's man on 36 is blocked by 41 and cannot jump it, because 47 is occupied.
  assert.deepEqual(draft.outcome(pos({ black: [36], white: [41, 47], turn: 1 })), { over: true, winners: [0], reason: 'no legal moves' });
});

test('draws: threefold repetition, and 25 king moves each without a capture', () => {
  let s = pos({ whiteKings: [47], white: [35, 50], blackKings: [4], black: [16, 1] });
  const cycle = ['47-42', '4-9', '42-47', '9-4'];
  s = play(s, ...cycle);
  assert.equal(draft.outcome(s).over, false);
  assert.equal(draft.outcome(play(s, ...cycle)).reason, 'threefold repetition');
  const q: DraughtsState = { ...pos({ whiteKings: [47], blackKings: [4] }), quiet: 49 };
  assert.equal(draft.outcome(q).over, false);
  assert.equal(draft.outcome(play(q, '47-42')).reason, '25 king moves each');
  assert.equal(play({ ...pos({ whiteKings: [47], white: [35], blackKings: [4] }), quiet: 49 }, '35-30').quiet, 0);
  assert.equal(pos({ whiteKings: [47], blackKings: [4] }).endgame, null); // no lone-king limits here
});

// A second move generator, written from the rules in a different way (squares as "r,c" in a Map), to compare with.
function reference(s: DraughtsState): string[] {
  const at = new Map<string, number>();
  s.board.forEach((p, i) => p && at.set(`${Math.floor(i / 10)},${i % 10}`, p));
  const on = (r: number, c: number) => r >= 0 && c >= 0 && r < 10 && c < 10;
  const mine = (p?: number) => p !== undefined && (s.turn === 0 ? p < 3 : p > 2);
  const fwd = s.turn === 0 ? -1 : 1, far = s.turn === 0 ? 0 : 9;
  const caps = new Set<string>(), steps = new Set<string>();
  const num = (r: number, c: number) => r * 5 + (c >> 1) + 1;
  for (const [k, p] of at) {
    if (!mine(p)) continue;
    const [r0, c0] = k.split(',').map(Number);
    const king = p === 2 || p === 4;
    const rest = new Map(at);
    rest.delete(k);
    const go = (r: number, c: number, taken: string[]) => {
      let extended = false;
      if (king || !taken.length || r !== far)
        for (const dr of [-1, 1]) for (const dc of [-1, 1]) {
          if (!king && !s.rules.menCaptureBackward && dr !== fwd) continue;
          let y = r + dr, x = c + dc;
          while (king && on(y, x) && !rest.has(`${y},${x}`)) { y += dr; x += dc; }
          const v = `${y},${x}`;
          if (!on(y, x) || !rest.has(v) || mine(rest.get(v)) || taken.includes(v)) continue;
          for (let a = y + dr, b = x + dc; on(a, b) && !rest.has(`${a},${b}`); a += dr, b += dc) {
            extended = true;
            go(a, b, [...taken, v]);
            if (!king) break;
          }
        }
      if (!extended && taken.length) caps.add(`${num(r0, c0)}>${num(r, c)}:${[...taken].sort()}`);
    };
    go(r0, c0, []);
    for (const dr of [-1, 1]) for (const dc of [-1, 1]) {
      if (!king && dr !== fwd) continue;
      for (let y = r0 + dr, x = c0 + dc; on(y, x) && !at.has(`${y},${x}`); y += dr, x += dc) {
        steps.add(`${num(r0, c0)}>${num(y, x)}:`);
        if (!king) break;
      }
    }
  }
  return [...(caps.size ? caps : steps)].sort();
}
const signature = (s: DraughtsState) =>
  draughtsMoves(s).map((m) => `${squareNo(m.path[0])}>${squareNo(m.path.at(-1)!)}:${m.captures.map((i) => `${Math.floor(i / 10)},${i % 10}`).sort()}`).sort();

test('fuzz: every position of random games has the same moves as the reference; games finish and replay exactly', () => {
  let positions = 0, widest = 0;
  const reasons = new Set<string>();
  for (const menCaptureBackward of [true, false])
    for (const onePieceLoses of [true, false])
      for (let g = 0; g < 60; g++) {
        const config = { ruleset: 'nigerian' as const, rules: { menCaptureBackward, onePieceLoses } };
        let s = draft.init(config, '');
        const actions: string[] = [];
        while (draft.toAct(s) !== null) {
          const l = legal(s);
          assert.deepEqual(signature(s), reference(s));
          positions++;
          widest = Math.max(widest, l.length);
          const a = l[hash32(`n${g}/${actions.length}`) % l.length];
          const before = s.board.filter((p) => checkersOwner(p) === s.turn).length;
          const mover = s.turn;
          s = play(s, a);
          assert.equal(s.board.filter((p) => checkersOwner(p) === mover).length, before);
          for (let c = 0; c < 10; c++) assert.ok(s.board[c] !== 1 && s.board[90 + c] !== 3, 'a man on the far row is always crowned');
          actions.push(a);
          assert.ok(actions.length < 2000, 'game does not end');
        }
        reasons.add(draft.outcome(s).reason!);
        assert.deepEqual(replay(draft, { game: 'checkers', config, seed: '', actions }).at(-1), s);
      }
  assert.ok(positions > 10_000 && widest < 400, `${positions} positions, at most ${widest} moves`);
  assert.ok(reasons.has('reduced to one piece') && reasons.has('all pieces captured'), [...reasons].join(', '));
});

test('ruleset: engine, rating key, fixed rated options, and a full summary', () => {
  assert.equal(engineFor('checkers', { ruleset: 'nigerian' }), draft);
  assert.equal(ratingKey('checkers', { ruleset: 'nigerian' }), 'checkers:nigerian');
  assert.deepEqual(rulesConfig('checkers', { ruleset: 'nigerian', rules: { onePieceLoses: true, menCaptureBackward: 'x' } }), { ruleset: 'nigerian', rules: { menCaptureBackward: true, onePieceLoses: true } });
  assert.deepEqual(rulesConfig('checkers', { ruleset: 'nigerian', rules: { onePieceLoses: true } }, true).rules, DRAFT_RATED);
  assert.deepEqual(rulesConfig('checkers', {}), { ruleset: 'english' });
  assert.ok(rulesOf('checkers', { ruleset: 'nigerian', rules: { onePieceLoses: true } }).some((x) => /one piece/.test(x)));
  assert.ok(!rulesOf('checkers', { ruleset: 'nigerian' }).some((x) => /one piece/.test(x)));
  assert.ok(!isKing(1));
});
