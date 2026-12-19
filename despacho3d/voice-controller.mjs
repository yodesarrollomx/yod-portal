// M17-05 · Controlador ligero de Voz al arranque con guarda singleton estricta (O05, O06, O07, R2-02..R2-05).
// Descarga el motor pesado (panels/voice-runtime.mjs: live-voice-core + live-voice + live-voice.css)
// únicamente al pulsar Hablar, abrir puesto o entrar en proximidad (<10 m).
// Mantiene la sesión activa viva al alternar pestañas sin duplicar sesiones ni conexiones,
// rechaza limpiamente aperturas fallidas (0 sesiones ficticias) y maneja errores sin unhandledrejection.

export function createVoiceController({
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  state = null,
  panelLoader = null,
  runtimeLoader = null
} = {}) {
  let phase = 'idle'; // idle | preparing | active | paused | closed
  let runtime = null;
  let openingRuntime = null;
  let activeSession = null;
  let openingSession = null;
  let openGeneration = 0;
  let sessionsCreated = 0;
  let duplicateAttemptsBlocked = 0;
  let runtimeLoads = 0;
  let disposed = false;

  const listeners = new Set();
  const abortController = new AbortController();

  function emit() {
    const snap = getState();
    for (const fn of [...listeners]) {
      try { fn(snap); } catch {}
    }
    if (win && typeof win.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
      win.dispatchEvent(new CustomEvent('yod-voice-controller-state', { detail: snap }));
    }
  }

  function getState() {
    return {
      phase,
      runtimeLoaded: Boolean(runtime),
      runtimeLoads,
      activeSessions: activeSession && activeSession.status !== 'closed' ? 1 : 0,
      activeSessionId: activeSession?.session_id || null,
      activeCaseId: activeSession?.case_id || state?.getActiveCaseId?.() || null,
      activeTab: state?.getActiveTab?.() || 'ppp',
      sessionsCreated,
      duplicateAttemptsBlocked,
      disposed
    };
  }

  async function ensureRuntime() {
    if (disposed) throw new Error('voice_controller_disposed');
    if (runtime) return runtime;
    if (openingRuntime) return openingRuntime;
    openingRuntime = (async () => {
      runtimeLoads++;
      const mod = runtimeLoader
        ? await runtimeLoader()
        : panelLoader
          ? await panelLoader.load('voice-runtime')
          : await import('./panels/voice-runtime.mjs?v=m1705');
      if (disposed) throw new Error('voice_controller_disposed');
      const mounted = typeof mod?.mountVoiceRuntime === 'function'
        ? await mod.mountVoiceRuntime({ win, doc, state, panelLoader, bindOpenButton: false, registerGlobal: false })
        : mod;
      if (disposed) {
        try { mounted?.dispose?.(); } catch {}
        throw new Error('voice_controller_disposed');
      }
      runtime = mounted;
      return runtime;
    })();
    try {
      return await openingRuntime;
    } finally {
      openingRuntime = null;
    }
  }

  // O06 / R2-03: Strict singleton guard for voice sessions.
  // Never records an active session or increments sessionsCreated when openForCase returns false or throws.
  async function startSession({ caseId = null, tab = null, encounter = false, compactOnly = false, sessionFactory = null, _token = null } = {}) {
    if (disposed) return null;
    const targetCaseId = caseId || state?.getActiveCaseId?.() || win?.YodResidentAgents?.getSelection?.()?.case_id || null;
    if (tab && state) state.setActiveTab(tab);

    // If a session is already active or opening for this purpose, reuse it without duplicating!
    if (activeSession && activeSession.status !== 'closed') {
      duplicateAttemptsBlocked++;
      if (activeSession.case_id === targetCaseId || !targetCaseId) {
        return activeSession;
      }
      // Explicit case switch closes the previous session cleanly before starting another.
      await stopSession('case_switch');
    }
    if (openingSession) {
      duplicateAttemptsBlocked++;
      return openingSession;
    }

    const token = _token ?? (++openGeneration);
    phase = 'preparing';
    emit();

    openingSession = (async () => {
      try {
        const rt = sessionFactory ? null : await ensureRuntime();
        if (disposed || token !== openGeneration) {
          phase = disposed ? 'closed' : 'idle';
          emit();
          return null;
        }
        const sid = (win?.crypto?.randomUUID?.() || `voice-${Date.now()}-${sessionsCreated + 1}`);
        let handle = null;
        let opened = false;
        if (typeof sessionFactory === 'function') {
          handle = await sessionFactory({ session_id: sid, case_id: targetCaseId, encounter, compactOnly });
          opened = Boolean(handle) && handle !== false;
        } else if (rt && typeof rt.openForCase === 'function') {
          if (targetCaseId) {
            handle = await rt.openForCase(targetCaseId, tab || state?.getActiveTab?.() || 'ppp', {
              startVoice: true, encounter, compactOnly
            });
            opened = Boolean(handle) && handle !== false;
          } else {
            opened = false;
          }
        }
        if (disposed || token !== openGeneration) {
          try { handle?.close?.(); } catch {}
          phase = disposed ? 'closed' : 'idle';
          emit();
          return null;
        }
        if (!opened) {
          phase = 'idle';
          emit();
          return null;
        }
        sessionsCreated++;
        activeSession = {
          session_id: sid,
          case_id: targetCaseId,
          status: 'active',
          started_at: Date.now(),
          handle
        };
        phase = 'active';
        emit();
        return activeSession;
      } catch (error) {
        phase = disposed ? 'closed' : 'idle';
        emit();
        throw error;
      }
    })();

    try {
      return await openingSession;
    } finally {
      openingSession = null;
    }
  }

  async function stopSession(reason = 'user') {
    openGeneration++;
    if (!activeSession && !openingSession) {
      if (phase !== 'closed') { phase = 'idle'; emit(); }
      return;
    }
    const prev = activeSession;
    activeSession = null;
    if (prev) {
      prev.status = 'closed';
      prev.close_reason = reason;
      try { await prev.handle?.close?.(reason); } catch {}
    }
    phase = disposed ? 'closed' : 'idle';
    emit();
  }

  function close() {
    openGeneration++;
    panelLoader?.clearFloatingPanelError?.('voice-runtime');
    void stopSession('close');
  }

  // O07: Tab changes preserve the live voice session intact (0 session restarts, 0 duplicates).
  function onTabChange(nextTab) {
    if (disposed) return getState();
    if (state && nextTab) state.setActiveTab(nextTab);
    return getState();
  }

  async function openForCase(caseId, tab = 'ppp', opts = {}) {
    if (disposed) return false;
    const token = ++openGeneration;
    panelLoader?.clearFloatingPanelError?.('voice-runtime');
    if (state && tab) state.setActiveTab(tab);
    try {
      if (opts?.startVoice) {
        const sess = await startSession({ caseId, tab, encounter: Boolean(opts.encounter), compactOnly: Boolean(opts.compactOnly), _token: token });
        return Boolean(sess);
      }
      const rt = await ensureRuntime();
      if (disposed || token !== openGeneration) return false;
      if (rt && typeof rt.openForCase === 'function') {
        return Boolean(await rt.openForCase(caseId, tab, opts));
      }
      return false;
    } catch (error) {
      if (!disposed && token === openGeneration) {
        panelLoader?.showFloatingPanelError?.('voice-runtime', error, () => openForCase(caseId, tab, opts), {
          onClose: () => { openGeneration++; }
        });
      }
      return false;
    }
  }

  async function prepareNearby(caseId) {
    if (disposed || !caseId) return false;
    try {
      const rt = await ensureRuntime();
      if (disposed) return false;
      rt?.prepareNearby?.(caseId);
      return true;
    } catch {
      return false;
    }
  }

  function releaseNearby() {
    runtime?.releaseNearby?.();
  }

  function pauseEncounter(caseId) {
    if (activeSession && (!caseId || activeSession.case_id === caseId)) {
      phase = 'paused';
      emit();
    }
    runtime?.pauseEncounter?.(caseId);
  }

  function mountTriggers() {
    if (!doc || typeof doc.getElementById !== 'function') return;
    const voiceBtn = doc.getElementById('voice-open');
    if (voiceBtn) {
      voiceBtn.addEventListener('click', () => {
        const id = state?.getActiveCaseId?.() || win?.YodResidentAgents?.getSelection?.()?.case_id;
        void openForCase(id, state?.getActiveTab?.() || 'ppp', { startVoice: true, compactOnly: true });
      }, { signal: abortController.signal });
    }
    const compBtn = doc.getElementById('computer-open');
    if (compBtn) {
      compBtn.hidden = true;
      compBtn.addEventListener('click', () => {
        const id = state?.getActiveCaseId?.() || win?.YodResidentAgents?.getSelection?.()?.case_id;
        if (id) void openForCase(id, 'ppp');
      }, { signal: abortController.signal });
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    openGeneration++;
    abortController.abort();
    panelLoader?.clearFloatingPanelError?.('voice-runtime');
    if (activeSession) {
      activeSession.status = 'closed';
      try { activeSession.handle?.close?.('dispose'); } catch {}
      activeSession = null;
    }
    openingSession = null;
    try { runtime?.dispose?.(); } catch {}
    runtime = null;
    phase = 'closed';
    listeners.clear();
    if (win) {
      if (win.YodVoiceWorkspace === facade) delete win.YodVoiceWorkspace;
      if (win.YodAgentWorkspace === workspaceBridge) delete win.YodAgentWorkspace;
    }
  }

  mountTriggers();

  const facade = {
    isOpen: () => Boolean(runtime?.isOpen?.()),
    show(tab = 'ppp') {
      const id = state?.getActiveCaseId?.() || win?.YodResidentAgents?.getSelection?.()?.case_id;
      if (runtime?.show) { runtime.show(tab); return true; }
      if (id) { void openForCase(id, tab); return true; }
      return false;
    },
    openForCase,
    startSession,
    stopSession,
    close,
    onTabChange,
    prepareNearby,
    releaseNearby,
    pauseEncounter,
    ensureRuntime,
    getState,
    getRuntime: () => runtime,
    subscribe(fn) {
      if (disposed || typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose
  };

  const workspaceBridge = {
    openForCase: (id, tab = 'ppp') => {
      const sel = win?.YodResidentAgents?.getSelection?.();
      if (!sel || sel.case_id !== id) return false;
      void openForCase(id, tab);
      return true;
    }
  };

  if (win) {
    win.YodVoiceWorkspace = facade;
    win.YodAgentWorkspace = workspaceBridge;
    win.dispatchEvent?.(new CustomEvent('yod-voice-workspace-ready', { detail: null }));
  }

  return facade;
}
