// M6-05 (R4) · YOD Cine — Reproductor secuencial double-buffer (<=2 <video> con src real, 0 jerga infantil y recorte)
import {KID_COPY, el} from '../lib/estudio-client-core.mjs';

export const MAX_ACTIVE_DECODERS = 2;

export function resolveSceneVideoSrc(scene) {
  if (!scene) return '';
  const takes = Array.isArray(scene.takes) ? scene.takes : [];
  const star = takes.find(t => t.id === scene.activeTakeId) || takes[takes.length - 1] || null;
  if (!star) return '';
  return star.playbackUrl || star.videoUrl || star.mediaUrl || star.objectUrl || '';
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

export function renderSequencePlayer({
  scenes,
  mode,
  selectedSceneId = null,
  onOpenPremiere,
  onUpdateSceneEdit,
  onPlaybackTimeChange
}) {
  const card = el('section', {class: 'cine-card'});
  const ordered = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
  const buf = createDoubleBufferState(ordered);
  if (selectedSceneId) {
    const foundIdx = ordered.findIndex(s => s.id === selectedSceneId);
    if (foundIdx >= 0) buf.jumpTo(foundIdx);
  }

  const slotTitle = el('strong', {style: 'font-size:1.25rem;'});
  const slotIcon = el('div', {style: 'font-size:2.4rem;'});
  const slotMeta = el('div', {class: 'cine-muted'});
  const videoCurrent = el('video', {
    'data-slot': 'current',
    hidden: true,
    controls: true,
    playsInline: true,
    preload: 'auto',
    style: 'width:100%;max-height:360px;border-radius:14px;background:#0d1326;'
  });
  const videoNext = el('video', {
    'data-slot': 'next',
    hidden: true,
    muted: true,
    playsInline: true,
    preload: 'metadata'
  });

  videoCurrent.addEventListener?.('timeupdate', () => {
    const cur = buf.getCurrent();
    if (!cur) return;
    const ms = Math.round((Number(videoCurrent.currentTime) || 0) * 1000);
    onPlaybackTimeChange?.(cur.id, ms);
    const outSec = Number(cur.trim?.outSec);
    if (Number.isFinite(outSec) && outSec > 0 && videoCurrent.currentTime >= outSec) {
      videoCurrent.pause?.();
      if (buf.getIndex() < buf.getTotal() - 1) {
        buf.stepNext();
        syncView();
      }
    }
  });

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

  if (!ordered.length) {
    card.appendChild(el('div', {class: 'cine-muted', text: 'Agrega escenas para ver tu película completa.'}));
    return card;
  }

  const directorWrap = el('div', {class: 'cine-row', style: 'margin-top:12px;', hidden: mode !== 'director'});
  const inInput = el('input', {class: 'cine-input', style: 'width:90px;', type: 'number', min: '0', step: '0.5', 'aria-label': 'Recorte inicio segundos'});
  const outInput = el('input', {class: 'cine-input', style: 'width:90px;', type: 'number', min: '0.5', step: '0.5', 'aria-label': 'Recorte fin segundos'});
  const transSel = el('select', {class: 'cine-input', style: 'width:auto;', onChange: e => {
    const cur = buf.getCurrent();
    if (cur) onUpdateSceneEdit?.(cur.id, {transition: e.target.value});
  }}, [
    el('option', {value: 'cut', text: 'Corte'}),
    el('option', {value: 'fade', text: 'Fundido'}),
    el('option', {value: 'dissolve', text: 'Disolvencia'}),
    el('option', {value: 'cartoon_iris', text: 'Iris caricatura'})
  ]);
  const applyTrimBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--gold',
    text: '✂️ Aplicar recorte',
    onClick: () => {
      const cur = buf.getCurrent();
      if (!cur) return;
      onUpdateSceneEdit?.(cur.id, {trim: {inSec: Number(inInput.value), outSec: Number(outInput.value)}});
    }
  });
  directorWrap.appendChild(el('span', {class: 'cine-pill', text: 'In (s)'}));
  directorWrap.appendChild(inInput);
  directorWrap.appendChild(el('span', {class: 'cine-pill', text: 'Out (s)'}));
  directorWrap.appendChild(outInput);
  directorWrap.appendChild(applyTrimBtn);
  directorWrap.appendChild(transSel);

  const playBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ok',
    text: '▶️ Reproducir',
    onClick: () => {
      const src = resolveSceneVideoSrc(buf.getCurrent());
      if (!src) return;
      if (videoCurrent.paused === false) {
        videoCurrent.pause?.();
        playBtn.textContent = '▶️ Reproducir';
      } else {
        const cur = buf.getCurrent();
        const inSec = Number(cur?.trim?.inSec || 0);
        if (videoCurrent.currentTime < inSec) videoCurrent.currentTime = inSec;
        videoCurrent.play?.()?.catch?.(() => {});
        playBtn.textContent = '⏸️ Pausar';
      }
    }
  });
  const prevBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    text: '◀ Anterior',
    onClick: () => { buf.stepPrev(); syncView(); }
  });
  const nextBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    text: 'Siguiente ▶',
    onClick: () => { buf.stepNext(); syncView(); }
  });

  function syncView() {
    const current = buf.getCurrent();
    const next = buf.getNext();
    if (!current) return;
    const {currentSrc} = syncDoubleBufferVideoSlots({
      currentScene: current,
      nextScene: next,
      currentVideoEl: videoCurrent,
      nextVideoEl: videoNext
    });
    slotIcon.hidden = Boolean(currentSrc);
    slotIcon.textContent = `${current.place?.icon || '🎬'} ${current.emotion?.icon || ''}`;
    slotTitle.textContent = `#${current.order} · ${current.title}`;
    slotMeta.textContent = mode === 'kid'
      ? `Escena ${buf.getIndex() + 1} de ${buf.getTotal()} ✨`
      : `Escena ${buf.getIndex() + 1}/${buf.getTotal()} · Double-buffer (${buf.getActiveSlots().length}/${MAX_ACTIVE_DECODERS})`;
    playBtn.hidden = !currentSrc;
    playBtn.textContent = '▶️ Reproducir';
    prevBtn.disabled = buf.getIndex() === 0;
    nextBtn.disabled = buf.getIndex() >= buf.getTotal() - 1;
    inInput.value = String(current.trim?.inSec ?? 0);
    outInput.value = String(current.trim?.outSec ?? current.durationSec ?? 10);
    outInput.max = String(current.durationSec ?? 10);
    transSel.value = current.transition || 'cut';
    onPlaybackTimeChange?.(current.id, Math.round((Number(current.trim?.inSec) || 0) * 1000));
  }

  const screen = el('div', {class: 'cine-player-stage'}, [slotIcon, videoCurrent, videoNext, slotTitle, slotMeta]);
  card.appendChild(screen);
  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:center;margin-top:10px;'}, [prevBtn, playBtn, nextBtn]));
  if (mode === 'director') card.appendChild(directorWrap);
  syncView();
  return card;
}
