// M6-05 (endurecido Ola 3) · YOD Cine — Sala de Estreno a pantalla completa (telón, cuenta regresiva, avance de escenas y créditos)
import {el} from '../lib/estudio-client-core.mjs';

export function createPremiereTheaterModal() {
  const stage = el('div', {class: 'cine-premiere-stage'});
  let countdownTimer = null;
  let currentScenes = [];
  let currentCharacters = [];
  let currentTitle = 'Nuestra Película';
  let sceneIndex = 0;

  function clearTimers() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function renderCredits() {
    stage.replaceChildren(
      el('div', {class: 'cine-curtain-banner', text: '👏 ¡FIN DEL ESTRENO!'}),
      el('h2', {style: 'margin:10px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: currentTitle}),
      el('div', {style: 'text-align:center;color:#f5f7fc;margin-bottom:12px;', text: `Protagonizada por: ${currentCharacters.map(c => `${c.avatarIcon} ${c.name}`).join(' · ') || 'Nuestra familia'}`}),
      el('div', {class: 'cine-credits-roll', text: '✨ Hecho en familia con YOD Cine ✨'})
    );
  }

  function renderScene() {
    if (!currentScenes.length || sceneIndex >= currentScenes.length) {
      renderCredits();
      return;
    }
    const sc = currentScenes[sceneIndex];
    stage.replaceChildren(
      el('div', {class: 'cine-curtain-banner', text: `🎬 Escena ${sceneIndex + 1} de ${currentScenes.length}`}),
      el('h2', {style: 'margin:12px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: sc.title || `Escena ${sc.order}`}),
      el('div', {style: 'font-size:2.4rem;text-align:center;margin-bottom:10px;', text: `${sc.place?.icon || '🎬'} ${sc.emotion?.icon || ''}`}),
      el('div', {class: 'cine-row', style: 'justify-content:center;'}, [
        el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--ghost',
          disabled: sceneIndex === 0,
          text: '◀ Anterior',
          onClick: () => { sceneIndex = Math.max(0, sceneIndex - 1); renderScene(); }
        }),
        el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--gold',
          text: sceneIndex + 1 < currentScenes.length ? 'Siguiente escena ▶' : 'Ver créditos ✨',
          onClick: () => { sceneIndex += 1; renderScene(); }
        })
      ])
    );
  }

  function close() {
    clearTimers();
    backdrop.hidden = true;
    stage.replaceChildren();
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
    open({title = 'Nuestra Película', scenes = [], characters = [], skipCountdown = false}) {
      clearTimers();
      currentTitle = title;
      currentScenes = [...scenes].sort((a, b) => (a.order || 0) - (b.order || 0));
      currentCharacters = characters;
      sceneIndex = 0;
      backdrop.hidden = false;

      if (skipCountdown) {
        renderScene();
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
          renderScene();
        }
      }, 650);
    },
    close
  };
}
