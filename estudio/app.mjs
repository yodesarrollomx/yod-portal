// M6-01/M6-02 · YOD Cine — Shell interactivo Ola 1 (Modo Niño 5+ y Modo Director con Candado Parental)
import {KID_COPY, canPerformClientAction, el} from './lib/estudio-client-core.mjs';
import {createParentalGateModal} from './components/parental-gate.mjs';
import {renderCastingStudio} from './components/casting-studio.mjs';
import {renderVoiceStampCreator} from './components/voice-stamp-creator.mjs';

const DEMO_PARENT_PIN = '1234';

const appState = {
  mode: 'kid',
  parentalUnlocked: false,
  notice: '',
  characters: [
    {
      id: 'ch-leo',
      handle: '@leo',
      name: 'Leo',
      avatarIcon: '🚀',
      hairAndEyes: 'cabello castaño en mechones suaves y ojos café luminosos',
      outfitFixed: 'chamarra azul cielo con parches dorados y tenis coral'
    },
    {
      id: 'ch-mia',
      handle: '@mia',
      name: 'Mía',
      avatarIcon: '🌟',
      hairAndEyes: 'coletas alegres y ojos brillantes',
      outfitFixed: 'vestido esmeralda con estrella dorada y botas coral'
    }
  ],
  scenes: []
};

const root = document.getElementById('app');

const gateModal = createParentalGateModal({
  onVerify: pin => {
    if (pin !== DEMO_PARENT_PIN) return false;
    appState.parentalUnlocked = true;
    appState.mode = 'director';
    appState.notice = 'Modo Director desbloqueado.';
    render();
    return true;
  }
});
document.body.appendChild(gateModal.element);

function switchMode(targetMode) {
  if (targetMode === 'director' && appState.mode === 'kid') {
    const check = canPerformClientAction({mode: appState.mode, action: 'switch_to_director', parentalUnlocked: appState.parentalUnlocked});
    if (!check.ok) {
      gateModal.open();
      return;
    }
  }
  appState.mode = targetMode;
  if (targetMode === 'kid') appState.parentalUnlocked = false;
  appState.notice = '';
  render();
}

function tryDeleteScene(sceneId) {
  const check = canPerformClientAction({mode: appState.mode, action: 'delete_scene', parentalUnlocked: appState.parentalUnlocked});
  if (!check.ok) {
    appState.notice = check.message;
    render();
    return;
  }
  appState.scenes = appState.scenes.filter(s => s.id !== sceneId).map((s, idx) => ({...s, order: idx + 1}));
  render();
}

function render() {
  document.documentElement.setAttribute('data-mode', appState.mode);
  root.replaceChildren();

  const topbar = el('header', {class: 'cine-topbar'}, [
    el('div', {class: 'cine-brand'}, [
      el('span', {text: appState.mode === 'kid' ? '🌈' : '🎬'}),
      el('span', {text: appState.mode === 'kid' ? KID_COPY.appTitle : 'YOD Cine · Director Pro'}),
      el('span', {class: 'cine-badge', text: KID_COPY.privacyBadge})
    ]),
    el('div', {class: 'cine-row'}, [
      appState.mode === 'kid'
        ? el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', text: KID_COPY.unlockParentBtn, onClick: () => switchMode('director')})
        : el('button', {type: 'button', class: 'cine-btn cine-btn--gold', text: '🌈 Volver a Modo Niño', onClick: () => switchMode('kid')})
    ])
  ]);
  root.appendChild(topbar);

  if (appState.notice) {
    root.appendChild(el('div', {class: 'cine-card cine-pop', role: 'status', text: appState.notice}));
  }

  root.appendChild(renderCastingStudio({
    characters: appState.characters,
    mode: appState.mode,
    onAddCharacter: ch => {
      appState.characters = [...appState.characters, ch];
      appState.notice = `✨ Personaje ${ch.name} agregado (${ch.handle}).`;
      render();
    }
  }));

  root.appendChild(renderVoiceStampCreator({
    characters: appState.characters,
    mode: appState.mode,
    onCreateScene: payload => {
      const order = appState.scenes.length + 1;
      appState.scenes = [
        ...appState.scenes,
        {
          id: `sc-${String(order).padStart(3, '0')}`,
          order,
          title: payload.spokenText.trim() || `${payload.place.icon} ${payload.place.label} · ${payload.emotion.icon}`,
          place: payload.place,
          emotion: payload.emotion,
          shot: payload.shot,
          charNames: appState.characters.filter(c => payload.selectedCharIds.includes(c.id)).map(c => `${c.avatarIcon} ${c.name}`),
          compiledPrompt: payload.compiledPrompt
        }
      ];
      appState.notice = `🎉 ¡Escena ${order} lista!`;
      render();
    }
  }));

  const scenesCard = el('section', {class: 'cine-card'}, [
    el('h2', {style: 'margin:0 0 12px;font-family:var(--font-display);', text: `🎞️ ${KID_COPY.scenesHeading} (${appState.scenes.length})`})
  ]);
  if (!appState.scenes.length) {
    scenesCard.appendChild(el('div', {class: 'cine-muted', text: 'Toca las estampas de arriba para crear tu primera escena.'}));
  } else {
    const grid = el('div', {class: 'cine-scene-list'}, appState.scenes.map(sc => {
      const tile = el('article', {class: 'cine-scene-tile cine-pop'}, [
        el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
          el('strong', {text: `#${sc.order} · ${sc.title}`}),
          el('span', {text: `${sc.shot.icon} ${sc.emotion.icon}`})
        ]),
        el('div', {class: 'cine-muted', text: sc.charNames.join(' · ') || 'Sin personajes'})
      ]);
      if (appState.mode === 'director') {
        tile.appendChild(el('div', {class: 'cine-prompt-box', text: sc.compiledPrompt}));
        tile.appendChild(el('button', {
          type: 'button',
          class: 'cine-btn cine-btn--cta',
          text: 'Quitar escena',
          onClick: () => tryDeleteScene(sc.id)
        }));
      }
      return tile;
    }));
    scenesCard.appendChild(grid);
  }
  root.appendChild(scenesCard);
}

render();
