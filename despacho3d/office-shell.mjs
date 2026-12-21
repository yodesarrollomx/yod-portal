// M17-05 · Punto de entrada único de la Oficina 3D ligera (O05–O10, R2-01..R2-05).
// Sustituye los 15 <script type="module"> dispersos + agents.js (640 KB) + setTimeout inline.
// Solo carga los 6 módulos núcleo en arranque; todos los paneles diferidos pasan por panel-loader.mjs
// con invalidación por generación, recuperación de fallos HTTP 503 sin unhandledrejection y dispose completo.
import { installOfficeLifecycle } from './office-lifecycle.mjs?v=m1705';
import { mountOfficeLoading } from './office-loading.mjs?v=m1705';
import { getOfficeState } from './office-state.mjs?v=m1705';
import { createPanelLoader } from './panel-loader.mjs?v=m1705';
import { createSceneController } from './scene-controller.mjs?v=m1705';
import { createVoiceController } from './voice-controller.mjs?v=m1705';
import { WORKSPACE_TABS, createLightWorkspace } from './agent-workspace.mjs?v=m1705';
import { AUTONES_MULTIPLES } from './office-config.mjs?v=m1705';
import { createResidentAgents } from './resident-agents.mjs?v=m1705';
import { createAuthorizedCases } from './authorized-cases.mjs?v=m1705';
import { createOfficePreparation, officeFastSessions } from './office-preparation.mjs?v=m1705';
import { AUTHORITY_REFRESH_MS, authorityRefreshDue } from './authority-lease.mjs?v=m1705';
import { createCaseSelectionHandoff } from './case-selection-handoff.mjs?v=m1705';
import { createResidentOpening } from './resident-opening.mjs?v=m1705';
import { mountResidentDock } from './resident-dock.mjs?v=m1705';
import { mountOfficeEntry } from './office-entry.mjs?v=m1705';

export { WORKSPACE_TABS, createLightWorkspace };

let activeShell = null;

export function mountOfficeShell({
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  panelLoader: injectedPanelLoader = null,
  startSceneImpl = null
} = {}) {
  if (!win || !doc) return null;
  if (activeShell && !activeShell.isDisposed()) return activeShell;

  win.__yodShellOwnsLoading = true;
  win.__yodShellOwnsHairline = true;
  if (!Array.isArray(win.__yodDespachoBootErrors)) win.__yodDespachoBootErrors = [];
  if (!win.YodOfficeLifecycle) {
    win.YodOfficeLifecycle = installOfficeLifecycle({ window: win, document: doc });
  }
  const lifecycle = win.YodOfficeLifecycle;
  const loading = mountOfficeLoading({ win, doc });
  const state = getOfficeState(win);
  const panelLoader = injectedPanelLoader || createPanelLoader({ doc });
  const sceneController = createSceneController({
    win,
    doc,
    state,
    panelLoader,
    ...(typeof startSceneImpl === 'function' ? { startSceneImpl } : {})
  });
  const voiceController = createVoiceController({ win, doc, state, panelLoader });

  let disposed = false;
  let idleHandle = null;
  const shellTimers = new Set();
  const runtimeHandles = new Map();

  function reportBootFailure(subsystem, err) {
    if (disposed) return;
    const rawMsg = String(err?.message || err || 'boot_failed');
    const message = rawMsg.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 240);
    const entry = { subsystem: String(subsystem || 'unknown'), message, at: Date.now() };
    try { console.error('[despacho] boot failed (' + entry.subsystem + '):', entry.message); } catch {}
    if (!Array.isArray(win.__yodDespachoBootErrors)) win.__yodDespachoBootErrors = [];
    win.__yodDespachoBootErrors.push(entry);
    if (win.__yodDespachoBootErrors.length > 20) {
      win.__yodDespachoBootErrors.splice(0, win.__yodDespachoBootErrors.length - 20);
    }
    try {
      const ev = typeof CustomEvent === 'function'
        ? new CustomEvent('yod-despacho-boot-error', { detail: { ...entry } })
        : { type: 'yod-despacho-boot-error', detail: { ...entry } };
      win.dispatchEvent?.(ev);
    } catch {}
  }

  function registerRuntimeHandle(name, handle) {
    if (!handle) return;
    if (disposed) {
      try { handle.dispose?.(); } catch {}
      return;
    }
    const prev = runtimeHandles.get(name);
    if (prev && prev !== handle) {
      try { prev.dispose?.(); } catch {}
    }
    runtimeHandles.set(name, handle);
  }

  function setShellTimer(fn, ms) {
    if (disposed) return null;
    const id = setTimeout(() => {
      shellTimers.delete(id);
      if (!disposed) fn();
    }, ms);
    shellTimers.add(id);
    return id;
  }

  // Managed replacement for the former inline setTimeout(..., 18000) in index.html (O09).
  setShellTimer(() => {
    if (!win.officeReady) {
      const hint = doc.querySelector('#loading small');
      if (hint) hint.textContent = 'Está tardando más de lo esperado. Si no abre, recarga el enlace.';
    }
  }, 18000);

  // --- Lightweight CubefarmYOD facade (0 KB React, 0 KB xterm at startup; O08/R2-04 guarded) ---
  let modalController = null;
  let modalOpening = null;
  let modalGen = 0;
  let modalOpenWanted = false;
  let cachedProfile = null;
  const profileSubscribers = new Set();

  function emitProfile(profile) {
    cachedProfile = profile || null;
    for (const fn of [...profileSubscribers]) {
      try { fn(cachedProfile); } catch {}
    }
  }

  async function ensureAgentsModal() {
    if (disposed) return null;
    if (modalController) return modalController;
    if (modalOpening) return modalOpening;
    modalOpening = (async () => {
      const mod = await panelLoader.load('agents-modal');
      if (disposed) return null;
      const mountHost = doc.getElementById('cubefarm-agents') || doc.body;
      const ctrl = mod.createAgentsModal({
        win,
        doc,
        container: mountHost,
        state,
        panelLoader,
        onVisibility: open => {
          modalOpenWanted = Boolean(open);
          win.dispatchEvent(new CustomEvent('yod-agents-visibility', { detail: Boolean(open) }));
        },
        onProfile: emitProfile
      });
      if (disposed) {
        try { ctrl?.dispose?.(); } catch {}
        return null;
      }
      modalController = ctrl;
      registerRuntimeHandle('agents-modal', ctrl);
      return modalController;
    })();
    try {
      return await modalOpening;
    } finally {
      modalOpening = null;
    }
  }

  const cubefarmFacade = {
    open(tab = 'chat') {
      if (disposed) return false;
      const token = ++modalGen;
      modalOpenWanted = true;
      panelLoader.clearFloatingPanelError('agents-modal');
      if (modalController) {
        modalController.open(tab);
        return true;
      }
      void (async () => {
        try {
          const ctrl = await ensureAgentsModal();
          if (disposed || token !== modalGen || !modalOpenWanted || !ctrl) return;
          ctrl.open(tab);
        } catch (err) {
          if (disposed || token !== modalGen) return;
          modalOpenWanted = false;
          panelLoader.showFloatingPanelError('agents-modal', err, () => {
            cubefarmFacade.open(tab);
          }, {
            onClose: () => { cubefarmFacade.close(); }
          });
        }
      })();
      return true;
    },
    close() {
      modalGen++;
      modalOpenWanted = false;
      panelLoader.clearFloatingPanelError('agents-modal');
      modalController?.close?.();
    },
    isOpen: () => Boolean(modalController ? modalController.isOpen() : false),
    getProfile: () => modalController?.getProfile?.() || cachedProfile || win.YodResidentAgents?.getProfile?.() || null,
    subscribeProfile(fn) {
      if (typeof fn !== 'function') return () => {};
      profileSubscribers.add(fn);
      try { fn(cubefarmFacade.getProfile()); } catch {}
      return () => profileSubscribers.delete(fn);
    },
    openForCase(id) {
      const profile = cubefarmFacade.getProfile();
      if (typeof id === 'string' && (!profile || profile.case_id === id)) {
        return cubefarmFacade.open('chat');
      }
      return false;
    },
    read: () => modalController ? modalController.read() : Promise.resolve(false),
    hydrate: () => Promise.resolve(false),
    dispose() {
      modalGen++;
      modalOpenWanted = false;
      panelLoader.clearFloatingPanelError('agents-modal');
      modalController?.dispose?.();
      modalController = null;
      runtimeHandles.delete('agents-modal');
      profileSubscribers.clear();
    }
  };
  win.CubefarmYOD = cubefarmFacade;
  const agentsTrigger = doc.getElementById('agents-open');
  if (agentsTrigger) {
    agentsTrigger.disabled = false;
    sceneController.on(agentsTrigger, 'click', () => cubefarmFacade.open('chat'));
  }
  win.dispatchEvent(new CustomEvent('yod-agents-ready'));

  // --- Lightweight lazy facade for YodAgentMenu (circulo / radial; O08/R2-04 guarded) ---
  let circuloRuntime = null;
  let circuloLoading = null;
  let circuloGen = 0;
  let circuloOpenWanted = false;
  let pendingTicketSeq = 0;
  let activePendingTicket = null;

  async function ensureCirculo() {
    if (disposed) return null;
    if (circuloRuntime) return circuloRuntime;
    if (circuloLoading) return circuloLoading;
    circuloLoading = (async () => {
      const mod = await panelLoader.load('circulo');
      if (disposed) return null;
      const rt = mod.mountCirculoPanel({ win, doc, state, panelLoader });
      if (disposed) {
        try { rt?.dispose?.(); } catch {}
        return null;
      }
      circuloRuntime = rt;
      registerRuntimeHandle('circulo', rt);
      return circuloRuntime;
    })();
    try {
      return await circuloLoading;
    } finally {
      circuloLoading = null;
    }
  }

  function invokeCirculo(action, retryFn) {
    if (disposed) return false;
    const token = ++circuloGen;
    circuloOpenWanted = true;
    panelLoader.clearFloatingPanelError('circulo');
    if (circuloRuntime) {
      action(circuloRuntime);
      return true;
    }
    void (async () => {
      try {
        const rt = await ensureCirculo();
        if (disposed || token !== circuloGen || !circuloOpenWanted || !rt) return;
        action(rt);
      } catch (err) {
        if (disposed || token !== circuloGen) return;
        circuloOpenWanted = false;
        activePendingTicket = null;
        panelLoader.showFloatingPanelError('circulo', err, retryFn, {
          onClose: () => { circuloFacade.close('dismiss'); }
        });
      }
    })();
    return true;
  }

  const circuloFacade = {
    __isLazyFacade: true,
    showRadial(caseId, opts) {
      activePendingTicket = null;
      return invokeCirculo(rt => rt.showRadial?.(caseId, opts), () => circuloFacade.showRadial(caseId, opts));
    },
    showPending(caseId, opts) {
      if (disposed) return false;
      if (circuloRuntime) {
        activePendingTicket = null;
        circuloOpenWanted = true;
        panelLoader.clearFloatingPanelError('circulo');
        return circuloRuntime.showPending?.(caseId, opts) ?? false;
      }
      const ticket = ++pendingTicketSeq;
      activePendingTicket = { id: ticket, caseId, innerTicket: null };
      const started = invokeCirculo(rt => {
        const inner = rt.showPending?.(caseId, opts);
        if (activePendingTicket?.id === ticket) {
          if (inner === false || inner == null) activePendingTicket = null;
          else activePendingTicket.innerTicket = inner;
        }
      }, () => circuloFacade.showPending(caseId, opts));
      if (!started) {
        activePendingTicket = null;
        return false;
      }
      return ticket;
    },
    openForCase(caseId, target) {
      activePendingTicket = null;
      const opts = arguments[2];
      if (circuloRuntime) return circuloRuntime.openForCase?.(caseId, target, opts) || Promise.resolve(false);
      return (async () => {
        const token = ++circuloGen;
        circuloOpenWanted = true;
        try {
          const rt = await ensureCirculo();
          if (disposed || token !== circuloGen || !circuloOpenWanted || !rt) return false;
          return await rt.openForCase?.(caseId, target, opts) || false;
        } catch (err) {
          if (!disposed && token === circuloGen) {
            circuloOpenWanted = false;
            panelLoader.showFloatingPanelError('circulo', err, () => circuloFacade.openForCase(caseId, target, opts));
          }
          return false;
        }
      })();
    },
    isPending(caseId, ticket) {
      if (activePendingTicket && activePendingTicket.id === ticket && activePendingTicket.caseId === caseId) {
        if (activePendingTicket.innerTicket !== null) {
          return Boolean(circuloRuntime?.isPending?.(caseId, activePendingTicket.innerTicket));
        }
        return Boolean(circuloOpenWanted && !disposed);
      }
      return Boolean(circuloRuntime?.isPending?.(caseId, ticket));
    },
    close(reason) {
      circuloGen++;
      circuloOpenWanted = false;
      activePendingTicket = null;
      panelLoader.clearFloatingPanelError('circulo');
      circuloRuntime?.close?.(reason);
    },
    isProximity: () => Boolean(circuloRuntime?.isProximity?.()),
    isOpen: () => Boolean(circuloRuntime?.isOpen?.())
  };
  win.YodAgentMenu = circuloFacade;
  const circuloBtn = doc.getElementById('circulo-open');
  if (circuloBtn) {
    sceneController.on(circuloBtn, 'click', () => {
      activePendingTicket = null;
      invokeCirculo(rt => rt.open?.(), () => circuloBtn.click());
    });
  }

  // --- Lightweight lazy trigger for Entorno (O08/R2-04/R2-05 guarded, shared transport) ---
  const entornoBtn = doc.getElementById('entorno-open');
  let entornoRuntime = null;
  let entornoLoading = null;
  let entornoGen = 0;

  async function openEntorno() {
    if (disposed) return false;
    const token = ++entornoGen;
    panelLoader.clearFloatingPanelError('entorno');
    if (entornoRuntime) {
      entornoRuntime.open();
      return true;
    }
    try {
      if (!entornoLoading) {
        entornoLoading = (async () => {
          const mod = await panelLoader.load('entorno');
          if (disposed) return null;
          const handle = mod.mountEntornoPanel({ win, doc, state, bindButton: false, autoOpen: false });
          if (disposed) {
            try { handle?.dispose?.(); } catch {}
            return null;
          }
          entornoRuntime = handle;
          registerRuntimeHandle('entorno', handle);
          return handle;
        })().finally(() => { entornoLoading = null; });
      }
      const handle = await entornoLoading;
      if (disposed || token !== entornoGen || !handle) return false;
      handle.open();
      return true;
    } catch (err) {
      if (disposed || token !== entornoGen) return false;
      panelLoader.showFloatingPanelError('entorno', err, () => openEntorno(), {
        onClose: () => { entornoGen++; }
      });
      return false;
    }
  }

  function closeEntorno() {
    entornoGen++;
    panelLoader.clearFloatingPanelError('entorno');
    entornoRuntime?.close?.();
  }

  if (entornoBtn) {
    const showEntorno = /(?:^|[?&])entorno=1(?:&|$)/.test(win.location.search || '');
    if (showEntorno) entornoBtn.hidden = false;
    sceneController.on(entornoBtn, 'click', () => { void openEntorno(); });
  }

  // --- Lightweight lazy trigger for Biblioteca (O08/R2-04/R2-05 guarded, shared transport) ---
  const libraryBtn = doc.querySelector('[data-resident-library]');
  let bibliotecaRuntime = null;
  let bibliotecaLoading = null;
  let bibliotecaGen = 0;

  async function openBiblioteca() {
    if (disposed) return false;
    const token = ++bibliotecaGen;
    panelLoader.clearFloatingPanelError('biblioteca');
    if (bibliotecaRuntime) {
      bibliotecaRuntime.open?.();
      return true;
    }
    try {
      if (!bibliotecaLoading) {
        bibliotecaLoading = (async () => {
          const mod = await panelLoader.load('biblioteca');
          if (disposed) return null;
          const rt = mod.mountBibliotecaPanel({ win, doc, state });
          if (disposed) {
            try { rt?.dispose?.(); } catch {}
            return null;
          }
          bibliotecaRuntime = rt;
          registerRuntimeHandle('biblioteca', rt);
          return rt;
        })().finally(() => { bibliotecaLoading = null; });
      }
      const rt = await bibliotecaLoading;
      if (disposed || token !== bibliotecaGen || !rt) return false;
      rt.open?.();
      return true;
    } catch (err) {
      if (disposed || token !== bibliotecaGen) return false;
      panelLoader.showFloatingPanelError('biblioteca', err, () => openBiblioteca(), {
        onClose: () => { bibliotecaGen++; }
      });
      return false;
    }
  }

  if (libraryBtn) {
    sceneController.on(libraryBtn, 'click', () => { void openBiblioteca(); });
  }

  // --- Shared-transport resident coordination (O06/R2-03: 1 single frameTransport for entire window) ---
  const transport = state.getTransport();
  const residentHost = doc.getElementById('resident-agent');
  let residentApi = null;
  let authorized = null;
  let officePreparation = null;
  let selectionHandoff = null;
  if (residentHost) {
    const label = residentHost.querySelector('[data-resident-status]');
    const caseName = residentHost.querySelector('[data-resident-case]');
    const talk = residentHost.querySelector('[data-resident-talk]');
    const write = residentHost.querySelector('[data-resident-write]');
    const visitBtn = residentHost.querySelector('[data-resident-visit]');
    const notices = {
      loading: 'Preparando tu despacho…',
      preparing: 'Preparando conversación…',
      standby: 'En espera · disponible',
      observe: 'Disponible para consultar',
      offline: 'Presente · sin conexión',
      reconnecting: 'Recuperando conexión…',
      selection_required: 'Elige un proyecto autorizado para entrar.',
      unauthorized: 'Valida tu acceso a YOD OS'
    };
    let voicePhase = 'idle';
    const shouldRefreshAuthority = () => !doc.hidden || !['idle', 'error'].includes(voicePhase);
    selectionHandoff = createCaseSelectionHandoff();
    const resident = createResidentAgents({
      transport,
      onChange: paintResident,
      isVisible: shouldRefreshAuthority,
      takeSelection: id => selectionHandoff.consume(id)
    });

    function paintResident(st) {
      const active = !['idle', 'error'].includes(voicePhase);
      const sel = st.selection;
      state.setSelection(sel);
      emitProfile(sel?.avatar || null);
      residentHost.hidden = true;
      if (residentHost.querySelector('h2')) residentHost.querySelector('h2').textContent = sel?.avatar?.name || sel?.name || 'Autón';
      residentHost.dataset.state = active ? 'talking' : st.phase;
      if (label) label.textContent = active
        ? (voicePhase === 'listening' ? 'Conversando contigo' : voicePhase === 'reconnecting' ? 'Recuperando voz…' : voicePhase === 'closing' ? 'Guardando conversación…' : 'Conectando voz…')
        : notices[st.phase];
      if (caseName) caseName.textContent = sel?.name || 'Tu expediente autorizado se prepara al entrar.';
      const operable = !!resident?.getSelection?.();
      if (talk) talk.disabled = !(operable && sel?.can_enqueue && sel?.agent_ready !== false && sel?.record_only !== true) || active;
      if (write) write.disabled = !operable;
      if (visitBtn) visitBtn.disabled = !sel?.avatar || !win.despacho;
      if (libraryBtn) libraryBtn.disabled = !(operable && sel?.can_enqueue && sel?.agent_ready);
    }

    residentApi = { ...resident };
    officePreparation = createOfficePreparation({
      mint: p => transport.mintFastSession(p),
      visible: () => !doc.hidden,
      selectedOnly: true,
      getSelectedCase: () => resident.getSelection()?.case_id,
      onResult: (id, ok) => { if (resident.getSelection()?.case_id === id) resident.markPrepared(id, ok); }
    });
    const prepareCatalog = () => void officePreparation.update(authorized?.snapshot().cases || []);
    const authorizedListeners = new Set(), catalogListeners = new Set();

    if (AUTONES_MULTIPLES) {
      authorized = createAuthorizedCases({
        transport,
        reuseCatalog: true,
        beforeSelect: () => ['idle', 'error'].includes(voicePhase),
        onChange: st => {
          selectionHandoff.reconcile(st);
          resident.reconcileCatalog(st);
          state.setAuthorizedCases(st.cases || []);
          for (const fn of catalogListeners) fn(st);
          if (st.phase === 'unauthorized') {
            officePreparation.clear();
            state.resetForSessionChange();
          } else if (st.phase === 'current') {
            void officePreparation.update(st.cases);
            if (Array.isArray(st.cases) && st.cases.length) {
              void ensureRoomWork();
              if (!tuPalabraRuntime) setShellTimer(() => maybeBootTuPalabra(resident.getSelection?.() || state.getSelection?.()), 300);
            }
          }
          for (const fn of authorizedListeners) fn(st.cases.map(c => c.avatar).filter(Boolean));
        }
      });
      residentApi.subscribeCatalog = fn => { catalogListeners.add(fn); fn(authorized.snapshot()); return () => catalogListeners.delete(fn); };
      residentApi.subscribeAuthorizedProfiles = fn => { authorizedListeners.add(fn); fn(residentApi.getAuthorizedProfiles()); return () => authorizedListeners.delete(fn); };
      residentApi.getAuthorizedProfiles = () => authorized.snapshot().cases.map(c => c.avatar).filter(Boolean);
      residentApi.getAuthorizedCases = () => authorized.snapshot().cases;
      residentApi.selectCase = async (id, { isCurrent = () => true } = {}) => {
        if (!['idle', 'error'].includes(voicePhase)) return false;
        if (isCurrent() && authorized.snapshot().cases.some(c => c.case_id === id) && win.parent !== win) {
          win.parent.postMessage({ type: 'yod:case:selection', version: 1, case_id: id }, win.location.origin);
        }
        const attempt = selectionHandoff.begin(id);
        try {
          const chosen = await authorized.select(id, { onResolved: raw => selectionHandoff.capture(attempt, raw) });
          const ready = chosen && selectionHandoff.current(attempt) && isCurrent() && ['idle', 'error'].includes(voicePhase) ? await resident.selectCase(id) : false;
          if (ready) {
            prepareCatalog();
            tuPalabraRuntime?.onCaseChange?.(id);
          }
          return ready;
        } finally {
          selectionHandoff.finish(attempt);
        }
      };
      sceneController.registerInterval(() => { if (shouldRefreshAuthority()) void authorized.refresh(); }, AUTHORITY_REFRESH_MS);
      void authorized.refresh().then(() => resident.refresh());
      sceneController.registerDisposable(() => authorized.dispose());
    } else {
      void resident.refresh();
    }

    residentApi.openForCase = createResidentOpening({
      getResidents: () => residentApi,
      getMenu: () => win.YodAgentMenu,
      beforeOpen: () => win.despacho?.closeSheets?.(false),
      canSelect: () => ['idle', 'error'].includes(voicePhase),
      openStation: async id => win.YodVoiceWorkspace?.openForCase(id, 'ppp') || false
    });

    win.YodResidentAgents = residentApi;
    const residentDock = mountResidentDock({ win, doc });
    if (residentDock) sceneController.registerDisposable(() => residentDock.dispose());
    win.dispatchEvent(new CustomEvent('yod-residents-ready', { detail: null }));

    if (talk) sceneController.on(talk, 'click', () => doc.getElementById('voice-open')?.click());
    if (write) sceneController.on(write, 'click', () => win.CubefarmYOD?.open('chat'));
    if (visitBtn) sceneController.on(visitBtn, 'click', async () => { if (resident.getSelection()?.avatar && win.despacho) await win.despacho.visit('case'); });

    sceneController.on(win, 'yod-voice-state', e => {
      voicePhase = e.detail?.phase || 'idle';
      paintResident(resident.snapshot());
      win.despacho?.setAgentActivity?.(voicePhase === 'listening' ? 'talk' : 'sit');
    });
    sceneController.on(win, 'yod-agents-visibility', e => {
      residentHost.hidden = true;
      tuPalabraRuntime?.setLauncherHidden?.(Boolean(e?.detail));
    });
    sceneController.on(win, 'yod-agents-ready', () => paintResident(resident.snapshot()));
    sceneController.on(win, 'yod-office-ready', () => paintResident(resident.snapshot()));
    const refreshOnWake = () => {
      if (authorized && authorityRefreshDue(authorized.snapshot())) void authorized.refresh();
      if (authorityRefreshDue(resident.snapshot())) void resident.refresh();
      prepareCatalog();
    };
    sceneController.on(win, 'online', refreshOnWake);
    sceneController.on(win, 'yod-data-invalidated', () => {
      if (doc.hidden) return;
      if (authorized) void authorized.refresh();
      void resident.refresh();
    });
    sceneController.on(doc, 'visibilitychange', () => { if (!doc.hidden) refreshOnWake(); });
    sceneController.registerDisposable(() => {
      officePreparation?.close?.();
      selectionHandoff?.invalidate?.();
      resident.dispose();
      delete win.YodResidentAgents;
    });
  }

  const entry = mountOfficeEntry({ win, doc });
  if (entry) sceneController.registerDisposable(() => entry.dispose());

  // --- Data continuity bridge routed through the SINGLE shared frameTransport (R2-03: 1 message listener total) ---
  let dataInvalidationQueued = false;
  const offDataChanged = transport.onMessage(event => {
    const m = event.data;
    if (event.origin !== win.location.origin || event.source !== win.parent || win.parent === win || !m ||
      Object.keys(m).sort().join(',') !== 'type,version' || m.type !== 'yod:data:changed' || m.version !== 1 || dataInvalidationQueued) return;
    dataInvalidationQueued = true;
    setShellTimer(() => {
      dataInvalidationQueued = false;
      if (doc.hidden || disposed) return;
      if (win.CubefarmYOD?.isOpen?.()) void win.CubefarmYOD.read();
      win.dispatchEvent(new Event('yod-data-invalidated'));
    }, 200);
  });
  sceneController.registerDisposable(offDataChanged);

  // --- Deferred post-paint / catalog-triggered RoomWork observer (Bug #32: live auton_status without O05/R2-03 regression) ---
  let roomWorkRuntime = null;
  let roomWorkLoading = null;
  async function ensureRoomWork() {
    if (disposed || win.YodRoomWork) return roomWorkRuntime;
    if (roomWorkRuntime) return roomWorkRuntime;
    if (roomWorkLoading) return roomWorkLoading;
    roomWorkLoading = (async () => {
      const mod = await panelLoader.load('room-work');
      if (disposed || win.YodRoomWork || typeof mod?.mountRoomWorkRuntime !== 'function') return null;
      const rt = mod.mountRoomWorkRuntime({ win, doc, transport });
      if (disposed) {
        try { rt?.dispose?.(); } catch {}
        return null;
      }
      roomWorkRuntime = rt;
      registerRuntimeHandle('room-work', rt);
      return rt;
    })().catch(err => {
      reportBootFailure('room-work', err);
      return null;
    }).finally(() => { roomWorkLoading = null; });
    return roomWorkLoading;
  }

  // --- Deferred post-paint / on-demand «Tu Palabra» tray for Dirección (M18-03, 0 B at startup, hides on 403) ---
  let tuPalabraRuntime = null;
  let tuPalabraLoading = null;
  let tuPalabraGen = 0;
  let tuPalabraAutoCheckedCase = null;
  function isOperableMotorCase(c) {
    return Boolean(c?.case_id && c.record_only !== true && c.can_enqueue === true && c.agent_ready !== false);
  }
  function listTuPalabraCases() {
    if (typeof authorized !== 'undefined' && typeof authorized?.snapshot === 'function') {
      const snap = authorized.snapshot();
      if (Array.isArray(snap?.cases)) return snap.cases;
    }
    const fromApi = residentApi?.getAuthorizedCases?.();
    if (Array.isArray(fromApi)) return fromApi;
    const fromState = state.getAuthorizedCases?.();
    return Array.isArray(fromState) ? fromState : [];
  }
  function pickTuPalabraHostCase(preferredCaseId = null) {
    const cases = listTuPalabraCases();
    const sel = residentApi?.getSelection?.() || state.getSelection?.();
    if (preferredCaseId) {
      if (sel?.case_id === preferredCaseId && isOperableMotorCase(sel)) return sel;
      const preferred = cases.find(c => c?.case_id === preferredCaseId && isOperableMotorCase(c));
      if (preferred) return preferred;
    }
    if (isOperableMotorCase(sel)) return sel;
    return cases.find(isOperableMotorCase) || null;
  }
  function getTuPalabraCaseLabel(caseId) {
    if (!caseId) return '';
    const sel = residentApi?.getSelection?.() || state.getSelection?.();
    if (sel?.case_id === caseId && sel.name) return sel.name;
    const match = listTuPalabraCases().find(c => c?.case_id === caseId);
    return match?.name || match?.avatar?.name || '';
  }
  function maybeBootTuPalabra(sel) {
    if (disposed || doc.hidden) return;
    const hostCase = isOperableMotorCase(sel) ? sel : pickTuPalabraHostCase(sel?.case_id);
    if (!hostCase?.case_id) return;
    if (sel?.case_id) {
      if (tuPalabraAutoCheckedCase === sel.case_id && (tuPalabraRuntime || tuPalabraLoading)) return;
      tuPalabraAutoCheckedCase = sel.case_id;
    } else {
      if (tuPalabraAutoCheckedCase === hostCase.case_id && (tuPalabraRuntime || tuPalabraLoading)) return;
      tuPalabraAutoCheckedCase = hostCase.case_id;
    }
    void ensureTuPalabra().then(rt => {
      if (!disposed && rt) return rt.refresh();
    }).catch(err => {
      reportBootFailure('tu-palabra', err);
    });
  }
  if (residentApi?.subscribe) {
    const offTp = residentApi.subscribe(st => {
      const sel = st?.selection || residentApi.getSelection?.();
      const hostCase = isOperableMotorCase(sel) ? sel : pickTuPalabraHostCase(sel?.case_id);
      const checkKey = sel?.case_id || hostCase?.case_id;
      if (hostCase?.case_id && !tuPalabraRuntime && tuPalabraAutoCheckedCase !== checkKey) {
        setShellTimer(() => maybeBootTuPalabra(residentApi.getSelection?.() || sel), 300);
      }
    });
    sceneController.registerDisposable(offTp);
  }

  async function ensureTuPalabra() {
    if (disposed) return null;
    if (tuPalabraRuntime) return tuPalabraRuntime;
    if (tuPalabraLoading) return tuPalabraLoading;
    tuPalabraLoading = (async () => {
      const mod = await panelLoader.load('tu-palabra');
      if (disposed || typeof mod?.mountTuPalabraLauncher !== 'function') return null;
      let rt = null;
      const openItemSurface = async (item, tab) => {
        rt?.close?.();
        const cid = item?.case_id || residentApi?.getSelection?.()?.case_id || state.getSelection?.()?.case_id;
        if (!cid || disposed) return;
        const currentId = residentApi?.getSelection?.()?.case_id || state.getSelection?.()?.case_id;
        if (currentId !== cid && typeof residentApi?.openForCase === 'function') {
          const switched = await residentApi.openForCase(cid);
          if (!switched || disposed) return;
        } else {
          const opened = await win.YodVoiceWorkspace?.openForCase?.(cid, tab);
          if (opened === false || disposed) return;
        }
        win.YodVoiceWorkspace?.show?.(tab);
      };
      rt = mod.mountTuPalabraLauncher({
        doc,
        getCase: () => residentApi?.getSelection?.()?.case_id || state.getSelection?.()?.case_id || null,
        canWrite: () => Boolean(pickTuPalabraHostCase()),
        getCaseLabel: getTuPalabraCaseLabel,
        onOpenPpp: item => { void openItemSurface(item, 'ppp'); },
        onOpenCouncil: item => { void openItemSurface(item, 'meeting'); },
        request: async (path, opts = {}) => {
          const requestedCaseId = opts?.caseId || opts?.body?.case_id || null;
          const isMilestone = path === '/council/run-milestone';
          const hostCase = isMilestone && requestedCaseId ? {case_id: requestedCaseId} : pickTuPalabraHostCase(requestedCaseId);
          const targetCaseId = hostCase?.case_id || null;
          if (!targetCaseId) throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
          const timeoutMs = isMilestone ? 120000 : 30000;
          const doReq = async (retried = false) => {
            const raw = await officeFastSessions.ensure(targetCaseId, p => transport.mintFastSession(p), {priority: false, channel: 'human_ui'});
            if (!raw?.ok || !raw.token || !raw.endpoint) throw Object.assign(new Error('unauthorized'), {status: 401, code: 'unauthorized'});
            const method = opts?.method === 'POST' ? 'POST' : 'GET';
            const resp = await fetch(raw.endpoint + path, {
              method,
              cache: 'no-store',
              credentials: 'omit',
              redirect: 'error',
              signal: AbortSignal.timeout(timeoutMs),
              headers: {
                Authorization: 'Bearer ' + raw.token,
                ...(method === 'POST' ? {'Content-Type': 'application/json'} : {})
              },
              ...(method === 'POST' ? {body: JSON.stringify(opts?.body ?? {})} : {})
            });
            if (resp.status === 401 && !retried) {
              officeFastSessions.forget(targetCaseId, 'human_ui');
              return doReq(true);
            }
            let body = null;
            try { body = await resp.json(); } catch {}
            if (!resp.ok) {
              const err = new Error(body?.error || (resp.status === 403 ? 'director_only_forbidden' : 'unavailable'));
              err.status = resp.status;
              err.code = body?.error || (resp.status === 403 ? 'director_only_forbidden' : 'unavailable');
              throw err;
            }
            return body;
          };
          return doReq(false);
        }
      });
      if (disposed) {
        try { rt?.dispose?.(); } catch {}
        return null;
      }
      tuPalabraRuntime = rt;
      registerRuntimeHandle('tu-palabra', rt);
      return rt;
    })().finally(() => { tuPalabraLoading = null; });
    return tuPalabraLoading;
  }

  async function openTuPalabra() {
    if (disposed) return false;
    const token = ++tuPalabraGen;
    try {
      const rt = await ensureTuPalabra();
      if (disposed || token !== tuPalabraGen || !rt) return false;
      return await rt.open();
    } catch (err) {
      reportBootFailure('tu-palabra', err);
      return false;
    }
  }

  // --- Mount 3D scene singleton & defer decorative hairline-access + Tu Palabra to idle after officeReady ---
  const scenePromise = sceneController.mount().then(inst => {
    if (disposed) return inst;
    const scheduleIdle = () => {
      if (disposed) return;
      const runHairline = () => {
        idleHandle = null;
        if (disposed || doc.hidden) return;
        void panelLoader.load('hairline').then(mod => {
          if (disposed) return;
          const stop = typeof mod?.installHairline === 'function' ? mod.installHairline(doc) : null;
          registerRuntimeHandle('hairline', { dispose() { try { stop?.(); mod?.disposeHairline?.(); } catch {} } });
        }).catch(err => {
          reportBootFailure('hairline', err);
        });
        // M18-03 + Bug #32: Deferred post-paint check for live auton states and Dirección-only «Tu Palabra» badge.
        void ensureRoomWork();
        const activeSel = residentApi?.getSelection?.() || state.getSelection?.();
        maybeBootTuPalabra(activeSel);
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleHandle = { kind: 'idle', id: win.requestIdleCallback(runHairline, { timeout: 6000 }) };
      } else {
        const tid = setShellTimer(runHairline, 4000);
        idleHandle = { kind: 'timeout', id: tid };
      }
    };
    setShellTimer(scheduleIdle, 1500);
    return inst;
  });

  function dispose({ fromPagehide = false } = {}) {
    if (disposed) return { disposed: true, idempotent: true };
    disposed = true;
    modalGen++;
    circuloGen++;
    entornoGen++;
    bibliotecaGen++;
    tuPalabraGen++;
    for (const id of shellTimers) clearTimeout(id);
    shellTimers.clear();
    if (idleHandle) {
      try {
        if (idleHandle.kind === 'idle' && typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(idleHandle.id);
        else clearTimeout(idleHandle.id);
      } catch {}
      idleHandle = null;
    }
    cubefarmFacade.dispose();
    for (const handle of runtimeHandles.values()) {
      try { handle?.dispose?.(); } catch {}
    }
    runtimeHandles.clear();
    circuloRuntime = null;
    entornoRuntime = null;
    bibliotecaRuntime = null;
    tuPalabraRuntime = null;
    voiceController.dispose();
    const sceneReport = sceneController.dispose();
    panelLoader.dispose();
    loading?.dispose?.();
    state.dispose();
    if (!fromPagehide && lifecycle) {
      const wasActive = lifecycle.snapshot?.().phase === 'active';
      try { lifecycle.dispose?.(); } catch {}
      if (wasActive && win.YodOfficeLifecycle === lifecycle) delete win.YodOfficeLifecycle;
    }
    delete win.CubefarmYOD;
    delete win.YodAgentMenu;
    delete win.YodVoiceWorkspace;
    delete win.YodAgentWorkspace;
    delete win.YodOfficeShell;
    delete win.officeReady;
    if (activeShell === shell) activeShell = null;
    return {
      disposed: true,
      scene: sceneReport,
      activeListeners: sceneController.getActiveListenerCount(),
      activeTimers: sceneController.getActiveTimerCount() + shellTimers.size
    };
  }

  sceneController.on(win, 'pagehide', () => { dispose({ fromPagehide: true }); }, { once: true });

  const shell = {
    state,
    panelLoader,
    sceneController,
    voiceController,
    scenePromise,
    openEntorno,
    closeEntorno,
    openBiblioteca,
    openTuPalabra,
    ensureRoomWork,
    reportBootFailure,
    isDisposed: () => disposed,
    dispose
  };
  activeShell = shell;
  win.YodOfficeShell = shell;
  return shell;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__yodSkipAutoShell) {
  mountOfficeShell();
}
