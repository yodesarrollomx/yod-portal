// M17-05 · Cargador diferido con singleflight, caché y frontera de fallo aislada por panel (O05, O08, O10).
export const ASSET_VERSION = 'm1705';

export const PANEL_REGISTRY = Object.freeze({
  'agents-modal': Object.freeze({
    module: './panels/agents-modal.mjs?v=m1705',
    styles: Object.freeze(['agents.css?v=m1705']),
    title: 'Conversaciones y expediente'
  }),
  terminal: Object.freeze({
    module: './panels/terminal-panel.mjs?v=m1705',
    styles: Object.freeze(['agents.css?v=m1705']),
    title: 'Diagnóstico técnico'
  }),
  'voice-runtime': Object.freeze({
    module: './panels/voice-runtime.mjs?v=m1705',
    styles: Object.freeze(['live-voice.css?v=m1705', 'agent-workspace.css?v=m1705', 'puesto-agente.css?v=m1705']),
    title: 'Voz y puesto del autón'
  }),
  ppp: Object.freeze({
    module: './panels/ppp-panel.mjs?v=m1705',
    styles: Object.freeze(['agent-workspace.css?v=m1705', 'puesto-agente.css?v=m1705']),
    title: 'Plan de Potencial'
  }),
  knowledge: Object.freeze({
    module: './panels/knowledge-panel.mjs?v=m1705',
    styles: Object.freeze(['knowledge-board.css?v=m1705']),
    title: 'Notas y versiones'
  }),
  council: Object.freeze({
    module: './panels/council-panel.mjs?v=m1705',
    styles: Object.freeze(['council.css?v=m1705']),
    title: 'Consejo y entregas'
  }),
  goals: Object.freeze({
    module: './panels/goals-panel.mjs?v=m1705',
    styles: Object.freeze(['agents.css?v=m1705']),
    title: 'Metas y encargos'
  }),
  work: Object.freeze({
    module: './panels/work-panel.mjs?v=m1705',
    styles: Object.freeze(['agent-workspace.css?v=m1705']),
    title: 'Trabajo y actividad'
  }),
  documents: Object.freeze({
    module: './panels/documents-panel.mjs?v=m1705',
    styles: Object.freeze(['document-tray.css?v=m1705']),
    title: 'Expediente y fuentes'
  }),
  avatar: Object.freeze({
    module: './panels/avatar-panel.mjs?v=m1705',
    styles: Object.freeze(['agent-workspace.css?v=m1705']),
    title: 'Conocer al autón'
  }),
  entorno: Object.freeze({
    module: './panels/entorno-panel.mjs?v=m1705',
    styles: Object.freeze(['entorno.css?v=m1705']),
    title: 'Entorno del despacho'
  }),
  biblioteca: Object.freeze({
    module: './panels/biblioteca-panel.mjs?v=m1705',
    styles: Object.freeze(['biblioteca.css?v=m1705']),
    title: 'Biblioteca del expediente'
  }),
  circulo: Object.freeze({
    module: './panels/circulo-panel.mjs?v=m1705',
    styles: Object.freeze(['circulo.css?v=m1705']),
    title: 'Círculo del autón'
  }),
  accessible: Object.freeze({
    module: './office-accessible.mjs?v=m1705',
    styles: Object.freeze(['office-accessible.css?v=m1705']),
    title: 'Plano y estado'
  }),
  hairline: Object.freeze({
    module: './hairline-access.bundle.mjs?v=m1705',
    styles: Object.freeze(['hairline-access.css?v=m1705']),
    title: 'Ilustraciones de acceso'
  })
});

function defaultStyleLoader(doc, href) {
  if (!doc || !doc.head) return Promise.resolve();
  const base = href.split('?')[0];
  const existing = [...doc.querySelectorAll('link[rel="stylesheet"]')].find(
    link => (link.getAttribute('href') || '').split('?')[0] === base
  );
  if (existing) return Promise.resolve();
  return new Promise(resolve => {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    doc.head.appendChild(link);
  });
}

export function createPanelLoader({
  doc = typeof document !== 'undefined' ? document : null,
  registry = PANEL_REGISTRY,
  importer = spec => import(spec),
  styleLoader = defaultStyleLoader
} = {}) {
  const loaded = new Map();
  const inFlight = new Map();
  const mounted = new Map();
  const loadedStyles = new Set();
  const retryAttempts = new Map();
  const metrics = { loadCalls: 0, cacheHits: 0, failures: 0, retries: 0 };
  let disposed = false;

  async function ensureStyles(entry) {
    if (!entry?.styles?.length || !doc) return;
    await Promise.all(entry.styles.map(href => {
      if (loadedStyles.has(href)) return Promise.resolve();
      loadedStyles.add(href);
      return Promise.resolve(styleLoader(doc, href)).catch(() => {
        loadedStyles.delete(href);
      });
    }));
  }

  async function load(panelId) {
    if (disposed) throw new Error('panel_loader_disposed');
    const entry = registry[panelId];
    if (!entry) throw new Error(`unknown_panel:${panelId}`);
    if (loaded.has(panelId)) {
      metrics.cacheHits++;
      return loaded.get(panelId);
    }
    if (inFlight.has(panelId)) return inFlight.get(panelId);

    metrics.loadCalls++;
    const attempt = retryAttempts.get(panelId) || 0;
    const moduleSpec = attempt > 0
      ? `${entry.module}${entry.module.includes('?') ? '&' : '?'}retry=${attempt}`
      : entry.module;
    const promise = (async () => {
      await ensureStyles(entry);
      const mod = await importer(moduleSpec, panelId);
      if (disposed) throw new Error('panel_loader_disposed');
      loaded.set(panelId, mod);
      return mod;
    })();

    inFlight.set(panelId, promise);
    try {
      return await promise;
    } catch (error) {
      metrics.failures++;
      // Increment attempt so browsers bypass negative ESM module-map caching on Retry (O08).
      retryAttempts.set(panelId, attempt + 1);
      loaded.delete(panelId);
      throw error;
    } finally {
      if (inFlight.get(panelId) === promise) inFlight.delete(panelId);
    }
  }

  function renderPanelError(panelId, host, error, retryFn) {
    if (!host || !doc) return;
    const entry = registry[panelId];
    const title = entry?.title || panelId;
    host.replaceChildren();
    const box = doc.createElement('div');
    box.className = 'panel-error-boundary';
    box.setAttribute('role', 'alert');
    box.setAttribute('data-panel-error', panelId);

    const heading = doc.createElement('strong');
    heading.textContent = `No se pudo cargar ${title}.`;

    const detail = doc.createElement('p');
    detail.textContent = 'La escena 3D, la voz y las demás pestañas siguen operando normalmente. Verifica tu conexión e intenta de nuevo.';

    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'btn panel-retry-button';
    button.setAttribute('data-panel-retry', panelId);
    button.textContent = 'Reintentar';
    button.addEventListener('click', () => {
      metrics.retries++;
      void retryFn();
    });

    box.append(heading, detail, button);
    host.append(box);
  }

  async function mountPanel(panelId, host, ctx = {}) {
    if (disposed) return { ok: false, panelId, error: 'panel_loader_disposed' };
    if (host && typeof host.setAttribute === 'function') {
      host.setAttribute('data-panel-host', panelId);
      host.setAttribute('data-panel-state', 'loading');
    }
    try {
      const mod = await load(panelId);
      if (disposed) return { ok: false, panelId, error: 'panel_loader_disposed' };
      const existing = mounted.get(panelId);
      if (existing?.handle?.update && existing.host === host) {
        existing.handle.update(ctx);
        if (host?.setAttribute) host.setAttribute('data-panel-state', 'ready');
        return { ok: true, panelId, handle: existing.handle, reused: true };
      }
      if (existing?.handle?.dispose) {
        try { existing.handle.dispose(); } catch {}
      }
      let handle = null;
      if (typeof mod?.mount === 'function') {
        handle = await mod.mount(host, ctx);
      } else if (typeof mod?.default === 'function') {
        handle = await mod.default(host, ctx);
      }
      mounted.set(panelId, { host, handle, mod });
      if (host?.setAttribute) host.setAttribute('data-panel-state', 'ready');
      return { ok: true, panelId, handle, reused: false };
    } catch (error) {
      loaded.delete(panelId);
      inFlight.delete(panelId);
      if (host?.setAttribute) host.setAttribute('data-panel-state', 'error');
      renderPanelError(panelId, host, error, () => mountPanel(panelId, host, ctx));
      return { ok: false, panelId, error: error?.message || 'panel_load_failed' };
    }
  }

  function retry(panelId, host, ctx = {}) {
    metrics.retries++;
    loaded.delete(panelId);
    inFlight.delete(panelId);
    return mountPanel(panelId, host, ctx);
  }

  return {
    registry,
    load,
    mountPanel,
    retry,
    isLoaded: panelId => loaded.has(panelId),
    getLoadedPanels: () => [...loaded.keys()],
    getMountedPanels: () => [...mounted.keys()],
    getMetrics: () => ({ ...metrics }),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const { handle } of mounted.values()) {
        try { handle?.dispose?.(); } catch {}
      }
      mounted.clear();
      inFlight.clear();
      loaded.clear();
      loadedStyles.clear();
    }
  };
}
