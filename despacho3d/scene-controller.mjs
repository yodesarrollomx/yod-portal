// M17-05 · Propietario único de la escena WebGL 3D (O06: singleton estricto; O09: dispose determinista completo).
import { createChinches3D } from './chinches3d.mjs?v=m1705';
import { OFICINA_LEGIBLE } from './office-config.mjs?v=m1705';

const TEXTURE_SLOTS = Object.freeze([
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap',
  'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap',
  'envMap', 'clearcoatMap', 'clearcoatRoughnessMap', 'specularMap'
]);

export function disposeThreeScene({
  scene = null,
  renderer = null,
  orbit = null,
  observers = [],
  disposables = [],
  timers = [],
  abortController = null
} = {}) {
  let listenersCleared = false;
  if (abortController && !abortController.signal?.aborted) {
    try { abortController.abort(); listenersCleared = true; } catch {}
  } else if (abortController?.signal?.aborted) {
    listenersCleared = true;
  }

  let timersCleared = 0;
  for (const entry of timers) {
    try {
      if (entry && typeof entry === 'object') {
        if (entry.kind === 'interval') clearInterval(entry.id);
        else clearTimeout(entry.id);
      } else {
        clearTimeout(entry);
      }
      timersCleared++;
    } catch {}
  }

  let observersDisconnected = 0;
  for (const obs of observers) {
    try {
      if (obs && typeof obs.disconnect === 'function') {
        obs.disconnect();
        observersDisconnected++;
      }
    } catch {}
  }

  let disposablesClosed = 0;
  for (const item of disposables) {
    try {
      if (typeof item === 'function') { item(); disposablesClosed++; }
      else if (item && typeof item.dispose === 'function') { item.dispose(); disposablesClosed++; }
      else if (item && typeof item.disconnect === 'function') { item.disconnect(); disposablesClosed++; }
      else if (item && typeof item.clear === 'function') { item.clear(); disposablesClosed++; }
    } catch {}
  }

  if (orbit && typeof orbit.dispose === 'function') {
    try { orbit.dispose(); } catch {}
  }

  const seenGeo = new Set();
  const seenMat = new Set();
  const seenTex = new Set();

  function collectMaterial(mat) {
    if (!mat || seenMat.has(mat)) return;
    seenMat.add(mat);
    for (const slot of TEXTURE_SLOTS) {
      const tex = mat[slot];
      if (tex && typeof tex.dispose === 'function' && !seenTex.has(tex)) {
        seenTex.add(tex);
        try { tex.dispose(); } catch {}
      }
    }
    if (typeof mat.dispose === 'function') {
      try { mat.dispose(); } catch {}
    }
  }

  if (scene && typeof scene.traverse === 'function') {
    scene.traverse(obj => {
      if (obj?.geometry && typeof obj.geometry.dispose === 'function' && !seenGeo.has(obj.geometry)) {
        seenGeo.add(obj.geometry);
        try { obj.geometry.dispose(); } catch {}
      }
      if (obj?.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(collectMaterial);
        else collectMaterial(obj.material);
      }
    });
  }

  if (scene?.environment && typeof scene.environment.dispose === 'function' && !seenTex.has(scene.environment)) {
    seenTex.add(scene.environment);
    try { scene.environment.dispose(); } catch {}
  }
  if (scene?.background && typeof scene.background.dispose === 'function' && !seenTex.has(scene.background)) {
    seenTex.add(scene.background);
    try { scene.background.dispose(); } catch {}
  }

  let rendererDisposed = false;
  if (renderer) {
    if (typeof renderer.dispose === 'function') {
      try { renderer.dispose(); rendererDisposed = true; } catch {}
    }
    if (typeof renderer.forceContextLoss === 'function') {
      try { renderer.forceContextLoss(); } catch {}
    }
    if (renderer.domElement && typeof renderer.domElement.remove === 'function') {
      try { renderer.domElement.remove(); } catch {}
    }
  }

  return {
    disposed: true,
    geometries: seenGeo.size,
    materials: seenMat.size,
    textures: seenTex.size,
    listenersCleared,
    timersCleared,
    observersDisconnected,
    disposablesClosed,
    rendererDisposed
  };
}

let activeSceneSingleton = null;

export function createSceneController({
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  state = null,
  panelLoader = null,
  startSceneImpl = null
} = {}) {
  let mountedInstance = null;
  let mountingPromise = null;
  let instancesCreated = 0;
  let disposed = false;
  let lastDisposeReport = null;

  const activeTimers = new Set();
  const activeObservers = new Set();
  const activeDisposables = new Set();
  let activeListeners = 0;
  let abortController = new AbortController();

  function on(target, type, handler, opts = {}) {
    if (!target || typeof target.addEventListener !== 'function') return () => {};
    if (abortController.signal.aborted) return () => {};
    const options = typeof opts === 'boolean' ? { capture: opts } : { ...opts };
    options.signal = abortController.signal;
    let removed = false;
    const cleanup = () => {
      if (removed) return;
      removed = true;
      activeListeners = Math.max(0, activeListeners - 1);
      try { target.removeEventListener(type, handler, options); } catch {}
    };
    abortController.signal.addEventListener('abort', () => {
      if (!removed) {
        removed = true;
        activeListeners = Math.max(0, activeListeners - 1);
      }
    }, { once: true });
    target.addEventListener(type, handler, options);
    activeListeners++;
    return cleanup;
  }

  function registerTimer(fn, ms) {
    if (disposed) return null;
    const entry = { kind: 'timeout', id: null };
    entry.id = setTimeout(() => {
      activeTimers.delete(entry);
      if (!disposed) fn();
    }, ms);
    activeTimers.add(entry);
    return entry;
  }

  function registerInterval(fn, ms) {
    if (disposed) return null;
    const entry = { kind: 'interval', id: null };
    entry.id = setInterval(() => {
      if (!disposed) fn();
    }, ms);
    activeTimers.add(entry);
    return entry;
  }

  function clearTrackedTimer(entry) {
    if (!entry || !activeTimers.has(entry)) return;
    activeTimers.delete(entry);
    if (entry.kind === 'interval') clearInterval(entry.id);
    else clearTimeout(entry.id);
  }

  function registerObserver(obs) {
    if (obs) activeObservers.add(obs);
    return obs;
  }

  function registerDisposable(item) {
    if (item) activeDisposables.add(item);
    return item;
  }

  async function mount() {
    if (disposed) throw new Error('scene_controller_disposed');
    // O06: Strict singleton guard — never create a second WebGLRenderer or rAF loop.
    if (mountedInstance) return mountedInstance;
    if (mountingPromise) return mountingPromise;

    mountingPromise = (async () => {
      if (win) win.__yodSceneControllerOwned = true;
      const sharedTransport = state?.getTransport?.() || null;
      const chinches = win && doc
        ? createChinches3D({
          readView: () => ({ position: null, quaternion: null, fov: null, mode: 'map' }),
          frameTransport: sharedTransport
        })
        : null;
      if (chinches) registerDisposable(chinches);

      let fallback = false;
      let sceneHandle = null;
      try {
        const starter = startSceneImpl || (async ctx => {
          const mod = await import('./office.js?v=m1705');
          if (typeof mod.startOfficeScene === 'function') return mod.startOfficeScene(ctx);
          return { scene: win?.despacho?.scene || null, renderer: null, orbit: null };
        });
        sceneHandle = await starter({
          win,
          doc,
          state,
          abortController,
          on,
          registerTimer,
          registerInterval,
          clearTimer: clearTrackedTimer,
          registerObserver,
          registerDisposable,
          panelLoader
        });
      } catch {
        fallback = true;
      }

      if (disposed) {
        disposeThreeScene({
          scene: sceneHandle?.scene || null,
          renderer: sceneHandle?.renderer || null,
          orbit: sceneHandle?.orbit || null,
          observers: [...activeObservers],
          disposables: [...activeDisposables],
          timers: [...activeTimers],
          abortController
        });
        return null;
      }

      instancesCreated++;

      // Accessible view: eager ONLY on WebGL fallback; otherwise deferred behind button click (O05).
      if (doc && (fallback || OFICINA_LEGIBLE)) {
        doc.body?.classList?.add('office-readable');
        const openAccessibleBtn = doc.getElementById('office-accessible-open');
        const mountAccessible = async () => {
          const mod = panelLoader
            ? await panelLoader.load('accessible')
            : await import('./office-accessible.mjs?v=m1705');
          if (disposed) return false;
          if (fallback && typeof mod.startAccessibleOffice === 'function') {
            const api = mod.startAccessibleOffice({ onPanelOpened: zone => chinches?.bindPanel?.(zone) });
            if (api?.dispose) registerDisposable(() => api.dispose());
            chinches?.configure?.({
              readView: () => ({ position: null, quaternion: null, fov: null, mode: 'map' }),
              readZone: () => api.getState().selected,
              closeSheets: api.closeSheets
            });
          }
          if (typeof mod.mountAccessibleView === 'function') {
            const viewHandle = mod.mountAccessibleView(win?.despacho);
            if (viewHandle?.dispose) registerDisposable(() => viewHandle.dispose());
          }
          return true;
        };
        if (fallback) {
          try { await mountAccessible(); } catch {}
        } else if (openAccessibleBtn) {
          openAccessibleBtn.hidden = false;
          openAccessibleBtn.disabled = false;
          let accessibleLoaded = false;
          let accessibleLoading = null;
          const triggerAccessible = async () => {
            if (disposed) return;
            if (accessibleLoaded) {
              const panel = doc.getElementById('office-accessible');
              if (panel) panel.hidden = false;
              return;
            }
            if (accessibleLoading) return accessibleLoading;
            panelLoader?.clearFloatingPanelError?.('accessible');
            accessibleLoading = (async () => {
              try {
                const ok = await mountAccessible();
                if (ok && !disposed) {
                  accessibleLoaded = true;
                  const panel = doc.getElementById('office-accessible');
                  if (panel) panel.hidden = false;
                }
              } catch (err) {
                if (!disposed) {
                  panelLoader?.showFloatingPanelError?.('accessible', err, () => triggerAccessible());
                }
              } finally {
                accessibleLoading = null;
              }
            })();
            return accessibleLoading;
          };
          on(openAccessibleBtn, 'click', () => { void triggerAccessible(); });
        }
      }

      mountedInstance = {
        fallback,
        scene: sceneHandle?.scene || null,
        renderer: sceneHandle?.renderer || null,
        orbit: sceneHandle?.orbit || null,
        api: sceneHandle?.api || win?.despacho || null,
        syncCameraPose() {
          const api = sceneHandle?.api || win?.despacho;
          if (!state || !api || typeof api.getState !== 'function') return;
          try {
            const st = api.getState();
            state.setCameraPose({
              mode: st.mode,
              selected: st.selected,
              position: st.position,
              rotation: st.rotation,
              zoom: st.zoom
            });
          } catch {}
        }
      };
      activeSceneSingleton = controller;
      return mountedInstance;
    })();

    try {
      return await mountingPromise;
    } finally {
      mountingPromise = null;
    }
  }

  function dispose() {
    if (disposed && lastDisposeReport) return { ...lastDisposeReport, idempotent: true };
    disposed = true;
    const report = disposeThreeScene({
      scene: mountedInstance?.scene || null,
      renderer: mountedInstance?.renderer || null,
      orbit: mountedInstance?.orbit || null,
      observers: [...activeObservers],
      disposables: [...activeDisposables],
      timers: [...activeTimers],
      abortController
    });
    activeTimers.clear();
    activeObservers.clear();
    activeDisposables.clear();
    activeListeners = 0;
    mountedInstance = null;
    if (activeSceneSingleton === controller) activeSceneSingleton = null;
    if (win) {
      delete win.__yodSceneControllerOwned;
      if (win.despacho) delete win.despacho;
    }
    lastDisposeReport = report;
    return report;
  }

  const controller = {
    mount,
    dispose,
    isMounted: () => Boolean(mountedInstance),
    isDisposed: () => disposed,
    getInstanceCount: () => instancesCreated,
    getActiveListenerCount: () => activeListeners,
    getActiveTimerCount: () => activeTimers.size,
    getInstance: () => mountedInstance,
    on,
    registerTimer,
    registerInterval,
    clearTimer: clearTrackedTimer,
    registerObserver,
    registerDisposable
  };

  return controller;
}

export function getActiveSceneController() {
  return activeSceneSingleton;
}
