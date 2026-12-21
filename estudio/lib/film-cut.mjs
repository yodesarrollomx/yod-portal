// YOD Cine · El corte: convierte las escenas en UNA película con tiempos. Lógica pura, sin pantalla.
export const STILL_DEFAULT_SEC = 4;
export const TITLE_SEC = 3;
export const CREDITS_SEC = 5;
export const LEADER_SEC = 3;
export const TRANSITION_SEC = Object.freeze({cut: 0, fade: 0.5, dissolve: 0.7, cartoon_iris: 0.6});
export const ACTS = Object.freeze([
  {id: 'act-1', name: 'Acto 1', role: 'Presentación', hint: 'Quiénes son, dónde viven y qué quieren.'},
  {id: 'act-2', name: 'Acto 2', role: 'Conflicto', hint: 'Qué se los impide y qué intentan.'},
  {id: 'act-3', name: 'Acto 3', role: 'Desenlace', hint: 'Cómo lo resuelven y qué cambió.'}
]);

// Ocho momentos de una historia corta: punto de partida para no empezar en blanco.
export const STORY_BEATS = Object.freeze([
  {actId: 'act-1', title: 'Conocemos a los personajes', placeId: 'casa', emotionId: 'alegre', shotId: 'lejos'},
  {actId: 'act-1', title: 'Algo cambia', placeId: 'casa', emotionId: 'sorpresa', shotId: 'cerca'},
  {actId: 'act-2', title: 'Salen a resolverlo', placeId: 'bosque', emotionId: 'heroe', shotId: 'lejos'},
  {actId: 'act-2', title: 'Primer intento', placeId: 'bosque', emotionId: 'risa', shotId: 'accion'},
  {actId: 'act-2', title: 'Todo se complica', placeId: 'castillo', emotionId: 'misterio', shotId: 'cerca'},
  {actId: 'act-3', title: 'Se les ocurre una idea', placeId: 'castillo', emotionId: 'heroe', shotId: 'cerca'},
  {actId: 'act-3', title: 'El momento decisivo', placeId: 'castillo', emotionId: 'heroe', shotId: 'accion'},
  {actId: 'act-3', title: 'De vuelta en casa', placeId: 'casa', emotionId: 'alegre', shotId: 'lejos'}
]);

const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
const r3 = n => Math.round(n * 1000) / 1000;

export function activeTake(scene) {
  const takes = Array.isArray(scene?.takes) ? scene.takes : [];
  return takes.find(t => t.id === scene.activeTakeId) || takes[takes.length - 1] || null;
}

export function takeSrc(take) {
  if (!take || take.missing) return '';
  return take.playbackUrl || take.videoUrl || take.mediaUrl || take.objectUrl || '';
}

export function audibleDubs(scene) {
  return (scene?.dubbingTracks || []).filter(t => !t.muted);
}

export function sceneTiming(scene) {
  const take = activeTake(scene);
  const src = takeSrc(take);
  if (src) {
    const real = num(take.durationSec, num(scene.durationSec, 10));
    const outSec = Math.min(real, num(scene.trim?.outSec, real));
    const inSec = Math.max(0, Math.min(num(scene.trim?.inSec, 0), Math.max(0, outSec - 0.1)));
    return {kind: 'video', src, inSec, outSec, dur: Math.max(0.1, r3(outSec - inSec))};
  }
  const voiceEnd = audibleDubs(scene).reduce((m, t) => Math.max(m, num(t.startSec, 0) + num(t.durationSec, 0)), 0);
  const base = Math.min(60, Math.max(1, num(scene.stillSec, STILL_DEFAULT_SEC)));
  return {kind: 'still', src: '', inSec: 0, outSec: base, dur: r3(Math.max(base, voiceEnd ? voiceEnd + 0.4 : 0))};
}

/** La película completa, de principio a fin: nunca deja huecos aunque falten videos. */
export function buildCut({scenes = [], characters = [], film = {}, audio = {}, leader = false, titles = true} = {}) {
  const ordered = scenes.filter(Boolean).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const segments = [];
  let t = 0;
  const push = seg => { segments.push({...seg, start: r3(t), end: r3(t + seg.dur)}); t += seg.dur; };
  if (ordered.length) {
    if (leader) push({key: 'leader', kind: 'leader', dur: LEADER_SEC, transIn: 'cut', transOut: 'cut'});
    if (titles) push({key: 'title', kind: 'title', dur: TITLE_SEC, transIn: 'fade', transOut: 'fade'});
    ordered.forEach((scene, i) => {
      const prev = ordered[i - 1];
      push({
        ...sceneTiming(scene), key: `scene:${scene.id}`, sceneId: scene.id, scene, number: i + 1,
        cast: characters.filter(c => (scene.characterRefs || []).includes(c.id)),
        dubs: audibleDubs(scene),
        sfx: (audio.sfxEvents || []).filter(e => e?.sceneId === scene.id),
        transIn: prev ? (prev.transition || 'cut') : (titles ? 'fade' : 'cut'),
        transOut: i === ordered.length - 1 && titles ? 'fade' : (scene.transition || 'cut')
      });
    });
    if (titles) push({key: 'credits', kind: 'credits', dur: CREDITS_SEC, transIn: 'fade', transOut: 'cut'});
  }
  return {segments, duration: r3(t), film, characters, musicTrack: (audio.musicTracks || [])[0] || null};
}

export function locate(cut, time) {
  const segs = cut?.segments || [];
  if (!segs.length) return {index: -1, seg: null, local: 0};
  const t = Math.max(0, Math.min(Number(time) || 0, cut.duration));
  let index = segs.findIndex(s => t < s.end - 1e-6);
  if (index < 0) index = segs.length - 1;
  return {index, seg: segs[index], local: Math.min(segs[index].dur, Math.max(0, t - segs[index].start))};
}

export const segmentOfScene = (cut, sceneId) => (cut?.segments || []).find(s => s.sceneId === sceneId) || null;

export function formatClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Revisión previa al estreno: qué falta y a qué etapa ir. Nada de esto impide ver la película. */
export function reviewCut(cut) {
  const out = [];
  const scenes = (cut?.segments || []).filter(s => s.sceneId);
  if (!scenes.length) return [{level: 'stop', stage: 'story', text: 'Todavía no hay escenas.'}];
  for (const s of scenes) {
    const take = activeTake(s.scene);
    const base = {sceneId: s.sceneId, number: s.number};
    if (take?.missing) out.push({...base, level: 'warn', stage: 'takes', text: `Escena ${s.number}: este navegador ya no tiene su video. Súbelo otra vez.`});
    else if (s.kind === 'still') out.push({...base, level: 'info', stage: 'takes', text: `Escena ${s.number}: sin video, saldrá el dibujo.`});
    const voiceEnd = s.dubs.reduce((m, d) => Math.max(m, num(d.startSec, 0) + num(d.durationSec, 0)), 0);
    if (s.kind === 'video' && voiceEnd > s.dur + 0.3) out.push({...base, level: 'warn', stage: 'sound', text: `Escena ${s.number}: la voz dura ${voiceEnd.toFixed(1)} s y la escena ${s.dur.toFixed(1)} s; se corta.`});
  }
  return out;
}
