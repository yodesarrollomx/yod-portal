// M6-05 (R4) · YOD Cine — Sala de Estreno a pantalla completa (reproducción real <video> + doblaje <audio> + créditos)
import {el} from '../lib/estudio-client-core.mjs';
import {resolveSceneVideoSrc} from './sequence-player.mjs';

export function resolveSceneDubbingSrc(scene) {
  const tracks = Array.isArray(scene?.dubbingTracks) ? scene.dubbingTracks : [];
  if (!tracks.length) return '';
  const latest = tracks[tracks.length - 1];
  return latest?.audioUrl || latest?.audioDataUrl || latest?.mediaUrl || '';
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
  let currentScenes = [];
  let currentCharacters = [];
  let currentTitle = 'Nuestra Película';
  let sceneIndex = 0;
  let shouldAutoplay = false;

  function clearTimers() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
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

  videoEl.addEventListener?.('ended', () => {
    if (sceneIndex + 1 < currentScenes.length) {
      sceneIndex += 1;
      shouldAutoplay = true;
      renderScene({autoplay: true});
    } else {
      shouldAutoplay = false;
      renderCredits();
    }
  });
  videoEl.addEventListener?.('timeupdate', () => {
    const sc = currentScenes[sceneIndex];
    const outSec = Number(sc?.trim?.outSec);
    if (Number.isFinite(outSec) && outSec > 0 && videoEl.currentTime >= outSec) {
      videoEl.pause?.();
      dubAudioEl.pause?.();
      if (sceneIndex + 1 < currentScenes.length) {
        sceneIndex += 1;
        shouldAutoplay = true;
        renderScene({autoplay: true});
      } else {
        shouldAutoplay = false;
        renderCredits();
      }
    }
  });
  videoEl.addEventListener?.('play', () => {
    if (dubAudioEl.getAttribute?.('src')) dubAudioEl.play?.()?.catch?.(() => {});
  });
  videoEl.addEventListener?.('pause', () => {
    dubAudioEl.pause?.();
  });

  function renderCredits() {
    releaseMedia();
    stage.replaceChildren(
      el('div', {class: 'cine-curtain-banner', text: '👏 ¡FIN DEL ESTRENO!'}),
      el('h2', {style: 'margin:10px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: currentTitle}),
      el('div', {style: 'text-align:center;color:#f5f7fc;margin-bottom:12px;', text: `Protagonizada por: ${currentCharacters.map(c => `${c.avatarIcon} ${c.name}`).join(' · ') || 'Nuestra familia'}`}),
      el('div', {class: 'cine-credits-roll', text: '✨ Hecho en familia con YOD Cine ✨'})
    );
  }

  function renderScene({autoplay = shouldAutoplay} = {}) {
    if (!currentScenes.length || sceneIndex >= currentScenes.length) {
      shouldAutoplay = false;
      renderCredits();
      return;
    }
    const sc = currentScenes[sceneIndex];
    const videoSrc = resolveSceneVideoSrc(sc);
    const dubSrc = resolveSceneDubbingSrc(sc);

    if (videoSrc) {
      videoEl.src = videoSrc;
      videoEl.hidden = false;
      videoEl.currentTime = Number(sc.trim?.inSec || 0);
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
      if (autoplay && videoSrc) dubAudioEl.play?.()?.catch?.(() => {});
    } else {
      dubAudioEl.pause?.();
      if (typeof dubAudioEl.removeAttribute === 'function') dubAudioEl.removeAttribute('src');
      else if ('src' in dubAudioEl) dubAudioEl.src = '';
    }

    const mediaBlock = videoSrc
      ? videoEl
      : el('div', {style: 'font-size:2.4rem;text-align:center;margin-bottom:10px;', text: `${sc.place?.icon || '🎬'} ${sc.emotion?.icon || ''}`});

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
    open({title = 'Nuestra Película', scenes = [], characters = [], skipCountdown = false}) {
      clearTimers();
      releaseMedia();
      currentTitle = title;
      currentScenes = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
      currentCharacters = characters;
      sceneIndex = 0;
      shouldAutoplay = true;
      backdrop.hidden = false;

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
