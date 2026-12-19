// M17-05 · Panel diferido del Plan de Potencial (PPP) con contratos congelados de Ola 1 (INT-05 / WebAuthn L2).
import {
  registeredBoard,
  resolveBoard,
  stationIdentity,
  nativeBoardState,
  nativeVolumeCapability,
  nativeVolumeCollection,
  nativeVolumeProposal,
  nativeVolumeReceipt,
  nativeVolumeReconciliation,
  proposalDiscardPayload,
  nativeVolumeRejection,
  proposalCanonicalPayload,
  computeProposalPayloadHash,
  isValidHumanApproval,
  isValidHumanReceipt
} from '../project-station.mjs?v=m1705';
import { isPuesto2, presentationLocation } from '../puesto-agente.mjs?v=m1705';
import { authorizeHumanProposalApply, proposalState } from '../agent-workspace.mjs?v=m1705';

export {
  registeredBoard,
  resolveBoard,
  stationIdentity,
  nativeBoardState,
  nativeVolumeCapability,
  nativeVolumeCollection,
  nativeVolumeProposal,
  nativeVolumeReceipt,
  nativeVolumeReconciliation,
  proposalDiscardPayload,
  nativeVolumeRejection,
  proposalCanonicalPayload,
  computeProposalPayloadHash,
  isValidHumanApproval,
  isValidHumanReceipt,
  authorizeHumanProposalApply,
  proposalState
};

export function mount(host, { state = null, doc = host?.ownerDocument || document } = {}) {
  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  let disposed = false;

  function render() {
    if (disposed || !host) return;
    const sel = state?.getSelection?.();
    const identity = sel ? stationIdentity(sel) : { name: 'Plan de Potencial', project: 'Expediente pendiente' };
    const board = sel ? resolveBoard(sel, []) : null;
    host.replaceChildren();
    const wrap = el('section', null, 'workspace-card workspace-ppp-panel');
    wrap.append(
      el('h3', identity.name || 'Plan de Potencial'),
      el('p', board ? `Tablero PPP verificado para ${sel.case_id}.` : 'Selecciona un proyecto autorizado para abrir su Plan de Potencial.', 'workspace-ppp-status')
    );
    if (board?.url) {
      const link = el('a', 'Abrir tablero PPP', 'workspace-external-board');
      link.href = board.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      wrap.append(link);
    }
    const modeNote = el('p', `Modo puesto: ${isPuesto2(sel, presentationLocation(typeof window !== 'undefined' ? window : null)) ? 'Puesto 2' : 'Estándar'} · Validación nativa PPP activa.`, 'workspace-ppp-summary');
    wrap.append(modeNote);
    host.append(wrap);
  }

  render();
  return {
    update: () => render(),
    dispose() { disposed = true; host?.replaceChildren?.(); }
  };
}
