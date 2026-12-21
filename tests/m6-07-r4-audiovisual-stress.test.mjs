import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_ACTIVE_DECODERS,
  createDoubleBufferState,
  resolveSceneVideoSrc,
  syncDoubleBufferVideoSlots
} from '../estudio/components/sequence-player.mjs';
import {resolveSceneDubbingSrc} from '../estudio/components/premiere-theater.mjs';
import {createDubbingSessionController, uploadDubbingAudio} from '../estudio/components/dubbing-booth.mjs';
import {createReactionStickerPin} from '../estudio/components/timecode-pins.mjs';
import {computeFileContentFingerprint, formatTakeSyncStatus, resolveUploadAttemptKey, uploadClipResumable} from '../estudio/components/take-studio.mjs';
import {createEstudioApiSync} from '../estudio/lib/estudio-api-sync.mjs';
import {
  appendSceneToState,
  attachDubbingTrackToState,
  createInitialEstudioState,
  deleteSceneFromState,
  loadEstudioStateSnapshot,
  saveEstudioStateSnapshot
} from '../estudio/lib/estudio-state.mjs';

const ROOT = path.resolve('.');

function makeMockVideoEl() {
  return {
    src: '',
    hidden: true,
    paused: true,
    loadCalls: 0,
    pause() { this.paused = true; },
    load() { this.loadCalls += 1; },
    getAttribute(name) { return name === 'src' ? this.src : null; },
    removeAttribute(name) { if (name === 'src') this.src = ''; }
  };
}

test('M6-07 (R4): double-buffer asigna src real, libera slots previos en 50 clips y mantiene memoria < 30 MB', () => {
  const before = process.memoryUsage().heapUsed;
  const scenes = Array.from({length: 50}, (_, i) => ({
    id: `sc-${String(i + 1).padStart(3, '0')}`,
    order: i + 1,
    activeTakeId: `tk-${i + 1}`,
    takes: [{id: `tk-${i + 1}`, number: 1, playbackUrl: `https://media.example/clip-${i + 1}.mp4`}]
  }));
  const buf = createDoubleBufferState(scenes);
  const vCur = makeMockVideoEl();
  const vNext = makeMockVideoEl();

  for (let i = 0; i < scenes.length; i++) {
    const sync = syncDoubleBufferVideoSlots({
      currentScene: buf.getCurrent(),
      nextScene: buf.getNext(),
      currentVideoEl: vCur,
      nextVideoEl: vNext
    });
    assert.equal(sync.currentSrc, `https://media.example/clip-${i + 1}.mp4`);
    assert.equal(vCur.src, sync.currentSrc);
    assert.equal(vCur.hidden, false);
    if (i < scenes.length - 1) {
      assert.equal(vNext.src, `https://media.example/clip-${i + 2}.mp4`);
    } else {
      assert.equal(vNext.src, '');
      assert.equal(vNext.hidden, true);
    }
    assert.ok(buf.getActiveSlots().length <= MAX_ACTIVE_DECODERS);
    buf.stepNext();
  }
  assert.equal(buf.getMaxObservedDecoders(), 2);
  assert.equal(resolveSceneVideoSrc(scenes[0]), 'https://media.example/clip-1.mp4');
  const deltaMb = (process.memoryUsage().heapUsed - before) / (1024 * 1024);
  assert.ok(deltaMb < 30, `Delta heap excesivo: ${deltaMb.toFixed(2)} MB`);
});

test('M6-07 (R4): doblaje persistente, stickers en timecode real y persistencia al recargar (100 escenas)', async () => {
  const st = createInitialEstudioState();
  for (let i = 0; i < 100; i++) appendSceneToState(st, {spokenText: `E${i + 1}`});
  deleteSceneFromState(st, 'sc-002');
  const sc = st.scenes[0];

  // Doblaje real NO se descarta
  const attached = attachDubbingTrackToState(st, sc.id, {
    label: 'Voz Leo',
    mimeType: 'audio/webm',
    audioDataUrl: 'data:audio/webm;base64,QkFTRTY0',
    mediaUrl: '/estudio/media/audio?projectId=p1&file=E001-dub-01.webm'
  });
  assert.equal(attached.ok, true);
  assert.equal(resolveSceneDubbingSrc(st.scenes[0]), 'data:audio/webm;base64,QkFTRTY0');

  let sentBody = null;
  const up = await uploadDubbingAudio({
    projectId: 'p1',
    sceneId: sc.id,
    expectedRevision: 5,
    audioDataUrl: 'data:audio/webm;base64,QkFTRTY0',
    apiBase: 'https://api.example',
    authToken: 'tok',
    fetchImpl: async (_url, init) => {
      sentBody = JSON.parse(init.body);
      return {ok: true, status: 201, json: async () => ({ok: true, revision: 6, track: {mediaUrl: '/estudio/media/audio?projectId=p1&file=E001-dub-01.webm'}})};
    }
  });
  assert.equal(up.persisted, true);
  assert.equal(sentBody.expectedRevision, 5);

  // Sticker captura timecode real (4250 ms, jamás 0 fijo)
  const sticker = createReactionStickerPin({sticker: '🔥', timecodeMs: 4250});
  assert.equal(sticker.timecodeMs, 4250);
  st.scenes[0].pins = [sticker];

  // Recarga de página conserva 99 escenas, nextSceneSeq=101, pines y doblaje, arrancando seguro en mode:'kid'
  const mem = new Map();
  const mockStorage = {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)};
  st.mode = 'director';
  assert.equal(saveEstudioStateSnapshot(st, mockStorage), true);
  const restored = loadEstudioStateSnapshot(mockStorage);
  assert.equal(restored.mode, 'kid');
  assert.equal(restored.scenes.length, 99);
  assert.equal(restored.nextSceneSeq, 101);
  assert.equal(restored.scenes[0].pins[0].timecodeMs, 4250);
  assert.equal(restored.audio.dubbingTracks.length, 1);
  const nextCreated = appendSceneToState(restored, {spokenText: 'Post-recarga'});
  assert.equal(nextCreated.id, 'sc-101');
});

test('M6-07 (R4+R5): cero jerga técnica en Modo Niño, sync FIFO sin 404/409, mic controller persistente y cero innerHTML', async () => {
  const playerSrc = fs.readFileSync(path.join(ROOT, 'estudio/components/sequence-player.mjs'), 'utf8');
  assert.equal(/Slot actual \+ precarga/i.test(playerSrc), false, 'Persiste jerga infantil en sequence-player.mjs');
  const appSrc = fs.readFileSync(path.join(ROOT, 'estudio/app.mjs'), 'utf8');
  assert.match(appSrc, /attachDubbingTrackToState/);
  assert.match(appSrc, /saveEstudioStateSnapshot/);
  assert.match(appSrc, /getPlaybackPosition/);
  assert.match(appSrc, /createDubbingSessionController/);
  assert.match(appSrc, /createEstudioApiSync/);

  // R5 (M6-07): Cero menciones técnicas ("Drive", "sincronizado", "0%", "100%") en Modo Niño
  for (const status of ['resuming', 'starting', 'progress', 'uploaded_to_drive', 'badge_uploaded', 'offline_pending_upload', 'badge_local', 'stale', 'error']) {
    const txt = formatTakeSyncStatus({mode: 'kid', status, percent: 50});
    assert.equal(/\b(drive|sincronizad[oa]|local\s+0%|100%|desactualizado)\b/i.test(txt), false, `Jerga en kid (${status}): ${txt}`);
  }

  // R5 (M6-05): resolveSceneVideoSrc soporta mediaUrl persistente tras recarga
  assert.equal(resolveSceneVideoSrc({id: 'sc-1', activeTakeId: 't1', takes: [{id: 't1', mediaUrl: '/estudio/media/video?projectId=p1&file=E001-t01.mp4'}]}), '/estudio/media/video?projectId=p1&file=E001-t01.mp4');

  // R5 (M6-05): controlador de doblaje sobrevive re-render y detiene 100% de tracks
  let tracksStopped = 0;
  class FakeMR {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({data: {size: 100}}); this.onstop?.(); }
  }
  const dubCtrl = createDubbingSessionController({
    mediaDevices: {getUserMedia: async () => ({getTracks: () => [{stop() { tracksStopped += 1; }}]})},
    MediaRecorderImpl: FakeMR,
    countdownStepMs: 0
  });
  await dubCtrl.start('sc-001');
  assert.equal(dubCtrl.getSnapshot().phase, 'recording');
  assert.equal(dubCtrl.stop(), true);
  assert.equal(tracksStopped, 1);
  assert.equal(dubCtrl.getSnapshot().phase, 'idle');

  // R5 (M6-04): cola FIFO serializada sin 404 ni 409
  let serverRev = 1;
  const serverScenes = new Set();
  const seenStatuses = [];
  const sync = createEstudioApiSync({
    getConfig: () => ({apiBase: 'https://api.example', projectId: 'p1', authToken: 'tok'}),
    fetchImpl: async (url, init) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      if (body.expectedRevision !== undefined && body.expectedRevision !== serverRev) {
        seenStatuses.push(409);
        return {ok: false, status: 409, json: async () => ({ok: false, code: 'revision_conflict'})};
      }
      if (url.endsWith('/estudio/scene-from-stamps')) {
        serverScenes.add(body.clientSceneId);
        serverRev += 1;
        seenStatuses.push(201);
        return {ok: true, status: 201, json: async () => ({ok: true, revision: serverRev, scene: {id: body.clientSceneId, order: 1}})};
      }
      if (!serverScenes.has(body.sceneId)) {
        seenStatuses.push(404);
        return {ok: false, status: 404, json: async () => ({ok: false, code: 'scene_not_found'})};
      }
      serverRev += 1;
      seenStatuses.push(200);
      return {ok: true, status: 200, json: async () => ({ok: true, revision: serverRev, scene: {id: body.sceneId, trimRevision: 2}, take: {id: 'tk-1', number: 1, mediaUrl: '/estudio/media/video?projectId=p1&file=E001-t01.mp4'}})};
    }
  });
  const localState = createInitialEstudioState();
  const s1 = appendSceneToState(localState, {spokenText: 'Escena 1'});
  localState.revision = 99; // Simula bump local optimista — la cola usa serverRevision sin 409
  sync.setServerRevision(1);
  await Promise.all([
    sync.syncCreateScene({state: localState, localSceneId: s1.id, payload: {spokenText: 'Escena 1'}}),
    sync.syncAppendTake({state: localState, sceneId: s1.id, localTakeId: 'local-t1', takeData: {mimeType: 'video/mp4'}}),
    sync.syncPatchScene({state: localState, sceneId: s1.id, patch: {trim: {inSec: 0, outSec: 6}}})
  ]);
  assert.deepEqual(seenStatuses, [201, 200, 200]);

  // R6 (M6-03): syncDeleteScene envía POST /estudio/scene/delete con X-YOD-Parental-Token
  let deletedHeaders = null;
  let deletedBody = null;
  const delSync = createEstudioApiSync({
    getConfig: () => ({apiBase: 'https://api.example', projectId: 'p1', authToken: 'tok'}),
    fetchImpl: async (url, init) => {
      assert.match(url, /\/estudio\/scene\/delete$/);
      deletedHeaders = init.headers;
      deletedBody = JSON.parse(init.body);
      return {ok: true, status: 200, json: async () => ({ok: true, revision: 5})};
    }
  });
  delSync.setServerRevision(4);
  const delRes = await delSync.syncDeleteScene({state: localState, sceneId: s1.id, parentalToken: 'parent-hmac'});
  assert.equal(delRes.ok, true);
  assert.equal(deletedHeaders['X-YOD-Parental-Token'], 'parent-hmac');
  assert.equal(deletedBody.expectedRevision, 4);

  // R6 (M6-05): cancelar mientras getUserMedia está pendiente detiene inmediatamente pistas tardías
  let resolveLateStream;
  let lateTracksStopped = 0;
  const lateCtrl = createDubbingSessionController({
    mediaDevices: {
      getUserMedia: () => new Promise(resolve => { resolveLateStream = resolve; })
    },
    MediaRecorderImpl: FakeMR,
    countdownStepMs: 0
  });
  const startPromise = lateCtrl.start('sc-001');
  lateCtrl.cancelAndRelease();
  resolveLateStream({getTracks: () => [{stop() { lateTracksStopped += 1; }}]});
  const lateOutcome = await startPromise;
  assert.equal(lateOutcome.ok, false);
  assert.equal(lateOutcome.code, 'cancelled_before_start');
  assert.equal(lateTracksStopped, 1);
  assert.equal(lateCtrl.getSnapshot().phase, 'idle');

  // R7 (M6-03): deleteSceneFromState limpia doblaje/SFX y apiSync reconcilia 409
  const stDel = createInitialEstudioState();
  appendSceneToState(stDel, {spokenText: 'A'});
  attachDubbingTrackToState(stDel, 'sc-001', {label: 'Voz A', mimeType: 'audio/webm'});
  stDel.audio.sfxEvents.push({sceneId: 'sc-001', sfxId: 'boing', label: 'Boing'});
  deleteSceneFromState(stDel, 'sc-001');
  assert.equal(stDel.audio.dubbingTracks.length, 0);
  assert.equal(stDel.audio.sfxEvents.length, 0);

  let conflictCalled = 0;
  let patchAttempt = 0;
  const conflictSync = createEstudioApiSync({
    getConfig: () => ({apiBase: 'https://api.example', projectId: 'p1', authToken: 'tok'}),
    onConflict: () => { conflictCalled += 1; },
    fetchImpl: async (url, init) => {
      if (url.includes('/estudio/project?id=')) {
        return {ok: true, status: 200, json: async () => ({ok: true, project: {id: 'p1', revision: 7, scenes: [{id: 'sc-001', order: 1, pins: []}], audio: {musicTracks: [], dubbingTracks: [], sfxEvents: []}}})};
      }
      patchAttempt += 1;
      if (patchAttempt === 1) return {ok: false, status: 409, json: async () => ({ok: false, code: 'revision_conflict'})};
      assert.equal(JSON.parse(init.body).expectedRevision, 7);
      return {ok: true, status: 200, json: async () => ({ok: true, revision: 8, scene: {id: 'sc-001'}})};
    }
  });
  const cState = createInitialEstudioState({scenes: [{id: 'sc-001', order: 1, pins: []}]});
  conflictSync.setServerRevision(2);
  const firstTry = await conflictSync.syncPatchScene({state: cState, sceneId: 'sc-001', patch: {status: 'tomada'}});
  assert.equal(firstTry.status, 409);
  assert.equal(conflictCalled, 1);
  assert.match(cState.conflictMessage, /Actualizamos/);
  const secondTry = await conflictSync.syncPatchScene({state: cState, sceneId: 'sc-001', patch: {status: 'tomada'}});
  assert.equal(secondTry.ok, true);
  assert.equal(cState.revision, 8);

  // R7 (M6-04): tras fallo en chunk 2, resolveUploadAttemptKey reutiliza el MISMO idempotencyKey
  const storeMap = new Map();
  const memStore = {getItem: k => storeMap.get(k) || null, setItem: (k, v) => storeMap.set(k, v)};
  const bigFile = {name: 'big.mp4', type: 'video/mp4', size: 18 * 1024 * 1024, slice: (a, b) => ({a, b})};
  const baseKey = 'p1:sc-001:big.mp4:18874368';
  const k1 = resolveUploadAttemptKey({baseKey, takesCount: 0, storage: memStore});
  assert.equal(k1.resuming, false);
  const seenKeys = [];
  let failChunk1Once = true;
  const retryFetch = async (url, init = {}) => {
    if (url.endsWith('/upload-descriptor')) {
      const b = JSON.parse(init.body);
      seenKeys.push(b.idempotencyKey);
      return {ok: true, status: 200, json: async () => ({ok: true, descriptor: {uploadId: 'u1', uploadUrl: 'https://d.ex/u1', storedFileName: 'sc-001-t01.mp4', chunkSizeBytes: 8 * 1024 * 1024, totalChunks: 3, completedChunks: failChunk1Once ? [] : [0], uploadedBytes: failChunk1Once ? 0 : 8 * 1024 * 1024}})};
    }
    if (url.startsWith('https://d.ex/')) {
      const range = init.headers?.['Content-Range'] || '';
      if (range.startsWith('bytes 8388608-') && failChunk1Once) { failChunk1Once = false; return {ok: false, status: 503}; }
      return {ok: true, status: range.startsWith('bytes 16777216-') ? 200 : 308, json: async () => ({id: 'drv-ok'})};
    }
    return {ok: true, status: 200, json: async () => ({ok: true})};
  };
  const failRes = await uploadClipResumable({file: bigFile, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: k1.attemptKey, fetchImpl: retryFetch, storage: memStore});
  assert.equal(failRes.complete, false);
  const k2 = resolveUploadAttemptKey({baseKey, takesCount: 0, storage: memStore});
  assert.equal(k2.resuming, true);
  assert.equal(k2.attemptKey, k1.attemptKey);
  const okRes = await uploadClipResumable({file: bigFile, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: k2.attemptKey, fetchImpl: retryFetch, storage: memStore});
  assert.equal(okRes.complete, true);
  assert.equal(seenKeys[0], seenKeys[1]);
  const k3 = resolveUploadAttemptKey({baseKey, takesCount: 1, storage: memStore});
  assert.equal(k3.resuming, false);
  assert.notEqual(k3.attemptKey, k1.attemptKey);

  // R8 (M6-04): dos MP4 reales de 18 MiB con mismo nombre, mismo tamaño y mismo bloque 0 NO se mezclan
  const size18 = 18 * 1024 * 1024;
  const chunk0Shared = new Uint8Array(8 * 1024 * 1024).fill(0x41);
  const fileABytesTail = new Uint8Array(10 * 1024 * 1024).fill(0x43);
  const fileBBytesTail = new Uint8Array(10 * 1024 * 1024).fill(0x42);
  const makeMp4Blob = (name, head, tail) => {
    const b = new Blob([head, tail], {type: 'video/mp4'});
    Object.defineProperty(b, 'name', {value: name});
    return b;
  };
  const fileA = makeMp4Blob('mismo.mp4', chunk0Shared, fileABytesTail);
  const fileACopy = makeMp4Blob('mismo.mp4', chunk0Shared, fileABytesTail);
  const fileB = makeMp4Blob('mismo.mp4', chunk0Shared, fileBBytesTail);
  const fpA = await computeFileContentFingerprint(fileA);
  const fpACopy = await computeFileContentFingerprint(fileACopy);
  const fpB = await computeFileContentFingerprint(fileB);
  assert.ok(fpA && fpB);
  assert.equal(fpA, fpACopy);
  assert.notEqual(fpA, fpB);

  const r8StoreMap = new Map();
  const r8Store = {getItem: k => r8StoreMap.get(k) || null, setItem: (k, v) => r8StoreMap.set(k, v)};
  const r8Sessions = new Map();
  let nextUpl = 1;
  let failAOnce = true;
  const r8BaseKey = `p1:sc-001:mismo.mp4:${size18}`;
  const r8Fetch = async (url, init = {}) => {
    if (url.endsWith('/upload-descriptor')) {
      const b = JSON.parse(init.body);
      let sess = r8Sessions.get(b.idempotencyKey);
      if (!sess) {
        sess = {
          uploadId: `upl-${nextUpl++}`,
          completedChunks: new Set(),
          bytes: new Uint8Array(size18),
          putRanges: []
        };
        r8Sessions.set(b.idempotencyKey, sess);
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          descriptor: {
            uploadId: sess.uploadId,
            uploadUrl: `https://d.ex/${sess.uploadId}`,
            storedFileName: 'sc-001-t01.mp4',
            chunkSizeBytes: 8 * 1024 * 1024,
            totalChunks: 3,
            completedChunks: [...sess.completedChunks].sort((a, b) => a - b),
            uploadedBytes: sess.completedChunks.size * 8 * 1024 * 1024
          }
        })
      };
    }
    if (url.startsWith('https://d.ex/upl-')) {
      const id = url.split('/').pop();
      const sess = [...r8Sessions.values()].find(s => s.uploadId === id);
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(init.headers?.['Content-Range'] || '');
      const start = Number(m[1]);
      if (start === 8 * 1024 * 1024 && failAOnce) {
        failAOnce = false;
        return {ok: false, status: 503};
      }
      const chunkBuf = new Uint8Array(await init.body.arrayBuffer());
      sess.bytes.set(chunkBuf, start);
      sess.putRanges.push(init.headers['Content-Range']);
      const isLast = start === 16 * 1024 * 1024;
      return {ok: true, status: isLast ? 200 : 308, json: async () => ({id: `drv-${id}`})};
    }
    if (url.endsWith('/chunk-progress')) {
      const b = JSON.parse(init.body);
      const sess = [...r8Sessions.values()].find(s => s.uploadId === b.uploadId);
      sess.completedChunks.add(b.chunkIndex);
      return {ok: true, status: 200, json: async () => ({ok: true})};
    }
    return {ok: false, status: 404};
  };

  // 1) fileA sube chunk 0 y falla en chunk 1
  const raKey = resolveUploadAttemptKey({baseKey: r8BaseKey, takesCount: 0, contentFingerprint: fpA, storage: r8Store});
  const ra1 = await uploadClipResumable({file: fileA, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: raKey.attemptKey, fetchImpl: r8Fetch, storage: r8Store});
  assert.equal(ra1.complete, false);
  assert.equal(ra1.failedChunk, 1);

  // 2) fileB (mismo nombre, mismo tamaño y mismo bloque 0) inicia sesión nueva y NO mezcla bytes
  const rbKey = resolveUploadAttemptKey({baseKey: r8BaseKey, takesCount: 0, contentFingerprint: fpB, storage: r8Store});
  assert.equal(rbKey.resuming, false);
  assert.notEqual(rbKey.attemptKey, raKey.attemptKey);
  const rb1 = await uploadClipResumable({file: fileB, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: rbKey.attemptKey, fetchImpl: r8Fetch, storage: r8Store});
  assert.equal(rb1.complete, true);
  assert.notEqual(rb1.uploadId, ra1.uploadId);
  const sessB = r8Sessions.get(rbKey.attemptKey);
  assert.equal(sessB.putRanges.length, 3);
  assert.equal(sessB.bytes[0], 0x41);
  assert.equal(sessB.bytes[8 * 1024 * 1024], 0x42);
  assert.equal(sessB.bytes[size18 - 1], 0x42);

  // 3) Llamada directa con attemptKey viejo de fileA + fileB también rota fail-closed;
  //    reintentar fileACopy con su propia huella SÍ reanuda en chunk 1 sin reenviar chunk 0.
  const directStore = {getItem: k => directMap.get(k) || null, setItem: (k, v) => directMap.set(k, v)};
  const directMap = new Map();
  failAOnce = true;
  const daKey = resolveUploadAttemptKey({baseKey: r8BaseKey, takesCount: 0, contentFingerprint: fpA, storage: directStore});
  const da1 = await uploadClipResumable({file: fileA, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: daKey.attemptKey, fetchImpl: r8Fetch, storage: directStore});
  assert.equal(da1.complete, false);
  const daResume = await uploadClipResumable({file: fileACopy, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: daKey.attemptKey, fetchImpl: r8Fetch, storage: directStore});
  assert.equal(daResume.complete, true);
  assert.equal(daResume.uploadId, r8Sessions.get(daKey.attemptKey).uploadId);
  assert.equal(r8Sessions.get(daKey.attemptKey).putRanges.length, 3); // chunk 0 una sola vez + chunks 1 y 2 en resume
  assert.equal(r8Sessions.get(daKey.attemptKey).bytes[8 * 1024 * 1024], 0x43);

  failAOnce = true;
  const da2Key = resolveUploadAttemptKey({baseKey: r8BaseKey, takesCount: 1, contentFingerprint: fpA, storage: directStore});
  const da2 = await uploadClipResumable({file: fileA, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: da2Key.attemptKey, fetchImpl: r8Fetch, storage: directStore});
  assert.equal(da2.complete, false);
  // Pasar a propósito el attemptKey viejo de fileA junto con fileB -> fail-closed rota sesión nueva
  const dbForced = await uploadClipResumable({file: fileB, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: da2Key.attemptKey, fetchImpl: r8Fetch, storage: directStore});
  assert.equal(dbForced.complete, true);
  assert.notEqual(dbForced.uploadKey, da2Key.attemptKey);
  const forcedSess = r8Sessions.get(dbForced.uploadKey);
  assert.equal(forcedSess.putRanges.length, 3);
  assert.equal(forcedSess.bytes[8 * 1024 * 1024], 0x42);

  // R9 (M6-04): incluso con sessionStorage borrado/vacío o sustituido por otro registro,
  // idempotencyKey queda vinculado a la huella de contenido (:fp=...) y jamás mezcla bytes.
  const emptyStore = {getItem: () => null, setItem: () => {}};
  failAOnce = true;
  const eA = await uploadClipResumable({file: fileA, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: 'shared-attempt-key', fetchImpl: r8Fetch, storage: emptyStore});
  assert.equal(eA.complete, false);
  const eB = await uploadClipResumable({file: fileB, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: 'shared-attempt-key', fetchImpl: r8Fetch, storage: emptyStore});
  assert.equal(eB.complete, true);
  assert.notEqual(eB.uploadKey, eA.uploadKey);
  assert.notEqual(eB.uploadId, eA.uploadId);
  const eBSess = r8Sessions.get(eB.uploadKey);
  assert.equal(eBSess.putRanges.length, 3);
  assert.equal(eBSess.bytes[8 * 1024 * 1024], 0x42);
  const eAResume = await uploadClipResumable({file: fileACopy, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: 'shared-attempt-key', fetchImpl: r8Fetch, storage: emptyStore});
  assert.equal(eAResume.complete, true);
  assert.equal(eAResume.uploadKey, eA.uploadKey);
  const eASess = r8Sessions.get(eA.uploadKey);
  assert.equal(eASess.putRanges.length, 3);
  assert.equal(eASess.bytes[8 * 1024 * 1024], 0x43);

  const replacedMap = new Map([['yod_cine_upload_progress_v1', JSON.stringify({[r8BaseKey]: {attemptKey: 'otro-intento', contentFingerprint: `sha256-tree:${'0'.repeat(64)}`, complete: false}})]]);
  const replacedStore = {getItem: k => replacedMap.get(k) || null, setItem: (k, v) => replacedMap.set(k, v)};
  const repB = await uploadClipResumable({file: fileB, projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.ex', authToken: 't', uploadAttemptId: raKey.attemptKey, fetchImpl: r8Fetch, storage: replacedStore});
  assert.equal(repB.complete, true);
  assert.notEqual(repB.uploadKey, raKey.attemptKey);
  assert.notEqual(repB.uploadId, ra1.uploadId);
  assert.equal(r8Sessions.get(repB.uploadKey).bytes[8 * 1024 * 1024], 0x42);

  const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
  for (const file of walk(path.join(ROOT, 'estudio'))) {
    if (!/\.(mjs|js|html)$/.test(file)) continue;
    assert.equal(/\.innerHTML\s*=/.test(fs.readFileSync(file, 'utf8')), false, `innerHTML en ${file}`);
  }
});
