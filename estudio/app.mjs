// YOD Cine · Mesa de edición: guion, reparto, escenas, tomas, montaje, sonido y estreno sobre un solo monitor.
import {KID_COPY, STAMP_CATALOG, compilePreviewPrompt, canPerformClientAction, el} from './lib/estudio-client-core.mjs';
import {ESTUDIO_STATE_STORAGE_KEY, appendSceneToState, applyRegeneratedLastFrameInState, attachDubbingTrackToState, createInitialEstudioState, fitSceneToTake, loadEstudioStateSnapshot, moveSceneInState, restoreFromTrash, saveEstudioStateSnapshot, trashScene, undoLastMoveInState, updateSceneTrimInState} from './lib/estudio-state.mjs';
import {createEstudioApiSync} from './lib/estudio-api-sync.mjs';
import {deleteFromCache, loadBlobFromCache, loadClipObjectUrlFromCache, saveClipBlobToCache} from './lib/estudio-media-cache.mjs';
import {STORY_BEATS, activeTake, buildCut, formatClock, segmentOfScene} from './lib/film-cut.mjs';
import {createFilmEngine} from './lib/film-engine.mjs';
import {exportFileName, exportFilm} from './lib/film-export.mjs';
import {PROBLEMS, probeAudio, probeImage, probeVideo} from './lib/media-probe.mjs';
import {MUSIC, sfxLabel} from './lib/sound-kit.mjs';
import {createParentalGateModal} from './components/parental-gate.mjs';
import {characterFrom} from './components/casting-studio.mjs';
import {buildClientUniversalPackage, computeFileContentFingerprint, extractLastFramePngFromFile, formatTakeSyncStatus, regenerateTakeLastFrameAfterTrim, resolveUploadAttemptKey, uploadClipResumable} from './components/take-studio.mjs';
import {createDubbingSessionController, uploadDubbingAudio} from './components/dubbing-booth.mjs';
import {createTheater} from './components/premiere-theater.mjs';
import {createReactionStickerPin} from './components/timecode-pins.mjs';
import {STAGES, renderStage, stageProgress} from './components/stages.mjs';
import {createTimeline} from './components/timeline.mjs';
import {dictateLocally, isVerifiedLocalSpeechAvailable} from './components/voice-stamp-creator.mjs';
import {btn, icon} from './components/ui.mjs';

const config = () => ({apiBase: globalThis.YOD_ESTUDIO_API_BASE || '', projectId: globalThis.YOD_ESTUDIO_PROJECT_ID || '', authToken: globalThis.YOD_ESTUDIO_SESSION_TOKEN || ''});
const online = () => { const c = config(); return Boolean(c.apiBase && c.projectId && c.authToken); };
const appState = loadEstudioStateSnapshot() || createInitialEstudioState();
const apiSync = createEstudioApiSync({getConfig: config, onConflict: () => refresh()});
let busyText = ''; let exporting = null; let saveFailed = false; let saveTimer = 0; let noticeTimer = 0; let uploads = Promise.resolve(); let guardUntil = 0;
const audioCache = new Map(); const REV_KEY = `${ESTUDIO_STATE_STORAGE_KEY}_turno`; const turnNow = () => { try { return localStorage.getItem(REV_KEY) || ''; } catch { return ''; } }; let myTurn = turnNow(); const typing = {scenes: new Map(), film: {}}; // lo escrito que aún no se guarda

// ---------- guardar ----------
function saveNow() {
  clearTimeout(saveTimer); saveTimer = 0; const ok = saveEstudioStateSnapshot(appState);
  if (ok) { typing.scenes.clear(); typing.film = {}; myTurn = `${Date.now()}-${Math.random()}`; try { localStorage.setItem(REV_KEY, myTurn); } catch {} }
  if (!ok !== saveFailed) { saveFailed = !ok; alarm.hidden = ok; }
  return ok;
}
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(() => { if (turnNow() !== myTurn) { saveTimer = 0; adoptOtherTab(); } else saveNow(); }, 250); }; // si otra pestaña guardó antes, primero se toma lo suyo
globalThis.addEventListener('storage', e => { if (e.key === REV_KEY && e.newValue) adoptOtherTab(); });
globalThis.addEventListener('focus', () => { if (turnNow() !== myTurn) adoptOtherTab(); });
function adoptOtherTab() {
  if (exporting || theater.isOpen || dub.getSnapshot().isActive) return; // no se interrumpe lo que está corriendo
  const next = loadEstudioStateSnapshot(); if (!next) return; myTurn = turnNow();
  const mine = [...typing.scenes]; const mineFilm = {...typing.film}; clearTimeout(saveTimer); saveTimer = 0;
  const urls = new Map(appState.scenes.flatMap(s => (s.takes || []).map(t => [t.id, t])));
  for (const s of next.scenes) for (const t of s.takes) { const o = urls.get(t.id); if (o?.playbackUrl) t.playbackUrl = o.playbackUrl; if (o?.lastFrameDataUrl && !t.lastFrameDataUrl) t.lastFrameDataUrl = o.lastFrameDataUrl; }
  Object.assign(appState, next, {mode: appState.mode, stage: appState.stage, parentalToken: appState.parentalToken, parentalExpiresAt: appState.parentalExpiresAt});
  for (const [id, p] of mine) patchScene(id, p);
  appState.film = {...appState.film, ...mineFilm}; if (mine.length || Object.keys(mineFilm).length) saveSoon();
  refresh(); void rehydrate();
}

// ---------- pantalla fija ----------
const shell = document.getElementById('app'); const canvas = el('canvas', {width: '960', height: '540', role: 'img', 'aria-label': 'Monitor de la película'}); const videoHost = el('div', {class: 'video-host'});
const stageHost = el('div', {class: 'screen'}, [canvas, videoHost]); const clock = el('span', {class: 'clock'}); const playBtn = btn('Reproducir', () => act.togglePlay(), {kind: 'primary', ic: 'play'});
const monitor = el('section', {class: 'monitor', 'aria-label': 'Monitor'}, [stageHost, el('div', {class: 'transport'}, [btn('', () => act.step(-1), {ic: 'prev', 'aria-label': 'Ir a la escena anterior'}), playBtn, btn('', () => act.step(1), {ic: 'next', 'aria-label': 'Ir a la escena siguiente'}), clock, btn('Pantalla completa', () => act.watch(), {ic: 'full', class: 'btn full'})])]);
const topbar = el('header', {class: 'topbar'}); const strip = el('nav', {class: 'strip', 'aria-label': 'Etapas de la película'}); const panel = el('main', {class: 'panel', tabindex: '-1'});
const toast = el('div', {class: 'toast', role: 'status', hidden: true}); const alarm = el('div', {class: 'alarm', role: 'alert', hidden: true, text: 'No queda espacio en este navegador: lo último que hiciste no se guardó. Quita tomas o voces que no uses, o libera espacio en el equipo.'});
const timeline = createTimeline({onSelect: id => act.select(id), onSeek: t => engine.seek(t), onMove: (a, b) => act.move(appState.scenes.findIndex(s => s.id === a), appState.scenes.findIndex(s => s.id === b))});
shell.append(topbar, alarm, strip, el('div', {class: 'desk'}, [panel, monitor]), timeline.element, toast);

function notify(text, action = null) {
  clearTimeout(noticeTimer); if (!text) { toast.hidden = true; return; } const kids = [el('span', {text})]; if (action) kids.push(btn(action[0], () => { toast.hidden = true; action[1](); }));
  toast.replaceChildren(...kids); toast.hidden = false; noticeTimer = setTimeout(() => { toast.hidden = true; }, action ? 9000 : 5000);
}

// ---------- motor ----------
const mediaUrl = u => (u && u.startsWith('/') && config().apiBase ? config().apiBase.replace(/\/+$/, '') + u : u);
async function loadAudio(track, ctx) {
  const key = track.id || track.builtin; if (audioCache.has(key)) return audioCache.get(key);
  let blob = await loadBlobFromCache(track.localAudioCacheKey); const url = track.audioDataUrl || track.audioUrl || mediaUrl(track.mediaUrl);
  if (!blob && url) { try { const r = await fetch(url, url.startsWith('http') && online() ? {headers: {Authorization: `Bearer ${config().authToken}`}} : {}); if (r.ok) blob = await r.blob(); } catch {} }
  if (!blob) return null; const buf = await ctx.decodeAudioData(await blob.arrayBuffer()).catch(() => null);
  if (buf) { if (audioCache.size > 24) audioCache.delete(audioCache.keys().next().value); audioCache.set(key, buf); } return buf;
}
const engine = createFilmEngine({
  canvas, videoHost, loadAudio, loadImage: async key => { const b = await loadBlobFromCache(key); return b ? createImageBitmap(b) : null; },
  onTime: (t, cut) => { timeline.setTime(t, engine?.playing); const p = `${formatClock(t)} / ${formatClock(cut.duration)}`; if (clock.textContent !== p) clock.textContent = p; theater?.tick(t, cut); if (exporting) { const b = panel.querySelector('progress'); if (b && cut.duration) b.value = t / cut.duration; } },
  onState: e => {
    setPlay(engine?.playing); if (!engine) return;
    if (e.type === 'paused' || e.type === 'hidden') { theater.paused(); const p = engine.getPlaybackPosition(); if (p && !theater.isOpen && !exporting && p.sceneId !== appState.selectedSceneId) { appState.selectedSceneId = p.sceneId; refresh({cut: false}); } }
    if (e.type === 'video-failed') { const s = appState.scenes.find(x => x.id === e.sceneId); if (s) notify(`El video de la escena ${s.order} no se pudo reproducir; sale su dibujo.`); }
  }
});
const makeCut = (extra = {}) => buildCut({scenes: appState.scenes.map(s => (s.takes?.some(t => t.mediaUrl?.startsWith('/')) && config().apiBase ? {...s, takes: s.takes.map(t => ({...t, mediaUrl: mediaUrl(t.mediaUrl)}))} : s)), characters: appState.characters, film: appState.film, audio: appState.audio, ...extra});
function setPlay(on) { playBtn.replaceChildren(icon(on ? 'pause' : 'play'), el('span', {text: on ? 'Pausar' : 'Reproducir'})); }
const theater = createTheater({engine, stageHost, shell, getCut: () => makeCut(), getLeaderCut: () => makeCut({leader: true})});

// ---------- doblaje ----------
const dub = createDubbingSessionController({countdownStepMs: 800, onStateChange: s => {
  if (s.phase === 'counting') { if (engine.playing) engine.pause(); engine.setOverlay((g, w, h, text) => { g.fillStyle = 'rgba(10,13,17,.55)'; g.fillRect(0, 0, w, h); text(s.statusText, 0.5, 0.5, 0.4, {weight: 600}); }); }
  else if (s.phase === 'recording') { engine.setOverlay((g, w, h) => { g.fillStyle = '#d23b3b'; g.beginPath(); g.arc(w * 0.05, h * 0.08, h * 0.022, 0, 7); g.fill(); }); engine.playScene(s.sceneId, {hold: true, silent: true}); }
  else { engine.setOverlay(null); if (engine.playing) engine.pause(); }
  if (appState.stage === 'sound') renderPanel();
}, onCaptured: captured});
async function captured(sceneId, data) {
  const ctx = engine.audioContext(); let durationSec = 0; const blob = await fetch(data.audioDataUrl).then(r => r.blob()).catch(() => null);
  if (blob && ctx) { const b = await ctx.decodeAudioData(await blob.arrayBuffer()).catch(() => null); durationSec = b ? Math.round(b.duration * 100) / 100 : 0; }
  const id = `dub-${sceneId}-${Date.now().toString(36)}`; const key = `voz:${id}`; const cached = blob ? await saveClipBlobToCache(key, blob) : false;
  // La voz nueva sustituye a la anterior; la anterior se conserva apagada.
  appState.scenes = appState.scenes.map(s => (s.id === sceneId ? {...s, dubbingTracks: (s.dubbingTracks || []).map(d => ({...d, muted: true}))} : s));
  const at = attachDubbingTrackToState(appState, sceneId, {...data, id}); if (!at.ok) return; Object.assign(at.track, {durationSec, muted: false}, cached ? {localAudioCacheKey: key} : {});
  commit(); notify('Voz guardada.', ['Escucharla', () => { act.select(sceneId); engine.playScene(sceneId); }]); const cfg = config();
  if (online() && data.audioDataUrl) apiSync.runInQueue(async () => { const up = await uploadDubbingAudio({...cfg, sceneId, expectedRevision: apiSync.getExpectedRevision(appState), audioDataUrl: data.audioDataUrl, mimeType: data.mimeType, label: data.label}); if (up.persisted && up.track?.mediaUrl) { at.track.mediaUrl = up.track.mediaUrl; if (Number.isInteger(up.revision)) { apiSync.setServerRevision(up.revision); appState.revision = up.revision; } saveNow(); } });
}

// ---------- candado ----------
function unlockDirector() { appState.mode = 'director'; appState.parentalExpiresAt = Date.now() + 15 * 60 * 1000; refresh(); }
async function verifyOnServer(pin) {
  const {apiBase, projectId, authToken} = config();
  try {
    const r = await fetch(`${apiBase}/estudio/parental/verify`, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`}, body: JSON.stringify({projectId, pin})});
    if (!r.ok) return {ok: false, reason: r.status === 403 ? 'invalid' : 'unavailable'}; const d = await r.json(); if (!d?.ok || !d?.parentalToken) return {ok: false, reason: 'unavailable'};
    appState.parentalToken = d.parentalToken; unlockDirector(); appState.parentalExpiresAt = Number(d.expiresAt) || appState.parentalExpiresAt; return {ok: true};
  } catch { return {ok: false, reason: 'unavailable'}; }
}
const gate = createParentalGateModal({onVerifyAsync: verifyOnServer, hasServer: online, onLocalUnlock: unlockDirector, shell});
const allowed = action => canPerformClientAction({mode: appState.mode, action}).ok;

// ---------- acciones ----------
const patchScene = (id, patch) => { appState.scenes = appState.scenes.map(s => (s.id === id ? {...s, ...patch} : s)); appState.revision += 1; };
const SERVER_KEYS = ['title', 'dialogue', 'characterRefs', 'transition', 'trim', 'durationSec', 'pins', 'status', 'ownerAvatarId']; const pending = new Map(); let patchTimer = 0;
function syncPatch(id, patch) {
  if (!online()) return; const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => SERVER_KEYS.includes(k))); if (!Object.keys(clean).length) return;
  if (clean.durationSec) clean.durationSec = Math.min(30, Math.max(1, clean.durationSec)); pending.set(id, {...pending.get(id), ...clean}); clearTimeout(patchTimer);
  patchTimer = setTimeout(() => { for (const [sceneId, p] of pending) apiSync.syncPatchScene({state: appState, sceneId, patch: p}); pending.clear(); }, 400);
}
function commit() { saveNow(); refresh(); }
const once = fn => (...a) => { const now = performance.now(); if (now < guardUntil) return; guardUntil = now + 450; fn(...a); };
async function addTake(sceneId, file) {
  const probe = await probeVideo(file); if (!probe.ok) return {ok: false, text: PROBLEMS[probe.problem]};
  const scene = appState.scenes.find(s => s.id === sceneId); if (!scene) return {ok: false, text: 'Esa escena ya no existe.'}; const cfg = config(); let up = {complete: false, status: 'offline_pending_upload'};
  if (online()) {
    const {attemptKey} = resolveUploadAttemptKey({baseKey: `${cfg.projectId}:${sceneId}:${file.name}:${file.size}`, takesCount: scene.takes.length, contentFingerprint: await computeFileContentFingerprint(file)}); await apiSync.whenIdle();
    up = await uploadClipResumable({file, ...cfg, sceneId, uploadAttemptId: attemptKey, onProgress: p => { busy(formatTakeSyncStatus({mode: appState.mode, status: 'progress', percent: p.percent})); }});
    if (!up.complete) return {ok: false, text: 'La subida se interrumpió. Elige el mismo archivo para continuar donde se quedó.'};
  }
  const now = appState.scenes.find(s => s.id === sceneId); if (!now) return {ok: false, text: 'Esa escena ya no existe.'}; const number = now.takes.reduce((m, t) => Math.max(m, Number(t.number) || 0), 0) + 1; const id = `tk-${sceneId}-${Date.now().toString(36)}${number}`; const cacheKey = `${sceneId}:${id}`;
  const stored = await saveClipBlobToCache(cacheKey, file); const frame = await extractLastFramePngFromFile(file, {trimOutSec: probe.durationSec}); const frameKey = `cuadro:${id}`; const frameCached = frame ? await saveClipBlobToCache(frameKey, await (await fetch(frame)).blob()) : false;
  const take = {id, number, fileName: String(file.name || '').slice(0, 120), mimeType: file.type || 'video/mp4', sizeBytes: file.size, durationSec: probe.durationSec, thumbUrl: probe.thumbUrl, playbackUrl: URL.createObjectURL(file), localVideoCacheKey: cacheKey, driveFileId: up.driveFileId || null, storedFileName: up.storedFileName || null, uploadState: up.complete ? 'uploaded_to_drive' : up.status, lastFrameDataUrl: frame, frameCached, frameKey, lastFrameRef: frame ? `${id}.png` : null, lastFrameAtSec: probe.durationSec, sourceLabel: 'upload'};
  patchScene(sceneId, {takes: [...appState.scenes.find(s => s.id === sceneId).takes, take], activeTakeId: id, status: 'en_revision'}); fitSceneToTake(appState, sceneId, id);
  if (online()) { const res = await apiSync.syncAppendTake({state: appState, sceneId, localTakeId: id, takeData: take}); if (res.ok) syncPatch(sceneId, {durationSec: probe.durationSec, trim: {inSec: 0, outSec: Math.min(30, probe.durationSec)}}); }
  return {ok: true, stored};
}
function busy(text) { busyText = text; if (appState.stage === 'takes') renderPanel(); }
function queueTakes(jobs, doneText) {
  uploads = uploads.then(async () => { const bad = []; let volatile = false; for (const [i, job] of jobs.entries()) { busy(jobs.length > 1 ? `Revisando video ${i + 1} de ${jobs.length}…` : 'Revisando el video…'); const r = await addTake(...job()).catch(() => ({ok: false, text: PROBLEMS.unreadable})); if (!r.ok) bad.push(jobs.length > 1 ? `Video ${i + 1}: ${r.text}` : r.text); else if (!r.stored) volatile = true; refresh(); }
    busyText = ''; commit(); if (appState.selectedSceneId && !theater.isOpen) act.select(appState.selectedSceneId); notify(bad[0] || (volatile ? 'El video se puede ver ahora, pero no cupo en este navegador: se perderá al cerrar.' : doneText)); });
  return uploads;
}
const act = {
  selected: () => appState.scenes.find(s => s.id === appState.selectedSceneId) || null, busy: () => busyText, canDictate: isVerifiedLocalSpeechAvailable(),
  stage(id) { if (dub.getSnapshot().isActive) dub.stop(); appState.stage = id; saveSoon(); refresh({cut: false}); panel.scrollTop = 0; if (matchMedia('(max-width:899px)').matches) strip.querySelector('[aria-current="step"]')?.scrollIntoView({block: 'nearest', inline: 'center'}); },
  select(id, {quiet = false} = {}) { if (dub.getSnapshot().isActive) dub.stop(); if (exporting) return; const same = appState.selectedSceneId === id; appState.selectedSceneId = id; const s = segmentOfScene(engine.cut, id); if (s) { if (engine.playing) engine.pause(); engine.seek(s.start + Math.min(0.8, s.dur / 2)); } if (quiet) { if (!same) { renderTimeline(); panel.querySelectorAll('.act li').forEach(li => li.classList.toggle('is-on', Boolean(li.querySelector(`[data-k="st-${CSS.escape(id)}"]`)))); } } else refresh({cut: false}); timeline.reveal(id); saveSoon(); },
  film(patch, again = false) { appState.film = {...appState.film, ...patch}; Object.assign(typing.film, patch); saveSoon(); if (again) refresh(); else { void engine.setCut(makeCut()); renderTop(); } },
  structure: once(() => { for (const b of STORY_BEATS) newScene(b); appState.selectedSceneId = appState.scenes[0].id; commit(); act.select(appState.selectedSceneId); notify('Listo: ocho escenas. Cámbiales el texto para contar tu historia.'); }),
  addScene: once(actId => { const s = newScene({actId, title: 'Escena nueva'}); commit(); engine.seek((segmentOfScene(engine.cut, s.id)?.start || 0) + 0.8); const i = panel.querySelector(`[data-k="st-${s.id}"]`); i?.focus(); i?.select(); }),
  edit(id, patch, {soft = false} = {}) { patchScene(id, patch); if (soft) { typing.scenes.set(id, {...typing.scenes.get(id), ...patch}); saveSoon(); void engine.setCut(makeCut()); renderTimeline(); } else commit(); syncPatch(id, patch); },
  remove(id) { if (!allowed('delete_scene')) { notify(KID_COPY.blockedAction); return; } if (dub.getSnapshot().sceneId === id) dub.cancelAndRelease(); const r = trashScene(appState, id); if (!r.ok) return; commit(); void purge(r.purged); apiSync.syncDeleteScene({state: appState, sceneId: id, parentalToken: appState.parentalToken || ''}); notify('Escena quitada.', ['Regresar', () => act.restore(id)]); },
  restore(id) { const r = restoreFromTrash(appState, id); if (!r.ok) return; const s = appState.scenes.find(x => x.id === id); commit(); void rehydrate(); void apiSync.syncCreateScene({state: appState, localSceneId: id, payload: {spokenText: s.title, selectedCharIds: s.characterRefs, place: s.place, emotion: s.emotion, shot: s.shot}}); },
  move(a, b) { if (!moveSceneInState(appState, a, b)) return; commit(); act.select(appState.selectedSceneId); apiSync.syncReorderScenes({state: appState}); },
  undo() { if (undoLastMoveInState(appState).ok) { commit(); apiSync.syncReorderScenes({state: appState}); } },
  addCharacter(name) { const c = characterFrom(name, appState.characters); if (!c) { notify('Escribe el nombre del personaje.'); return false; } appState.characters = [...appState.characters, c]; commit(); const i = panel.querySelector('[data-k="cast-new"]'); if (i) { i.value = ''; i.focus(); } return true; },
  editCharacter(id, patch) { appState.characters = appState.characters.map(c => (c.id === id ? {...c, ...patch} : c)); saveSoon(); void engine.setCut(makeCut()); },
  removeCharacter(id) { const old = [appState.characters, appState.scenes]; appState.characters = appState.characters.filter(c => c.id !== id); appState.scenes = appState.scenes.map(s => ({...s, characterRefs: (s.characterRefs || []).filter(x => x !== id)})); commit(); notify('Personaje quitado.', ['Regresar', () => { appState.characters = old[0]; const refs = new Map(old[1].map(s => [s.id, s.characterRefs])); appState.scenes = appState.scenes.map(s => ({...s, characterRefs: refs.get(s.id) || s.characterRefs})); commit(); }]); },
  async addFrame(id, file) { const r = await probeImage(file); if (!r.ok) { notify(PROBLEMS[r.problem]); return; } const key = `dibujo:${id}:${Date.now().toString(36)}`; if (!await saveClipBlobToCache(key, r.blob)) { notify('No queda espacio en este navegador para la imagen.'); return; } patchScene(id, {frameKey: key, frameThumb: r.thumbUrl}); commit(); },
  async dictate(id) { notify(KID_COPY.voiceListening); const t = await dictateLocally(); if (t) act.edit(id, {title: t.slice(0, 160)}); else notify('No te escuché. Inténtalo otra vez.'); },
  addTake: (id, file) => queueTakes([() => [id, file]], 'Video listo.'),
  addMany(files) { const list = files.slice().sort((a, b) => a.name.localeCompare(b.name, 'es', {numeric: true})); const free = appState.scenes.filter(s => !activeTake(s)).map(s => s.id); while (free.length < list.length) free.push(newScene({actId: appState.scenes.at(-1)?.actId || 'act-1', title: `Escena ${appState.scenes.length + 1}`}).id); return queueTakes(list.map((f, i) => () => [free[i], f]), `${list.length} videos listos, en el orden de su nombre.`); },
  star(id, takeId) { patchScene(id, {activeTakeId: takeId}); fitSceneToTake(appState, id, takeId); commit(); apiSync.syncSelectStarTake({state: appState, sceneId: id, takeId}); },
  async copyPackage(id) { const i = appState.scenes.findIndex(s => s.id === id); const s = appState.scenes[i]; const prompt = compilePreviewPrompt({characters: appState.characters, selectedCharIds: s.characterRefs, placeId: s.place?.id, emotionId: s.emotion?.id, shotId: s.shot?.id, spokenText: [s.title, s.dialogue].filter(Boolean).join('. ')}); const pkg = buildClientUniversalPackage({scene: {...s, compiledPrompt: prompt}, previousScene: appState.scenes[i - 1], characters: appState.characters}); try { await navigator.clipboard.writeText(JSON.stringify(pkg, null, 2)); notify('Descripción copiada. Pégala en tu herramienta de video.'); } catch { notify('El navegador no permitió copiar. Vuelve a intentarlo.'); } },
  async trim(id, next) { const r = updateSceneTrimInState(appState, id, next); if (!r.ok) { notify('Hasta ahí llega el video.'); return; } if (!r.changed) return; commit(); const seg = segmentOfScene(engine.cut, id); if (seg) engine.seek(seg.start); syncPatch(id, {trim: r.scene.trim}); void refreshLastFrame(id); },
  trimHere(id, k) { const p = engine.getPlaybackPosition(); const s = act.selected(); if (!p || p.sceneId !== id) return; void act.trim(id, {...s.trim, [k]: Math.round(p.timecodeMs / 10) / 100}); },
  previewJoin(id) { const s = segmentOfScene(engine.cut, id); if (s) void engine.play({from: Math.max(s.start, s.end - 2)}); },
  note(id, text) { if (!text?.trim()) return; const p = engine.getPlaybackPosition(); patchScene(id, {pins: [...(act.selected().pins || []), {id: `pin-${Date.now()}`, kind: 'director_pin', note: text.trim().slice(0, 200), timecodeMs: p?.sceneId === id ? p.timecodeMs : 0, status: 'abierta'}]}); commit(); syncPatch(id, {pins: act.selected().pins}); const i = panel.querySelector(`[data-k="note-${CSS.escape(id)}"]`); if (i) i.value = ''; },
  toggleNote(id, pinId) { patchScene(id, {pins: act.selected().pins.map(p => (p.id === pinId ? {...p, status: p.status === 'resuelta' ? 'abierta' : 'resuelta'} : p))}); commit(); syncPatch(id, {pins: act.selected().pins}); },
  jump(id, ms) { const s = segmentOfScene(engine.cut, id); if (s) engine.seek(s.start + Math.min(s.dur, Math.max(0, ms / 1000 - (s.kind === 'video' ? s.inSec : 0)))); },
  dubStart(id) { if (engine.playing) engine.pause(); engine.audioContext(); const s = segmentOfScene(engine.cut, id); if (s) engine.seek(s.start); const r = dub.start(id); if (r?.code) renderPanel(); }, dubStop: () => dub.stop(),
  voiceToggle(id, dId) { patchScene(id, {dubbingTracks: act.selected().dubbingTracks.map(d => (d.id === dId ? {...d, muted: !d.muted} : d))}); commit(); },
  voiceRemove(id, dId) { const before = act.selected().dubbingTracks; patchScene(id, {dubbingTracks: before.filter(d => d.id !== dId)}); appState.audio.dubbingTracks = appState.audio.dubbingTracks.filter(d => d.id !== dId); commit(); notify('Voz quitada.', ['Regresar', () => { patchScene(id, {dubbingTracks: before}); commit(); }]); },
  sfxAdd(id, sfxId) { const p = engine.getPlaybackPosition(); const atSec = p?.sceneId === id ? Math.round(p.local * 10) / 10 : 0; engine.preview('sfx', sfxId); appState.audio = {...appState.audio, sfxEvents: [...(appState.audio.sfxEvents || []), {id: `sfx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, sceneId: id, sfxId, label: sfxLabel(sfxId), atSec}]}; commit(); },
  sfxRemove(ev) { appState.audio = {...appState.audio, sfxEvents: appState.audio.sfxEvents.filter(e => e !== ev && (!ev.id || e.id !== ev.id))}; commit(); },
  music(id) { if (id === 'own') return; const m = MUSIC.find(x => x.id === id); appState.audio = {...appState.audio, musicTracks: m ? [{id: `mus-${id}`, builtin: id, label: m.label}] : []}; commit(); if (m) engine.preview('music', id); },
  async musicFile(file) { const r = await probeAudio(file, engine.audioContext()); if (!r.ok) { notify(PROBLEMS[r.problem]); return; } const id = `mus-${Date.now().toString(36)}`; const key = `musica:${id}`; if (!await saveClipBlobToCache(key, file)) { notify('No queda espacio en este navegador para la canción.'); return; } audioCache.set(id, r.buffer); appState.audio = {...appState.audio, musicTracks: [{id, label: String(file.name).replace(/\.[^.]+$/, '').slice(0, 40), localAudioCacheKey: key, durationSec: r.durationSec}]}; commit(); },
  sticker(s) { const p = engine.getPlaybackPosition() || (act.selected() ? {sceneId: act.selected().id, timecodeMs: 0} : null); if (!p) return; const sc = appState.scenes.find(x => x.id === p.sceneId); patchScene(p.sceneId, {pins: [...(sc.pins || []), createReactionStickerPin({sticker: s, timecodeMs: p.timecodeMs})]}); commit(); syncPatch(p.sceneId, {pins: appState.scenes.find(x => x.id === p.sceneId).pins}); },
  togglePlay() { if (dub.getSnapshot().isActive || exporting) return; if (engine.playing) engine.pause(); else void engine.play(); },
  step(d) { const p = engine.getPlaybackPosition()?.sceneId || appState.selectedSceneId; const i = appState.scenes.findIndex(s => s.id === p); const s = appState.scenes[Math.max(0, Math.min(appState.scenes.length - 1, i + d))]; if (s) act.select(s.id); },
  watch() { if (dub.getSnapshot().isActive) dub.stop(); if (exporting) return; if (!appState.scenes.length) { notify('Agrega al menos una escena para ver la película.'); return; } saveNow(); theater.show(); },
  exportStart() { if (!allowed('export_public')) { gate.open(act.exportStart); return; } if (exporting) return; exporting = {}; const job = exportFilm(engine); exporting.job = job; renderPanel();
    void job.done.then(r => { exporting = null; refresh(); if (r.ok) { const a = el('a', {href: URL.createObjectURL(r.blob), download: exportFileName(appState.film.title, r.type)}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); notify('Película guardada en tus descargas.'); } else notify({cancelled: 'No se guardó: la grabación se detuvo antes de terminar.', unsupported: 'Este navegador no puede guardar la película. Ábrela en Chrome.'}[r.reason] || 'La grabación falló. Cierra otras pestañas y vuelve a intentar.'); }); },
  exportCancel() { exporting?.job?.cancel(); }
};
function newScene({actId = null, title = 'Escena nueva', placeId, emotionId, shotId}) {
  const prev = appState.scenes.filter(s => s.actId === actId).at(-1) || appState.scenes.at(-1); const g = (k, id, d) => STAMP_CATALOG[k].find(x => x.id === id) || d || STAMP_CATALOG[k][0];
  const payload = {actId, spokenText: title, selectedCharIds: prev?.characterRefs?.length ? [...prev.characterRefs] : appState.characters.slice(0, 2).map(c => c.id), place: g('places', placeId, prev?.place), emotion: g('emotions', emotionId, prev?.emotion), shot: g('shots', shotId)};
  const s = appendSceneToState(appState, payload, null); if (online()) apiSync.syncCreateScene({state: appState, localSceneId: s.id, payload}).then(r => { if (r.ok) { saveNow(); refresh(); } }); return s;
}
async function refreshLastFrame(id) {
  const s = appState.scenes.find(x => x.id === id); const take = activeTake(s); const file = take ? await loadBlobFromCache(take.localVideoCacheKey) : null; if (!file) return;
  await apiSync.runInQueue(async () => { const r = await regenerateTakeLastFrameAfterTrim({scene: s, take, file, trimOutSec: s.trim.outSec, ...config(), expectedRevision: apiSync.getExpectedRevision(appState)}); if (!r.ok) return; applyRegeneratedLastFrameInState(appState, id, take.id, r); if (r.persisted) apiSync.setServerRevision(apiSync.getExpectedRevision(appState) + 1); if (take.frameKey) await saveClipBlobToCache(take.frameKey, await (await fetch(r.lastFrameDataUrl)).blob()); saveSoon(); });
}
const purge = items => deleteFromCache((items || []).flatMap(x => [...x.scene.takes.flatMap(t => [t.localVideoCacheKey, t.frameKey]), ...x.scene.dubbingTracks.map(d => d.localAudioCacheKey), x.scene.frameKey]));

// ---------- pintar ----------
function renderTop() {
  const kid = appState.mode === 'kid';
  topbar.replaceChildren(el('div', {class: 'title'}, [el('strong', {text: appState.film.title || KID_COPY.appTitle}), el('span', {text: `YOD Cine${engine.cut.segments.length ? `, ${formatClock(engine.cut.duration)}` : ''}`})]), el('div', {class: 'row'}, [btn(KID_COPY.watchBtn, act.watch, {kind: 'primary', ic: 'play'}), kid ? btn(KID_COPY.unlockParentBtn, () => gate.open(), {ic: 'lock', class: 'btn adult', 'aria-label': KID_COPY.unlockParentBtn}) : btn('Modo niños', () => { appState.mode = 'kid'; appState.parentalToken = null; appState.parentalExpiresAt = 0; refresh(); })]));
}
function renderTimeline() { timeline.render({cut: engine.cut, selectedSceneId: appState.selectedSceneId, mode: appState.mode}); timeline.setTime(engine.time, false); }
function renderPanel() {
  const a = document.activeElement; const inside = panel.contains(a); const k = inside ? a.dataset?.k : null; const sel = k && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null; const idx = inside && !k ? [...panel.querySelectorAll('button,input')].indexOf(a) : -1; const y = panel.scrollTop; const drafts = [...panel.querySelectorAll('[data-k^="note-"],[data-k="cast-new"]')].map(n => [n.dataset.k, n.value]);
  panel.replaceChildren(renderStage({state: appState, act, cut: engine.cut, dub: dub.getSnapshot(), exporting}));
  for (const [key, v] of drafts) { const n = panel.querySelector(`[data-k="${CSS.escape(key)}"]`); if (n && v && !n.value) { n.value = v; n.dispatchEvent(new Event('input')); } }
  panel.scrollTop = y; const back = k ? panel.querySelector(`[data-k="${CSS.escape(k)}"]`) : idx >= 0 ? panel.querySelectorAll('button,input')[idx] : null; if (back) { back.focus({preventScroll: true}); if (sel && back.setSelectionRange) try { back.setSelectionRange(...sel); } catch {} }
}
function refresh({cut = true} = {}) {
  document.documentElement.dataset.mode = appState.mode; if (cut) void engine.setCut(makeCut()); renderTop(); const info = stageProgress(appState, engine.cut);
  strip.replaceChildren(...STAGES.map((s, i) => el('button', {type: 'button', 'data-stage': s.id, 'aria-current': appState.stage === s.id ? 'step' : 'false', onClick: () => act.stage(s.id)}, [el('span', {class: 'n', text: String(i + 1)}), el('span', {class: 'name', text: appState.mode === 'kid' ? s.kid : s.name}), el('span', {class: 'info', text: info[s.id] || ''})])));
  renderPanel(); renderTimeline(); if (appState.conflictMessage) { notify(appState.conflictMessage); appState.conflictMessage = ''; }
}

// ---------- arranque ----------
async function rehydrate() {
  let changed = false;
  for (const s of appState.scenes) {
    for (const t of s.takes || []) {
      if (!t.playbackUrl && !t.mediaUrl && t.localVideoCacheKey) { const u = await loadClipObjectUrlFromCache(t.localVideoCacheKey); if (u) { t.playbackUrl = u; t.missing = false; } else t.missing = true; changed = true; }
      if (t.lastFrameDataUrl && !t.frameCached) { const key = `cuadro:${t.id}`; try { t.frameCached = await saveClipBlobToCache(key, await (await fetch(t.lastFrameDataUrl)).blob()); t.frameKey = key; changed = true; } catch { t.lastFrameDataUrl = null; changed = true; } }
      if (t.localVideoCacheKey && !t.durationSec && t.playbackUrl) { const b = await loadBlobFromCache(t.localVideoCacheKey); const p = b ? await probeVideo(b) : {ok: false}; if (p.ok) { t.durationSec = p.durationSec; t.thumbUrl = p.thumbUrl; if (t.id === s.activeTakeId && s.trim.outSec > p.durationSec) { s.trim = {inSec: Math.min(s.trim.inSec, p.durationSec / 2), outSec: p.durationSec}; s.durationSec = p.durationSec; } } else t.missing = true; changed = true; }
    }
    for (const d of s.dubbingTracks || []) if (d.audioDataUrl && !d.localAudioCacheKey) { const key = `voz:${d.id}`; try { if (await saveClipBlobToCache(key, await (await fetch(d.audioDataUrl)).blob())) { d.localAudioCacheKey = key; for (const x of appState.audio.dubbingTracks) if (x.id === d.id) x.localAudioCacheKey = key; changed = true; } } catch {} }
  }
  if (changed) { saveNow(); refresh(); }
}
globalThis.addEventListener('pagehide', () => { if (saveTimer) saveNow(); dub.cancelAndRelease(); engine.release(); });
globalThis.addEventListener('pageshow', e => { if (e.persisted) engine.restore(); });
globalThis.addEventListener('resize', () => renderTimeline());
document.addEventListener('keydown', e => { if (e.defaultPrevented || theater.isOpen || !document.querySelector('.modal[hidden]') || /INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) return; if (e.key === ' ') { e.preventDefault(); act.togglePlay(); } });
document.body.append(gate.element, theater.element);
refresh(); if (appState.selectedSceneId) { const s = segmentOfScene(engine.cut, appState.selectedSceneId); if (s) engine.seek(s.start + Math.min(0.8, s.dur / 2)); }
void navigator.storage?.persist?.().catch?.(() => {});
void (async () => { if (online()) { const r = await apiSync.loadProjectFromServer(appState); if (r.ok) { if (!appState.scenes.some(s => s.id === appState.selectedSceneId)) appState.selectedSceneId = appState.scenes[0]?.id || null; refresh(); } } await rehydrate(); })();
