'use strict';
// M17-04 (Ola 3) — Portal 3D dedicated verification suite:
// - C04: Freshness metadata extraction ({source, as_of, age_ms, revision, stale}) from /fast/hello JSON & headers.
// - C08: End of mandatory browser reverse-RPC in voice-actions & live-voice when server reports goal_dispatch_mode='server_direct'.
// - Q08: Direct client billing status, direct goal creation/status, and preservation of exact quota/billing error codes.
const test = require('node:test');
const assert = require('node:assert/strict');

const CASE_ID = 'SYNTHETIC-M17-04';
const ENDPOINT = 'https://m17-04-portal.onrender.com';
const TOKEN = 'eyJ2IjoxLCJjYXNlX2lkIjoiU1lOVEhFVElDLU0xNy0wNCJ9.' + 'a'.repeat(64);

test('C08: server_direct mode turns createVoiceActionExecutor into observer-only with zero reverse-RPC calls', async () => {
  const {createVoiceActionExecutor} = await import('../despacho3d/voice-actions.mjs');
  const events = [];
  let rpcCalls = 0;
  const transport = {
    resolveCurrent: async () => { rpcCalls++; throw Error('unexpected_browser_rpc'); },
    readGoals: async () => { rpcCalls++; throw Error('unexpected_browser_rpc'); },
    createGoal: async () => { rpcCalls++; throw Error('unexpected_browser_rpc'); },
    reviewGoal: async () => { rpcCalls++; throw Error('unexpected_browser_rpc'); }
  };
  let postCalls = 0;
  const ctx = {
    caseId: CASE_ID,
    goalDispatchMode: 'server_direct',
    active: () => true,
    post: async () => { postCalls++; throw Error('unexpected_action_prepare_or_result'); }
  };
  const executor = createVoiceActionExecutor({transport, onChange: ev => events.push(ev)});

  const reqId = 'voice-action-' + 'b'.repeat(48);
  // 1) Observing via consume() with server_direct flag MUST NOT trigger reverse-RPC or /voice/action-*
  executor.consume([{case_id: CASE_ID, request_id: reqId, name: 'objetivo_crear', state: 'accepted', dispatch_mode: 'server_direct'}], ctx);
  await executor.settled();
  assert.equal(rpcCalls, 0);
  assert.equal(postCalls, 0);
  assert.equal(events.length, 1);
  assert.equal(events[0].phase, 'running');
  assert.equal(events[0].dispatch_mode, 'server_direct');

  // 2) Duplicate state does not emit noise; confirmed state updates observer cleanly
  executor.observeServerIntents([{case_id: CASE_ID, request_id: reqId, name: 'objetivo_crear', state: 'accepted'}], {caseId: CASE_ID});
  assert.equal(events.length, 1);
  executor.observeServerIntents([{case_id: CASE_ID, request_id: reqId, name: 'objetivo_crear', state: 'confirmed'}], {caseId: CASE_ID});
  assert.equal(events.length, 2);
  assert.equal(events[1].phase, 'confirmed');
  assert.equal(rpcCalls, 0);
  assert.equal(postCalls, 0);

  // 3) Negative: foreign case intent is ignored by observer
  executor.observeServerIntents([{case_id: 'OTHER-CASE', request_id: 'req-other', name: 'objetivo_crear', state: 'confirmed'}], {caseId: CASE_ID});
  assert.equal(events.length, 2);
});

test('C04 + C08 + Q08: createFastLaneClient exposes freshness metadata, direct goals endpoints, billing status and exact quota error codes', async () => {
  const {createFastLaneClient, extractCacheMeta} = await import('../despacho3d/fast-lane.mjs');
  const seenRequests = [];
  let turnFailureCode = null;
  let turnFailureStatus = 429;
  const fetchImpl = async (url, init = {}) => {
    seenRequests.push({url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null});
    const path = new URL(url).pathname;
    if (path === '/fast/hello') {
      return new Response(JSON.stringify({
        ok: true, name: 'Gastón', cold: false, context_age_ms: 120, took_ms: 3, busy: false, pending_saves: 0,
        source: 'cache', as_of: '2026-12-18T10:00:00.000Z', age_ms: 120, revision: 'rev-42', stale: false
      }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-YOD-Cache-Source': 'cache',
          'X-YOD-Cache-As-Of': '2026-12-18T10:00:00.000Z',
          'X-YOD-Cache-Age-Ms': '120',
          'X-YOD-Cache-Revision': 'rev-42',
          'X-YOD-Cache-Stale': 'false'
        }
      });
    }
    if (path === '/fast/goals/create') {
      return new Response(JSON.stringify({
        ok: true, accepted: true, dispatch_mode: 'server_direct', request_id: init.body ? JSON.parse(init.body).request_id : 'req-1',
        state: 'accepted', intent: {request_id: 'req-goal-1', state: 'accepted', dispatch_mode: 'server_direct'}
      }), {status: 202, headers: {'Content-Type': 'application/json'}});
    }
    if (path === '/fast/goals/status') {
      return new Response(JSON.stringify({
        ok: true, dispatch_mode: 'server_direct',
        intent: {request_id: 'req-goal-1', state: 'confirmed', goal: {goal_id: 'goal-1', status: 'queued'}}
      }), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
    if (path === '/fast/billing') {
      return new Response(JSON.stringify({
        ok: true, case_id: CASE_ID, period_ym: '2026-12', timezone: 'America/Hermosillo', currency: 'USD',
        ordinary: {cap_micro_usd: 42500000, spent_micro_usd: 30000000, stage: 'warning_70'},
        director_reserve: {cap_micro_usd: 7500000, spent_micro_usd: 0, exhausted: false},
        warning_70_emitted: true
      }), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
    if (path === '/fast/turn' && turnFailureCode) {
      return new Response(JSON.stringify({ok: false, error: turnFailureCode}), {
        status: turnFailureStatus,
        headers: {'Content-Type': 'application/json'}
      });
    }
    return new Response(JSON.stringify({ok: false, error: 'not_found'}), {status: 404});
  };

  const client = createFastLaneClient({
    mint: async ({case_id}) => ({ok: true, case_id, token: TOKEN, endpoint: ENDPOINT, expires_at: Date.now() + 600000}),
    fetchImpl
  });

  // Positive: hello() returns full C04 freshness metadata
  const hi = await client.hello(CASE_ID);
  assert.equal(hi.ok, true);
  assert.deepEqual(hi.cache_meta, {
    source: 'cache',
    as_of: '2026-12-18T10:00:00.000Z',
    age_ms: 120,
    revision: 'rev-42',
    stale: false
  });
  assert.deepEqual(client.lastCacheMeta(), hi.cache_meta);

  // Positive: warm() still returns boolean true and updates lastCacheMeta
  assert.equal(await client.warm(CASE_ID), true);

  // Positive: header-only fallback in extractCacheMeta
  const hdrMeta = extractCacheMeta(null, new Headers({
    'x-yod-cache-source': 'cache',
    'x-yod-cache-as-of': '2026-12-18T10:00:00.000Z',
    'x-yod-cache-age-ms': '99999',
    'x-yod-cache-revision': 'rev-old',
    'x-yod-cache-stale': 'true'
  }));
  assert.equal(hdrMeta.stale, true);
  assert.equal(hdrMeta.revision, 'rev-old');

  // Positive: server-direct goal create & status (zero browser postMessage)
  const created = await client.createGoal({case_id: CASE_ID, request_id: 'req-goal-1', title: 'Meta', instruction: 'Analizar', criterion: 'Evidencia'});
  assert.equal(created.accepted, true);
  assert.equal(created.dispatch_mode, 'server_direct');
  const st = await client.goalStatus({case_id: CASE_ID, request_id: 'req-goal-1'});
  assert.equal(st.intent.state, 'confirmed');

  // Positive: billing status read
  const bill = await client.billingStatus(CASE_ID);
  assert.equal(bill.period_ym, '2026-12');
  assert.equal(bill.timezone, 'America/Hermosillo');
  assert.equal(bill.warning_70_emitted, true);

  // Negative: exact quota/billing error codes are preserved (never masked as rate_limited or unavailable)
  for (const [status, code] of [
    [429, 'quota_exceeded'],
    [403, 'director_reserve_forbidden'],
    [429, 'director_reserve_exhausted'],
    [503, 'billing_ledger_unavailable']
  ]) {
    turnFailureStatus = status;
    turnFailureCode = code;
    await assert.rejects(
      client.turn({case_id: CASE_ID, message: 'Hola', request_id: 'req-' + code}),
      err => err.code === code
    );
  }
});
