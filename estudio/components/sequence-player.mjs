// M6-05 · Contrato de doble búfer (<=2 videos). La reproducción vive en lib/film-engine.mjs.
import {activeTake, takeSrc} from '../lib/film-cut.mjs';

export const MAX_ACTIVE_DECODERS = 2;

export function resolveSceneVideoSrc(scene) {
  return takeSrc(activeTake(scene));
}

function assignVideoSlotSrc(videoEl, src, {isCurrent = false} = {}) {
  if (!videoEl) return;
  if (src) {
    if (videoEl.getAttribute?.('src') !== src && videoEl.src !== src) {
      videoEl.src = src;
      videoEl.load?.();
    }
    videoEl.hidden = !isCurrent;
  } else {
    videoEl.pause?.();
    if (typeof videoEl.removeAttribute === 'function') videoEl.removeAttribute('src');
    else if ('src' in videoEl) videoEl.src = '';
    videoEl.load?.();
    videoEl.hidden = true;
  }
}

export function syncDoubleBufferVideoSlots({currentScene, nextScene, currentVideoEl, nextVideoEl}) {
  const currentSrc = resolveSceneVideoSrc(currentScene);
  const nextSrc = resolveSceneVideoSrc(nextScene);
  assignVideoSlotSrc(currentVideoEl, currentSrc, {isCurrent: true});
  assignVideoSlotSrc(nextVideoEl, nextSrc, {isCurrent: false});
  return {currentSrc, nextSrc};
}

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

