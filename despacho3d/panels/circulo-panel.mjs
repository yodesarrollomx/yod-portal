// M17-05 · Panel diferido de Círculo / Menú Radial (O05/R2-04/R2-05).
import { createAgentMenuController } from '../agent-menu.mjs?v=m1705';

export function mountCirculoPanel({ win = window, doc = document } = {}) {
  const ctrl = createAgentMenuController({ win, doc, bindOpenButton: false, registerGlobal: false });
  return ctrl || {
    openForCase: async () => false,
    showRadial: () => false,
    showPending: () => false,
    open: () => false,
    isPending: () => false,
    isOpen: () => false,
    isProximity: () => false,
    close() {},
    dispose() {}
  };
}

export function mount(host, ctx = {}) {
  return mountCirculoPanel(ctx);
}
