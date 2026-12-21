import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {computeBoardProgress, filterScenes, reorderSceneArray} from '../estudio/components/storyboard-board.mjs';
import {buildClientUniversalPackage} from '../estudio/components/take-studio.mjs';

const ROOT = path.resolve('.');

test('M6-03: Tablero 55 escenas reordena sin perder tomas, filtra y calcula progreso', () => {
  const scenes = Array.from({length: 55}, (_, i) => ({
    id: `sc-${String(i + 1).padStart(3, '0')}`,
    actId: i < 15 ? 'act-1' : i < 40 ? 'act-2' : 'act-3',
    order: i + 1,
    durationSec: 10,
    status: i < 10 ? 'aprobada' : i < 20 ? 'en_revision' : 'libre',
    characterRefs: i % 2 === 0 ? ['ch-leo'] : ['ch-mia'],
    takes: i < 20 ? [{id: `tk-${i + 1}`, number: 1}] : []
  }));

  const prog = computeBoardProgress(scenes);
  assert.equal(prog.total, 55);
  assert.equal(prog.withClip, 20);
  assert.equal(prog.approved, 10);
  assert.equal(prog.durationLabel, '9:10');

  const reord = reorderSceneArray(scenes, 11, 2);
  assert.equal(reord[2].id, 'sc-012');
  assert.equal(reord[2].order, 3);
  assert.equal(reord[2].takes.length, 1);

  assert.equal(filterScenes(scenes, {actId: 'act-1'}).length, 15);
  assert.equal(filterScenes(scenes, {characterId: 'ch-leo'}).length, 28);
  assert.equal(filterScenes(scenes, {status: 'aprobada'}).length, 10);
});

test('M6-04: Paquete IA Universal hereda último cuadro PNG y mantiene 0 marcas y 0 innerHTML', () => {
  const prev = {id: 'sc-001', order: 1, activeTakeId: 'tk-1', takes: [{id: 'tk-1', number: 1, lastFrameDataUrl: 'data:image/png;base64,AAA'}]};
  const cur = {id: 'sc-002', order: 2, durationSec: 10, title: 'Salto como Mario estilo Pixar', characterRefs: ['ch-leo'], place: {id: 'bosque'}, emotion: {id: 'heroe'}, shot: {id: 'magia'}};
  const pkg = buildClientUniversalPackage({scene: cur, previousScene: prev, characters: [{id: 'ch-leo', name: 'Leo', hairAndEyes: 'ojos brillantes', outfitFixed: 'chamarra azul'}]});
  assert.equal(pkg.continuityLastFrameRef, 'E001-last-frame.png');
  assert.equal(/\b(mario|nintendo|pixar|disney|illumination)\b/i.test(pkg.prompt), false);
  assert.deepEqual(pkg.targets, ['Veo 3', 'Sora', 'Kling', 'Runway', 'Seedance']);

  for (const f of ['estudio/components/storyboard-board.mjs', 'estudio/components/take-studio.mjs', 'estudio/app.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `Uso inseguro de innerHTML en ${f}`);
  }
});
