'use strict';
// M17-06 R2 (H-01): Strict separation of fast-session credentials between Voice ('voice')
// and Human UI ('human_ui') across pool, OS bridge/transport, client validation and despacho3d callers.
// Synthetic only: no network, no real case, no secrets.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ENDPOINT = 'https://synthetic-engine.onrender.com';
const LEGACY_TOKEN = 'A'.repeat(30) + '.' + 'a'.repeat(64);
const TEST_KEY = '0'.repeat(64);

function makeRealToken(claims) {
  const body = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TEST_KEY).update('yod-fast-v1.' + body, 'utf8').digest('hex');
  return `${body}.${sig}`;
}

function decodeClaims(token) {
  const [body] = String(token).split('.');
  return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
}

function makeMinter({now, ttlByChannel = {}, isDirector = true, onMint = null} = {}) {
  let seq = 0;
  const calls = [];
  const mint = async payload => {
    calls.push(structuredClone(payload));
    if (onMint) await onMint(payload, calls.length);
    const currentNow = typeof now === 'function' ? now() : Date.now();
    const channel = payload.channel;
    const ttl = ttlByChannel[channel] ?? 600000;
    const exp = currentNow + ttl;
    const jti = `jti-${channel || 'legacy'}-${++seq}`;
    let claims;
    if (channel === 'voice') {
      claims = {
        v: 1,
        case_id: payload.case_id,
        sub: 'synthetic-actor',
        iat: currentNow,
        exp,
        jti,
        channel: 'voice',
        scopes: ['voice'],
        human_approve: false,
        director_reserve: false
      };
    } else if (channel === 'human_ui') {
      claims = {
        v: 1,
        case_id: payload.case_id,
        sub: 'synthetic-actor',
        iat: currentNow,
        exp,
        jti,
        channel: 'human_ui',
        scopes: ['human_approve'],
        human_approve: true,
        director_reserve: isDirector
      };
    } else {
      claims = {
        v: 1,
        case_id: payload.case_id,
        sub: 'synthetic-actor',
        iat: currentNow,
        exp,
        jti,
        channel: 'read_only',
        scopes: ['read'],
        human_approve: false,
        director_reserve: false
      };
    }
    return {
      ok: true,
      case_id: payload.case_id,
      channel: claims.channel,
      token: makeRealToken(claims),
      endpoint: ENDPOINT,
      expires_at: exp
    };
  };
  return {mint, calls};
}

function createBridgeAndTransportHarness({fetchImpl}) {
  const bridgeSrc = fs.readFileSync(path.join(ROOT, 'os/despacho-conversation.js'), 'utf8');
  const transportSrc = fs.readFileSync(path.join(ROOT, 'os/despacho-transport.js'), 'utf8');

  const tCtx = vm.createContext({AbortController, setTimeout, clearTimeout});
  vm.runInContext(transportSrc, tCtx);
  const transport = tCtx.YodDespachoTransport.create({
    endpoint: 'https://script.google.com/macros/s/SYNTHETIC_H01/exec',
    getSession: () => ({ready: true, allowed: true, token: 'synthetic-os-session', epoch: 1}),
    fetch: fetchImpl
  });

  const listeners = {};
  const posts = [];
  const waiters = new Map();
  const source = {
    postMessage(msg) {
      posts.push(msg);
      const resolve = waiters.get(msg.id);
      if (resolve) {
        waiters.delete(msg.id);
        resolve(msg);
      }
    }
  };
  const bRoot = {
    location: {origin: 'https://portal.invalid'},
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener(name) { delete listeners[name]; },
    setTimeout,
    clearTimeout,
    console
  };
  bRoot.globalThis = bRoot;
  vm.runInNewContext(bridgeSrc, bRoot);
  const binding = bRoot.YodDespachoConversation.bind({
    isAuthorized: () => true,
    getIframeWindow: () => source,
    getEpoch: () => 1,
    getTransport: () => transport,
    timeout: 5000
  });

  function sendRaw(method, payload, id) {
    return listeners.message({
      origin: bRoot.location.origin,
      source,
      data: {type: 'yod:case:request', version: 1, id, method, payload}
    });
  }

  function request(method, payload, id) {
    const reply = new Promise(resolve => waiters.set(id, resolve));
    const dispatch = sendRaw(method, payload, id);
    return Promise.all([dispatch, reply]).then(([, msg]) => msg);
  }

  return {transport, binding, posts, sendRaw, request, dispose() { binding.dispose(); transport.dispose(); }};
}

test('H-01 · Orden Voz -> UI Humana: 2 emisiones independientes, 2 tokens distintos y 1 solo expediente en capacidad', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
  let clock = 10000;
  const {mint, calls} = makeMinter({now: () => clock});
  const pool = createFastSessionPool({now: () => clock, maxCases: 1});

  const voice = await pool.ensure('case-h01', mint, {channel: 'voice'});
  const human = await pool.ensure('case-h01', mint, {channel: 'human_ui'});

  assert.equal(calls.length, 2);
  assert.deepEqual(calls, [
    {case_id: 'case-h01', channel: 'voice'},
    {case_id: 'case-h01', channel: 'human_ui'}
  ]);
  assert.notEqual(voice.token, human.token);
  assert.equal(voice.channel, 'voice');
  assert.equal(human.channel, 'human_ui');

  const voiceClaims = decodeClaims(voice.token);
  const humanClaims = decodeClaims(human.token);
  assert.equal(voiceClaims.channel, 'voice');
  assert.equal(voiceClaims.human_approve, false);
  assert.equal(voiceClaims.director_reserve, false);
  assert.deepEqual(voiceClaims.scopes, ['voice']);
  assert.equal(humanClaims.channel, 'human_ui');
  assert.equal(humanClaims.human_approve, true);
  assert.equal(humanClaims.director_reserve, true);
  assert.deepEqual(humanClaims.scopes, ['human_approve']);

  // Both channels cached independently and count as 1 distinct case (never self-evicting under maxCases=1)
  assert.equal((await pool.ensure('case-h01', mint, {channel: 'voice'})).token, voice.token);
  assert.equal((await pool.ensure('case-h01', mint, {channel: 'human_ui'})).token, human.token);
  assert.equal(calls.length, 2);
  assert.equal(pool.stats().size, 1);
  assert.equal(pool.stats().entries, 2);
  assert.equal(pool.stats().evictions, 0);
  pool.forget();
});

test('H-01 · Orden UI Humana -> Voz: 2 emisiones independientes y Voz nunca hereda credencial de aprobación humana', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
  let clock = 20000;
  const {mint, calls} = makeMinter({now: () => clock});
  const pool = createFastSessionPool({now: () => clock, maxCases: 1});

  const human = await pool.ensure('case-h01-rev', mint, {channel: 'human_ui'});
  const voice = await pool.ensure('case-h01-rev', mint, {channel: 'voice'});

  assert.equal(calls.length, 2);
  assert.deepEqual(calls, [
    {case_id: 'case-h01-rev', channel: 'human_ui'},
    {case_id: 'case-h01-rev', channel: 'voice'}
  ]);
  assert.notEqual(human.token, voice.token);
  assert.equal(human.channel, 'human_ui');
  assert.equal(voice.channel, 'voice');
  assert.equal(decodeClaims(voice.token).human_approve, false);
  assert.equal(decodeClaims(voice.token).director_reserve, false);
  assert.equal(decodeClaims(human.token).human_approve, true);
  pool.forget();
});

test('H-01 · Solicitudes simultáneas (Promise.all) en pool y puente OS+transport: 0 transport_busy, 2 emisiones y 2 tokens distintos', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');

  // 1. Pool concurrent Promise.all: serializes pump (maxActive === 1) without sharing flight or value
  let clock = 30000;
  let active = 0;
  let maxActive = 0;
  const poolMinter = makeMinter({
    now: () => clock,
    onMint: async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise(r => setImmediate(r));
      active--;
    }
  });
  const pool = createFastSessionPool({now: () => clock, maxCases: 1});
  const [poolVoice, poolHuman] = await Promise.all([
    pool.ensure('case-sim', poolMinter.mint, {channel: 'voice'}),
    pool.ensure('case-sim', poolMinter.mint, {channel: 'human_ui'})
  ]);
  assert.equal(maxActive, 1, 'pool keeps serialized pump');
  assert.equal(poolMinter.calls.length, 2);
  assert.notEqual(poolVoice.token, poolHuman.token);
  assert.equal(poolVoice.channel, 'voice');
  assert.equal(poolHuman.channel, 'human_ui');
  assert.equal(pool.stats().size, 1);
  assert.equal(pool.stats().entries, 2);
  pool.forget();

  // 2. Real OS bridge (despacho-conversation.js) + real transport (despacho-transport.js) simultaneous calls
  const backendMinter = makeMinter({now: () => clock});
  const releases = {};
  const inflight = [];
  const harness = createBridgeAndTransportHarness({
    fetchImpl: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      const chan = body.payload.channel || 'none';
      inflight.push(chan);
      await new Promise(resolve => { releases[chan] = resolve; });
      const minted = await backendMinter.mint(body.payload);
      return {ok: true, text: async () => JSON.stringify(minted)};
    }
  });
  try {
    const pVoice = harness.request('mintFastSession', {case_id: 'case-bridge', channel: 'voice'}, 'req-v');
    const pHuman = harness.request('mintFastSession', {case_id: 'case-bridge', channel: 'human_ui'}, 'req-h');
    // Identical voice request with reversed property order deduplicates via canonical readKey
    const pVoiceDup = harness.request('mintFastSession', {channel: 'voice', case_id: 'case-bridge'}, 'req-v2');

    await new Promise(r => setImmediate(r));
    assert.deepEqual(inflight.sort(), ['human_ui', 'voice'], 'both channels run concurrently on separate lanes');

    releases.human_ui();
    releases.voice();

    const [resVoice, resHuman, resVoiceDup] = await Promise.all([pVoice, pHuman, pVoiceDup]);
    assert.equal(resVoice.error, null);
    assert.equal(resHuman.error, null);
    assert.equal(resVoiceDup.error, null);
    assert.equal(backendMinter.calls.length, 2, 'dedup voice + independent human_ui = 2 emissions');
    assert.notEqual(resVoice.result.token, resHuman.result.token);
    assert.equal(resVoice.result.channel, 'voice');
    assert.equal(resHuman.result.channel, 'human_ui');
    assert.equal(resVoiceDup.result.token, resVoice.result.token, 'identical request deduplicated cleanly');
    assert.equal(harness.posts.some(p => p.error === 'transport_busy'), false, 'zero transport_busy collisions');
  } finally {
    harness.dispose();
  }
});

test('H-01 · Expiración y renovación independiente por canal, forget selectivo/global, retain([]) y desalojo por expediente', async () => {
  const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
  let clock = 100000;
  const ttlByChannel = {voice: 200000, human_ui: 500000};
  const {mint, calls} = makeMinter({now: () => clock, ttlByChannel});
  const pool = createFastSessionPool({now: () => clock, margin: 120000, maxCases: 1});

  const v1 = await pool.ensure('case-renew', mint, {channel: 'voice'});
  const h1 = await pool.ensure('case-renew', mint, {channel: 'human_ui'});
  assert.equal(calls.length, 2);

  // Voice enters renewal window (remaining 100s <= 120s); human_ui still has 400s left
  clock += 100000;
  ttlByChannel.voice = 600000;
  const v2 = await pool.ensure('case-renew', mint, {channel: 'voice'});
  const h1Again = await pool.ensure('case-renew', mint, {channel: 'human_ui'});
  assert.notEqual(v2.token, v1.token, 'expired voice credential renewed');
  assert.equal(h1Again.token, h1.token, 'human_ui credential remained intact during voice renewal');
  assert.equal(calls.length, 3);

  // Advance so human_ui enters renewal window (remaining 100s <= 120s) while v2 still has 300s left
  clock += 300000;
  const h2 = await pool.ensure('case-renew', mint, {channel: 'human_ui'});
  const v2Again = await pool.ensure('case-renew', mint, {channel: 'voice'});
  assert.notEqual(h2.token, h1.token, 'expired human_ui credential renewed');
  assert.equal(v2Again.token, v2.token, 'voice credential remained intact during human_ui renewal');
  assert.equal(calls.length, 4);

  // Selective forget(id, 'voice') removes ONLY voice
  pool.forget('case-renew', 'voice');
  assert.equal(pool.has('case-renew', 'voice'), false);
  assert.equal(pool.has('case-renew', 'human_ui'), true);
  assert.equal(pool.has('case-renew'), true);

  // Re-mint voice, then selective forget(id, 'human_ui') removes ONLY human_ui
  const v3 = await pool.ensure('case-renew', mint, {channel: 'voice'});
  assert.equal(calls.length, 5);
  pool.forget('case-renew', 'human_ui');
  assert.equal(pool.has('case-renew', 'human_ui'), false);
  assert.equal(pool.has('case-renew', 'voice'), true);
  assert.equal((await pool.ensure('case-renew', mint, {channel: 'voice'})).token, v3.token);

  // Re-mint human_ui, then forget(id) revokes BOTH channels
  await pool.ensure('case-renew', mint, {channel: 'human_ui'});
  assert.equal(pool.has('case-renew', 'voice'), true);
  assert.equal(pool.has('case-renew', 'human_ui'), true);
  pool.forget('case-renew');
  assert.equal(pool.has('case-renew', 'voice'), false);
  assert.equal(pool.has('case-renew', 'human_ui'), false);
  assert.equal(pool.has('case-renew'), false);

  // acquire() propagates channel and pins case; under maxCases=1 pinned case cannot be evicted; retain([]) revokes both
  const leaseV = await pool.acquire('case-pin', mint, {channel: 'voice'});
  const leaseH = await pool.acquire('case-pin', mint, {channel: 'human_ui'});
  assert.equal(leaseV.session.channel, 'voice');
  assert.equal(leaseH.session.channel, 'human_ui');
  assert.notEqual(leaseV.session.token, leaseH.session.token);
  assert.equal(pool.stats().size, 1);
  assert.equal(pool.stats().entries, 2);
  await assert.rejects(pool.ensure('case-other', mint, {channel: 'voice'}), /session_pool_saturated/);
  assert.equal(pool.has('case-pin', 'voice'), true);
  assert.equal(pool.has('case-pin', 'human_ui'), true);

  pool.retain([]);
  assert.equal(pool.has('case-pin', 'voice'), false);
  assert.equal(pool.has('case-pin', 'human_ui'), false);
  assert.equal(pool.stats().size, 0);
  assert.equal(pool.stats().entries, 0);
  assert.equal(pool.stats().pins, 0);
  leaseV.release();
  leaseH.release();

  // Inactive eviction removes all channels of evicted case in 1 eviction
  await pool.ensure('case-evict', mint, {channel: 'voice'});
  await pool.ensure('case-evict', mint, {channel: 'human_ui'});
  assert.equal(pool.stats().entries, 2);
  await pool.ensure('case-next', mint, {channel: 'voice'});
  assert.equal(pool.has('case-evict'), false);
  assert.equal(pool.has('case-evict', 'voice'), false);
  assert.equal(pool.has('case-evict', 'human_ui'), false);
  assert.equal(pool.has('case-next', 'voice'), true);
  assert.equal(pool.stats().evictions, 1);

  // Invalid channel fails explicitly everywhere
  for (const bad of ['admin', 'director', 'read_only', '', null, 42]) {
    await assert.rejects(pool.ensure('case-next', mint, {channel: bad}), /invalid_channel/);
    await assert.rejects(pool.acquire('case-next', mint, {channel: bad}), /invalid_channel/);
    assert.throws(() => pool.forget('case-next', bad), /invalid_channel/);
    assert.throws(() => pool.has('case-next', bad), /invalid_channel/);
  }
  pool.forget();
});

test('H-01 · Validación defensiva en validateFastSession: bloquea cruce de canales y privilegios indebidos, conserva compatibilidad sintética', async () => {
  const {validateFastSession, FastLaneError} = await import('../despacho3d/fast-lane.mjs');
  const now = 50000;
  const exp = now + 600000;
  const wrap = (token, extra = {}) => ({ok: true, case_id: 'c1', token, endpoint: ENDPOINT, expires_at: exp, ...extra});

  const validVoice = makeRealToken({v: 1, case_id: 'c1', channel: 'voice', scopes: ['voice'], human_approve: false, director_reserve: false});
  const validHumanDirector = makeRealToken({v: 1, case_id: 'c1', channel: 'human_ui', scopes: ['human_approve'], human_approve: true, director_reserve: true});
  const validHumanStandard = makeRealToken({v: 1, case_id: 'c1', channel: 'human_ui', scopes: ['human_approve'], human_approve: true, director_reserve: false});
  const readOnlyToken = makeRealToken({v: 1, case_id: 'c1', channel: 'read_only', scopes: ['read'], human_approve: false, director_reserve: false});

  // Positive: matching real tokens accepted with preserved channel
  assert.equal(validateFastSession(wrap(validVoice, {channel: 'voice'}), 'c1', now, 'voice').channel, 'voice');
  assert.equal(validateFastSession(wrap(validHumanDirector, {channel: 'human_ui'}), 'c1', now, 'human_ui').channel, 'human_ui');
  assert.equal(validateFastSession(wrap(validHumanStandard, {channel: 'human_ui'}), 'c1', now, 'human_ui').channel, 'human_ui');

  // Positive: synthetic non-JSON legacy tokens remain accepted
  assert.equal(validateFastSession(wrap(LEGACY_TOKEN), 'c1', now).token, LEGACY_TOKEN);
  assert.equal(validateFastSession(wrap(LEGACY_TOKEN), 'c1', now, 'voice').channel, 'voice');
  assert.equal(validateFastSession(wrap(LEGACY_TOKEN), 'c1', now, 'human_ui').channel, 'human_ui');

  // Negative for expectedChannel === 'voice': reject human_approve, director_reserve, wrong channel or scope
  const badForVoice = [
    wrap(validHumanDirector, {channel: 'human_ui'}),
    wrap(validHumanDirector),
    wrap(makeRealToken({v: 1, case_id: 'c1', channel: 'voice', scopes: ['voice'], human_approve: true, director_reserve: false}), {channel: 'voice'}),
    wrap(makeRealToken({v: 1, case_id: 'c1', channel: 'voice', scopes: ['voice'], human_approve: false, director_reserve: true}), {channel: 'voice'}),
    wrap(makeRealToken({v: 1, case_id: 'c1', channel: 'voice', scopes: ['voice', 'human_approve'], human_approve: false, director_reserve: false}), {channel: 'voice'}),
    wrap(readOnlyToken, {channel: 'read_only'}),
    wrap(LEGACY_TOKEN, {channel: 'human_ui'})
  ];
  for (const candidate of badForVoice) {
    assert.throws(() => validateFastSession(candidate, 'c1', now, 'voice'), err => err instanceof FastLaneError && err.code === 'unavailable');
  }

  // Negative for expectedChannel === 'human_ui': reject voice channel, human_approve:false, voice scope
  const badForHuman = [
    wrap(validVoice, {channel: 'voice'}),
    wrap(validVoice),
    wrap(readOnlyToken, {channel: 'read_only'}),
    wrap(makeRealToken({v: 1, case_id: 'c1', channel: 'human_ui', scopes: ['human_approve'], human_approve: false, director_reserve: false}), {channel: 'human_ui'}),
    wrap(makeRealToken({v: 1, case_id: 'c1', channel: 'human_ui', scopes: ['human_approve', 'voice'], human_approve: true, director_reserve: false}), {channel: 'human_ui'}),
    wrap(LEGACY_TOKEN, {channel: 'voice'})
  ];
  for (const candidate of badForHuman) {
    assert.throws(() => validateFastSession(candidate, 'c1', now, 'human_ui'), err => err instanceof FastLaneError && err.code === 'unavailable');
  }

  // Invalid expectedChannel fails closed
  assert.throws(() => validateFastSession(wrap(validVoice), 'c1', now, 'admin'), FastLaneError);
});

test('H-01 · os/despacho-conversation.js y os/despacho-transport.js rechazan channel inválido y claves extra', async () => {
  const fetchCalls = [];
  const harness = createBridgeAndTransportHarness({
    fetchImpl: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      fetchCalls.push(body);
      return {ok: true, text: async () => JSON.stringify({ok: true, case_id: body.payload.case_id, channel: body.payload.channel || 'read_only'})};
    }
  });
  try {
    const invalidPayloads = [
      {case_id: 'c1', channel: 'admin'},
      {case_id: 'c1', channel: 'director'},
      {case_id: 'c1', channel: 'read_only'},
      {case_id: 'c1', channel: ''},
      {case_id: 'c1', channel: undefined},
      {case_id: 'c1', human_approve: true},
      {case_id: 'c1', director_reserve: true},
      {case_id: 'c1', channel: 'voice', human_approve: true},
      {case_id: 'c1', channel: 'human_ui', extra: 1},
      {}
    ];
    for (let i = 0; i < invalidPayloads.length; i++) {
      await harness.sendRaw('mintFastSession', invalidPayloads[i], 'bad-' + i);
      await assert.rejects(harness.transport.mintFastSession(invalidPayloads[i]), /invalid_payload/);
    }
    // Other single-case reads MUST NOT start accepting channel
    await assert.rejects(harness.transport.readGoals({case_id: 'c1', channel: 'human_ui'}), /invalid_payload/);
    await assert.rejects(harness.transport.readVisits({case_id: 'c1', channel: 'voice'}), /invalid_payload/);
    await assert.rejects(harness.transport.readOfficePermissions({case_id: 'c1', channel: 'human_ui'}), /invalid_payload/);
    assert.equal(fetchCalls.length, 0);
    assert.equal(harness.posts.length, 0);

    // Valid payloads succeed across bridge and transport
    const rLegacy = await harness.request('mintFastSession', {case_id: 'c1'}, 'ok-legacy');
    const rVoice = await harness.request('mintFastSession', {case_id: 'c1', channel: 'voice'}, 'ok-voice');
    const rHuman = await harness.request('mintFastSession', {case_id: 'c1', channel: 'human_ui'}, 'ok-human');
    assert.equal(rLegacy.error, null);
    assert.equal(rVoice.error, null);
    assert.equal(rHuman.error, null);
    assert.deepEqual(fetchCalls.map(c => c.payload), [
      {case_id: 'c1'},
      {case_id: 'c1', channel: 'voice'},
      {case_id: 'c1', channel: 'human_ui'}
    ]);
  } finally {
    harness.dispose();
  }
});

test('H-01 · Cableado real en despacho3d/: Voz (office-preparation/live-voice-core) solo pide voice; UI Humana (conversation/agent-workspace-core/boots/biblioteca) solo pide human_ui', async () => {
  const {createFastSessionPool, createOfficePreparation} = await import('../despacho3d/office-preparation.mjs');
  const {Conversation} = await import('../despacho3d/conversation.mjs');

  // 1. Runtime: createOfficePreparation + Conversation sharing ONE pool on the SAME case_id
  let clock = Date.now();
  const {mint, calls} = makeMinter({now: () => clock});
  const pool = createFastSessionPool({now: () => clock});

  let voiceReadyStatus = 200;
  const voiceHeaders = [];
  const prep = createOfficePreparation({
    sessions: pool,
    mint,
    now: () => clock,
    fetchImpl: async (_url, opts) => {
      voiceHeaders.push(opts.headers.Authorization);
      return {ok: voiceReadyStatus === 200, status: voiceReadyStatus, json: async () => ({ok: voiceReadyStatus === 200, available: voiceReadyStatus === 200})};
    }
  });
  await prep.update([{case_id: 'case-shared', can_enqueue: true}]);
  assert.deepEqual(calls, [{case_id: 'case-shared', channel: 'voice'}]);
  assert.equal(pool.has('case-shared', 'voice'), true);
  assert.equal(pool.has('case-shared', 'human_ui'), false);

  const selection = {ok: true, case_id: 'case-shared', name: 'Caso compartido', url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit', can_enqueue: true, agent_ready: true};
  const snapshot = {ok: true, case_id: 'case-shared', source_revision: 'r1', context: {identity: {case_id: 'case-shared', name: 'Caso compartido'}}, state: {updated_at: '2026-12-19T00:00:00Z'}, conversation: [], jobs: [], events: []};
  const conv = new Conversation({
    transport: {resolveCurrent: async () => selection, read: async () => structuredClone(snapshot), mintFastSession: mint},
    sessions: pool
  });
  const humanHeaders = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    humanHeaders.push(opts?.headers?.Authorization);
    return {ok: true, status: 200, headers: new Headers(), clone() { return {json: async () => ({ok: true})}; }, json: async () => ({ok: true})};
  };
  try {
    assert.equal(await conv.fastClient().warm('case-shared'), true);
  } finally {
    globalThis.fetch = origFetch;
  }
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {case_id: 'case-shared', channel: 'human_ui'});
  assert.equal(pool.has('case-shared', 'voice'), true);
  assert.equal(pool.has('case-shared', 'human_ui'), true);
  assert.equal(humanHeaders.length, 1);
  assert.notEqual(voiceHeaders[0], humanHeaders[0], 'Conversation human_ui bearer differs from Voice bearer');

  // Trigger a 401 on /voice/ready -> MUST forget ONLY 'voice', leaving 'human_ui' untouched!
  clock += 70000;
  voiceReadyStatus = 401;
  await prep.update([{case_id: 'case-shared', can_enqueue: true}]);
  assert.equal(pool.has('case-shared', 'voice'), false, '401 on /voice/ready forgets voice only');
  assert.equal(pool.has('case-shared', 'human_ui'), true, 'human_ui credential untouched by voice 401');
  conv.close();
  prep.close();

  // 2. Runtime: Conversation WITHOUT pool (direct transport fallback) still requests {case_id, channel:'human_ui'}
  const directCalls = [];
  const convNoPool = new Conversation({
    transport: {
      resolveCurrent: async () => selection,
      read: async () => structuredClone(snapshot),
      mintFastSession: async p => {
        directCalls.push(p);
        return {ok: false, error: 'unavailable'};
      }
    }
  });
  await convNoPool.fastClient().warm('case-shared');
  assert.deepEqual(directCalls, [{case_id: 'case-shared', channel: 'human_ui'}]);
  convNoPool.close();

  // 3. Static wiring audit of ALL production callers in despacho3d/
  const liveVoiceCore = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.match(liveVoiceCore, /forgetCredential:\s*id\s*=>\s*officeFastSessions\.forget\(id,\s*'voice'\)/);
  assert.match(liveVoiceCore, /officeFastSessions\.ensure\(value\.case_id,\s*p\s*=>\s*transport\.mintFastSession\(p\),\s*\{priority:\s*true,\s*channel:\s*'voice'\}\)/);
  assert.match(liveVoiceCore, /mountManus\?\.\(\{[^}]*mint:\s*p\s*=>\s*transport\.mintFastSession\(\{\.\.\.p,\s*channel:\s*'human_ui'\}\)/);

  const manusClientSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/manus-client.mjs'), 'utf8');
  assert.match(manusClientSrc, /mint\(\{case_id:\s*caseId,\s*channel:\s*'human_ui'\}\)/);
  assert.match(manusClientSrc, /validateFastSession\(raw,\s*caseId,\s*now\(\),\s*'human_ui'\)/);

  // Runtime check: createManusClient requests channel:'human_ui' and rejects real 'voice' credentials
  const {createManusClient} = await import('../despacho3d/manus-client.mjs');
  const manusPayloads = [];
  const manusVoiceClient = createManusClient({
    now: () => clock,
    mint: async p => {
      manusPayloads.push(p);
      const voiceToken = makeRealToken({v: 1, case_id: p.case_id, channel: 'voice', scopes: ['voice'], human_approve: false, director_reserve: false});
      return {ok: true, case_id: p.case_id, channel: 'voice', token: voiceToken, endpoint: 'https://yod-cloud-room.onrender.com', expires_at: clock + 600000};
    },
    fetchImpl: async () => { throw Error('should_not_fetch_with_voice_token'); }
  });
  await assert.rejects(manusVoiceClient.request('case-manus-h01', {action: 'status'}), {code: 'unavailable'});
  assert.deepEqual(manusPayloads, [{case_id: 'case-manus-h01', channel: 'human_ui'}]);

  const officePrep = fs.readFileSync(path.join(ROOT, 'despacho3d/office-preparation.mjs'), 'utf8');
  assert.match(officePrep, /sessions\.ensure\(c\.case_id,\s*mint,\s*\{priority:\s*selectedOnly,\s*channel:\s*'voice'\}\)/);
  assert.match(officePrep, /sessions\.forget\(c\.case_id,\s*'voice'\)/);

  const workspaceCore = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  assert.match(workspaceCore, /officeFastSessions\.ensure\(id,\s*p\s*=>\s*transport\.mintFastSession\(p\),\s*\{channel:\s*'human_ui'\}\)/);
  assert.match(workspaceCore, /validateFastSession\(raw,\s*id,\s*Date\.now\(\),\s*'human_ui'\)/);
  assert.match(workspaceCore, /officeFastSessions\.forget\(selected\?\.case_id,\s*'human_ui'\)/);

  const convSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/conversation.mjs'), 'utf8');
  assert.match(convSrc, /this\.sessions\.ensure\(p\.case_id,\s*q\s*=>\s*transport\.mintFastSession\(q\),\s*\{priority:\s*true,\s*channel:\s*'human_ui'\}\)/);
  assert.match(convSrc, /transport\.mintFastSession\(\{\.\.\.p,\s*channel:\s*'human_ui'\}\)/);

  const roomWork = fs.readFileSync(path.join(ROOT, 'despacho3d/room-work-boot.mjs'), 'utf8');
  assert.match(roomWork, /officeFastSessions\.ensure\(caseId,\s*p\s*=>\s*transport\.mintFastSession\(p\),\s*\{priority:\s*true,\s*channel:\s*'human_ui'\}\)/);
  assert.match(roomWork, /officeFastSessions\.forget\(caseId,\s*'human_ui'\)/);

  const workObserver = fs.readFileSync(path.join(ROOT, 'despacho3d/work-observer-boot.mjs'), 'utf8');
  assert.match(workObserver, /officeFastSessions\.ensure\(caseId,\s*p\s*=>\s*transport\.mintFastSession\(p\),\s*\{priority:\s*true,\s*channel:\s*'human_ui'\}\)/);
  assert.match(workObserver, /officeFastSessions\.forget\(caseId,\s*'human_ui'\)/);

  const bibBoot = fs.readFileSync(path.join(ROOT, 'despacho3d/biblioteca-boot.mjs'), 'utf8');
  assert.match(bibBoot, /transport\.mintFastSession\(\{\.\.\.p,\s*channel:\s*'human_ui'\}\)/);

  const bibPanel = fs.readFileSync(path.join(ROOT, 'despacho3d/panels/biblioteca-panel.mjs'), 'utf8');
  assert.match(bibPanel, /transport\.mintFastSession\(\{\s*\.\.\.p,\s*channel:\s*'human_ui'\s*\}\)/);

  // 4. Reverse runtime order: Conversation (human_ui) FIRST -> createOfficePreparation (voice) SECOND on same pool
  const revMinter = makeMinter({now: () => clock});
  const revPool = createFastSessionPool({now: () => clock});
  const revConv = new Conversation({
    transport: {resolveCurrent: async () => selection, read: async () => structuredClone(snapshot), mintFastSession: revMinter.mint},
    sessions: revPool
  });
  const revHumanHeaders = [];
  const origFetchRev = globalThis.fetch;
  globalThis.fetch = async (_url, opts) => {
    revHumanHeaders.push(opts?.headers?.Authorization);
    return {ok: true, status: 200, headers: new Headers(), clone() { return {json: async () => ({ok: true})}; }, json: async () => ({ok: true})};
  };
  try {
    assert.equal(await revConv.fastClient().warm('case-rev-runtime'), true);
  } finally {
    globalThis.fetch = origFetchRev;
  }
  const revVoiceHeaders = [];
  const revPrep = createOfficePreparation({
    sessions: revPool,
    mint: revMinter.mint,
    now: () => clock,
    fetchImpl: async (_url, opts) => {
      revVoiceHeaders.push(opts.headers.Authorization);
      return {ok: true, status: 200, json: async () => ({ok: true, available: true})};
    }
  });
  await revPrep.update([{case_id: 'case-rev-runtime', can_enqueue: true}]);
  assert.deepEqual(revMinter.calls, [
    {case_id: 'case-rev-runtime', channel: 'human_ui'},
    {case_id: 'case-rev-runtime', channel: 'voice'}
  ]);
  assert.notEqual(revHumanHeaders[0], revVoiceHeaders[0], 'Voice never reuses pre-existing human_ui token');
  revConv.close();
  revPrep.close();

  // 5. Ensure zero unchannelized officeFastSessions.ensure calls exist in despacho3d/
  for (const rel of ['despacho3d/live-voice-core.mjs', 'despacho3d/agent-workspace-core.mjs', 'despacho3d/room-work-boot.mjs', 'despacho3d/work-observer-boot.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const matches = [...src.matchAll(/officeFastSessions\.ensure\([^;]+\)/g)];
    assert.ok(matches.length > 0, `${rel} uses officeFastSessions.ensure`);
    for (const m of matches) {
      assert.match(m[0], /channel:\s*'(?:voice|human_ui)'/, `${rel} ensure() must explicitly specify channel`);
    }
  }
});
