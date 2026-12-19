// M17-05 · Cascarón ligero del puesto del autón (O05, O07, O08, O10).
// - Re-exporta los contratos congelados de Ola 1 sin cargar los 10 paneles pesados al arranque.
// - Conecta la barra de pestañas responsive (0 px overflow en 390 px) con office-state y panel-loader.
// - Cambios de pestaña ya cargada operan en memoria (<200 ms p95) conservando borradores,
//   expediente, conversación, selección, cámara y operaciones pendientes.
import {
  registeredBoard,
  nativeVolumeProposal,
  nativeVolumeRejection,
  proposalCanonicalPayload,
  computeProposalPayloadHash,
  isValidHumanReceipt
} from './project-station.mjs?v=m1705';

export const WORKSPACE_TABS = [
  ['ppp', 'Plan de potencial'],
  ['activity', 'Trabajo'],
  ['tasks', 'Encargos'],
  ['moac', 'MOAC'],
  ['sources', 'Expediente'],
  ['browser', 'Navegador'],
  ['knowledge', 'Notas y versiones'],
  ['meeting', 'Consejo y entregas'],
  ['avatar', 'Conocer al autón']
];

export const WORKSPACE_GROUPS = {
  ppp: ['ppp'],
  activity: ['activity', 'tasks', 'moac', 'browser', 'meeting'],
  sources: ['sources', 'knowledge', 'avatar']
};

export const workspaceGroup = id =>
  Object.keys(WORKSPACE_GROUPS).find(key => WORKSPACE_GROUPS[key].includes(id)) || 'ppp';

// Maps workspace tabs to deferred panel IDs registered in panel-loader.mjs (O05).
export const TAB_TO_PANEL = Object.freeze({
  ppp: 'ppp',
  activity: 'work',
  tasks: 'goals',
  moac: 'work',
  sources: 'documents',
  browser: 'documents',
  knowledge: 'knowledge',
  meeting: 'council',
  avatar: 'avatar'
});

// Pure taskDisplay matching goals.mjs without eagerly importing goals.mjs at boot.
export function taskDisplay(task, parent) {
  const status = typeof parent === 'string' ? parent : parent?.status;
  if (task.status === 'running') {
    if (status === 'queued') return 'Pendiente de reanudación';
    if (status === 'running') return parent?.can_resume === true ? 'Por retomar' : 'Ejecución registrada';
    if (['stopped', 'awaiting_data', 'ready_for_review', 'completed'].includes(status)) return 'Interrumpida · pendiente de conciliación';
    return 'Sin ejecución confirmada';
  }
  return { pending: 'Pendiente', ready_for_review: 'Para revisión', blocked: 'Bloqueada' }[task.status] || task.status;
}

// Frozen Ola 1 contracts preserved identically.
export async function reviewPresentedGoal(controller, value, isCurrent = () => true) {
  if (!isCurrent()) return null;
  if (controller.pending) {
    const p = controller.pending;
    if (p.method !== 'reviewGoal' || p.payload.case_id !== value.case_id || p.payload.goal_id !== value.goal_id || p.payload.action !== 'approve') return null;
    if (!await controller.retry() || !isCurrent()) return null;
  } else {
    if (!await controller.read() || !isCurrent()) return null;
    const goal = controller.model?.goals.find(g => g.goal_id === value.goal_id);
    if (goal?.case_id !== value.case_id || goal.revision !== value.revision || goal.status !== 'ready_for_review') throw Error('stale_revision');
    if (!await controller.review(value.goal_id, 'approve') || !isCurrent()) return null;
  }
  const goal = controller.model?.goals.find(g => g.goal_id === value.goal_id);
  return goal?.case_id === value.case_id && goal.status === 'completed' ? goal : null;
}

export function proposalState(board, proposal, application = null, link = null, now = Date.now()) {
  if (application) return application.request_id === proposal.request_id ? application.status : 'board_pending';
  if (proposal.kind === 'native_volumes') {
    try {
      nativeVolumeProposal(board, proposal, link, { now, confirm: Boolean(proposal.apply_requested_at) });
      return 'ready';
    } catch (error) {
      return error.message;
    }
  }
  if (!board?.confirmed || board.pending) return 'board_pending';
  if (board.case_id !== proposal.case_id || board.scenario_id !== proposal.scenario_id || board.revision !== proposal.revision) return 'stale';
  return 'ready';
}

export function bytesToBase64Url(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) throw Error('invalid_human_challenge');
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function authorizeHumanProposalApply({
  board,
  proposal,
  link,
  clickEvent,
  request,
  getCredential = null,
  now = Date.now,
  computeHash = computeProposalPayloadHash
}) {
  if (!clickEvent || clickEvent.isTrusted !== true || (clickEvent.type !== undefined && clickEvent.type !== 'click')) throw Error('human_click_required');
  if (!proposal || typeof proposal.request_id !== 'string' || !proposal.request_id || proposal.apply_requested_at) throw Error('apply_already_requested');
  const state = proposalState(board, proposal, null, link, now());
  if (state !== 'ready') throw Error(state);
  const boundProposal = { ...proposal, board_case_id: proposal.board_case_id || link?.board_case_id || board?.board_case_id || proposal.case_id };
  const payload_hash = await computeHash(boundProposal);
  if (proposal.payload_hash && proposal.payload_hash !== payload_hash) throw Error('payload_hash_mismatch');
  const credGet = typeof getCredential === 'function'
    ? getCredential
    : (globalThis.navigator?.credentials?.get ? opts => globalThis.navigator.credentials.get(opts) : null);
  if (typeof credGet !== 'function') throw Error('human_presence_proof_required');

  const chal = await request('/board/human-approval/challenge', { proposal_id: proposal.request_id, payload_hash });
  if (chal?.ok !== true || typeof chal.challenge_id !== 'string' || !/^hchal-[a-f0-9-]{36}$/.test(chal.challenge_id) || typeof chal.challenge !== 'string' || typeof chal.rp_id !== 'string' || chal.proposal_id !== proposal.request_id || chal.payload_hash !== payload_hash) throw Error('invalid_human_challenge');

  const publicKey = {
    challenge: base64UrlToBytes(chal.challenge),
    rpId: chal.rp_id,
    userVerification: 'required',
    timeout: 60000,
    ...(Array.isArray(chal.allow_credentials) && chal.allow_credentials.length
      ? { allowCredentials: chal.allow_credentials.map(id => ({ type: 'public-key', id: base64UrlToBytes(id) })) }
      : {})
  };
  let assertion;
  try { assertion = await credGet({ publicKey }); } catch { throw Error('human_presence_proof_required'); }
  const rawId = assertion?.rawId ? bytesToBase64Url(assertion.rawId) : typeof assertion?.id === 'string' ? assertion.id : '';
  const resp = assertion?.response;
  if (!rawId || !resp?.clientDataJSON || !resp?.authenticatorData || !resp?.signature) throw Error('webauthn_invalid_assertion');
  const webauthn = {
    credential_id: rawId,
    clientDataJSON: typeof resp.clientDataJSON === 'string' ? resp.clientDataJSON : bytesToBase64Url(resp.clientDataJSON),
    authenticatorData: typeof resp.authenticatorData === 'string' ? resp.authenticatorData : bytesToBase64Url(resp.authenticatorData),
    signature: typeof resp.signature === 'string' ? resp.signature : bytesToBase64Url(resp.signature)
  };
  const approval = await request('/board/human-approval', {
    proposal_id: proposal.request_id, payload_hash, challenge_id: chal.challenge_id, webauthn
  });
  if (approval?.ok !== true || approval.proposal_id !== proposal.request_id || approval.payload_hash !== payload_hash || approval.human_receipt?.challenge_id !== chal.challenge_id || !isValidHumanReceipt(approval.human_receipt, boundProposal, payload_hash, { now: now() })) throw Error('invalid_human_receipt');
  const applied = await request('/board/apply', {
    proposal_id: proposal.request_id, payload_hash,
    human_receipt: approval.human_receipt,
    payload: proposalCanonicalPayload(boundProposal)
  });
  if (applied?.ok !== true || applied.proposal_id !== proposal.request_id || applied.payload_hash !== payload_hash || !applied.proposal) throw Error('invalid_human_receipt');
  const verified = proposal.kind === 'native_volumes'
    ? nativeVolumeProposal(board, applied.proposal, link, { now: now(), confirm: true })
    : applied.proposal;
  if (verified.user_confirmed !== true || verified.request_id !== proposal.request_id || verified.case_id !== board.case_id || verified.scenario_id !== board.scenario_id || verified.revision !== board.revision) throw Error('human_presence_proof_required');
  return { proposal: verified, payload_hash, human_approval: verified.human_approval };
}

export function boardURL(caseId, source) {
  const board = registeredBoard(source, caseId);
  if (!board) throw Error('unregistered_board');
  return board.url;
}

export function createNativeVolumeRecovery() {
  const entries = new Map(); let initialized = false, baseline = null;
  const fingerprint = p => JSON.stringify([p.case_id, p.board_case_id, p.scenario_id, p.revision, p.before_volumes, p.volumes], (_key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
  function observe(proposals, { serverAt } = {}) {
    const previouslyInitialized = initialized, stamp = Date.parse(serverAt);
    if (!initialized) { initialized = true; if (Number.isFinite(stamp)) baseline = stamp; } else if (baseline === null && Number.isFinite(stamp)) baseline = stamp;
    for (const p of proposals || []) {
      if (p?.kind !== 'native_volumes' || typeof p.request_id !== 'string') continue;
      const key = fingerprint(p), prior = entries.get(p.request_id);
      if (prior) { if (prior.key !== key) prior.changed = true; continue; }
      if (entries.size < 80) entries.set(p.request_id, { key, draft: !p.apply_requested_at || previouslyInitialized && baseline !== null && Number.isFinite(Date.parse(p.created_at)) && Date.parse(p.created_at) > baseline, written: false, read: false, automatic: false, resolved: false, changed: false });
    }
  }
  const entry = p => { const e = entries.get(p?.request_id); return e && e.key === fingerprint(p) && !e.changed ? e : null; };
  const writeAllowed = p => { const e = entry(p); return !!e && e.draft && !e.written && !e.read && !e.resolved; };
  const lookupNeeded = p => { const e = entry(p); return !!e && !e.resolved && !!p.apply_requested_at && !writeAllowed(p); };
  return {
    observe, writeAllowed, lookupNeeded,
    takeWrite(p) { if (!writeAllowed(p)) return false; entry(p).written = true; return true; },
    takeLookup(p, { automatic = false } = {}) { const e = entry(p); if (!e || e.resolved || !p.apply_requested_at || automatic && e.automatic) return false; e.read = true; e.automatic = true; return true; },
    resolve(requestId) { const e = entries.get(requestId); if (e) e.resolved = true; },
    clear() { entries.clear(); initialized = false; baseline = null; }
  };
}

export function createReceiptQueue({ resolve, ack, eligible = () => true, onAttempt = () => {}, onResult = () => {} }) {
  const pending = new Map(); let epoch = 0, running = null;
  const signature = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
  const collection = value => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 4 && Object.keys(value).every(key => ['schema', 'count', 'shared_allocation_mode', 'volumes'].includes(key)) && value.schema === 2 && ['preserve', 'built_area'].includes(value.shared_allocation_mode) && Number.isInteger(value.count) && value.count >= 1 && value.count <= 16 && Array.isArray(value.volumes) && value.volumes.length >= value.count && value.volumes.length <= 16;
  function enqueue(value) {
    const rejected = value?.kind === 'native_volumes' && value.status === 'rejected';
    if (!value || typeof value.request_id !== 'string' || !/^[A-Za-z0-9_.:-]{1,256}$/.test(value.request_id) || !rejected && (typeof value.revision !== 'string' || !value.revision || value.revision.length > 256)) return false;
    let receipt = { request_id: value.request_id, revision: value.revision };
    if (rejected) {
      try { receipt = nativeVolumeRejection({ ...value, ok: false }, { ...value, revision: value.base_revision }, value.case_id, { board_case_id: value.board_case_id }); } catch { return false; }
    } else if (value.kind === 'native_volumes') {
      if (![value.case_id, value.board_case_id, value.scenario_id].every(x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(x)) || typeof value.base_revision !== 'string' || !value.base_revision || typeof value.calculated !== 'boolean' || !collection(value.native_collection)) return false;
      receipt = { kind: 'native_volumes', ...receipt, case_id: value.case_id, board_case_id: value.board_case_id, scenario_id: value.scenario_id, base_revision: value.base_revision, native_collection: structuredClone(value.native_collection), calculated: value.calculated, ...(value.status === 'confirmed_superseded' ? { status: value.status, current_revision: value.current_revision, current_collection: structuredClone(value.current_collection) } : {}) };
      if (receipt.status === 'confirmed_superseded' && (typeof receipt.current_revision !== 'string' || !receipt.current_revision || receipt.current_revision === receipt.revision || !collection(receipt.current_collection))) return false;
    }
    const prior = pending.get(value.request_id);
    if (prior) return signature(prior) === signature(receipt);
    if (pending.size >= 8) return false;
    pending.set(value.request_id, receipt); return true;
  }
  function drain() {
    if (running) return running;
    const own = epoch, attempted = new Set();
    const work = (async () => {
      while (own === epoch) {
        const receipt = [...pending.values()].find(r => !attempted.has(r.request_id) && eligible(r));
        if (!receipt) break;
        attempted.add(receipt.request_id); onAttempt(receipt);
        try {
          const result = await resolve(receipt);
          if (own !== epoch) return false;
          if (!eligible(receipt)) continue;
          if (result?.ok !== true || result.request_id !== receipt.request_id || result.status !== (receipt.status === 'rejected' ? 'rejected' : receipt.status === 'confirmed_superseded' ? 'confirmed_superseded' : 'applied')) throw Error('receipt_response_mismatch');
          if (receipt.kind === 'native_volumes' && receipt.status === 'rejected') {
            if (result.kind !== receipt.kind || result.revision !== null || ['case_id', 'board_case_id', 'scenario_id', 'base_revision'].some(key => result[key] !== receipt[key]) || signature(result.prewrite_rejection) !== signature(receipt.prewrite_rejection)) throw Error('rejection_response_mismatch');
          } else if (receipt.kind === 'native_volumes') {
            const r = result.receipt;
            if (result.kind !== receipt.kind || ['case_id', 'board_case_id', 'scenario_id', 'base_revision', 'revision'].some(key => result[key] !== receipt[key]) || !r || ['request_id', 'case_id', 'board_case_id', 'scenario_id', 'base_revision', 'calculated'].some(key => r[key] !== receipt[key]) || r.result_revision !== receipt.revision || signature(r.native_collection) !== signature(receipt.native_collection)) throw Error('receipt_response_mismatch');
            if (receipt.status === 'confirmed_superseded' && (result.receipt_status !== 'superseded' || result.current_revision !== receipt.current_revision || signature(result.current_collection) !== signature(receipt.current_collection))) throw Error('receipt_response_mismatch');
          }
          ack(receipt); pending.delete(receipt.request_id); onResult(receipt, true);
        } catch (error) { if (own !== epoch) return false; onResult(receipt, false); }
      }
      return own === epoch && pending.size === 0;
    })();
    const token = work.finally(() => { if (running === token) running = null; }); running = token; return token;
  }
  return {
    enqueue, drain, get size() { return pending.size; }, get busy() { return !!running; },
    has: id => pending.has(id), clear() { epoch++; pending.clear(); running = null; }
  };
}

// Deferred delegation to the full workspace engine when live-voice runtime mounts it.
export async function createWorkspace(options) {
  const [{ createWorkspace: createCoreWorkspace }, { mountAvatarCard }] = await Promise.all([
    import('./agent-workspace-core.mjs?v=m1705'),
    import('./avatar-card.mjs?v=m1705')
  ]);
  return createCoreWorkspace({ ...options, mountAvatarCard });
}

// Lightweight modular workspace shell connected to office-state & panel-loader (O05, O07, O08, O10).
export function createLightWorkspace({
  container,
  state,
  panelLoader,
  voiceController = null,
  doc = typeof document !== 'undefined' ? document : null,
  tabs = WORKSPACE_TABS
} = {}) {
  if (!container || !doc) throw new Error('workspace_container_required');
  const root = doc.createElement('section');
  root.className = 'agent-workspace agent-workspace-light';
  root.setAttribute('aria-label', 'Puesto del autón');

  const nav = doc.createElement('nav');
  nav.className = 'workspace-primary workspace-tabs-bar';
  nav.setAttribute('aria-label', 'Pestañas del puesto');

  const body = doc.createElement('div');
  body.className = 'workspace-body';

  const tabButtons = new Map();
  const tabHosts = new Map();
  let disposed = false;

  for (const [tabId, label] of tabs) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.dataset.tab = tabId;
    btn.textContent = label;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => { void selectTab(tabId); });
    nav.append(btn);
    tabButtons.set(tabId, btn);

    const host = doc.createElement('section');
    host.dataset.panel = tabId;
    host.setAttribute('data-panel-host', TAB_TO_PANEL[tabId] || tabId);
    host.hidden = true;
    body.append(host);
    tabHosts.set(tabId, host);
  }

  root.append(nav, body);
  container.append(root);

  let activeTab = state?.getActiveTab?.() || tabs[0][0];

  async function selectTab(tabId) {
    if (disposed || !tabHosts.has(tabId)) return { ok: false, tab: tabId };
    activeTab = tabId;
    state?.setActiveTab?.(tabId);
    voiceController?.onTabChange?.(tabId);

    for (const [id, btn] of tabButtons.entries()) {
      btn.setAttribute('aria-pressed', String(id === tabId));
    }
    for (const [id, host] of tabHosts.entries()) {
      host.hidden = id !== tabId;
    }

    const panelId = TAB_TO_PANEL[tabId] || tabId;
    const host = tabHosts.get(tabId);
    if (!panelLoader) return { ok: true, tab: tabId, panelId };
    const result = await panelLoader.mountPanel(panelId, host, {
      tab: tabId,
      state,
      panelLoader,
      voiceController
    });
    return { ...result, tab: tabId };
  }

  return {
    root,
    nav,
    body,
    selectTab,
    getActiveTab: () => activeTab,
    getHost: tabId => tabHosts.get(tabId) || null,
    dispose() {
      if (disposed) return;
      disposed = true;
      tabButtons.clear();
      tabHosts.clear();
      root.remove();
    }
  };
}
