// M6 (R3-4, R3-5, R3-6) · Estado puro testable para YOD Cine (IDs monotónicos, Undo exacto, trimRevision)
import {reorderSceneArray} from '../components/storyboard-board.mjs';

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
    undoStack: [],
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
  if (state.selectedSceneId === sceneId) state.selectedSceneId = null;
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
