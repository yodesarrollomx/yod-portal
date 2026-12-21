// YOD Cine · Revisa cada archivo ANTES de aceptarlo: que abra, que tenga imagen y cuánto dura de verdad.
export const PROBLEMS = Object.freeze({
  empty: 'Ese archivo está vacío. Vuelve a descargarlo o grabarlo.',
  not_video: 'Ese archivo no tiene imagen. Elige un video.',
  unreadable: 'Ese video está dañado o este navegador no puede abrirlo. Prueba con un MP4.',
  not_image: 'Ese archivo no se pudo abrir como imagen. Prueba con JPG o PNG.',
  not_audio: 'Ese archivo no se pudo abrir como sonido. Prueba con MP3 o WAV.'
});
const wait = (el, ok, ms) => new Promise((res, rej) => { const timer = setTimeout(() => rej(new Error('timeout')), ms); el.addEventListener(ok, () => { clearTimeout(timer); res(); }, {once: true}); el.addEventListener('error', () => { clearTimeout(timer); rej(new Error('media')); }, {once: true}); });

export async function probeVideo(file) {
  if (!file || !file.size) return {ok: false, problem: 'empty'};
  const url = URL.createObjectURL(file); const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    v.src = url; await wait(v, 'loadedmetadata', 12000);
    if (!v.videoWidth) return {ok: false, problem: 'not_video'};
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await wait(v, 'seeked', 8000); }
    const durationSec = Math.round((Number.isFinite(v.duration) ? v.duration : v.currentTime) * 100) / 100;
    if (!(durationSec > 0)) return {ok: false, problem: 'unreadable'};
    v.currentTime = Math.min(durationSec * 0.3, 1); if (v.readyState < 2 || v.seeking) await wait(v, 'seeked', 8000);
    return {ok: true, durationSec, width: v.videoWidth, height: v.videoHeight, thumbUrl: shrink(v, v.videoWidth, v.videoHeight, 320, 180)};
  } catch { return {ok: false, problem: 'unreadable'}; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
function shrink(src, sw, sh, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const k = Math.max(w / sw, h / sh);
  g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k); return c.toDataURL('image/jpeg', 0.6);
}
export async function probeImage(file) {
  if (!file?.size) return {ok: false, problem: 'empty'};
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); const thumbUrl = shrink(bmp, bmp.width, bmp.height, 320, 180); bmp.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); return blob ? {ok: true, blob, thumbUrl} : {ok: false, problem: 'not_image'};
  } catch { return {ok: false, problem: 'not_image'}; }
}
export async function probeAudio(file, ctx) {
  if (!file?.size) return {ok: false, problem: 'empty'};
  try { const b = await ctx.decodeAudioData(await file.arrayBuffer()); return b.duration > 0 ? {ok: true, durationSec: Math.round(b.duration * 100) / 100, buffer: b} : {ok: false, problem: 'not_audio'}; } catch { return {ok: false, problem: 'not_audio'}; }
}
