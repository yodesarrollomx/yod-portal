'use strict';
// M17-03 (Ola 2) — Comprehensive Portal 3D verification suite:
// V01–V04: Client live-voice tools_enabled invariant, stale session/case ACK rejection,
//          immediate reset on reconnect/retry/stop, action gating, explicit retryContext().
// V05–V08: Single request_id across fast->slow fallback, distinct attempt_id per technical attempt,
//          reconciliation EXCLUSIVELY by request_id (no text equality), V08 late valid response
//          clears prior notice without duplication, and ALL 5 mandatory negative tests.
// V09:     1, 9, 10, 16, 17, 32 authorized cases without silent truncation + explicit ceiling.
// V10:     7 and 12 fast sessions without evicting active sessions, LRU only for inactive/expired,
//          explicit recoverable session_pool_saturated backpressure when all pinned active.
// V11:     525 KB, 2 MB, and 10 MB conversation histories via stable cursor pagination (0 losses, 0 dupes).
const test = require('node:test');
const assert = require('node:assert/strict');

const TOKEN = 'A'.repeat(30) + '.' + 'a'.repeat(64);
const ENDPOINT = 'https://synthetic-engine.onrender.com';
const CURRENT = {
  ok: true,
  case_id: 'caso-gaston',
  name: 'Proyecto Gastón',
  url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit',
  can_enqueue: true,
  agent_ready: true
};

function makeSnapshot(caseId = CURRENT.case_id, overrides = {}) {
  return {
    ok: true,
    case_id: caseId,
    source_revision: 'rev-1',
    context: {identity: {case_id: caseId, name: 'Proyecto ' + caseId}},
    state: {updated_at: '2026-12-17T00:00:00Z'},
    conversation: [],
    jobs: [],
    events: [],
    ...overrides
  };
}

function makeBackend(caseId = CURRENT.case_id) {
  const state = makeSnapshot(caseId);
  const enq = [];
  const mints = [];
  const receipts = new Map();
  return {
    state,
    enq,
    mints,
    resolveCurrent: async () => ({...CURRENT, case_id: caseId}),
    read: async () => structuredClone(state),
    mintFastSession: async p => {
      mints.push(p);
      return {ok: true, case_id: p.case_id, token: TOKEN, endpoint: ENDPOINT, expires_at: Date.now() + 600000};
    },
    enqueue: async p => {
      enq.push(structuredClone(p));
      if (receipts.has(p.request_id)) return receipts.get(p.request_id);
      const ack = {
        ok: true,
        state: 'queued',
        case_id: p.case_id,
        request_id: p.request_id,
        job_id: 'job-' + (receipts.size + 1),
        source_revision: p.expected_revision
      };
      receipts.set(p.request_id, ack);
      state.jobs.push({case_id: p.case_id, job_id: ack.job_id, enqueue_request_id: p.request_id, status: 'queued'});
      state.conversation.push({
        case_id: p.case_id,
        message_id: 'msg-u-' + (state.conversation.length + 1),
        job_id: ack.job_id,
        request_id: p.request_id,
        role: 'user',
        created_at: state.state.updated_at,
        body_json: JSON.stringify({message: p.message, request_id: p.request_id})
      });
      return ack;
    }
  };
}

const sse = events => events.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join('');
function streamResponse(text, status = 200) {
  const bytes = new TextEncoder().encode(text);
  return {
    ok: status < 400,
    status,
    body: (async function* () { yield bytes.slice(0, 12); yield bytes.slice(12); })(),
    json: async () => JSON.parse(text)
  };
}

// ============================================================================
// V01–V04 · Client LiveVoice tools_enabled invariant, stale ACK rejection, retry
// ============================================================================

test('V01–V04 client: tools_enabled requires context_complete + current_session + current_case; stale status/reconnect/retryContext gate tools and actions', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const states = [];
  let actionConsumed = 0;
  let statusHandler = null;
  let sessionSeq = 0;
  const peers = [];

  class FakePeer {
    constructor() {
      this.iceGatheringState = 'complete';
      this.connectionState = 'connected';
      this.localDescription = {sdp: 'v=0\r\n'};
      peers.push(this);
    }
    addTrack() {}
    addTransceiver() {}
    createDataChannel() { this.channel = {readyState: 'open', send() {}, close() {}}; return this.channel; }
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\n'}; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription() {}
    close() {}
  }

  const fakeStream = {getTracks: () => [{enabled: true, stop() {}}], getAudioTracks: () => [{enabled: true, stop() {}}]};
  const audio = {srcObject: null, play: async () => {}, pause() {}};
  const fetchImpl = async (url, opts) => {
    const body = opts?.body ? JSON.parse(opts.body) : {};
    if (url.endsWith('/voice/ready')) return {ok: true, status: 200, json: async () => ({ok: true, available: true})};
    if (url.endsWith('/voice/session')) {
      const id = 'vsess-' + (++sessionSeq);
      return {ok: true, status: 200, json: async () => ({
        ok: true, mode: 'expediente',
        session: {id}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'},
        tools_ready: false, tools_enabled: false, context_complete: false, context_phase: 'preparing', context_version: 1
      })};
    }
    if (url.endsWith('/voice/status')) return statusHandler(body);
    if (url.endsWith('/voice/context-retry')) {
      return {ok: true, status: 200, json: async () => ({ok: true, retrying: true, context_phase: 'preparing', context_version: 2, tools_enabled: false, tools_ready: false, context_complete: false})};
    }
    if (url.endsWith('/voice/close')) return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true})};
    return {ok: false, status: 404, json: async () => ({ok: false})};
  };

  let statusMode = 'partial';
  statusHandler = async body => {
    const base = {ok: true, active: true, started: true, finalized: false, expires_at: Date.now() + 600000, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false};
    if (statusMode === 'partial') {
      // 9/10 fragments ACKed -> context_complete=false MUST keep tools_enabled=false even if server tried sending tools_ready=true
      return {ok: true, status: 200, json: async () => ({
        ...base, session_id: body.session_id, case_id: 'caso-gaston',
        context_ready: false, context_phase: 'installing', context_complete: false, context_fragments_acked: 9, context_fragments_total: 10,
        tools_ready: true, tools_enabled: true, actions: [{id: 'act-1', tool: 'consultar_documentos'}]
      })};
    }
    if (statusMode === 'stale_session') {
      return {ok: true, status: 200, json: async () => ({
        ...base, session_id: 'old-session-0', case_id: 'caso-gaston',
        context_ready: true, context_phase: 'ready', context_complete: true, tools_ready: true, tools_enabled: true, actions: [{id: 'act-stale'}]
      })};
    }
    if (statusMode === 'wrong_case') {
      return {ok: true, status: 200, json: async () => ({
        ...base, session_id: body.session_id, case_id: 'otro-caso',
        context_ready: true, context_phase: 'ready', context_complete: true, tools_ready: true, tools_enabled: true
      })};
    }
    if (statusMode === 'retrying') {
      return {ok: true, status: 200, json: async () => ({
        ...base, session_id: body.session_id, case_id: 'caso-gaston',
        context_ready: false, context_phase: 'preparing', context_version: 2, context_complete: false, tools_ready: false, tools_enabled: false
      })};
    }
    return {ok: true, status: 200, json: async () => ({
      ...base, session_id: body.session_id, case_id: 'caso-gaston',
      context_ready: true, context_phase: 'ready', context_complete: true, context_version: 1, context_fragments_acked: 10, context_fragments_total: 10,
      tools_ready: true, tools_enabled: true, actions: [{id: 'act-real'}]
    })};
  };

  const timers = [];
  const voice = createLiveVoice({
    mint: async p => ({ok: true, case_id: p.case_id, token: TOKEN, endpoint: ENDPOINT, expires_at: Date.now() + 600000}),
    fetchImpl,
    Peer: FakePeer,
    media: {getUserMedia: async () => fakeStream},
    audio,
    closeTimeout: 50,
    schedule: (fn, ms) => { const entry = {fn, ms}; timers.push(entry); return timers.length; },
    cancel: () => {},
    actions: {consume: () => { actionConsumed++; }, clear() {}},
    onChange: s => states.push(s)
  });

  const tick = () => new Promise(r => setTimeout(r, 10));
  try {
    assert.equal(await voice.start('caso-gaston'), true);
    await tick();
    peers[0].channel.onmessage({data: JSON.stringify({type: 'session.started'})});
    await tick();
    const pollTick = async () => { (timers.find(t => t.ms === 2000) || timers[0])?.fn?.(); await tick(); };
    assert.equal(voice.snapshot().tools_enabled, false);

    // 1. Negative V02: 9/10 incomplete context keeps tools_enabled=false and blocks action consumption
    await pollTick();
    assert.equal(voice.snapshot().tools_enabled, false);
    assert.equal(actionConsumed, 0, 'actions MUST NOT execute when tools_enabled=false');

    // 2. Negative V03: status claiming wrong session_id or wrong case_id is discarded
    statusMode = 'stale_session';
    await pollTick();
    assert.equal(voice.snapshot().tools_enabled, false);
    assert.equal(actionConsumed, 0);

    statusMode = 'wrong_case';
    await pollTick();
    assert.equal(voice.snapshot().tools_enabled, false);

    // 3. Positive V02 + Negative V03: valid 10/10 ready enables tools, disconnect resets tools_enabled immediately
    statusMode = 'ready';
    await pollTick();
    assert.equal(voice.snapshot().tools_enabled, true);
    assert.equal(actionConsumed, 1);

    // Trigger peer disconnect -> tools_enabled immediately false
    peers[0].connectionState = 'disconnected';
    peers[0].onconnectionstatechange?.();
    assert.equal(voice.snapshot().tools_enabled, false);
    assert.equal(voice.snapshot().context_complete, false);

    // 4. V04: retryContext() invalidates prior tools_enabled and starts fresh context_version
    peers[0].connectionState = 'connected';
    peers[0].onconnectionstatechange?.();
    statusMode = 'ready';
    await pollTick();
    assert.equal(voice.snapshot().tools_enabled, true);
    statusMode = 'retrying';
    assert.equal(await voice.retryContext(), true);
    await tick();
    assert.equal(voice.snapshot().tools_enabled, false);
    assert.equal(voice.snapshot().context_complete, false);
    assert.equal(voice.snapshot().context_version, 2);
  } finally {
    await voice.stop();
  }
  assert.equal(voice.snapshot().tools_enabled, false);
});

// ============================================================================
// V05–V08 + 5 Mandatory Negative Tests
// ============================================================================

test('V05 + V07 + V08 + Neg #1: single request_id preserved across fast->slow fallback with distinct attempt_id, late fast response reconciles by request_id without duplication and clears prior notice', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const b = makeBackend();
  const seenFastCalls = [];
  let uuidCalls = 0;

  // Fast lane fails before starting -> triggers fallback to slow queue with the EXACT SAME request_id
  const fast = {
    warm: async () => true,
    turn: async p => {
      seenFastCalls.push(p);
      throw Object.assign(Error('unavailable'), {code: 'unavailable', started: false});
    }
  };

  const c = new Conversation({transport: b, fast, uuid: () => 'req-shared-' + (++uuidCalls)});
  assert.equal(await c.open(), true);
  assert.equal(await c.send('Revisa las ventas del mes'), true);

  // V05: ONE logical request_id minted BEFORE first send, preserved identically from fast -> slow!
  assert.equal(uuidCalls, 1, 'exactly one logical request_id minted');
  assert.equal(seenFastCalls.length, 1);
  assert.equal(b.enq.length, 1);
  assert.equal(seenFastCalls[0].request_id, 'req-shared-1');
  assert.equal(b.enq[0].request_id, 'req-shared-1', 'slow enqueue MUST preserve the exact same request_id');
  // Distinct attempt_id per technical attempt
  const attempts = c.attemptHistory.get('req-shared-1');
  assert.equal(attempts.length, 2, '2 distinct technical attempts recorded for 1 logical request_id');
  assert.notEqual(attempts[0], attempts[1]);
  assert.notEqual(attempts[0], 'req-shared-1');
  assert.equal(seenFastCalls[0].attempt_id, attempts[0]);

  // V08 + Negative #1: Simulate prior transient error notice followed by late valid response for req-shared-1
  c.fastNotice = 'Timeout previo del carril rápido';
  c.diagnostic = {step: 'actualización', code: 'timeout'};
  const reconciled = c.reconcileLateResponse({
    request_id: 'req-shared-1',
    message: 'Revisa las ventas del mes',
    reply: 'Ventas confirmadas: 12 unidades.',
    saved: true
  });
  assert.equal(reconciled, true);
  assert.equal(c.fastNotice, '', 'V08: late valid response clears previous error/timeout notice');
  assert.equal(c.diagnostic, null, 'V08: late valid response clears prior diagnostic');
  assert.equal(c.fastTurns.filter(t => t.request_id === 'req-shared-1').length, 1, 'single visual turn (0 duplication)');

  // Now server completes slow job with the SAME request_id -> refresh reconciles away local overlay with 0 duplicates!
  b.state.jobs[0].status = 'completed';
  b.state.conversation.push({
    case_id: CURRENT.case_id,
    message_id: 'msg-a-1',
    job_id: b.state.jobs[0].job_id,
    request_id: 'req-shared-1',
    role: 'assistant',
    created_at: b.state.state.updated_at,
    body_json: JSON.stringify({reply: 'Ventas confirmadas: 12 unidades.', request_id: 'req-shared-1'})
  });
  await c.refresh();
  assert.equal(c.fastTurns.length, 0, 'overlay reconciled away by request_id');
  assert.equal(c.model.messages.filter(m => m.role === 'assistant').length, 1, 'exactly 1 canonical assistant message');
  c.close();
});

test('V07 Negative #2: two identical-text messages with distinct request_ids remain TWO legitimate operations (text equality reconciliation is forbidden)', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const {createFastLaneClient} = await import('../despacho3d/fast-lane.mjs');
  const b = makeBackend();
  let reqNum = 0;

  const fast = createFastLaneClient({
    mint: p => b.mintFastSession(p),
    fetchImpl: async (url, opts) => {
      if (url.endsWith('/fast/hello')) return {ok: true, status: 200};
      const body = JSON.parse(opts.body);
      return streamResponse(sse([
        ['ack', {request_id: body.request_id}],
        ['final', {request_id: body.request_id, reply: 'Confirmado.', model: 'gpt-6-luna', tier: 'simple'}],
        ['save_pending', {saved: false, request_id: body.request_id}]
      ]));
    }
  });

  const c = new Conversation({transport: b, fast, uuid: () => 'same-text-req-' + (++reqNum)});
  await c.open();

  // Send TWO identical messages with distinct request_ids
  assert.equal(await c.send('Actualizar reporte'), true);
  assert.equal(await c.send('Actualizar reporte'), true);
  assert.equal(c.fastTurns.length, 2);
  assert.deepEqual(c.fastTurns.map(t => t.request_id), ['same-text-req-1', 'same-text-req-2']);

  // Server persists ONLY same-text-req-1 (with its request_id).
  // Even though text is IDENTICAL to same-text-req-2, ONLY same-text-req-1 reconciles!
  b.state.conversation = [
    {case_id: CURRENT.case_id, message_id: 'u1', request_id: 'same-text-req-1', role: 'user', created_at: b.state.state.updated_at, body_json: JSON.stringify({message: 'Actualizar reporte', request_id: 'same-text-req-1'})},
    {case_id: CURRENT.case_id, message_id: 'a1', request_id: 'same-text-req-1', role: 'assistant', created_at: b.state.state.updated_at, body_json: JSON.stringify({reply: 'Confirmado.', request_id: 'same-text-req-1'})}
  ];
  await c.refresh();
  assert.equal(c.fastTurns.length, 1, 'second identical-text operation MUST NOT be collapsed');
  assert.equal(c.fastTurns[0].request_id, 'same-text-req-2');

  // Even if server returned a message with matching text but NO request_id, same-text-req-2 MUST NOT reconcile by text!
  b.state.conversation.push(
    {case_id: CURRENT.case_id, message_id: 'u-noid', role: 'user', created_at: b.state.state.updated_at, body_json: JSON.stringify({message: 'Actualizar reporte'})},
    {case_id: CURRENT.case_id, message_id: 'a-noid', role: 'assistant', created_at: b.state.state.updated_at, body_json: JSON.stringify({reply: 'Confirmado.'})}
  );
  await c.refresh();
  assert.equal(c.fastTurns.length, 1, 'text equality without request_id MUST NEVER reconcile');
  assert.equal(c.fastTurns[0].request_id, 'same-text-req-2');
  c.close();
});

test('V06/V07 Negative #3: same request_id with different payload returns explicit rejection (request_id_payload_mismatch) without fallback', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const {createFastLaneClient} = await import('../despacho3d/fast-lane.mjs');
  const b = makeBackend();

  const fast = createFastLaneClient({
    mint: p => b.mintFastSession(p),
    fetchImpl: async url => {
      if (url.endsWith('/fast/hello')) return {ok: true, status: 200};
      return {ok: false, status: 409, json: async () => ({ok: false, error: 'request_id_payload_mismatch'})};
    }
  });

  const c = new Conversation({transport: b, fast, uuid: () => 'req-fixed'});
  await c.open();
  assert.equal(await c.send('Payload alterado'), false);
  assert.equal(b.enq.length, 0, 'payload mismatch MUST NOT fall back to enqueue');
  assert.match(c.fastNotice, /otro mensaje distinto/i);
  assert.equal(c.fastTurns.length, 0);
  c.close();
});

test('V05–V08 Negative #4: client reload/reconstruction during fallback recovers state by request_id without duplication', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const b = makeBackend();
  const realEnqueue = b.enqueue;

  // Simulate lost ACK during slow fallback (server committed job-1 for req-reload-1, client didn't receive ACK)
  b.enqueue = async p => {
    await realEnqueue(p);
    throw Error('network_cut');
  };
  const fastDown = {
    warm: async () => false,
    turn: async () => { throw Object.assign(Error('unavailable'), {code: 'unavailable', started: false}); }
  };

  const c1 = new Conversation({transport: b, fast: fastDown, uuid: () => 'req-reload-1'});
  await c1.open();
  assert.equal(await c1.send('Mensaje en reconexión'), false);
  assert.equal(c1.status, 'unconfirmed');
  assert.equal(c1.pending.request_id, 'req-reload-1');
  assert.equal(b.enq.length, 1);

  // Export in-memory recovery snapshot and reconstruct a brand-new Conversation instance (simulating client reload)
  const recovery = c1.exportRecoveryState();
  c1.close();

  b.enqueue = realEnqueue;
  const c2 = new Conversation({transport: b, fast: fastDown, uuid: () => 'req-should-never-be-used'});
  c2.restoreRecoveryState(recovery);
  assert.equal(await c2.open(), true);
  // Server already has req-reload-1 in jobs -> c2 reconciles automatically with ZERO duplicate enqueue!
  assert.equal(c2.pending, null, 'pending reconciled by request_id after reload');
  assert.equal(c2.status, 'processing');
  assert.equal(b.enq.length, 1, '0 duplicate enqueues after reload');

  // Case B: Reload when server did NOT yet receive the enqueue -> c3 preserves exact req-reload-2 and sends once
  const b2 = makeBackend();
  let failOnce = true;
  const realEnq2 = b2.enqueue;
  b2.enqueue = async p => {
    if (failOnce) { failOnce = false; throw Error('offline_before_server'); }
    return realEnq2(p);
  };
  const c3a = new Conversation({transport: b2, fast: fastDown, uuid: () => 'req-reload-2'});
  await c3a.open();
  assert.equal(await c3a.send('Mensaje antes de recarga'), false);
  const rec2 = c3a.exportRecoveryState();
  c3a.close();

  const c3b = new Conversation({transport: b2, fast: fastDown, uuid: () => 'req-unused'});
  c3b.restoreRecoveryState(rec2);
  await c3b.open();
  assert.equal(c3b.status, 'unconfirmed');
  assert.equal(c3b.pending.request_id, 'req-reload-2');
  assert.equal(await c3b.send('texto ignorado'), true);
  assert.equal(b2.enq.length, 1);
  assert.equal(b2.enq[0].request_id, 'req-reload-2');
  assert.equal(b2.enq[0].message, 'Mensaje antes de recarga');
  c2.close();
  c3b.close();
});

test('V08 Negative #5: late response arriving after explicit cancel() NEVER resurrects the cancelled action', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const b = makeBackend();
  let resolveTurn = null;
  let serverCancelCalls = [];

  const fast = {
    warm: async () => true,
    cancel: async p => { serverCancelCalls.push(p); return {ok: true, state: 'cancelled'}; },
    turn: async ({request_id}) => new Promise(resolve => {
      resolveTurn = () => resolve({final: {request_id, reply: 'Respuesta tardía fantasma', model: 'gpt-6-luna'}, saved: false});
    })
  };

  const c = new Conversation({transport: b, fast, uuid: () => 'req-cancel-1'});
  await c.open();
  const inFlight = c.send('Acción cancelable');
  await new Promise(r => setImmediate(r));

  // User explicitly cancels req-cancel-1
  assert.equal(await c.cancel('req-cancel-1'), true);
  assert.equal(serverCancelCalls.length, 1);
  assert.equal(serverCancelCalls[0].request_id, 'req-cancel-1');
  assert.equal(c.fastTurns.length, 0);

  // Late response resolves AFTER cancel -> MUST be discarded and NEVER resurrected!
  resolveTurn();
  assert.equal(await inFlight, false);
  assert.equal(c.fastTurns.length, 0);
  assert.equal(b.enq.length, 0);

  // Explicit reconcileLateResponse for cancelled request_id MUST ALSO be rejected!
  assert.equal(c.reconcileLateResponse({request_id: 'req-cancel-1', reply: 'Intento de resurrección'}), false);
  assert.equal(c.fastTurns.length, 0);
  c.close();
});

// ============================================================================
// V09 · 1, 9, 10, 16, 17, 32 authorized cases without silent truncation
// ============================================================================

test('V09 Portal: createAuthorizedCases handles 1, 9, 10, 16, 17 and 32 cases without silent truncation and fails explicitly above maxCases', async () => {
  const {createAuthorizedCases} = await import('../despacho3d/authorized-cases.mjs');
  const makeProfile = id => ({
    ok: true,
    case_id: id,
    name: 'Proyecto ' + id,
    url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit',
    can_enqueue: true,
    agent_ready: true
  });

  for (const count of [1, 9, 10, 16, 17, 32]) {
    const cases = Array.from({length: count}, (_, i) => makeProfile(`caso-${String(i + 1).padStart(2, '0')}`));
    const catalog = createAuthorizedCases({
      schedule: () => 1,
      cancel: () => {},
      transport: {
        listAuthorized: async () => ({ok: true, schema: 1, cases}),
        resolveCurrent: async p => cases.find(c => c.case_id === p.case_id)
      }
    });
    assert.equal(await catalog.refresh(), true);
    assert.equal(catalog.snapshot().cases.length, count, `all ${count} cases loaded without truncation`);
    const lastId = cases[count - 1].case_id;
    const selected = await catalog.select(lastId);
    assert.equal(selected.case_id, lastId);
    catalog.dispose();
  }

  // Negative V09: exceeding configured maxCases fails explicitly with catalog_limit_exceeded (never silently truncates)
  const overCases = Array.from({length: 10}, (_, i) => makeProfile('over-' + i));
  const bounded = createAuthorizedCases({
    maxCases: 8,
    schedule: () => 1,
    cancel: () => {},
    transport: {listAuthorized: async () => ({ok: true, schema: 1, cases: overCases}), resolveCurrent: async () => overCases[0]}
  });
  assert.equal(await bounded.refresh(), false);
  assert.equal(bounded.snapshot().error, 'catalog_limit_exceeded');
  assert.equal(bounded.snapshot().cases.length, 0);
  bounded.dispose();
});

// ============================================================================
// V10 · 7 and 12 fast sessions without evicting active sessions
// ============================================================================

test('V10 Portal: createFastSessionPool opens 7 and 12 fast sessions without evicting active ones; LRU evicts only inactive/expired and returns explicit backpressure when all pinned active', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
  let clock = 1000;
  const raw = id => ({ok: true, case_id: id, token: TOKEN, endpoint: ENDPOINT, expires_at: clock + 600000});

  // Positive V10: Default pool easily holds 7 and 12 active sessions simultaneously without eviction!
  const pool = createFastSessionPool({now: () => clock});
  const leases = [];
  for (let i = 1; i <= 12; i++) {
    clock += 10;
    const lease = await pool.acquire('case-' + i, async p => raw(p.case_id));
    leases.push(lease);
    if (i === 7 || i === 12) {
      assert.equal(pool.stats().size, i);
      assert.equal(pool.stats().active, i);
      assert.equal(pool.stats().evictions, 0);
    }
  }
  for (let i = 1; i <= 12; i++) assert.equal(pool.has('case-' + i), true);
  leases.forEach(l => l.release());
  assert.equal(pool.stats().active, 0);
  assert.equal(pool.stats().inactive, 12);

  // Negative + Positive V10: Small bounded pool (maxCases=4) NEVER evicts active sessions!
  const small = createFastSessionPool({now: () => clock, maxCases: 4});
  const activeLeases = [];
  for (let i = 1; i <= 4; i++) {
    clock += 10;
    activeLeases.push(await small.acquire('pinned-' + i, async p => raw(p.case_id)));
  }
  // All 4 pinned active -> 5th request gets explicit recoverable backpressure (never evicts an active session!)
  await assert.rejects(small.ensure('pinned-5', async p => raw(p.case_id)), /session_pool_saturated/);
  for (let i = 1; i <= 4; i++) assert.equal(small.has('pinned-' + i), true, `active session pinned-${i} preserved`);

  // Release pinned-2 (making it inactive LRU) -> now pinned-5 succeeds by evicting ONLY inactive pinned-2!
  activeLeases[1].release();
  clock += 10;
  const fifth = await small.acquire('pinned-5', async p => raw(p.case_id));
  assert.equal(fifth.session.case_id, 'pinned-5');
  assert.equal(small.has('pinned-2'), false, 'only inactive entry evicted');
  assert.equal(small.has('pinned-1'), true, 'active pinned-1 untouched');
  assert.equal(small.has('pinned-3'), true, 'active pinned-3 untouched');
  assert.equal(small.has('pinned-4'), true, 'active pinned-4 untouched');
  assert.equal(small.stats().evictions, 1);

  activeLeases.forEach(l => l.release());
  fifth.release();
  pool.forget();
  small.forget();
});

// ============================================================================
// V11 · 525 KB, 2 MB and 10 MB paginated histories (0 losses, 0 duplicates)
// ============================================================================

test('V11 Portal: Conversation loads 525 KB, 2 MB and 10 MB histories via stable cursor pagination with 0 losses, 0 duplicates and auto-recovery on response_limit', async () => {
  const {Conversation, paginateHistory} = await import('../despacho3d/conversation.mjs');

  for (const targetBytes of [525 * 1024, 2 * 1024 * 1024, 10 * 1024 * 1024]) {
    const payload = 'D'.repeat(4000);
    const allRows = [];
    let bytes = 0;
    let idx = 0;
    while (bytes < targetBytes) {
      const row = {
        case_id: CURRENT.case_id,
        message_id: `m-${idx}`,
        request_id: `req-${Math.floor(idx / 2)}`,
        role: idx % 2 === 0 ? 'user' : 'assistant',
        created_at: '2026-12-17T00:00:00Z',
        body_json: JSON.stringify(idx % 2 === 0 ? {message: `[${idx}] ${payload}`} : {reply: `[${idx}] ${payload}`})
      };
      allRows.push(row);
      bytes += JSON.stringify(row).length;
      idx++;
    }
    assert.ok(bytes >= targetBytes);

    let readCalls = 0;
    const transport = {
      resolveCurrent: async () => CURRENT,
      read: async p => {
        readCalls++;
        // First unpaginated read fails with response_limit -> Conversation.open MUST auto-recover with pagination!
        if (!p.limit && !p.cursor) throw Error('response_limit');
        const page = paginateHistory(allRows, {cursor: p.cursor || null, limit: p.limit || 50, maxBytes: 256 * 1024});
        return makeSnapshot(CURRENT.case_id, {
          conversation: page.items,
          pagination: page.pagination
        });
      }
    };

    const conv = new Conversation({transport});
    assert.equal(await conv.open(), true, `opened ${(targetBytes / 1024).toFixed(0)} KB history via paginated fallback`);
    assert.equal(conv.hasMoreHistory, true);
    assert.equal(await conv.loadAllPages({limit: 100}), true, 'streamed all pages cleanly');
    assert.equal(conv.hasMoreHistory, false);
    assert.equal(conv.model.messages.length, allRows.length, `0 losses for ${(targetBytes / 1024).toFixed(0)} KB`);
    assert.equal(new Set(conv.model.messages.map(m => m.id)).size, allRows.length, '0 duplicates');
    assert.equal(conv.model.messages[0].id, 'm-0');
    assert.equal(conv.model.messages.at(-1).id, `m-${allRows.length - 1}`);
    assert.ok(readCalls >= 3);
    conv.close();
  }

  // Negative V11: Stalled/looping cursor is rejected explicitly (never infinite loop)
  const loopTransport = {
    resolveCurrent: async () => CURRENT,
    read: async p => makeSnapshot(CURRENT.case_id, {
      conversation: [{case_id: CURRENT.case_id, message_id: 'm-loop', role: 'user', created_at: '2026-12-17T00:00:00Z', body_json: '{"message":"hola"}'}],
      pagination: {cursor: p.cursor || null, next_cursor: 'idx:1', has_more: true, page_size: 1}
    })
  };
  const loopConv = new Conversation({transport: loopTransport});
  await loopConv.open(null, {pageLimit: 1});
  assert.equal(await loopConv.loadMore({limit: 1}), false); // cursor idx:1 -> idx:1 detected immediately as loop!
  assert.equal(loopConv.diagnostic.code, 'invalid_cursor');
  loopConv.close();
});
