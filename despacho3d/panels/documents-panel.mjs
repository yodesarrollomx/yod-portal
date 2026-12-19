// M17-05 · Panel diferido de Expediente y Documentos (O05: 0 bytes de document-tray/drawing al arranque).
import { mountDocumentTray } from '../document-tray.mjs?v=m1705';

export { mountDocumentTray };

export function mount(host, { state = null, doc = host?.ownerDocument || document } = {}) {
  const wrap = doc.createElement('section');
  wrap.className = 'workspace-card workspace-documents-panel';
  const h = doc.createElement('h3');
  h.textContent = 'Expediente y fuentes';
  const p = doc.createElement('p');
  function paint() {
    const sel = state?.getSelection?.();
    p.textContent = sel
      ? `Fuentes y documentos vinculados al expediente ${sel.case_id}.`
      : 'Selecciona un expediente autorizado para abrir sus fuentes y planos.';
  }
  wrap.append(h, p);
  host.replaceChildren(wrap);
  paint();
  return {
    update: () => paint(),
    dispose() { wrap.remove(); }
  };
}
