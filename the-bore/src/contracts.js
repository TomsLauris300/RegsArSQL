// Exchange contracts: three rotating objectives that pay out on top of normal sales.
import { CONTRACT_KINDS, valueScale } from './config.js';

const PAY = { break: 1, deliver: 2.2, combo: 1.4, depth: 2, bank: 1.6, elite: 2.6, event: 1.8 };

export function rollContract(S) {
  let seed = (S.contractSeed++ * 9301 + 49297) % 2147483647;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  r();
  // elite contracts only once elite walls can appear (layer 6+)
  const kinds = CONTRACT_KINDS.filter(k => (k.k !== 'elite' || S.layer >= 6) && (k.k !== 'bank' || (S.up.rubber || 0) > 0 || (S.mods.bounce || 0) > 0) && (k.k !== 'combo' || (S.up.balls || 0) >= 3));   // no bank-shot or combo jobs before the gun can do them
  const kind = kinds[Math.floor(r() * kinds.length)];
  const n = S.layer;
  const c = kind.make(n, r);
  c.k = kind.k; c.have = 0; c.done = false; c.text = c.text.replace('{need}', c.need).replace('{s}', c.need > 1 ? 's' : '');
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
    else if (kind === c.k && (kind === 'elite' || kind === 'event')) c.have += val;
    else continue;
    if (c.have >= c.need) { c.done = true; done = c; }
  }
  return done;
}
