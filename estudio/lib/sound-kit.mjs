// YOD Cine · Efectos y música hechos aquí mismo (sin archivos, sin derechos de terceros).
export const SFX = Object.freeze([
  {id: 'aplausos', label: 'Aplausos', sec: 2.2}, {id: 'magia', label: 'Destello', sec: 1.4},
  {id: 'boing', label: 'Rebote', sec: 0.7}, {id: 'tambor', label: 'Redoble', sec: 1.8},
  {id: 'golpe', label: 'Golpe', sec: 0.8}, {id: 'viento', label: 'Viento', sec: 2.5},
  {id: 'campana', label: 'Campana', sec: 2.2}, {id: 'pasos', label: 'Pasos', sec: 1.6}
]);
const LEGACY = {risa: 'boing', estrella: 'magia'};
export const MUSIC = Object.freeze([
  {id: 'aventura', label: 'Aventura', bpm: 108, chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], root: 48, pulse: true},
  {id: 'ternura', label: 'Ternura', bpm: 72, chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], root: 53, pulse: false},
  {id: 'misterio', label: 'Misterio', bpm: 84, chords: [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 10, 14]], root: 45, pulse: true}
]);
const TAU = Math.PI * 2;
const hz = m => 440 * 2 ** ((m - 69) / 12);

function writeSfx(id, d, sr) {
  const n = d.length; let seed = 9; const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  const hit = (at, len, amp, f) => { const a = Math.floor(at * sr); const L = Math.floor(len * sr); for (let i = 0; i < L && a + i < n; i++) d[a + i] += amp * f(i / sr) * Math.exp(-5 * i / L); };
  if (id === 'aplausos') { let lp = 0; for (let k = 0; k < 190; k++) { const at = Math.abs(noise()) * 1.9; hit(at, 0.03, 0.22 * (1 - at / 2.4), () => (lp = lp * 0.45 + noise() * 0.55)); } }
  else if (id === 'magia') [84, 88, 91, 96, 100, 103].forEach((m, k) => hit(k * 0.075, 0.9, 0.16, t => Math.sin(TAU * hz(m) * t) + 0.3 * Math.sin(TAU * hz(m) * 2.01 * t)));
  else if (id === 'boing') { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (170 + 130 * Math.sin(t * 38) * Math.exp(-t * 4) + t * 160) / sr; d[i] = 0.4 * Math.sin(ph) * Math.exp(-t * 5); } }
  else if (id === 'tambor') { for (let k = 0; k < 34; k++) { const at = k * 0.045; hit(at, 0.09, 0.1 + k * 0.007, t => noise() * 0.7 + Math.sin(TAU * 190 * t)); } hit(1.53, 0.25, 0.8, t => Math.sin(TAU * 90 * t) + noise() * 0.4); }
  else if (id === 'golpe') { hit(0, 0.7, 0.8, t => Math.sin(TAU * (95 * t - 40 * t * t))); hit(0, 0.05, 0.5, noise); }
  else if (id === 'viento') { let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr; const k = 0.02 + 0.03 * (0.5 + 0.5 * Math.sin(t * 2.4)); lp += k * (noise() - lp); d[i] = 1.5 * lp * Math.sin(Math.PI * i / n); } }
  else if (id === 'campana') [1, 2.76, 5.4, 0.5].forEach((r, k) => hit(0, 2.1 / (k + 1), [0.35, 0.2, 0.1, 0.15][k], t => Math.sin(TAU * 620 * r * t)));
  else if (id === 'pasos') for (let k = 0; k < 4; k++) { let lp = 0; hit(k * 0.38, 0.1, 0.75, t => (lp = lp * 0.8 + noise() * 0.2) * 1.6 + 0.5 * Math.sin(TAU * 80 * t)); }
}

function writeMusic(m, d, sr) {
  const beat = 60 / m.bpm; const bar = beat * 4; const n = d.length;
  const note = (at, len, midi, amp, pad) => {
    const L = Math.floor(len * sr); const a = Math.floor(at * sr); const w = TAU * hz(midi) / sr; const atk = pad ? 0.5 * sr : 0.008 * sr;
    for (let i = 0; i < L; i++) { const e = Math.min(1, i / atk) * (pad ? Math.min(1, (L - i) / (0.6 * sr)) : Math.exp(-3.2 * i / L)); d[(a + i) % n] += amp * e * (Math.sin(w * i) + (pad ? 0.25 : 0.4) * Math.sin(2 * w * i) + 0.12 * Math.sin(3 * w * i)); }
  };
  for (let b = 0; b < 8; b++) {
    const ch = m.chords[b % 4]; const t0 = b * bar;
    ch.forEach(x => note(t0, bar + 0.5, m.root + x, 0.045, true)); note(t0, bar, m.root - 12 + ch[0], 0.1, true);
    for (let k = 0; k < (m.pulse ? 8 : 4); k++) note(t0 + k * beat * (m.pulse ? 0.5 : 1), beat * 1.6, m.root + 12 + ch[[0, 1, 2, 1, 2, 0, 1, 2][(k + (b > 3 ? 2 : 0)) % 8]] + (k === 5 ? 12 : 0), 0.055, false);
  }
}

const buffers = new Map();
export function soundBuffer(ctx, kind, id) {
  const key = `${kind}:${id}`; if (buffers.has(key)) return buffers.get(key);
  const sr = 22050; let buf;
  if (kind === 'sfx') { const real = LEGACY[id] || id; const s = SFX.find(x => x.id === real); if (!s) return null; buf = ctx.createBuffer(1, Math.ceil(s.sec * sr), sr); writeSfx(real, buf.getChannelData(0), sr); }
  else { const m = MUSIC.find(x => x.id === id); if (!m) return null; buf = ctx.createBuffer(1, Math.round(8 * 4 * 60 / m.bpm * sr), sr); writeMusic(m, buf.getChannelData(0), sr); }
  buffers.set(key, buf); return buf;
}
export const sfxLabel = id => SFX.find(s => s.id === (LEGACY[id] || id))?.label || 'Sonido';
