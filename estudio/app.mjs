// M6-01..M6-06 (R5 + Ataques #2/#5/#10/#11/#14/#24/#25/#26) · YOD Cine — Shell completo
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
import {createEstudioApiSync} from './lib/estudio-api-sync.mjs';
import {deleteClipFromCache, loadClipObjectUrlFromCache, saveClipBlobToCache} from './lib/estudio-media-cache.mjs';
import {createParentalGateModal} from './components/parental-gate.mjs';
import {renderCastingStudio} from './components/casting-studio.mjs';
import {renderVoiceStampCreator} from './components/voice-stamp-creator.mjs';
import {renderStoryboardBoard} from './components/storyboard-board.mjs';
import {regenerateTakeLastFrameAfterTrim, renderTakeStudio} from './components/take-studio.mjs';
import {renderSequencePlayer} from './components/sequence-player.mjs';
import {createDubbingSessionController, renderDubbingBooth, uploadDubbingAudio} from './components/dubbing-booth.mjs';
import {createPremiereTheaterModal} from './components/premiere-theater.mjs';
import {renderTimecodePins} from './components/timecode-pins.mjs';

const MAX_CLIENT_DUBBING_BYTES = Math.floor(3.4 * 1024 * 1024);

function getRuntimeConfig() {
  return {
    apiBase: globalThis.YOD_ESTUDIO_API_BASE || '',
    projectId: globalThis.YOD_ESTUDIO_PROJECT_ID || '',
    authToken: globalThis.YOD_ESTUDIO_SESSION_TOKEN || ''
  };
}

const appState = loadEstudioStateSnapshot() || createInitialEstudioState();
const takeFilesByTakeId = new Map();
const activeObjectUrls = new Set();
let creatorDraft = null;

function trackObjectUrl(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) activeObjectUrls.add(url);
  return url;
}

function revokeObjectUrl(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    activeObjectUrls.delete(url);
    try { URL?.revokeObjectURL?.(url); } catch {}
  }
}

const apiSync = createEstudioApiSync({
  getConfig: getRuntimeConfig,
  onConflict: () => { render(); }
});

function handleDubbingCaptured(sceneId, dubbingData) {
  if (dubbingData?.audioUrl) trackObjectUrl(dubbingData.audioUrl);
  const attached = attachDubbingTrackToState(appState, sceneId, dubbingData);
  if (!attached.ok) return;
  if (Number(dubbingData?.sizeBytes) > MAX_CLIENT_DUBBING_BYTES) {
    appState.notice = '⚠️ Audio demasiado largo para subir; guarda un clip más cortito.';
    render();
    return;
  }
  appState.notice = '🎙️ ¡Voz familiar guardada!';
  render();
  const cfg = getRuntimeConfig();
  if (cfg.apiBase && cfg.projectId && cfg.authToken && dubbingData?.audioDataUrl) {
    let needsReconcile = false;
    apiSync.runInQueue(async () => {
      try {
        const uploaded = await uploadDubbingAudio({
          projectId: cfg.projectId,
          sceneId,
          expectedRevision: apiSync.getExpectedRevision(appState),
          audioDataUrl: dubbingData.audioDataUrl,
          mimeType: dubbingData.mimeType,
          label: dubbingData.label,
          apiBase: cfg.apiBase,
          authToken: cfg.authToken
        });
        if (uploaded.persisted && uploaded.track?.mediaUrl) {
          appState.scenes = appState.scenes.map(s => s.id !== sceneId ? s : {
            ...s,
            dubbingTracks: (s.dubbingTracks || []).map(tr => tr.id === attached.track.id ? {...tr, mediaUrl: uploaded.track.mediaUrl, storedFileName: uploaded.track.storedFileName} : tr)
          });
          if (Number.isInteger(uploaded.revision)) {
            apiSync.setServerRevision(uploaded.revision);
            appState.revision = uploaded.revision;
          }
          appState.notice = '🎙️ ¡Voz familiar guardada!';
        } else if (uploaded.httpStatus === 409) {
          needsReconcile = true;
          appState.notice = '⚠️ Hubo otro cambio al mismo tiempo; actualizando…';
        } else if (uploaded.httpStatus === 413) {
          appState.notice = '⚠️ El audio es muy grande; intenta una grabación más corta.';
        } else {
          appState.notice = '⚠️ Voz guardada solo aquí; intenta de nuevo con conexión.';
        }
      } catch {
        appState.notice = '⚠️ Voz guardada solo aquí; intenta de nuevo con conexión.';
      }
      render();
    }).then(() => {
      if (needsReconcile) return apiSync.reconcileNow(appState);
    });
  }
}

const dubbingController = createDubbingSessionController({
  onStateChange: () => { render(); },
  onCaptured: handleDubbingCaptured
});

function releaseMediaElements(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return;
  for (const mediaEl of container.querySelectorAll('video, audio')) {
    mediaEl.pause?.();
    if (typeof mediaEl.removeAttribute === 'function') mediaEl.removeAttribute('src');
    else if ('src' in mediaEl) mediaEl.src = '';
    mediaEl.load?.();
  }
}

function releaseAllActiveMedia() {
  dubbingController.cancelAndRelease();
  releaseMediaElements(typeof document !== 'undefined' ? document : null);
  for (const url of [...activeObjectUrls]) {
    revokeObjectUrl(url);
  }
}

globalThis.addEventListener?.('beforeunload', releaseAllActiveMedia);
globalThis.addEventListener?.('pagehide', releaseAllActiveMedia);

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
  const {apiBase, projectId, authToken} = getRuntimeConfig();
  if (!apiBase || !projectId || !authToken || typeof fetch !== 'function') {
    return {ok: false, reason: 'unavailable'};
  }
  try {
    const resp = await fetch(`${apiBase}/estudio/parental/verify`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`},
      body: JSON.stringify({projectId, pin})
    });
    if (!resp.ok) {
      if (resp.status === 429) return {ok: false, reason: 'locked'};
      return {ok: false, reason: resp.status === 403 ? 'invalid' : 'unavailable'};
    }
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
const premiereModal = createPremiereTheaterModal({
  onClose: () => {
    if (appState.premiereOpen) {
      appState.premiereOpen = false;
      render();
    }
  }
});
document.body.appendChild(gateModal.element);
document.body.appendChild(premiereModal.element);
let activePinsMount = null;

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
  if (dubbingController.getSnapshot().sceneId === sceneId) dubbingController.cancelAndRelease();
  const doomed = appState.scenes.find(s => s.id === sceneId);
  if (doomed) {
    for (const tk of (doomed.takes || [])) {
      if (tk?.id) takeFilesByTakeId.delete(tk.id);
      if (tk?.localVideoCacheKey) void deleteClipFromCache(tk.localVideoCacheKey);
      if (tk?.playbackUrl) revokeObjectUrl(tk.playbackUrl);
    }
    for (const tr of (doomed.dubbingTracks || [])) {
      if (tr?.audioUrl) revokeObjectUrl(tr.audioUrl);
    }
  }
  deleteSceneFromState(appState, sceneId);
  render();
  apiSync.syncDeleteScene({state: appState, sceneId, parentalToken: appState.parentalToken || ''});
}

function buildPinsPanel(scene) {
  return renderTimecodePins({
    scene,
    mode: appState.mode,
    getPlaybackPosition: () => {
      const vid = typeof document !== 'undefined' ? document.querySelector('video[data-slot="current"]') : null;
      const liveMs = vid && vid.readyState > 0 && Number.isFinite(vid.currentTime)
        ? Math.round(vid.currentTime * 1000)
        : appState.currentTimecodeMs;
      return {
        sceneId: appState.playbackSceneId || scene.id,
        timecodeMs: Math.max(0, liveMs)
      };
    },
    onAddPin: (sceneId, pin) => {
      let updatedPins = [];
      appState.scenes = appState.scenes.map(s => {
        if (s.id !== sceneId) return s;
        updatedPins = [...(s.pins || []), pin];
        return {...s, pins: updatedPins};
      });
      appState.revision += 1;
      saveEstudioStateSnapshot(appState);
      refreshPinsPanel(sceneId);
      if (updatedPins.length) apiSync.syncPatchScene({state: appState, sceneId, patch: {pins: updatedPins}});
    },
    onTogglePinStatus: (sceneId, pinId) => {
      let updatedPins = [];
      appState.scenes = appState.scenes.map(s => {
        if (s.id !== sceneId) return s;
        updatedPins = (s.pins || []).map(p => p.id === pinId ? {...p, status: p.status === 'resuelta' ? 'abierta' : 'resuelta'} : p);
        return {...s, pins: updatedPins};
      });
      appState.revision += 1;
      saveEstudioStateSnapshot(appState);
      refreshPinsPanel(sceneId);
      if (updatedPins.length) apiSync.syncPatchScene({state: appState, sceneId, patch: {pins: updatedPins}});
    }
  });
}

/**
 * R7 (M6-06): Actualiza únicamente el panel de reacciones de la escena en reproducción sin reiniciar <video>.
 */
function refreshPinsPanel(targetSceneId = null) {
  if (!activePinsMount) return;
  const activeId = targetSceneId || appState.playbackSceneId || appState.selectedSceneId;
  const sc = appState.scenes.find(s => s.id === activeId) || null;
  if (!sc) {
    activePinsMount.replaceChildren();
    return;
  }
  activePinsMount.replaceChildren(buildPinsPanel(sc));
}

async function triggerFrameRegeneration(sceneId, takeId) {
  const scene = appState.scenes.find(s => s.id === sceneId);
  const take = scene?.takes?.find(t => t.id === takeId);
  const file = takeFilesByTakeId.get(takeId) || null;
  if (!scene || !take || !file) {
    appState.notice = appState.mode === 'kid'
      ? '✨ ¡Listo! Vuelve a elegir el video para actualizar la foto.'
      : '⚠️ Recorte guardado; vuelve a abrir el video local para actualizar su último cuadro.';
    render();
    return;
  }
  const {apiBase, projectId, authToken} = getRuntimeConfig();
  let needsReconcile = false;
  await apiSync.runInQueue(async () => {
    const regen = await regenerateTakeLastFrameAfterTrim({
      scene,
      take,
      file,
      trimOutSec: scene.trim?.outSec ?? scene.durationSec,
      apiBase,
      projectId,
      authToken,
      expectedRevision: apiSync.getExpectedRevision(appState)
    });
    if (regen.ok) {
      applyRegeneratedLastFrameInState(appState, sceneId, takeId, regen);
      if (regen.persisted && Number.isInteger(regen.revision)) {
        apiSync.setServerRevision(regen.revision);
        appState.revision = regen.revision;
      } else if (regen.persisted) {
        apiSync.setServerRevision(apiSync.getExpectedRevision(appState) + 1);
      } else if (regen.status === 409) {
        needsReconcile = true;
      }
      appState.notice = appState.mode === 'kid'
        ? '✨ ¡Foto actualizada!'
        : (regen.persisted ? '🔄 Último cuadro actualizado y guardado tras el recorte.' : '🔄 Último cuadro actualizado localmente tras el recorte.');
    } else {
      appState.notice = '⚠️ No pudimos actualizar la foto todavía.';
    }
    render();
  });
  if (needsReconcile) await apiSync.reconcileNow(appState);
}

async function rehydrateLocalMediaAndServer() {
  let changed = false;
  if (apiSync.isConfigured()) {
    const res = await apiSync.loadProjectFromServer(appState);
    if (res.ok) changed = true;
  }
  for (const sc of appState.scenes) {
    for (const tk of (sc.takes || [])) {
      if (!tk.playbackUrl && !tk.mediaUrl && tk.localVideoCacheKey) {
        const restoredUrl = await loadClipObjectUrlFromCache(tk.localVideoCacheKey);
        if (restoredUrl) {
          tk.playbackUrl = trackObjectUrl(restoredUrl);
          changed = true;
        }
      }
    }
  }
  if (changed) render();
}

function render() {
  saveEstudioStateSnapshot(appState);
  document.documentElement.setAttribute('data-mode', appState.mode);
  releaseMediaElements(root);
  root.replaceChildren();
  const cfg = getRuntimeConfig();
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
    activeAvatarId: appState.activeAvatarId,
    onSelectAvatar: avatarId => {
      const ch = appState.characters.find(c => c.id === avatarId);
      if (!ch) return;
      appState.activeAvatarId = ch.id;
      appState.notice = `✨ ¡Hola, ${ch.name}!`;
      render();
    },
    onAddCharacter: ch => {
      appState.characters = [...appState.characters, ch];
      appState.notice = `✨ Personaje ${ch.name} agregado (${ch.handle}).`;
      render();
      apiSync.syncAddCharacter({state: appState, character: ch});
    }
  }));

  root.appendChild(renderVoiceStampCreator({
    characters: appState.characters,
    mode: appState.mode,
    draft: creatorDraft,
    onDraftChange: nextDraft => { creatorDraft = nextDraft; },
    onCreateScene: payload => {
      creatorDraft = null;
      const created = appendSceneToState(appState, payload, activeAvatar);
      appState.notice = `🎉 ¡Escena ${created.order} lista!`;
      render();
      apiSync.syncCreateScene({state: appState, localSceneId: created.id, payload}).then(res => {
        if (res.ok) render();
      });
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
    apiBase: cfg.apiBase,
    onSelectScene: id => {
      if (appState.selectedSceneId !== id && dubbingController.getSnapshot().isActive) {
        dubbingController.cancelAndRelease();
      }
      appState.selectedSceneId = id;
      appState.playbackSceneId = id;
      render();
    },
    onPageChange: nextPage => { appState.page = nextPage; render(); },
    onMoveScene: (fromIdx, toIdx) => {
      if (moveSceneInState(appState, fromIdx, toIdx)) {
        appState.notice = '✨ ¡Orden actualizado!';
        render();
        apiSync.syncReorderScenes({state: appState});
      }
    },
    onUndoMove: () => {
      const undone = undoLastMoveInState(appState);
      if (undone.ok) {
        appState.notice = '↩️ ¡Regresamos al orden anterior!';
        render();
        apiSync.syncReorderScenes({state: appState});
      }
    },
    onClaimScene: (sceneId, avatarId) => {
      appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, ownerAvatarId: avatarId, status: s.status === 'libre' ? 'tomada' : s.status} : s);
      appState.revision += 1;
      render();
      apiSync.syncPatchScene({state: appState, sceneId, patch: {ownerAvatarId: avatarId, status: 'tomada'}});
    },
    onFilterChange: next => { appState.filters = next; appState.page = 0; render(); },
    onResolveConflict: () => { appState.conflictMessage = ''; render(); },
    onDeleteScene: tryDeleteScene
  }));

  if (!appState.premiereOpen) {
    root.appendChild(renderSequencePlayer({
      scenes: appState.scenes,
      mode: appState.mode,
      selectedSceneId: appState.selectedSceneId,
      apiBase: cfg.apiBase,
      onOpenPremiere: () => {
        appState.premiereOpen = true;
        render();
        premiereModal.open({title: 'Nuestra Película Familiar', scenes: appState.scenes, characters: appState.characters, apiBase: cfg.apiBase});
      },
      onPlaybackTimeChange: (sceneId, ms) => {
        const sceneChanged = Boolean(sceneId && sceneId !== appState.playbackSceneId);
        appState.playbackSceneId = sceneId;
        appState.currentTimecodeMs = ms;
        if (sceneChanged) refreshPinsPanel(sceneId);
      },
      onUpdateSceneEdit: async (sceneId, patch) => {
        if (patch?.trim) {
          const trimmed = updateSceneTrimInState(appState, sceneId, patch.trim);
          if (!trimmed.ok) {
            appState.notice = '⚠️ Recorte inválido (verifica In < Out <= duración).';
            render();
            return;
          }
          await apiSync.syncPatchScene({state: appState, sceneId, patch: {trim: trimmed.scene.trim}});
          if (trimmed.changed && trimmed.scene.activeTakeId) {
            await triggerFrameRegeneration(sceneId, trimmed.scene.activeTakeId);
            return;
          }
        } else {
          appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, ...patch} : s);
          appState.revision += 1;
          await apiSync.syncPatchScene({state: appState, sceneId, patch});
        }
        render();
      }
    }));
  }

  const selIdx = appState.scenes.findIndex(s => s.id === appState.selectedSceneId);
  const selectedScene = selIdx >= 0 ? appState.scenes[selIdx] : null;
  if (selectedScene) {
    root.appendChild(renderTakeStudio({
      scene: selectedScene,
      previousScene: selIdx > 0 ? appState.scenes[selIdx - 1] : null,
      characters: appState.characters,
      mode: appState.mode,
      apiBase: cfg.apiBase,
      projectId: cfg.projectId,
      authToken: cfg.authToken,
      beforeUpload: () => apiSync.whenIdle(),
      onAppendTake: (sceneId, takeData) => {
        const {localFile, ...serializableTake} = takeData || {};
        if (serializableTake.playbackUrl) trackObjectUrl(serializableTake.playbackUrl);
        let assignedId = null;
        let cacheKey = null;
        appState.scenes = appState.scenes.map(s => {
          if (s.id !== sceneId) return s;
          const num = (s.takes?.reduce((m, t) => Math.max(m, Number(t.number) || 0), 0) || 0) + 1;
          assignedId = `tk-${sceneId}-${String(num).padStart(2, '0')}`;
          cacheKey = `${sceneId}:${assignedId}`;
          const nextTakes = [...(s.takes || []), {id: assignedId, number: num, localVideoCacheKey: cacheKey, ...serializableTake}];
          return {...s, takes: nextTakes, activeTakeId: s.activeTakeId || assignedId, status: s.status === 'libre' ? 'en_revision' : s.status};
        });
        if (localFile && assignedId) {
          takeFilesByTakeId.set(assignedId, localFile);
          void saveClipBlobToCache(cacheKey, localFile);
        }
        appState.revision += 1;
        render();
        apiSync.syncAppendTake({state: appState, sceneId, localTakeId: assignedId, takeData: serializableTake}).then(res => {
          if (res.ok) {
            if (serializableTake.lastFrameDataUrl && serializableTake.lastFrameRef && res.take?.id) {
              const sc = appState.scenes.find(s => s.id === sceneId);
              apiSync.syncContinuityFrame({
                state: appState,
                sceneId,
                takeId: res.take.id,
                lastFrameRef: serializableTake.lastFrameRef,
                lastFramePngDataUrl: serializableTake.lastFrameDataUrl,
                lastFrameAtSec: serializableTake.lastFrameAtSec ?? sc?.trim?.outSec ?? sc?.durationSec ?? 10,
                trimRevision: Number.isInteger(sc?.trimRevision) ? sc.trimRevision : 1
              }).then(() => render());
            }
            render();
          }
        });
      },
      onSelectStar: (sceneId, takeId) => {
        appState.scenes = appState.scenes.map(s => s.id === sceneId ? {...s, activeTakeId: takeId} : s);
        appState.revision += 1;
        render();
        apiSync.syncSelectStarTake({state: appState, sceneId, takeId});
      },
      onRegenerateFrame: triggerFrameRegeneration
    }));

    root.appendChild(renderDubbingBooth({
      scene: selectedScene,
      mode: appState.mode,
      apiBase: cfg.apiBase,
      sessionController: dubbingController,
      onSfxEvent: ev => {
        appState.audio = {
          ...(appState.audio || {musicTracks: [], dubbingTracks: [], sfxEvents: []}),
          sfxEvents: [...(appState.audio?.sfxEvents || []), ev]
        };
        saveEstudioStateSnapshot(appState);
        appState.notice = `🔊 Sonido ${ev.label} agregado.`;
        apiSync.syncAddSfxEvent({state: appState, event: ev});
      },
      onDubbingSaved: handleDubbingCaptured
    }));

    const pinsScene = appState.scenes.find(s => s.id === (appState.playbackSceneId || selectedScene.id)) || selectedScene;
    activePinsMount = el('div', {'data-panel': 'timecode-pins'}, [buildPinsPanel(pinsScene)]);
    root.appendChild(activePinsMount);
  } else {
    activePinsMount = null;
  }
}

render();
void rehydrateLocalMediaAndServer();
