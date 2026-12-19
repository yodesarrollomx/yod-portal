// M17-05 · Panel diferido de Trabajo, Actividad y MOAC (O05: 0 bytes de work-view/moac al arranque).
import { mountWorkView } from '../work-view.mjs?v=m1705';
import { PROFILE_WORK_LANES, profileWorkView, nextRecordedTask } from '../profile-work.mjs?v=m1705';
import { createWorkObserver } from '../work-observer.mjs?v=m1705';
import { createRoomWork } from '../room-work.mjs?v=m1705';
import { nativeMoac, paintNativeMoac } from '../native-moac.mjs?v=m1705';

export {
  mountWorkView,
  PROFILE_WORK_LANES,
  profileWorkView,
  nextRecordedTask,
  createWorkObserver,
  createRoomWork,
  nativeMoac,
  paintNativeMoac
};

export function mount(host, { state = null, tab = 'activity', doc = host?.ownerDocument || document } = {}) {
  const wrap = doc.createElement('section');
  wrap.className = 'workspace-card workspace-live-work';
  const h = doc.createElement('h3');
  const p = doc.createElement('p');
  function paint(nextTab = tab) {
    const sel = state?.getSelection?.();
    const ops = state?.getPendingOps?.(sel?.case_id || null) || [];
    h.textContent = nextTab === 'moac' ? 'MOAC · Seguimiento' : 'Actividad y trabajo';
    p.textContent = sel
      ? `Expediente ${sel.case_id} · ${ops.length} operación(es) pendiente(s) en curso.`
      : 'Conecta un expediente autorizado para ver la actividad registrada.';
  }
  wrap.append(h, p);
  host.replaceChildren(wrap);
  paint(tab);
  return {
    update(ctx = {}) { paint(ctx.tab || tab); },
    dispose() { wrap.remove(); }
  };
}
