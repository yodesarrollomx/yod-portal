// M6-05 (R4 + Ataque #18) · YOD Cine — Sala de Estreno a pantalla completa (video + doblaje en escenas sin video + seek trim + Escape)
import {el, sanitizeMediaUrl} from '../lib/estudio-client-core.mjs';
import {resolveSceneVideoSrc} from './sequence-player.mjs';

export function resolveSceneDubbingSrc(scene, apiBase = '') {
  const tracks = Array.isArray(scene?.dubbingTracks) ? scene.dubbingTracks : [];
  if (!tracks.length) return '';
  const latest = tracks[tracks.length - 1];
  const raw = latest?.audioUrl || latest?.audioDataUrl || latest?.mediaUrl || '';
  return sanitizeMediaUrl(raw, {allowDataAudio: true, apiBase});
}

function seekWhenReady(mediaEl, targetSec = 0) {
  if (!mediaEl) return;
  const safe = Math.max(0, Number(targetSec) || 0);
  if ((Number(mediaEl.readyState) || 0) >= 1) {
    try { mediaEl.currentTime = safe; } catch {}
    return;
  }
  mediaEl.addEventListener?.('loadedmetadata', () => {
    try { mediaEl.currentTime = safe; } catch {}
  }, {once: true});
}

export function createPremiereTheaterModal({onClose = null} = {}) {
  const stage = el('div', {class: 'cine-premiere-stage'});
  const videoEl = el('video', {
    'data-slot': 'premiere',
    controls: true,
    playsInline: true,
    hidden: true,
    style: 'width:100%;max-height:58vh;border-radius:14px;background:#090d1a;margin-bottom:10px;'
  });
  const dubAudioEl = el('audio', {
    'data-slot': 'premiere-dub',
    hidden: true,
    preload: 'auto'
  });

  let countdownTimer = null;
  let slideTimer = null;
  let transitionTimer = null;
  let transitionLock = false;
  let activeApiBase = '';
  let currentScenes = [];
  let currentCharacters = [];
  let currentTitle = 'Nuestra Película';
  let currentSlideDurationMs = 3500;
  let sceneIndex = 0;
  let shouldAutoplay = false;
  let currentHasVideo = false;

  function clearTimers() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (slideTimer !== null) {
      clearTimeout(slideTimer);
      slideTimer = null;
    }
    if (transitionTimer !== null) {
      clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    transitionLock = false;
  }

  function releaseMedia() {
    videoEl.pause?.();
    if (typeof videoEl.removeAttribute === 'function') videoEl.removeAttribute('src');
    else if ('src' in videoEl) videoEl.src = '';
    videoEl.load?.();
    videoEl.hidden = true;

    dubAudioEl.pause?.();
    if (typeof dubAudioEl.removeAttribute === 'function') dubAudioEl.removeAttribute('src');
    else if ('src' in dubAudioEl) dubAudioEl.src = '';
    dubAudioEl.load?.();
  }

  function advanceScene() {
    if (transitionLock) return;
    if (sceneIndex + 1 < currentScenes.length) {
      sceneIndex += 1;
      shouldAutoplay = true;
      renderScene({autoplay: true});
    } else {
      shouldAutoplay = false;
      renderCredits();
    }
  }

  function onKeyDown(e) {
    if (backdrop.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }

  videoEl.addEventListener?.('seeked', () => {
    transitionLock = false;
    if (transitionTimer !== null) { clearTimeout(transitionTimer); transitionTimer = null; }
  });
  videoEl.addEventListener?.('playing', () => {
    transitionLock = false;
    if (transitionTimer !== null) { clearTimeout(transitionTimer); transitionTimer = null; }
  });
  videoEl.addEventListener?.('ended', () => advanceScene());
  videoEl.addEventListener?.('timeupdate', () => {
    if (transitionLock) return;
    const sc = currentScenes[sceneIndex];
    const outSec = Number(sc?.trim?.outSec);
    if (Number.isFinite(outSec) && outSec > 0 && videoEl.currentTime >= outSec) {
      videoEl.pause?.();
      dubAudioEl.pause?.();
      advanceScene();
    }
  });
  videoEl.addEventListener?.('play', () => {
    if (dubAudioEl.getAttribute?.('src')) dubAudioEl.play?.()?.catch?.(() => {});
  });
  videoEl.addEventListener?.('pause', () => {
    if (currentHasVideo) dubAudioEl.pause?.();
  });
  dubAudioEl.addEventListener?.('ended', () => {
    if (!currentHasVideo && !backdrop.hidden) advanceScene();
  });

  function renderCredits() {
    clearTimers();
    releaseMedia();
    stage.replaceChildren(
      el('div', {class: 'cine-curtain-banner', text: '👏 ¡FIN DEL ESTRENO!'}),
      el('h2', {style: 'margin:10px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: currentTitle}),
      el('div', {style: 'text-align:center;color:#f5f7fc;margin-bottom:12px;', text: `Protagonizada por: ${currentCharacters.map(c => `${c.avatarIcon} ${c.name}`).join(' · ') || 'Nuestra familia'}`}),
      el('div', {class: 'cine-credits-roll', text: '✨ Hecho en familia con YOD Cine ✨'})
    );
  }

  function renderScene({autoplay = shouldAutoplay} = {}) {
    clearTimers();
    if (!currentScenes.length || sceneIndex >= currentScenes.length) {
      shouldAutoplay = false;
      renderCredits();
      return;
    }
    const sc = currentScenes[sceneIndex];
    const videoSrc = resolveSceneVideoSrc(sc, activeApiBase);
    const dubSrc = resolveSceneDubbingSrc(sc, activeApiBase);
    currentHasVideo = Boolean(videoSrc);

    transitionLock = true;
    transitionTimer = setTimeout(() => { transitionLock = false; transitionTimer = null; }, 450);

    if (videoSrc) {
      const inSec = Number(sc.trim?.inSec || 0);
      videoEl.src = videoSrc;
      videoEl.hidden = false;
      seekWhenReady(videoEl, inSec);
      if (autoplay) videoEl.play?.()?.catch?.(() => {});
    } else {
      videoEl.pause?.();
      if (typeof videoEl.removeAttribute === 'function') videoEl.removeAttribute('src');
      else if ('src' in videoEl) videoEl.src = '';
      videoEl.hidden = true;
    }

    if (dubSrc) {
      dubAudioEl.src = dubSrc;
      dubAudioEl.currentTime = 0;
      if (autoplay) {
        const playResult = dubAudioEl.play?.();
        if (playResult && typeof playResult.catch === 'function') {
          playResult.catch(() => {
            if (!currentHasVideo && !backdrop.hidden) {
              slideTimer = setTimeout(() => {
                transitionLock = false;
                advanceScene();
              }, currentSlideDurationMs);
            }
          });
        }
      }
    } else {
      dubAudioEl.pause?.();
      if (typeof dubAudioEl.removeAttribute === 'function') dubAudioEl.removeAttribute('src');
      else if ('src' in dubAudioEl) dubAudioEl.src = '';
    }

    if (!videoSrc && !dubSrc && autoplay) {
      slideTimer = setTimeout(() => {
        transitionLock = false;
        advanceScene();
      }, currentSlideDurationMs);
    }

    const mediaBlock = videoSrc
      ? videoEl
      : el('div', {class: 'cine-pop', style: 'font-size:2.4rem;text-align:center;margin-bottom:10px;padding:24px 0;'}, [
        el('div', {text: `${sc.place?.icon || '🎬'} ${sc.emotion?.icon || ''}`}),
        dubSrc ? el('div', {class: 'cine-credits-roll', style: 'font-size:1rem;', text: '🎙️ Escuchando tu voz…'}) : null
      ]);

    stage.replaceChildren(
      el('div', {class: 'cine-curtain-banner', text: `🎬 Escena ${sceneIndex + 1} de ${currentScenes.length}`}),
      el('h2', {style: 'margin:12px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: sc.title || `Escena ${sc.order}`}),
      mediaBlock,
      dubAudioEl,
      el('div', {class: 'cine-row', style: 'justify-content:center;'}, [
        el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--ghost',
          disabled: sceneIndex === 0,
          text: '◀ Anterior',
          onClick: () => { sceneIndex = Math.max(0, sceneIndex - 1); renderScene({autoplay: shouldAutoplay}); }
        }),
        el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--gold',
          text: sceneIndex + 1 < currentScenes.length ? 'Siguiente escena ▶' : 'Ver créditos ✨',
          onClick: () => { sceneIndex += 1; renderScene({autoplay: shouldAutoplay}); }
        })
      ])
    );
  }

  function close() {
    shouldAutoplay = false;
    clearTimers();
    releaseMedia();
    backdrop.hidden = true;
    stage.replaceChildren();
    globalThis.document?.removeEventListener?.('keydown', onKeyDown);
    onClose?.();
  }

  const backdrop = el('div', {
    class: 'cine-modal-backdrop',
    hidden: true,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Sala de Estreno'
  }, [
    el('div', {class: 'cine-premiere-box cine-pop'}, [
      stage,
      el('div', {style: 'margin-top:14px;display:flex;justify-content:center;'}, [
        el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--gold',
          text: '✖ Salir del cine',
          onClick: close
        })
      ])
    ])
  ]);

  return {
    element: backdrop,
    getVideoElement: () => videoEl,
    getDubbingAudioElement: () => dubAudioEl,
    open({title = 'Nuestra Película', scenes = [], characters = [], apiBase = '', skipCountdown = false, slideDurationMs = 3500}) {
      clearTimers();
      releaseMedia();
      activeApiBase = apiBase || '';
      currentTitle = title;
      currentScenes = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
      currentCharacters = characters;
      currentSlideDurationMs = Math.max(100, Number(slideDurationMs) || 3500);
      sceneIndex = 0;
      shouldAutoplay = true;
      backdrop.hidden = false;
      globalThis.document?.addEventListener?.('keydown', onKeyDown);

      if (skipCountdown) {
        renderScene({autoplay: true});
        return;
      }
      let count = 3;
      const drawCountdown = () => {
        stage.replaceChildren(
          el('div', {class: 'cine-curtain-banner', text: '🎭 ¡ABRIENDO TELÓN!'}),
          el('h2', {style: 'margin:10px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: title}),
          el('div', {style: 'font-size:3rem;text-align:center;color:#f5f7fc;margin:12px 0;', text: String(count)}),
          el('div', {class: 'cine-credits-roll', text: '¡Prepárense las palomitas!'})
        );
      };
      drawCountdown();
      countdownTimer = setInterval(() => {
        count -= 1;
        if (count > 0) drawCountdown();
        else {
          clearTimers();
          renderScene({autoplay: true});
        }
      }, 650);
    },
    close
  };
}
