// M17-05 · Panel diferido de Círculo / Menú Radial (O05: 0 bytes de agent-menu/circulo al arranque).
import { mountAgentMenu } from '../agent-menu.mjs?v=m1705';

let mounted = null;

export function mountCirculoPanel({ win = window } = {}) {
  if (mounted) return mounted;
  mountAgentMenu();
  mounted = win.YodAgentMenu || { showRadial() {}, close() {}, isProximity: () => false, isOpen: () => false };
  return mounted;
}

export function mount(host, ctx = {}) {
  return mountCirculoPanel(ctx);
}
