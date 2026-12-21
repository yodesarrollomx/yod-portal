// YOD Cine · Saca la película a un archivo dentro del navegador: nada sale de este equipo.
// H.264 primero: es lo que abren el iPhone, la tele y CapCut.
const TYPES = ['video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.4D401F,opus', 'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export function pickExportType(isSupported = t => globalThis.MediaRecorder?.isTypeSupported?.(t)) { return TYPES.find(t => { try { return isSupported(t); } catch { return false; } }) || ''; }
export function exportFileName(title = '', type = 'video/mp4') {
  const base = String(title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 _-]+/g, '').trim().slice(0, 60) || 'Mi pelicula';
  return `${base}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
}
export function exportFilm(engine, {onProgress = null} = {}) {
  const type = pickExportType(); let cancelled = false; let rec = null; let stream = null;
  if (!type || typeof engine.canvas.captureStream !== 'function') return {cancel() {}, done: Promise.resolve({ok: false, reason: 'unsupported'})};
  const old = [engine.canvas.width, engine.canvas.height];
  const done = new Promise(resolve => {
    engine.setSize(1280, 720); engine.setPins(false); stream = engine.recordStream(30);
    const chunks = []; rec = new MediaRecorder(stream, {mimeType: type, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 160_000});
    rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    let failed = false; let reachedEnd = false; rec.onerror = () => { failed = true; if (rec.state !== 'inactive') rec.stop(); };
    const timer = setInterval(() => { onProgress?.(engine.cut.duration ? engine.time / engine.cut.duration : 0); if (!reachedEnd && !engine.playing && rec.state === 'recording') { cancelled = true; rec.stop(); } }, 250);
    rec.onstop = () => {
      clearInterval(timer); engine.stopRecordStream(stream); engine.setSize(...old); engine.setPins(true);
      const blob = new Blob(chunks, {type: type.split(';')[0]});
      resolve(cancelled ? {ok: false, reason: 'cancelled'} : failed || !blob.size ? {ok: false, reason: 'failed'} : {ok: true, blob, type});
    };
    rec.start(1000);
    void engine.play({from: 0, onEnd: () => { reachedEnd = true; setTimeout(() => { if (rec.state !== 'inactive') { clearInterval(timer); rec.stop(); } }, 150); }});
  });
  return {done, cancel() { cancelled = true; engine.pause(); if (rec?.state !== 'inactive') rec.stop(); }};
}
