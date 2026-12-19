// Tiny synthesized sound effects (no audio files). Started on first user gesture.
let ctx = null, master = null, noiseBuf = null, hum = null;
export const audio = { muted: false };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = audio.muted ? 0 : 0.5 * audio.vol; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // low mine hum
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
    const g = ctx.createGain(); g.gain.value = 0.12; n.connect(f); f.connect(g); g.connect(master); n.start();
    hum = g;
  } catch (e) { ctx = null; }
}
export function suspendAudio(on) { if (!ctx) return; if (on) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); }
export function setMuted(m) { audio.muted = m; if (master) master.gain.value = m ? 0 : 0.5 * audio.vol; }
audio.vol = 1; audio.mus = 1;
export function setVolume(v, mv) { audio.vol = v; audio.mus = mv; setMuted(audio.muted); if (mus) mus.bus.gain.setTargetAtTime(music.on ? 0.35 * mv + 0.0001 : 0.0001, ctx.currentTime, 0.2); }

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
// Voice budget: dozens of balls can ask for a sound in the same frame. Cap live one-shot voices so
// phones never choke on audio nodes (the loudest, most recent ones still play).
let live = 0; const MAXV = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) ? 18 : 40;
const done = () => { live--; };
function tone(type, f0, f1, dur, vol, delay = 0) {
  if (!ctx || live >= MAXV) return; live++; const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05); o.onended = done;
}
function noise(dur, vol, freq, q = 1, type = 'lowpass', sweepTo = null) {
  if (!ctx || live >= MAXV) return; live++; const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain(); env(g, t, 0.003, vol, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); s.onended = done;
}

let lastHit = 0, lastBounce = 0, lastBrk = 0, lastClink = 0, lastBoss = 0;
const LADDER = [0, 2, 4, 7, 9];   // major pentatonic steps: any run of them sounds musical
export const sfx = {
  shoot() { tone('square', 520, 180, 0.09, 0.08); noise(0.05, 0.06, 2500, 1, 'highpass'); },
  dry() { tone('square', 900, 700, 0.025, 0.03); },                                                  // empty magazine: a dry click
  reload() { noise(0.03, 0.05, 3000, 1, 'highpass'); tone('square', 300, 420, 0.05, 0.04); },        // magazine full: a clack
  hit(combo = 0, quiet) { if (!ctx) return; const now = ctx.currentTime; if (now - lastHit < 0.025) return; lastHit = now; const v = quiet ? 0.4 : 1; const p = 300 * Math.pow(1.04, Math.min(combo, 40)); tone('square', p, p * 0.6, 0.05, 0.05 * v); noise(0.04, 0.08 * v, 1800, 2, 'bandpass'); },
  // wall bounce: a clean "tok" that climbs a step with every bounce of the same ball
  bounce(n = 1, quiet) { if (!ctx) return; const now = ctx.currentTime; if (now - lastBounce < 0.02) return; lastBounce = now; const p = 200 * Math.pow(1.0595, Math.min(n, 24) * 2); tone('triangle', p, p * 0.7, 0.06, quiet ? 0.025 : 0.06); },
  mirror() { tone('sine', 1600, 2400, 0.08, 0.05); },
  warden() { tone('sawtooth', 60, 40, 1.4, 0.25); noise(1.2, 0.3, 300, 0.7, 'lowpass', 40); },
  levelup() { [0, 0.06, 0.12, 0.2].forEach((d, i) => tone('square', 523 * Math.pow(1.335, i), 523 * Math.pow(1.335, i) * 1.01, i === 3 ? 0.25 : 0.07, 0.07, d)); },
  charge(c) { tone('square', 220 + 660 * c, 230 + 680 * c, 0.05, 0.035); },
  slug(c) { tone('sawtooth', 180 - 80 * c, 40, 0.25 + 0.2 * c, 0.1 + 0.08 * c); noise(0.15 + 0.15 * c, 0.15 + 0.15 * c, 1200, 0.8, 'lowpass', 80); },
  clack(v = 10) { if (!ctx) return; const now = ctx.currentTime; if (now - lastBounce < 0.015) return; lastBounce = now; tone('triangle', 1800 + Math.min(v, 40) * 20, 1500, 0.035, Math.min(0.07, 0.02 + v * 0.002)); noise(0.02, 0.04, 5000, 4, 'bandpass'); },
  fizzle() { noise(0.08, 0.03, 3000, 1, 'highpass'); },
  crit() { tone('square', 900, 1400, 0.08, 0.06); },
  wall() { tone('triangle', 160, 90, 0.05, 0.04); },
  // a block breaks: the rock crunch, plus a material voice for what it drops (ore clinks, crystal rings,
  // gold dings) that climbs with the combo, so a streak of veins plays a rising run
  brk(filler, res, combo = 0) {
    combo = Math.max(0, combo | 0);
    if (!ctx) return; const now = ctx.currentTime;
    if (filler) { if (now - lastBrk < 0.03) return; lastBrk = now; noise(0.14, 0.13, 700, 1, 'lowpass', 120); tone('square', 120, 50, 0.1, 0.04); return; }
    if (now - lastBrk < 0.02) return; lastBrk = now;
    noise(0.22, 0.22, 900, 1, 'lowpass', 120); tone('square', 140, 50, 0.18, 0.08);
    if (now - lastClink < 0.05 || !res || res === 'scrap') return; lastClink = now;
    const k = Math.pow(2, (LADDER[Math.min(combo >> 2, 14) % 5] + 12 * Math.floor(Math.min(combo >> 2, 14) / 5)) / 12);
    if (res === 'ore') { tone('triangle', 1250 * k, 1180 * k, 0.09, 0.05, 0.01); noise(0.03, 0.05, 6000, 5, 'bandpass'); }
    else if (res === 'crystal') { tone('sine', 1760 * k, 1760 * k, 0.28, 0.045, 0.01); tone('sine', 2637 * k, 2637 * k, 0.22, 0.03, 0.05); }
    else if (res === 'gold') { tone('square', 1568 * k, 1568 * k, 0.05, 0.04, 0.01); tone('square', 2093 * k, 2093 * k, 0.16, 0.04, 0.06); noise(0.2, 0.03, 8000, 2, 'highpass'); }
    else if (res === 'relic') { tone('triangle', 440, 880, 0.3, 0.06); tone('triangle', 660, 1320, 0.3, 0.05, 0.08); }
  },
  // a hit on a Warden: a heavy armoured gong whose pitch sinks as it weakens (f = hp left, 0..1)
  bossHit(f = 1) { if (!ctx) return; const now = ctx.currentTime; if (now - lastBoss < 0.09) return; lastBoss = now; const p = 70 + 60 * f; tone('square', p, p * 0.7, 0.14, 0.07); tone('triangle', p * 4.1, p * 3.6, 0.12, 0.03); noise(0.06, 0.08, 1200, 3, 'bandpass'); },
  // the magazine: a ball seats with a click-clack; a PERFECT active reload rings a chime that climbs
  // with the streak; a missed pull jams with a dull clunk
  load() { noise(0.02, 0.05, 4200, 2, 'bandpass'); tone('square', 380, 300, 0.03, 0.03); tone('square', 620, 560, 0.03, 0.03, 0.055); noise(0.02, 0.04, 3000, 2, 'bandpass'); },
  perfect(n = 0) { n = Math.max(0, +n || 0); const k = Math.pow(2, LADDER[Math.min(n, 9) % 5] / 12 + Math.floor(Math.min(n, 9) / 5)); noise(0.025, 0.07, 3500, 2, 'bandpass'); tone('square', 520 * k, 520 * k, 0.04, 0.05); tone('triangle', 1046 * k, 1046 * k, 0.16, 0.07, 0.04); tone('sine', 1568 * k, 1580 * k, 0.3, 0.05, 0.09); noise(0.25, 0.03, 9000, 2, 'highpass'); },
  jam() { tone('square', 160, 90, 0.12, 0.08); noise(0.08, 0.1, 500, 3, 'bandpass'); tone('sawtooth', 70, 60, 0.18, 0.04, 0.04); },
  hotShot() { tone('sawtooth', 300, 90, 0.16, 0.08); noise(0.12, 0.12, 1800, 1, 'lowpass', 300); tone('square', 900, 1400, 0.06, 0.04); },
  // a layer caves in and the dig drops a level: a short rising sting over the rumble
  clear(n = 0) { n = Math.max(0, +n || 0); const r = 262 * Math.pow(2, ((n % 5) * 2) / 12); [0, 4, 7, 12].forEach((s, i) => tone('square', r * Math.pow(2, s / 12), r * Math.pow(2, s / 12), i === 3 ? 0.42 : 0.09, 0.06, 0.05 + i * 0.07)); tone('triangle', r / 2, r / 2, 0.6, 0.08, 0.05); noise(0.7, 0.05, 7000, 1.5, 'highpass'); },
  boom() { noise(0.6, 0.45, 1500, 0.7, 'lowpass', 60); tone('sawtooth', 90, 30, 0.5, 0.15); },
  zap() { tone('sawtooth', 1200, 300, 0.12, 0.05); noise(0.08, 0.06, 4000, 3, 'bandpass'); },
  // pickups climb a pentatonic ladder while a streak lasts, so vacuuming a pile plays a little run
  pick(streak = 0) { const P = [0, 2, 4, 7, 9], n = Math.min(streak, 19), f = 620 * Math.pow(2, (P[n % 5] + 12 * Math.floor(n / 5)) / 12); tone('square', f, f * 1.5, 0.05, 0.035); tone('sine', f * 2, f * 2.2, 0.07, 0.03, 0.02); },
  full() { tone('square', 150, 110, 0.09, 0.06); noise(0.06, 0.05, 700, 2, 'bandpass'); },
  // unloading: one tick per item into the hopper, rising; then the furnace roars and hisses
  tick(i = 0) { const f = 900 * Math.pow(1.045, Math.min(i, 24)); tone('triangle', f, f * 0.8, 0.04, 0.05); },
  furnace() { noise(0.9, 0.3, 300, 0.8, 'lowpass', 1800); tone('sawtooth', 70, 110, 0.5, 0.08); noise(0.7, 0.09, 6000, 1, 'highpass'); },
  coin(i = 0) { const f = 1320 * Math.pow(1.06, Math.min(i, 12)); tone('square', f, f, 0.04, 0.035); tone('square', f * 1.5, f * 1.5, 0.06, 0.03, 0.04); },
  whoosh(d = 0.6) { noise(d, 0.12, 400, 0.9, 'bandpass', 2400); },
  pneu() { noise(0.35, 0.14, 2500, 1.5, 'bandpass', 500); tone('sine', 300, 900, 0.2, 0.04); },
  rail(heavy) { tone('square', heavy ? 95 : 120, 60, 0.05, heavy ? 0.07 : 0.045); noise(0.03, heavy ? 0.09 : 0.06, 3200, 3, 'bandpass'); },
  brake() { noise(0.45, 0.08, 4200, 6, 'bandpass', 2600); tone('square', 110, 55, 0.12, 0.08, 0.3); },
  // ka-ching: drawer clack, two bells; back-to-back sales step up the scale
  cash(n = 0) { n = Math.max(0, +n || 0); const k = Math.pow(2, LADDER[Math.min(n, 9) % 5] / 12 + Math.floor(Math.min(n, 9) / 5) * 0.5); noise(0.04, 0.08, 2500, 2, 'bandpass'); tone('square', 660 * k, 660 * k, 0.07, 0.07); tone('square', 990 * k, 990 * k, 0.12, 0.07, 0.07); tone('sine', 1980 * k, 1980 * k, 0.3, 0.03, 0.12); },
  // purchases climb a ladder too, so buying five levels in a row sounds like progress
  buy(n = 0) { n = Math.max(0, +n || 0); const k = Math.pow(2, LADDER[Math.min(n, 14) % 5] / 12 + Math.floor(Math.min(n, 14) / 5) * 0.5); tone('square', 440 * k, 880 * k, 0.1, 0.08); tone('square', 880 * k, 1320 * k, 0.12, 0.06, 0.08); noise(0.03, 0.05, 5000, 3, 'bandpass'); },
  deny() { tone('square', 200, 120, 0.15, 0.08); },
  ui() { tone('square', 800, 800, 0.03, 0.04); },
  collapse() { noise(1.4, 0.5, 600, 0.7, 'lowpass', 40); tone('sawtooth', 70, 25, 1.2, 0.2); },
  power() { [0, 0.07, 0.14, 0.21].forEach((d, i) => tone('square', 440 * Math.pow(1.26, i), 440 * Math.pow(1.26, i), 0.07, 0.06, d)); },
  cart() { noise(1.2, 0.2, 400, 2, 'bandpass', 900); },
  step() { noise(0.05, 0.03, 500, 1); },
};

// ---------------------------------------------------------------- music
// A tiny procedural sequencer: each stratum gets its own mode, root and tempo. A bass pulse and a
// drifting arpeggio play always; drums come in with intensity (combos, Wardens, events).
const MODES = [[0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 7, 9], [0, 1, 3, 5, 7, 8, 10], [0, 3, 5, 6, 7, 10], [0, 2, 3, 5, 7, 9, 10], [0, 2, 4, 6, 7, 9, 11]];
let mus = null;
export const music = {
  on: true, stratum: 0, intensity: 0,
  start() {
    if (!ctx || mus) return;
    const bus = ctx.createGain(); bus.gain.value = 0.0001; bus.connect(master);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.connect(bus);
    const dly = ctx.createDelay(); dly.delayTime.value = 0.33; const fb = ctx.createGain(); fb.gain.value = 0.32;
    dly.connect(fb); fb.connect(dly); dly.connect(lp);
    mus = { bus, lp, dly, step: 0, next: ctx.currentTime + 0.1, seed: 1, prog: 0 };
    bus.gain.exponentialRampToValueAtTime(music.on ? 0.35 * audio.mus + 0.0001 : 0.0001, ctx.currentTime + 4);
    setInterval(schedule, 60);
  },
  setOn(on) { music.on = on; if (mus) mus.bus.gain.setTargetAtTime(on ? 0.35 * audio.mus + 0.0001 : 0.0001, ctx.currentTime, 0.4); },
};
function rnd() { mus.seed = (mus.seed * 16807) % 2147483647; return mus.seed / 2147483647; }
function note(type, freq, t, dur, vol, dest, slide) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function drum(t, kind, vol) {
  if (kind === 'k') { note('sine', 110, t, 0.18, vol, mus.bus, 0.35); return; }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter();
  f.type = kind === 'h' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'h' ? 7000 : 1800;
  const g = ctx.createGain(); const d = kind === 'h' ? 0.04 : 0.12; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(g); g.connect(mus.bus); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
}
function schedule() {
  if (!mus || !ctx || ctx.state !== 'running') return;
  const si = music.stratum, mode = MODES[si % MODES.length], root = 55 * Math.pow(2, ((si * 5) % 12) / 12);
  const bpm = 84 + 6 * Math.min(6, si) + 18 * music.intensity, sixteenth = 60 / bpm / 4;
  const I = music.intensity;
  mus.lp.frequency.setTargetAtTime(900 + 2600 * I, ctx.currentTime, 0.5);
  while (mus.next < ctx.currentTime + 0.25) {
    const t = mus.next, st = mus.step % 16, bar = Math.floor(mus.step / 16);
    // chord root walks i - VI - iv - v style, per 2 bars
    const prog = [0, 5, 3, 4][Math.floor(bar / 2) % 4], deg = d => mode[(prog + d) % mode.length] + 12 * Math.floor((prog + d) / mode.length);
    const hz = d => root * Math.pow(2, deg(d) / 12);
    if (st % 4 === 0) note('triangle', hz(0), t, sixteenth * 3.6, 0.16, mus.bus);
    if (st === 10 && rnd() < 0.6) note('triangle', hz(0) * 1.5, t, sixteenth * 1.8, 0.1, mus.bus);
    // arpeggio: square, through the delay
    if (rnd() < 0.55 + 0.35 * I) { const d = [0, 2, 4, 7, 4, 2][Math.floor(rnd() * 6)]; note('square', hz(d) * 4, t, sixteenth * 1.6, 0.025 + 0.02 * I, mus.dly); }
    // pad every 2 bars
    if (st === 0 && bar % 2 === 0) for (const d of [0, 2, 4]) note('sawtooth', hz(d) * 2, t, sixteenth * 30, 0.012, mus.lp);
    if (I > 0.25 && st % 4 === 0) drum(t, 'k', 0.22 * I);
    if (I > 0.5 && (st === 4 || st === 12)) drum(t, 's', 0.12 * I);
    if (I > 0.15 && st % 2 === 1) drum(t, 'h', 0.04 * I);
    mus.next += sixteenth; mus.step++;
  }
}

// ---------------------------------------------------------------- loot sounds (items.js)
// gear landing: a chime that climbs with rarity; Epic and better add a shimmer
sfx.lootDrop = (r = 2) => { [0, 0.06, 0.12].forEach((d, i) => tone('triangle', 660 * Math.pow(1.26, i + r * 0.5), 700 * Math.pow(1.26, i + r * 0.5), 0.12, 0.05, d)); if (r >= 3) noise(0.4, 0.04, 6000, 2, 'highpass'); };
sfx.lootPick = () => { tone('sine', 900, 1800, 0.08, 0.06); tone('sine', 1350, 2400, 0.1, 0.04, 0.05); };
sfx.lootGet = (r = 0) => { const n = 2 + Math.min(4, r); for (let i = 0; i < n; i++) tone('square', 523 * Math.pow(1.19, i + r), 523 * Math.pow(1.19, i + r), 0.07, 0.05, i * 0.055); };
sfx.findGet = () => { [0, 4, 7, 12, 16].forEach((s, i) => tone('triangle', 523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), i === 4 ? 0.5 : 0.1, 0.08, i * 0.08)); noise(0.6, 0.05, 7000, 2, 'highpass'); };
sfx.boostGet = () => { tone('sine', 400, 900, 0.12, 0.06); tone('sine', 600, 1300, 0.12, 0.05, 0.08); };
sfx.boostUse = () => { noise(0.35, 0.12, 800, 2, 'bandpass', 3000); tone('sawtooth', 220, 880, 0.35, 0.07); tone('square', 880, 880, 0.15, 0.05, 0.3); };
sfx.salvage = () => { noise(0.25, 0.14, 2500, 3, 'bandpass', 600); tone('square', 300, 150, 0.15, 0.05); };
