// M17-05 · Panel diferido de Entorno (O05/R2-03/R2-05).
// Inyecta el frameTransport único de office-state y devuelve un handle con open/close/dispose.
import { crearControladorEntorno } from '../entorno.mjs?v=m1705';

export function mountEntornoPanel({ win = window, doc = document, state = null, bindButton = false, autoOpen = false } = {}) {
  const transport = state?.getSharedTransport?.() || null;
  const ctrl = crearControladorEntorno({ win, doc, transport, bindButton });
  if (!ctrl) {
    return { ok: false, open: () => false, close() {}, isOpen: () => false, dispose() {} };
  }
  if (autoOpen) ctrl.open();
  return ctrl;
}

export function mount(host, ctx = {}) {
  return mountEntornoPanel(ctx);
}
