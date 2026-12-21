// M6 (R3-4, R3-5, R3-6) · Estado puro testable para YOD Cine (IDs monotónicos, Undo exacto, trimRevision)
import {reorderSceneArray} from '../components/storyboard-board.mjs';

export const ESTUDIO_STATE_STORAGE_KEY = 'yod_cine_state_v2';

export function createInitialEstudioState(overrides = {}) {
  return {
    mode: 'kid',
    parentalToken: null,
    parentalExpiresAt: 0,
    notice: '',
    conflictMessage: '',
    revision: 1,
    page: 0,
    nextSceneSeq: 1,
    currentTimecodeMs: 0,
    playbackSceneId: null,
    undoStack: [],
    activeAvatarId: 'ch-leo',
    selectedSceneId: null,
    filters: {actId: 'all', characterId: 'all', status: 'all'},
    audio: {musicTracks: [], dubbingTracks: [], sfxEvents: []},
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
    scenes: [],
    ...overrides
  };
}

/**
 * R3-5: Identificadores monotónicos independientes de scenes.length y del orden.
 * Borrar sc-002 de 100 y crear otra escena siempre genera sc-101 (0 duplicados).
 */
export function generateNextSceneId(state) {
  const scenes = Array.isArray(state.scenes) ? state.scenes : [];
  const used = new Set();
  let maxNum = 0;
  for (const s of scenes) {
    if (typeof s?.id !== 'string') continue;
    used.add(s.id);
    const m = /^sc-(\d+)$/.exec(s.id);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  let seq = Math.max(Number(state.nextSceneSeq) || 1, maxNum + 1);
  let candidate = `sc-${String(seq).padStart(3, '0')}`;
  while (used.has(candidate)) {
    seq += 1;
    candidate = `sc-${String(seq).padStart(3, '0')}`;
  }
  state.nextSceneSeq = seq + 1;
  return candidate;
}

export function appendSceneToState(state, payload = {}, activeAvatar = null) {
  const newId = generateNextSceneId(state);
  const order = state.scenes.length + 1;
  const selectedCharIds = Array.isArray(payload.selectedCharIds) ? payload.selectedCharIds : [];
  const place = payload.place || {id: 'casa', icon: '🏡', label: 'Casa'};
  const emotion = payload.emotion || {id: 'alegre', icon: '😄', label: 'Muy felices'};
  const shot = payload.shot || {id: 'lejos', icon: '🔭', label: 'De lejos'};
  const spokenText = String(payload.spokenText || '').trim();

  const scene = {
    id: newId,
    actId: order <= 15 ? 'act-1' : order <= 40 ? 'act-2' : 'act-3',
    order,
    title: spokenText || `${place.icon} ${place.label} · ${emotion.icon}`,
    place,
    emotion,
    shot,
    durationSec: 10,
    status: 'libre',
    ownerAvatarId: activeAvatar?.id || null,
    characterRefs: selectedCharIds,
    charNames: (state.characters || []).filter(c => selectedCharIds.includes(c.id)).map(c => `${c.avatarIcon} ${c.name}`),
    takes: [],
    activeTakeId: null,
    pins: [],
    transition: 'cut',
    trim: {inSec: 0, outSec: 10},
    trimRevision: 1,
    compiledPrompt: payload.compiledPrompt || ''
  };
  state.scenes = [...state.scenes, scene];
  state.selectedSceneId = newId;
  state.revision += 1;
  return scene;
}

export function deleteSceneFromState(state, sceneId) {
  state.scenes = state.scenes
    .filter(s => s.id !== sceneId)
    .map((s, idx) => ({...s, order: idx + 1}));
  // R7 (M6-03): eliminar también doblajes y SFX de la escena borrada.
  if (state.audio && typeof state.audio === 'object') {
    state.audio = {
      ...state.audio,
      dubbingTracks: Array.isArray(state.audio.dubbingTracks)
        ? state.audio.dubbingTracks.filter(t => t?.sceneId !== sceneId)
        : [],
      sfxEvents: Array.isArray(state.audio.sfxEvents)
        ? state.audio.sfxEvents.filter(e => e?.sceneId !== sceneId)
        : []
    };
  }
  if (state.selectedSceneId === sceneId) state.selectedSceneId = null;
  if (state.playbackSceneId === sceneId) state.playbackSceneId = null;
  state.revision += 1;
  // Importante R3-5: NO decrementar state.nextSceneSeq.
}

/**
 * R3-4: Registra únicamente el movimiento de una escena para poder deshacerlo sin borrar escenas nuevas.
 */
export function moveSceneInState(state, fromIdx, toIdx) {
  if (fromIdx < 0 || fromIdx >= state.scenes.length || toIdx < 0 || toIdx >= state.scenes.length || fromIdx === toIdx) {
    return false;
  }
  const moved = state.scenes[fromIdx];
  const entry = {
    kind: 'move',
    sceneId: moved.id,
    fromIdx,
    toIdx,
    prevBeforeId: fromIdx > 0 ? state.scenes[fromIdx - 1].id : null,
    prevAfterId: fromIdx + 1 < state.scenes.length ? state.scenes[fromIdx + 1].id : null
  };
  state.undoStack = [...state.undoStack.slice(-19), entry];
  state.scenes = reorderSceneArray(state.scenes, fromIdx, toIdx);
  state.revision += 1;
  return true;
}

/**
 * R3-4: Revierte únicamente el movimiento guardado; preserva al 100% cualquier escena creada después.
 */
export function undoLastMoveInState(state) {
  const entry = state.undoStack.pop();
  if (!entry || entry.kind !== 'move') return {ok: false, reason: 'empty'};
  const currentIdx = state.scenes.findIndex(s => s.id === entry.sceneId);
  if (currentIdx === -1) return {ok: false, reason: 'moved_scene_missing'};

  const remaining = [...state.scenes];
  const [moved] = remaining.splice(currentIdx, 1);

  let insertAt = -1;
  if (entry.prevAfterId) {
    const afterIdx = remaining.findIndex(s => s.id === entry.prevAfterId);
    if (afterIdx !== -1) insertAt = afterIdx;
  }
  if (insertAt === -1 && entry.prevBeforeId) {
    const beforeIdx = remaining.findIndex(s => s.id === entry.prevBeforeId);
    if (beforeIdx !== -1) insertAt = beforeIdx + 1;
  }
  if (insertAt === -1) {
    insertAt = Math.min(Math.max(0, entry.fromIdx), remaining.length);
  }

  remaining.splice(insertAt, 0, moved);
  state.scenes = remaining.map((s, i) => ({...s, order: i + 1}));
  state.revision += 1;
  return {ok: true, sceneId: entry.sceneId, restoredIndex: insertAt};
}

/**
 * R3-6: Al cambiar el recorte (inSec/outSec), incrementa trimRevision e invalida
 * el último cuadro PNG anterior para no reusar jamás una captura de 10s tras recortar a 6s.
 */
export function updateSceneTrimInState(state, sceneId, nextTrim = {}) {
  const idx = state.scenes.findIndex(s => s.id === sceneId);
  if (idx === -1) return {ok: false, code: 'scene_not_found'};
  const scene = state.scenes[idx];
  const maxDur = Math.max(1, Number(scene.durationSec) || 10);
  const inSec = Number(nextTrim.inSec);
  const outSec = Number(nextTrim.outSec);
  if (!Number.isFinite(inSec) || !Number.isFinite(outSec) || inSec < 0 || outSec <= inSec || outSec > maxDur) {
    return {ok: false, code: 'invalid_trim'};
  }
  const prevIn = Number(scene.trim?.inSec ?? 0);
  const prevOut = Number(scene.trim?.outSec ?? maxDur);
  const changed = prevIn !== inSec || prevOut !== outSec;
  if (!changed) return {ok: true, changed: false, scene};

  const nextTrimRev = (Number.isInteger(scene.trimRevision) ? scene.trimRevision : 1) + 1;
  const updatedTakes = (scene.takes || []).map(t => (
    (t.lastFrameDataUrl || t.lastFrameRef) ? {...t, lastFrameStale: true} : t
  ));
  const updatedScene = {
    ...scene,
    trim: {inSec, outSec},
    trimRevision: nextTrimRev,
    takes: updatedTakes
  };
  const nextScenes = [...state.scenes];
  nextScenes[idx] = updatedScene;
  if (idx + 1 < nextScenes.length) {
    nextScenes[idx + 1] = {
      ...nextScenes[idx + 1],
      continuityAnchorRef: null,
      continuityAnchorStale: true,
      continuityAfterTrimSec: outSec
    };
  }
  state.scenes = nextScenes;
  state.revision += 1;
  return {ok: true, changed: true, scene: updatedScene, trimRevision: nextTrimRev};
}

export function applyRegeneratedLastFrameInState(state, sceneId, takeId, framePayload = {}) {
  const idx = state.scenes.findIndex(s => s.id === sceneId);
  if (idx === -1) return {ok: false, code: 'scene_not_found'};
  const scene = state.scenes[idx];
  const takeIdx = (scene.takes || []).findIndex(t => t.id === takeId);
  if (takeIdx === -1) return {ok: false, code: 'take_not_found'};

  const trimRev = Number.isInteger(framePayload.trimRevision)
    ? framePayload.trimRevision
    : (Number.isInteger(scene.trimRevision) ? scene.trimRevision : 1);

  const nextTakes = [...scene.takes];
  const updatedTake = {
    ...nextTakes[takeIdx],
    lastFrameDataUrl: framePayload.lastFrameDataUrl ?? nextTakes[takeIdx].lastFrameDataUrl ?? null,
    lastFrameRef: framePayload.lastFrameRef ?? nextTakes[takeIdx].lastFrameRef ?? null,
    lastFrameAtSec: Number.isFinite(Number(framePayload.lastFrameAtSec))
      ? Number(framePayload.lastFrameAtSec)
      : (scene.trim?.outSec ?? scene.durationSec ?? 10),
    lastFrameTrimRevision: trimRev,
    lastFrameStale: false
  };
  nextTakes[takeIdx] = updatedTake;

  const updatedScene = {...scene, takes: nextTakes};
  const nextScenes = [...state.scenes];
  nextScenes[idx] = updatedScene;
  if (updatedScene.activeTakeId === takeId && idx + 1 < nextScenes.length) {
    nextScenes[idx + 1] = {
      ...nextScenes[idx + 1],
      continuityAnchorRef: updatedTake.lastFrameRef || null,
      continuityAfterTrimSec: updatedTake.lastFrameAtSec,
      continuityAnchorTrimRevision: trimRev,
      continuityAnchorStale: false
    };
  }
  state.scenes = nextScenes;
  state.revision += 1;
  return {ok: true, scene: updatedScene, take: updatedTake};
}

/**
 * R4 (M6-05): Adjunta una pista de doblaje real a la escena y al timeline de audio (nunca descartar).
 */
export function attachDubbingTrackToState(state, sceneId, trackData = {}) {
  const idx = state.scenes.findIndex(s => s.id === sceneId);
  if (idx === -1) return {ok: false, code: 'scene_not_found'};
  if (!state.audio) state.audio = {musicTracks: [], dubbingTracks: [], sfxEvents: []};
  if (!Array.isArray(state.audio.dubbingTracks)) state.audio.dubbingTracks = [];
  const num = state.audio.dubbingTracks.length + 1;
  const track = {
    id: trackData.id || `dub-${sceneId}-${String(num).padStart(2, '0')}`,
    sceneId,
    label: String(trackData.label || 'Voz familiar').slice(0, 80),
    mimeType: String(trackData.mimeType || 'audio/webm'),
    sizeBytes: Number.isFinite(Number(trackData.sizeBytes)) ? Number(trackData.sizeBytes) : null,
    mediaUrl: trackData.mediaUrl || null,
    audioUrl: trackData.audioUrl || null,
    audioDataUrl: trackData.audioDataUrl || null,
    storedFileName: trackData.storedFileName || null,
    startSec: Number.isFinite(Number(trackData.startSec)) ? Math.max(0, Number(trackData.startSec)) : 0,
    createdAt: trackData.createdAt || new Date().toISOString()
  };
  const nextScenes = [...state.scenes];
  const scene = nextScenes[idx];
  nextScenes[idx] = {...scene, dubbingTracks: [...(scene.dubbingTracks || []), track]};
  state.scenes = nextScenes;
  state.audio = {
    ...state.audio,
    dubbingTracks: [...state.audio.dubbingTracks, track]
  };
  state.revision += 1;
  return {ok: true, track, scene: nextScenes[idx]};
}

function sanitizeSceneForStorage(scene) {
  return {
    ...scene,
    takes: Array.isArray(scene.takes)
      ? scene.takes.map(tk => {
        const copy = {...tk};
        delete copy.localFile;
        delete copy.blob;
        // Las URLs blob: mueren al recargar; conservar mediaUrl, videoUrl, driveFileId y localVideoCacheKey.
        if (typeof copy.playbackUrl === 'string' && copy.playbackUrl.startsWith('blob:')) delete copy.playbackUrl;
        if (typeof copy.objectUrl === 'string' && copy.objectUrl.startsWith('blob:')) delete copy.objectUrl;
        return copy;
      })
      : [],
    dubbingTracks: Array.isArray(scene.dubbingTracks)
      ? scene.dubbingTracks.map(tr => {
        const copy = {...tr};
        delete copy.blob;
        if (typeof copy.audioUrl === 'string' && copy.audioUrl.startsWith('blob:')) delete copy.audioUrl;
        return copy;
      })
      : []
  };
}

/**
 * R4 (M6-03 persistencia): Guarda y restaura el tablero completo al recargar la página.
 * Por seguridad infantil, al recargar siempre inicia en mode: 'kid'.
 */
export function saveEstudioStateSnapshot(state, storage = globalThis.localStorage) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    const cleanScenes = (state.scenes || []).map(sanitizeSceneForStorage);
    const snapshot = {
      schema: 'yod-cine-client-state/v2',
      revision: Number(state.revision) || 1,
      nextSceneSeq: Number(state.nextSceneSeq) || 1,
      selectedSceneId: state.selectedSceneId || null,
      activeAvatarId: state.activeAvatarId || 'ch-leo',
      filters: state.filters || {actId: 'all', characterId: 'all', status: 'all'},
      characters: Array.isArray(state.characters) ? state.characters : [],
      scenes: cleanScenes,
      audio: {
        musicTracks: Array.isArray(state.audio?.musicTracks) ? state.audio.musicTracks : [],
        dubbingTracks: Array.isArray(state.audio?.dubbingTracks)
          ? state.audio.dubbingTracks.map(tr => {
            const copy = {...tr};
            delete copy.blob;
            if (typeof copy.audioUrl === 'string' && copy.audioUrl.startsWith('blob:')) delete copy.audioUrl;
            return copy;
          })
          : [],
        sfxEvents: Array.isArray(state.audio?.sfxEvents) ? state.audio.sfxEvents : []
      }
    };
    storage.setItem(ESTUDIO_STATE_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadEstudioStateSnapshot(storage = globalThis.localStorage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return null;
    const raw = storage.getItem(ESTUDIO_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schema !== 'yod-cine-client-state/v2' || !Array.isArray(parsed.scenes)) return null;
    return createInitialEstudioState({
      mode: 'kid',
      parentalToken: null,
      parentalExpiresAt: 0,
      revision: Number.isInteger(parsed.revision) && parsed.revision >= 1 ? parsed.revision : 1,
      nextSceneSeq: Number.isInteger(parsed.nextSceneSeq) && parsed.nextSceneSeq >= 1 ? parsed.nextSceneSeq : (parsed.scenes.length + 1),
      selectedSceneId: parsed.selectedSceneId || null,
      activeAvatarId: parsed.activeAvatarId || 'ch-leo',
      filters: parsed.filters || {actId: 'all', characterId: 'all', status: 'all'},
      characters: Array.isArray(parsed.characters) && parsed.characters.length ? parsed.characters : createInitialEstudioState().characters,
      scenes: parsed.scenes,
      audio: parsed.audio || {musicTracks: [], dubbingTracks: [], sfxEvents: []}
    });
  } catch {
    return null;
  }
}
