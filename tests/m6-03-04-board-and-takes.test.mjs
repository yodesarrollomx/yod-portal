import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {BOARD_PAGE_SIZE, computeBoardProgress, filterScenes, paginateScenes, reorderSceneArray} from '../estudio/components/storyboard-board.mjs';
import {
  buildClientUniversalPackage,
  computeFrameCaptureTime,
  readChunkProgress,
  regenerateTakeLastFrameAfterTrim,
  saveChunkProgress,
  uploadClipResumable
} from '../estudio/components/take-studio.mjs';
import {
  appendSceneToState,
  applyRegeneratedLastFrameInState,
  createInitialEstudioState,
  deleteSceneFromState,
  moveSceneInState,
  undoLastMoveInState,
  updateSceneTrimInState
} from '../estudio/lib/estudio-state.mjs';

const ROOT = path.resolve('.');

test('M6-03 (R2 + Astra): 100 escenas virtualizadas/paginadas, reordenamiento reversible y filtros', () => {
  const scenes = Array.from({length: 100}, (_, i) => ({
    id: `sc-${String(i + 1).padStart(3, '0')}`,
    actId: i < 25 ? 'act-1' : i < 75 ? 'act-2' : 'act-3',
    order: i + 1,
    durationSec: 10,
    status: i < 10 ? 'aprobada' : i < 30 ? 'en_revision' : 'libre',
    characterRefs: i % 2 === 0 ? ['ch-leo'] : ['ch-mia'],
    takes: i < 30 ? [{id: `tk-${i + 1}`, number: 1}] : []
  }));

  const prog = computeBoardProgress(scenes);
  assert.equal(prog.total, 100);
  assert.equal(prog.withClip, 30);
  assert.equal(prog.approved, 10);

  const p0 = paginateScenes(scenes, 0, BOARD_PAGE_SIZE);
  const p4 = paginateScenes(scenes, 4, BOARD_PAGE_SIZE);
  assert.equal(p0.totalPages, 5);
  assert.equal(p0.items.length, 20);
  assert.equal(p4.items[19].id, 'sc-100');

  const reord = reorderSceneArray(scenes, 11, 2);
  assert.equal(reord[2].id, 'sc-012');
  assert.equal(reord[2].order, 3);
  assert.equal(reord[2].takes.length, 1);

  assert.equal(filterScenes(scenes, {actId: 'act-1'}).length, 25);
  assert.equal(filterScenes(scenes, {characterId: 'ch-leo'}).length, 50);
  assert.equal(filterScenes(scenes, {status: 'aprobada'}).length, 10);
});

test('M6-03 (R3-4 y R3-5): Undo conserva escena 101 y borrado de sc-002 no duplica sc-100', () => {
  // R3-4: 100 escenas -> mover sc-001 a pos 5 -> crear 101 -> deshacer -> conserva 101 intacta
  const st1 = createInitialEstudioState();
  for (let i = 0; i < 100; i++) appendSceneToState(st1, {spokenText: `E${i + 1}`});
  assert.equal(st1.scenes.length, 100);
  assert.equal(moveSceneInState(st1, 0, 5), true);
  assert.equal(st1.scenes[5].id, 'sc-001');
  const sc101 = appendSceneToState(st1, {spokenText: 'Escena 101 nueva'});
  assert.equal(sc101.id, 'sc-101');
  assert.equal(st1.scenes.length, 101);

  const undone = undoLastMoveInState(st1);
  assert.equal(undone.ok, true);
  assert.equal(st1.scenes.length, 101);
  assert.equal(st1.scenes[0].id, 'sc-001');
  assert.ok(st1.scenes.some(s => s.id === 'sc-101'));

  // R3-5: 100 escenas -> borrar sc-002 -> crear nueva -> sc-101 (0 IDs duplicados)
  const st2 = createInitialEstudioState();
  for (let i = 0; i < 100; i++) appendSceneToState(st2, {spokenText: `E${i + 1}`});
  deleteSceneFromState(st2, 'sc-002');
  assert.equal(st2.scenes.length, 99);
  const created = appendSceneToState(st2, {spokenText: 'Nueva escena tras borrado'});
  assert.equal(created.id, 'sc-101');
  assert.equal(new Set(st2.scenes.map(s => s.id)).size, st2.scenes.length);
});

test('M6-04 (R3-3): subida de 18 MiB jamás marca 100% con 0 HTTP y reanuda tras fallo en chunk 2', async () => {
  const size18MiB = 18 * 1024 * 1024;
  const fakeFile = {
    name: 'largo.mp4',
    type: 'video/mp4',
    size: size18MiB,
    slice: (start, end) => ({start, end, byteLength: end - start})
  };
  const mem = new Map();
  const mockStorage = {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)};

  // Offline / sin API -> jamás marca complete:true
  const offline = await uploadClipResumable({file: fakeFile, projectId: 'p1', sceneId: 'sc-001', apiBase: '', authToken: '', storage: mockStorage});
  assert.equal(offline.ok, false);
  assert.equal(offline.complete, false);
  assert.equal(offline.uploadedBytes, 0);
  assert.equal(offline.httpRequests, 0);
  assert.equal(offline.status, 'offline_pending_upload');

  // Con HTTP mock + Drive: fallo en chunk 2 (index 1) -> retoma desde chunk 2 sin reenviar chunk 1
  const serverCompleted = new Set();
  let failOnceChunk1 = true;
  const calls = [];
  const mockFetch = async (url, init = {}) => {
    calls.push({url, method: init.method, headers: init.headers});
    if (url.endsWith('/estudio/media/upload-descriptor')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          descriptor: {
            uploadId: 'upl-18',
            uploadUrl: 'https://drive.example/resumable/upl-18',
            storedFileName: 'E001-t01.mp4',
            chunkSizeBytes: 8 * 1024 * 1024,
            totalChunks: 3,
            completedChunks: [...serverCompleted].sort((a, b) => a - b),
            uploadedBytes: serverCompleted.size * 8 * 1024 * 1024
          }
        })
      };
    }
    if (url.startsWith('https://drive.example/resumable/')) {
      const range = init.headers?.['Content-Range'] || '';
      if (range.startsWith('bytes 8388608-') && failOnceChunk1) {
        failOnceChunk1 = false;
        return {ok: false, status: 503};
      }
      if (range.startsWith('bytes 16777216-')) {
        return {ok: true, status: 200, json: async () => ({id: 'drv-file-18'})};
      }
      return {ok: true, status: 308};
    }
    if (url.endsWith('/estudio/media/chunk-progress')) {
      const body = JSON.parse(init.body);
      serverCompleted.add(body.chunkIndex);
      return {ok: true, status: 200, json: async () => ({ok: true})};
    }
    return {ok: false, status: 404};
  };

  const attempt1 = await uploadClipResumable({
    file: fakeFile, projectId: 'p1', sceneId: 'sc-001',
    apiBase: 'https://api.example', authToken: 'tok', fetchImpl: mockFetch, storage: mockStorage
  });
  assert.equal(attempt1.ok, false);
  assert.equal(attempt1.complete, false);
  assert.equal(attempt1.failedChunk, 1);
  assert.equal(attempt1.uploadedBytes, 8 * 1024 * 1024);

  const callsBeforeRetry = calls.length;
  const attempt2 = await uploadClipResumable({
    file: fakeFile, projectId: 'p1', sceneId: 'sc-001',
    apiBase: 'https://api.example', authToken: 'tok', fetchImpl: mockFetch, storage: mockStorage
  });
  assert.equal(attempt2.ok, true);
  assert.equal(attempt2.complete, true);
  assert.equal(attempt2.driveFileId, 'drv-file-18');
  assert.equal(attempt2.uploadedBytes, size18MiB);
  const retryPuts = calls.slice(callsBeforeRetry).filter(c => c.method === 'PUT');
  assert.equal(retryPuts.length, 2); // solo chunks 1 y 2; chunk 0 NO se reenvió
  assert.match(retryPuts[0].headers['Content-Range'], /^bytes 8388608-16777215\/18874368$/);
  assert.match(retryPuts[1].headers['Content-Range'], /^bytes 16777216-18874367\/18874368$/);
});

test('M6-04 (R3-6): recorte 10s -> 6s invalida PNG previo, regenera nuevo cuadro y 0 innerHTML', async () => {
  assert.equal(computeFrameCaptureTime({durationSec: 10, trimOutSec: 6.5}), 6.38);
  assert.equal(computeFrameCaptureTime({durationSec: 10, trimOutSec: null}), 9.88);

  const mem = new Map();
  const mockStorage = {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)};
  saveChunkProgress('sc-1:clip.mp4:100', {uploadedBytes: 50, chunkIndex: 0, totalChunks: 2, complete: false}, mockStorage);
  assert.equal(readChunkProgress('sc-1:clip.mp4:100', mockStorage).uploadedBytes, 50);

  const st = createInitialEstudioState();
  appendSceneToState(st, {spokenText: 'Escena 1'});
  appendSceneToState(st, {spokenText: 'Salto como Mario estilo Marvel Lego', characterIds: ['ch-leo']});
  st.scenes[0].activeTakeId = 'tk-1';
  st.scenes[0].takes = [{id: 'tk-1', number: 1, lastFrameDataUrl: 'data:image/png;base64,OLD10S', lastFrameRef: 'E001-t01-tr1.png', lastFrameTrimRevision: 1, lastFrameStale: false}];

  // Antes de recortar, el paquete sí usa el cuadro de 10s
  const pkgBefore = buildClientUniversalPackage({scene: st.scenes[1], previousScene: st.scenes[0], characters: st.characters});
  assert.equal(pkgBefore.continuityLastFrameRef, 'E001-t01-tr1.png');
  assert.equal(/\b(mario|nintendo|pixar|disney|illumination|marvel|lego|frozen|toy\s+story|shrek)\b/i.test(pkgBefore.prompt), false);

  // Recortar 10s -> 6s invalida PNG viejo
  const tr = updateSceneTrimInState(st, 'sc-001', {inSec: 0, outSec: 6});
  assert.equal(tr.changed, true);
  assert.equal(tr.trimRevision, 2);
  assert.equal(st.scenes[0].takes[0].lastFrameStale, true);
  const pkgStale = buildClientUniversalPackage({scene: st.scenes[1], previousScene: st.scenes[0], characters: st.characters});
  assert.equal(pkgStale.continuityLastFrameRef, null);
  assert.equal(pkgStale.continuityFrameStale, true);

  // Regenerar y persistir nuevo PNG a 6s ligado a trimRevision 2
  const persistedCalls = [];
  const regen = await regenerateTakeLastFrameAfterTrim({
    scene: st.scenes[0],
    take: st.scenes[0].takes[0],
    file: {name: 'v.mp4'},
    trimOutSec: 6,
    apiBase: 'https://api.example',
    projectId: 'p1',
    authToken: 'tok',
    expectedRevision: st.revision,
    extractImpl: async (_f, opts) => `data:image/png;base64,NEW_${opts.trimOutSec}S`,
    fetchImpl: async (url, init) => {
      persistedCalls.push({url, body: JSON.parse(init.body)});
      return {
        ok: true,
        status: 200,
        json: async () => ({ok: true, take: {lastFrameBytes: 33, lastFrameSha256: 'a'.repeat(64), lastFrameMediaUrl: '/estudio/media/frame?projectId=p1&file=E001-t01-tr2.png'}})
      };
    }
  });
  assert.equal(regen.ok, true);
  assert.equal(regen.persisted, true);
  assert.equal(persistedCalls[0].body.trimRevision, 2);
  assert.equal(persistedCalls[0].body.lastFrameAtSec, 6);
  assert.equal(persistedCalls[0].body.lastFramePngDataUrl, 'data:image/png;base64,NEW_6S');
  assert.equal(regen.lastFrameBytes, 33);
  applyRegeneratedLastFrameInState(st, 'sc-001', 'tk-1', regen);
  const pkgFresh = buildClientUniversalPackage({scene: st.scenes[1], previousScene: st.scenes[0], characters: st.characters});
  assert.equal(pkgFresh.continuityLastFrameRef, 'E001-t01-tr2.png');
  assert.equal(pkgFresh.continuityAfterTrimSec, 6);
  assert.equal(pkgFresh.continuityFrameStale, false);

  for (const f of ['estudio/lib/estudio-state.mjs', 'estudio/components/storyboard-board.mjs', 'estudio/components/take-studio.mjs', 'estudio/app.mjs']) {
    assert.equal(/\.innerHTML\s*=/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), false);
  }
});
