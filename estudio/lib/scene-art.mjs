// YOD Cine · Cuadros de storyboard a lápiz azul. Son lo que se ve en una escena mientras no tiene video.
const PAPER = '#eef1ef';
const PENCIL = '79,134,181';
const pen = a => `rgba(${PENCIL},${a})`;
export const CAST_COLORS = Object.freeze(['#d9764a', '#3f9c86', '#b5548a', '#c79a2e', '#6a6fc4', '#7a9a3c']);
export const castColor = (character, index = 0) => character?.color || CAST_COLORS[index % CAST_COLORS.length];

const rnd = seed => { let s = seed % 2147483647 || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

function poly(c, pts, fill, line = 0.55) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) { c.fillStyle = pen(fill); c.fill(); }
  if (line) { c.strokeStyle = pen(line); c.stroke(); }
}
function disc(c, x, y, r, fill, line = 0.55) {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { c.fillStyle = pen(fill); c.fill(); }
  if (line) { c.strokeStyle = pen(line); c.stroke(); }
}
function ground(c, y, fill = 0.14) { poly(c, [[-0.4, y], [2.2, y], [2.2, 1.4], [-0.4, 1.4]], fill, 0); c.beginPath(); c.moveTo(-0.4, y); c.lineTo(2.2, y); c.strokeStyle = pen(0.6); c.stroke(); }
function hill(c, x, y, w, h, fill) { c.beginPath(); c.moveTo(x - w, 1.4); c.quadraticCurveTo(x, y - h, x + w, 1.4); c.closePath(); c.fillStyle = pen(fill); c.fill(); c.strokeStyle = pen(0.45); c.stroke(); }

// Coordenadas: alto = 1, ancho = 1.78
const PLACES = {
  casa(c) {
    ground(c, 0.76, 0.12);
    poly(c, [[0.18, 0.16], [0.62, 0.16], [0.62, 0.52], [0.18, 0.52]], 0.1);
    poly(c, [[0.4, 0.16], [0.4, 0.52]], 0, 0.5); poly(c, [[0.18, 0.34], [0.62, 0.34]], 0, 0.5);
    poly(c, [[1.18, 0.55], [1.62, 0.55], [1.62, 0.76], [1.18, 0.76]], 0.2);
    poly(c, [[1.14, 0.45], [1.24, 0.45], [1.24, 0.76], [1.14, 0.76]], 0.26);
    poly(c, [[0.92, 0.2], [1.08, 0.2], [1.13, 0.33], [0.87, 0.33]], 0.22); c.beginPath(); c.moveTo(1, -0.3); c.lineTo(1, 0.2); c.strokeStyle = pen(0.5); c.stroke();
  },
  bosque(c, seed) {
    const r = rnd(seed); hill(c, 0.4, 0.62, 1, 0.12, 0.08); hill(c, 1.4, 0.58, 0.9, 0.1, 0.1);
    for (let i = 0; i < 13; i++) {
      const x = -0.15 + i * 0.165 + r() * 0.06; const h = 0.3 + r() * 0.36; const y = 0.72 + r() * 0.05;
      for (let k = 0; k < 3; k++) poly(c, [[x, y - h + k * h * 0.2], [x + 0.05 + k * 0.022, y - h * 0.55 + k * h * 0.24], [x - 0.05 - k * 0.022, y - h * 0.55 + k * h * 0.24]], 0.16, 0.42);
    }
    ground(c, 0.77);
  },
  espacio(c, seed) {
    const r = rnd(seed); c.fillStyle = pen(0.42); c.fillRect(-0.4, -0.4, 2.8, 2);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(238,241,239,${0.35 + r() * 0.6})`; c.beginPath(); c.arc(-0.3 + r() * 2.4, -0.3 + r() * 1.4, 0.0015 + r() * 0.004, 0, 7); c.fill(); }
    disc(c, 1.34, 0.3, 0.2, 0.5, 0); disc(c, 1.29, 0.26, 0.17, 0.12, 0);
    c.save(); c.translate(1.34, 0.3); c.rotate(-0.35); c.beginPath(); c.ellipse(0, 0, 0.33, 0.06, 0, 0, 7); c.strokeStyle = 'rgba(238,241,239,.7)'; c.stroke(); c.restore();
    c.fillStyle = PAPER; c.globalAlpha = 0.7; c.beginPath(); c.ellipse(0.9, 1.25, 1.6, 0.5, 0, 0, 7); c.fill(); c.globalAlpha = 1;
  },
  playa(c) {
    disc(c, 1.36, 0.26, 0.1, 0.12);
    poly(c, [[-0.4, 0.5], [2.2, 0.5], [2.2, 0.78], [-0.4, 0.78]], 0.26, 0);
    for (let i = 0; i < 5; i++) { c.beginPath(); for (let x = -0.3; x < 2.1; x += 0.02) c.lineTo(x, 0.54 + i * 0.045 + Math.sin(x * 16 + i * 2) * 0.006); c.strokeStyle = pen(0.45); c.stroke(); }
    ground(c, 0.77, 0.05);
    c.beginPath(); c.moveTo(0.22, 0.86); c.quadraticCurveTo(0.24, 0.5, 0.36, 0.3); c.strokeStyle = pen(0.7); c.lineWidth *= 3; c.stroke(); c.lineWidth /= 3;
    for (const [dx, dy] of [[0.18, 0.04], [0.14, -0.08], [-0.16, 0.05], [-0.12, -0.07]]) { c.beginPath(); c.moveTo(0.36, 0.3); c.quadraticCurveTo(0.36 + dx * 0.6, 0.24 + dy, 0.36 + dx, 0.36 + dy); c.strokeStyle = pen(0.65); c.stroke(); }
  },
  castillo(c) {
    hill(c, 0.3, 0.6, 0.9, 0.1, 0.08);
    const tower = (x, w, y) => { poly(c, [[x, y], [x + w, y], [x + w, 0.77], [x, 0.77]], 0.2); poly(c, [[x - 0.015, y], [x + w / 2, y - 0.16], [x + w + 0.015, y]], 0.32); };
    poly(c, [[0.7, 0.44], [1.4, 0.44], [1.4, 0.77], [0.7, 0.77]], 0.16);
    for (let x = 0.72; x < 1.38; x += 0.08) poly(c, [[x, 0.4], [x + 0.045, 0.4], [x + 0.045, 0.44], [x, 0.44]], 0.18, 0.45);
    tower(0.6, 0.13, 0.32); tower(1.36, 0.13, 0.32); tower(0.97, 0.16, 0.24);
    c.beginPath(); c.moveTo(0.98, 0.77); c.lineTo(0.98, 0.62); c.arc(1.05, 0.62, 0.07, Math.PI, 0); c.lineTo(1.12, 0.77); c.fillStyle = pen(0.42); c.fill();
    ground(c, 0.77);
  },
  parque(c) {
    hill(c, 1.5, 0.66, 0.9, 0.08, 0.08); const [x, y, R] = [0.5, 0.42, 0.3];
    disc(c, x, y, R, 0, 0.6); disc(c, x, y, R * 0.9, 0, 0.35);
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); c.strokeStyle = pen(0.4); c.stroke(); disc(c, x + Math.cos(a) * R, y + Math.sin(a) * R + 0.02, 0.026, 0.3, 0.5); }
    poly(c, [[x, y], [x + 0.16, 0.78], [x - 0.16, 0.78]], 0, 0.6);
    poly(c, [[1.2, 0.48], [1.37, 0.34], [1.54, 0.48]], 0.26); poly(c, [[1.23, 0.48], [1.51, 0.48], [1.51, 0.77], [1.23, 0.77]], 0.12); ground(c, 0.77);
  }
};

function figure(c, x, foot, h, color, mood, phase) {
  const bob = mood === 'risa' || mood === 'alegre' ? Math.abs(Math.sin(phase * 5)) * h * 0.02 : 0;
  const lean = mood === 'heroe' ? 0.07 : mood === 'sorpresa' ? -0.09 : 0;
  c.save(); c.translate(x, foot - bob); c.rotate(lean);
  c.fillStyle = pen(0.25); c.beginPath(); c.ellipse(0, bob, h * 0.2, h * 0.03, 0, 0, 7); c.fill();
  c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#33485c';
  const lw = c.lineWidth; c.lineWidth = h * 0.085;
  const armUp = mood === 'heroe' || mood === 'sorpresa' ? -0.2 : 0.16;
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * h * 0.06, -h * 0.34); c.lineTo(s * h * 0.09, -h * 0.03); c.stroke();
    c.beginPath(); c.moveTo(s * h * 0.11, -h * 0.6); c.lineTo(s * h * 0.24, -h * 0.6 + h * armUp * (s < 0 && mood === 'heroe' ? -0.8 : 1)); c.stroke();
  }
  c.fillStyle = color; c.beginPath(); c.roundRect(-h * 0.13, -h * 0.68, h * 0.26, h * 0.38, h * 0.09); c.fill();
  c.lineWidth = lw * 1.4; c.stroke();
  c.fillStyle = PAPER; c.beginPath(); c.arc(0, -h * 0.84, h * 0.15, 0, 7); c.fill(); c.stroke();
  c.fillStyle = '#33485c';
  const ey = -h * 0.85; for (const s of [-1, 1]) { c.beginPath(); if (mood === 'calma') { c.arc(s * h * 0.055, ey, h * 0.025, 0, Math.PI); c.stroke(); } else { c.arc(s * h * 0.055, ey, h * (mood === 'sorpresa' ? 0.022 : 0.016), 0, 7); c.fill(); } }
  c.beginPath(); if (mood === 'sorpresa') c.arc(0, -h * 0.77, h * 0.022, 0, 7); else if (mood === 'misterio') { c.moveTo(-h * 0.03, -h * 0.77); c.lineTo(h * 0.03, -h * 0.78); } else c.arc(0, -h * 0.8, h * 0.045, 0.25, Math.PI - 0.25); c.stroke();
  c.restore();
}

/** Dibuja el cuadro; `p` va de 0 a 1 para el movimiento lento de cámara. */
export function drawStoryFrame(ctx, w, h, {scene = {}, cast = [], p = 0.3, image = null} = {}) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  if (image) { drawContain(ctx, image, image.width, image.height, w, h, 1 + p * 0.05); ctx.restore(); return; }
  const shot = scene.shot?.id || 'lejos'; const mood = scene.emotion?.id || 'alegre';
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
  const zoom = {lejos: 1 + p * 0.05, cerca: 1.55 + p * 0.1, accion: 1.12, magia: 1.08 + p * 0.08}[shot] || 1;
  ctx.translate(w / 2, h / 2); ctx.scale(h, h);
  if (shot === 'accion') { ctx.rotate(-0.05); ctx.translate((0.5 - p) * 0.14, 0); }
  ctx.scale(zoom, zoom); ctx.translate(-0.89, shot === 'cerca' ? -0.55 : -0.5);
  ctx.lineWidth = 0.0035;
  const seed = 11 + (Number(String(scene.id || '').replace(/\D/g, '')) || 1) * 97;
  (PLACES[scene.place?.id] || PLACES.casa)(ctx, seed);
  const n = cast.length; const size = n > 4 ? 0.36 : 0.44;
  cast.slice(0, 6).forEach((ch, i) => figure(ctx, 0.89 + (i - (Math.min(n, 6) - 1) / 2) * (n > 4 ? 0.2 : 0.27), 0.9, size, castColor(ch, ch.colorIndex ?? i), mood, p * 4 + i));
  if (shot === 'magia') { const r = rnd(seed + 5); for (let i = 0; i < 40; i++) { const y = ((r() - p * 0.5) % 1 + 1) % 1; ctx.fillStyle = `rgba(199,154,46,${0.3 + r() * 0.5})`; ctx.beginPath(); ctx.arc(r() * 1.78, y, 0.003 + r() * 0.006, 0, 7); ctx.fill(); } }
  ctx.restore();
  const g = {misterio: 'rgba(30,45,70,.30)', calma: 'rgba(30,60,95,.16)', sorpresa: 'rgba(217,118,74,.09)', heroe: 'rgba(199,154,46,.12)'}[mood];
  if (g) { ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
}

let tiny = null;
/** Mete cualquier formato (vertical, cuadrado) en pantalla ancha sin deformarlo ni dejar franjas negras. */
export function drawContain(ctx, src, sw, sh, w, h, zoom = 1) {
  if (!sw || !sh) return;
  const scale = Math.min(w / sw, h / sh); const dw = sw * scale; const dh = sh * scale;
  if (dw < w * 0.985 || dh < h * 0.985) {
    if (!tiny) { tiny = document.createElement('canvas'); tiny.width = 32; tiny.height = 18; }
    const t = tiny.getContext('2d'); const cov = Math.max(32 / sw, 18 / sh);
    t.drawImage(src, (32 - sw * cov) / 2, (18 - sh * cov) / 2, sw * cov, sh * cov);
    ctx.drawImage(tiny, 0, 0, w, h); ctx.fillStyle = 'rgba(18,24,31,.55)'; ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(src, (w - dw * zoom) / 2, (h - dh * zoom) / 2, dw * zoom, dh * zoom);
}

const cache = new Map();
/** Miniatura del dibujo (se guarda en memoria para que 100 escenas no pesen). */
export function storyThumb(scene, cast = []) {
  const key = JSON.stringify([scene.id, scene.place?.id, scene.emotion?.id, scene.shot?.id, cast.map(c => [c.id, c.color, c.colorIndex])]);
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
  drawStoryFrame(cv.getContext('2d'), 320, 180, {scene, cast});
  const url = cv.toDataURL('image/jpeg', 0.8);
  if (cache.size > 400) cache.clear();
  cache.set(key, url);
  return url;
}
