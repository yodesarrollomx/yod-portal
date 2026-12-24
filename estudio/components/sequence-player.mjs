// M6-05 (R4 + Ataque #19) · YOD Cine — Reproductor secuencial double-buffer (<=2 <video> con src seguro, auto-avance y seek limpio)
import {KID_COPY, el, sanitizeMediaUrl} from '../lib/estudio-client-core.mjs';

export const MAX_ACTIVE_DECODERS = 2;

export function resolveSceneVideoSrc(scene, apiBase = '') {
  if (!scene) return '';
  const takes = Array.isArray(scene.takes) ? scene.takes : [];
  const star = takes.find(t => t.id === scene.activeTakeId) || takes[takes.length - 1] || null;
  if (!star) return '';
  const raw = star.playbackUrl || star.videoUrl || star.mediaUrl || star.objectUrl || '';
  return sanitizeMediaUrl(raw, {apiBase});
}

function seekWhenReady(mediaEl, targetSec = 0) {
  if (!mediaEl) return;
  const safe = Math.max(0, Number(targetSec) || 0);
  if (safe <= 0) return;
  if ((Number(mediaEl.readyState) || 0) >= 1) {
    try { mediaEl.currentTime = safe; } catch {}
    return;
  }
  mediaEl.addEventListener?.('loadedmetadata', () => {
    try { mediaEl.currentTime = safe; } catch {}
  }, {once: true});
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

export function syncDoubleBufferVideoSlots({currentScene, nextScene, currentVideoEl, nextVideoEl, apiBase = ''}) {
  const currentSrc = resolveSceneVideoSrc(currentScene, apiBase);
  const nextSrc = resolveSceneVideoSrc(nextScene, apiBase);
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
  apiBase = '',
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

  let advancing = false;

  const advanceOrStop = (wasPlaying) => {
    if (advancing) return;
    if (buf.getIndex() < buf.getTotal() - 1) {
      advancing = true;
      buf.stepNext();
      syncView({autoplay: wasPlaying});
      setTimeout(() => { advancing = false; }, 120);
    } else {
      videoCurrent.pause?.();
      playBtn.textContent = '▶️ Reproducir';
    }
  };

  videoCurrent.addEventListener?.('play', () => { playBtn.textContent = '⏸️ Pausar'; });
  videoCurrent.addEventListener?.('pause', () => { playBtn.textContent = '▶️ Reproducir'; });
  videoCurrent.addEventListener?.('ended', () => advanceOrStop(true));
  videoCurrent.addEventListener?.('timeupdate', () => {
    const cur = buf.getCurrent();
    if (!cur || advancing) return;
    const ms = Math.round((Number(videoCurrent.currentTime) || 0) * 1000);
    onPlaybackTimeChange?.(cur.id, ms);
    const outSec = Number(cur.trim?.outSec);
    if (Number.isFinite(outSec) && outSec > 0 && videoCurrent.currentTime >= outSec) {
      const wasPlaying = videoCurrent.paused === false;
      videoCurrent.pause?.();
      advanceOrStop(wasPlaying);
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
      const cur = buf.getCurrent();
      const src = resolveSceneVideoSrc(cur, apiBase);
      if (!src) return;
      if (videoCurrent.paused === false) {
        videoCurrent.pause?.();
        playBtn.textContent = '▶️ Reproducir';
      } else {
        const inSec = Number(cur?.trim?.inSec || 0);
        if (videoCurrent.currentTime < inSec) seekWhenReady(videoCurrent, inSec);
        videoCurrent.play?.()?.catch?.(() => {});
        playBtn.textContent = '⏸️ Pausar';
      }
    }
  });
  const prevBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    text: '◀ Anterior',
    onClick: () => { advancing = false; buf.stepPrev(); syncView({autoplay: false}); }
  });
  const nextBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    text: 'Siguiente ▶',
    onClick: () => { advancing = false; buf.stepNext(); syncView({autoplay: false}); }
  });

  function syncView({autoplay = false} = {}) {
    const current = buf.getCurrent();
    const next = buf.getNext();
    if (!current) return;
    const {currentSrc} = syncDoubleBufferVideoSlots({
      currentScene: current,
      nextScene: next,
      currentVideoEl: videoCurrent,
      nextVideoEl: videoNext,
      apiBase
    });
    const inSec = Number(current.trim?.inSec || 0);
    if (currentSrc && inSec > 0) seekWhenReady(videoCurrent, inSec);
    if (currentSrc && autoplay) {
      videoCurrent.play?.()?.catch?.(() => {});
      playBtn.textContent = '⏸️ Pausar';
    } else {
      playBtn.textContent = '▶️ Reproducir';
    }
    slotIcon.hidden = Boolean(currentSrc);
    slotIcon.textContent = `${current.place?.icon || '🎬'} ${current.emotion?.icon || ''}`;
    slotTitle.textContent = `#${current.order} · ${current.title}`;
    slotMeta.textContent = mode === 'kid'
      ? `Escena ${buf.getIndex() + 1} de ${buf.getTotal()} ✨`
      : `Escena ${buf.getIndex() + 1}/${buf.getTotal()} · Double-buffer (${buf.getActiveSlots().length}/${MAX_ACTIVE_DECODERS})`;
    playBtn.hidden = !currentSrc;
    prevBtn.disabled = buf.getIndex() === 0;
    nextBtn.disabled = buf.getIndex() >= buf.getTotal() - 1;
    inInput.value = String(current.trim?.inSec ?? 0);
    outInput.value = String(current.trim?.outSec ?? current.durationSec ?? 10);
    outInput.max = String(current.durationSec ?? 10);
    transSel.value = current.transition || 'cut';
    onPlaybackTimeChange?.(current.id, Math.round(inSec * 1000));
  }

  const screen = el('div', {class: 'cine-player-stage'}, [slotIcon, videoCurrent, videoNext, slotTitle, slotMeta]);
  card.appendChild(screen);
  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:center;margin-top:10px;'}, [prevBtn, playBtn, nextBtn]));
  if (mode === 'director') card.appendChild(directorWrap);
  syncView();
  return card;
}
