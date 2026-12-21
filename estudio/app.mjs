// M6-01..M6-04 · YOD Cine — Shell interactivo Olas 1+2 (Modo Niño 5+ y Director con Candado Parental)
import {KID_COPY, canPerformClientAction, el} from './lib/estudio-client-core.mjs';
import {createParentalGateModal} from './components/parental-gate.mjs';
import {renderCastingStudio} from './components/casting-studio.mjs';
import {renderVoiceStampCreator} from './components/voice-stamp-creator.mjs';
import {reorderSceneArray, renderStoryboardBoard} from './components/storyboard-board.mjs';
import {renderTakeStudio} from './components/take-studio.mjs';

const DEMO_PARENT_PIN = '1234';

const appState = {
  mode: 'kid',
  parentalUnlocked: false,
  notice: '',
  conflictMessage: '',
  revision: 1,
  activeAvatarId: 'ch-leo',
  selectedSceneId: null,
  filters: {actId: 'all', characterId: 'all', status: 'all'},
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
    if (!check.ok) { gateModal.open(); return; }
  }
  appState.mode = targetMode;
  if (targetMode === 'kid') appState.parentalUnlocked = false;
  appState.notice = '';
  render();
}

function tryDeleteScene(sceneId) {
  const check = canPerformClientAction({mode: appState.mode, action: 'delete_scene', parentalUnlocked: appState.parentalUnlocked});
  if (!check.ok) { appState.notice = check.message; render(); return; }
  appState.scenes = appState.scenes.filter(s => s.id !== sceneId).map((s, idx) => ({...s, order: idx + 1}));
  if (appState.selectedSceneId === sceneId) appState.selectedSceneId = null;
  appState.revision += 1;
  render();
}

function render() {
  document.documentElement.setAttribute('data-mode', appState.mode);
  root.replaceChildren();
  const activeAvatar = appState.characters.find(c => c.id === appState.activeAvatarId) || appState.characters[0];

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

  if (appState.notice) root.appendChild(el('div', {class: 'cine-card cine-pop', role: 'status', text: appState.notice}));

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
      const newId = `sc-${String(order).padStart(3, '0')}`;
      appState.scenes = [
        ...appState.scenes,
        {
          id: newId,
          actId: order <= 15 ? 'act-1' : order <= 40 ? 'act-2' : 'act-3',
          order,
          title: payload.spokenText.trim() || `${payload.place.icon} ${payload.place.label} · ${payload.emotion.icon}`,
          place: payload.place,
          emotion: payload.emotion,
          shot: payload.shot,
          durationSec: 10,
          status: 'libre',
          ownerAvatarId: activeAvatar?.id || null,
          characterRefs: payload.selectedCharIds,
          charNames: appState.characters.filter(c => payload.selectedCharIds.includes(c.id)).map(c => `${c.avatarIcon} ${c.name}`),
          takes: [],
          activeTakeId: null,
          compiledPrompt: payload.compiledPrompt
        }
      ];
      appState.selectedSceneId = newId;
      appState.revision += 1;
      appState.notice = `🎉 ¡Escena ${order} lista!`;
      render();
    }
  }));

  root.appendChild(renderStoryboardBoard({
    scenes: appState.scenes,
    characters: appState.characters,
    activeAvatar,
    mode: appState.mode,
    selectedSceneId: appState.selectedSceneId,
    filters: appState.filters,
    conflictMessage: appState.conflictMessage,
    onSelectScene: id => { appState.selectedSceneId = id; render(); },
    onMoveScene: (fromIdx, toIdx) => {
      appState.scenes = reorderSceneArray(appState.scenes, fromIdx, toIdx);
      appState.revision += 1;
      appState.notice = '✨ ¡Orden actualizado!';
      render();
    },
    onClaimScene: (sceneId, avatarId) => {
      appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, ownerAvatarId: avatarId, status: s.status === 'libre' ? 'tomada' : s.status} : s);
      appState.revision += 1;
      render();
    },
    onFilterChange: next => { appState.filters = next; render(); },
    onResolveConflict: () => { appState.conflictMessage = ''; render(); },
    onDeleteScene: tryDeleteScene
  }));

  const selIdx = appState.scenes.findIndex(s => s.id === appState.selectedSceneId);
  if (selIdx >= 0) {
    root.appendChild(renderTakeStudio({
      scene: appState.scenes[selIdx],
      previousScene: selIdx > 0 ? appState.scenes[selIdx - 1] : null,
      characters: appState.characters,
      mode: appState.mode,
      onAppendTake: (sceneId, takeData) => {
        appState.scenes = appState.scenes.map(s => {
          if (s.id !== sceneId) return s;
          const num = (s.takes?.length || 0) + 1;
          const takeId = `tk-${sceneId}-${String(num).padStart(2, '0')}`;
          const nextTakes = [...(s.takes || []), {id: takeId, number: num, ...takeData}];
          return {...s, takes: nextTakes, activeTakeId: s.activeTakeId || takeId, status: s.status === 'libre' ? 'en_revision' : s.status};
        });
        appState.revision += 1;
        render();
      },
      onSelectStar: (sceneId, takeId) => {
        appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, activeTakeId: takeId} : s);
        appState.revision += 1;
        render();
      }
    }));
  }
}

render();
