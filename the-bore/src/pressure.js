// Pressure: optional handicaps chosen before a Depth Reset. Each rank makes the next run harder
// and raises the Core shards it pays. Unlocked after three Depth Resets.
const P = (id, name, max, bonus, desc, eff) => ({ id, name, max, bonus, desc, eff });
export const PRESSURES = [
  P('dense', 'Dense Rock', 3, 0.12, r => `Blocks have +${40 * r}% health`, (m, r) => { m.hpMul *= 1 + 0.4 * r; }),
  P('lean', 'Lean Veins', 2, 0.10, r => `${20 * r}% fewer resource drops`, (m, r) => { m.dropMul *= 1 - 0.2 * r; }),
  P('wrath', 'Wrathful Wardens', 2, 0.15, r => `Wardens regenerate ${r + 1}x as fast`, (m, r) => { m.wardenRegen *= 1 + r; }),
  P('brittle', 'Brittle Combos', 2, 0.08, r => `Combo window ${30 * r}% shorter`, (m, r) => { m.comboTime *= 1 - 0.3 * r; }),
  P('thin', 'Thin Magazine', 2, 0.12, r => `${2 * r} fewer balls in the air`, (m, r) => { m.ballsAdd -= 2 * r; }),
  P('shaky', 'Shaky Hands', 2, 0.08, r => `Spread +${50 * r}%`, (m, r) => { m.spreadMul *= 1 + 0.5 * r; }),
  P('dues', 'Union Dues', 2, 0.10, r => `Workshop upgrades cost ${25 * r}% more`, (m, r) => { m.discount -= 0.25 * r; }),
];
export const PRESSURE_UNLOCK = 3;
export function pressureBonus(p) { let b = 0; for (const x of PRESSURES) b += x.bonus * ((p || {})[x.id] || 0); return b; }
