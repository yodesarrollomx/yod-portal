'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash, createHmac, randomBytes, randomUUID} = require('node:crypto');
const schema = require('../docs/arquitectura/ppp-volumenes-nativos.schema.json');

const loadStation = () => import('../despacho3d/project-station.mjs');
const loadWorkspace = () => import('../despacho3d/agent-workspace-core.mjs');
const workspaceSource = fs.readFileSync(path.join(__dirname, '../despacho3d/agent-workspace-core.mjs'), 'utf8');

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(v => v === undefined ? 'null' : stableJson(v)).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

// Minimal independent server simulator implementing the exact E-011 /board/human-approval and /board/apply contract.
function createHumanApprovalServer({now, proposals}) {
  const secret = randomBytes(32);
  const issued = new Map();
  const consumed = new Set();
  const actionOf = p => p.kind === 'native_volumes' ? 'ppp_apply_native_volumes' : 'ppp_apply_adjustment';
  const baseVersionOf = p => p.base_revision || p.revision;
  const hashOf = p => {
    const body = p.kind === 'native_volumes'
      ? {kind: 'native_volumes', case_id: p.case_id, board_case_id: p.board_case_id, scenario_id: p.scenario_id, base_revision: p.base_revision || p.revision, motivo: p.motivo ?? '', before_volumes: p.before_volumes, volumes: p.volumes}
      : {kind: 'board_adjustment', case_id: p.case_id, scenario_id: p.scenario_id, revision: p.revision, motivo: p.motivo ?? '', cambios: (p.cambios || []).map(c => ({campo: c.campo, antes: c.antes, valor: c.valor}))};
    return createHash('sha256').update(stableJson(body), 'utf8').digest('hex');
  };
  const sign = r => createHmac('sha256', secret).update('yod-human-click-v1.' + stableJson({
    version: r.version, receipt_id: r.receipt_id, case_id: r.case_id, actor: r.actor,
    proposal_id: r.proposal_id, action: r.action, base_version: r.base_version,
    payload_hash: r.payload_hash, channel: r.channel,
    issued_at: r.issued_at, expires_at: r.expires_at, nonce: r.nonce
  }), 'utf8').digest('hex');

  const calls = [];
  async function request(route, data) {
    calls.push({route, data: structuredClone(data)});
    const p = proposals.get(data.proposal_id);
    if (!p) throw Error('proposal_unavailable');
    const expectedHash = hashOf(p);
    if (route === '/board/human-approval') {
      if (data.interaction?.source !== 'human_ui_click' || data.interaction?.trusted_event !== true) throw Error('human_click_required');
      if (data.payload_hash !== expectedHash) throw Error('payload_hash_mismatch');
      const t = now();
      const body = {
        version: 1, receipt_id: 'hclick-' + randomUUID(), case_id: p.case_id, actor: 'direccion@aurumarquitectos.com',
        proposal_id: p.request_id, action: actionOf(p), base_version: baseVersionOf(p),
        payload_hash: expectedHash, channel: 'human_ui_click',
        issued_at: new Date(t).toISOString(), expires_at: new Date(t + 120000).toISOString(),
        nonce: randomBytes(16).toString('hex')
      };
      const signature = sign(body);
      const human_receipt = {...body, signature};
      issued.set(body.receipt_id, {receipt: structuredClone(human_receipt), signature, used: false});
      return {ok: true, proposal_id: p.request_id, payload_hash: expectedHash, human_receipt};
    }
    if (route === '/board/apply') {
      const r = data.human_receipt;
      if (!r) throw Error('human_click_required');
      if (consumed.has(r.receipt_id)) throw Error('human_receipt_reused');
      const stored = issued.get(r.receipt_id);
      if (!stored || sign(r) !== stored.signature || stableJson(r) !== stableJson(stored.receipt)) throw Error('invalid_human_receipt');
      if (stored.used) throw Error('human_receipt_reused');
      if (now() >= Date.parse(stored.receipt.expires_at)) throw Error('human_receipt_expired');
      if (stored.receipt.proposal_id !== p.request_id || stored.receipt.action !== actionOf(p)) throw Error('human_receipt_mismatch');
      if (stored.receipt.base_version !== baseVersionOf(p)) throw Error('board_changed');
      if (data.payload_hash !== expectedHash || stored.receipt.payload_hash !== expectedHash) throw Error('payload_hash_mismatch');
      if (data.payload !== undefined && createHash('sha256').update(stableJson(data.payload), 'utf8').digest('hex') !== expectedHash) throw Error('payload_hash_mismatch');
      stored.used = true; consumed.add(r.receipt_id);
      const t = now();
      const human_approval = {
        version: 1, receipt_id: r.receipt_id, proposal_id: p.request_id,
        action: stored.receipt.action, base_version: stored.receipt.base_version,
        payload_hash: expectedHash, channel: 'human_ui_click',
        issued_at: r.issued_at, expires_at: r.expires_at,
        consumed_at: new Date(t).toISOString(), nonce: r.nonce, signature: stored.signature
      };
      const authorized = {
        ...structuredClone(p), payload_hash: expectedHash, user_confirmed: true,
        human_approval, apply_requested_at: new Date(t).toISOString(), apply_expires_at: new Date(t + 120000).toISOString()
      };
      proposals.set(p.request_id, authorized);
      return {ok: true, request_id: p.request_id, proposal_id: p.request_id, payload_hash: expectedHash, estado: 'confirmation_pending', human_approval, proposal: authorized};
    }
    throw Error('invalid_request');
  }
  return {request, calls, hashOf};
}

function patrimonialFixture() {
  const board = {
    case_id: 'gaston-madrid', scenario_id: 'esc-base', revision: 'rev-1',
    confirmed: true, pending: false
  };
  const proposal = {
    request_id: 'board-' + 'a'.repeat(48),
    case_id: 'gaston-madrid', scenario_id: 'esc-base', revision: 'rev-1',
    motivo: 'Ajuste renta propuesto por voz',
    cambios: [{campo: 'inRenta', label: 'Renta', antes: 15000, valor: 18500}],
    user_confirmed: false
  };
  const link = {board_case_id: 'ptm-gaston', origin: 'https://yodesarrollomx.github.io', bridge: true};
  return {board, proposal, link};
}

function verticalFixture() {
  const capability = {
    schema: 2, read: true, write: true, max_volumes: 16,
    allocation_modes: ['preserve', 'built_area'],
    shared_resources: [{id: 'shared-parking', label: 'Estacionamiento compartido'}],
    fields: structuredClone(schema['x-native-fields'])
  };
  const rows = Array.from({length: 2}, (_, i) => ({
    id: 'body-' + i,
    values: Object.fromEntries(capability.fields.map(f => [f.id, f.type === 'text' ? 'Torre ' + (i + 1) : f.derived ? null : Math.max(f.min || 0, 1)]))
  }));
  const before = {schema: 2, count: 2, shared_allocation_mode: 'preserve', volumes: rows};
  const volumes = {
    schema: 2, count: 2, shared_allocation_mode: 'preserve',
    volumes: rows.map(row => ({id: row.id, values: Object.fromEntries(capability.fields.filter(f => f.writable).map(f => [f.id, row.values[f.id]]))}))
  };
  volumes.volumes[0].values.residential_levels = 7;
  const board = {
    case_id: 'torre-ruisenor', scenario_id: 'epdf30sep', revision: 'rev-v1',
    confirmed: true, pending: false, metadata: {model_type: 'vertical'},
    version_context: {read_only: true}, capabilities: {volumes: capability}, volumes: before
  };
  const link = {board_case_id: 'ptmrgilxy0i92x4', origin: 'https://yodesarrollomx.github.io', bridge: true};
  const proposal = {
    kind: 'native_volumes',
    request_id: 'board-volumes-' + 'c'.repeat(48),
    case_id: board.case_id, board_case_id: link.board_case_id,
    scenario_id: board.scenario_id, revision: board.revision, base_revision: board.revision,
    motivo: 'Subir Torre 1 a 7 niveles',
    before_volumes: structuredClone(before), volumes: structuredClone(volumes),
    user_confirmed: false
  };
  return {board, proposal, link};
}

test('E-011 Portal Negativa 1: voz/eventos/polling nunca auto-disparan yod:ppp:apply y clic no confiable es rechazado', async () => {
  const {authorizeHumanProposalApply} = await loadWorkspace();
  const {computeProposalPayloadHash} = await loadStation();
  let time = Date.parse('2026-12-17T16:30:00Z');
  const f = patrimonialFixture();
  f.proposal.payload_hash = await computeProposalPayloadHash(f.proposal);
  const srv = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});

  // (a) No click event or synthetic untrusted click (isTrusted: false) -> REJECTED before any HTTP call.
  for (const badEvent of [null, undefined, {}, {type: 'click', isTrusted: false}, {type: 'voice', isTrusted: true}]) {
    await assert.rejects(
      () => authorizeHumanProposalApply({board: f.board, proposal: f.proposal, link: f.link, clickEvent: badEvent, request: srv.request, now: () => time}),
      /human_click_required/
    );
  }
  assert.equal(srv.calls.length, 0, 'Untrusted/voice events must never hit /board/human-approval or /board/apply');

  // (b) Production dispatchRequested() block in agent-workspace-core.mjs NEVER calls applyProposal() or posts yod:ppp:apply even when a proposal exists on poll/state.
  const start = workspaceSource.indexOf(' function dispatchRequested()');
  const end = workspaceSource.indexOf(' function paintProposals()', start);
  assert.ok(start > 0 && end > start);
  const dispatchBlock = workspaceSource.slice(start, end);
  const codeOnly = dispatchBlock.replace(/\/\/[^\n]*/g, '');
  assert.equal(codeOnly.includes('applyProposal'), false, 'dispatchRequested code must never auto-call applyProposal');
  assert.equal(codeOnly.includes('yod:ppp:apply'), false, 'dispatchRequested code must never post yod:ppp:apply');
  let autoApplyCalls = 0, reconcileCalls = 0;
  const runDispatch = vm.runInNewContext('(function(){' + dispatchBlock + 'return dispatchRequested;})()', {
    active: true, tab: 'ppp', receipts: {size: 0, has: () => false}, application: null,
    proposals: [{...f.proposal, apply_requested_at: new Date(time - 1000).toISOString(), apply_expires_at: new Date(time + 119000).toISOString()}],
    nativeRecovery: {lookupNeeded: () => false, writeAllowed: () => true},
    applyProposal: () => { autoApplyCalls++; },
    reconcileNative: () => { reconcileCalls++; }
  });
  runDispatch();
  assert.equal(autoApplyCalls, 0, 'dispatchRequested must never auto-invoke applyProposal');
  assert.equal(reconcileCalls, 0);

  // (c) Production postBoard() refuses to post yod:ppp:apply when human_approval is missing or forged.
  const pbStart = workspaceSource.indexOf(' function postBoard(');
  const pbEnd = workspaceSource.indexOf(' async function applyProposal(', pbStart);
  assert.ok(pbStart > 0 && pbEnd > pbStart);
  const {isValidHumanApproval} = await loadStation();
  const posted = [];
  const postBoard = vm.runInNewContext('(function(){' + workspaceSource.slice(pbStart, pbEnd) + 'return postBoard;})()', {
    isValidHumanApproval,
    frame: {contentWindow: {postMessage: (msg, origin) => posted.push({msg, origin})}},
    selected: {case_id: f.board.case_id, ppp: {scenario_id: f.board.scenario_id}},
    boardLink: f.link,
    nonce: 'nonce-1',
    getSelection: () => ({case_id: f.board.case_id})
  });
  assert.equal(postBoard('yod:ppp:apply', {proposal: f.proposal}), false);
  assert.equal(postBoard('yod:ppp:apply', {proposal: {...f.proposal, user_confirmed: true}}), false);
  assert.equal(posted.length, 0, 'postBoard must block yod:ppp:apply without verified human_approval');
});

test('E-011 Portal Negativa 2: recibo alterado en proposal_id o hash/diff alterado es rechazado antes de yod:ppp:apply', async () => {
  const {authorizeHumanProposalApply} = await loadWorkspace();
  const {computeProposalPayloadHash} = await loadStation();
  let time = Date.parse('2026-12-17T16:35:00Z');
  const f = patrimonialFixture();
  f.proposal.payload_hash = await computeProposalPayloadHash(f.proposal);

  // (a) Proposal payload tampered locally after server sent payload_hash -> rejected before network call.
  const tamperedLocal = structuredClone(f.proposal);
  tamperedLocal.cambios[0].valor = 99999;
  const srv1 = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({board: f.board, proposal: tamperedLocal, link: f.link, clickEvent: {type: 'click', isTrusted: true}, request: srv1.request, now: () => time}),
    /payload_hash_mismatch/
  );
  assert.equal(srv1.calls.length, 0);

  // (b) Server returns receipt for a different proposal_id -> rejected before /board/apply.
  const srv2 = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: async (route, data) => {
        const res = await srv2.request(route, data);
        if (route === '/board/human-approval') return {...res, human_receipt: {...res.human_receipt, proposal_id: 'board-' + '9'.repeat(48)}};
        return res;
      },
      now: () => time
    }),
    /invalid_human_receipt/
  );
  assert.equal(srv2.calls.length, 1, 'Must abort before calling /board/apply on mismatched receipt');

  // (c) Server alters diff content in /board/apply response -> rejected by client SHA-256 verification before yod:ppp:apply!
  const srv3 = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: async (route, data) => {
        const res = await srv3.request(route, data);
        if (route === '/board/apply') {
          const mutated = structuredClone(res);
          mutated.proposal.cambios[0].valor = 77777;
          return mutated;
        }
        return res;
      },
      now: () => time
    }),
    /payload_hash_mismatch/
  );
});

test('E-011 Portal Positiva: clic humano real ligado al SHA-256 exacto autoriza y despacha yod:ppp:apply (estándar y volúmenes nativos)', async () => {
  const {authorizeHumanProposalApply, proposalState} = await loadWorkspace();
  const {computeProposalPayloadHash, isValidHumanApproval} = await loadStation();
  let time = Date.parse('2026-12-17T16:40:00Z');

  for (const f of [patrimonialFixture(), verticalFixture()]) {
    // Verify client SHA-256 matches server canonical SHA-256 byte-for-byte.
    const srv = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
    const clientHash = await computeProposalPayloadHash(f.proposal);
    assert.equal(clientHash, srv.hashOf(f.proposal));
    f.proposal.payload_hash = clientHash;

    // Draft proposal is ready for human review & explicit click.
    assert.equal(proposalState(f.board, f.proposal, null, f.link, time), 'ready');

    // Real trusted click completes /board/human-approval -> /board/apply -> verified human_approval.
    const authorized = await authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: srv.request, now: () => time
    });
    assert.deepEqual(srv.calls.map(c => c.route), ['/board/human-approval', '/board/apply']);
    assert.equal(authorized.payload_hash, clientHash);
    assert.equal(authorized.proposal.user_confirmed, true);
    assert.equal(isValidHumanApproval(authorized.human_approval, authorized.proposal, clientHash, {now: time, checkExpiry: true}), true);

    // postBoard accepts yod:ppp:apply ONLY with the verified human_approval!
    const pbStart = workspaceSource.indexOf(' function postBoard(');
    const pbEnd = workspaceSource.indexOf(' async function applyProposal(', pbStart);
    const posted = [];
    const postBoard = vm.runInNewContext('(function(){' + workspaceSource.slice(pbStart, pbEnd) + 'return postBoard;})()', {
      isValidHumanApproval,
      frame: {contentWindow: {postMessage: (msg, origin) => posted.push({msg, origin})}},
      selected: {case_id: f.board.case_id, ppp: {scenario_id: f.board.scenario_id}},
      boardLink: f.link,
      nonce: 'nonce-1',
      getSelection: () => ({case_id: f.board.case_id})
    });
    const outbound = f.proposal.kind === 'native_volumes' ? authorized.proposal : {...authorized.proposal, case_id: f.link.board_case_id};
    assert.equal(postBoard('yod:ppp:apply', {proposal: outbound, human_approval: authorized.human_approval}), true);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].msg.type, 'yod:ppp:apply');
    assert.equal(posted[0].msg.human_approval.payload_hash, clientHash);
    assert.equal(posted[0].msg.human_approval.proposal_id, f.proposal.request_id);
    assert.equal(posted[0].msg.human_approval.action, f.proposal.kind === 'native_volumes' ? 'ppp_apply_native_volumes' : 'ppp_apply_adjustment');
    assert.equal(posted[0].msg.human_approval.base_version, f.proposal.base_revision || f.proposal.revision);
  }
});

test('E-011 Portal R-24 + S04/S10: serialización canónica (llaves desordenadas vs tipo/valor/array) y rechazo por action/base_version alterados', async () => {
  const {canonicalJson, computeProposalPayloadHash, isValidHumanReceipt, isValidHumanApproval} = await loadStation();
  const {authorizeHumanProposalApply} = await loadWorkspace();
  let time = Date.parse('2026-12-17T16:45:00Z');
  const f = patrimonialFixture();

  // R-24: Same semantic proposal with different object key order -> IDENTICAL canonical JSON & SHA-256.
  const reordered = {
    cambios: [{valor: 18500, antes: 15000, campo: 'inRenta', label: 'Renta'}],
    motivo: f.proposal.motivo,
    revision: f.proposal.revision,
    scenario_id: f.proposal.scenario_id,
    case_id: f.proposal.case_id,
    request_id: f.proposal.request_id,
    extra_undefined: undefined
  };
  const h1 = await computeProposalPayloadHash(f.proposal);
  const h2 = await computeProposalPayloadHash(reordered);
  assert.equal(h1, h2, 'Different object key order MUST yield identical SHA-256');
  assert.equal(canonicalJson({b: 2, a: 1, ignored: undefined}), canonicalJson({a: 1, b: 2}));

  // R-24: Value change, type change (number vs string), or array order change -> DISTINCT SHA-256.
  const diffValue = {...structuredClone(f.proposal), cambios: [{campo: 'inRenta', antes: 15000, valor: 18501}]};
  const diffType = {...structuredClone(f.proposal), cambios: [{campo: 'inRenta', antes: 15000, valor: '18500'}]};
  assert.notEqual(await computeProposalPayloadHash(diffValue), h1);
  assert.notEqual(await computeProposalPayloadHash(diffType), h1);
  const twoA = {...structuredClone(f.proposal), cambios: [{campo: 'inRenta', antes: 15000, valor: 18500}, {campo: 'inCapRate', antes: 8, valor: 9}]};
  const twoB = {...structuredClone(f.proposal), cambios: [{campo: 'inCapRate', antes: 8, valor: 9}, {campo: 'inRenta', antes: 15000, valor: 18500}]};
  assert.notEqual(await computeProposalPayloadHash(twoA), await computeProposalPayloadHash(twoB), 'Array order change MUST yield distinct SHA-256');

  // S04/S10: Receipt or approval with mismatched action or base_version MUST be rejected client-side.
  f.proposal.payload_hash = h1;
  const srv = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: async (route, data) => {
        const res = await srv.request(route, data);
        if (route === '/board/human-approval') return {...res, human_receipt: {...res.human_receipt, action: 'ppp_apply_native_volumes'}};
        return res;
      },
      now: () => time
    }),
    /invalid_human_receipt/
  );
  const srv2 = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: async (route, data) => {
        const res = await srv2.request(route, data);
        if (route === '/board/human-approval') return {...res, human_receipt: {...res.human_receipt, base_version: 'rev-old'}};
        return res;
      },
      now: () => time
    }),
    /invalid_human_receipt/
  );
  // Direct helper assertions for action & base_version binding.
  const srv3 = createHumanApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  const okRes = await authorizeHumanProposalApply({
    board: f.board, proposal: f.proposal, link: f.link,
    clickEvent: {type: 'click', isTrusted: true},
    request: srv3.request, now: () => time
  });
  assert.equal(isValidHumanApproval({...okRes.human_approval, base_version: 'rev-other'}, okRes.proposal, h1, {now: time}), false);
  assert.equal(isValidHumanApproval({...okRes.human_approval, action: 'ppp_apply_native_volumes'}, okRes.proposal, h1, {now: time}), false);
  assert.equal(isValidHumanReceipt({version: 1}, f.proposal, h1, {now: time}), false);
});
