// YOD Cine · Piezas de pantalla compartidas (0 innerHTML)
import {el} from '../lib/estudio-client-core.mjs';
const PATHS = {
  play: 'M7 4.5v15l12-7.5z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', start: 'M6 5h2.5v14H6zM19 5v14L9.5 12z', next: 'M15.5 5H18v14h-2.5zM5 5v14l9.5-7z', prev: 'M6 5h2.5v14H6zM19 5v14L9.5 12z',
  full: 'M4 4h6v2.5H6.5V10H4zM14 4h6v6h-2.5V6.5H14zM4 14h2.5v3.5H10V20H4zM17.5 14H20v6h-6v-2.5h3.5z', close: 'M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11.5H8a4 4 0 0 0 8 0h2.5a6.5 6.5 0 0 1-5.2 6.3V21h-2.6v-3.2a6.5 6.5 0 0 1-5.2-6.3z', stop: 'M6 6h12v12H6z', plus: 'M10.8 5h2.4v5.8H19v2.4h-5.8V19h-2.4v-5.8H5v-2.4h5.8z', lock: 'M8 10V7.5a4 4 0 0 1 8 0V10h2v10H6V10zm2.2 0h3.6V7.6a1.8 1.8 0 0 0-3.6 0z', star: 'm12 3.5 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 17l-5.4 3 1.2-6-4.5-4.2 6.1-.7z', up: 'M12 4l7 7h-4.4v9H9.4v-9H5z'
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', PATHS[name] || ''); s.appendChild(p); return s;
}
export function btn(label, onClick, {kind = '', ic = null, ...attrs} = {}) {
  return el('button', {type: 'button', class: `btn ${kind}`.trim(), onClick, ...attrs}, [ic ? icon(ic) : null, label ? el('span', {text: label}) : null]);
}
export const field = (label, control, hint = '') => el('label', {class: 'field'}, [el('span', {class: 'field-label', text: label}), control, hint ? el('span', {class: 'hint', text: hint}) : null]);
export const input = (key, value, onInput, attrs = {}) => { const n = el(attrs.rows ? 'textarea' : 'input', {class: 'cine-input', 'data-k': key, maxlength: '160', ...attrs, onInput: e => onInput(e.target.value)}); n.value = value ?? ''; return n; };
export const head = (title, lead) => el('div', {class: 'panel-head'}, [el('h2', {text: title}), lead ? el('p', {text: lead}) : null]);
export const choice = (label, items, active, onPick, {multi = false} = {}) => el('fieldset', {class: 'choice'}, [
  el('legend', {text: label}),
  el('div', {class: 'chips'}, items.map(it => el('button', {type: 'button', class: 'chip', 'aria-pressed': String(multi ? active.includes(it.id) : it.id === active), onClick: () => onPick(it.id)}, [it.dot ? el('i', {class: 'dot', style: `background:${it.dot}`}) : null, el('span', {text: it.label})])))
]);
export function filePicker(accept, onFiles, {multiple = false} = {}) {
  const f = el('input', {type: 'file', accept, multiple, hidden: true, onChange: e => { const files = [...(e.target.files || [])]; e.target.value = ''; if (files.length) onFiles(files); }});
  return f;
}
