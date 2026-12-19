// M17-05 · Runtime diferido de Voz (O05/O08/R2-02/R2-03/R2-05/R3-02/R3-03).
// Descarga únicamente bajo demanda; comparte el frameTransport único de office-state,
// propaga cierres internos del diálogo al controlador de Voz y aplica recuperación O08 en avatar-card.mjs.
import { mountLiveVoice } from '../live-voice-core.mjs?v=m1705';

function createLazyAvatarCard({ container, compact = false, doc = document, win = window, onNavigate } = {}) {
  let instance = null;
  let loading = null;
  let disposed = false;
  let currentSelection = null;
  let retryCount = 0;

  function clearError() {
    container?.querySelector?.('[data-lazy-error="avatar"]')?.remove?.();
  }

  function renderError() {
    if (disposed || !container || !doc) return;
    clearError();
    const box = doc.createElement('div');
    box.className = 'panel-error-boundary';
    box.setAttribute('role', 'alert');
    box.setAttribute('data-panel-error', 'avatar');
    box.setAttribute('data-lazy-error', 'avatar');
    const heading = doc.createElement('strong');
    heading.textContent = 'No se pudo cargar Conocer al autón.';
    const detail = doc.createElement('p');
    detail.textContent = 'Tu expediente, borrador, conversación y la escena 3D siguen operando normalmente. Revisa tu conexión e intenta de nuevo.';
    const retryBtn = doc.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'panel-retry-button';
    retryBtn.setAttribute('data-panel-retry', 'avatar');
    retryBtn.textContent = 'Reintentar';
    retryBtn.addEventListener('click', () => {
      clearError();
      if (currentSelection) void api.open(currentSelection);
    });
    box.append(heading, detail, retryBtn);
    container.prepend(box);
  }

  function ensure() {
    if (disposed) return Promise.resolve(null);
    if (instance) {
      clearError();
      return Promise.resolve(instance);
    }
    if (!loading) {
      clearError();
      const spec = retryCount > 0 ? `../avatar-card.mjs?v=m1705&retry=${retryCount}` : '../avatar-card.mjs?v=m1705';
      loading = import(spec)
        .then(mod => {
          if (disposed) return null;
          clearError();
          instance = mod.mountAvatarCard({ container, compact, doc, win, onNavigate });
          return instance;
        })
        .catch(() => {
          retryCount++;
          if (!disposed) renderError();
          return null;
        })
        .finally(() => { loading = null; });
    }
    return loading;
  }

  const api = {
    async open(selection) {
      if (disposed) return;
      currentSelection = selection;
      const card = await ensure();
      if (!disposed && card && currentSelection === selection) {
        return card.open(selection);
      }
    },
    clear() {
      currentSelection = null;
      clearError();
      instance?.clear?.();
    },
    dispose() {
      disposed = true;
      currentSelection = null;
      clearError();
      instance?.clear?.();
      instance?.dispose?.();
      instance = null;
    }
  };
  return api;
}

export function mountVoiceRuntime({ win = window, state = null, bindOpenButton = false, registerGlobal = false, onDialogClose = null } = {}) {
  const sharedTransport = state?.getSharedTransport?.() || null;
  const runtime = mountLiveVoice({
    mountAvatarCard: createLazyAvatarCard,
    transport: sharedTransport,
    bindOpenButton,
    registerGlobal,
    onDialogClose
  });
  return runtime || {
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

export function mount(host, ctx = {}) {
  return mountVoiceRuntime(ctx);
}
