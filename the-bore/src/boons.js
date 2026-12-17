// Warden Boons: every Warden you destroy offers three run-only boons; take one. Boons stack, reset on
// Depth Reset, and come in three rarities. Picks are the run's build-defining choices.
export const BOON_RARITY = {
  common: { w: 62, color: '#c8b89a', label: 'COMMON' },
  rare: { w: 29, color: '#6ab0ff', label: 'RARE' },
  epic: { w: 9, color: '#c07aff', label: 'EPIC' },
};

const B = (id, rarity, name, max, desc, eff) => ({ id, rarity, name, max, desc, eff });
export const BOONS = [
  B('whet', 'common', 'Whetstone', 5, s => `+${10 * s}% damage`, (m, s) => { m.dmgMul *= 1 + 0.1 * s; }),
  B('trigger', 'common', 'Hair Trigger', 5, s => `+${10 * s}% fire rate`, (m, s) => { m.rateMul *= 1 + 0.1 * s; }),
  B('rubber', 'common', 'Springsteel', 4, s => `+${2 * s} bounces per ball`, (m, s) => { m.bounceAdd += 2 * s; }),
  B('pros', 'common', 'Prospector', 5, s => `+${12 * s}% goods value`, (m, s) => { m.valueMul *= 1 + 0.12 * s; }),
  B('pockets', 'common', 'Deep Pockets', 3, s => `+${25 * s}% sack size`, (m, s) => { m.carryMul *= 1 + 0.25 * s; }),
  B('keen', 'common', 'Keen Eye', 5, s => `+${4 * s}% crit chance`, (m, s) => { m.critAdd += 4 * s; }),
  B('rhythm', 'common', 'Rhythm', 3, s => `+${25 * s}% combo window`, (m, s) => { m.comboTime *= 1 + 0.25 * s; }),
  B('scholar', 'common', 'Field Study', 3, s => `+${20 * s}% XP`, (m, s) => { m.xpMul *= 1 + 0.2 * s; }),
  B('twin', 'rare', 'Twin Barrel', 2, s => `+${s} extra ball per shot`, (m, s) => { m.extraShots += s; }),
  B('cue', 'rare', 'Cue Master', 3, s => `Caroms (ball-on-ball hits) charge +${Math.round(25 * (1 + s))}% damage each`, (m, s) => { m.caromMul = (m.caromMul || 1) + s; }),
  B('bank', 'rare', 'Bank Shot', 3, s => `+${15 * s}% ricochet damage`, (m, s) => { m.ricoAdd += 0.15 * s; }),
  B('arc', 'rare', 'Arc Coil', 3, s => `+${20 * s}% chain and blast damage, +${10 * s}% blast radius`, (m, s) => { m.chainDmgMul *= 1 + 0.2 * s; m.blastRadMul *= 1 + 0.1 * s; }),
  B('crew', 'rare', 'Overtime Crew', 3, s => `+${20 * s}% turret rate and drone speed`, (m, s) => { m.turretRateMul *= 1 + 0.2 * s; m.droneSpeedMul *= 1 + 0.2 * s; }),
  B('adrenal', 'rare', 'Adrenaline', 3, s => `Barrage and Shockwave recharge ${15 * s}% faster`, (m, s) => { m.abilityCd *= 1 - 0.15 * s; }),
  B('gilded', 'rare', 'Gilded Touch', 3, s => `${2 * s}% of blocks drop gold`, (m, s) => { m.goldChance += 0.02 * s; }),
  B('lodestar', 'rare', 'Lodestar', 2, s => `+${40 * s}% pickup magnet range, +${20 * s}% power-up capsule blocks`, (m, s) => { m.magnetMul *= 1 + 0.4 * s; m.capsuleMul *= 1 + 0.2 * s; }),
  B('glass', 'epic', 'Glass Cannon', 1, () => '+50% damage, but a 30% smaller sack', m => { m.dmgMul *= 1.5; m.carryMul *= 0.7; }),
  B('hydra', 'epic', 'Hydra', 1, () => '+3 balls in the air, +4 Barrage balls', m => { m.ballsAdd += 3; m.barrageAdd += 4; }),
  B('midas', 'epic', 'Midas Vein', 1, () => '+40% goods value, +50% rare blocks', m => { m.valueMul *= 1.4; m.rareMul *= 1.5; }),
  B('fault', 'epic', 'Fault Line', 1, () => 'Walls cave in sooner: at 30% of blocks left instead of 20%', m => { m.collapseAt += 0.1; }),
  B('overkill', 'epic', 'Overkill', 1, () => '+1.0x crit damage, +8% crit chance', m => { m.critMulAdd += 1; m.critAdd += 8; }),
  B('frenzy', 'epic', 'Blood Frenzy', 1, () => 'Combos hit 50% harder and never drop below x15', m => { m.comboMul *= 1.5; m.comboFloor = Math.max(m.comboFloor, 15); }),
];
export const boonById = id => BOONS.find(b => b.id === id);

// Roll a draft of `n` distinct boons the player can still take. Epic odds grow with luck.
export function rollBoons(S, n = 3, luck = 1, rng = Math.random) {
  const pool = BOONS.filter(b => (S.boons[b.id] || 0) < b.max);
  const out = [];
  while (out.length < n && pool.length) {
    const wt = b => BOON_RARITY[b.rarity].w * (b.rarity === 'epic' ? luck : 1);
    const tot = pool.reduce((a, b) => a + wt(b), 0);
    let r = rng() * tot, i = 0;
    for (; i < pool.length - 1; i++) { r -= wt(pool[i]); if (r <= 0) break; }
    out.push(pool[i].id); pool.splice(i, 1);
  }
  return out;
}
