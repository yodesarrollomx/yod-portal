// M17-05 · Panel diferido de Entorno (O05: 0 bytes de entorno/visitas/permisos al arranque).
import { montarEntorno } from '../entorno.mjs?v=m1705';

export function mountEntornoPanel({ win = window, doc = document } = {}) {
  const ctrl = montarEntorno({ win, doc });
  const btn = doc.getElementById('entorno-open');
  if (btn && !btn.hidden) btn.click();
  return ctrl;
}

export function mount(host, ctx = {}) {
  return mountEntornoPanel(ctx);
}
