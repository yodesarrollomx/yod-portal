// YOD Cine · Motor de la película: un solo reloj para video, dibujos, transiciones, voces, efectos y música.
// Usa como máximo 2 <video> (el actual y el siguiente), así 50+ escenas caben en una Chromebook.
import {TRANSITION_SEC, buildCut, locate} from './film-cut.mjs';
import {drawContain, drawStoryFrame} from './scene-art.mjs';
import {soundBuffer} from './sound-kit.mjs';

const STALL_LIMIT_MS = 6000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TITLE_FONT = "'Instrument Serif', Georgia, 'Times New Roman', serif";
const UI_FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

export function createFilmEngine({canvas, videoHost, loadAudio, loadImage, onTime, onState, onSegment}) {
  const g = canvas.getContext('2d', {alpha: false});
  const freeze = document.createElement('canvas'); freeze.width = 640; freeze.height = 360;
  let freezeFor = '';
  const videos = ['current', 'next'].map(slot => {
    const v = document.createElement('video');
    v.setAttribute('data-slot', slot); v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true');
    v.disablePictureInPicture = true; videoHost.appendChild(v);
    const rec = {el: v, key: '', src: '', gain: null, failed: false, ready: false};
    v.addEventListener('error', () => { if (rec.src) { rec.failed = true; wake(); } });
    v.addEventListener('loadeddata', () => { rec.ready = true; wake(); });
    v.addEventListener('seeked', wake);
    return rec;
  });
  let cut = buildCut(); let t = 0; let playing = false; let index = -1; let raf = 0; let lastPerf = 0;
  let range = null; // {start, end, hold, onEnd}
  let lastVideoTime = -1; let stallSince = 0; let moved = false; let endCb = null;
  let ac = null; let master = null; let recordDest = null; let musicNode = null; let musicGain = null; let segNodes = []; let audioFor = ''; let audioToken = 0;
  let overlay = null; let muteVoices = false; let showPins = true;
  const images = new Map(); const failedSrc = new Set();

  // ---------- sonido ----------
  function audio() {
    if (!ac) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return null;
      ac = new AC(); master = ac.createGain(); master.gain.value = 0.82;
      const lim = ac.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 12; lim.attack.value = 0.003;
      master.connect(lim); lim.connect(ac.destination); master.out = lim;
      musicGain = ac.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
      for (const r of videos) { try { r.gain = ac.createGain(); ac.createMediaElementSource(r.el).connect(r.gain); r.gain.connect(master); } catch { r.gain = null; } }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  const ramp = (param, v, s = 0.25) => { if (!ac || !param) return; param.cancelScheduledValues(ac.currentTime); param.setTargetAtTime(v, ac.currentTime, s / 3); };
  function stopSegAudio() { audioToken += 1; audioFor = ''; for (const n of segNodes) { try { n.stop(); } catch {} } segNodes = []; }
  function stopMusic() { if (musicNode) { const n = musicNode; musicNode = null; try { ramp(musicGain.gain, 0, 0.2); n.stop(ac.currentTime + 0.25); } catch {} } }
  async function startMusic() {
    stopMusic(); const tr = cut.musicTrack; if (!tr || !ac || muteVoices || range) return;
    const token = ++startMusic.token;
    const buf = tr.builtin ? soundBuffer(ac, 'music', tr.builtin) : await loadAudio?.(tr, ac);
    if (!buf || token !== startMusic.token || !playing) return;
    const n = ac.createBufferSource(); n.buffer = buf; n.loop = true; n.connect(musicGain); n.start(0, t % buf.duration); musicNode = n; mix();
  }
  startMusic.token = 0;
  function at(node, when, offset, dur) { if (when >= 0) node.start(ac.currentTime + when, 0); else if (-when < dur) node.start(ac.currentTime, -when); else return false; segNodes.push(node); return true; }
  async function startSegAudio(seg, local) {
    stopSegAudio(); if (!ac || !seg?.sceneId) { audioFor = seg?.key || ''; mix(); return; }
    audioFor = seg.key; const token = audioToken; const t0 = ac.currentTime;
    for (const e of seg.sfx) { const b = soundBuffer(ac, 'sfx', e.sfxId); if (!b) continue; const n = ac.createBufferSource(); n.buffer = b; n.connect(master); at(n, clamp(Number(e.atSec) || 0, 0, seg.dur) - local, 0, b.duration); }
    if (!muteVoices) for (const d of seg.dubs) {
      const b = await loadAudio?.(d, ac).catch(() => null); if (token !== audioToken) return; if (!b) continue;
      const n = ac.createBufferSource(); n.buffer = b; const vg = ac.createGain(); vg.gain.value = 1.15; n.connect(vg); vg.connect(master);
      at(n, (Number(d.startSec) || 0) - (local + ac.currentTime - t0), 0, b.duration);
    }
    mix();
  }
  // La música y el sonido del clip bajan solos cuando alguien habla.
  function mix() {
    const seg = cut.segments[index]; if (!ac || !seg) return;
    const voice = !muteVoices && (seg.dubs?.length > 0);
    const vol = clamp(Number(seg.scene?.clipVolume ?? 1), 0, 1);
    for (const r of videos) ramp(r.gain?.gain, muteVoices ? 0 : (r.key === seg.key ? vol * (voice ? 0.3 : 1) : 0), 0.08);
    const mv = clamp(Number(cut.film?.musicVolume ?? 0.6), 0, 1);
    const tail = seg.kind === 'credits' ? clamp((seg.end - t) / 2, 0, 1) : 1;
    ramp(musicGain.gain, musicNode ? mv * tail * (voice ? 0.22 : seg.kind === 'video' && vol > 0 ? 0.45 : 1) : 0, 0.3);
  }

  // ---------- video ----------
  const slotFor = seg => videos.find(r => r.key === seg.key && r.src === seg.src);
  function assign(rec, seg, local = 0) {
    if (rec.src !== seg.src) {
      rec.el.pause(); rec.failed = false; rec.ready = false; rec.src = seg.src;
      if (/^https?:/.test(seg.src) && !seg.src.startsWith(location.origin)) rec.el.crossOrigin = 'anonymous'; else rec.el.removeAttribute('crossorigin');
      rec.el.src = seg.src; rec.el.load();
    }
    rec.key = seg.key; const target = seg.inSec + local;
    if (Math.abs(rec.el.currentTime - target) > 0.04) { try { rec.el.currentTime = target; } catch {} }
  }
  function release(rec) { rec.el.pause(); rec.el.removeAttribute('src'); rec.el.load(); rec.key = ''; rec.src = ''; rec.ready = false; rec.failed = false; }
  function prepare(local) {
    const seg = cut.segments[index]; if (!seg) return;
    let cur = null;
    if (seg.kind === 'video') { cur = slotFor(seg) || videos.find(r => r.key !== cut.segments[index + 1]?.key) || videos[0]; assign(cur, seg, local); }
    const nx = cut.segments.slice(index + 1, index + 3).find(s => s.kind === 'video');
    const other = videos.find(r => r !== cur);
    if (nx && !range) assign(other, nx, 0); else if (other.src) release(other);
    if (!cur) { const spare = videos.find(r => r !== other); if (spare?.src) release(spare); }
    videos.forEach(r => { r.el.setAttribute('data-slot', r === cur ? 'current' : 'next'); if (r !== cur) r.el.pause(); });
  }
  const isVideo = seg => seg?.kind === 'video' && !failedSrc.has(seg.src);

  // ---------- dibujo ----------
  function text(str, x, y, size, {font = UI_FONT, color = '#f2f3ef', align = 'center', weight = 400, max = 0.86} = {}) {
    const W = canvas.width; const H = canvas.height; g.font = `${weight} ${Math.round(size * H)}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
    const words = String(str).split(/\s+/); const lines = []; let line = '';
    for (let w of words) {
      while (g.measureText(w).width > W * max) { let n = w.length; while (n > 1 && g.measureText(w.slice(0, n)).width > W * max) n = Math.floor(n * 0.8); if (line) { lines.push(line); line = ''; } lines.push(w.slice(0, n)); w = w.slice(n); if (lines.length > 4) break; }
      if (line && g.measureText(`${line} ${w}`).width > W * max) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    if (line) lines.push(line);
    const shown = lines.slice(0, 3); if (lines.length > 3) shown[2] = `${shown[2].slice(0, -1)}…`;
    shown.forEach((l, i) => g.fillText(l, x * W, y * H + (i - (shown.length - 1) / 2) * size * H * 1.22)); return shown.length;
  }
  function drawBase(seg, local) {
    const W = canvas.width; const H = canvas.height;
    if (seg.kind === 'video' && isVideo(seg)) {
      const rec = slotFor(seg);
      if (rec && rec.ready && rec.el.videoWidth) { g.fillStyle = '#12181f'; g.fillRect(0, 0, W, H); drawContain(g, rec.el, rec.el.videoWidth, rec.el.videoHeight, W, H); }
      else { drawStoryFrame(g, W, H, {scene: seg.scene, cast: seg.cast, p: 0.3}); }
    } else if (seg.sceneId) drawStoryFrame(g, W, H, {scene: seg.scene, cast: seg.cast, p: seg.dur ? local / seg.dur : 0, image: images.get(seg.scene.frameKey) || null});
    else {
      g.fillStyle = '#161d25'; g.fillRect(0, 0, W, H); const f = cut.film || {};
      if (seg.kind === 'title') { const rows = text(f.title || 'Película sin título', 0.5, 0.46, 0.13, {font: TITLE_FONT}); if (f.director) text(`Una película de ${f.director}`, 0.5, 0.55 + rows * 0.075, 0.04, {color: '#aab6c0'}); }
      if (seg.kind === 'credits') {
        const y = 0.62 - (local / seg.dur) * 0.24; text('Fin', 0.5, y - 0.18, 0.12, {font: TITLE_FONT});
        const names = cut.characters.filter(c => cut.segments.some(s => s.cast?.includes(c))).map(c => c.name).join(', ');
        if (names) { text('Con', 0.5, y, 0.034, {color: '#aab6c0'}); text(names, 0.5, y + 0.075, 0.055); }
        if (f.director) { text('Dirección', 0.5, y + 0.19, 0.034, {color: '#aab6c0'}); text(f.director, 0.5, y + 0.25, 0.055); }
      }
      if (seg.kind === 'leader') {
        const n = 3 - Math.floor(Math.min(local, 2.999)); const p = local % 1; g.fillStyle = '#c9cdc8'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#aeb4b0'; g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, W, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.fill();
        g.strokeStyle = '#2b333c'; g.lineWidth = H * 0.005; for (const r of [0.36, 0.32]) { g.beginPath(); g.arc(W / 2, H / 2, H * r, 0, 7); g.stroke(); }
        g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke(); text(String(n), 0.5, 0.52, 0.42, {color: '#2b333c', weight: 600});
      }
    }
  }
  function black(a) { if (a > 0) { g.fillStyle = `rgba(10,13,17,${clamp(a, 0, 1)})`; g.fillRect(0, 0, canvas.width, canvas.height); } }
  function iris(open) { const W = canvas.width; const H = canvas.height; const R = Math.hypot(W, H) / 2 * clamp(open, 0, 1); g.fillStyle = '#0a0d11'; g.beginPath(); g.rect(0, 0, W, H); g.arc(W / 2, H / 2, Math.max(0.01, R), 0, Math.PI * 2, true); g.fill('evenodd'); }
  function draw() {
    const {seg, local} = locate(cut, t); const W = canvas.width; const H = canvas.height;
    if (!seg) { g.fillStyle = '#161d25'; g.fillRect(0, 0, W, H); text('Aquí vas a ver tu película', 0.5, 0.5, 0.05, {color: '#aab6c0'}); return; }
    drawBase(seg, local);
    // En pausa se ve el cuadro limpio; los fundidos son para verlos correr.
    if (playing && !range) {
      const cap = k => Math.min(TRANSITION_SEC[k] || 0, seg.dur / 3); const a = cap(seg.transIn); const b = cap(seg.transOut); const left = seg.dur - local;
      if (seg.transIn === 'dissolve' && local < a && freezeFor === seg.key) { g.globalAlpha = 1 - local / a; g.drawImage(freeze, 0, 0, W, H); g.globalAlpha = 1; }
      if (seg.transIn === 'fade' && local < a) black(1 - local / a);
      if (seg.transOut === 'fade' && left < b) black(1 - left / b);
      if (seg.transIn === 'cartoon_iris' && local < a) iris(local / a);
      if (seg.transOut === 'cartoon_iris' && left < b) iris(left / b);
    }
    const line = cut.film?.subtitles !== false && seg.scene?.dialogue;
    if (line) { g.shadowColor = 'rgba(0,0,0,.95)'; g.shadowBlur = H * 0.012; text(line, 0.5, 0.88, 0.048, {weight: 600}); text(line, 0.5, 0.88, 0.048, {weight: 600}); g.shadowBlur = 0; }
    if (showPins && seg.scene?.pins) { const ms = (local + (seg.kind === 'video' ? seg.inSec : 0)) * 1000; seg.scene.pins.filter(p => p.kind === 'sticker' && ms >= p.timecodeMs && ms < p.timecodeMs + 1400).slice(0, 5).forEach((p, i) => text(p.sticker, 0.9 - i * 0.08, 0.14, 0.09)); }
    if (overlay) overlay(g, W, H, text);
  }

  // ---------- reloj ----------
  function enter(i, local) {
    const prev = cut.segments[index];
    if (cut.segments[i]?.transIn === 'dissolve' && prev && i === index + 1) { freeze.getContext('2d').drawImage(canvas, 0, 0, freeze.width, freeze.height); freezeFor = cut.segments[i].key; }
    index = i; moved = false; lastVideoTime = -1; stallSince = performance.now(); stopSegAudio(); prepare(local); onSegment?.(cut.segments[i] || null);
  }
  function wake() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; const dt = lastPerf ? Math.min(0.25, (now - lastPerf) / 1000) : 0; lastPerf = playing ? now : 0;
    if (playing) {
      const seg = cut.segments[index]; const limit = range ? range.end : cut.duration; let advancing = true;
      if (!seg) { finish(); return; }
      if (isVideo(seg)) {
        const rec = slotFor(seg); const v = rec?.el;
        if (!rec || rec.failed) { failedSrc.add(seg.src); onState?.({type: 'video-failed', sceneId: seg.sceneId}); }
        else {
          if (v.paused && !v.ended && v.currentTime < seg.outSec - 0.02) v.play().catch(() => {});
          const progressed = v.currentTime > lastVideoTime + 0.0005;
          if (progressed) { stallSince = now; if (lastVideoTime >= 0) moved = true; }
          lastVideoTime = v.currentTime; advancing = moved && now - stallSince < 350;
          const local = clamp(v.currentTime - seg.inSec, 0, seg.dur); t = seg.start + local;
          if (v.ended || v.currentTime >= seg.outSec - 0.025) { t = seg.end; advancing = true; v.pause(); }
          else if (now - stallSince > STALL_LIMIT_MS) { failedSrc.add(seg.src); v.pause(); onState?.({type: 'video-failed', sceneId: seg.sceneId}); }
        }
      } else t = Math.min(seg.end, t + dt);
      if (advancing && audioFor !== seg.key) void startSegAudio(seg, t - seg.start);
      else if (!advancing && audioFor === seg.key && segNodes.length) stopSegAudio();
      if (seg.kind === 'credits') mix();
      if (t >= limit - 1e-4) { t = range ? limit - 0.002 : limit; if (range?.hold) { videos.forEach(r => r.el.pause()); draw(); onTime?.(t, cut); wake(); return; } draw(); onTime?.(t, cut); finish(); return; }
      if (t >= seg.end - 1e-4) enter(index + 1, 0); // el cuadro congelado es el último de la escena que sale
    }
    draw(); onTime?.(t, cut); if (playing) wake();
  }
  function halt() { playing = false; videos.forEach(r => r.el.pause()); stopSegAudio(); startMusic.token += 1; stopMusic(); lastPerf = 0; }
  function finish() { const cb = endCb; const wasRange = range; halt(); range = null; endCb = null; onState?.({type: 'ended', range: Boolean(wasRange)}); cb?.(); }
  function goto(time) { t = clamp(time, 0, cut.duration); const l = locate(cut, t); enter(l.index, l.local); draw(); onTime?.(t, cut); wake(); }

  function loadImages() {
    for (const s of cut.segments) { const k = s.scene?.frameKey; if (k && !images.has(k)) { images.set(k, null); Promise.resolve(loadImage?.(k)).then(img => { images.set(k, img || null); wake(); }).catch(() => {}); } }
  }
  function onHide() { if (document.hidden && playing) { api.pause(); onState?.({type: 'hidden'}); } }
  document.addEventListener('visibilitychange', onHide);

  const api = {
    get time() { return t; }, get cut() { return cut; }, get playing() { return playing; }, get context() { return ac; },
    canvas,
    getPlaybackPosition() { const {seg, local} = locate(cut, t); return seg?.sceneId ? {sceneId: seg.sceneId, local, timecodeMs: Math.round((local + (seg.kind === 'video' ? seg.inSec : 0)) * 1000)} : null; },
    async setCut(next, {keepScene = true} = {}) {
      const sig = c => c.segments.map(s => `${s.key}|${s.start}|${s.dur}|${s.src || ''}`).join(';') + (c.musicTrack?.id || c.musicTrack?.builtin || '');
      if (index >= 0 && sig(next) === sig(cut)) { cut = next; loadImages(); mix(); wake(); return; }
      const pos = keepScene ? locate(cut, t) : null; const was = pos?.seg?.key; const playingNow = playing; if (playingNow && !range) halt();
      if (range) return; cut = next;
      loadImages();
      const same = was && cut.segments.find(s => s.key === was); goto(same ? same.start + Math.min(pos.local, same.dur - 0.01) : Math.min(t, cut.duration)); if (playingNow) onState?.({type: 'paused'});
    },
    async play({from = null, onEnd = null} = {}) {
      if (!cut.segments.length) return false; range = null; muteVoices = false; endCb = onEnd; audio();
      if (from !== null) goto(from); else if (t >= cut.duration - 0.05) goto(0);
      playing = true; lastPerf = 0; stallSince = performance.now(); mix(); void startMusic(); onState?.({type: 'playing'}); wake(); return true;
    },
    /** Corre una sola escena mientras se graba la voz; al terminar sostiene el último cuadro. */
    playScene(sceneId, {hold = false, silent = false, onEnd = null} = {}) {
      const s = cut.segments.find(x => x.sceneId === sceneId); if (!s) return false; halt(); audio(); muteVoices = silent; endCb = onEnd;
      range = null; goto(s.start); range = {start: s.start, end: s.end, hold}; prepare(0); playing = true; stallSince = performance.now(); mix(); onState?.({type: 'playing'}); wake(); return true;
    },
    pause() { if (!playing) return; halt(); range = null; endCb = null; muteVoices = false; draw(); onState?.({type: 'paused'}); },
    seek(time) { const was = playing && !range; const cb = endCb; if (playing) halt(); range = null; goto(time); if (was) void api.play({onEnd: cb}); },
    preview(kind, id) { const c = audio(); if (!c) return; const b = soundBuffer(c, kind, id); if (!b) return; const n = c.createBufferSource(); n.buffer = b; const v = c.createGain(); v.gain.value = kind === 'music' ? 0.6 : 1; n.connect(v); v.connect(master); n.start(); if (kind === 'music') { v.gain.setTargetAtTime(0, c.currentTime + 5, 0.4); n.stop(c.currentTime + 7); } },
    setOverlay(fn) { overlay = fn; wake(); }, setPins(v) { showPins = v; wake(); },
    setSize(w, h) { if (canvas.width !== w) { canvas.width = w; canvas.height = h; wake(); } },
    retryFailed() { failedSrc.clear(); }, forgetImage(k) { images.delete(k); }, redraw: wake,
    audioContext: audio,
    recordStream(fps = 30) { audio(); recordDest = recordDest || ac.createMediaStreamDestination(); master.out.connect(recordDest); const s = canvas.captureStream(fps); recordDest.stream.getAudioTracks().forEach(tr => s.addTrack(tr)); return s; },
    stopRecordStream(s) { s?.getVideoTracks().forEach(tr => tr.stop()); try { master.out.disconnect(recordDest); } catch {} recordDest = null; },
    release() { halt(); videos.forEach(release); index = -1; },
    restore() { goto(t); }
  };
  draw(); return api;
}
