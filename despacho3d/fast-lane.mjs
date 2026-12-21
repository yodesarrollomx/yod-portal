// Fast lane client. The browser never holds the OS session credential here: the
// parent window mints a short-lived, case-bound token (mintFastSession) and this
// module streams one turn from the cloud engine. No browser storage, no logs.
const TOKEN = /^[A-Za-z0-9_-]{20,1024}\.[a-f0-9]{64}$/;
const ENDPOINT = /^https:\/\/[a-z0-9-]{1,63}\.onrender\.com$/;
const REQUEST_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
export class FastLaneError extends Error {
  constructor(code, {started = false, status = null} = {}) { super(code); this.name = 'FastLaneError'; this.code = code; this.started = started; if (status !== null) this.status = status; }
}
const KNOWN = new Set(['unauthorized', 'unavailable', 'busy', 'rate_limited', 'model_failed', 'auth_unavailable', 'provider_busy',
  'model_unavailable', 'context_unavailable', 'invalid_request', 'cancelled', 'fast_lane_unavailable',
  'request_id_payload_mismatch', 'request_id_reused', 'request_cancelled', 'already_committed', 'already_completed', 'invalid_cursor', 'storage_unavailable',
  'quota_exceeded', 'background_quota_paused', 'director_reserve_forbidden', 'director_reserve_exhausted', 'billing_ledger_unavailable',
  'financial_authority_unavailable', 'financial_read_stale', 'goals_not_ready', 'action_pending', 'goal_busy', 'not_found',
  'voice_credential_cannot_modify_policy', 'human_ui_required', 'director_required', 'director_only_forbidden', 'webauthn_ppp_required', 'privacy_tier_blocked',
  'unknown_model_tariff', 'invalid_model_override', 'invalid_preset', 'invalid_effort', 'invalid_policy',
  'invalid_budget_policy', 'lane_not_supported', 'model_policy_unavailable', 'case_mismatch',
  'archive_required', 'stale_revision', 'invalid_state', 'new_delivery_required',
  'auto_send_forbidden', 'gmail_compose_consent_required', 'invalid_header_crlf', 'invalid_recipient',
  'invalid_subject', 'invalid_body', 'invalid_phone', 'invalid_message', 'drafts_unavailable', 'gmail_draft_failed',
  'voice_credential_cannot_approve', 'human_webauthn_not_configured', 'human_approver_not_authorized',
  'private_key_forbidden', 'webauthn_invalid_public_key', 'webauthn_origin_forbidden', 'webauthn_rpid_mismatch',
  'escenario_congelado',
  'computer_use_url_blocked', 'computer_use_model_ineligible', 'computer_use_action_forbidden',
  'computer_use_unavailable', 'browser_busy', 'browser_unavailable', 'provider_not_configured']);
const known = code => (KNOWN.has(code) ? code : 'unavailable');

export function extractCacheMeta(data = null, headers = null) {
  const getHeader = name => (headers && typeof headers.get === 'function' ? headers.get(name) : null);
  const source = typeof data?.source === 'string' ? data.source : getHeader('x-yod-cache-source');
  const as_of = typeof data?.as_of === 'string' ? data.as_of : getHeader('x-yod-cache-as-of');
  const rawAge = Number.isFinite(data?.age_ms) ? data.age_ms : Number(getHeader('x-yod-cache-age-ms'));
  const revision = typeof data?.revision === 'string' ? data.revision : (typeof data?.source_revision === 'string' ? data.source_revision : getHeader('x-yod-cache-revision'));
  const rawStale = typeof data?.stale === 'boolean' ? data.stale : (getHeader('x-yod-cache-stale') === 'true' ? true : getHeader('x-yod-cache-stale') === 'false' ? false : null);
  if (!source && !as_of && !revision && rawStale === null) return null;
  return {
    source: source || null,
    as_of: as_of || null,
    age_ms: Number.isFinite(rawAge) && rawAge >= 0 ? Math.round(rawAge) : null,
    revision: revision || null,
    stale: rawStale === true,
    ...(data?.degraded === true ? {degraded: true} : {})
  };
}

function decodeTokenClaims(token) {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot).replace(/-/g, '+').replace(/_/g, '/');
  const pad = body.length % 4;
  if (pad === 1) return null;
  const padded = pad ? body + '='.repeat(4 - pad) : body;
  try {
    let raw;
    if (typeof atob === 'function') {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      raw = new TextDecoder().decode(bytes);
    } else if (typeof Buffer === 'function') {
      raw = Buffer.from(padded, 'base64').toString('utf8');
    } else {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function validateFastSession(value, caseId, now = Date.now(), expectedChannel = undefined) {
  if (expectedChannel !== undefined && expectedChannel !== 'voice' && expectedChannel !== 'human_ui') {
    throw new FastLaneError('unavailable');
  }
  if (!value || value.ok !== true || value.case_id !== caseId || typeof value.token !== 'string' || !TOKEN.test(value.token) ||
      typeof value.endpoint !== 'string' || !ENDPOINT.test(value.endpoint) || !Number.isSafeInteger(value.expires_at) ||
      value.expires_at <= now) throw new FastLaneError('unavailable');
  const claims = decodeTokenClaims(value.token);
  const scopes = Array.isArray(claims?.scopes) ? claims.scopes : [];
  if (value.channel !== undefined || claims) {
    if (expectedChannel === 'voice') {
      if ((value.channel !== undefined && value.channel !== 'voice') ||
          claims?.human_approve === true ||
          claims?.director_reserve === true ||
          (claims?.channel !== undefined && claims.channel !== 'voice') ||
          scopes.includes('human_approve')) {
        throw new FastLaneError('unavailable');
      }
    } else if (expectedChannel === 'human_ui') {
      if ((value.channel !== undefined && value.channel !== 'human_ui') ||
          (claims?.channel !== undefined && claims.channel !== 'human_ui') ||
          claims?.human_approve === false ||
          scopes.includes('voice')) {
        throw new FastLaneError('unavailable');
      }
    }
  }
  const channel = expectedChannel || (typeof value.channel === 'string' && value.channel ? value.channel : undefined) || (typeof claims?.channel === 'string' && claims.channel ? claims.channel : undefined);
  return channel
    ? {case_id: caseId, token: value.token, endpoint: value.endpoint, expires_at: value.expires_at, channel}
    : {case_id: caseId, token: value.token, endpoint: value.endpoint, expires_at: value.expires_at};
}

export async function* readEvents(body) {
  const decoder = new TextDecoder(); let buffer = '';
  const emit = block => {
    const name = /^event: (.+)$/m.exec(block)?.[1];
    const data = block.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');
    if (!name || !data) return null;
    try { return {name, data: JSON.parse(data)}; } catch { return null; }
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, {stream: true}).replace(/\r\n/g, '\n');
    let index;
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      const event = emit(buffer.slice(0, index)); buffer = buffer.slice(index + 2);
      if (event) yield event;
    }
  }
}

export function createFastLaneClient({mint, forgetSession = null, fetchImpl = (...args) => globalThis.fetch(...args), now = () => Date.now(), channel, connectTimeoutMs = 45000, streamIdleTimeoutMs = 60000} = {}) {
  if (typeof mint !== 'function') throw new TypeError('mint is required');
  let session = null, minting = null, mintingCaseId = null, lastCacheMeta = null;
  const forget = (cid = session?.case_id) => {
    session = null;
    lastCacheMeta = null;
    if (cid && typeof forgetSession === 'function') {
      try { forgetSession(cid); } catch {}
    }
  };
  async function ensure(caseId) {
    if (session && session.case_id === caseId && session.expires_at - now() > 60000) return session;
    if (minting && mintingCaseId === caseId) return minting;
    const req = (async () => {
      let raw;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          raw = await mint({case_id: caseId});
          break;
        } catch (err) {
          const msg = err?.message || '';
          if (attempt === 0 && ['transport_busy', 'session_pending', 'lock_busy'].includes(msg)) {
            await new Promise(resolve => setTimeout(resolve, 450));
            continue;
          }
          throw new FastLaneError('unavailable');
        }
      }
      if (raw?.ok === false) throw new FastLaneError(raw.error === 'unauthorized' ? 'unauthorized' : 'unavailable');
      return (session = validateFastSession(raw, caseId, now(), channel));
    })().finally(() => {
      if (minting === req) {
        minting = null;
        mintingCaseId = null;
      }
    });
    minting = req;
    mintingCaseId = caseId;
    return req;
  }
  /** Reads /fast/hello including M17-04 freshness metadata (source, as_of, age_ms, revision, stale). */
  async function hello(caseId, retried = false) {
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/hello', {headers: {Authorization: 'Bearer ' + current.token}, cache: 'no-store', credentials: 'omit'});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return hello(caseId, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    const cacheMeta = extractCacheMeta(data, response.headers);
    if (cacheMeta) lastCacheMeta = cacheMeta;
    return {...(data || {}), ...(cacheMeta ? {cache_meta: cacheMeta} : {})};
  }
  /** Prepares the credential and the server-side case cache; never throws. */
  async function warm(caseId) {
    try {
      const current = await ensure(caseId);
      const response = await fetchImpl(current.endpoint + '/fast/hello', {headers: {Authorization: 'Bearer ' + current.token}, cache: 'no-store', credentials: 'omit'});
      if (response.status === 401) forget();
      if (response.ok) {
        try {
          const data = typeof response.clone === 'function' ? await response.clone().json() : null;
          const meta = extractCacheMeta(data, response.headers);
          if (meta) lastCacheMeta = meta;
        } catch { /* ignore body parse on warm */ }
      }
      return response.ok;
    } catch { return false; }
  }
  async function turn({case_id, message, request_id, attempt_id, model_override = null, use_director_reserve = false, signal, onEvent = () => {}}, retried = false) {
    if (typeof message !== 'string' || !message.trim() || message.length > 8000 || !REQUEST_ID.test(request_id || '') || (attempt_id != null && !REQUEST_ID.test(attempt_id))) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    const payload = attempt_id ? {message, request_id, attempt_id} : {message, request_id};
    if (model_override && typeof model_override === 'object' && !Array.isArray(model_override) && Object.keys(model_override).length > 0) {
      payload.model_override = model_override;
    }
    if (use_director_reserve === true) {
      payload.use_director_reserve = true;
    }
    // ORD-03: Bounded connect timeout + SSE idle watchdog so turn() never hangs forever.
    const reqCtrl = new AbortController();
    const onParentAbort = () => reqCtrl.abort();
    if (signal) {
      if (signal.aborted) reqCtrl.abort();
      else signal.addEventListener('abort', onParentAbort, {once: true});
    }
    let connectTimer = setTimeout(() => reqCtrl.abort(), connectTimeoutMs);
    let idleTimer = null;
    const clearTimers = () => {
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    };
    const armIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => reqCtrl.abort(), streamIdleTimeoutMs);
    };
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/turn', {method: 'POST', cache: 'no-store', credentials: 'omit', signal: reqCtrl.signal,
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token}, body: JSON.stringify(payload)});
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
    } catch (error) {
      clearTimers();
      signal?.removeEventListener?.('abort', onParentAbort);
      throw new FastLaneError(signal?.aborted ? 'cancelled' : 'unavailable');
    }
    if (response.status === 401) {
      clearTimers();
      signal?.removeEventListener?.('abort', onParentAbort);
      forget(case_id);
      void response.body?.cancel?.();
      if (retried) throw new FastLaneError('unauthorized');
      return turn({case_id, message, request_id, attempt_id, model_override, use_director_reserve, signal, onEvent}, true);
    }
    if (!response.ok) {
      clearTimers();
      signal?.removeEventListener?.('abort', onParentAbort);
      let code = 'unavailable'; try { code = known((await response.json()).error); } catch { /* keep generic */ }
      throw new FastLaneError(response.status === 429 && code === 'unavailable' ? 'rate_limited' : code);
    }
    if (!response.body) {
      clearTimers();
      signal?.removeEventListener?.('abort', onParentAbort);
      throw new FastLaneError('unavailable');
    }
    let reply = '', final = null, saved = null, started = false, saveRejected = false;
    try {
      armIdle();
      for await (const {name, data} of readEvents(response.body)) {
        armIdle();
        if (signal?.aborted) throw new FastLaneError('cancelled', {started});
        if (name === 'ack') started = true;
        if (name === 'delta' && typeof data?.text === 'string') reply += data.text;
        if (name === 'final' && typeof data?.reply === 'string') { final = data; reply = data.reply; }
        if (name === 'saved') saved = true;
        if (name === 'save_pending') { saved = false; if (data?.rejected === true) saveRejected = true; }
        if (name === 'error') throw new FastLaneError(known(data?.code), {started});
        onEvent(name, data);
        if (saved !== null && final) break;
      }
    } catch (error) {
      if (error instanceof FastLaneError) throw error;
      if (final) return {final, saved: false, ...(saveRejected ? {rejected: true} : {})}; // the answer arrived; only the confirmation was cut
      throw new FastLaneError(signal?.aborted ? 'cancelled' : 'unavailable', {started});
    } finally {
      clearTimers();
      signal?.removeEventListener?.('abort', onParentAbort);
    }
    if (!final) throw new FastLaneError('unavailable', {started});
    return {final, saved: saved === true, ...(saveRejected ? {rejected: true} : {})};
  }
  async function cancel({case_id, request_id, operation = 'conversation_turn'} = {}, retried = false) {
    if (!REQUEST_ID.test(request_id || '') || !REQUEST_ID.test(operation || '')) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/cancel', {method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token}, body: JSON.stringify({request_id, operation})});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(case_id); if (retried) throw new FastLaneError('unauthorized'); return cancel({case_id, request_id, operation}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function history({case_id, cursor = null, limit = 50, max_bytes = 262144} = {}, retried = false) {
    const current = await ensure(case_id);
    const params = new URLSearchParams();
    if (cursor !== null && cursor !== undefined && cursor !== '') params.set('cursor', String(cursor));
    if (Number.isInteger(limit)) params.set('limit', String(limit));
    if (Number.isInteger(max_bytes)) params.set('max_bytes', String(max_bytes));
    const qs = params.toString();
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/history' + (qs ? '?' + qs : ''), {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return history({case_id, cursor, limit, max_bytes}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function operations({case_id, limit = 50} = {}, retried = false) {
    const current = await ensure(case_id);
    const qs = Number.isInteger(limit) ? '?limit=' + String(limit) : '';
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/operations' + qs, {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return operations({case_id, limit}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function billingStatus(caseId, retried = false) {
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/billing', {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return billingStatus(caseId, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function models(caseId, retried = false) {
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/models', {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return models(caseId, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function saveModelPolicy(caseId, patch, retried = false) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new FastLaneError('invalid_request');
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/model-policy', {method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token}, body: JSON.stringify(patch)});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return saveModelPolicy(caseId, patch, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function createGoal({case_id, request_id = null, title, instruction, criterion} = {}, retried = false) {
    if (request_id != null && !REQUEST_ID.test(request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/goals/create', {method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify({...(request_id ? {request_id} : {}), title, instruction, criterion})});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return createGoal({case_id, request_id, title, instruction, criterion}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function goalStatus({case_id, request_id = null} = {}, retried = false) {
    if (request_id != null && !REQUEST_ID.test(request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    const qs = request_id ? '?request_id=' + encodeURIComponent(request_id) : '';
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/goals/status' + qs, {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return goalStatus({case_id, request_id}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function reviewGoal({case_id, request_id = null, goal_id, action} = {}, retried = false) {
    if (request_id != null && !REQUEST_ID.test(request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/goals/review', {method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify({...(request_id ? {request_id} : {}), goal_id, action})});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return reviewGoal({case_id, request_id, goal_id, action}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function listGoals({case_id} = {}, retried = false) {
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/fast/goals', {method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}});
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized'); return listGoals({case_id}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error));
    return data;
  }
  async function tuPalabra({case_id, scope = 'case', kind = 'all', status = 'all'} = {}, retried = false) {
    const current = await ensure(case_id);
    const params = new URLSearchParams();
    if (scope && scope !== 'case') params.set('scope', String(scope));
    if (kind && kind !== 'all') params.set('kind', String(kind));
    if (status && status !== 'all') params.set('status', String(status));
    const qs = params.toString();
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/tu-palabra' + (qs ? '?' + qs : ''), {
        method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return tuPalabra({case_id, scope, kind, status}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function tuPalabraRead({case_id, scope = 'case', kind = 'all', status = 'all'} = {}, retried = false) {
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/tu-palabra/read', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify({scope, kind, status})
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return tuPalabraRead({case_id, scope, kind, status}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function tuPalabraDecide({case_id, request_id, item_id, decision, note = '', expected_revision = undefined, expected_updated_at = undefined} = {}, retried = false) {
    if (!REQUEST_ID.test(request_id || '') || typeof item_id !== 'string' || !item_id) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    const body = {
      request_id, item_id, decision,
      ...(note ? {note} : {}),
      ...(expected_revision !== undefined && expected_revision !== null ? {expected_revision} : {}),
      ...(expected_updated_at ? {expected_updated_at} : {})
    };
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/tu-palabra/decide', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(body)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(case_id); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return tuPalabraDecide({case_id, request_id, item_id, decision, note, expected_revision, expected_updated_at}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function runCouncilMilestone({case_id, request_id, session_id = null, delivery = null} = {}, retried = false) {
    if (request_id != null && !REQUEST_ID.test(request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/council/run-milestone', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify({...(request_id ? {request_id} : {}), ...(session_id ? {session_id} : {}), ...(delivery ? {delivery} : {})})
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return runCouncilMilestone({case_id, request_id, session_id, delivery}, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function listDrafts(caseIdOrOpts, opts = {}, retried = false) {
    const isObj = caseIdOrOpts && typeof caseIdOrOpts === 'object';
    const case_id = isObj ? caseIdOrOpts.case_id : caseIdOrOpts;
    const channel = isObj ? caseIdOrOpts.channel : opts?.channel;
    const limit = isObj ? caseIdOrOpts.limit : opts?.limit;
    const current = await ensure(case_id);
    const params = new URLSearchParams();
    if (channel && channel !== 'all') params.set('channel', String(channel));
    if (Number.isInteger(limit) && limit > 0) params.set('limit', String(limit));
    const qs = params.toString();
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/drafts/list' + (qs ? '?' + qs : ''), {
        method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return listDrafts(caseIdOrOpts, opts, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  async function createGmailDraft(caseIdOrPayload, payload = null, retried = false) {
    const isObj = caseIdOrPayload && typeof caseIdOrPayload === 'object';
    const case_id = isObj ? caseIdOrPayload.case_id : caseIdOrPayload;
    const raw = isObj ? {...caseIdOrPayload} : {...(payload || {})};
    delete raw.case_id;
    if (raw.request_id != null && !REQUEST_ID.test(raw.request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/drafts/gmail', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(raw)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return createGmailDraft(caseIdOrPayload, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  async function createWhatsAppDraft(caseIdOrPayload, payload = null, retried = false) {
    const isObj = caseIdOrPayload && typeof caseIdOrPayload === 'object';
    const case_id = isObj ? caseIdOrPayload.case_id : caseIdOrPayload;
    const raw = isObj ? {...caseIdOrPayload} : {...(payload || {})};
    delete raw.case_id;
    if (raw.request_id != null && !REQUEST_ID.test(raw.request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/drafts/whatsapp', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(raw)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return createWhatsAppDraft(caseIdOrPayload, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  async function webauthnEnrollOptions(caseId, payload = {}, retried = false) {
    if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
      throw new FastLaneError('invalid_request');
    }
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/board/webauthn/enroll-options', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(payload || {})
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return webauthnEnrollOptions(caseId, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function webauthnFormatCredential(caseId, payload, retried = false) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new FastLaneError('invalid_request');
    }
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/board/webauthn/format-credential', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(payload)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return webauthnFormatCredential(caseId, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error || (response.status === 403 ? 'director_only_forbidden' : 'unavailable')), {status: response.status});
    return data;
  }
  async function computerCapabilities(caseId, retried = false) {
    const current = await ensure(caseId);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/computer/capabilities', {
        method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: {Authorization: 'Bearer ' + current.token}
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return computerCapabilities(caseId, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  async function computerResearch(caseIdOrPayload, payload = null, retried = false) {
    const isObj = caseIdOrPayload && typeof caseIdOrPayload === 'object';
    const case_id = isObj ? caseIdOrPayload.case_id : caseIdOrPayload;
    const raw = isObj ? {...caseIdOrPayload} : {...(payload || {})};
    delete raw.case_id;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new FastLaneError('invalid_request');
    if (raw.request_id != null && !REQUEST_ID.test(raw.request_id)) throw new FastLaneError('invalid_request');
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/computer/research', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(raw)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return computerResearch(caseIdOrPayload, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  async function completeGmailDraft(caseIdOrPayload, payload = null, retried = false) {
    const isObj = caseIdOrPayload && typeof caseIdOrPayload === 'object';
    const case_id = isObj ? caseIdOrPayload.case_id : caseIdOrPayload;
    const raw = isObj ? {...caseIdOrPayload} : {...(payload || {})};
    delete raw.case_id;
    const current = await ensure(case_id);
    let response;
    try {
      response = await fetchImpl(current.endpoint + '/drafts/gmail/complete', {
        method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + current.token},
        body: JSON.stringify(raw)
      });
    } catch { throw new FastLaneError('unavailable'); }
    if (response.status === 401) { forget(case_id); if (retried) throw new FastLaneError('unauthorized', {status: 401}); return completeGmailDraft(caseIdOrPayload, payload, true); }
    let data = null; try { data = await response.json(); } catch { /* keep null */ }
    if (!response.ok) throw new FastLaneError(known(data?.error), {status: response.status});
    return data;
  }
  return {warm, hello, turn, cancel, history, operations, billingStatus, models, saveModelPolicy, createGoal, goalStatus, reviewGoal, listGoals, tuPalabra, tuPalabraRead, tuPalabraDecide, runCouncilMilestone, listDrafts, createGmailDraft, completeGmailDraft, createWhatsAppDraft, webauthnEnrollOptions, webauthnFormatCredential, computerCapabilities, computerResearch, lastCacheMeta: () => lastCacheMeta ? {...lastCacheMeta} : null, forget};
}
