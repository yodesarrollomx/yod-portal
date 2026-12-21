// Shared single-instance postMessage transport between despacho3d and its YOD OS host.
export const FRAME_DIAGNOSTIC_CODES = new Set([
  'unauthorized', 'session_changed', 'timeout', 'unavailable', 'despacho_not_ready',
  'invalid_selection', 'invalid_snapshot', 'invalid_message', 'invalid_job', 'invalid_event',
  'seleccion_invalida', 'enlace_invalido', 'outside_os', 'case_changed', 'session_pending',
  'transport_busy', 'lock_busy', 'response_limit', 'invalid_response',
  'request_id_payload_mismatch', 'request_id_reused', 'request_cancelled', 'stale_revision',
  'invalid_cursor', 'incomplete_history', 'rate_limited', 'quota_exceeded',
  'billing_unavailable', 'reverse_rpc_retired'
]);

const PORTERO_SESSION_KEY = 'pyod_clave_v1';

// Reads the same-origin Portero session token strictly for fail-closed postMessage handoff to bridged PPP iframes.
export function readPorteroSessionToken(win = typeof window !== 'undefined' ? window : null) {
  let raw = null;
  try {
    raw = win?.localStorage?.getItem(PORTERO_SESSION_KEY) ?? null;
  } catch {
    return null;
  }
  return typeof raw === 'string' && raw.length >= 16 && raw.length <= 512 && !/[\s\u0000-\u001f]/.test(raw) ? raw : null;
}

export function createFrameTransport(win, timeout = 55000) {
  let alive = true;
  const waiting = new Map();
  const messageListeners = new Set();
  const receive = e => {
    for (const fn of [...messageListeners]) {
      try { fn(e); } catch {}
    }
    if (e.origin !== win.location.origin || e.source !== win.parent || e.data?.type !== 'yod:case:result' || e.data.version !== 1) return;
    const item = waiting.get(e.data.id);
    if (!item) return;
    waiting.delete(e.data.id);
    clearTimeout(item.timer);
    if (e.data.error) item.reject(Error(FRAME_DIAGNOSTIC_CODES.has(e.data.error) ? e.data.error : 'unavailable'));
    else item.resolve(e.data.result);
  };
  win.addEventListener('message', receive);
  const request = (method, payload) => new Promise((resolve, reject) => {
    if (!alive || win.parent === win) { reject(Error('outside_os')); return; }
    const id = win.crypto.randomUUID();
    const timer = setTimeout(() => { waiting.delete(id); reject(Error('timeout')); }, timeout);
    waiting.set(id, { resolve, reject, timer });
    win.parent.postMessage({ type: 'yod:case:request', version: 1, id, method, payload }, win.location.origin);
  });
  function onMessage(fn) {
    if (!alive || typeof fn !== 'function') return () => {};
    messageListeners.add(fn);
    return () => { messageListeners.delete(fn); };
  }
  return {
    listAuthorized: p => request('listAuthorized', p),
    readOfficePermissions: p => request('readOfficePermissions', p),
    readOfficePending: p => request('readOfficePending', p),
    readVisits: p => request('readVisits', p),
    recordVisit: p => request('recordVisit', p),
    mintFastSession: p => request('mintFastSession', p),
    resolveCurrent: p => request('resolveCurrent', p),
    read: p => request('read', p),
    enqueue: p => request('enqueue', p),
    cancelTurn: p => request('cancelTurn', p),
    cancelRequest: p => request('cancelTurn', p),
    readGoals: p => request('readGoals', p),
    createGoal: p => request('createGoal', p),
    reviewGoal: p => request('reviewGoal', p),
    onMessage,
    isAlive: () => alive,
    pendingCount: () => waiting.size,
    subscriberCount: () => messageListeners.size,
    dispose() {
      if (!alive) return;
      alive = false;
      win.removeEventListener('message', receive);
      messageListeners.clear();
      for (const item of waiting.values()) { clearTimeout(item.timer); item.reject(Error('closed')); }
      waiting.clear();
    }
  };
}
