// M17-05 · Controlador ligero de Voz al arranque con guarda singleton estricta (O05, O06, O07, R2-02..R2-05, R3-02).
// Descarga el motor pesado (panels/voice-runtime.mjs: live-voice-core + live-voice + live-voice.css)
// únicamente al pulsar Hablar, abrir puesto o entrar en proximidad (<10 m).
// Garantiza: singleflight real por expediente, cambio limpio A->B sin autocancelarse,
// sincronización real de cierre interno del diálogo, 0 sesiones ficticias y 0 unhandledrejection.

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
  let openingSession = null; // { caseId, promise }
  let openGeneration = 0;
  let closingForSwitch = false;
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

  // R3-02 / R4-02: Sync internal runtime dialog dismissal back into voice-controller state,
  // ignoring late native 'close' events from a previous case once the next case's dialog is already open.
  function handleRuntimeDialogClosed(info = null) {
    if (disposed || closingForSwitch) return;
    if (runtime && typeof runtime.isDialogOpen === 'function' && runtime.isDialogOpen()) return;
    if (info && activeSession) {
      if (info.sessionSeq != null && activeSession.session_seq != null && info.sessionSeq !== activeSession.session_seq) return;
      if (info.caseId && activeSession.case_id && info.caseId !== activeSession.case_id) return;
    }
    if (activeSession && activeSession.usesRuntimeDialog) {
      activeSession.status = 'closed';
      activeSession.close_reason = 'dialog_close';
      activeSession = null;
    }
    if (!openingSession && !activeSession && phase !== 'idle') {
      phase = 'idle';
      emit();
    }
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
        ? await mod.mountVoiceRuntime({
          win,
          doc,
          state,
          panelLoader,
          bindOpenButton: false,
          registerGlobal: false,
          onDialogClose: handleRuntimeDialogClosed
        })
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

  // R3-02: Internal session close used when switching A -> B WITHOUT incrementing openGeneration.
  async function closeActiveSessionInternal(reason = 'case_switch') {
    const prev = activeSession;
    activeSession = null;
    if (!prev) return;
    prev.status = 'closed';
    prev.close_reason = reason;
    closingForSwitch = true;
    try {
      if (prev.handle && typeof prev.handle.close === 'function') {
        await prev.handle.close(reason);
      } else if (prev.usesRuntimeDialog && runtime && typeof runtime.closeSession === 'function') {
        await runtime.closeSession(reason);
      }
    } catch {} finally {
      closingForSwitch = false;
    }
  }

  // O06 / R2-03 / R3-02: Strict singleton guard with real singleflight, clean A->B switching,
  // internal dialog close sync, and zero fake sessions on rejection.
  async function startSession({ caseId = null, tab = null, encounter = false, compactOnly = false, explicitVoice = false, sessionFactory = null } = {}) {
    if (disposed) return null;
    const targetCaseId = caseId || state?.getActiveCaseId?.() || win?.YodResidentAgents?.getSelection?.()?.case_id || null;
    if (tab && state) state.setActiveTab(tab);

    // 1) Reconcile stale activeSession if its underlying runtime dialog was closed internally!
    if (activeSession && activeSession.status !== 'closed' && activeSession.usesRuntimeDialog && !sessionFactory) {
      if (runtime && typeof runtime.isDialogOpen === 'function' && !runtime.isDialogOpen()) {
        activeSession.status = 'closed';
        activeSession.close_reason = 'dialog_close';
        activeSession = null;
        if (!openingSession && phase !== 'idle') phase = 'idle';
      }
    }

    // 2) Singleflight FIRST (BEFORE bumping openGeneration): concurrent opens for the same case share ONE flight!
    if (openingSession && (openingSession.caseId === targetCaseId || !targetCaseId)) {
      duplicateAttemptsBlocked++;
      return openingSession.promise;
    }

    // 3) Reuse genuinely open active session for the same case without duplicating!
    if (activeSession && activeSession.status !== 'closed' && (activeSession.case_id === targetCaseId || !targetCaseId)) {
      if (explicitVoice && !sessionFactory && runtime && typeof runtime.openForCase === 'function' && runtime.isVoiceActive?.() === false) {
        await runtime.openForCase(targetCaseId, tab || state?.getActiveTab?.() || 'ppp', {
          startVoice: true, encounter: false, compactOnly, explicitVoice: true
        });
        return activeSession;
      }
      duplicateAttemptsBlocked++;
      return activeSession;
    }

    // 4) New open or explicit case switch A -> B: allocate ONE new generation token synchronously.
    const token = ++openGeneration;
    const prevSwitchNeeded = Boolean(activeSession && activeSession.status !== 'closed' && activeSession.case_id !== targetCaseId);
    phase = 'preparing';
    emit();

    const entry = { caseId: targetCaseId, promise: null };
    entry.promise = (async () => {
      try {
        if (prevSwitchNeeded) {
          await closeActiveSessionInternal('case_switch');
        }
        if (disposed || token !== openGeneration) {
          if (!activeSession) { phase = disposed ? 'closed' : 'idle'; emit(); }
          return null;
        }
        const rt = sessionFactory ? null : await ensureRuntime();
        if (disposed || token !== openGeneration) {
          if (!activeSession) { phase = disposed ? 'closed' : 'idle'; emit(); }
          return null;
        }
        // If switching while runtime dialog was still open from an untracked openForCase, close it cleanly first.
        if (rt && typeof rt.isDialogOpen === 'function' && rt.isDialogOpen() && typeof rt.closeSession === 'function' && prevSwitchNeeded) {
          closingForSwitch = true;
          try { await rt.closeSession('case_switch'); } catch {} finally { closingForSwitch = false; }
        }
        const sid = (win?.crypto?.randomUUID?.() || `voice-${Date.now()}-${sessionsCreated + 1}`);
        let handle = null;
        let opened = false;
        const usesRuntimeDialog = typeof sessionFactory !== 'function';
        if (typeof sessionFactory === 'function') {
          handle = await sessionFactory({ session_id: sid, case_id: targetCaseId, encounter, compactOnly });
          opened = Boolean(handle) && handle !== false;
        } else if (rt && typeof rt.openForCase === 'function') {
          if (targetCaseId) {
            handle = await rt.openForCase(targetCaseId, tab || state?.getActiveTab?.() || 'ppp', {
              startVoice: true, encounter, compactOnly, ...(explicitVoice ? { explicitVoice: true } : {})
            });
            opened = Boolean(handle) && handle !== false;
          } else {
            opened = false;
          }
        }
        if (disposed || token !== openGeneration) {
          try { handle?.close?.(); } catch {}
          if (usesRuntimeDialog && rt?.isDialogOpen?.()) {
            closingForSwitch = true;
            try { await rt.closeSession?.('cancelled'); } catch {} finally { closingForSwitch = false; }
          }
          if (!activeSession) { phase = disposed ? 'closed' : 'idle'; emit(); }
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
          session_seq: sessionsCreated,
          case_id: targetCaseId,
          status: 'active',
          started_at: Date.now(),
          usesRuntimeDialog,
          handle
        };
        phase = 'active';
        emit();
        return activeSession;
      } catch (error) {
        if (!activeSession) {
          phase = disposed ? 'closed' : 'idle';
          emit();
        }
        throw error;
      }
    })();

    openingSession = entry;
    try {
      return await entry.promise;
    } finally {
      if (openingSession === entry) openingSession = null;
    }
  }

  async function stopSession(reason = 'user') {
    openGeneration++;
    if (!activeSession && !openingSession) {
      if (phase !== 'closed') { phase = 'idle'; emit(); }
      return;
    }
    await closeActiveSessionInternal(reason);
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
    panelLoader?.clearFloatingPanelError?.('voice-runtime');
    if (state && tab) state.setActiveTab(tab);
    if (opts?.startVoice) {
      try {
        const sess = await startSession({
          caseId,
          tab,
          encounter: Boolean(opts.encounter),
          compactOnly: Boolean(opts.compactOnly),
          explicitVoice: Boolean(opts.explicitVoice)
        });
        return Boolean(sess);
      } catch (error) {
        if (!disposed) {
          panelLoader?.showFloatingPanelError?.('voice-runtime', error, () => openForCase(caseId, tab, opts), {
            onClose: () => { openGeneration++; }
          });
        }
        return false;
      }
    }
    const token = ++openGeneration;
    try {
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
        void openForCase(id, state?.getActiveTab?.() || 'ppp', { startVoice: true, compactOnly: true, explicitVoice: true });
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
    isDialogOpen: () => Boolean(runtime?.isDialogOpen?.()),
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
