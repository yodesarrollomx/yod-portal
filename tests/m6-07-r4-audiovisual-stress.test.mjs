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
import {uploadDubbingAudio} from '../estudio/components/dubbing-booth.mjs';
import {createReactionStickerPin} from '../estudio/components/timecode-pins.mjs';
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

test('M6-07 (R4): cero jerga técnica en Modo Niño y cero innerHTML en todos los archivos estudio/', () => {
  const playerSrc = fs.readFileSync(path.join(ROOT, 'estudio/components/sequence-player.mjs'), 'utf8');
  assert.equal(/Slot actual \+ precarga/i.test(playerSrc), false, 'Persiste jerga infantil en sequence-player.mjs');
  const appSrc = fs.readFileSync(path.join(ROOT, 'estudio/app.mjs'), 'utf8');
  assert.match(appSrc, /attachDubbingTrackToState/);
  assert.match(appSrc, /saveEstudioStateSnapshot/);
  assert.match(appSrc, /getCurrentTimecodeMs/);

  const walk = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
  for (const file of walk(path.join(ROOT, 'estudio'))) {
    if (!/\.(mjs|js|html)$/.test(file)) continue;
    assert.equal(/\.innerHTML\s*=/.test(fs.readFileSync(file, 'utf8')), false, `innerHTML en ${file}`);
  }
});
