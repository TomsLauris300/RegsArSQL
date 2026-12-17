// Tiny synthesized sound effects (no audio files). Started on first user gesture.
let ctx = null, master = null, noiseBuf = null, hum = null;
export const audio = { muted: false };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = audio.muted ? 0 : 0.5; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // low mine hum
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
    const g = ctx.createGain(); g.gain.value = 0.12; n.connect(f); f.connect(g); g.connect(master); n.start();
    hum = g;
  } catch (e) { ctx = null; }
}
export function setMuted(m) { audio.muted = m; if (master) master.gain.value = m ? 0 : 0.5; }

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, vol, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq, q = 1, type = 'lowpass', sweepTo = null) {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain(); env(g, t, 0.003, vol, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

let lastHit = 0, lastBounce = 0;
export const sfx = {
  shoot() { tone('square', 520, 180, 0.09, 0.08); noise(0.05, 0.06, 2500, 1, 'highpass'); },
  hit(combo = 0, quiet) { if (!ctx) return; const now = ctx.currentTime; if (now - lastHit < 0.025) return; lastHit = now; const v = quiet ? 0.4 : 1; const p = 300 * Math.pow(1.04, Math.min(combo, 40)); tone('square', p, p * 0.6, 0.05, 0.05 * v); noise(0.04, 0.08 * v, 1800, 2, 'bandpass'); },
  // wall bounce: a clean "tok" that climbs a step with every bounce of the same ball
  bounce(n = 1, quiet) { if (!ctx) return; const now = ctx.currentTime; if (now - lastBounce < 0.02) return; lastBounce = now; const p = 200 * Math.pow(1.0595, Math.min(n, 24) * 2); tone('triangle', p, p * 0.7, 0.06, quiet ? 0.025 : 0.06); },
  mirror() { tone('sine', 1600, 2400, 0.08, 0.05); },
  warden() { tone('sawtooth', 60, 40, 1.4, 0.25); noise(1.2, 0.3, 300, 0.7, 'lowpass', 40); },
  levelup() { [0, 0.06, 0.12, 0.2].forEach((d, i) => tone('square', 523 * Math.pow(1.335, i), 523 * Math.pow(1.335, i) * 1.01, i === 3 ? 0.25 : 0.07, 0.07, d)); },
  fizzle() { noise(0.08, 0.03, 3000, 1, 'highpass'); },
  crit() { tone('square', 900, 1400, 0.08, 0.06); },
  wall() { tone('triangle', 160, 90, 0.05, 0.04); },
  brk() { noise(0.22, 0.22, 900, 1, 'lowpass', 120); tone('square', 140, 50, 0.18, 0.08); },
  boom() { noise(0.6, 0.45, 1500, 0.7, 'lowpass', 60); tone('sawtooth', 90, 30, 0.5, 0.15); },
  zap() { tone('sawtooth', 1200, 300, 0.12, 0.05); noise(0.08, 0.06, 4000, 3, 'bandpass'); },
  pick() { tone('sine', 700 + Math.random() * 300, 1400, 0.06, 0.05); },
  cash() { tone('square', 660, 660, 0.07, 0.07); tone('square', 990, 990, 0.12, 0.07, 0.07); },
  buy() { tone('square', 440, 880, 0.12, 0.08); tone('square', 880, 1320, 0.12, 0.06, 0.1); },
  deny() { tone('square', 200, 120, 0.15, 0.08); },
  ui() { tone('square', 800, 800, 0.03, 0.04); },
  collapse() { noise(1.4, 0.5, 600, 0.7, 'lowpass', 40); tone('sawtooth', 70, 25, 1.2, 0.2); },
  power() { [0, 0.07, 0.14, 0.21].forEach((d, i) => tone('square', 440 * Math.pow(1.26, i), 440 * Math.pow(1.26, i), 0.07, 0.06, d)); },
  cart() { noise(1.2, 0.2, 400, 2, 'bandpass', 900); },
  step() { noise(0.05, 0.03, 500, 1); },
};
