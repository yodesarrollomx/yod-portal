// M17-05 · Almacén único reactivo en memoria por case_id y epoch (O06, O07).
// Conserva expediente, conversación/pendientes por request_id, borradores por pestaña,
// selección y pose de cámara 3D fuera del DOM de cada panel, y comparte un único transporte.
import { createFrameTransport } from './frame-transport.mjs?v=m1705';

const DEFAULT_CAMERA = Object.freeze({
  mode: 'overview',
  selected: 'entry',
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  zoom: 1
});

function draftKey(caseId, tab) {
  return `${String(caseId || '_none')}:${String(tab || 'chat')}`;
}

export function createOfficeState({ win = typeof window !== 'undefined' ? window : null, transportFactory = createFrameTransport } = {}) {
  let epoch = 1;
  let activeCaseId = null;
  let selection = null;
  let authorizedCases = [];
  let activeTab = 'ppp';
  let activeSubTab = 'chat';
  let selectedEntity = null;
  let cameraPose = { ...DEFAULT_CAMERA, position: [...DEFAULT_CAMERA.position], rotation: [...DEFAULT_CAMERA.rotation] };
  let disposed = false;

  // O06: single shared frame transport instance per office runtime.
  let sharedTransport = null;
  let transportInstancesCreated = 0;

  // O07: state stored outside panel DOM trees so 100+ tab switches lose 0 drafts/ops.
  const draftsByKey = new Map();
  const conversationsByCase = new Map();
  const pendingOpsById = new Map();
  const listeners = new Set();

  function ensureConversation(caseId) {
    const key = String(caseId || '_none');
    if (!conversationsByCase.has(key)) {
      conversationsByCase.set(key, {
        case_id: caseId || null,
        revision: null,
        context_version: 0,
        messages: [],
        fastTurns: []
      });
    }
    return conversationsByCase.get(key);
  }

  function snapshot() {
    const conv = activeCaseId ? conversationsByCase.get(activeCaseId) || null : null;
    return {
      epoch,
      activeCaseId,
      selection,
      authorizedCases: [...authorizedCases],
      activeTab,
      activeSubTab,
      selectedEntity,
      cameraPose: {
        ...cameraPose,
        position: [...cameraPose.position],
        rotation: [...cameraPose.rotation]
      },
      conversation: conv ? {
        ...conv,
        messages: [...conv.messages],
        fastTurns: [...conv.fastTurns]
      } : null,
      pendingOps: [...pendingOpsById.values()],
      draftCount: draftsByKey.size,
      disposed
    };
  }

  function emit(changeType = 'update') {
    if (disposed) return;
    const snap = snapshot();
    for (const fn of [...listeners]) {
      try { fn(snap, changeType); } catch {}
    }
  }

  let sharedTransportView = null;

  function getTransport() {
    if (disposed) throw new Error('office_state_disposed');
    if (!sharedTransport) {
      if (!win) throw new Error('outside_os');
      sharedTransport = transportFactory(win);
      transportInstancesCreated++;
      sharedTransportView = Object.freeze({
        listAuthorized: p => sharedTransport.listAuthorized(p),
        readOfficePermissions: p => sharedTransport.readOfficePermissions(p),
        readOfficePending: p => sharedTransport.readOfficePending(p),
        readVisits: p => sharedTransport.readVisits(p),
        recordVisit: p => sharedTransport.recordVisit(p),
        mintFastSession: p => sharedTransport.mintFastSession(p),
        resolveCurrent: p => sharedTransport.resolveCurrent(p),
        read: p => sharedTransport.read(p),
        enqueue: p => sharedTransport.enqueue(p),
        cancelTurn: p => (typeof sharedTransport.cancelTurn === 'function' ? sharedTransport.cancelTurn(p) : sharedTransport.cancelRequest(p)),
        cancelRequest: p => (typeof sharedTransport.cancelTurn === 'function' ? sharedTransport.cancelTurn(p) : sharedTransport.cancelRequest(p)),
        readGoals: p => sharedTransport.readGoals(p),
        createGoal: p => sharedTransport.createGoal(p),
        reviewGoal: p => sharedTransport.reviewGoal(p),
        onMessage: fn => (typeof sharedTransport.onMessage === 'function' ? sharedTransport.onMessage(fn) : () => {}),
        isAlive: () => Boolean(sharedTransport?.isAlive?.()),
        pendingCount: () => Number(sharedTransport?.pendingCount?.() || 0),
        // Non-owning consumer view: individual panels must never kill the office singleton transport.
        dispose() {}
      });
    }
    return sharedTransport;
  }

  function getSharedTransport() {
    getTransport();
    return sharedTransportView;
  }

  return {
    getTransport,
    getFrameTransport: getTransport,
    getSharedTransport,
    getTransportCount: () => transportInstancesCreated,
    snapshot,
    getEpoch: () => epoch,
    getActiveCaseId: () => activeCaseId,
    getSelection: () => selection,
    getActiveTab: () => activeTab,
    getActiveSubTab: () => activeSubTab,
    getSelectedEntity: () => selectedEntity,
    getCameraPose: () => ({ ...cameraPose, position: [...cameraPose.position], rotation: [...cameraPose.rotation] }),

    setSelection(nextSelection) {
      if (disposed) return;
      const nextId = nextSelection?.case_id || null;
      selection = nextSelection || null;
      activeCaseId = nextId;
      if (nextId) ensureConversation(nextId);
      emit('selection');
    },

    setAuthorizedCases(list) {
      if (disposed) return;
      authorizedCases = Array.isArray(list) ? [...list] : [];
      emit('cases');
    },

    setActiveTab(tab) {
      if (disposed || !tab || tab === activeTab) return activeTab;
      activeTab = String(tab);
      emit('tab');
      return activeTab;
    },

    setActiveSubTab(tab) {
      if (disposed || !tab || tab === activeSubTab) return activeSubTab;
      activeSubTab = String(tab);
      emit('subtab');
      return activeSubTab;
    },

    setSelectedEntity(entity) {
      if (disposed) return;
      selectedEntity = entity || null;
      emit('entity');
    },

    setCameraPose(patch) {
      if (disposed || !patch || typeof patch !== 'object') return;
      cameraPose = {
        mode: patch.mode ?? cameraPose.mode,
        selected: patch.selected ?? cameraPose.selected,
        position: Array.isArray(patch.position) ? [...patch.position] : [...cameraPose.position],
        rotation: Array.isArray(patch.rotation) ? [...patch.rotation] : [...cameraPose.rotation],
        zoom: typeof patch.zoom === 'number' ? patch.zoom : cameraPose.zoom
      };
      emit('camera');
    },

    // Draft persistence across tabs and panel mounts (O07).
    setDraft(caseId, tab, text) {
      if (disposed) return;
      const key = draftKey(caseId ?? activeCaseId, tab ?? activeSubTab);
      const val = String(text ?? '');
      if (!val) draftsByKey.delete(key);
      else draftsByKey.set(key, val);
      emit('draft');
    },

    getDraft(caseId, tab) {
      return draftsByKey.get(draftKey(caseId ?? activeCaseId, tab ?? activeSubTab)) || '';
    },

    clearDraft(caseId, tab) {
      draftsByKey.delete(draftKey(caseId ?? activeCaseId, tab ?? activeSubTab));
      emit('draft');
    },

    // Conversation & context_version state (preserves M17-03 & M17-04 boundaries).
    updateConversation(caseId, patch) {
      if (disposed || !caseId) return;
      const conv = ensureConversation(caseId);
      if (patch.revision !== undefined) conv.revision = patch.revision;
      if (patch.context_version !== undefined) conv.context_version = patch.context_version;
      if (Array.isArray(patch.messages)) conv.messages = [...patch.messages];
      if (Array.isArray(patch.fastTurns)) conv.fastTurns = [...patch.fastTurns];
      emit('conversation');
    },

    getConversation(caseId) {
      const conv = conversationsByCase.get(String(caseId ?? activeCaseId ?? '_none'));
      return conv ? { ...conv, messages: [...conv.messages], fastTurns: [...conv.fastTurns] } : null;
    },

    // Pending logical operations keyed exclusively by request_id (M17-03/04 boundary).
    trackPendingOp(op) {
      if (disposed || !op || typeof op.request_id !== 'string' || !op.request_id) return false;
      pendingOpsById.set(op.request_id, {
        ...op,
        case_id: op.case_id || activeCaseId,
        tracked_at: op.tracked_at || Date.now()
      });
      emit('pending_op');
      return true;
    },

    resolvePendingOp(requestId) {
      if (!pendingOpsById.has(requestId)) return false;
      pendingOpsById.delete(requestId);
      emit('pending_op');
      return true;
    },

    getPendingOps(caseId = null) {
      const all = [...pendingOpsById.values()];
      return caseId ? all.filter(op => op.case_id === caseId) : all;
    },

    resetForSessionChange(nextEpoch = epoch + 1) {
      epoch = nextEpoch;
      activeCaseId = null;
      selection = null;
      authorizedCases = [];
      selectedEntity = null;
      draftsByKey.clear();
      conversationsByCase.clear();
      pendingOpsById.clear();
      emit('session_reset');
    },

    subscribe(fn) {
      if (disposed || typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    listenerCount: () => listeners.size,

    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      draftsByKey.clear();
      conversationsByCase.clear();
      pendingOpsById.clear();
      if (sharedTransport) {
        try { sharedTransport.dispose(); } catch {}
        sharedTransport = null;
        sharedTransportView = null;
      }
    }
  };
}

let singletonState = null;

export function getOfficeState(win = typeof window !== 'undefined' ? window : null) {
  if (!singletonState || singletonState.snapshot().disposed) {
    singletonState = createOfficeState({ win });
  }
  return singletonState;
}

export function resetOfficeStateSingleton() {
  if (singletonState) {
    singletonState.dispose();
    singletonState = null;
  }
}
