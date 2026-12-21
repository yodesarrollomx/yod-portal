// YOD Cine · Mesa de edición: regresiones de la lógica que tronó en las 30 pruebas del 21-dic-2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import {STORY_BEATS, buildCut, locate, reviewCut, sceneTiming, segmentOfScene} from '../estudio/lib/film-cut.mjs';
import {appendSceneToState, createInitialEstudioState, deleteSceneFromState, fitSceneToTake, loadEstudioStateSnapshot, moveSceneInState, repairScenes, restoreFromTrash, saveEstudioStateSnapshot, trashScene, undoLastMoveInState} from '../estudio/lib/estudio-state.mjs';
import {exportFileName, pickExportType} from '../estudio/lib/film-export.mjs';
import {characterFrom} from '../estudio/components/casting-studio.mjs';

const video = (id, sec, extra = {}) => ({takes: [{id, number: 1, playbackUrl: `blob:${id}`, durationSec: sec, ...extra}], activeTakeId: id, trim: {inSec: 0, outSec: sec}, durationSec: sec});
const store = () => { const m = new Map(); return {m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v)}; };

test('El corte corre completo aunque falten videos, sin huecos entre escenas', () => {
  const st = createInitialEstudioState();
  for (let i = 0; i < 3; i++) appendSceneToState(st, {spokenText: `E${i}`, actId: 'act-1'});
  Object.assign(st.scenes[0], video('a', 4)); Object.assign(st.scenes[2], video('c', 3, {missing: true}));
  const cut = buildCut(st);
  assert.deepEqual(cut.segments.map(s => s.kind), ['title', 'video', 'still', 'still', 'credits']);
  cut.segments.forEach((s, i) => assert.equal(s.start, i ? cut.segments[i - 1].end : 0));
  assert.equal(cut.segments.at(-1).end, cut.duration);
  assert.equal(locate(cut, cut.duration).seg.kind, 'credits');
  assert.equal(locate(cut, -5).index, 0);
  assert.match(reviewCut(cut).map(r => r.text).join('|'), /Escena 3: este navegador ya no tiene su video/);
  assert.deepEqual(locate(buildCut({}), 3), {index: -1, seg: null, local: 0});
});

test('La duración sale del video real: 0.3 s y 15 s, y el recorte nunca pasa del final', () => {
  const st = createInitialEstudioState(); const s = appendSceneToState(st, {spokenText: 'x'});
  for (const sec of [0.3, 15]) { st.scenes = [{...s, ...video('t', sec), trim: {inSec: 0, outSec: 10}, durationSec: 10}]; fitSceneToTake(st, s.id, 't'); assert.equal(sceneTiming(st.scenes[0]).dur, sec); }
  assert.ok(sceneTiming({...s, ...video('t', 2), trim: {inSec: 5, outSec: 9}}).dur >= 0.1);
});

test('El dibujo espera a que termine la voz', () => {
  assert.equal(sceneTiming({stillSec: 4, dubbingTracks: [{durationSec: 7}]}).dur, 7.4);
  assert.equal(sceneTiming({stillSec: 4, dubbingTracks: [{durationSec: 7, muted: true}]}).dur, 4);
});

test('Los actos no se revuelven al agregar, mover, deshacer ni regresar de la papelera', () => {
  const st = createInitialEstudioState(); for (const b of STORY_BEATS) appendSceneToState(st, {spokenText: b.title, actId: b.actId});
  const sorted = () => assert.deepEqual(st.scenes.map(s => s.actId), st.scenes.map(s => s.actId).sort());
  const extra = appendSceneToState(st, {spokenText: 'nueva', actId: 'act-1'}); assert.equal(st.scenes.findIndex(s => s.id === extra.id), 2); sorted();
  const before = JSON.stringify(st.scenes.map(s => [s.id, s.actId, s.order]));
  moveSceneInState(st, 0, 8); sorted(); undoLastMoveInState(st); assert.equal(JSON.stringify(st.scenes.map(s => [s.id, s.actId, s.order])), before);
  st.audio.sfxEvents = [{sceneId: extra.id, sfxId: 'golpe'}]; trashScene(st, extra.id); assert.equal(st.audio.sfxEvents.length, 0); assert.equal(st.scenes.length, 8);
  restoreFromTrash(st, extra.id); assert.equal(st.audio.sfxEvents.length, 1); assert.equal(JSON.stringify(st.scenes.map(s => [s.id, s.actId, s.order])), before);
  assert.deepEqual(restoreFromTrash(st, 'no-existe'), {ok: false});
});

test('Lo guardado con daños se repara; lo ilegible se aparta y no se borra', () => {
  const fixed = repairScenes([null, 7, {id: 'sc-001', trim: 'roto', takes: {}}, {id: 'sc-001'}, {id: 'sc-002', transition: 'zoom', activeTakeId: 'x', takes: [{id: 'y'}]}]);
  assert.deepEqual(fixed.map(s => [s.id, s.order]), [['sc-001', 1], ['sc-002', 2]]); assert.equal(fixed[1].transition, 'cut'); assert.equal(fixed[1].activeTakeId, 'y');
  const s = store(); s.setItem('yod_cine_state_v2', '{{no'); assert.equal(loadEstudioStateSnapshot(s), null); assert.equal(s.getItem('yod_cine_state_v2_apartado'), '{{no');
});

test('Fotos y voces ya guardadas en la caja grande no llenan la chica', () => {
  const st = createInitialEstudioState(); const a = appendSceneToState(st, {spokenText: 'x'}); const big = `data:x;base64,${'A'.repeat(300000)}`;
  Object.assign(a, {takes: [{id: 't', number: 1, lastFrameDataUrl: big, frameCached: true}], dubbingTracks: [{id: 'd', audioDataUrl: big, localAudioCacheKey: 'voz:d'}]});
  const s = store(); saveEstudioStateSnapshot(st, s); assert.ok(s.getItem('yod_cine_state_v2').length < 5000);
  delete a.dubbingTracks[0].localAudioCacheKey; saveEstudioStateSnapshot(st, s); assert.ok(s.getItem('yod_cine_state_v2').length > 300000, 'sin copia en la caja grande, la voz no se tira');
});

test('100 escenas arman el corte en milisegundos', () => {
  const st = createInitialEstudioState(); for (let i = 0; i < 100; i++) appendSceneToState(st, {spokenText: `E${i}`}); deleteSceneFromState(st, 'sc-050');
  const t = performance.now(); const cut = buildCut(st); assert.ok(performance.now() - t < 50); assert.equal(cut.segments.length, 101); assert.equal(segmentOfScene(cut, 'sc-100').number, 99);
});

test('Nombres repetidos no chocan y el archivo sale con nombre limpio y H.264 primero', () => {
  const cast = []; for (const n of ['Sofía', 'Sofia', '¡¡', '¿?']) cast.push(characterFrom(n, cast)); assert.equal(new Set(cast.map(c => c.id)).size, 4); assert.equal(characterFrom('  ', cast), null);
  assert.equal(exportFileName('El mapa: ¿dónde?/..', 'video/mp4'), 'El mapa donde.mp4'); assert.equal(exportFileName('', 'video/webm'), 'Mi pelicula.webm');
  assert.match(pickExportType(() => true), /avc1/); assert.equal(pickExportType(() => false), '');
});
