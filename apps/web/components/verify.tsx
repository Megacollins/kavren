'use client';

// "Verify": asks the circuit on X Layer again, right now, from this browser, and compares with the scores
// on screen. eval() is a read, so there is no transaction to link to; the proof is that anyone can repeat it.

import { useState } from 'react';
import { scoreOnChain, KAVREN_PROCESSOR, type Candidate } from '@kavren/circuits';
import { xLayerClient } from '@/lib/chain';

const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';

export function VerifyScores({ circuit, candidates, check }: { circuit: number; candidates: Candidate[]; check: (scores: number[]) => boolean }) {
  const [s, setS] = useState<{ state: 'idle' | 'busy' | 'same' | 'different' | 'down'; block?: string }>({ state: 'idle' });
  async function run() {
    setS({ state: 'busy' });
    try {
      const pc = xLayerClient();
      const [scores, block] = await Promise.all([scoreOnChain(pc as any, circuit, candidates), pc.getBlockNumber()]);
      setS({ state: check(scores) ? 'same' : 'different', block: block.toString() });
    } catch {
      setS({ state: 'down' });
    }
  }
  return (
    <div className="mt-3 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={run} disabled={s.state === 'busy'} className="font-semibold text-brass underline underline-offset-4 hover:text-brass-bright disabled:opacity-50">
          {s.state === 'busy' ? 'Asking X Layer…' : 'Verify on X Layer'}
        </button>
        <a href={`${EXPLORER}/address/${KAVREN_PROCESSOR.circuits}`} target="_blank" rel="noopener noreferrer" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-bone">Contract ↗</a>
      </div>
      <p className="mt-1" role="status">
        {s.state === 'same' && <span className="text-win">Circuit #{circuit} gave the same scores again at block {s.block}.</span>}
        {s.state === 'different' && <span className="text-ember">Circuit #{circuit} gave different scores at block {s.block}.</span>}
        {s.state === 'down' && <span className="text-ember">X Layer did not answer. Try again in a moment.</span>}
      </p>
    </div>
  );
}
