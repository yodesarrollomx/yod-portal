// YOD Cine · Etapa 2, Reparto: quién sale en la película y cómo se ve siempre igual.
import {KID_COPY, el, sanitizePromptText} from '../lib/estudio-client-core.mjs';
import {CAST_COLORS, castColor} from '../lib/scene-art.mjs';
import {btn, field, head, input} from './ui.mjs';

export function characterFrom(name, characters, {hair = '', outfit = ''} = {}) {
  const clean = String(name || '').trim().slice(0, 40); if (!clean) return null;
  const slug = clean.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'personaje';
  let id = slug; for (let n = 2; characters.some(c => c.id === `ch-${id}`); n += 1) id = `${slug}${n}`;
  return {id: `ch-${id}`, handle: `@${id}`, name: clean, avatarIcon: '', colorIndex: characters.length, color: CAST_COLORS[characters.length % CAST_COLORS.length], hairAndEyes: sanitizePromptText(hair || 'ojos expresivos'), outfitFixed: sanitizePromptText(outfit || 'ropa sencilla de colores vivos')};
}

export function renderCast({state, act}) {
  const kid = state.mode === 'kid'; let name = '';
  const add = () => { if (act.addCharacter(name)) name = ''; };
  return el('div', {}, [
    head(kid ? 'Personajes' : 'Reparto', kid ? '¿Quiénes salen en tu película?' : 'Describe a cada personaje una sola vez. Esa descripción viaja a todas sus tomas para que siempre se vea igual.'),
    el('form', {class: 'row add-row', onSubmit: e => { e.preventDefault(); add(); }}, [field('Nombre', input('cast-new', '', v => { name = v; }, {maxlength: '40', placeholder: 'Sofía'})), btn('Agregar personaje', add, {kind: 'primary', ic: 'plus'})]),
    el('ul', {class: 'cast'}, state.characters.map((c, i) => el('li', {}, [
      el('span', {class: 'dot big', style: `background:${castColor(c, c.colorIndex ?? i)}`}),
      el('div', {class: 'grow'}, [
        input(`cast-n-${c.id}`, c.name, v => act.editCharacter(c.id, {name: v.slice(0, 40)}), {'aria-label': 'Nombre', maxlength: '40'}),
        kid ? null : field('Cabello y ojos', input(`cast-h-${c.id}`, c.hairAndEyes, v => act.editCharacter(c.id, {hairAndEyes: sanitizePromptText(v)}))),
        kid ? null : field('Vestuario', input(`cast-o-${c.id}`, c.outfitFixed, v => act.editCharacter(c.id, {outfitFixed: sanitizePromptText(v)})))
      ]),
      kid ? null : btn('Quitar', () => act.removeCharacter(c.id), {kind: 'quiet'})
    ]))),
    el('p', {class: 'hint', text: `${KID_COPY.privacyBadge}: los nombres y las voces se quedan en este equipo.`})
  ]);
}
