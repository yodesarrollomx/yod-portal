// M17-05 · Panel diferido de Notas y versiones (O05: 0 bytes de knowledge-board.mjs al arranque).
import { mountKnowledgeBoard } from '../knowledge-board.mjs?v=m1705';

export { mountKnowledgeBoard };

export function mount(host, { state = null, doc = host?.ownerDocument || document, request = null } = {}) {
  const caseId = state?.getActiveCaseId?.() || null;
  if (typeof request === 'function' && host) {
    const board = mountKnowledgeBoard({ container: host, doc, request, getSelection: () => state?.getSelection?.() });
    return {
      update() { board?.refresh?.(); },
      dispose() { board?.dispose?.(); }
    };
  }
  const wrap = doc.createElement('section');
  wrap.className = 'workspace-card knowledge-deferred-panel';
  const h = doc.createElement('h3');
  h.textContent = 'Notas y versiones';
  const p = doc.createElement('p');
  p.textContent = caseId
    ? `Notas y versiones listas para el expediente ${caseId}.`
    : 'Selecciona un expediente autorizado para consultar notas y versiones.';
  const ta = doc.createElement('textarea');
  ta.setAttribute('aria-label', 'Borrador de nota');
  ta.value = state?.getDraft?.(caseId, 'knowledge') || '';
  ta.addEventListener('input', () => state?.setDraft?.(state?.getActiveCaseId?.(), 'knowledge', ta.value));
  wrap.append(h, p, ta);
  host.replaceChildren(wrap);
  return {
    update() {
      const id = state?.getActiveCaseId?.() || null;
      const saved = state?.getDraft?.(id, 'knowledge') || '';
      if (ta.value !== saved) ta.value = saved;
    },
    dispose() { wrap.remove(); }
  };
}
