// YOD Cine · Línea de tiempo: la película entera de un vistazo (actos, video, voces, efectos y música).
import {el} from '../lib/estudio-client-core.mjs';
import {ACTS, activeTake, formatClock} from '../lib/film-cut.mjs';
import {storyThumb} from '../lib/scene-art.mjs';
import {MUSIC, sfxLabel} from '../lib/sound-kit.mjs';

export function createTimeline({onSelect, onSeek, onMove}) {
  const track = el('div', {class: 'tl-inner'}); const headEl = el('div', {class: 'tl-head', 'aria-hidden': 'true'});
  const scroll = el('div', {class: 'tl-scroll'}, [track]); const root = el('section', {class: 'timeline', 'aria-label': 'Línea de tiempo'}, [scroll]);
  let boxes = []; let playingKey = ''; let dragId = null;
  scroll.addEventListener('click', e => { if (e.target.closest('button')) return; const x = e.clientX - track.getBoundingClientRect().left; const b = boxes.find(k => x < k.x + k.w); if (b) onSeek(b.start + Math.max(0, (x - b.x) / b.w) * b.dur); });
  const xOf = t => { const b = boxes.find(k => t < k.start + k.dur) || boxes[boxes.length - 1]; return b ? b.x + Math.min(1, (t - b.start) / b.dur) * b.w : 0; };
  return {
    element: root,
    render({cut, selectedSceneId, mode}) {
      const min = mode === 'kid' ? 84 : 64; const avail = Math.max(200, scroll.clientWidth - 2); const pps = Math.max(9, Math.min(70, avail / Math.max(1, cut.duration)));
      let x = 0; boxes = cut.segments.map(s => { const w = Math.max(s.sceneId ? min : 46, s.dur * pps); const b = {x, w, start: s.start, dur: s.dur, key: s.key, seg: s}; x += w; return b; });
      const row = (cls, kids) => el('div', {class: `tl-row ${cls}`}, kids); const place = b => `left:${b.x.toFixed(1)}px;width:${(b.w - 2).toFixed(1)}px`;
      const groups = []; for (const b of boxes) { const a = b.seg.scene?.actId; if (!a) continue; const g = groups[groups.length - 1]; if (g?.id === a) { g.w = b.x + b.w - g.x; g.sec += b.dur; } else groups.push({id: a, x: b.x, w: b.w, sec: b.dur}); }
      track.style.width = `${x}px`;
      track.replaceChildren(
        row('tl-acts', groups.map(g => { const a = ACTS.find(k => k.id === g.id) || ACTS[0]; return el('div', {class: 'tl-act', style: place(g)}, [el('span', {text: `${a.name}, ${a.role.toLowerCase()} ${formatClock(g.sec)}`})]); })),
        row('tl-video', boxes.map(b => {
          const s = b.seg; if (!s.sceneId) return el('div', {class: 'tl-plain', style: place(b)}, [el('span', {text: {title: 'Título', credits: 'Créditos', leader: '3, 2, 1'}[s.kind]})]);
          const thumb = s.kind === 'video' ? activeTake(s.scene)?.thumbUrl : s.scene.frameThumb;
          const clip = el('button', {type: 'button', class: `tl-clip${s.kind === 'still' ? ' is-still' : ''}`, 'data-scene-id': s.sceneId, 'data-key': s.key, draggable: 'true', 'aria-current': String(s.sceneId === selectedSceneId), 'aria-label': `Escena ${s.number}, ${s.scene.title}, ${s.dur.toFixed(1)} segundos${s.kind === 'still' ? ', sin video' : ''}`, style: `${place(b)};background-image:url(${thumb || storyThumb(s.scene, s.cast)})`,
            onClick: () => onSelect(s.sceneId, true), onDragStart: e => { dragId = s.sceneId; e.dataTransfer?.setData('text/plain', s.sceneId); }, onDragOver: e => { if (dragId) e.preventDefault(); }, onDrop: e => { e.preventDefault(); if (dragId && dragId !== s.sceneId) onMove(dragId, s.sceneId); dragId = null; }}, [el('span', {class: 'tl-n', text: String(s.number)}), el('span', {class: 'tl-name', text: s.scene.title})]);
          return clip;
        })),
        row('tl-voice', boxes.flatMap(b => (b.seg.dubs || []).map(d => { const l = Math.min(b.dur, Number(d.startSec) || 0); const w = Math.min(b.dur - l, Number(d.durationSec) || 1); return el('div', {class: 'tl-bar', style: `left:${(b.x + l / b.dur * b.w).toFixed(1)}px;width:${Math.max(6, w / b.dur * b.w - 2).toFixed(1)}px`, title: d.label || 'Voz'}); }))),
        row('tl-sfx', boxes.flatMap(b => (b.seg.sfx || []).map(e => el('div', {class: 'tl-tick', style: `left:${(b.x + Math.min(1, (Number(e.atSec) || 0) / b.dur) * b.w).toFixed(1)}px`, title: sfxLabel(e.sfxId)})))),
        row('tl-music', cut.musicTrack && x ? [el('div', {class: 'tl-bar', style: `left:0;width:${x - 2}px`}, [el('span', {text: cut.musicTrack.label || MUSIC.find(m => m.id === cut.musicTrack.builtin)?.label || 'Música'})])] : []),
        headEl);
      if (!boxes.length) track.append(el('p', {class: 'tl-empty', text: 'Aquí se arma la película, escena por escena.'}));
      playingKey = '';
    },
    setTime(t, playing) {
      const x = xOf(t); headEl.style.transform = `translateX(${x.toFixed(1)}px)`;
      if (playing) { const v = scroll.scrollLeft; if (x < v + 20 || x > v + scroll.clientWidth - 60) scroll.scrollLeft = Math.max(0, x - 80); }
      const key = boxes.find(k => t < k.start + k.dur)?.key || '';
      if (key !== playingKey) { playingKey = key; track.querySelectorAll('.tl-clip').forEach(n => n.classList.toggle('is-under', n.dataset.key === key)); }
    },
    reveal(sceneId) { const b = boxes.find(k => k.seg.sceneId === sceneId); if (b && (b.x < scroll.scrollLeft || b.x + b.w > scroll.scrollLeft + scroll.clientWidth)) scroll.scrollLeft = Math.max(0, b.x - 60); }
  };
}
