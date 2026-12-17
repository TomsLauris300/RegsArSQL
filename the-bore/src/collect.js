// The Collection: 66 unique finds in 11 sets. Seven sets belong to a stratum and only turn up there;
// four are special (Warden trophies, the Cartographer's kit from elite walls and caches, relic gems
// past layer 20, abyssal coins in the deep cycles). Each find gives a small permanent bonus the first
// time; a full set adds a big one. Duplicates melt into dust and credits.
import { findURL, silURL, img } from './art/item-icons.js';
import { fmtBig, STRATA } from './config.js';

const fmt = n => fmtBig(n);
// stars: 1 common, 2 uncommon, 3 rare (rarer within its set)
const STAR_W = { 1: 60, 2: 28, 3: 9 };
const f = (id, name, stars, desc) => ({ id, name, stars, desc });
export const SETS = [
  { id: 'quarry', name: 'Quarry Fossils', where: 'The Quarry (layers 1-10)', st: 0, col: '#c8a070',
    each: ['+2% ore value', m => { m.valueMul *= 1.02; }], bonus: ['+20% ore value, +15% sack size', m => { m.valueMul *= 1.2; m.carryMul *= 1.15; }],
    finds: [f('q_ammo', 'Spiral Ammonite', 1, 'Older than the Bore by a few hundred million years.'), f('q_trilo', 'Trilobite', 1, 'Three lobes, zero opinions.'), f('q_fern', 'Fern Imprint', 1, 'A leaf pressed into stone like a page in a book.'),
      f('q_fish', 'Fish Skeleton', 2, 'Swam here when the Quarry was a sea.'), f('q_tooth', 'Great Tooth', 2, 'From something that did not need a pickaxe.'), f('q_claw', 'Raptor Claw', 3, 'Still sharp. Do not test it.')] },
  { id: 'magma', name: 'Magma Relics', where: 'Magma Veins (11-20)', st: 1, col: '#ff6a2a',
    each: ['+2% damage', m => { m.dmgMul *= 1.02; }], bonus: ['+15% damage, TNT +50% damage', m => { m.dmgMul *= 1.15; m.tntMul *= 1.5; }],
    finds: [f('m_coin', 'Ember Coin', 1, 'Warm to the touch. Always.'), f('m_scale', 'Salamander Scale', 1, 'Shed by something that lives in lava.'), f('m_opal', 'Fire Opal', 1, 'A sunset trapped in glass.'),
      f('m_pearl', 'Lava Pearl', 2, 'Grows in magma oysters. Probably.'), f('m_blade', 'Obsidian Knife', 2, 'Sharper than steel, ruder than glass.'), f('m_rose', 'Magma Rose', 3, 'A flower of cooled fire.')] },
  { id: 'crystal', name: 'Crystal Hoard', where: 'Crystal Caves (21-30)', st: 2, col: '#9ff4ff',
    each: ['+1% crit chance', m => { m.critAdd += 1; }], bonus: ['+0.5x crit damage, +5% crit chance', m => { m.critMulAdd += 0.5; m.critAdd += 5; }],
    finds: [f('c_amethyst', 'Amethyst Cluster', 1, 'Purple spikes, pointy feelings.'), f('c_geode', 'Sky Geode', 1, 'Crack it open and the cave hums.'), f('c_prism', 'Heart Prism', 1, 'Splits light into colours nobody named yet.'),
      f('c_sapph', 'Star Sapphire', 2, 'Six rays inside, if you squint.'), f('c_sing', 'Singing Crystals', 2, 'Hums a note only drills can hear.'), f('c_skull', 'Quartz Skull', 3, 'Nobody carved it. That is the scary part.')] },
  { id: 'ruins', name: 'Sunken Treasure', where: 'Sunken Ruins (31-40)', st: 3, col: '#c8ff8a',
    each: ['+3% XP', m => { m.xpMul *= 1.03; }], bonus: ['+25% XP, +25% cache luck', m => { m.xpMul *= 1.25; m.cacheLuck *= 1.25; }],
    finds: [f('r_coin', "Pirate's Doubloon", 1, 'A skull on one side, a bigger skull on the other.'), f('r_vase', 'Cracked Amphora', 1, 'Held wine. Now holds dust.'), f('r_disc', 'Sun Disc', 1, 'An old calendar. Today is not on it.'),
      f('r_key', 'Jade-eyed Key', 2, 'Opens a door that is underwater.'), f('r_map', 'Treasure Map', 2, 'X marks a spot two kilometres down.'), f('r_idol', 'Jade Idol', 3, 'Its eyes follow the cart.')] },
  { id: 'frozen', name: 'Frozen Curios', where: 'Frozen Abyss (41-50)', st: 4, col: '#bfe8ff',
    each: ['+3% combo window', m => { m.comboTime *= 1.03; }], bonus: ['+25% combo window, combos never drop below x10', m => { m.comboTime *= 1.25; m.comboFloor = Math.max(m.comboFloor, 10); }],
    finds: [f('f_flake', 'Eternal Snowflake', 1, 'Has not melted in ten thousand years.'), f('f_tusk', 'Mammoth Tusk', 1, 'The rest of the mammoth is further down.'), f('f_beetle', 'Beetle in Ice', 1, 'It blinked. Probably.'),
      f('f_compass', 'Frostbitten Compass', 2, 'Points to the coldest thing nearby: you.'), f('f_yeti', 'Yeti Claw', 2, 'Proof, finally.'), f('f_rose', 'Ice Heart', 3, 'Cold, clear and priceless.')] },
  { id: 'fungal', name: 'Hollow Oddities', where: 'Fungal Hollows (51-60)', st: 5, col: '#d08aff',
    each: ['+3% refinery speed', m => { m.refineMul *= 1.03; }], bonus: ['+40% refinery speed, +15% refined output', m => { m.refineMul *= 1.4; m.yieldAdd += 0.15; }],
    finds: [f('h_shroom', 'Glowcap', 1, 'A night-light that grows.'), f('h_pod', 'Spore Pod', 1, 'Do not sneeze near it.'), f('h_amber', 'Amber Drop', 1, 'A fly that took a very long nap.'),
      f('h_moth', 'Lantern Moth Wing', 2, 'Its eyespots really do glow.'), f('h_ring', 'Mycelium Ring', 2, 'A fairy ring for a very small fairy.'), f('h_heart', 'Fungal Heart', 3, 'It beats, slowly, once a minute.')] },
  { id: 'void', name: 'Void Artefacts', where: 'The Void Seam (61-70)', st: 6, col: '#9a7aff',
    each: ['+2% fire rate', m => { m.rateMul *= 1.02; }], bonus: ['+15% fire rate, +2 balls in flight', m => { m.rateMul *= 1.15; m.ballsAdd += 2; }],
    finds: [f('v_coin', 'Null Coin', 1, 'Worth exactly nothing, in every currency.'), f('v_key', 'Warped Key', 1, 'Opens doors that are not there.'), f('v_star', 'Black Star', 1, 'Gives off darkness.'),
      f('v_chart', 'Star Chart', 2, 'Of a sky that is underground.'), f('v_eye', 'Void Eye', 2, 'Stares back. Always.'), f('v_cube', 'Tesseract', 3, 'Bigger on the inside. Much bigger.')] },
  { id: 'warden', name: 'Warden Trophies', where: 'Dropped by Wardens', special: 'warden', col: '#ff5a3a',
    each: ['+4% damage to armor and Wardens', m => { m.armorMul *= 1.04; }], bonus: ['+50% damage to armor and Wardens, +1 Warden Boon choice', m => { m.armorMul *= 1.5; m.boonChoices += 1; }],
    finds: [f('w_heart', 'Stone Heart', 1, 'It used to pump gravel.'), f('w_core', 'Molten Core', 1, 'Still churning.'), f('w_eye', 'Prism Eye', 1, 'Sees in nine colours.'),
      f('w_horn', 'Glacier Horn', 2, 'Blow it and the cave gets colder.'), f('w_spore', 'Spore Crown', 2, 'Grew on the Mother herself.'), f('w_crown', 'Ancient Crown', 3, 'The Wardens had a king.')] },
  { id: 'kit', name: "Cartographer's Kit", where: 'Elite walls and caches', special: 'kit', col: '#e8c890',
    each: ['+3% item and find chance', m => { m.lootLuck *= 1.03; }], bonus: ['+25% item and find chance, boosts last 30% longer', m => { m.lootLuck *= 1.25; m.boostTime *= 1.3; }],
    finds: [f('k_pick', 'First Pickaxe', 1, 'Whoever started the Bore used this.'), f('k_journal', 'Sealed Journal', 1, 'The last page is ripped out.'), f('k_compass', 'Brass Compass', 1, 'Points down.'),
      f('k_lens', 'Surveyor Lens', 2, 'Reveals veins behind the rock.'), f('k_lantern', 'Old Lantern', 2, 'Never runs out of oil.'), f('k_chart', 'Deep Chart', 3, 'A map of the Bore, all the way to the bottom.')] },
  { id: 'gems', name: 'Relic Gems', where: 'Rare anywhere past layer 20', special: 'gems', col: '#ff7ad8',
    each: ['+2% ore value, +2% dust', m => { m.valueMul *= 1.02; m.dustMul *= 1.02; }], bonus: ['+15% gear rarity, +25% dust', m => { m.rarLuck *= 1.15; m.dustMul *= 1.25; }],
    finds: [f('g_topaz', 'Marquise Topaz', 1, 'Cut like a cat\'s eye.'), f('g_emerald', 'Emerald Block', 1, 'Square, green and smug.'), f('g_ruby', 'Teardrop Ruby', 1, 'Cried by a mountain.'),
      f('g_onyx', 'Heart of Onyx', 2, 'Black with a pink spark.'), f('g_dia', 'Trillion Diamond', 2, 'Three sides, all flawless.'), f('g_star', 'Starstone', 3, 'Fell from a sky nobody down here has seen.')] },
  { id: 'deep', name: 'Abyssal Coins', where: 'The deep cycles (layer 71+)', special: 'deep', col: '#c8d0dc',
    each: ['+3% damage and ore value', m => { m.dmgMul *= 1.03; m.valueMul *= 1.03; }], bonus: ['x1.5 damage and ore value', m => { m.dmgMul *= 1.5; m.valueMul *= 1.5; }],
    finds: [f('d_eld', 'Elder Crown Coin', 1, 'Minted by the first diggers.'), f('d_sun', 'Sun Coin', 1, 'A sun nobody down here has seen.'), f('d_moon', 'Chipped Moon Coin', 1, 'Someone bit it to check.'),
      f('d_rune', 'Rune Coin', 2, 'Spends itself if you are not careful.'), f('d_null', 'Holed Null Coin', 2, 'Pay with the hole.'), f('d_star', 'Star Coin', 3, 'The rarest coin in the deep.')] },
];
export const FINDS = SETS.flatMap(z => z.finds.map(x => ({ ...x, set: z.id })));
export const FIND_BY_ID = Object.fromEntries(FINDS.map(x => [x.id, x]));
export const SET_BY_ID = Object.fromEntries(SETS.map(z => [z.id, z]));
export const STAR_COL = { 1: '#c8c0b0', 2: '#4aa0ff', 3: '#ffa424' };

const owned = S => S.loot.col;
export const hasFind = (S, id) => (owned(S)[id] || 0) > 0;
export const setDone = (S, z) => z.finds.every(x => hasFind(S, x.id));
export const foundCount = S => FINDS.filter(x => hasFind(S, x.id)).length;

// permanent bonuses: one small bonus per distinct find, the set bonus once complete
export function applyCollection(S, m) {
  for (const z of SETS) {
    let n = 0; for (const x of z.finds) if (hasFind(S, x.id)) n++;
    for (let i = 0; i < n; i++) z.each[1](m);
    if (n === z.finds.length) z.bonus[1](m);
  }
}

// Which sets can drop here? Stratum set (cycling), gems past 20, abyssal coins in deep cycles.
export function setsAt(layer, src) {
  if (src === 'warden') return [['warden', 1]];
  if (src === 'kit') return [['kit', 1]];
  const st = Math.floor((layer - 1) / 10) % STRATA.length;
  const out = [[SETS.find(z => z.st === st).id, 1]];
  if (layer > 20) out.push(['gems', 0.22]);
  if (layer > 70) out.push(['deep', 0.45]);
  return out;
}
export function rollFind(layer, src, rng = Math.random) {
  const pool = setsAt(layer, src); let t = pool.reduce((a, p) => a + p[1], 0), r = rng() * t, sid = pool[0][0];
  for (const [id, w] of pool) { r -= w; if (r <= 0) { sid = id; break; } }
  const z = SET_BY_ID[sid]; const tw = z.finds.reduce((a, x) => a + STAR_W[x.stars], 0);
  let q = rng() * tw; for (const x of z.finds) { q -= STAR_W[x.stars]; if (q <= 0) return x.id; }
  return z.finds[0].id;
}
export const dupeDust = id => [0, 4, 10, 25][FIND_BY_ID[id].stars];

// ---------------------------------------------------------------- the Collection tab
let sel = null;
export function collectionTab(G) {
  const S = G.S, n = foundCount(S), done = SETS.filter(z => setDone(S, z)).length;
  const x = sel && FIND_BY_ID[sel];
  let html = `<div class="lt-head"><span><b>${n}</b>/${FINDS.length} finds · <b>${done}</b>/${SETS.length} sets complete</span><span class="small">Rare finds drop from broken blocks. Each stratum hides its own set. Every new find is a permanent bonus; a full set adds a big one.</span></div>`;
  if (x) {
    const have = owned(S)[x.id] || 0, z = SET_BY_ID[x.set];
    html += `<div class="lt-detail col"><div class="lt-big">${img(have ? findURL(x.id) : silURL(x.id), 80)}</div><div><div class="lt-nm" style="color:${have ? STAR_COL[x.stars] : '#8a7a62'}">${have ? x.name : '???'}</div>`
      + `<div class="small">${'★'.repeat(x.stars)}${'☆'.repeat(3 - x.stars)} · ${z.name} · ${z.where}</div>`
      + `<div class="lt-desc">${have ? x.desc : 'Not found yet. Keep digging ' + z.where.replace(/^Dropped by/, 'and beat') + '.'}</div>`
      + `<div class="small">${have ? `Found x${have} · bonus: ${z.each[0]}` : `Bonus when found: ${z.each[0]}`}</div></div>`
      + `<button data-act="csel" data-id="">Close</button></div>`;
  }
  html += '<div class="lt-sets">' + SETS.map(z => {
    const k = z.finds.filter(y => hasFind(S, y.id)).length, full = k === z.finds.length;
    return `<div class="lt-set ${full ? 'full' : ''}" style="--sc:${z.col}"><div class="lt-st"><b>${z.name}</b><span class="small">${k}/${z.finds.length}</span></div><div class="lt-bar"><i style="width:${100 * k / z.finds.length}%"></i></div>`
      + `<div class="lt-row">${z.finds.map(y => { const h = hasFind(S, y.id); return `<button class="lt-f ${h ? 'h' : ''} ${sel === y.id ? 'sel' : ''} s${y.stars}" data-act="csel" data-id="${y.id}" title="${h ? y.name : '???'}">${img(h ? findURL(y.id) : silURL(y.id), 40)}${(owned(S)[y.id] || 0) > 1 ? `<em>x${owned(S)[y.id]}</em>` : ''}</button>`; }).join('')}</div>`
      + `<div class="small lt-bon">${full ? '<b>SET BONUS ACTIVE:</b> ' : 'Set bonus: '}${z.bonus[0]}</div><div class="small lt-where">${z.where}</div></div>`;
  }).join('') + '</div>';
  return html;
}
export function collectAct(G, a, id) {
  if (a !== 'csel') return false;
  sel = id && sel !== id ? id : null; G.sfx.ui(); return true;
}
