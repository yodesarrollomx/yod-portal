// M18 · Runtime diferido de observación de estados reales de autones (window.YodRoomWork).
// Cargado post-paint / bajo catálogo autorizado desde office-shell.mjs sin afectar O05 ni R2-03
// (reutiliza el único frameTransport de office-shell.mjs y usa exclusivamente canal human_ui · H-01).
import { officeFastSessions } from '../office-preparation.mjs?v=m1705';
import { validateFastSession } from '../fast-lane.mjs?v=m1705';
import { createRoomWork } from '../room-work.mjs?v=m1705';
import { OFICINA_ESTADOS_REALES } from '../office-config.mjs?v=m1705';

const UNAVAILABLE_BACKOFF_MS = 60000;
const POLL_TIMEOUT_MS = 12000;

export function mountRoomWorkRuntime({
  win = window,
  doc = document,
  transport,
  intervalMs = 15000,
  requestTimeoutMs = POLL_TIMEOUT_MS,
  concurrency = 3,
  now = Date.now,
  fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  observeAutonStatus = OFICINA_ESTADOS_REALES
} = {}) {
  if (!transport || typeof transport.mintFastSession !== 'function') {
    throw Error('invalid_transport');
  }
  const credentials = new Map();
  const unavailableUntil = new Map();
  let stop = null;
  let bound = null;
  let disposed = false;

  async function request(path, data, caseId) {
    if (disposed || !room.has(caseId)) throw Error('unauthorized');
    const currentNow = now();
    const waitUntil = unavailableUntil.get(caseId) || 0;
    if (waitUntil > currentNow) throw Error('unavailable');

    let c = credentials.get(caseId);
    if (!c || c.expires_at - currentNow < 45000) {
      try {
        c = validateFastSession(
          await officeFastSessions.ensure(
            caseId,
            p => transport.mintFastSession(p),
            { priority: false, channel: 'human_ui' }
          ),
          caseId,
          now(),
          'human_ui'
        );
      } catch (err) {
        const msg = String(err?.message || '');
        if (!['unauthorized', 'forbidden', 'session_changed'].includes(msg)) {
          unavailableUntil.set(caseId, now() + UNAVAILABLE_BACKOFF_MS);
        }
        throw err;
      }
      if (disposed || !room.has(caseId)) throw Error('unauthorized');
      unavailableUntil.delete(caseId);
      credentials.set(caseId, c);
    }

    if (typeof fetchImpl !== 'function') throw Error('unavailable');
    let response;
    try {
      response = await fetchImpl(c.endpoint + path, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + c.token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(requestTimeoutMs)
      });
    } catch {
      if (!disposed && room.has(caseId)) {
        unavailableUntil.set(caseId, now() + UNAVAILABLE_BACKOFF_MS);
      }
      throw Error('unavailable');
    }
    if (disposed || !room.has(caseId) || response.status === 401 || response.status === 403) {
      credentials.delete(caseId);
      officeFastSessions.forget(caseId, 'human_ui');
      throw Error('unauthorized');
    }
    if (!response.ok) {
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        unavailableUntil.set(caseId, now() + UNAVAILABLE_BACKOFF_MS);
      }
      throw Error('unavailable');
    }
    try {
      return await response.json();
    } catch {
      if (!disposed && room.has(caseId)) {
        unavailableUntil.set(caseId, now() + UNAVAILABLE_BACKOFF_MS);
      }
      throw Error('unavailable');
    }
  }

  const room = createRoomWork({
    request,
    now,
    observeAutonStatus,
    concurrency,
    isVisible: () => !doc.hidden,
    intervalMs
  });
  win.YodRoomWork = room;

  function bind() {
    if (disposed) return;
    const api = win.YodResidentAgents;
    if (api === bound) return;
    stop?.();
    stop = null;
    credentials.clear();
    unavailableUntil.clear();
    bound = api;
    const receive = profiles => {
      if (disposed) return;
      room.reconcile(profiles);
      for (const id of credentials.keys()) if (!room.has(id)) credentials.delete(id);
      for (const id of unavailableUntil.keys()) if (!room.has(id)) unavailableUntil.delete(id);
    };
    stop = api?.subscribeAuthorizedProfiles
      ? api.subscribeAuthorizedProfiles(receive)
      : api?.subscribeProfile?.(p => receive(p ? [p] : [])) || null;
  }

  const onVisible = () => { if (!disposed && !doc.hidden) void room.refresh(); };
  const onGoalsChanged = () => { if (!disposed) void room.refresh(); };
  const onInvalidated = () => {
    if (disposed) return;
    unavailableUntil.clear();
    if (!doc.hidden) void room.refresh();
  };

  win.addEventListener('yod-residents-ready', bind);
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('yod-goals-changed', onGoalsChanged);
  win.addEventListener('yod-data-invalidated', onInvalidated);

  bind();
  win.dispatchEvent(new CustomEvent('yod-room-work-ready'));

  function dispose() {
    if (disposed) return;
    disposed = true;
    win.removeEventListener('yod-residents-ready', bind);
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('yod-goals-changed', onGoalsChanged);
    win.removeEventListener('yod-data-invalidated', onInvalidated);
    stop?.();
    stop = null;
    bound = null;
    room.dispose();
    credentials.clear();
    unavailableUntil.clear();
    if (win.YodRoomWork === room) delete win.YodRoomWork;
  }

  return { room, dispose };
}
