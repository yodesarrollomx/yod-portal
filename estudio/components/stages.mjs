// YOD Cine · Las siete etapas, en el orden en que se hace una película.
import {KID_COPY, STAMP_CATALOG, el} from '../lib/estudio-client-core.mjs';
import {ACTS, activeTake, formatClock, reviewCut, sceneTiming, segmentOfScene} from '../lib/film-cut.mjs';
import {castColor, storyThumb} from '../lib/scene-art.mjs';
import {MUSIC, SFX, sfxLabel} from '../lib/sound-kit.mjs';
import {REACTION_STICKERS, formatTimecodeMs} from './timecode-pins.mjs';
import {renderCast} from './casting-studio.mjs';
import {btn, choice, field, filePicker, head, input} from './ui.mjs';

export const STAGES = Object.freeze([
  {id: 'story', name: 'Guion', kid: 'Historia'}, {id: 'cast', name: 'Reparto', kid: 'Personajes'}, {id: 'scenes', name: 'Escenas', kid: 'Escenas'},
  {id: 'takes', name: 'Tomas', kid: 'Videos'}, {id: 'edit', name: 'Montaje', kid: 'Orden'}, {id: 'sound', name: 'Sonido', kid: 'Voces'}, {id: 'premiere', name: 'Estreno', kid: 'Estreno'}
]);
export const TRANSITIONS = [{id: 'cut', label: 'Corte'}, {id: 'dissolve', label: 'Disolvencia'}, {id: 'fade', label: 'Fundido a negro'}, {id: 'cartoon_iris', label: 'Iris'}];

const castOf = (state, s) => state.characters.filter(c => (s.characterRefs || []).includes(c.id));
export const sceneThumb = (state, s) => { const t = activeTake(s); return (t && !t.missing && t.thumbUrl) || s.frameThumb || storyThumb(s, castOf(state, s)); };
const none = act => el('div', {class: 'empty'}, [el('p', {text: 'Primero hace falta una escena.'}), btn('Ir al guion', () => act.stage('story'), {kind: 'primary'})]);
function nav(state, act) {
  const i = state.scenes.findIndex(s => s.id === state.selectedSceneId); const s = state.scenes[i]; if (!s) return null;
  return el('div', {class: 'scene-nav'}, [btn('', () => act.select(state.scenes[i - 1].id), {ic: 'prev', disabled: i === 0, 'aria-label': 'Escena anterior'}), el('div', {class: 'grow'}, [el('strong', {text: `Escena ${i + 1} de ${state.scenes.length}`}), el('span', {text: s.title})]), btn('', () => act.select(state.scenes[i + 1].id), {ic: 'next', disabled: i === state.scenes.length - 1, 'aria-label': 'Escena siguiente'})]);
}

function story({state, act}) {
  const kid = state.mode === 'kid'; const f = state.film;
  return el('div', {}, [
    head(kid ? 'Tu historia' : 'Guion', kid ? 'Ponle nombre a tu película y di qué pasa, en orden.' : 'Todo empieza aquí: qué se cuenta y en qué orden. Las escenas de cada acto son las que verás en la línea de tiempo.'),
    field('Título de la película', input('f-title', f.title, v => act.film({title: v}), {maxlength: '90', placeholder: 'El mapa del abuelo'})),
    kid ? null : field('De qué trata, en una frase', input('f-log', f.logline, v => act.film({logline: v}), {rows: '2', maxlength: '240'})),
    kid ? null : field('Dirección', input('f-dir', f.director, v => act.film({director: v}), {maxlength: '60', placeholder: 'Quién dirige'}), 'Sale en el título y en los créditos.'),
    state.scenes.length ? null : el('div', {class: 'start'}, [el('p', {text: '¿No sabes por dónde empezar? Una historia corta casi siempre pasa por ocho momentos. Se crean las escenas y tú las cambias.'}), btn('Armar la estructura', act.structure, {kind: 'primary'})]),
    ...ACTS.map(a => {
      const list = state.scenes.filter(s => (s.actId || 'act-1') === a.id);
      return el('section', {class: 'act'}, [
        el('header', {}, [el('h3', {text: `${a.name}, ${a.role.toLowerCase()}`}), el('p', {text: a.hint})]),
        el('ol', {}, list.map(s => el('li', {class: s.id === state.selectedSceneId ? 'is-on' : ''}, [
          el('button', {type: 'button', class: 'num', 'aria-label': `Ver escena ${s.order}`, onClick: () => act.select(s.id)}, [el('span', {text: String(s.order)})]),
          input(`st-${s.id}`, s.title, v => act.edit(s.id, {title: v}, {soft: true}), {'aria-label': `Qué pasa en la escena ${s.order}`, onFocus: () => act.select(s.id, {quiet: true})}),
          kid ? null : btn('Quitar', () => act.remove(s.id), {kind: 'quiet', 'aria-label': `Quitar escena ${s.order}`})
        ]))),
        btn(KID_COPY.createBtn, () => act.addScene(a.id), {ic: 'plus', 'data-k': `add-${a.id}`})
      ]);
    }),
    !kid && state.trash.length ? el('details', {class: 'more'}, [el('summary', {text: `Escenas quitadas (${state.trash.length})`}), ...state.trash.map(x => el('div', {class: 'row'}, [el('span', {class: 'grow', text: x.scene.title}), btn('Regresar', () => act.restore(x.scene.id))]))]) : null
  ]);
}

function scenes({state, act}) {
  const s = act.selected(); if (!s) return none(act); const kid = state.mode === 'kid';
  const pick = f => btn(f ? 'Cambiar el dibujo' : (kid ? 'Poner mi dibujo o foto' : 'Usar un dibujo o foto'), () => file.click(), {ic: 'up'});
  const file = filePicker('image/*', ([f]) => act.addFrame(s.id, f)); const stillSec = Number(s.stillSec) || 4;
  return el('div', {}, [
    head('Escenas', 'Decide cómo se ve cada escena antes de filmarla. Este dibujo aparece en la película hasta que subas el video.'), nav(state, act),
    choice(KID_COPY.whoLabel, state.characters.map((c, i) => ({id: c.id, label: c.name, dot: castColor(c, c.colorIndex ?? i)})), s.characterRefs || [], id => act.edit(s.id, {characterRefs: (s.characterRefs || []).includes(id) ? s.characterRefs.filter(x => x !== id) : [...(s.characterRefs || []), id]}), {multi: true}),
    choice(KID_COPY.whereLabel, STAMP_CATALOG.places, s.place?.id, id => act.edit(s.id, {place: STAMP_CATALOG.places.find(x => x.id === id)})),
    choice(KID_COPY.feelingLabel, STAMP_CATALOG.emotions, s.emotion?.id, id => act.edit(s.id, {emotion: STAMP_CATALOG.emotions.find(x => x.id === id)})),
    choice(kid ? KID_COPY.shotLabel : 'Encuadre', STAMP_CATALOG.shots, s.shot?.id, id => act.edit(s.id, {shot: STAMP_CATALOG.shots.find(x => x.id === id)})),
    field('Qué dicen', input(`dlg-${s.id}`, s.dialogue, v => act.edit(s.id, {dialogue: v}, {soft: true}), {rows: '2', maxlength: '180'}), 'Se lee abajo en la pantalla, como subtítulo.'),
    act.canDictate ? btn(KID_COPY.voiceBtn, () => act.dictate(s.id), {ic: 'mic'}) : null,
    el('div', {class: 'row'}, [pick(s.frameKey), file, s.frameKey ? btn('Volver al dibujo automático', () => act.edit(s.id, {frameKey: null, frameThumb: null}), {kind: 'quiet'}) : null]),
    sceneTiming(s).kind === 'still' ? el('div', {class: 'row stepper'}, [el('span', {text: 'Dura en pantalla'}), btn('−', () => act.edit(s.id, {stillSec: Math.max(1, stillSec - 1)}), {'aria-label': 'Menos tiempo', disabled: stillSec <= 1}), el('strong', {text: `${stillSec} s`}), btn('+', () => act.edit(s.id, {stillSec: Math.min(30, stillSec + 1)}), {'aria-label': 'Más tiempo', disabled: stillSec >= 30})]) : null,
    el('div', {class: 'board'}, state.scenes.map(x => el('button', {type: 'button', class: 'frame cine-scene-tile', 'data-scene-id': x.id, 'aria-current': String(x.id === s.id), onClick: () => act.select(x.id)}, [el('img', {src: sceneThumb(state, x), alt: '', loading: 'lazy', width: '160', height: '90'}), el('span', {text: `${x.order}. ${x.title}`})])))
  ]);
}

function takes({state, act}) {
  const s = act.selected(); if (!s) return none(act); const kid = state.mode === 'kid';
  const file = filePicker('video/*', fs => act.addTake(s.id, fs[0])); const many = filePicker('video/*', act.addMany, {multiple: true}); file.dataset.role = 'take'; many.dataset.role = 'many';
  const list = s.takes || []; const missing = state.scenes.filter(x => sceneTiming(x).kind === 'still').length;
  return el('div', {}, [
    head(kid ? 'Videos' : 'Tomas', kid ? 'Sube el video de esta escena. Si subes varios, elige el mejor.' : 'Sube todas las tomas que quieras y marca la buena. Las demás se conservan.'), nav(state, act),
    el('div', {class: 'row'}, [btn('Subir video', () => file.click(), {kind: 'primary', ic: 'up', disabled: Boolean(act.busy())}), file, btn('Subir varios en orden', () => many.click(), {disabled: Boolean(act.busy())}), many]),
    act.busy() ? el('p', {class: 'working', role: 'status', text: act.busy()}) : null,
    list.length ? el('ul', {class: 'takes'}, list.map(t => { const on = t.id === activeTake(s)?.id; return el('li', {class: on ? 'is-on' : ''}, [
      t.thumbUrl ? el('img', {src: t.thumbUrl, alt: '', width: '128', height: '72'}) : el('span', {class: 'nothumb'}),
      el('div', {class: 'grow'}, [el('strong', {text: `Toma ${t.number}`}), el('span', {text: t.missing ? 'Este navegador ya no tiene el video. Súbelo otra vez.' : t.durationSec ? `${Number(t.durationSec).toFixed(1)} s` : 'Guardada'})]),
      btn(on ? 'En la película' : 'Usar esta', () => act.star(s.id, t.id), {ic: 'star', kind: on ? 'on' : '', 'aria-pressed': String(on)})]); }))
      : el('p', {class: 'hint', text: 'Esta escena todavía no tiene video. Mientras tanto, en la película sale su dibujo.'}),
    kid ? null : el('div', {class: 'pack'}, [el('p', {text: 'Para generar la toma con una herramienta de video, copia la descripción completa: estilo, reparto, lugar, encuadre y el último cuadro de la escena anterior.'}), btn('Copiar descripción de la toma', () => act.copyPackage(s.id))]),
    el('p', {class: 'hint', text: missing ? `Faltan ${missing} de ${state.scenes.length} escenas por filmar.` : 'Todas las escenas tienen video.'})
  ]);
}

function edit({state, act, cut}) {
  const s = act.selected(); if (!s) return none(act); const kid = state.mode === 'kid'; const tm = sceneTiming(s); const i = state.scenes.indexOf(s); const last = state.scenes.length - 1;
  const take = activeTake(s); const real = Number(take?.durationSec) || s.durationSec; const step = (k, d) => act.trim(s.id, {...s.trim, [k]: Math.round((Number(s.trim[k]) + d) * 100) / 100});
  const trimRow = (k, label, val) => el('div', {class: 'row stepper'}, [el('span', {text: label}), btn('−', () => step(k, -0.25), {'aria-label': `${label}, antes`}), el('strong', {text: `${val.toFixed(2)} s`}), btn('+', () => step(k, 0.25), {'aria-label': `${label}, después`}), kid ? null : btn('Aquí', () => act.trimHere(s.id, k), {'aria-label': `${label} en el cuadro que se ve`})]);
  const notes = (s.pins || []).filter(p => p.kind !== 'sticker'); let note = '';
  return el('div', {}, [
    head(kid ? 'Orden' : 'Montaje', kid ? 'Mueve las escenas hasta que la historia se entienda.' : 'Ordena, recorta y une. Los videos originales nunca se tocan.'), nav(state, act),
    el('div', {class: 'row'}, [btn('Mover antes', () => act.move(i, i - 1), {disabled: i <= 0}), btn('Mover después', () => act.move(i, i + 1), {disabled: i >= last}), state.undoStack.length ? btn('Deshacer', act.undo, {kind: 'quiet'}) : null]),
    tm.kind === 'video' ? el('div', {class: 'group'}, [el('h3', {text: `Recorte: quedan ${tm.dur.toFixed(1)} de ${Number(real).toFixed(1)} s`}), trimRow('inSec', 'Empieza', tm.inSec), trimRow('outSec', 'Termina', tm.outSec), btn('Usar completo', () => act.trim(s.id, {inSec: 0, outSec: real}), {kind: 'quiet', disabled: tm.inSec === 0 && tm.outSec >= real})]) : el('p', {class: 'hint', text: 'El recorte aparece cuando la escena tiene video.'}),
    choice(i === last ? 'Cómo termina la última escena' : `Cómo pasa a la escena ${i + 2}`, TRANSITIONS, s.transition || 'cut', id => act.edit(s.id, {transition: id})),
    i < last ? btn('Ver la unión', () => act.previewJoin(s.id), {ic: 'play'}) : null,
    kid ? null : el('div', {class: 'group'}, [el('h3', {text: 'Notas de edición'}), el('form', {class: 'row add-row', onSubmit: e => { e.preventDefault(); act.note(s.id, note); }}, [input(`note-${s.id}`, '', v => { note = v; }, {'aria-label': 'Nota en este momento', placeholder: 'Qué corregir en este cuadro'}), btn('Anotar', () => act.note(s.id, note))]),
      ...notes.map(p => el('div', {class: `row note${p.status === 'resuelta' ? ' is-done' : ''}`}, [btn(formatTimecodeMs(p.timecodeMs).slice(0, 7), () => act.jump(s.id, p.timecodeMs), {kind: 'quiet'}), el('span', {class: 'grow', text: p.note || ''}), btn(p.status === 'resuelta' ? 'Reabrir' : 'Resuelta', () => act.toggleNote(s.id, p.id))]))]),
    el('p', {class: 'hint', text: `La película dura ${formatClock(cut.duration)}, con título y créditos.`})
  ]);
}

function sound({state, act, dub}) {
  const s = act.selected(); if (!s) return none(act); const kid = state.mode === 'kid'; const active = dub.phase !== 'idle'; const music = state.audio.musicTracks?.[0];
  const sfx = (state.audio.sfxEvents || []).filter(e => e.sceneId === s.id); const file = filePicker('audio/*', ([f]) => act.musicFile(f)); const hasVideo = sceneTiming(s).kind === 'video';
  return el('div', {}, [
    head(kid ? 'Voces' : 'Sonido', 'Al grabar, la escena corre en la pantalla para que hables a tiempo. La música baja sola cuando alguien habla.'), nav(state, act),
    el('div', {class: 'group'}, [el('h3', {text: 'Voces'}),
      el('div', {class: 'row'}, [active ? btn('Detener', act.dubStop, {kind: 'danger', ic: 'stop'}) : btn('Grabar voz', () => act.dubStart(s.id), {kind: 'danger', ic: 'mic'}), el('span', {class: 'working', role: 'status', text: dub.phase === 'counting' ? 'Prepárate…' : dub.statusText || ''})]),
      ...(s.dubbingTracks || []).map((d, k) => el('div', {class: 'row voice'}, [el('span', {class: 'grow', text: `Voz ${k + 1}${d.durationSec ? `, ${Number(d.durationSec).toFixed(1)} s` : ''}`}), btn(d.muted ? 'Sin usar' : 'En la película', () => act.voiceToggle(s.id, d.id), {kind: d.muted ? '' : 'on', 'aria-pressed': String(!d.muted), disabled: active}), kid ? null : btn('Quitar', () => act.voiceRemove(s.id, d.id), {kind: 'quiet', disabled: active})]))]),
    hasVideo ? el('div', {class: 'row stepper'}, [el('span', {text: 'Sonido del video'}), ...[['Apagado', 0], ['Bajo', 0.4], ['Normal', 1]].map(([l, v]) => btn(l, () => act.edit(s.id, {clipVolume: v}), {kind: (s.clipVolume ?? 1) === v ? 'on' : '', 'aria-pressed': String((s.clipVolume ?? 1) === v)}))]) : null,
    el('div', {class: 'group'}, [el('h3', {text: 'Efectos'}), el('p', {class: 'hint', text: 'Entran en el momento de la escena que se ve en la pantalla.'}), el('div', {class: 'chips'}, SFX.map(x => el('button', {type: 'button', class: 'chip', 'data-sfx': x.id, onClick: () => act.sfxAdd(s.id, x.id)}, [el('span', {text: x.label})]))),
      ...sfx.map(e => el('div', {class: 'row'}, [el('span', {class: 'grow', text: `${sfxLabel(e.sfxId)}, a los ${(Number(e.atSec) || 0).toFixed(1)} s`}), btn('Quitar', () => act.sfxRemove(e), {kind: 'quiet'})]))]),
    choice('Música de toda la película', [{id: '', label: 'Sin música'}, ...MUSIC, ...(music && !music.builtin ? [{id: 'own', label: music.label}] : [])], music ? (music.builtin || 'own') : '', act.music),
    el('div', {class: 'row'}, [btn('Usar mi canción', () => file.click(), {ic: 'up'}), file]),
    music ? el('div', {class: 'row stepper'}, [el('span', {text: 'Volumen de la música'}), ...[['Baja', 0.3], ['Media', 0.6], ['Alta', 0.95]].map(([l, v]) => btn(l, () => act.film({musicVolume: v}, true), {kind: state.film.musicVolume === v ? 'on' : '', 'aria-pressed': String(state.film.musicVolume === v)}))]) : null
  ]);
}

function premiere({state, act, cut, exporting}) {
  const kid = state.mode === 'kid'; const review = reviewCut(cut); if (!state.scenes.length) return none(act); const withVideo = cut.segments.filter(s => s.kind === 'video').length;
  return el('div', {}, [
    head('Estreno', `${state.film.title || 'Tu película'} dura ${formatClock(cut.duration)}: ${state.scenes.length} ${state.scenes.length === 1 ? 'escena' : 'escenas'}, ${withVideo} con video.`),
    btn(KID_COPY.watchBtn, act.watch, {kind: 'primary huge', ic: 'play', disabled: Boolean(exporting)}),
    el('div', {class: 'group'}, [el('h3', {text: review.length ? 'Antes del estreno' : 'Lista para estrenar'}), review.length ? el('p', {class: 'hint', text: 'Puedes verla completa aunque falte algo de esto.'}) : null, el('ul', {class: 'review'}, review.slice(0, 60).map(r => el('li', {class: r.level}, [el('span', {class: 'grow', text: r.text}), r.stage ? btn(r.stage === 'takes' ? (kid ? 'Subir' : 'Ir a tomas') : 'Ir a sonido', () => { act.select(r.sceneId); act.stage(r.stage); }) : null])))]),
    el('div', {class: 'group'}, [el('h3', {text: 'Guardar la película en este equipo'}),
      exporting ? el('div', {}, [el('progress', {max: '1', value: String(exporting.p || 0)}), el('p', {class: 'working', role: 'status', text: 'Se está grabando mientras se reproduce. Deja esta ventana a la vista.'}), btn('Cancelar', act.exportCancel)]) : el('div', {}, [el('p', {class: 'hint', text: `Tarda lo mismo que dura: ${formatClock(cut.duration)}. No se sube a ningún lado.`}), btn('Guardar como archivo', act.exportStart, {ic: kid ? 'lock' : 'up'})])]),
    el('div', {class: 'group'}, [el('h3', {text: kid ? '¿Qué te pareció?' : 'Reacciones de la familia'}), el('p', {class: 'hint', text: 'Se pegan en el momento que se ve en la pantalla.'}), el('div', {class: 'chips stickers'}, REACTION_STICKERS.map(x => el('button', {type: 'button', class: 'chip', 'aria-label': `Reacción ${x}`, onClick: () => act.sticker(x)}, [el('span', {text: x})]))), el('p', {class: 'stuck', 'data-panel': 'timecode-pins', text: state.scenes.flatMap(s => (s.pins || []).filter(p => p.kind === 'sticker').map(p => `${p.sticker} escena ${s.order}`)).slice(-12).join('  ')})]),
    kid ? null : el('label', {class: 'row check'}, [el('input', {type: 'checkbox', checked: state.film.subtitles !== false, onChange: e => act.film({subtitles: e.target.checked}, true)}), el('span', {text: 'Mostrar los diálogos como subtítulos'})])
  ]);
}

const VIEWS = {story, cast: renderCast, scenes, takes, edit, sound, premiere};
export const renderStage = ctx => (VIEWS[ctx.state.stage] || story)(ctx);
export function stageProgress(state, cut) {
  const n = state.scenes.length; const vid = cut.segments.filter(s => s.kind === 'video').length; const dub = cut.segments.filter(s => s.dubs?.length).length;
  return {story: n ? `${n} escenas` : 'Empieza aquí', cast: `${state.characters.length}`, scenes: n ? `${n}` : '', takes: n ? `${vid} de ${n}` : '', edit: n ? formatClock(cut.duration) : '', sound: n ? `${dub} con voz` : '', premiere: n && vid === n ? 'Lista' : ''};
}
export {segmentOfScene};
