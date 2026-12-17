// Exchange contracts: three rotating objectives that pay out on top of normal sales.
import { CONTRACT_KINDS, valueScale } from './config.js';

const PAY = { break: 1, deliver: 2.2, combo: 1.4, depth: 2, bank: 1.6 };

export function rollContract(S) {
  let seed = (S.contractSeed++ * 9301 + 49297) % 2147483647;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  r();
  const kind = CONTRACT_KINDS[Math.floor(r() * CONTRACT_KINDS.length)];
  const n = S.layer;
  const c = kind.make(n, r);
  c.k = kind.k; c.have = 0; c.done = false; c.text = c.text.replace('{need}', c.need);
  if (c.k === 'depth') c.have = S.layer - 1;
  c.reward = Math.round(60 * valueScale(n) * (1 + n / 12) * PAY[c.k]);
  c.lens = r() < 0.35 ? 2 + Math.floor(n / 4) : 0;
  return c;
}

export function ensureContracts(S) {
  S.contracts = S.contracts.filter(c => !c.claimed);
  while (S.contracts.length < 3) S.contracts.push(rollContract(S));
}

// Returns the contract that just completed, if any.
export function contractEvent(S, kind, val) {
  let done = null;
  for (const c of S.contracts) {
    if (c.done || c.k === 'deliver') continue;
    if (kind === 'break' && c.k === 'break' && c.t === val) c.have++;
    else if (kind === c.k && (kind === 'combo' || kind === 'bank' || kind === 'depth')) c.have = Math.max(c.have, val);
    else continue;
    if (c.have >= c.need) { c.done = true; done = c; }
  }
  return done;
}
