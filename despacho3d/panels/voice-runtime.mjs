// M17-05 · Runtime diferido de Voz (O05/R2-02/R2-03/R2-05).
// Descarga únicamente bajo demanda; comparte el frameTransport único de office-state
// y carga avatar-card.mjs solo cuando el retrato/avatar realmente se abre (0 descarga en prepareNearby).
import { mountLiveVoice } from '../live-voice-core.mjs?v=m1705';

function createLazyAvatarCard({ container, compact = false, doc = document, win = window, onNavigate } = {}) {
  let instance = null;
  let loading = null;
  let disposed = false;
  let currentSelection = null;

  function ensure() {
    if (disposed) return Promise.resolve(null);
    if (instance) return Promise.resolve(instance);
    if (!loading) {
      loading = import('../avatar-card.mjs?v=m1705')
        .then(mod => {
          if (disposed) return null;
          instance = mod.mountAvatarCard({ container, compact, doc, win, onNavigate });
          return instance;
        })
        .catch(() => null)
        .finally(() => { loading = null; });
    }
    return loading;
  }

  return {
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
      instance?.clear?.();
    },
    dispose() {
      disposed = true;
      currentSelection = null;
      instance?.clear?.();
      instance?.dispose?.();
      instance = null;
    }
  };
}

export function mountVoiceRuntime({ win = window, state = null, bindOpenButton = false, registerGlobal = false } = {}) {
  const sharedTransport = state?.getSharedTransport?.() || null;
  const runtime = mountLiveVoice({
    mountAvatarCard: createLazyAvatarCard,
    transport: sharedTransport,
    bindOpenButton,
    registerGlobal
  });
  return runtime || {
    isOpen: () => false,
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
