// M6-05 · YOD Cine — Sala de Estreno a pantalla completa (telón, cuenta regresiva y créditos animados)
import {el} from '../lib/estudio-client-core.mjs';

export function createPremiereTheaterModal() {
  const stage = el('div', {class: 'cine-premiere-stage'});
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
          onClick: () => { backdrop.hidden = true; }
        })
      ])
    ])
  ]);

  return {
    element: backdrop,
    open({title = 'Nuestra Película', scenes = [], characters = []}) {
      backdrop.hidden = false;
      stage.replaceChildren(
        el('div', {class: 'cine-curtain-banner', text: '🎭 ¡ABRIENDO TELÓN!'}),
        el('h2', {style: 'margin:10px 0;font-family:var(--font-display);color:#ffc93c;text-align:center;', text: title}),
        el('div', {style: 'text-align:center;color:#f5f7fc;margin-bottom:12px;', text: `${scenes.length} escenas · Protagonizada por: ${characters.map(c => `${c.avatarIcon} ${c.name}`).join(' · ') || 'Nuestra familia'}`}),
        el('div', {class: 'cine-credits-roll', text: '✨ Hecho en familia con YOD Cine ✨'})
      );
    },
    close() {
      backdrop.hidden = true;
    }
  };
}
