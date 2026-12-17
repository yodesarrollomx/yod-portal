'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash, createHmac, generateKeyPairSync, randomBytes, randomUUID, sign: cryptoSign, verify: cryptoVerify} = require('node:crypto');
const schema = require('../docs/arquitectura/ppp-volumenes-nativos.schema.json');

const loadStation = () => import('../despacho3d/project-station.mjs');
const loadWorkspace = () => import('../despacho3d/agent-workspace-core.mjs');
const workspaceSource = fs.readFileSync(path.join(__dirname, '../despacho3d/agent-workspace-core.mjs'), 'utf8');

const ORIGIN = 'https://yod-portal.pages.dev';
const RP_ID = 'yod-portal.pages.dev';
const CRED_ID = 'cred-portal-dir-p256-01';
const EC_KEYPAIR = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(v => v === undefined ? 'null' : stableJson(v)).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

// Real ECDSA P-256 WebAuthn Level 2 authenticator simulator (UP=1, UV=1, monotonic signCount, real ECDSA signature).
function makeRealWebAuthnGetter({keyPair = EC_KEYPAIR, credentialId = CRED_ID, origin = ORIGIN, flags = 0x05} = {}) {
  let signCount = 0;
  return async ({publicKey}) => {
    assert.equal(publicKey.userVerification, 'required');
    assert.ok(publicKey.challenge instanceof Uint8Array && publicKey.challenge.length >= 16);
    signCount++;
    const challengeB64u = Buffer.from(publicKey.challenge).toString('base64url');
    const clientDataBytes = Buffer.from(JSON.stringify({type: 'webauthn.get', challenge: challengeB64u, origin, crossOrigin: false}), 'utf8');
    const authData = Buffer.alloc(37);
    createHash('sha256').update(publicKey.rpId, 'utf8').digest().copy(authData, 0);
    authData[32] = flags;
    authData.writeUInt32BE(signCount, 33);
    const sig = cryptoSign('sha256', Buffer.concat([authData, createHash('sha256').update(clientDataBytes).digest()]), keyPair.privateKey);
    return {
      id: credentialId,
      rawId: Buffer.from(credentialId, 'base64url'),
      response: {
        clientDataJSON: new Uint8Array(clientDataBytes),
        authenticatorData: new Uint8Array(authData),
        signature: new Uint8Array(sig)
      }
    };
  };
}

// Minimal independent server simulator implementing the exact R2 E-011 WebAuthn challenge + approval + apply contract.
function createWebAuthnApprovalServer({now, proposals}) {
  const secret = randomBytes(32);
  const challenges = new Map();
  const issued = new Map();
  const consumed = new Set();
  let lastSignCount = 0;
  const actionOf = p => p.kind === 'native_volumes' ? 'ppp_apply_native_volumes' : 'ppp_apply_adjustment';
  const baseVersionOf = p => p.base_version || p.base_revision || p.revision;
  const boardCaseIdOf = p => p.board_case_id || p.case_id;
  const hashOf = p => {
    const body = p.kind === 'native_volumes'
      ? {action: 'ppp_apply_native_volumes', base_version: baseVersionOf(p), board_case_id: p.board_case_id, case_id: p.case_id, kind: 'native_volumes', motivo: p.motivo ?? '', scenario_id: p.scenario_id, before_volumes: p.before_volumes, volumes: p.volumes}
      : {action: 'ppp_apply_adjustment', base_version: baseVersionOf(p), board_case_id: boardCaseIdOf(p), case_id: p.case_id, kind: 'board_adjustment', motivo: p.motivo ?? '', scenario_id: p.scenario_id, cambios: (p.cambios || []).map(c => ({campo: c.campo, antes: c.antes, valor: c.valor}))};
    return createHash('sha256').update(stableJson(body), 'utf8').digest('hex');
  };
  const sign = r => createHmac('sha256', secret).update('yod-human-webauthn-v2.' + stableJson({
    version: r.version, receipt_id: r.receipt_id, case_id: r.case_id, board_case_id: r.board_case_id,
    scenario_id: r.scenario_id, actor: r.actor, proposal_id: r.proposal_id, action: r.action,
    base_version: r.base_version, payload_hash: r.payload_hash, channel: r.channel,
    credential_id: r.credential_id, challenge_id: r.challenge_id, sign_count: r.sign_count,
    issued_at: r.issued_at, expires_at: r.expires_at, nonce: r.nonce
  }), 'utf8').digest('hex');

  const calls = [];
  async function request(route, data) {
    calls.push({route, data: structuredClone(data)});
    const p = proposals.get(data.proposal_id);
    if (!p) throw Error('proposal_unavailable');
    const expectedHash = hashOf(p);
    if (route === '/board/human-approval/challenge') {
      if (data.payload_hash !== expectedHash) throw Error('payload_hash_mismatch');
      const t = now();
      const entry = {
        challenge_id: 'hchal-' + randomUUID(),
        challenge: randomBytes(32).toString('base64url'),
        rp_id: RP_ID,
        proposal_id: p.request_id,
        payload_hash: expectedHash,
        expires_at: new Date(t + 60000).toISOString(),
        used: false
      };
      challenges.set(entry.challenge_id, entry);
      return {ok: true, ...entry, allow_credentials: [CRED_ID]};
    }
    if (route === '/board/human-approval') {
      if (data.interaction) throw Error('human_presence_proof_required');
      const chal = challenges.get(data.challenge_id);
      if (!chal || chal.used) throw Error('human_challenge_reused');
      chal.used = true;
      const wa = data.webauthn;
      if (!wa) throw Error('human_presence_proof_required');
      const cdBytes = Buffer.from(wa.clientDataJSON, 'base64url');
      const cd = JSON.parse(cdBytes.toString('utf8'));
      if (cd.type !== 'webauthn.get' || cd.challenge !== chal.challenge || cd.origin !== ORIGIN) throw Error('webauthn_invalid_assertion');
      const authData = Buffer.from(wa.authenticatorData, 'base64url');
      if (!authData.subarray(0, 32).equals(createHash('sha256').update(RP_ID, 'utf8').digest())) throw Error('webauthn_rpid_mismatch');
      if ((authData[32] & 0x05) !== 0x05) throw Error('webauthn_user_verification_required');
      const sc = authData.readUInt32BE(33);
      if (sc <= lastSignCount) throw Error('webauthn_sign_count_rollback');
      const valid = cryptoVerify('sha256', Buffer.concat([authData, createHash('sha256').update(cdBytes).digest()]), EC_KEYPAIR.publicKey, Buffer.from(wa.signature, 'base64url'));
      if (!valid) throw Error('webauthn_signature_invalid');
      lastSignCount = sc;
      const t = now();
      const body = {
        version: 2, receipt_id: 'hclick-' + randomUUID(), case_id: p.case_id, board_case_id: boardCaseIdOf(p),
        scenario_id: p.scenario_id, actor: 'direccion@aurumarquitectos.com',
        proposal_id: p.request_id, action: actionOf(p), base_version: baseVersionOf(p),
        payload_hash: expectedHash, channel: 'webauthn_l2', credential_id: wa.credential_id,
        challenge_id: chal.challenge_id, sign_count: sc,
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
      if (!r || r.channel !== 'webauthn_l2') throw Error('human_presence_proof_required');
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
        version: 2, receipt_id: r.receipt_id, case_id: r.case_id, board_case_id: r.board_case_id,
        scenario_id: r.scenario_id, proposal_id: p.request_id,
        action: stored.receipt.action, base_version: stored.receipt.base_version,
        payload_hash: expectedHash, channel: 'webauthn_l2', credential_id: r.credential_id,
        challenge_id: r.challenge_id, sign_count: r.sign_count,
        issued_at: r.issued_at, expires_at: r.expires_at,
        consumed_at: new Date(t).toISOString(), nonce: r.nonce, signature: stored.signature
      };
      const authorized = {
        ...structuredClone(p), board_case_id: boardCaseIdOf(p), payload_hash: expectedHash, user_confirmed: true,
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
    case_id: 'gaston-madrid', board_case_id: 'ptm-gaston', scenario_id: 'esc-base', revision: 'rev-1',
    confirmed: true, pending: false
  };
  const proposal = {
    request_id: 'board-' + 'a'.repeat(48),
    case_id: 'gaston-madrid', board_case_id: 'ptm-gaston', scenario_id: 'esc-base', revision: 'rev-1',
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
    case_id: 'torre-ruisenor', board_case_id: 'ptmrgilxy0i92x4', scenario_id: 'epdf30sep', revision: 'rev-v1',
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

test('E-011 Portal R2-01 Negativa 1: voz/eventos/polling nunca auto-disparan yod:ppp:apply y ausencia de WebAuthn o clic no confiable es rechazada', async () => {
  const {authorizeHumanProposalApply} = await loadWorkspace();
  const {computeProposalPayloadHash, isValidHumanApproval} = await loadStation();
  let time = Date.parse('2026-12-17T16:30:00Z');
  const f = patrimonialFixture();
  f.proposal.payload_hash = await computeProposalPayloadHash(f.proposal);
  const srv = createWebAuthnApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  const getCredential = makeRealWebAuthnGetter();

  for (const badEvent of [null, undefined, {}, {type: 'click', isTrusted: false}, {type: 'voice', isTrusted: true}]) {
    await assert.rejects(
      () => authorizeHumanProposalApply({board: f.board, proposal: f.proposal, link: f.link, clickEvent: badEvent, request: srv.request, getCredential, now: () => time}),
      /human_click_required/
    );
  }
  assert.equal(srv.calls.length, 0);

  // Without WebAuthn getCredential (e.g. voice or headless without authenticator), fails closed!
  await assert.rejects(
    () => authorizeHumanProposalApply({board: f.board, proposal: f.proposal, link: f.link, clickEvent: {type: 'click', isTrusted: true}, request: srv.request, getCredential: null, now: () => time}),
    /human_presence_proof_required/
  );
  assert.equal(srv.calls.length, 0);

  // Legacy fake human_ui_click approval is REJECTED by isValidHumanApproval & postBoard!
  assert.equal(isValidHumanApproval({version: 1, channel: 'human_ui_click', receipt_id: 'hclick-' + randomUUID()}, f.proposal, f.proposal.payload_hash), false);

  // dispatchRequested() NEVER auto-invokes applyProposal or yod:ppp:apply.
  const start = workspaceSource.indexOf(' function dispatchRequested()');
  const end = workspaceSource.indexOf(' function paintProposals()', start);
  const dispatchBlock = workspaceSource.slice(start, end);
  const codeOnly = dispatchBlock.replace(/\/\/[^\n]*/g, '');
  assert.equal(codeOnly.includes('applyProposal'), false);
  assert.equal(codeOnly.includes('yod:ppp:apply'), false);
  let autoApplyCalls = 0;
  const runDispatch = vm.runInNewContext('(function(){' + dispatchBlock + 'return dispatchRequested;})()', {
    active: true, tab: 'ppp', receipts: {size: 0, has: () => false}, application: null,
    proposals: [{...f.proposal, apply_requested_at: new Date(time - 1000).toISOString(), apply_expires_at: new Date(time + 119000).toISOString()}],
    nativeRecovery: {lookupNeeded: () => false, writeAllowed: () => true},
    applyProposal: () => { autoApplyCalls++; },
    reconcileNative: () => {}
  });
  runDispatch();
  assert.equal(autoApplyCalls, 0);

  // postBoard refuses yod:ppp:apply without verified WebAuthn L2 human_approval.
  const pbStart = workspaceSource.indexOf(' function postBoard(');
  const pbEnd = workspaceSource.indexOf(' async function applyProposal(', pbStart);
  const posted = [];
  const postBoard = vm.runInNewContext('(function(){' + workspaceSource.slice(pbStart, pbEnd) + 'return postBoard;})()', {
    isValidHumanApproval,
    frame: {contentWindow: {postMessage: (msg, origin) => posted.push({msg, origin})}},
    selected: {case_id: f.board.case_id, ppp: {scenario_id: f.board.scenario_id}},
    boardLink: f.link, nonce: 'nonce-1', getSelection: () => ({case_id: f.board.case_id})
  });
  assert.equal(postBoard('yod:ppp:apply', {proposal: f.proposal}), false);
  assert.equal(posted.length, 0);
});

test('E-011 Portal Negativa 2: payload alterado, recibo alterado o hash manipulado es rechazado antes de yod:ppp:apply', async () => {
  const {authorizeHumanProposalApply} = await loadWorkspace();
  const {computeProposalPayloadHash} = await loadStation();
  let time = Date.parse('2026-12-17T16:35:00Z');
  const f = patrimonialFixture();
  f.proposal.payload_hash = await computeProposalPayloadHash(f.proposal);

  // (a) Local tamper before network call.
  const tamperedLocal = structuredClone(f.proposal);
  tamperedLocal.cambios[0].valor = 99999;
  const srv1 = createWebAuthnApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({board: f.board, proposal: tamperedLocal, link: f.link, clickEvent: {type: 'click', isTrusted: true}, request: srv1.request, getCredential: makeRealWebAuthnGetter(), now: () => time}),
    /payload_hash_mismatch/
  );
  assert.equal(srv1.calls.length, 0);

  // (b) Server returns receipt with mismatched proposal_id or board_case_id -> rejected before /board/apply!
  for (const patch of [{proposal_id: 'board-' + '9'.repeat(48)}, {board_case_id: 'ptm-other'}, {action: 'ppp_apply_native_volumes'}, {base_version: 'rev-old'}]) {
    const srv = createWebAuthnApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
    await assert.rejects(
      () => authorizeHumanProposalApply({
        board: f.board, proposal: f.proposal, link: f.link,
        clickEvent: {type: 'click', isTrusted: true},
        getCredential: makeRealWebAuthnGetter(),
        request: async (route, data) => {
          const res = await srv.request(route, data);
          if (route === '/board/human-approval') return {...res, human_receipt: {...res.human_receipt, ...patch}};
          return res;
        },
        now: () => time
      }),
      /invalid_human_receipt/
    );
    assert.deepEqual(srv.calls.map(c => c.route), ['/board/human-approval/challenge', '/board/human-approval']);
  }

  // (c) Server alters diff content in /board/apply response -> rejected by client SHA-256 verification!
  const srv3 = createWebAuthnApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
  await assert.rejects(
    () => authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      getCredential: makeRealWebAuthnGetter(),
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

test('E-011 Portal R2-01 Positiva: WebAuthn Level 2 real (ECDSA P-256) autoriza y despacha yod:ppp:apply (estándar y volúmenes nativos)', async () => {
  const {authorizeHumanProposalApply, proposalState} = await loadWorkspace();
  const {computeProposalPayloadHash, isValidHumanApproval} = await loadStation();
  let time = Date.parse('2026-12-17T16:40:00Z');

  for (const f of [patrimonialFixture(), verticalFixture()]) {
    const srv = createWebAuthnApprovalServer({now: () => time, proposals: new Map([[f.proposal.request_id, structuredClone(f.proposal)]])});
    const clientHash = await computeProposalPayloadHash(f.proposal);
    assert.equal(clientHash, srv.hashOf(f.proposal));
    f.proposal.payload_hash = clientHash;

    assert.equal(proposalState(f.board, f.proposal, null, f.link, time), 'ready');

    const authorized = await authorizeHumanProposalApply({
      board: f.board, proposal: f.proposal, link: f.link,
      clickEvent: {type: 'click', isTrusted: true},
      request: srv.request,
      getCredential: makeRealWebAuthnGetter(),
      now: () => time
    });
    assert.deepEqual(srv.calls.map(c => c.route), ['/board/human-approval/challenge', '/board/human-approval', '/board/apply']);
    assert.equal(authorized.payload_hash, clientHash);
    assert.equal(authorized.human_approval.channel, 'webauthn_l2');
    assert.equal(authorized.human_approval.board_case_id, f.link.board_case_id);
    assert.equal(isValidHumanApproval(authorized.human_approval, authorized.proposal, clientHash, {now: time, checkExpiry: true}), true);

    const pbStart = workspaceSource.indexOf(' function postBoard(');
    const pbEnd = workspaceSource.indexOf(' async function applyProposal(', pbStart);
    const posted = [];
    const postBoard = vm.runInNewContext('(function(){' + workspaceSource.slice(pbStart, pbEnd) + 'return postBoard;})()', {
      isValidHumanApproval,
      frame: {contentWindow: {postMessage: (msg, origin) => posted.push({msg, origin})}},
      selected: {case_id: f.board.case_id, ppp: {scenario_id: f.board.scenario_id}},
      boardLink: f.link, nonce: 'nonce-1', getSelection: () => ({case_id: f.board.case_id})
    });
    const outbound = f.proposal.kind === 'native_volumes'
      ? authorized.proposal
      : {...authorized.proposal, agent_case_id: authorized.proposal.case_id, board_case_id: f.link.board_case_id, case_id: f.link.board_case_id};
    assert.equal(postBoard('yod:ppp:apply', {proposal: outbound, human_approval: authorized.human_approval}), true);
    assert.equal(posted.length, 1);
    assert.equal(posted[0].msg.human_approval.channel, 'webauthn_l2');
    assert.equal(posted[0].msg.human_approval.payload_hash, clientHash);
  }
});

test('E-011 Portal R2-03 + R2-04: board_case_id en hash y conformidad estricta RFC 8785 (llaves duplicadas, Unicode solitario, no finitos)', async () => {
  const {canonicalJson, parseCanonicalJsonStrict, computeProposalPayloadHash} = await loadStation();
  const f = patrimonialFixture();

  // R2-03: Changing board_case_id changes canonical SHA-256 for standard proposals too!
  const h1 = await computeProposalPayloadHash(f.proposal);
  const hOtherBoard = await computeProposalPayloadHash({...f.proposal, board_case_id: 'ptm-other-board'});
  assert.notEqual(h1, hOtherBoard);

  // R2-04: Object key order invariant; value/type/array order sensitive; -0 -> 0.
  const reordered = {
    cambios: [{valor: 18500, antes: 15000, campo: 'inRenta', label: 'Renta'}],
    motivo: f.proposal.motivo, revision: f.proposal.revision, scenario_id: f.proposal.scenario_id,
    board_case_id: f.proposal.board_case_id, case_id: f.proposal.case_id, request_id: f.proposal.request_id, ignored: undefined
  };
  assert.equal(await computeProposalPayloadHash(reordered), h1);
  assert.equal(canonicalJson(-0), '0');
  assert.throws(() => canonicalJson(NaN), /invalid_json_number/);
  assert.throws(() => canonicalJson(Infinity), /invalid_json_number/);
  assert.throws(() => canonicalJson({s: '\uD800'}), /invalid_json_unicode/);

  // R2-04: Duplicate JSON keys, lone surrogates, and overflow numbers rejected strictly!
  assert.throws(() => parseCanonicalJsonStrict('{"a":1,"a":2}'), /duplicate_json_key/);
  assert.throws(() => parseCanonicalJsonStrict('{"\\u0061":1,"a":2}'), /duplicate_json_key/);
  assert.throws(() => parseCanonicalJsonStrict('{"s":"\\uD800"}'), /invalid_json_unicode/);
  assert.throws(() => parseCanonicalJsonStrict('{"s":"\uDFFF"}'), /invalid_json_unicode/);
  assert.throws(() => parseCanonicalJsonStrict('{"n":1e500}'), /invalid_json_number/);
});

test('INT-05 Compatibilidad cruzada de volúmenes: schema y nativeVolumeCapability de Portal 3D coinciden en units_per_level y las 21 columnas', async () => {
  const {nativeVolumeCapability} = await loadStation();
  const fields = schema['x-native-fields'];
  assert.equal(fields.length, 21);
  const upl = fields.find(f => f.id === 'units_per_level');
  assert.ok(upl);
  assert.equal(upl.label, 'Viviendas por planta · promedio');
  const cap = nativeVolumeCapability({
    schema: 2, read: true, write: true, max_volumes: 16,
    allocation_modes: ['preserve', 'built_area'],
    shared_resources: [],
    fields
  });
  assert.ok(cap);
  assert.equal(cap.fields.find(f => f.id === 'units_per_level').label, 'Viviendas por planta · promedio');
  // Reject drifted label (former Cloud mismatch) fail-closed!
  const driftedFields = structuredClone(fields);
  driftedFields.find(f => f.id === 'units_per_level').label = 'Promedio de viviendas por planta';
  assert.equal(nativeVolumeCapability({
    schema: 2, read: true, write: true, max_volumes: 16,
    allocation_modes: ['preserve', 'built_area'],
    shared_resources: [],
    fields: driftedFields
  }), null);
});
