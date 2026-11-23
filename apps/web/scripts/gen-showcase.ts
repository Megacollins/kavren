// Builds lib/showcase-game.json from the Phase-1 mainnet game record (poc/out/mainnet-game.json):
// the real 20-ply game whose every move was chosen by eval() of Kavren circuits #1 and #2 on X Layer.
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const rec = JSON.parse(readFileSync(new URL('../../../poc/out/mainnet-game.json', import.meta.url), 'utf8'));
const plies = rec.decisions.map((d: any) => {
  const cands = [...d.candidates].sort((a: any, b: any) => b.score - a.score);
  const chosen = d.candidates.find((c: any) => c.lan === d.chosen);
  return {
    fen: d.fen,
    after: (() => { const g = new Chess(d.fen); g.move({ from: d.chosen.slice(0, 2), to: d.chosen.slice(2, 4), promotion: d.chosen[4] }); return g.fen(); })(),
    uci: d.chosen,
    san: chosen.san,
    circuit: { name: d.circuit.name, id: Number(d.circuit.id) },
    score: chosen.score,
    considered: d.candidates.length,
    top: cands.slice(0, 5).map((c: any) => ({ san: c.san, score: c.score })),
    evalMs: d.chainMs,
  };
});
writeFileSync(new URL('../lib/showcase-game.json', import.meta.url), JSON.stringify({ processor: rec.summary.processor, plies }, null, 1));
console.log(`wrote ${plies.length} plies`);
