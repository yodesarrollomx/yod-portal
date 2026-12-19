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

// ============================================================================
// R2-03, R2-05, R2-06A (refresh), R2-06B (renewal under pressure 7/12/32 + real consumers)
// ============================================================================

test('R2-03 Portal: attempt_id propagates across OS bridge/transport to enqueue; real reload recovers automatically from server /fast/operations without manual state handoff', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // 1. Verify OS bridge & transport accept attempt_id on enqueue while rejecting arbitrary extra keys
  const bridgeSrc = fs.readFileSync(require.resolve('../os/despacho-conversation.js'), 'utf8');
  const transportSrc = fs.readFileSync(require.resolve('../os/despacho-transport.js'), 'utf8');
  const listeners = {}, posts = [], calls = [];
  const source = {postMessage: r => posts.push(r)};
  const root = {location: {origin: 'https://portal.invalid'}, addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener() {}, setTimeout, clearTimeout, console};
  root.globalThis = root;
  vm.runInNewContext(bridgeSrc, root);
  const bHandle = root.YodDespachoConversation.bind({
    isAuthorized: () => true, getIframeWindow: () => source, getEpoch: () => 1,
    getTransport: () => ({enqueue: async p => { calls.push(p); return {ok: true, state: 'queued'}; }}),
    timeout: 50
  });
  await listeners.message({
    origin: root.location.origin, source,
    data: {type: 'yod:case:request', version: 1, id: 'm1', method: 'enqueue', payload: {case_id: 'c1', expected_revision: 'r1', request_id: 'req-1', attempt_id: 'req-1:att-1', message: 'Hola'}}
  });
  await listeners.message({
    origin: root.location.origin, source,
    data: {type: 'yod:case:request', version: 1, id: 'm2', method: 'enqueue', payload: {case_id: 'c1', expected_revision: 'r1', request_id: 'req-1', attempt_id: 'req-1:att-1', extra: 'bad', message: 'Hola'}}
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].attempt_id, 'req-1:att-1');
  bHandle.dispose();

  const tCtx = vm.createContext({AbortController, setTimeout, clearTimeout});
  vm.runInContext(transportSrc, tCtx);
  const sentBodies = [];
  const tr = tCtx.YodDespachoTransport.create({
    endpoint: 'https://script.google.com/macros/s/SYNTHETIC/exec',
    getSession: () => ({ready: true, allowed: true, token: 'tok', epoch: 1}),
    fetch: async (_u, o) => { sentBodies.push(JSON.parse(o.body)); return {ok: true, text: async () => '{"ok":true}'}; }
  });
  await tr.enqueue({case_id: 'c1', expected_revision: 'r1', request_id: 'req-1', attempt_id: 'req-1:att-1', message: 'Hola'});
  assert.equal(sentBodies[0].payload.attempt_id, 'req-1:att-1');
  await assert.rejects(tr.enqueue({case_id: 'c1', expected_revision: 'r1', request_id: 'req-1', attempt_id: 'req-1:att-1', forged: 1, message: 'Hola'}), /invalid_payload/);

  // 2. Real Conversation reload WITHOUT passing any manual recovery object reconciles from server /fast/operations!
  const b = makeBackend();
  const serverOps = [
    {request_id: 'req-srv-done', state: 'outbox_enqueued', message: 'Pregunta antes de recargar', result: {request_id: 'req-srv-done', reply: 'Respuesta ya lista en servidor'}},
    {request_id: 'req-srv-inflight', state: 'in_progress', message: 'Operación en vuelo', result: null},
    {request_id: 'req-srv-cancelled', state: 'cancelled', message: 'Cancelada antes de recargar', result: null}
  ];
  const fast = {
    warm: async () => true,
    operations: async ({case_id}) => ({ok: true, case_id, operations: serverOps}),
    turn: async () => { throw Object.assign(Error('unavailable'), {code: 'unavailable', started: false}); }
  };
  const reloaded = new Conversation({transport: b, fast});
  assert.equal(await reloaded.open(), true);
  assert.equal(reloaded.fastTurns.some(t => t.request_id === 'req-srv-done' && t.reply === 'Respuesta ya lista en servidor'), true);
  assert.equal(reloaded.fastTurns.some(t => t.request_id === 'req-srv-inflight' && t.phase === 'thinking'), true);
  assert.equal(reloaded.canSend, false, 'in-progress server operation blocks duplicate send after real reload');
  assert.equal(reloaded.cancelledRequests.has('req-srv-cancelled'), true, 'cancelled tombstone restored after real reload');
  assert.equal(reloaded.reconcileLateResponse({request_id: 'req-srv-cancelled', reply: 'No resucitar'}), false);
  reloaded.close();

  // 3. Lost HTTP response after fast save -> fallback enqueue receives deduplicated completed receipt -> 0 duplicate job!
  const bDedup = makeBackend();
  bDedup.enqueue = async p => {
    bDedup.enq.push(structuredClone(p));
    return {ok: true, state: 'completed', deduplicated: true, origin: 'fast_lane', case_id: p.case_id, request_id: p.request_id, job_id: 'fast-existing-1', source_revision: p.expected_revision, reply: 'Respuesta deduplicada del servidor'};
  };
  const cDedup = new Conversation({
    transport: bDedup,
    fast: {warm: async () => true, turn: async () => { throw Object.assign(Error('unavailable'), {code: 'unavailable', started: false}); }},
    uuid: () => 'req-dedup-fast-slow'
  });
  await cDedup.open();
  assert.equal(await cDedup.send('Mensaje único'), true);
  assert.equal(bDedup.enq.length, 1);
  assert.equal(bDedup.enq[0].request_id, 'req-dedup-fast-slow');
  assert.ok(bDedup.enq[0].attempt_id && bDedup.enq[0].attempt_id.startsWith('req-dedup-fast-slow:att-'));
  assert.equal(cDedup.accepted, null, 'deduplicated completed turn does NOT enter processing/queued state');
  assert.equal(cDedup.fastTurns[0].reply, 'Respuesta deduplicada del servidor');
  cDedup.close();
});

test('R2-05 (V07/V08): stream cut after ACK binds notice to exact request_id; refresh() clears ONLY that request_id notice without erasing notices of other request_ids', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const b = makeBackend();
  let seq = 0;

  const fast = {
    warm: async () => true,
    turn: async () => {
      // Simulate stream cut AFTER server ACK (started=true) -> sets uncertainty notice bound to this request_id
      throw Object.assign(Error('model_failed'), {code: 'model_failed', started: true});
    }
  };

  const c = new Conversation({transport: b, fast, uuid: () => 'req-r205-' + (++seq)});
  await c.open();

  // Turn 1 fails after ACK -> notice bound to req-r205-1
  assert.equal(await c.send('Primera pregunta'), false);
  assert.match(c.fastNotice, /no se completó/i);
  assert.equal(c.fastNoticeRequestId, 'req-r205-1');

  // Turn 2 also fails after ACK -> second notice bound to req-r205-2
  assert.equal(await c.send('Segunda pregunta'), false);
  assert.equal(c.fastNoticesByRequest.size, 2);

  // Server finishes req-r205-1 and delivers it in refresh(): notice for req-r205-1 MUST clear,
  // while notice for STILL-FAILED req-r205-2 MUST stay intact!
  b.state.conversation.push(
    {case_id: CURRENT.case_id, message_id: 'u1', request_id: 'req-r205-1', role: 'user', created_at: b.state.state.updated_at, body_json: JSON.stringify({message: 'Primera pregunta', request_id: 'req-r205-1'})},
    {case_id: CURRENT.case_id, message_id: 'a1', request_id: 'req-r205-1', role: 'assistant', created_at: b.state.state.updated_at, body_json: JSON.stringify({reply: 'Respuesta real 1', request_id: 'req-r205-1'})}
  );
  await c.refresh();
  assert.equal(c.fastNoticesByRequest.has('req-r205-1'), false, 'req-r205-1 notice cleared automatically on refresh');
  assert.equal(c.fastNoticesByRequest.has('req-r205-2'), true, 'other request_id notice MUST NOT be erased');
  assert.ok(c.fastNotice.length > 0);

  // Now req-r205-2 also arrives via refresh() -> fastNotice clears completely to ''!
  b.state.conversation.push(
    {case_id: CURRENT.case_id, message_id: 'u2', request_id: 'req-r205-2', role: 'user', created_at: b.state.state.updated_at, body_json: JSON.stringify({message: 'Segunda pregunta', request_id: 'req-r205-2'})},
    {case_id: CURRENT.case_id, message_id: 'a2', request_id: 'req-r205-2', role: 'assistant', created_at: b.state.state.updated_at, body_json: JSON.stringify({reply: 'Respuesta real 2', request_id: 'req-r205-2'})}
  );
  await c.refresh();
  assert.equal(c.fastNoticesByRequest.size, 0);
  assert.equal(c.fastNotice, '', 'R2-05: no stuck uncertainty notice after valid response arrives on refresh');
  c.close();
});

test('R2-06A Portal: Conversation.refresh() automatically recovers via pagination on response_limit without falling to unavailable', async () => {
  const {Conversation, paginateHistory} = await import('../despacho3d/conversation.mjs');
  const rows = Array.from({length: 150}, (_, i) => ({
    case_id: CURRENT.case_id,
    message_id: 'm-' + i,
    request_id: 'req-' + i,
    role: i % 2 ? 'assistant' : 'user',
    created_at: '2026-12-17T00:00:00Z',
    body_json: JSON.stringify(i % 2 ? {reply: `[${i}] ` + 'R'.repeat(3900)} : {message: `[${i}] ` + 'R'.repeat(3900)})
  }));
  let bigNow = false;
  const transport = {
    resolveCurrent: async () => CURRENT,
    read: async p => {
      if (!bigNow) return makeSnapshot(CURRENT.case_id, {conversation: rows.slice(0, 2)});
      if (!p.limit && !p.cursor) throw Error('response_limit');
      const page = paginateHistory(rows, {cursor: p.cursor || null, limit: p.limit || 50, maxBytes: 256 * 1024});
      return makeSnapshot(CURRENT.case_id, {conversation: page.items, pagination: page.pagination});
    }
  };
  const conv = new Conversation({transport});
  assert.equal(await conv.open(), true);
  assert.equal(conv.status, 'ready');
  assert.equal(conv.model.messages.length, 2);

  // History grows beyond unpaginated response_limit BEFORE refresh()!
  bigNow = true;
  assert.equal(await conv.refresh(), true, 'refresh() MUST recover via pagination instead of failing unavailable');
  assert.equal(conv.status, 'ready');
  assert.equal(conv.hasMoreHistory, true);
  assert.equal(await conv.loadAllPages({limit: 100}), true);
  assert.equal(conv.model.messages.length, rows.length);
  conv.close();
});

test('R2-06B (V10): renewing expired active sessions under pressure for 7, 12 and 32 cases evicts ZERO active sessions; real Voice & Conversation consumers pin and release cleanly', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');

  // 1. Stress test renewal under saturation for 7, 12, and 32 active sessions!
  for (const count of [7, 12, 32]) {
    let clock = 1000;
    const mint = async p => ({ok: true, case_id: p.case_id, token: TOKEN, endpoint: ENDPOINT, expires_at: clock + 200000});
    const pool = createFastSessionPool({now: () => clock, maxCases: count});
    const leases = [];
    for (let i = 1; i <= count; i++) {
      leases.push(await pool.acquire(`case-${i}`, mint));
    }
    assert.equal(pool.stats().active, count);
    assert.equal(pool.stats().evictions, 0);

    // Advance clock past renewal margin -> ALL `count` active sessions expire and renew under pressure!
    clock += 150000;
    for (let i = 1; i <= count; i++) {
      const renewed = await pool.ensure(`case-${i}`, mint);
      assert.equal(renewed.case_id, `case-${i}`);
      assert.equal(renewed.expires_at, clock + 200000);
    }
    // Under saturation pressure, extra intruder MUST get session_pool_saturated and 0 active sessions evicted!
    await assert.rejects(pool.ensure('intruder-extra', mint), /session_pool_saturated/);
    assert.equal(pool.stats().size, count, `all ${count} renewed active sessions preserved`);
    assert.equal(pool.stats().active, count, `pin count survived renewal for all ${count} cases`);
    assert.equal(pool.stats().evictions, 0, `0 active sessions evicted for ${count}`);
    for (let i = 1; i <= count; i++) assert.equal(pool.has(`case-${i}`), true);

    // Stale release token cannot release a newer pin on the same case
    const extraPinRelease = pool.pin('case-1');
    leases[0].release();
    leases[0].release(); // idempotent duplicate release
    assert.equal(pool.stats().active, count, 'case-1 still pinned by newer token despite duplicate old release');
    extraPinRelease();
    leases.slice(1).forEach(l => l.release());
    assert.equal(pool.stats().active, 0);
    pool.forget();
  }

  // 2. Real consumers: Conversation & createLiveVoice pin on open/start, survive renewal under pressure, and release on close/stop!
  let clock = 1000;
  const pool = createFastSessionPool({now: () => clock, maxCases: 2});
  const mint = async p => ({ok: true, case_id: p.case_id, token: TOKEN, endpoint: ENDPOINT, expires_at: clock + 200000});
  const b1 = makeBackend('office-case-1');
  const conv = new Conversation({transport: b1, sessions: pool});
  assert.equal(await conv.open(), true);
  await pool.ensure('office-case-1', mint);

  class MiniPeer {
    constructor() { this.iceGatheringState = 'complete'; this.connectionState = 'connected'; this.localDescription = {sdp: 'v=0\r\n'}; }
    addTrack() {} addTransceiver() {}
    createDataChannel() { return {readyState: 'open', send() {}, close() {}}; }
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\n'}; }
    async setLocalDescription(d) { this.localDescription = d; }
    async setRemoteDescription() {}
    close() {}
  }
  const voice = createLiveVoice({
    sessions: pool,
    mint: p => pool.ensure(p.case_id, mint, {priority: true}),
    fetchImpl: async url => {
      if (url.endsWith('/voice/session')) return {ok: true, status: 200, json: async () => ({ok: true, mode: 'basic', session: {id: 'vs-pin-1'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}})};
      if (url.endsWith('/voice/close')) return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true})};
      return {ok: true, status: 200, json: async () => ({ok: true, available: true, active: true, started: true, context_ready: true, expires_at: clock + 200000, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
    },
    Peer: MiniPeer,
    media: {getUserMedia: async () => ({getTracks: () => [{enabled: true, stop() {}}], getAudioTracks: () => [{enabled: true, stop() {}}]})},
    audio: {srcObject: null, play: async () => {}, pause() {}},
    closeTimeout: 50,
    now: () => clock,
    schedule: () => 1,
    cancel: () => {}
  });
  try {
    assert.equal(await voice.start('voice-case-2'), true);
    assert.equal(pool.stats().active, 2, 'both Conversation and LiveVoice hold active pins');
    // Renew both under saturation -> intruder rejected, 0 active sessions evicted!
    clock += 150000;
    await pool.ensure('office-case-1', mint);
    await pool.ensure('voice-case-2', mint);
    await assert.rejects(pool.ensure('case-3-intruder', mint), /session_pool_saturated/);
    assert.equal(pool.stats().evictions, 0);
    // Negative: invalidating one credential (401 -> forget(id)) must NOT drop the consumer's active reservation.
    pool.forget('voice-case-2');
    assert.equal(pool.stats().pins, 2, 'credential invalidation keeps the Voice pin token');
    await pool.ensure('voice-case-2', mint);
    await assert.rejects(pool.ensure('case-3-intruder', mint), /session_pool_saturated/);
    assert.equal(pool.stats().evictions, 0);
  } finally {
    await voice.stop();
    conv.close();
  }
  // After both consumers close/stop, pins are released -> case-3-intruder can evict an inactive slot cleanly!
  assert.equal(pool.stats().active, 0);
  const third = await pool.ensure('case-3-intruder', mint);
  assert.equal(third.case_id, 'case-3-intruder');
  assert.equal(pool.stats().evictions, 1);
  pool.forget();
});

// ============================================================================
// M17-03 R3 · Bloqueantes R3-03 y R3-04 (pruebas O2-05 y O2-06)
// ============================================================================

test('O2-05 (R3-03): slow-only reload while unconfirmed (before appearing in read) reuses exact request_id via default sessionStorage with incremented attempt_id -> 1 job; two legitimate identical messages still create 2 distinct jobs', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // Install standard Web Storage mock on globalThis.sessionStorage (simulating real browser tab reload, 0 manual handoff!)
  const backing = new Map();
  const prevSessionStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: k => (backing.has(k) ? backing.get(k) : null),
      setItem: (k, v) => { backing.set(String(k), String(v)); },
      removeItem: k => { backing.delete(String(k)); }
    }
  });

  try {
    const caseId = 'caso-o2-05-slow';
    const state = makeSnapshot(caseId);
    const receipts = new Map();
    const enqueueCalls = [];
    const delayedAcceptQueue = [];
    let delayFirst = true;

    function commitToPortero(p) {
      if (receipts.has(p.request_id)) {
        const existing = receipts.get(p.request_id);
        existing.attempt_ids.push(p.attempt_id);
        return {...existing, deduplicated: true};
      }
      const ack = {
        ok: true,
        state: 'queued',
        case_id: p.case_id,
        request_id: p.request_id,
        job_id: 'job-slow-' + (receipts.size + 1),
        source_revision: p.expected_revision,
        attempt_ids: [p.attempt_id]
      };
      receipts.set(p.request_id, ack);
      state.jobs.push({case_id: p.case_id, job_id: ack.job_id, enqueue_request_id: p.request_id, status: 'queued'});
      state.conversation.push({
        case_id: p.case_id,
        message_id: 'msg-u-' + state.conversation.length,
        job_id: ack.job_id,
        request_id: p.request_id,
        role: 'user',
        created_at: state.state.updated_at,
        body_json: JSON.stringify({message: p.message, request_id: p.request_id})
      });
      return ack;
    }

    // Slow-only transport (NO mintFastSession, fast: null, NO /fast/operations!) with authenticated actor_id
    const actorA = 'direccion@aurumarquitectos.com';
    const transport = {
      resolveCurrent: async () => ({...CURRENT, case_id: caseId, actor_id: actorA}),
      read: async () => structuredClone(state),
      enqueue: async p => {
        enqueueCalls.push(structuredClone(p));
        if (delayFirst) {
          delayFirst = false;
          // Delayed acceptance: request is still in flight to Portero, NOT yet visible in read(), and client times out!
          delayedAcceptQueue.push(() => commitToPortero(structuredClone(p)));
          throw Error('timeout');
        }
        return commitToPortero(structuredClone(p));
      }
    };

    let seq = 0;
    const conv1 = new Conversation({transport, fast: null, uuid: () => 'r09-id-' + (++seq)});
    assert.equal(await conv1.open(), true);
    assert.equal(conv1.fastClient(), null, 'strictly slow-only mode');
    assert.equal(await conv1.send('Autoriza la orden de compra #42'), false);
    assert.equal(conv1.status, 'unconfirmed');
    assert.equal(conv1.pending.request_id, 'r09-id-1');
    assert.equal(state.jobs.length, 0, 'not yet visible in read() before reload');

    // Verify minimal opaque v2 receipt in sessionStorage: ZERO plaintext message, ZERO actor email/secrets/tokens/history
    const storedRaw = backing.get('yod:despacho:pending:v1:' + caseId);
    assert.ok(storedRaw, 'minimal opaque unconfirmed receipt stored in sessionStorage');
    const stored = JSON.parse(storedRaw);
    assert.equal(stored.version, 2);
    assert.equal(stored.operation, 'enqueue');
    assert.equal(stored.request_id, 'r09-id-1');
    assert.equal(stored.case_id, caseId);
    assert.equal(stored.attempt_count, 1);
    assert.match(stored.actor_key, /^[a-f0-9]{64}$/);
    assert.match(stored.payload_hash, /^[a-f0-9]{64}$/);
    assert.equal(Object.prototype.hasOwnProperty.call(stored, 'message'), false, 'R4-03: ZERO plaintext message in sessionStorage');
    assert.equal(storedRaw.includes('Autoriza la orden'), false, 'R4-03: message text absent from sessionStorage');
    assert.equal(storedRaw.includes(actorA), false, 'R4-03: actor email hashed, not plaintext');
    assert.equal(storedRaw.includes('Bearer'), false);
    assert.equal(storedRaw.includes('endpoint'), false);

    // REAL BROWSER RELOAD (same authenticated actor A): brand-new Conversation WITHOUT any manual recovery handoff!
    conv1.close();
    const conv2 = new Conversation({transport, fast: null, uuid: () => 'r09-id-' + (++seq)});
    assert.equal(await conv2.open(), true);
    assert.equal(conv2.status, 'unconfirmed', 'reloaded Conversation restores unconfirmed status before read() shows job');
    assert.equal(conv2.pending?.request_id, 'r09-id-1', 'exact original request_id restored automatically');
    assert.equal(conv2.pending?.message, null, 'no plaintext message leaked from sessionStorage');
    assert.equal(conv2.canSend, true, 'explicit retry is allowed');
    // Calling retryPending() without draft text after reload returns false (never pulls plaintext from storage)
    assert.equal(await conv2.retryPending(), false);
    // Sending an unrelated draft text while opaque r09-id-1 is unconfirmed refuses to reuse r09-id-1 for wrong payload
    assert.equal(await conv2.send('Mensaje totalmente diferente'), false);
    assert.equal(enqueueCalls.length, 1);

    // Explicit retry with matching draft -> MUST reuse r09-id-1 with incremented attempt_id (NEVER r09-id-2)!
    assert.equal(await conv2.send('Autoriza la orden de compra #42'), true);
    assert.equal(seq, 1, 'r09-id-2 was NEVER minted on retry after reload');
    assert.equal(enqueueCalls.length, 2);
    assert.equal(enqueueCalls[0].request_id, 'r09-id-1');
    assert.equal(enqueueCalls[1].request_id, 'r09-id-1');
    assert.equal(enqueueCalls[0].attempt_id, 'r09-id-1:att-1');
    assert.equal(enqueueCalls[1].attempt_id, 'r09-id-1:att-2');

    // Now the original delayed acceptance finally arrives at Portero!
    for (const deliver of delayedAcceptQueue) deliver();
    assert.equal(state.jobs.length, 1, 'EXACTLY 1 job in Portero after reload retry + late original acceptance');
    assert.equal(state.jobs[0].enqueue_request_id, 'r09-id-1');
    assert.equal(backing.has('yod:despacho:pending:v1:' + caseId), false, 'receipt cleared immediately upon confirmation');

    // Complete job #1 so case is ready again
    state.jobs[0].status = 'completed';
    state.conversation.push({
      case_id: caseId, message_id: 'msg-a-1', job_id: state.jobs[0].job_id, request_id: 'r09-id-1',
      role: 'assistant', created_at: state.state.updated_at, body_json: JSON.stringify({reply: 'Orden #42 autorizada.', request_id: 'r09-id-1'})
    });
    assert.equal(await conv2.refresh(), true);
    assert.equal(conv2.status, 'ready');

    // Negative check: TWO legitimate identical-text messages (second after first completes) MUST create 2 distinct request_ids & 2 jobs!
    assert.equal(await conv2.send('Autoriza la orden de compra #42'), true);
    assert.equal(seq, 2, 'new legitimate identical-text message mints fresh request_id');
    assert.equal(enqueueCalls[2].request_id, 'r09-id-2');
    assert.equal(state.jobs.length, 2, '2 legitimate identical-text turns create 2 distinct jobs');
    assert.deepEqual(state.jobs.map(j => j.enqueue_request_id), ['r09-id-1', 'r09-id-2']);
    conv2.close();
  } finally {
    if (prevSessionStorage) Object.defineProperty(globalThis, 'sessionStorage', prevSessionStorage);
    else delete globalThis.sessionStorage;
  }
});

test('O2-06 (R3-04) Portal: correlated 1,001 jobs (~8.4 MB) and 1,320 jobs (~11 MB) pass open(), refresh(), reload and loadAllPages() with 0 losses, 0 duplicates, status ready and exact processing', async () => {
  const {Conversation, paginateHistory} = await import('../despacho3d/conversation.mjs');

  for (const jobCount of [1001, 1320]) {
    const caseId = 'caso-o2-06-' + jobCount;
    const payload = 'P'.repeat(3900);
    const allMessages = [];
    const allJobs = [];
    const allEvents = [];
    for (let i = 0; i < jobCount; i++) {
      const jobId = `job-${i}`;
      const reqId = `req-${i}`;
      allJobs.push({case_id: caseId, job_id: jobId, enqueue_request_id: reqId, status: 'completed'});
      allMessages.push(
        {case_id: caseId, message_id: `u-${i}`, job_id: jobId, request_id: reqId, role: 'user', created_at: '2026-12-18T00:00:00Z', body_json: JSON.stringify({message: `[u-${i}] ${payload}`, request_id: reqId})},
        {case_id: caseId, message_id: `a-${i}`, job_id: jobId, request_id: reqId, role: 'assistant', created_at: '2026-12-18T00:00:00Z', body_json: JSON.stringify({reply: `[a-${i}] ${payload}`, request_id: reqId})}
      );
      allEvents.push({case_id: caseId, event_id: `ev-${i}`, job_id: jobId, request_id: reqId, kind: 'completed', created_at: '2026-12-18T00:00:00Z'});
    }
    const jobsById = new Map(allJobs.map(j => [j.job_id, j]));
    const eventsByJobId = new Map(allEvents.map(e => [e.job_id, e]));

    const transport = {
      resolveCurrent: async () => ({...CURRENT, case_id: caseId}),
      read: async p => {
        if (!p.limit && !p.cursor) return {ok: false, error: 'response_limit'};
        const page = paginateHistory(allMessages, {cursor: p.cursor || null, limit: p.limit || 50, maxBytes: 256 * 1024});
        const pageJobs = [];
        const seenJ = new Set();
        const pageEvents = [];
        for (const m of page.items) {
          const j = jobsById.get(m.job_id);
          if (j && !seenJ.has(j.job_id)) {
            seenJ.add(j.job_id);
            pageJobs.push(j);
            const ev = eventsByJobId.get(j.job_id);
            if (ev) pageEvents.push(ev);
          }
        }
        const activeJobs = allJobs.filter(j => ['queued', 'running', 'claimed'].includes(j.status));
        for (const aj of activeJobs) { if (!seenJ.has(aj.job_id)) { seenJ.add(aj.job_id); pageJobs.push(aj); } }
        return makeSnapshot(caseId, {
          conversation: page.items,
          jobs: pageJobs,
          events: pageEvents,
          pagination: {...page.pagination, total_jobs: allJobs.length, total_events: allEvents.length, active_jobs_count: activeJobs.length, processing: activeJobs.length > 0}
        });
      }
    };

    // 1. open() + full traversal
    const conv = new Conversation({transport});
    assert.equal(await conv.open(), true, `open() recovers ${jobCount} jobs without invalid_snapshot`);
    assert.equal(conv.status, 'ready');
    assert.equal(conv.model.processing, false);
    assert.equal(await conv.loadAllPages({limit: 100}), true);
    assert.equal(conv.model.jobs.length, jobCount, `exact ${jobCount} jobs assembled`);
    assert.equal(conv.model.messages.length, jobCount * 2, `exact ${jobCount * 2} messages assembled`);
    assert.equal(conv.model.events.length, jobCount, `exact ${jobCount} events assembled`);
    assert.equal(new Set(conv.model.jobs.map(j => j.id)).size, jobCount, '0 duplicate jobs');
    assert.equal(new Set(conv.model.messages.map(m => m.id)).size, jobCount * 2, '0 duplicate messages');
    assert.equal(new Set(conv.model.events.map(e => e.id)).size, jobCount, '0 duplicate events');
    assert.equal(conv.model.messages.at(-1).request_id, `req-${jobCount - 1}`);

    // 2. refresh() + full traversal (with an active job appearing -> exact processing === true!)
    allJobs[jobCount - 1].status = 'running';
    assert.equal(await conv.refresh(), true, `refresh() works at ${jobCount} jobs`);
    assert.equal(conv.status, 'processing');
    assert.equal(conv.model.processing, true);
    assert.equal(await conv.loadAllPages({limit: 100}), true);
    assert.equal(conv.model.jobs.length, jobCount);
    assert.equal(conv.model.processing, true);
    conv.close();

    // 3. Reload (new Conversation().open()) after job finishes -> status === 'ready', 0 losses, 0 duplicates
    allJobs[jobCount - 1].status = 'completed';
    const reloaded = new Conversation({transport});
    assert.equal(await reloaded.open(), true);
    assert.equal(reloaded.status, 'ready');
    assert.equal(await reloaded.loadAllPages({limit: 100}), true);
    assert.equal(reloaded.model.jobs.length, jobCount);
    assert.equal(reloaded.model.messages.length, jobCount * 2);
    assert.equal(reloaded.model.events.length, jobCount);
    assert.equal(reloaded.model.processing, false);
    reloaded.close();
  }
});

// ============================================================================
// M17-03 R4 · Cierre de R4-02, R4-03 y R4-04 en Portal 3D
// ============================================================================

test('R4-02 Portal: Conversation.cancel() distinguishes requested/confirmed/rejected/uncertain; 409 already_committed returns false, keeps turn alive and never leaves a cancelled notice after refresh()', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const {FastLaneError} = await import('../despacho3d/fast-lane.mjs');
  const b = makeBackend('caso-r4-02');

  // 1. Rejected (409 already_committed): cancel() MUST return false, NOT mark cancelledRequests, NOT abort turn, and refresh() shows real reply with 0 cancelled notice!
  let resolveTurn1 = null;
  let serverOps = [];
  const fastRejected = {
    warm: async () => true,
    operations: async ({case_id}) => ({ok: true, case_id, operations: serverOps}),
    cancel: async () => { throw new FastLaneError('already_committed'); },
    turn: async ({request_id, signal}) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new FastLaneError('cancelled')));
      resolveTurn1 = () => resolve({final: {request_id, reply: 'Respuesta realmente persistida en Cloud.', model: 'gpt-6-luna'}, saved: true});
    })
  };
  const c1 = new Conversation({transport: b, fast: fastRejected, uuid: () => 'req-r4-02-rej'});
  assert.equal(await c1.open(), true);
  const flight1 = c1.send('Compromiso en vuelo');
  await new Promise(r => setImmediate(r));
  const cancelRes1 = await c1.cancel('req-r4-02-rej');
  assert.equal(cancelRes1, false, 'R4-02: 409 already_committed MUST return false');
  assert.equal(c1.lastCancelOutcome?.state, 'rejected');
  assert.equal(c1.cancelStates.get('req-r4-02-rej'), 'rejected');
  assert.equal(c1.cancelledRequests.has('req-r4-02-rej'), false, 'MUST NOT mark locally cancelled');
  assert.equal(c1.fastNotice.includes('cancelada'), false, 'MUST NOT show cancelled notice');

  // Turn completes normally (was NOT aborted!) and persists to Sheets -> refresh() shows reply cleanly!
  resolveTurn1();
  assert.equal(await flight1, true);
  b.state.conversation.push(
    {case_id: 'caso-r4-02', message_id: 'u1', request_id: 'req-r4-02-rej', role: 'user', created_at: b.state.state.updated_at, body_json: JSON.stringify({message: 'Compromiso en vuelo', request_id: 'req-r4-02-rej'})},
    {case_id: 'caso-r4-02', message_id: 'a1', request_id: 'req-r4-02-rej', role: 'assistant', created_at: b.state.state.updated_at, body_json: JSON.stringify({reply: 'Respuesta realmente persistida en Cloud.', request_id: 'req-r4-02-rej'})}
  );
  serverOps = [{request_id: 'req-r4-02-rej', state: 'confirmed', message: 'Compromiso en vuelo', result: {request_id: 'req-r4-02-rej', reply: 'Respuesta realmente persistida en Cloud.'}}];
  assert.equal(await c1.refresh(), true);
  assert.equal(c1.model.messages.some(m => m.request_id === 'req-r4-02-rej' && m.role === 'assistant'), true);
  assert.equal(c1.fastNotice, '', 'no false cancelled notice after refresh()');
  c1.close();

  // 2. Uncertain (network/5xx failure during cancel): returns false, NOT marked cancelled, honest uncertainty notice reconciled on refresh()!
  const b2 = makeBackend('caso-r4-02-unc');
  let ops2 = [];
  const fastUncertain = {
    warm: async () => true,
    operations: async ({case_id}) => ({ok: true, case_id, operations: ops2}),
    cancel: async () => { throw new FastLaneError('unavailable'); },
    turn: async () => new Promise(() => {})
  };
  const c2 = new Conversation({transport: b2, fast: fastUncertain, uuid: () => 'req-r4-02-unc'});
  await c2.open();
  void c2.send('Cancelación incierta');
  await new Promise(r => setImmediate(r));
  assert.equal(await c2.cancel('req-r4-02-unc'), false, 'network failure during cancel MUST return false');
  assert.equal(c2.lastCancelOutcome?.state, 'uncertain');
  assert.equal(c2.cancelledRequests.has('req-r4-02-unc'), false);
  assert.match(c2.fastNotice, /No se pudo confirmar la cancelación/i);
  // On refresh(), server reports the turn actually persisted -> uncertainty clears and real answer displays!
  c2.busy = false;
  b2.state.conversation.push(
    {case_id: 'caso-r4-02-unc', message_id: 'u2', request_id: 'req-r4-02-unc', role: 'user', created_at: b2.state.state.updated_at, body_json: JSON.stringify({message: 'Cancelación incierta', request_id: 'req-r4-02-unc'})},
    {case_id: 'caso-r4-02-unc', message_id: 'a2', request_id: 'req-r4-02-unc', role: 'assistant', created_at: b2.state.state.updated_at, body_json: JSON.stringify({reply: 'Sí se guardó.', request_id: 'req-r4-02-unc'})}
  );
  ops2 = [{request_id: 'req-r4-02-unc', state: 'confirmed', message: 'Cancelación incierta', result: {request_id: 'req-r4-02-unc', reply: 'Sí se guardó.'}}];
  assert.equal(await c2.refresh(), true);
  assert.equal(c2.fastNotice, '', 'uncertainty notice cleared once refresh confirms real server state');
  c2.close();

  // 3. Confirmed (positive control): Cloud returns {ok:true, state:'cancelled'} -> returns true, marks cancelled!
  const b3 = makeBackend('caso-r4-02-ok');
  const fastConfirmed = {
    warm: async () => true,
    cancel: async () => ({ok: true, state: 'cancelled'}),
    turn: async ({signal}) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(new FastLaneError('cancelled'))); })
  };
  const c3 = new Conversation({transport: b3, fast: fastConfirmed, uuid: () => 'req-r4-02-ok'});
  await c3.open();
  const flight3 = c3.send('Sí cancelable');
  await new Promise(r => setImmediate(r));
  assert.equal(await c3.cancel('req-r4-02-ok'), true);
  assert.equal(c3.lastCancelOutcome?.state, 'confirmed');
  assert.equal(c3.cancelledRequests.has('req-r4-02-ok'), true);
  assert.equal(await flight3, false);
  c3.close();
});

test('R4-03 Portal: actor-bound opaque recovery receipt isolates Actor A vs Actor B in the same tab/case, fails closed without actor identity, and stores ZERO plaintext message in sessionStorage', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');
  const backing = new Map();
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: k => (backing.has(k) ? backing.get(k) : null),
      setItem: (k, v) => { backing.set(String(k), String(v)); },
      removeItem: k => { backing.delete(String(k)); }
    }
  });

  try {
    const caseId = 'caso-r4-03-iso';
    let currentActor = 'actor-a@aurumarquitectos.com';
    const state = makeSnapshot(caseId);
    const enqCalls = [];
    let failOnce = true;

    const transport = {
      resolveCurrent: async () => ({...CURRENT, case_id: caseId, ...(currentActor ? {actor_id: currentActor} : {})}),
      read: async () => structuredClone(state),
      enqueue: async p => {
        enqCalls.push({actor: currentActor, payload: structuredClone(p)});
        if (failOnce) { failOnce = false; throw Error('timeout'); }
        const ack = {ok: true, state: 'queued', case_id: p.case_id, request_id: p.request_id, job_id: 'job-' + enqCalls.length, source_revision: p.expected_revision};
        state.jobs.push({case_id: p.case_id, job_id: ack.job_id, enqueue_request_id: p.request_id, status: 'queued'});
        state.conversation.push({case_id: p.case_id, message_id: 'u-' + enqCalls.length, job_id: ack.job_id, request_id: p.request_id, role: 'user', created_at: state.state.updated_at, body_json: JSON.stringify({message: p.message, request_id: p.request_id})});
        return ack;
      }
    };

    // 1. Actor A sends and hits unconfirmed -> opaque receipt saved bound to Actor A (NO plaintext!)
    const convA = new Conversation({transport, fast: null, uuid: () => 'actor-a-req-1'});
    assert.equal(await convA.open(), true);
    assert.equal(await convA.send('Información confidencial de Actor A'), false);
    assert.equal(convA.status, 'unconfirmed');
    const rawA = backing.get('yod:despacho:pending:v1:' + caseId);
    assert.ok(rawA);
    assert.equal(rawA.includes('confidencial'), false, 'zero plaintext message in sessionStorage');
    assert.equal(rawA.includes('actor-a@'), false, 'zero plaintext actor email in sessionStorage');
    convA.close();

    // 2. Actor B opens the SAME case_id in the SAME tab -> MUST NOT inherit Actor A pending or text!
    currentActor = 'actor-b@aurumarquitectos.com';
    const convB = new Conversation({transport, fast: null, uuid: () => 'actor-b-req-1'});
    assert.equal(await convB.open(), true);
    assert.equal(convB.pending, null, 'Actor B MUST NOT see Actor A pending operation');
    assert.equal(convB.status, 'ready');
    assert.equal(await convB.retryPending(), false, 'Actor B retryPending() MUST return false');
    assert.equal(await convB.retryPending('Información confidencial de Actor A'), false, 'Actor B cannot replay Actor A request');
    assert.equal(backing.has('yod:despacho:pending:v1:' + caseId), false, 'Actor A receipt invalidated on actor switch');
    assert.equal(enqCalls.length, 1, '0 requests of Actor A resent by Actor B');

    // Actor B sends their own message -> mints Actor B own request_id!
    assert.equal(await convB.send('Mensaje propio de Actor B'), true);
    assert.equal(enqCalls.length, 2);
    assert.equal(enqCalls[1].payload.request_id, 'actor-b-req-1');
    convB.close();

    // 3. Unverified/missing actor identity fails closed (never persists or restores receipts)
    state.jobs = [];
    state.conversation = [];
    failOnce = true;
    currentActor = null;
    const convAnon = new Conversation({transport, fast: null, uuid: () => 'anon-req-1'});
    assert.equal(await convAnon.open(), true);
    assert.equal(await convAnon.send('Sin actor verificado'), false);
    assert.equal(backing.has('yod:despacho:pending:v1:' + caseId), false, 'no unattributed receipt written without actor identity');
    convAnon.close();
  } finally {
    if (prevStorage) Object.defineProperty(globalThis, 'sessionStorage', prevStorage);
    else delete globalThis.sessionStorage;
  }
});

test('R4-04 Portal: single job with 1,001 & 1,320 correlated events recovers 100% across pages; truncated server hiding 1 event with has_more=false is REJECTED with incomplete_history', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // 1. Positive control: 1 single job with 1,320 correlated events streamed across 2 pages -> exact 1,320 recovered!
  const caseId = 'caso-r4-04-portal';
  const allEvents = Array.from({length: 1320}, (_, i) => ({
    case_id: caseId, event_id: `ev-${i}`, job_id: 'job-0', request_id: 'req-0', kind: `paso_${i}`, created_at: '2026-12-18T00:00:00Z'
  }));
  const multiPageTransport = {
    resolveCurrent: async () => ({...CURRENT, case_id: caseId}),
    read: async p => {
      if (!p.limit && !p.cursor) return {ok: false, error: 'response_limit'};
      const startEvt = p.cursor === 'p:2:1:800' ? 800 : 0;
      const sliceEv = allEvents.slice(startEvt, startEvt + 800);
      const nextEvt = startEvt + sliceEv.length;
      const hasMore = nextEvt < allEvents.length;
      return makeSnapshot(caseId, {
        conversation: startEvt === 0 ? [
          {case_id: caseId, message_id: 'u-0', job_id: 'job-0', request_id: 'req-0', role: 'user', created_at: '2026-12-18T00:00:00Z', body_json: JSON.stringify({message: 'Inicio', request_id: 'req-0'})},
          {case_id: caseId, message_id: 'a-0', job_id: 'job-0', request_id: 'req-0', role: 'assistant', created_at: '2026-12-18T00:00:00Z', body_json: JSON.stringify({reply: 'Listo', request_id: 'req-0'})}
        ] : [],
        jobs: [{case_id: caseId, job_id: 'job-0', enqueue_request_id: 'req-0', status: 'completed'}],
        events: sliceEv,
        pagination: {cursor: p.cursor || null, next_cursor: hasMore ? `p:2:1:${nextEvt}` : null, has_more: hasMore, page_size: startEvt === 0 ? 2 : 0, total_count: 2, total_jobs: 1, total_events: 1320, active_jobs_count: 0, processing: false}
      });
    }
  };
  const convOk = new Conversation({transport: multiPageTransport});
  assert.equal(await convOk.open(), true);
  assert.equal(await convOk.loadAllPages({limit: 50}), true);
  assert.equal(convOk.model.events.length, 1320, 'exact 1,320 correlated events recovered');
  assert.equal(new Set(convOk.model.events.map(e => e.id)).size, 1320, '0 duplicate events');
  convOk.close();

  // 2. Negative: server silently drops 1 event (returns 1,000 events with total_events=1,001 & has_more=false) ->
  //    loadAllPages() MUST REJECT with incomplete_history (NEVER declare silent success)!
  const truncatedTransport = {
    resolveCurrent: async () => ({...CURRENT, case_id: caseId}),
    read: async p => {
      if (!p.limit && !p.cursor) return {ok: false, error: 'response_limit'};
      if (!p.cursor) {
        return makeSnapshot(caseId, {
          conversation: [{case_id: caseId, message_id: 'u-0', job_id: 'job-0', request_id: 'req-0', role: 'user', created_at: '2026-12-18T00:00:00Z', body_json: JSON.stringify({message: 'Inicio', request_id: 'req-0'})}],
          jobs: [{case_id: caseId, job_id: 'job-0', enqueue_request_id: 'req-0', status: 'completed'}],
          events: allEvents.slice(0, 500),
          pagination: {cursor: null, next_cursor: 'p:1:1:500', has_more: true, page_size: 1, total_count: 1, total_jobs: 1, total_events: 1001, active_jobs_count: 0, processing: false}
        });
      }
      // Second page lies with has_more=false after delivering only 500 more (total 1,000 != 1,001!)
      return makeSnapshot(caseId, {
        conversation: [],
        jobs: [{case_id: caseId, job_id: 'job-0', enqueue_request_id: 'req-0', status: 'completed'}],
        events: allEvents.slice(500, 1000),
        pagination: {cursor: 'p:1:1:500', next_cursor: null, has_more: false, page_size: 0, total_count: 1, total_jobs: 1, total_events: 1001, active_jobs_count: 0, processing: false}
      });
    }
  };
  const convBad = new Conversation({transport: truncatedTransport});
  assert.equal(await convBad.open(), true);
  assert.equal(await convBad.loadAllPages({limit: 50}), false, 'truncated server MUST NOT declare silent success');
  assert.equal(convBad.diagnostic?.code, 'incomplete_history');
  convBad.close();
});

// ============================================================================
// R5-02 · No false cancellation in slow-only or fast->slow fallback modes
// ============================================================================

test('R5-02 Portal: slow-only lost-ACK and fast->slow fallback with Cloud 200 fast_lane_only NEVER confirm cancel locally; refresh() shows live queued job with 0 cancelled notice; positive controls pass', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // 1. Slow-only (fast: null), Portero saves queued job then ACK is lost -> cancel() MUST return false & 0 cancelled notice!
  const case1 = 'caso-r5-02-slow';
  const jobs1 = [];
  const msgs1 = [];
  const slowTransport = {
    resolveCurrent: async () => ({...CURRENT, case_id: case1, actor_id: 'alejandro@yod.test'}),
    read: async () => makeSnapshot(case1, {conversation: msgs1, jobs: jobs1}),
    enqueue: async p => {
      jobs1.push({case_id: case1, job_id: 'job-slow-1', enqueue_request_id: p.request_id, status: 'queued'});
      msgs1.push({case_id: case1, message_id: 'u-slow-1', job_id: 'job-slow-1', request_id: p.request_id, role: 'user', created_at: '2026-12-18T14:00:00Z', body_json: JSON.stringify({message: p.message, request_id: p.request_id})});
      throw Error('timeout'); // lost ACK after Portero persisted the queued job!
    }
  };
  const cSlow = new Conversation({transport: slowTransport, fast: null, uuid: () => 'req-r5-slow-1', recoveryStore: false});
  assert.equal(await cSlow.open(), true);
  assert.equal(await cSlow.send('Encargo en carril lento'), false);
  assert.equal(cSlow.status, 'unconfirmed');
  assert.equal(cSlow.pending?.request_id, 'req-r5-slow-1');

  const slowCancel = await cSlow.cancel('req-r5-slow-1');
  assert.equal(slowCancel, false, 'slow-only cancel without Portero authority MUST return false');
  assert.equal(cSlow.cancelStates.get('req-r5-slow-1'), 'uncertain');
  assert.equal(cSlow.cancelledRequests.has('req-r5-slow-1'), false, 'MUST NOT add to cancelledRequests');
  assert.ok(!cSlow.fastNotice.includes('La acción fue cancelada'), 'MUST NOT display confirmed cancellation notice');
  assert.equal(cSlow.pending?.request_id, 'req-r5-slow-1', 'pending preserved until Portero reconciles');

  assert.equal(await cSlow.refresh(), true);
  assert.equal(cSlow.model.jobs.length, 1);
  assert.equal(cSlow.model.jobs[0].status, 'queued');
  assert.equal(cSlow.status, 'processing');
  assert.equal(cSlow.fastNotice, '', 'refresh() clears uncertain notice when Portero shows live queued job');
  assert.equal(cSlow.cancelStates.get('req-r5-slow-1'), 'rejected');
  assert.equal(cSlow.cancelledRequests.has('req-r5-slow-1'), false);
  cSlow.close();

  // 2. Fallback fast -> slow with lost ACK while Cloud /fast/cancel returns 200 fast_lane_only (portero_confirmed:false) ->
  //    cancel() MUST return false, NEVER confirm locally, and refresh() (even seeing Cloud /fast/operations cancelled tombstone!)
  //    MUST show the live queued job in Portero with 0 cancelled notice!
  const case2 = 'caso-r5-02-fb';
  const jobs2 = [];
  const msgs2 = [];
  let cloudCancelledTombstone = false;
  const fbTransport = {
    resolveCurrent: async () => ({...CURRENT, case_id: case2, actor_id: 'alejandro@yod.test'}),
    read: async () => makeSnapshot(case2, {conversation: msgs2, jobs: jobs2}),
    enqueue: async p => {
      jobs2.push({case_id: case2, job_id: 'job-fb-1', enqueue_request_id: p.request_id, status: 'queued'});
      msgs2.push({case_id: case2, message_id: 'u-fb-1', job_id: 'job-fb-1', request_id: p.request_id, role: 'user', created_at: '2026-12-18T14:00:00Z', body_json: JSON.stringify({message: p.message, request_id: p.request_id})});
      throw Error('timeout');
    }
  };
  const fbFast = {
    warm: async () => true,
    turn: async () => { const e = Error('unavailable'); e.code = 'unavailable'; e.started = false; throw e; },
    cancel: async ({request_id}) => {
      cloudCancelledTombstone = true;
      return {ok: true, request_id, state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: false};
    },
    operations: async () => ({
      ok: true,
      case_id: case2,
      operations: cloudCancelledTombstone ? [{
        request_id: 'req-r5-fb-1', case_id: case2, operation: 'conversation_turn', state: 'cancelled',
        authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: false
      }] : []
    })
  };
  const cFb = new Conversation({transport: fbTransport, fast: fbFast, uuid: () => 'req-r5-fb-1', recoveryStore: false});
  assert.equal(await cFb.open(), true);
  assert.equal(await cFb.send('Encargo fallback lento'), false);
  assert.equal(cFb.status, 'unconfirmed');
  assert.equal(cFb.pending?.request_id, 'req-r5-fb-1');

  const fbCancel = await cFb.cancel('req-r5-fb-1');
  assert.equal(fbCancel, false, 'Cloud 200 fast_lane_only MUST NOT confirm cancellation of fallback slow job');
  assert.equal(cloudCancelledTombstone, true, 'Cloud was notified to block residual fast lane');
  assert.equal(cFb.cancelStates.get('req-r5-fb-1'), 'uncertain');
  assert.equal(cFb.cancelledRequests.has('req-r5-fb-1'), false);
  assert.ok(!cFb.fastNotice.includes('La acción fue cancelada'), '0 false cancelled notice');

  assert.equal(await cFb.refresh(), true);
  assert.equal(cFb.model.jobs.length, 1);
  assert.equal(cFb.model.jobs[0].status, 'queued');
  assert.equal(cFb.status, 'processing');
  assert.equal(cFb.fastNotice, '', 'refresh() ignores Cloud fast-lane tombstone when Portero has live queued job');
  assert.equal(cFb.cancelStates.get('req-r5-fb-1'), 'rejected');
  assert.equal(cFb.cancelledRequests.has('req-r5-fb-1'), false);
  cFb.close();

  // 3. Positive control A: slow job WITH authoritative transport.cancelTurn confirming {ok:true, state:'cancelled'} -> true, confirmed!
  let porteroCancelCalled = 0;
  const cAuth = new Conversation({
    transport: {
      ...slowTransport,
      read: async () => makeSnapshot(case1),
      enqueue: async () => { throw Error('timeout'); },
      cancelTurn: async ({request_id}) => { porteroCancelCalled++; return {ok: true, state: 'cancelled', request_id}; }
    },
    fast: null,
    uuid: () => 'req-r5-auth-ok',
    recoveryStore: false
  });
  assert.equal(await cAuth.open(), true);
  assert.equal(await cAuth.send('Cancelable en Portero'), false);
  assert.equal(await cAuth.cancel('req-r5-auth-ok'), true);
  assert.equal(porteroCancelCalled, 1);
  assert.equal(cAuth.cancelStates.get('req-r5-auth-ok'), 'confirmed');
  assert.equal(cAuth.cancelledRequests.has('req-r5-auth-ok'), true);
  cAuth.close();

  // 4. Positive control B: purely fast-lane operation cancelled pre-commit -> Cloud 200 fast_lane_only (known_in_fast_lane:true) -> true, confirmed!
  let resolveFastOnly = null;
  const cFastOnly = new Conversation({
    transport: {resolveCurrent: async () => ({...CURRENT, case_id: case1}), read: async () => makeSnapshot(case1)},
    fast: {
      warm: async () => true,
      turn: async ({request_id}) => new Promise(r => { resolveFastOnly = () => r({final: {request_id, reply: 'Tardía'}, saved: false}); }),
      cancel: async ({request_id}) => ({ok: true, request_id, state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: true})
    },
    uuid: () => 'req-r5-fast-only',
    recoveryStore: false
  });
  assert.equal(await cFastOnly.open(), true);
  const inFlight = cFastOnly.send('Solo rápido');
  await new Promise(r => setImmediate(r));
  assert.equal(await cFastOnly.cancel('req-r5-fast-only'), true);
  assert.equal(cFastOnly.cancelStates.get('req-r5-fast-only'), 'confirmed');
  assert.equal(cFastOnly.cancelledRequests.has('req-r5-fast-only'), true);
  resolveFastOnly();
  assert.equal(await inFlight, false);
  cFastOnly.close();
});

// ============================================================================
// R6-01 · Cancel race during fast -> slow transition (deterministic barriers)
// ============================================================================

test('R6-01 Portal: cancel race during fast->slow transition blocks fallback across requested cancel (0 enqueue) AND post-await isSlowTouched blocks false cancel for both confirmed & lost-ACK Portero enqueue', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // Variante A(i): /fast/turn in flight -> cancel() held in client.cancel() -> /fast/turn fails with fallback error ->
  // send() MUST wait for pendingCancel instead of crossing into Portero -> 0 enqueue calls, clean confirmed cancel!
  const caseA1 = 'caso-r6-01-a1';
  let enqueueCallsA1 = 0;
  let rejectTurnA1 = null;
  let releaseCancelA1 = null;
  const turnEnteredA1 = new Promise(r => { /* resolved below */ });
  let onTurnEnteredA1 = null;
  const waitTurnA1 = new Promise(r => { onTurnEnteredA1 = r; });
  let onCancelEnteredA1 = null;
  const waitCancelA1 = new Promise(r => { onCancelEnteredA1 = r; });

  const cA1 = new Conversation({
    transport: {
      resolveCurrent: async () => ({...CURRENT, case_id: caseA1, actor_id: 'actor-r6'}),
      read: async () => makeSnapshot(caseA1),
      enqueue: async () => { enqueueCallsA1++; return {ok: true, state: 'queued', case_id: caseA1, request_id: 'req-r6-a1', job_id: 'job-err', source_revision: 'rev-1'}; }
    },
    fast: {
      warm: async () => true,
      turn: async () => new Promise((_, reject) => {
        onTurnEnteredA1();
        rejectTurnA1 = reject;
      }),
      cancel: async ({request_id}) => new Promise(resolve => {
        onCancelEnteredA1();
        releaseCancelA1 = () => resolve({ok: true, request_id, state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: true});
      })
    },
    uuid: () => 'req-r6-a1',
    recoveryStore: false
  });
  void turnEnteredA1;
  assert.equal(await cA1.open(), true);
  const sendPA1 = cA1.send('Transición cancelada a tiempo');
  await waitTurnA1;
  const cancelPA1 = cA1.cancel('req-r6-a1');
  await waitCancelA1;
  assert.equal(cA1.cancelStates.get('req-r6-a1'), 'requested');
  // Fast turn fails while client.cancel() is still held at barrier!
  rejectTurnA1(Object.assign(Error('unavailable'), {code: 'unavailable', started: false}));
  await new Promise(r => setTimeout(r, 15));
  assert.equal(enqueueCallsA1, 0, 'fallback MUST NOT invoke Portero enqueue while cancel is in flight');
  // Release client.cancel() -> confirms cleanly with 0 Portero jobs!
  releaseCancelA1();
  assert.equal(await cancelPA1, true);
  assert.equal(await sendPA1, false);
  assert.equal(enqueueCallsA1, 0, '0 jobs created in Portero after pre-fallback cancel');
  assert.equal(cA1.cancelStates.get('req-r6-a1'), 'confirmed');
  cA1.close();

  // Variante A(ii): Post-await isSlowTouched guard when slow enqueue CONFIRMS in Portero while client.cancel() is paused ->
  // cancel() MUST return false (rejected), 0 cancelledRequests, 0 false cancelled notice!
  const caseA2 = 'caso-r6-01-a2';
  const jobsA2 = [];
  const msgsA2 = [];
  let releaseCancelA2 = null;
  let onCancelEnteredA2 = null;
  const waitCancelA2 = new Promise(r => { onCancelEnteredA2 = r; });
  const trA2 = {
    resolveCurrent: async () => ({...CURRENT, case_id: caseA2, actor_id: 'actor-r6'}),
    read: async () => makeSnapshot(caseA2, {conversation: msgsA2, jobs: jobsA2}),
    enqueue: async p => {
      jobsA2.push({case_id: caseA2, job_id: 'job-r6-a2', enqueue_request_id: p.request_id, status: 'queued'});
      msgsA2.push({case_id: caseA2, message_id: 'u-r6-a2', job_id: 'job-r6-a2', request_id: p.request_id, role: 'user', created_at: '2026-12-18T14:00:00Z', body_json: JSON.stringify({message: p.message, request_id: p.request_id})});
      return {ok: true, state: 'queued', case_id: caseA2, request_id: p.request_id, job_id: 'job-r6-a2', source_revision: 'rev-1'};
    }
  };
  const cA2 = new Conversation({
    transport: trA2,
    fast: {
      warm: async () => true,
      cancel: async ({request_id}) => new Promise(resolve => {
        onCancelEnteredA2();
        releaseCancelA2 = () => resolve({ok: true, request_id, state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: true});
      })
    },
    uuid: () => 'req-r6-a2',
    recoveryStore: false
  });
  assert.equal(await cA2.open(), true);
  // Start cancel while slowTouched is initially false (before slow enqueue lands!)
  cA2.fastTurns.push({id: 'req-r6-a2', request_id: 'req-r6-a2', message: 'Carrera confirmada', reply: '', phase: 'thinking', saved: false, created_at: '2026-12-18T14:00:00Z', finished: 0});
  const cancelPA2 = cA2.cancel('req-r6-a2');
  await waitCancelA2;
  // Simulate slow enqueue landing and confirming in Portero while client.cancel() was paused!
  cA2.slowTouchedRequests.add('req-r6-a2');
  const enqAckA2 = await trA2.enqueue({case_id: caseA2, request_id: 'req-r6-a2', message: 'Carrera confirmada'});
  cA2.accepted = {job_id: enqAckA2.job_id, request_id: 'req-r6-a2', message: 'Carrera confirmada'};
  // Release held 200 fast_lane_only response from Cloud -> post-await isSlowTouched MUST refuse confirmation!
  releaseCancelA2();
  assert.equal(await cancelPA2, false, 'post-await isSlowTouched MUST return false when Portero confirmed queued job');
  assert.equal(cA2.cancelStates.get('req-r6-a2'), 'rejected');
  assert.equal(cA2.cancelledRequests.has('req-r6-a2'), false);
  assert.ok(!cA2.fastNotice.includes('La acción fue cancelada'), '0 false cancelled notice');
  assert.equal(await cA2.refresh(), true);
  assert.equal(cA2.model.jobs.length, 1);
  assert.equal(cA2.model.jobs[0].status, 'queued');
  assert.equal(cA2.fastNotice, '');
  cA2.close();

  // Variante B: Same race when Portero persists queued job and LOSES the ACK of enqueue (pending unconfirmed)
  // while client.cancel() was held -> cancel() MUST return false (uncertain), 0 false cancelled notice,
  // and refresh() shows the live queued job in Portero!
  const caseB = 'caso-r6-01-b';
  const jobsB = [];
  const msgsB = [];
  let releaseCancelB = null;
  let onCancelEnteredB = null;
  const waitCancelB = new Promise(r => { onCancelEnteredB = r; });
  const trB = {
    resolveCurrent: async () => ({...CURRENT, case_id: caseB, actor_id: 'actor-r6'}),
    read: async () => makeSnapshot(caseB, {conversation: msgsB, jobs: jobsB})
  };
  const cB = new Conversation({
    transport: trB,
    fast: {
      warm: async () => true,
      cancel: async ({request_id}) => new Promise(resolve => {
        onCancelEnteredB();
        releaseCancelB = () => resolve({ok: true, request_id, state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: true});
      }),
      operations: async () => ({
        ok: true,
        case_id: caseB,
        operations: [{request_id: 'req-r6-b', case_id: caseB, operation: 'conversation_turn', state: 'cancelled', authority_scope: 'fast_lane_only', portero_confirmed: false, known_in_fast_lane: true}]
      })
    },
    uuid: () => 'req-r6-b',
    recoveryStore: false
  });
  assert.equal(await cB.open(), true);
  cB.fastTurns.push({id: 'req-r6-b', request_id: 'req-r6-b', message: 'Carrera acuse perdido', reply: '', phase: 'thinking', saved: false, created_at: '2026-12-18T14:00:00Z', finished: 0});
  const cancelPB = cB.cancel('req-r6-b');
  await waitCancelB;
  // Portero persisted the queued job while ACK was lost (client sees slowTouched + pending unconfirmed)
  jobsB.push({case_id: caseB, job_id: 'job-r6-b', enqueue_request_id: 'req-r6-b', status: 'queued'});
  msgsB.push({case_id: caseB, message_id: 'u-r6-b', job_id: 'job-r6-b', request_id: 'req-r6-b', role: 'user', created_at: '2026-12-18T14:00:00Z', body_json: JSON.stringify({message: 'Carrera acuse perdido', request_id: 'req-r6-b'})});
  cB.slowTouchedRequests.add('req-r6-b');
  cB.pending = {case_id: caseB, expected_revision: 'rev-1', request_id: 'req-r6-b', message: 'Carrera acuse perdido'};
  cB.status = 'unconfirmed';
  releaseCancelB();
  assert.equal(await cancelPB, false, 'post-await isSlowTouched MUST return false when slow enqueue lost ACK');
  assert.equal(cB.cancelStates.get('req-r6-b'), 'uncertain');
  assert.equal(cB.cancelledRequests.has('req-r6-b'), false);
  assert.ok(!cB.fastNotice.includes('La acción fue cancelada'), '0 false cancelled notice');
  assert.equal(cB.pending?.request_id, 'req-r6-b', 'pending preserved until Portero reconciles');

  assert.equal(await cB.refresh(), true);
  assert.equal(cB.model.jobs.length, 1);
  assert.equal(cB.model.jobs[0].status, 'queued');
  assert.equal(cB.status, 'processing');
  assert.equal(cB.fastNotice, '', 'refresh() shows live queued job with 0 cancelled notice');
  assert.equal(cB.cancelStates.get('req-r6-b'), 'rejected');
  assert.equal(cB.cancelledRequests.has('req-r6-b'), false);
  cB.close();
});

test('R6-01B Portal: synchronous guard blocks retry while slow cancel is in-flight (both confirmed & network-uncertain cancel produce 0 extra enqueues and 0 null deref)', async () => {
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  for (const mode of ['confirmed', 'uncertain']) {
    const caseId = 'caso-r6-01b-' + mode;
    let enqueueCalls = 0;
    let releaseCancel;
    let onCancelStarted;
    const cancelStarted = new Promise(r => { onCancelStarted = r; });
    const transport = {
      resolveCurrent: async () => ({...CURRENT, case_id: caseId}),
      read: async () => makeSnapshot(caseId, {conversation: [], jobs: [], events: []}),
      enqueue: async () => {
        enqueueCalls++;
        if (enqueueCalls === 1) throw Error('timeout'); // leaves status='unconfirmed' with pending
        return {ok: true, case_id: caseId, request_id: 'req-r6-01b-' + mode, source_revision: 'rev-1', job_id: 'job-unexpected', state: 'queued'};
      },
      cancelTurn: async ({request_id}) => new Promise((resolve, reject) => {
        onCancelStarted();
        releaseCancel = () => {
          if (mode === 'confirmed') resolve({ok: true, request_id, state: 'cancelled'});
          else reject(Error('unavailable'));
        };
      })
    };
    const conv = new Conversation({transport, fast: null, uuid: () => 'req-r6-01b-' + mode, recoveryStore: false});
    assert.equal(await conv.open(), true);
    assert.equal(await conv.send('Envío lento con acuse perdido'), false);
    assert.equal(conv.status, 'unconfirmed');
    assert.equal(enqueueCalls, 1);

    const cancelP = conv.cancel('req-r6-01b-' + mode);
    await cancelStarted;

    // User clicks Retry while cancelTurn is still in-flight -> MUST return false synchronously (0 crash, 0 second enqueue)
    const retryRes = await conv.send('Envío lento con acuse perdido');
    assert.equal(retryRes, false, `retry during in-flight ${mode} cancel MUST return false`);
    assert.equal(enqueueCalls, 1, `0 second enqueue allowed during ${mode} cancel`);

    releaseCancel();
    const cancelRes = await cancelP;
    assert.equal(cancelRes, mode === 'confirmed');
    assert.equal(enqueueCalls, 1, `final enqueue count stays 1 (0 jobs created) for ${mode}`);
    conv.close();
  }
});
