import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {BOARD_PAGE_SIZE, computeBoardProgress, filterScenes, paginateScenes, reorderSceneArray} from '../estudio/components/storyboard-board.mjs';
import {buildClientUniversalPackage, computeFrameCaptureTime, readChunkProgress, saveChunkProgress} from '../estudio/components/take-studio.mjs';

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

test('M6-04 (R2 + Astra): último cuadro tras trim.outSec, progreso por fragmento y 0 innerHTML', () => {
  assert.equal(computeFrameCaptureTime({durationSec: 10, trimOutSec: 6.5}), 6.38);
  assert.equal(computeFrameCaptureTime({durationSec: 10, trimOutSec: null}), 9.88);

  const mem = new Map();
  const mockStorage = {getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v)};
  saveChunkProgress('sc-1:clip.mp4:100', {uploadedBytes: 50, chunkIndex: 0, totalChunks: 2, complete: false}, mockStorage);
  assert.equal(readChunkProgress('sc-1:clip.mp4:100', mockStorage).uploadedBytes, 50);

  const prev = {id: 'sc-001', order: 1, durationSec: 10, trim: {inSec: 0, outSec: 6.5}, activeTakeId: 'tk-1', takes: [{id: 'tk-1', number: 1, lastFrameDataUrl: 'data:image/png;base64,AAA'}]};
  const cur = {id: 'sc-002', order: 2, durationSec: 10, title: 'Salto como Mario estilo Marvel Lego', characterRefs: ['ch-leo'], place: {id: 'bosque'}, emotion: {id: 'heroe'}, shot: {id: 'magia'}};
  const pkg = buildClientUniversalPackage({scene: cur, previousScene: prev, characters: [{id: 'ch-leo', name: 'Leo', hairAndEyes: 'ojos brillantes', outfitFixed: 'chamarra azul'}]});
  assert.equal(pkg.continuityLastFrameRef, 'E001-last-frame.png');
  assert.equal(pkg.continuityAfterTrimSec, 6.5);
  assert.equal(/\b(mario|nintendo|pixar|disney|illumination|marvel|lego|frozen|toy\s+story|shrek)\b/i.test(pkg.prompt), false);

  for (const f of ['estudio/components/storyboard-board.mjs', 'estudio/components/take-studio.mjs', 'estudio/app.mjs']) {
    assert.equal(/\.innerHTML\s*=/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), false);
  }
});
