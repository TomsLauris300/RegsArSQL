// One modifier table built from every progression system: workshop upgrades, prestige perks,
// talents, research, relics, achievements and companions. Everything in the game reads G.m.
import { applyWorks } from './works.js';
import {
  magCap, baseDmg, fireInterval, ballSpeed, ballRadius, spreadDeg, bloomDeg, multiChance, critChance, critMul,
  carryCap, refineRate, turretInterval, turretDmg, TUN, masteryTotal,
  overdriveMul,
} from './config.js';
import { TALENTS, RESEARCH, RELICS, ACHIEVEMENTS, relicLevel, setsOwned } from './meta.js';
import { ASC_UPS } from './ascend.js';
import { dailyMod } from './daily.js';
import { TRIALS, trialById } from './trials.js';
import { BOONS } from './boons.js';
import { PRESSURES, pressureBonus } from './pressure.js';
import { applyLoot } from './items.js';
import { CACHE_LUCK } from './caches.js';
import { applyPrestige } from './prestige.js';

export function achPoints(S) { let p = 0; for (const a of ACHIEVEMENTS) if (S.ach.includes(a.id)) p += a.pts; return p; }

export function computeMods(S) {
  const m = {
    dmgMul: 1, rateMul: 1, speedMul: 1, spreadMul: 1, critAdd: 0, critMulAdd: 0, ricoAdd: 0, ballsAdd: 0, bounceAdd: 0, extraShots: 0,
    blastRadMul: 1, chainDmgMul: 1, tntMul: 1, tntRad: 1, splashAdd: 0, collapseLoot: 0, armorMul: 1, elemMul: 1, explodeChance: 0,
    carryAdd: 0, magnetMul: 1, valueMul: 1, capsuleMul: 1, dropMul: 1, xpMul: 1, goldChance: 0, rareMul: 1, fossilMul: 1, powerMul: 1,
    refineMul: 1, yieldAdd: 0, droneSpeedMul: 1, droneCargoMul: 1, droneAdd: 0, droneMaxAdd: 0, turretRateMul: 1, turretDmgMul: 1, turretMaxAdd: 0,
    discount: 0, eventRate: 1, gremlinLuck: 1, comboTime: 1, comboMul: 1, collapseAt: TUN.collapseAt, fusionLvl: 3, labSpeed: 1, offlineMul: 1, shardMul: 1,
    companions: [], compSlots: 1, deadeye: false, motherlode: false, overseer: false, chute: false, autochute: false, foreman: false,
    turretAI: false, talentBonus: false, relicDouble: false, boonChoices: 0, wardenRegen: 1, boonLuck: 1, boonRerolls: 1, startAdd: 0, keepAuto: 0, modMaxAdd: 0, comboFloor: 0, carryMul: 1, lootLuck: 1, boostTime: 1, dustMul: 1, cacheLuck: 1, rarLuck: 1, hourglass: 0, abilityCd: 1, barrageAdd: 0, chargeTime: 1.1, chargeDmg: 1, chargePierce: 0, hpMul: 1, loneBall: false, noCrew: false, noRico: false, timeLimit: 0,
  };
  Object.assign(m, { burrow: 0, essMul: 1, emberMul: 1, offlineCapAdd: 0, twinBore: 0, autoAsc: 0, autoReset: 0, rekindle: 0, emberW: 0, riftW: 0,
    wardenDmg: 1, wardenCaches: 0, secondSun: false, headUps: 0, veinAdd: 0, seamChance: 0, voidOrb: 0, shardForge: 0 });
  const P = S.perks, U = S.up;
  // prestige perks
  m.dmgMul *= Math.pow(1.2, P.might); m.valueMul *= 1 + 0.2 * P.greed; m.rateMul *= 1 + 0.08 * P.haste;
  m.discount += 0.04 * P.thrift; m.rareMul *= 1 + 0.06 * P.luck;
  m.burrow += P.tunnel || 0; m.veinAdd += 0.06 * (P.veinsight || 0); m.seamChance += 0.02 * (P.seams || 0);
  // ascension (permanent)
  for (const u of ASC_UPS) { const l = S.asc.up[u.id] || 0; if (l) u.eff(m, l); }
  // Core Breach (Ember Forge) and Legacy Marks: permanent
  applyPrestige(S, m);
  applyWorks(S, m);
  // trials: permanent rewards, plus the active trial's restriction
  for (const t of TRIALS) if ((S.trialsDone || []).includes(t.id)) t.perm(m);
  if (S.trial) trialById(S.trial.id)?.restrict(m);
  // today's Daily Dig modifier
  if (S.daily && S.daily.day) dailyMod(S.daily.day).eff(m);
  // talents (per run)
  for (const t of TALENTS) { const r = S.talents[t.id] || 0; if (r) t.eff(m, r); }
  // research (permanent)
  for (const r of RESEARCH) if (S.research.done.includes(r.id)) r.eff(m);
  // relics (permanent)
  for (const r of RELICS) { const l = relicLevel(S.relicN[r.id] || 0); if (l) r.eff(m, l); }
  for (const z of setsOwned(S)) z.eff(m);
  // pressure (this run's chosen handicaps) pays extra shards
  for (const p of PRESSURES) { const r = (S.pressure || {})[p.id] || 0; if (r) p.eff(m, r); }
  m.shardMul *= 1 + pressureBonus(S.pressure);
  // warden boons (per run; after research so additive boons stack on top)
  for (const b of BOONS) { const s = (S.boons || {})[b.id] || 0; if (s) b.eff(m, s); }
  // gear, collection finds and active boosts (items.js)
  applyLoot(S, m); CACHE_LUCK.v = m.cacheLuck;
  // achievements: +2% damage and value per point
  const ap = achPoints(S); m.dmgMul *= 1 + 0.02 * ap; m.valueMul *= 1 + 0.02 * ap;
  // block mastery: +1% damage and value per rank
  const mr = masteryTotal(S); m.dmgMul *= 1 + 0.01 * mr; m.valueMul *= 1 + 0.01 * mr; m.mastery = mr;
  // companions that change stats
  if (S.comp.active.includes('hauler')) m.carryAdd += 20 * (S.comp.lv.hauler || 0);

  // derived values
  m.dmg = baseDmg(U.dmg) * m.dmgMul * overdriveMul(U.overdrive || 0);
  m.fireInterval = Math.max(0.02, fireInterval(U.rate || 0) / m.rateMul) || fireInterval(0);
  m.speed = ballSpeed(U.speed) * m.speedMul;
  m.radius = ballRadius(U.size);
  m.spread = spreadDeg(U.acc) * m.spreadMul;
  m.bloom = bloomDeg(U.stab) * m.spreadMul;
  m.magCap = Math.max(1, Math.floor(magCap(U.balls || 0) + m.ballsAdd) || 1);   // the magazine: fire a burst, balls reload one by one
  m.maxBalls = Math.max(3, 2 * m.magCap);                  // soft cap on balls in flight (echo/split limits key off this)
  m.multi = multiChance(U.multi);
  m.crit = Math.min(100, critChance(U.crit) + m.critAdd);
  m.critMul = critMul(U.critd) + m.critMulAdd;
  m.chargeDmg *= 1 + 0.25 * (U.slug || 0); m.chargeTime *= Math.pow(0.95, U.slug || 0); m.chargePierce += (U.slug >= 10 ? 1 : 0) + (U.slug >= 20 ? 1 : 0);
  m.bounces = U.rubber + m.bounceAdd;   // a plain ball fizzles on its first hit; Rubber teaches it to bounce
  m.burrow += U.drill || 0;
  m.mom = 0.03 * U.mom;
  m.rico = 0.1 * U.rico + m.ricoAdd;
  m.overpen = 0.04 * U.overpen;
  m.splash = 0.12 * U.impact + m.splashAdd;
  m.move = 5.5 * (1 + 0.1 * U.move);
  m.magnet = (1.8 + 0.6 * U.magnet) * m.magnetMul;
  m.carry = Math.round((carryCap(U.carry) + m.carryAdd) * m.carryMul);
  m.luckDouble = 0.05 * U.luck; m.capsuleMul *= 1 + 0.1 * U.luck;
  m.powerTime = (1 + 0.15 * U.power) * m.powerMul;
  m.drones = U.drone + m.droneAdd;
  m.droneSpeed = 7 * (1 + 0.15 * U.dspeed) * m.droneSpeedMul;
  m.droneCap = Math.round((10 + 4 * U.dspeed) * m.droneCargoMul);
  m.turrets = U.turret;
  m.turretInterval = turretInterval(U.trate) / m.turretRateMul;
  m.turretDmg = turretDmg(U.tdmg) * m.turretDmgMul;
  m.turretSpeed = 1.5 * (1 + 0.25 * (U.tspeed || 0));   // = config turretSpeed
  m.turretRush = 0.8 * (U.tspeed || 0);                  // = config turretRush
  m.turretBurst = 1 + (U.tburst || 0);
  m.refine = refineRate(U.refine) * m.refineMul;
  m.yield = 1 + 0.08 * U.yield + m.yieldAdd;
  m.discount = Math.min(0.6, m.discount);
  m.comboWindow = 1.6 * m.comboTime;
  if (m.loneBall) { m.magCap = 1; m.maxBalls = 1; m.multi = 0; m.extraShots = 0; }
  if (m.noCrew) { m.drones = 0; m.turrets = 0; m.companions = []; }
  if (m.noRico) m.rico = 0;
  if (m.noTurrets) m.turrets = 0;
  return m;
}
