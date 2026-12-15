// Procedural Web Audio: dark synth ambience loop, combo-pitched hits, stereo stingers, rising coin chimes.
let ac = null, master = null, sfx = null, ambTimer = null, muted = false, last = {};
const PENT = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  ac = new C();
  master = ac.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ac.destination);
  sfx = ac.createGain(); sfx.gain.value = 0.55; sfx.connect(master);
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; }
const throttle = (k, ms) => { const n = performance.now(); if (n - (last[k] || 0) < ms) return false; last[k] = n; return true; };

function tone(type, f0, f1, dur, vol, pan = 0, when = 0, dest = sfx) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  p.pan.value = pan; o.connect(g); g.connect(p); p.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, fc, pan = 0, when = 0, q = 0.7) {
  if (!ac) return;
  const t = ac.currentTime + when, n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = fc; f.Q.value = q; g.gain.value = vol; p.pan.value = pan;
  s.connect(f); f.connect(g); g.connect(p); p.connect(sfx); s.start(t);
}

// pitch climbs a pentatonic ladder with the combo counter (never a flat 440 Hz beep)
export function hit(combo = 0, crit = false) {
  if (!throttle('hit', 35)) return;
  const step = PENT[Math.min(PENT.length - 1, Math.floor(combo / 6))];
  const f = 196 * 2 ** (step / 12) * (0.97 + Math.random() * 0.06), pan = (Math.random() - 0.5) * 0.5;
  tone('square', f * 1.5, f * 0.8, 0.07, crit ? 0.2 : 0.11, pan);
  noise(0.05, crit ? 0.35 : 0.2, 1800 + step * 120, pan);
  if (crit) tone('triangle', f * 3, f * 2, 0.12, 0.12, pan);
}
export function coin(chain = 0) {
  if (!throttle('coin', 30)) return;
  const f = 700 * 2 ** (PENT[Math.min(PENT.length - 1, chain)] / 12);
  tone('triangle', f, f * 1.01, 0.13, 0.12, 0.3); tone('sine', f * 2, f * 2, 0.16, 0.05, -0.3, 0.02);
}
export function thud(big = false) {
  if (!throttle('thud', 80)) return;
  const f = big ? 61 : 112 + Math.random() * 30;
  tone('sine', f * 1.9, f * 0.45, big ? 0.55 : 0.2, big ? 0.55 : 0.3); noise(big ? 0.4 : 0.12, big ? 0.5 : 0.25, big ? 220 : 520, 0, 0, 0.5);
}
export function stinger(kind = 'burst') {
  const seq = { burst: [0, 7, 12, 19], drop: [12, 16, 19, 24], fate: [0, 3, 6, 9], boss: [-12, -9, -5, -12], win: [0, 4, 7, 12], lose: [7, 3, 0, -5] }[kind] || [0, 7];
  seq.forEach((s, i) => {
    const f = 220 * 2 ** (s / 12);
    tone(kind === 'boss' || kind === 'lose' ? 'sawtooth' : 'square', f, f * 1.003, 0.26, 0.1, -0.7, i * 0.08);
    tone('triangle', f * 1.5, f * 1.5, 0.3, 0.08, 0.7, i * 0.08 + 0.03);
  });
}
export function bell() {
  if (!throttle('bell', 400)) return;
  [1, 2.4, 3.9, 5.4].forEach((m, i) => tone('sine', 196 * m, 196 * m * 0.995, 1.6 / (i + 1), 0.16 / (i + 1)));
}
export function click() { tone('square', 520, 380, 0.05, 0.06); }

// Looping crypt ambience: a detuned drone plus a sparse minor-phrygian arpeggio scheduled ahead of time.
export function startAmbience() {
  if (!ac || ambTimer) return;
  const drone = ac.createGain(); drone.gain.value = 0.06; drone.connect(master);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.connect(drone);
  [55, 55.4, 82.4].forEach((f) => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); });
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 140; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  const scale = [0, 1, 4, 5, 7, 8, 11, 12], root = 110; let beat = 0, next = ac.currentTime + 0.2;
  ambTimer = setInterval(() => {
    while (next < ac.currentTime + 0.6) {
      if (beat % 2 === 0 && Math.random() < 0.55) {
        const f = root * 2 ** (scale[(Math.random() * scale.length) | 0] / 12) * (Math.random() < 0.3 ? 2 : 1);
        tone('triangle', f, f, 0.9, 0.035, (Math.random() - 0.5) * 1.2, next - ac.currentTime, master);
      }
      if (beat % 16 === 0) tone('sine', 41.2, 41.2, 2.4, 0.07, 0, next - ac.currentTime, master);
      beat++; next += 0.42;
    }
  }, 200);
}
export function stopAmbience() { clearInterval(ambTimer); ambTimer = null; }
