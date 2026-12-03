'use strict';
const fs = require('fs');
const path = require('path');

function normClip(c, where) {
  if (typeof c === 'string') return { src: c };
  if (c && typeof c.src === 'string') return { ...c };
  throw new Error(`${where}: clip must be a path string or {src, durationMs}`);
}

function normClips(list, where) {
  if (!Array.isArray(list)) return [];
  return list.map((c, i) => normClip(c, `${where}[${i}]`));
}

/** Validate and normalise a config object. Throws with a readable message. */
function normalizeConfig(raw) {
  const cfg = JSON.parse(JSON.stringify(raw || {}));
  if (!Array.isArray(cfg.tiers) || cfg.tiers.length === 0) throw new Error('config.tiers must be a non-empty array');
  const ids = new Set();
  cfg.tiers = cfg.tiers.map((t, i) => {
    if (!t.id) throw new Error(`tiers[${i}].id is required`);
    if (ids.has(t.id)) throw new Error(`duplicate tier id "${t.id}"`);
    ids.add(t.id);
    if (typeof t.minCoins !== 'number' || t.minCoins < 0) throw new Error(`tiers[${i}].minCoins must be a number >= 0`);
    const clips = normClips(t.clips, `tiers[${i}].clips`);
    if (clips.length === 0) throw new Error(`tiers[${i}] ("${t.id}") needs at least one clip`);
    return { label: t.id, ...t, clips };
  });
  cfg.gifts = cfg.gifts || {};
  for (const [name, g] of Object.entries(cfg.gifts)) g.clips = normClips(g.clips, `gifts.${name}.clips`);
  if (cfg.goal) {
    if (!(cfg.goal.targetCoins > 0)) throw new Error('goal.targetCoins must be > 0');
    cfg.goal.clips = normClips(cfg.goal.clips, 'goal.clips');
  }
  if (cfg.social) {
    for (const [k, r] of Object.entries(cfg.social)) r.clips = normClips(r.clips, `social.${k}.clips`);
  }
  if (cfg.battle) {
    cfg.battle.winClips = normClips(cfg.battle.winClips, 'battle.winClips');
    cfg.battle.tieClips = normClips(cfg.battle.tieClips, 'battle.tieClips');
    (cfg.battle.teams || []).forEach((t, i) => { t.winClips = t.winClips ? normClips(t.winClips, `battle.teams[${i}].winClips`) : undefined; });
    if (cfg.battle.enabled && (!cfg.battle.teams || cfg.battle.teams.length < 2)) throw new Error('battle.teams needs at least 2 teams');
  }
  cfg.baseLoop = cfg.baseLoop ? normClip(cfg.baseLoop, 'baseLoop') : null;
  cfg.overlay = { mode: 'overlay', ...(cfg.overlay || {}) };
  if (!['overlay', 'fullscreen'].includes(cfg.overlay.mode)) throw new Error('overlay.mode must be "overlay" or "fullscreen"');
  cfg.queue = { maxLength: 50, agingMs: 60000, gapMs: 300, ...(cfg.queue || {}) };
  cfg.currency = { usdPerCoin: 0.0133, ...(cfg.currency || {}) };
  cfg.sources = cfg.sources || {};
  return cfg;
}

function loadConfig(file) {
  const p = path.resolve(file);
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  return normalizeConfig(raw);
}

/** every clip path referenced by the config (for existence checks) */
function allClips(cfg) {
  const out = [];
  const add = (l) => (l || []).forEach((c) => out.push(c));
  if (cfg.baseLoop) out.push(cfg.baseLoop);
  cfg.tiers.forEach((t) => add(t.clips));
  Object.values(cfg.gifts || {}).forEach((g) => add(g.clips));
  if (cfg.goal) add(cfg.goal.clips);
  Object.values(cfg.social || {}).forEach((r) => add(r.clips));
  if (cfg.battle) {
    add(cfg.battle.winClips);
    add(cfg.battle.tieClips);
    (cfg.battle.teams || []).forEach((t) => add(t.winClips));
  }
  return out;
}

module.exports = { loadConfig, normalizeConfig, allClips };
