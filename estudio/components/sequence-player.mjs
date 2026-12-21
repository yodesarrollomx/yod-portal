// M6-05 · YOD Cine — Reproductor secuencial double-buffer (máx. 2 <video> activos para Chromebook 2.7 GB RAM)
import {KID_COPY, el} from '../lib/estudio-client-core.mjs';

export const MAX_ACTIVE_DECODERS = 2;

/**
 * Controlador puro de doble búfer: nunca mantiene más de 2 slots activos
 * (actual + siguiente) aunque la película tenga 50 o 100 clips.
 */
export function createDoubleBufferState(scenes = []) {
  const ordered = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
  let index = 0;
  let activeSlots = ordered.slice(0, MAX_ACTIVE_DECODERS).map(s => s.id);
  let maxObserved = activeSlots.length;
  const released = [];

  function syncSlots() {
    const nextSlots = ordered.slice(index, index + MAX_ACTIVE_DECODERS).map(s => s.id);
    for (const oldId of activeSlots) {
      if (!nextSlots.includes(oldId)) released.push(oldId);
    }
    activeSlots = nextSlots;
    if (activeSlots.length > maxObserved) maxObserved = activeSlots.length;
  }

  return {
    getCurrent: () => ordered[index] || null,
    getNext: () => ordered[index + 1] || null,
    getIndex: () => index,
    getTotal: () => ordered.length,
    getActiveSlots: () => [...activeSlots],
    getMaxObservedDecoders: () => maxObserved,
    getReleasedIds: () => [...released],
    stepNext() {
      if (index + 1 < ordered.length) {
        index += 1;
        syncSlots();
      }
      return ordered[index] || null;
    },
    stepPrev() {
      if (index > 0) {
        index -= 1;
        syncSlots();
      }
      return ordered[index] || null;
    },
    jumpTo(nextIdx) {
      if (nextIdx >= 0 && nextIdx < ordered.length) {
        index = nextIdx;
        syncSlots();
      }
      return ordered[index] || null;
    }
  };
}

export function renderSequencePlayer({scenes, mode, onOpenPremiere, onUpdateSceneEdit}) {
  const card = el('section', {class: 'cine-card'});
  const ordered = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
  const buf = createDoubleBufferState(ordered);
  const current = buf.getCurrent();

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? '🍿 Tu cine en vivo' : `🍿 Reproductor Double-Buffer (${ordered.length} clips · máx. 2 activos)`}),
    el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--cta',
      disabled: !ordered.length,
      text: KID_COPY.watchBtn,
      onClick: () => onOpenPremiere?.()
    })
  ]));

  if (!current) {
    card.appendChild(el('div', {class: 'cine-muted', text: 'Agrega escenas para ver tu película completa.'}));
    return card;
  }

  // Máximo 2 slots visuales (<video>) en el DOM
  const screen = el('div', {class: 'cine-player-stage'}, [
    el('div', {style: 'font-size:2.4rem;', text: `${current.place?.icon || '🎬'} ${current.emotion?.icon || ''}`}),
    el('strong', {style: 'font-size:1.25rem;', text: `#${current.order} · ${current.title}`}),
    el('div', {class: 'cine-muted', text: `Slot actual + precarga siguiente (${buf.getActiveSlots().length}/2)`})
  ]);
  card.appendChild(screen);

  if (mode === 'director') {
    const inVal = current.trim?.inSec ?? 0;
    const outVal = current.trim?.outSec ?? current.durationSec ?? 10;
    const transSel = el('select', {class: 'cine-input', style: 'width:auto;', onChange: e => onUpdateSceneEdit?.(current.id, {transition: e.target.value})}, [
      el('option', {value: 'cut', text: 'Corte', selected: (current.transition || 'cut') === 'cut'}),
      el('option', {value: 'fade', text: 'Fundido', selected: current.transition === 'fade'}),
      el('option', {value: 'dissolve', text: 'Disolvencia', selected: current.transition === 'dissolve'}),
      el('option', {value: 'cartoon_iris', text: 'Iris caricatura', selected: current.transition === 'cartoon_iris'})
    ]);
    card.appendChild(el('div', {class: 'cine-row', style: 'margin-top:12px;'}, [
      el('span', {class: 'cine-pill', text: `In: ${inVal}s`}),
      el('span', {class: 'cine-pill', text: `Out: ${outVal}s`}),
      transSel
    ]));
  }

  return card;
}
