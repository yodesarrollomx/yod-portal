// M6-01..M6-06 (R4) · YOD Cine — Shell completo (persistencia recarga, audio doblaje real, timecodeMs en stickers, 0 PIN en cliente)
import {KID_COPY, canPerformClientAction, el} from './lib/estudio-client-core.mjs';
import {
  appendSceneToState,
  applyRegeneratedLastFrameInState,
  attachDubbingTrackToState,
  createInitialEstudioState,
  deleteSceneFromState,
  loadEstudioStateSnapshot,
  moveSceneInState,
  saveEstudioStateSnapshot,
  undoLastMoveInState,
  updateSceneTrimInState
} from './lib/estudio-state.mjs';
import {createParentalGateModal} from './components/parental-gate.mjs';
import {renderCastingStudio} from './components/casting-studio.mjs';
import {renderVoiceStampCreator} from './components/voice-stamp-creator.mjs';
import {renderStoryboardBoard} from './components/storyboard-board.mjs';
import {regenerateTakeLastFrameAfterTrim, renderTakeStudio} from './components/take-studio.mjs';
import {renderSequencePlayer} from './components/sequence-player.mjs';
import {renderDubbingBooth, uploadDubbingAudio} from './components/dubbing-booth.mjs';
import {createPremiereTheaterModal} from './components/premiere-theater.mjs';
import {renderTimecodePins} from './components/timecode-pins.mjs';

const API_BASE = globalThis.YOD_ESTUDIO_API_BASE || '';
const PROJECT_ID = globalThis.YOD_ESTUDIO_PROJECT_ID || '';

const appState = loadEstudioStateSnapshot() || createInitialEstudioState();
const takeFilesByTakeId = new Map();

function isParentalUnlocked() {
  if (!appState.parentalToken || !appState.parentalExpiresAt) return false;
  if (Date.now() >= appState.parentalExpiresAt) {
    appState.parentalToken = null;
    appState.parentalExpiresAt = 0;
    return false;
  }
  return true;
}

async function verifyParentalPinOnServer(pin) {
  if (!API_BASE || !PROJECT_ID || typeof fetch !== 'function') {
    return {ok: false, reason: 'unavailable'};
  }
  const authToken = globalThis.YOD_ESTUDIO_SESSION_TOKEN || '';
  if (!authToken) return {ok: false, reason: 'unavailable'};
  try {
    const resp = await fetch(`${API_BASE}/estudio/parental/verify`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`},
      body: JSON.stringify({projectId: PROJECT_ID, pin})
    });
    if (!resp.ok) return {ok: false, reason: resp.status === 403 ? 'invalid' : 'unavailable'};
    const data = await resp.json();
    if (!data?.ok || !data?.parentalToken) return {ok: false, reason: 'unavailable'};
    appState.parentalToken = data.parentalToken;
    appState.parentalExpiresAt = Number(data.expiresAt) || (Date.now() + 10 * 60 * 1000);
    appState.mode = 'director';
    appState.notice = 'Modo Director desbloqueado.';
    render();
    return {ok: true};
  } catch {
    return {ok: false, reason: 'unavailable'};
  }
}

const root = document.getElementById('app');
const gateModal = createParentalGateModal({onVerifyAsync: verifyParentalPinOnServer});
const premiereModal = createPremiereTheaterModal();
document.body.appendChild(gateModal.element);
document.body.appendChild(premiereModal.element);

function switchMode(targetMode) {
  if (targetMode === 'director' && appState.mode === 'kid') {
    const check = canPerformClientAction({mode: appState.mode, action: 'switch_to_director', parentalUnlocked: isParentalUnlocked()});
    if (!check.ok) { gateModal.open(); return; }
  }
  appState.mode = targetMode;
  if (targetMode === 'kid') {
    appState.parentalToken = null;
    appState.parentalExpiresAt = 0;
  }
  appState.notice = '';
  render();
}

function tryDeleteScene(sceneId) {
  const check = canPerformClientAction({mode: appState.mode, action: 'delete_scene', parentalUnlocked: isParentalUnlocked()});
  if (!check.ok) { appState.notice = check.message; render(); return; }
  deleteSceneFromState(appState, sceneId);
  render();
}

async function triggerFrameRegeneration(sceneId, takeId) {
  const scene = appState.scenes.find(s => s.id === sceneId);
  const take = scene?.takes?.find(t => t.id === takeId);
  const file = takeFilesByTakeId.get(takeId) || null;
  if (!scene || !take || !file) {
    appState.notice = '⚠️ Recorte guardado; vuelve a abrir el video local para actualizar su último cuadro.';
    render();
    return;
  }
  const authToken = globalThis.YOD_ESTUDIO_SESSION_TOKEN || '';
  const regen = await regenerateTakeLastFrameAfterTrim({
    scene,
    take,
    file,
    trimOutSec: scene.trim?.outSec ?? scene.durationSec,
    apiBase: API_BASE,
    projectId: PROJECT_ID,
    authToken,
    expectedRevision: appState.revision
  });
  if (regen.ok) {
    applyRegeneratedLastFrameInState(appState, sceneId, takeId, regen);
    appState.notice = regen.persisted
      ? '🔄 Último cuadro actualizado y guardado tras el recorte.'
      : '🔄 Último cuadro actualizado localmente tras el recorte.';
  } else {
    appState.notice = '⚠️ No pudimos regenerar el último cuadro todavía.';
  }
  render();
}

function render() {
  saveEstudioStateSnapshot(appState);
  document.documentElement.setAttribute('data-mode', appState.mode);
  root.replaceChildren();
  const activeAvatar = appState.characters.find(c => c.id === appState.activeAvatarId) || appState.characters[0];

  root.appendChild(el('header', {class: 'cine-topbar'}, [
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
  ]));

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
      const created = appendSceneToState(appState, payload, activeAvatar);
      appState.notice = `🎉 ¡Escena ${created.order} lista!`;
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
    page: appState.page,
    canUndo: appState.undoStack.length > 0,
    conflictMessage: appState.conflictMessage,
    onSelectScene: id => { appState.selectedSceneId = id; render(); },
    onPageChange: nextPage => { appState.page = nextPage; render(); },
    onMoveScene: (fromIdx, toIdx) => {
      if (moveSceneInState(appState, fromIdx, toIdx)) {
        appState.notice = '✨ ¡Orden actualizado!';
        render();
      }
    },
    onUndoMove: () => {
      const undone = undoLastMoveInState(appState);
      if (undone.ok) {
        appState.notice = '↩️ ¡Regresamos al orden anterior!';
        render();
      }
    },
    onClaimScene: (sceneId, avatarId) => {
      appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, ownerAvatarId: avatarId, status: s.status === 'libre' ? 'tomada' : s.status} : s);
      appState.revision += 1;
      render();
    },
    onFilterChange: next => { appState.filters = next; appState.page = 0; render(); },
    onResolveConflict: () => { appState.conflictMessage = ''; render(); },
    onDeleteScene: tryDeleteScene
  }));

  root.appendChild(renderSequencePlayer({
    scenes: appState.scenes,
    mode: appState.mode,
    selectedSceneId: appState.selectedSceneId,
    onOpenPremiere: () => premiereModal.open({title: 'Nuestra Película Familiar', scenes: appState.scenes, characters: appState.characters}),
    onPlaybackTimeChange: (_sceneId, ms) => { appState.currentTimecodeMs = ms; },
    onUpdateSceneEdit: async (sceneId, patch) => {
      if (patch?.trim) {
        const trimmed = updateSceneTrimInState(appState, sceneId, patch.trim);
        if (!trimmed.ok) {
          appState.notice = '⚠️ Recorte inválido (verifica In < Out <= duración).';
          render();
          return;
        }
        if (trimmed.changed && trimmed.scene.activeTakeId) {
          await triggerFrameRegeneration(sceneId, trimmed.scene.activeTakeId);
          return;
        }
      } else {
        appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, ...patch} : s);
        appState.revision += 1;
      }
      render();
    }
  }));

  const selIdx = appState.scenes.findIndex(s => s.id === appState.selectedSceneId);
  const selectedScene = selIdx >= 0 ? appState.scenes[selIdx] : null;
  if (selectedScene) {
    root.appendChild(renderTakeStudio({
      scene: selectedScene,
      previousScene: selIdx > 0 ? appState.scenes[selIdx - 1] : null,
      characters: appState.characters,
      mode: appState.mode,
      apiBase: API_BASE,
      projectId: PROJECT_ID,
      authToken: globalThis.YOD_ESTUDIO_SESSION_TOKEN || '',
      onAppendTake: (sceneId, takeData) => {
        const {localFile, ...serializableTake} = takeData || {};
        let assignedId = null;
        appState.scenes = appState.scenes.map(s => {
          if (s.id !== sceneId) return s;
          const num = (s.takes?.reduce((m, t) => Math.max(m, Number(t.number) || 0), 0) || 0) + 1;
          assignedId = `tk-${sceneId}-${String(num).padStart(2, '0')}`;
          const nextTakes = [...(s.takes || []), {id: assignedId, number: num, ...serializableTake}];
          return {...s, takes: nextTakes, activeTakeId: s.activeTakeId || assignedId, status: s.status === 'libre' ? 'en_revision' : s.status};
        });
        if (localFile && assignedId) takeFilesByTakeId.set(assignedId, localFile);
        appState.revision += 1;
        render();
      },
      onSelectStar: (sceneId, takeId) => {
        appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, activeTakeId: takeId} : s);
        appState.revision += 1;
        render();
      },
      onRegenerateFrame: triggerFrameRegeneration
    }));

    root.appendChild(renderDubbingBooth({
      scene: selectedScene,
      mode: appState.mode,
      onSfxEvent: ev => {
        appState.audio = {
          ...(appState.audio || {musicTracks: [], dubbingTracks: [], sfxEvents: []}),
          sfxEvents: [...(appState.audio?.sfxEvents || []), ev]
        };
        saveEstudioStateSnapshot(appState);
        appState.notice = `🔊 Sonido ${ev.label} agregado.`;
      },
      onDubbingSaved: async (sceneId, dubbingData) => {
        const expectedServerRev = appState.revision;
        const attached = attachDubbingTrackToState(appState, sceneId, dubbingData);
        if (!attached.ok) return;
        appState.notice = '🎙️ ¡Voz familiar guardada!';
        render();
        const authToken = globalThis.YOD_ESTUDIO_SESSION_TOKEN || '';
        if (API_BASE && PROJECT_ID && authToken && dubbingData?.audioDataUrl) {
          const uploaded = await uploadDubbingAudio({
            projectId: PROJECT_ID,
            sceneId,
            expectedRevision: expectedServerRev,
            audioDataUrl: dubbingData.audioDataUrl,
            mimeType: dubbingData.mimeType,
            label: dubbingData.label,
            apiBase: API_BASE,
            authToken
          });
          if (uploaded.persisted && uploaded.track?.mediaUrl) {
            appState.scenes = appState.scenes.map(s => s.id !== sceneId ? s : {
              ...s,
              dubbingTracks: (s.dubbingTracks || []).map(tr => tr.id === attached.track.id ? {...tr, mediaUrl: uploaded.track.mediaUrl, storedFileName: uploaded.track.storedFileName} : tr)
            });
            if (Number.isInteger(uploaded.revision)) appState.revision = uploaded.revision;
            appState.notice = '🎙️ ¡Voz familiar guardada y respaldada!';
            render();
          }
        }
      }
    }));

    root.appendChild(renderTimecodePins({
      scene: selectedScene,
      mode: appState.mode,
      getCurrentTimecodeMs: () => appState.currentTimecodeMs,
      onAddPin: (sceneId, pin) => {
        appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, pins: [...(s.pins || []), pin]} : s);
        appState.revision += 1;
        render();
      },
      onTogglePinStatus: (sceneId, pinId) => {
        appState.scenes = appState.scenes.map(s => s.id !== sceneId ? s : {
          ...s,
          pins: (s.pins || []).map(p => p.id === pinId ? {...p, status: p.status === 'resuelta' ? 'abierta' : 'resuelta'} : p)
        });
        appState.revision += 1;
        render();
      }
    }));
  }
}

render();
