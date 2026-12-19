// M17-05 · Panel diferido de Consejo y entregas (O05: 0 bytes de council-view/meeting-* al arranque).
import { mountCouncil } from '../council-view.mjs?v=m1705';
import { mountMeeting } from '../meeting-view.mjs?v=m1705';
import { mountMeetingArchive } from '../meeting-archive.mjs?v=m1705';

export { mountCouncil, mountMeeting, mountMeetingArchive };

export function mount(host, { state = null, doc = host?.ownerDocument || document, request = null } = {}) {
  if (typeof request === 'function' && host) {
    const council = mountCouncil({ container: host, doc, request, getSelection: () => state?.getSelection?.() });
    return {
      update() { council?.refresh?.(); },
      dispose() { council?.dispose?.(); }
    };
  }
  const wrap = doc.createElement('section');
  wrap.className = 'council-panel';
  const h = doc.createElement('h2');
  h.textContent = 'Consejo y entregas';
  const p = doc.createElement('p');
  const caseId = state?.getActiveCaseId?.();
  p.textContent = caseId
    ? `Mesa de Consejo preparada para el expediente ${caseId}.`
    : 'Selecciona un expediente autorizado para revisar las entregas del Consejo.';
  wrap.append(h, p);
  host.replaceChildren(wrap);
  return {
    update() {
      const id = state?.getActiveCaseId?.();
      p.textContent = id
        ? `Mesa de Consejo preparada para el expediente ${id}.`
        : 'Selecciona un expediente autorizado para revisar las entregas del Consejo.';
    },
    dispose() { wrap.remove(); }
  };
}
