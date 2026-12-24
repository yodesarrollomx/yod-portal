import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  KID_COPY,
  assertNoTrademarksClient,
  sanitizeMediaUrl,
  sanitizePromptText
} from '../estudio/lib/estudio-client-core.mjs';
import {
  ESTUDIO_STATE_STORAGE_KEY,
  appendSceneToState,
  attachDubbingTrackToState,
  createInitialEstudioState,
  deleteSceneFromState,
  loadEstudioStateSnapshot,
  moveSceneInState,
  saveEstudioStateSnapshot
} from '../estudio/lib/estudio-state.mjs';
import {createEstudioApiSync, hydrateServerScenes} from '../estudio/lib/estudio-api-sync.mjs';
import {deleteClipFromCache} from '../estudio/lib/estudio-media-cache.mjs';
import {resolveSceneVideoSrc} from '../estudio/components/sequence-player.mjs';
import {resolveSceneDubbingSrc} from '../estudio/components/premiere-theater.mjs';
import {createDubbingSessionController, playSfxTone} from '../estudio/components/dubbing-booth.mjs';
import {
  computeFrameCaptureTime,
  uploadClipResumable,
  validateClientClipFile
} from '../estudio/components/take-studio.mjs';

const ROOT = path.resolve('.');

test('Ataques #5 y #6 (Portal): sanitizeMediaUrl bloquea XSS/esquemas inseguros, resuelve apiBase y anti-marcas tiene paridad total', () => {
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('vbscript:msgbox(1)'), '');
  assert.equal(sanitizeMediaUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeMediaUrl('file:///etc/passwd'), '');
  assert.equal(sanitizeMediaUrl('http://evil.example/a.mp4'), '');
  assert.equal(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo=', {allowDataImage: false}), '');
  assert.equal(sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo=', {allowDataImage: true}), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeMediaUrl('data:audio/webm;base64,QkFTRTY0', {allowDataAudio: true}), 'data:audio/webm;base64,QkFTRTY0');
  assert.equal(sanitizeMediaUrl('/estudio/media/video?projectId=p1&takeId=t1', {apiBase: 'https://yod-cloud.onrender.com/'}), 'https://yod-cloud.onrender.com/estudio/media/video?projectId=p1&takeId=t1');
  assert.equal(sanitizeMediaUrl('/estudio/media/video?projectId=p1', {apiBase: 'http://127.0.0.1:8787'}), 'http://127.0.0.1:8787/estudio/media/video?projectId=p1');
  assert.equal(sanitizeMediaUrl('blob:https://yod-portal.pages.dev/1234-5678'), 'blob:https://yod-portal.pages.dev/1234-5678');

  assert.equal(resolveSceneVideoSrc({takes: [{id: 't1', mediaUrl: 'javascript:alert(1)'}], activeTakeId: 't1'}), '');
  assert.equal(
    resolveSceneVideoSrc({takes: [{id: 't1', mediaUrl: '/estudio/media/video?projectId=p1&takeId=t1'}], activeTakeId: 't1'}, 'https://cloud.example'),
    'https://cloud.example/estudio/media/video?projectId=p1&takeId=t1'
  );
  assert.equal(
    resolveSceneDubbingSrc({dubbingTracks: [{mediaUrl: '/estudio/media/audio?projectId=p1&file=sc-001-dub-01.webm'}]}, 'https://cloud.example'),
    'https://cloud.example/estudio/media/audio?projectId=p1&file=sc-001-dub-01.webm'
  );

  for (const sample of ['Mário', 'Píxar3D', 'M\u200Bario', 'Super-Mario', 'Dísney+', 'Spider-Man', 'Pokémon', 'Bluey', 'Minecraft', 'Roblox', 'Paw Patrol', 'Bob Esponja']) {
    const clean = sanitizePromptText(sample);
    assert.equal(assertNoTrademarksClient(clean).ok, true, `Fallo sanitizando "${sample}" -> "${clean}"`);
    assert.equal(assertNoTrademarksClient(sample).ok, false, `Fallo detectando "${sample}"`);
  }
  assert.equal(assertNoTrademarksClient('Me encantó el agua de coco').ok, true);
  assert.equal(/\b(edl|timecode|render|prompt|api|json|ffmpeg|webhook|hash|token)\b/i.test(KID_COPY.parentalLocked), false);
});

test('Ataques #10-#13 y #17: hidratación 409/reload conserva íconos y caché, QuotaExceeded compacta, snapshot corrupto no rompe y delete limpia undo/page', async () => {
  // #11: hydrateServerScenes conserva place/emotion/charNames y localVideoCacheKey
  const hydrated = hydrateServerScenes(
    [{
      id: 'sc-001',
      order: 1,
      title: 'Bosque',
      characterRefs: ['ch-mia'],
      stamps: {placeId: 'bosque', emotionId: 'heroe', shotId: 'magia'},
      takes: [{id: 'tk-1', number: 1, mediaUrl: '/estudio/media/video?projectId=p1&takeId=tk-1'}],
      dubbingTracks: [{id: 'dub-1', sceneId: 'sc-001', label: 'Mía', mediaUrl: '/estudio/media/audio?projectId=p1&file=a.webm'}]
    }],
    [{
      id: 'sc-001',
      takes: [{id: 'tk-1', localVideoCacheKey: 'sc-001:tk-1', playbackUrl: 'blob:http://127.0.0.1/abc'}],
      dubbingTracks: []
    }],
    [{id: 'ch-mia', name: 'Mía', avatarIcon: '🌟'}]
  );
  assert.equal(hydrated[0].place.id, 'bosque');
  assert.equal(hydrated[0].emotion.id, 'heroe');
  assert.deepEqual(hydrated[0].charNames, ['🌟 Mía']);
  assert.equal(hydrated[0].takes[0].localVideoCacheKey, 'sc-001:tk-1');
  assert.equal(hydrated[0].takes[0].playbackUrl, 'blob:http://127.0.0.1/abc');

  // #12: QuotaExceededError -> compacta sin data URLs inline y sí guarda escenas
  const st = createInitialEstudioState();
  appendSceneToState(st, {spokenText: 'Con audio pesado'});
  st.scenes[0].takes = [{id: 'tk-1', number: 1, lastFrameDataUrl: 'data:image/png;base64,' + 'A'.repeat(2000), lastFrameMediaUrl: '/estudio/media/frame?projectId=p1&file=f.png'}];
  attachDubbingTrackToState(st, 'sc-001', {label: 'Voz', audioDataUrl: 'data:audio/webm;base64,' + 'B'.repeat(2000)});
  let stored = null;
  let attempts = 0;
  const quotaStorage = {
    getItem: () => stored,
    setItem: (_k, v) => {
      attempts += 1;
      if (v.length > 3000) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      stored = v;
    }
  };
  assert.equal(saveEstudioStateSnapshot(st, quotaStorage), true);
  assert.equal(attempts, 2);
  const restoredCompact = loadEstudioStateSnapshot(quotaStorage);
  assert.equal(restoredCompact.scenes.length, 1);
  assert.equal(restoredCompact.scenes[0].takes[0].lastFrameMediaUrl, '/estudio/media/frame?projectId=p1&file=f.png');
  assert.equal(restoredCompact.scenes[0].dubbingTracks[0].audioDataUrl, undefined);

  // #13: localStorage corrupto/envenenado no rompe loadEstudioStateSnapshot
  const poisonStorage = {
    getItem: k => k === ESTUDIO_STATE_STORAGE_KEY
      ? JSON.stringify({
        schema: 'yod-cine-client-state/v2',
        characters: [null, {bad: true}],
        scenes: [null, 'roto', {}, {id: 'sc-005', durationSec: 10, trim: {inSec: 0, outSec: 99}, takes: [null], pins: [null]}],
        filters: null,
        audio: null,
        nextSceneSeq: 1
      })
      : null
  };
  const safeLoaded = loadEstudioStateSnapshot(poisonStorage);
  assert.ok(safeLoaded);
  assert.equal(safeLoaded.characters.length, 2);
  assert.equal(safeLoaded.scenes.length, 1);
  assert.equal(safeLoaded.scenes[0].id, 'sc-005');
  assert.equal(safeLoaded.scenes[0].trim.outSec, 10);
  assert.equal(safeLoaded.scenes[0].takes.length, 0);
  assert.equal(safeLoaded.nextSceneSeq, 6);
  assert.equal(safeLoaded.filters.actId, 'all');

  // #17: deleteSceneFromState limpia undoStack, re-selecciona vecina y ajusta page
  const stPage = createInitialEstudioState();
  for (let i = 0; i < 21; i++) appendSceneToState(stPage, {spokenText: `E${i + 1}`});
  moveSceneInState(stPage, 20, 19);
  stPage.page = 1;
  stPage.selectedSceneId = 'sc-021';
  deleteSceneFromState(stPage, 'sc-021');
  assert.equal(stPage.page, 0);
  assert.equal(stPage.undoStack.length, 0);
  assert.equal(stPage.selectedSceneId, 'sc-001');

  // #10 & #24: apiSync soporta syncAddCharacter, syncAddSfxEvent y syncContinuityFrame en orden FIFO
  const sentPaths = [];
  const sync = createEstudioApiSync({
    getConfig: () => ({apiBase: 'https://api.example', projectId: 'p1', authToken: 'tok'}),
    fetchImpl: async url => {
      sentPaths.push(new URL(url).pathname);
      return {
        ok: true,
        status: 201,
        json: async () => ({
          ok: true,
          revision: sentPaths.length + 1,
          take: {lastFrameMediaUrl: '/estudio/media/frame?projectId=p1&file=f.png'}
        })
      };
    }
  });
  sync.setServerRevision(1);
  await Promise.all([
    sync.syncAddCharacter({state: stPage, character: {id: 'ch-sofia', name: 'Sofía'}}),
    sync.syncAddSfxEvent({state: stPage, event: {sceneId: 'sc-001', sfxId: 'boing', label: 'Boing'}}),
    sync.syncContinuityFrame({state: stPage, sceneId: 'sc-001', takeId: 'tk-1', lastFrameRef: 'f.png', lastFramePngDataUrl: 'data:image/png;base64,AA', lastFrameAtSec: 5, trimRevision: 1})
  ]);
  assert.deepEqual(sentPaths, ['/estudio/bible/character', '/estudio/audio/sfx', '/estudio/takes/continuity-frame']);
  assert.equal(typeof deleteClipFromCache, 'function');
});

test('Ataques #15, #16, #20, #21, #23 y #25: AudioContext reutilizado, CSS Director ghost, validación archivo, retry 410, Infinity y cancelación doblaje', async () => {
  // #15: playSfxTone reutiliza una sola instancia de AudioContext tras 15 toques
  let ctxCreated = 0;
  const origAudioCtx = globalThis.AudioContext;
  globalThis.AudioContext = class FakeAudioContext {
    constructor() { ctxCreated += 1; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createOscillator() { return {type: '', frequency: {setValueAtTime() {}, exponentialRampToValueAtTime() {}}, connect() {}, start() {}, stop() {}, disconnect() {}}; }
    createGain() { return {gain: {setValueAtTime() {}, exponentialRampToValueAtTime() {}}, connect() {}, disconnect() {}}; }
  };
  try {
    for (let i = 0; i < 15; i++) assert.equal(playSfxTone(440 + i), true);
    assert.equal(ctxCreated, 1);
  } finally {
    globalThis.AudioContext = origAudioCtx;
  }

  // #16: CSS Director ghost tiene color claro explícito y kid timecode oculto en timecode-pins
  const css = fs.readFileSync(path.join(ROOT, 'estudio/styles/yod-cine-tokens.css'), 'utf8');
  assert.match(css, /\[data-mode="director"\]\s*\.cine-btn--ghost\s*\{\s*color:\s*var\(--ink-primary\);/);
  const pinsSrc = fs.readFileSync(path.join(ROOT, 'estudio/components/timecode-pins.mjs'), 'utf8');
  assert.match(pinsSrc, /mode === 'kid' \? pin\.sticker/);
  const takeSrc = fs.readFileSync(path.join(ROOT, 'estudio/components/take-studio.mjs'), 'utf8');
  assert.match(takeSrc, /mode === 'kid' \? '✨ Actualizar foto'/);

  // #20: validación de archivos en cliente (0 B, .txt, >150 MiB, válido)
  assert.equal(validateClientClipFile({name: 'v.mp4', type: 'video/mp4', size: 0}).code, 'empty_file');
  assert.equal(validateClientClipFile({name: 'notas.txt', type: 'text/plain', size: 100}).code, 'unsupported_video_mime');
  assert.equal(validateClientClipFile({name: 'gigante.mp4', type: 'video/mp4', size: 151 * 1024 * 1024}).code, 'file_too_large');
  assert.equal(validateClientClipFile({name: 'ok.webm', type: 'video/webm', size: 2048}).ok, true);

  // #23: computeFrameCaptureTime resiste duration = Infinity / NaN
  assert.equal(Number.isFinite(computeFrameCaptureTime({durationSec: Infinity, trimOutSec: 4})), true);
  assert.equal(computeFrameCaptureTime({durationSec: Infinity, trimOutSec: 4}), 3.88);
  assert.equal(computeFrameCaptureTime({durationSec: NaN, trimOutSec: null}), 0.88);

  // #21: uploadClipResumable reintenta 1x con forceNewSession cuando Drive responde 410 Gone
  const mem = new Map();
  const store = {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)};
  const seenForceFlags = [];
  let driveCall = 0;
  const expiredFetch = async (url, init = {}) => {
    if (url.endsWith('/upload-descriptor')) {
      const b = JSON.parse(init.body);
      seenForceFlags.push(Boolean(b.forceNewSession));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          descriptor: {
            uploadId: `u-${seenForceFlags.length}`,
            uploadUrl: `https://drive.example/u-${seenForceFlags.length}`,
            storedFileName: 'sc-001-t01.mp4',
            chunkSizeBytes: 8 * 1024 * 1024,
            totalChunks: 1,
            completedChunks: [],
            uploadedBytes: 0
          }
        })
      };
    }
    if (url.startsWith('https://drive.example/')) {
      driveCall += 1;
      if (driveCall === 1) return {ok: false, status: 410};
      return {ok: true, status: 200, json: async () => ({id: 'drv-new'})};
    }
    return {ok: true, status: 200, json: async () => ({ok: true})};
  };
  const retryRes = await uploadClipResumable({
    file: {name: 'c.mp4', type: 'video/mp4', size: 1024},
    projectId: 'p1', sceneId: 'sc-001', apiBase: 'https://api.example', authToken: 't',
    fetchImpl: expiredFetch, storage: store
  });
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.driveFileId, 'drv-new');
  assert.deepEqual(seenForceFlags, [false, true]);

  // #25 (Portal): cancelAndRelease() jamás invoca onCaptured aunque recorder.onstop dispare tarde
  let capturedCount = 0;
  class LateStopRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({data: {size: 128, type: 'audio/webm'}});
      this.onstop?.();
    }
  }
  const ctrl = createDubbingSessionController({
    mediaDevices: {getUserMedia: async () => ({getTracks: () => [{stop() {}}]})},
    MediaRecorderImpl: LateStopRecorder,
    countdownStepMs: 0,
    onCaptured: () => { capturedCount += 1; }
  });
  await ctrl.start('sc-001');
  ctrl.cancelAndRelease();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(capturedCount, 0);
  assert.equal(ctrl.getSnapshot().phase, 'idle');
});
