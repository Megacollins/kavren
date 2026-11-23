// Usage (local chain only, see launch config kavren-server-localchain): STATE_FILE=/tmp/t.json node scripts/rehearse-local.ts setup|start|resign
// Local rehearsal driver (local chain only): phase "setup" creates + registers, "start" starts, "resign <round>" resigns white in live matches.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { io } from 'socket.io-client';
const BASE = 'http://localhost:3241', ADMIN = 'local-rehearsal-admin-token-000000';
const F = process.env.STATE_FILE!;
const j = async (p: string, init: any = {}) => { const r = await fetch(BASE + p, init); const b = await r.json(); if (!r.ok) throw new Error(p + ': ' + b.error); return b; };
const phase = process.argv[2];
if (phase === 'setup') {
  const t = await j('/api/admin/tournaments', { method: 'POST', headers: { authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ game: 'chess', name: 'Kavren Open #1', maxPlayers: 8, hours: 24 }) });
  const people: any[] = [];
  for (const name of ['Kim', 'Lee', 'Max']) {
    const g = await j('/api/guest', { method: 'POST', body: JSON.stringify({ name }) });
    const key = generatePrivateKey(); const w = privateKeyToAccount(key);
    const auth = { authorization: `Bearer ${g.token}` };
    const { deadline, typedData } = await j(`/api/tournaments/${t.id}/typed-data?address=${w.address}`, { headers: auth });
    const sig = await w.signTypedData({ ...typedData, message: { ...typedData.message, tournamentId: BigInt(typedData.message.tournamentId), deadline: BigInt(typedData.message.deadline) } });
    await j(`/api/tournaments/${t.id}/register`, { method: 'POST', headers: auth, body: JSON.stringify({ address: w.address, deadline, signature: sig }) });
    people.push({ name, token: g.token, user: g.user, address: w.address.toLowerCase() });
  }
  writeFileSync(F, JSON.stringify({ id: t.id, people }));
  console.log('tournament', t.id, 'registered', people.map((p) => p.name).join(', '));
} else {
  const st = JSON.parse(readFileSync(F, 'utf8'));
  if (phase === 'start') {
    const r = await j(`/api/admin/tournaments/${st.id}/start`, { method: 'POST', headers: { authorization: `Bearer ${ADMIN}` } });
    console.log('started, rounds', r.bracket.length);
  } else if (phase === 'resign') {
    const t = await j(`/api/tournaments/${st.id}`);
    const live = t.bracket.flat().filter((m: any) => m.room && !m.winner);
    for (const m of live) {
      const both = [m.a, m.b].map((a: string) => st.people.find((p: any) => p.address === a));
      const socks = both.map((p: any) => io(BASE, { auth: { token: p.token }, transports: ['websocket'], forceNew: true }));
      await new Promise((r) => setTimeout(r, 1500));
      socks[0].emit('game:resign', { code: m.room });
      await new Promise((r) => setTimeout(r, 4000));
      socks.forEach((s) => s.disconnect());
      console.log('resigned', both[0].name, 'vs', both[1].name, 'in', m.room);
    }
  }
}
process.exit(0);
