// M17-05 · Runtime diferido de Voz (O05/O08/O10/R2-02..R2-05/R3-02..R3-03/R4-03).
// Descarga únicamente bajo demanda; comparte el frameTransport único de office-state,
// propaga cierres internos del diálogo al controlador de Voz y sincroniza recuperación O08 en avatar-card.mjs.
import { mountLiveVoice } from '../live-voice-core.mjs?v=m1705';
import { mountManus } from '../manus-panel.mjs?v=2';

function createAvatarCardFactory() {
  let loadedMod = null;
  let loading = null;
  let retryCount = 0;
  const consumers = new Set();

  function notifyLoaded(mod) {
    for (const consumer of [...consumers]) {
      try { consumer.onModuleLoaded(mod); } catch {}
    }
  }

  function ensureModule() {
    if (loadedMod) return Promise.resolve(loadedMod);
    if (!loading) {
      const spec = retryCount > 0
        ? `../avatar-card.mjs?v=m1705&retry=${retryCount}`
        : '../avatar-card.mjs?v=m1705';
      loading = import(spec)
        .then(mod => {
          loadedMod = mod;
          notifyLoaded(mod);
          return mod;
        })
        .catch(() => {
          retryCount++;
          return null;
        })
        .finally(() => {
          loading = null;
        });
    }
    return loading;
  }

  function createLazyAvatarCard({ container, compact = false, doc = document, win = window, onNavigate } = {}) {
    let instance = null;
    let disposed = false;
    let currentSelection = null;
    let renderedSelection = null;

    function clearError() {
      container?.querySelector?.('[data-lazy-error="avatar"]')?.remove?.();
    }

    function renderError() {
      if (disposed || !container || !doc) return;
      clearError();
      const box = doc.createElement('div');
      box.className = compact
        ? 'panel-error-boundary panel-error-boundary-compact'
        : 'panel-error-boundary';
      box.setAttribute('role', 'alert');
      box.setAttribute('data-panel-error', 'avatar');
      box.setAttribute('data-lazy-error', 'avatar');
      if (compact) {
        box.setAttribute('data-compact', 'true');
        box.setAttribute('aria-label', 'No se pudo cargar el avatar');
      }
      const heading = doc.createElement('strong');
      heading.className = 'panel-error-title';
      heading.textContent = 'No se pudo cargar Conocer al autón.';
      const detail = doc.createElement('p');
      detail.className = 'panel-error-detail';
      detail.textContent = 'Tu expediente, borrador, conversación y la escena 3D siguen operando normalmente. Revisa tu conexión e intenta de nuevo.';
      const retryBtn = doc.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'panel-retry-button';
      retryBtn.setAttribute('data-panel-retry', 'avatar');
      if (compact) {
        retryBtn.setAttribute('aria-label', 'Reintentar carga de avatar');
        retryBtn.title = 'Reintentar carga de avatar';
      }
      const icon = doc.createElement('span');
      icon.className = 'panel-retry-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '↻';
      const label = doc.createElement('span');
      label.className = 'panel-retry-label';
      label.textContent = 'Reintentar';
      retryBtn.append(icon, label);
      retryBtn.addEventListener('click', () => {
        clearError();
        if (currentSelection) void api.open(currentSelection);
        else void ensureModule();
      });
      box.append(heading, detail, retryBtn);
      container.prepend(box);
    }

    function mountAndOpen(mod, selection) {
      if (disposed) return;
      clearError();
      if (!instance) {
        instance = mod.mountAvatarCard({ container, compact, doc, win, onNavigate });
      }
      if (selection && renderedSelection !== selection) {
        renderedSelection = selection;
        return instance.open(selection);
      }
    }

    const consumer = {
      onModuleLoaded(mod) {
        if (disposed) return;
        clearError();
        if (currentSelection) {
          void mountAndOpen(mod, currentSelection);
        }
      }
    };
    consumers.add(consumer);

    const api = {
      async open(selection) {
        if (disposed) return;
        currentSelection = selection;
        clearError();
        const mod = await ensureModule();
        if (disposed || currentSelection !== selection) return;
        if (!mod) {
          renderError();
          return;
        }
        return mountAndOpen(mod, selection);
      },
      clear() {
        currentSelection = null;
        renderedSelection = null;
        clearError();
        instance?.clear?.();
      },
      dispose() {
        disposed = true;
        consumers.delete(consumer);
        currentSelection = null;
        renderedSelection = null;
        clearError();
        instance?.clear?.();
        instance?.dispose?.();
        instance = null;
      }
    };
    return api;
  }

  createLazyAvatarCard.reset = () => {
    loadedMod = null;
    loading = null;
    retryCount = 0;
    consumers.clear();
  };

  return createLazyAvatarCard;
}

export function mountVoiceRuntime({ win = window, state = null, bindOpenButton = false, registerGlobal = false, onDialogClose = null } = {}) {
  const sharedTransport = state?.getSharedTransport?.() || null;
  const avatarCardFactory = createAvatarCardFactory();
  const runtime = mountLiveVoice({
    mountAvatarCard: avatarCardFactory,
    mountManus,
    transport: sharedTransport,
    bindOpenButton,
    registerGlobal,
    onDialogClose
  });
  if (!runtime) {
    avatarCardFactory.reset();
    return {
      isOpen: () => false,
      isDialogOpen: () => false,
      closeSession: async () => {},
      openForCase: async () => false,
      prepareNearby() {},
      releaseNearby() {},
      pauseEncounter() {},
      show() {},
      dispose() {}
    };
  }
  const origDispose = runtime.dispose;
  runtime.dispose = () => {
    try { origDispose?.(); } finally { avatarCardFactory.reset(); }
  };
  return runtime;
}

export function mount(host, ctx = {}) {
  return mountVoiceRuntime(ctx);
}
