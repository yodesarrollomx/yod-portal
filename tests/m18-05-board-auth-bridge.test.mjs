import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac, generateKeyPairSync} from 'node:crypto';
import {statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {createWorkspace} from '../despacho3d/agent-workspace-core.mjs';
import {createFastLaneClient, FastLaneError} from '../despacho3d/fast-lane.mjs';
import {mountMotoresPresupuesto} from '../os/motores-presupuesto.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PPP_ORIGIN = 'https://yodesarrollomx.github.io';
const CLOUD_ENDPOINT = 'https://yod-synth-cloud.onrender.com';

function makeToken({caseId, sub = 'direccion@aurum.test', channel = 'human_ui', human_approve = true, scopes = undefined} = {}) {
  const now = Date.now();
  const payload = {
    v: 1,
    case_id: caseId,
    sub,
    iat: now,
    exp: now + 300_000,
    jti: 'jti-' + Math.random().toString(16).slice(2),
    channel,
    human_approve,
    ...(scopes ? {scopes} : {})
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', 'c'.repeat(64)).update('yod-fast-v1.' + body).digest('hex');
  return `${body}.${sig}`;
}

function makeFakeElement(tag, doc) {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    value: '',
    type: '',
    name: '',
    src: '',
    href: '',
    title: '',
    alt: '',
    hidden: false,
    disabled: false,
    open: false,
    required: false,
    readOnly: false,
    rows: 0,
    maxLength: 0,
    tabIndex: 0,
    dataset: {},
    children: [],
    parentElement: null,
    classList: {
      toggle() {},
      add() {},
      remove() {}
    },
    get childElementCount() { return this.children.length; },
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        if (typeof n === 'string') {
          this.textContent += n;
        } else {
          n.parentElement = this;
          this.children.push(n);
        }
      }
    },
    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (!n) continue;
        n.parentElement = this;
        this.children.unshift(n);
      }
    },
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      this.append(...nodes);
    },
    remove() {
      this._removed = true;
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter(c => c !== this);
        this.parentElement = null;
      }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); if (k === 'src') this.src = ''; },
    addEventListener(ev, fn) {
      const list = listeners.get(ev) || [];
      list.push(fn);
      listeners.set(ev, list);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (list) listeners.set(ev, list.filter(f => f !== fn));
    },
    dispatch(ev, eventObj = {}) {
      for (const fn of [...(listeners.get(ev) || [])]) fn(eventObj);
    },
    click() { this.dispatch('click', {isTrusted: true, type: 'click', preventDefault() {}}); },
    focus() {},
    contains(node) {
      if (node === this) return true;
      return this.children.some(c => typeof c.contains === 'function' && c.contains(node));
    },
    closest() { return null; },
    findAll(pred) {
      const out = [];
      const walk = node => {
        if (pred(node)) out.push(node);
        for (const c of node.children || []) walk(c);
      };
      walk(this);
      return out;
    },
    querySelectorAll(sel) {
      if (sel.startsWith('[data-tab="')) {
        const val = sel.slice('[data-tab="'.length, -2);
        return this.findAll(n => n.dataset?.tab === val);
      }
      if (sel.startsWith('[data-lazy-error="')) {
        const val = sel.slice('[data-lazy-error="'.length, -2);
        return this.findAll(n => n.getAttribute?.('data-lazy-error') === val);
      }
      if (sel === '.workspace-external-board') {
        return this.findAll(n => String(n.className).includes('workspace-external-board'));
      }
      return [];
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  };
  if (el.tagName === 'IFRAME') {
    el.postedMessages = [];
    el.contentWindow = {
      postMessage(msg, targetOrigin) {
        el.postedMessages.push({msg: structuredClone(msg), targetOrigin, frameRemoved: Boolean(el._removed)});
      }
    };
  }
  return el;
}

function makeFakeDoc() {
  const doc = {
    hidden: false,
    activeElement: null,
    createElement(tag) { return makeFakeElement(tag, doc); }
  };
  return doc;
}

function makeFakeWin({fetchImpl}) {
  const listeners = new Map();
  return {
    location: {href: 'https://yod-portal.pages.dev/despacho3d/', origin: 'https://yod-portal.pages.dev'},
    crypto: globalThis.crypto,
    fetch: fetchImpl,
    open() {},
    addEventListener(ev, fn) {
      const list = listeners.get(ev) || [];
      list.push(fn);
      listeners.set(ev, list);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (list) listeners.set(ev, list.filter(f => f !== fn));
    },
    dispatchEvent(event) {
      for (const fn of [...(listeners.get(event.type) || [])]) fn(event);
    },
    emitMessage(event) {
      for (const fn of [...(listeners.get('message') || [])]) fn(event);
    }
  };
}

function waitTick(ms = 20) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================================
// 1. Parent RPC yod:ppp:verify-approval <-> yod:ppp:verify-approval-result
// ============================================================================
test('1. Puente parent RPC yod:ppp:verify-approval <-> yod:ppp:verify-approval-result (protocolo exacto ppp-board-auth.js + fail-closed)', async () => {
  const doc = makeFakeDoc();
  const container = doc.createElement('div');
  const cloudCalls = [];
  let verifyResponseMode = 'ok';
  let mintChannel = 'human_ui';

  const caseRuisenor = {
    case_id: 'torre-ruisenor',
    name: 'Torre Ruiseñor',
    can_enqueue: true,
    goals: {ready: false},
    ppp: {
      case_id: 'torre-ruisenor',
      board_case_id: 'ptmrgilxy0i92x4',
      scenario_id: 'epdf30sep-sim-1',
      url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=ptmrgilxy0i92x4'
    }
  };
  let selection = caseRuisenor;

  const fetchImpl = async (url, init) => {
    const pathname = new URL(url).pathname;
    const body = init?.body ? JSON.parse(init.body) : {};
    cloudCalls.push({url, pathname, method: init?.method, auth: init?.headers?.Authorization || '', body});
    if (pathname === '/board/state') {
      return Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: []});
    }
    if (pathname === '/board/verify-approval') {
      if (verifyResponseMode === 'already_claimed') {
        return Response.json({ok: false, authorized: false, error: 'write_already_claimed'}, {status: 409});
      }
      return Response.json({
        ok: true,
        authorized: true,
        write_claimed: true,
        claim_write: true,
        claim_id: 'wclaim-001',
        claim_state: 'reserved',
        claim_expires_at: new Date(Date.now() + 30_000).toISOString(),
        execution_id: body.execution_id,
        receipt_id: body.receipt_id,
        proposal_id: body.proposal_id,
        case_id: body.case_id,
        board_case_id: body.board_case_id,
        scenario_id: body.scenario_id,
        action: body.action,
        base_version: body.base_version,
        payload_hash: body.payload_hash
      });
    }
    return Response.json({ok: true});
  };

  const win = makeFakeWin({fetchImpl});
  const transport = {
    async read({case_id}) {
      return {ok: true, case_id, source_revision: 'sr-1', context: {identity: {case_id, name: 'Torre Ruiseñor'}, documents: []}};
    },
    async mintFastSession({case_id}) {
      return {
        ok: true,
        case_id,
        endpoint: CLOUD_ENDPOINT,
        token: makeToken({caseId: case_id, channel: mintChannel, human_approve: mintChannel === 'human_ui'}),
        expires_at: Date.now() + 300_000,
        channel: mintChannel
      };
    },
    onMessage(fn) {
      win.addEventListener('message', fn);
      return () => win.removeEventListener('message', fn);
    },
    dispose() {}
  };

  const ws = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container,
    getSelection: () => selection,
    transport,
    ownsTransport: false,
    win,
    doc
  });

  ws.open(caseRuisenor, 'ppp');
  await waitTick(30);

  const iframes = container.findAll(n => n.tagName === 'IFRAME');
  assert.equal(iframes.length, 1, 'El iframe PPP debe estar montado');
  const frame = iframes[0];

  const validRequest = {
    proposal_id: 'board-volumes-001',
    receipt_id: 'hclick-11111111-1111-4111-8111-111111111111',
    case_id: 'torre-ruisenor',
    board_case_id: 'ptmrgilxy0i92x4',
    scenario_id: 'epdf30sep-sim-1',
    action: 'ppp_apply_native_volumes',
    base_version: 'rev-sim-1',
    payload_hash: 'a'.repeat(64),
    claim_write: true,
    execution_id: 'exec-ruisenor-01'
  };

  // 1a. Valid RPC from matching origin + iframe.contentWindow -> calls Cloud /board/verify-approval & replies exact result
  win.emitMessage({
    origin: PPP_ORIGIN,
    source: frame.contentWindow,
    data: {
      type: 'yod:ppp:verify-approval',
      version: 1,
      rpc_id: 'ppp-auth-1',
      case_id: 'ptmrgilxy0i92x4',
      board_case_id: 'ptmrgilxy0i92x4',
      request: validRequest
    }
  });
  await waitTick(30);

  const verifyCalls = cloudCalls.filter(c => c.pathname === '/board/verify-approval');
  assert.equal(verifyCalls.length, 1);
  assert.deepEqual(verifyCalls[0].body, validRequest);
  assert.match(verifyCalls[0].auth, /^Bearer /);

  const rpcReplies = frame.postedMessages.filter(m => m.msg.type === 'yod:ppp:verify-approval-result');
  assert.equal(rpcReplies.length, 1);
  assert.equal(rpcReplies[0].targetOrigin, PPP_ORIGIN);
  assert.equal(rpcReplies[0].msg.version, 1);
  assert.equal(rpcReplies[0].msg.rpc_id, 'ppp-auth-1');
  assert.equal(rpcReplies[0].msg.result.ok, true);
  assert.equal(rpcReplies[0].msg.result.authorized, true);
  assert.equal(rpcReplies[0].msg.result.write_claimed, true);
  assert.equal(rpcReplies[0].msg.result.claim_state, 'reserved');
  assert.equal(rpcReplies[0].msg.result.claim_id, 'wclaim-001');

  // 1b. Foreign origin & spoofed source are silently ignored (0 Cloud calls, 0 replies)
  const beforeCalls = cloudCalls.filter(c => c.pathname === '/board/verify-approval').length;
  win.emitMessage({
    origin: 'https://evil.example',
    source: frame.contentWindow,
    data: {type: 'yod:ppp:verify-approval', version: 1, rpc_id: 'ppp-auth-evil-origin', case_id: 'ptmrgilxy0i92x4', board_case_id: 'ptmrgilxy0i92x4', request: validRequest}
  });
  win.emitMessage({
    origin: PPP_ORIGIN,
    source: {postMessage() {}},
    data: {type: 'yod:ppp:verify-approval', version: 1, rpc_id: 'ppp-auth-evil-src', case_id: 'ptmrgilxy0i92x4', board_case_id: 'ptmrgilxy0i92x4', request: validRequest}
  });
  await waitTick(20);
  assert.equal(cloudCalls.filter(c => c.pathname === '/board/verify-approval').length, beforeCalls);

  // 1c. Cross-case mismatch replies fail-closed with case_mismatch (0 Cloud calls)
  win.emitMessage({
    origin: PPP_ORIGIN,
    source: frame.contentWindow,
    data: {
      type: 'yod:ppp:verify-approval',
      version: 1,
      rpc_id: 'ppp-auth-cross',
      case_id: 'other-board',
      board_case_id: 'other-board',
      request: {...validRequest, board_case_id: 'other-board'}
    }
  });
  await waitTick(20);
  const crossReply = frame.postedMessages.find(m => m.msg.rpc_id === 'ppp-auth-cross');
  assert.ok(crossReply);
  assert.deepEqual(crossReply.msg.result, {ok: false, authorized: false, error: 'case_mismatch'});
  assert.equal(cloudCalls.filter(c => c.pathname === '/board/verify-approval').length, beforeCalls);

  // 1d. Cloud 409 write_already_claimed propagates fail-closed result cleanly
  verifyResponseMode = 'already_claimed';
  win.emitMessage({
    origin: PPP_ORIGIN,
    source: frame.contentWindow,
    data: {
      type: 'yod:ppp:verify-approval',
      version: 1,
      rpc_id: 'ppp-auth-dup',
      case_id: 'ptmrgilxy0i92x4',
      board_case_id: 'ptmrgilxy0i92x4',
      request: validRequest
    }
  });
  await waitTick(30);
  const dupReply = frame.postedMessages.find(m => m.msg.rpc_id === 'ppp-auth-dup');
  assert.ok(dupReply);
  assert.deepEqual(dupReply.msg.result, {ok: false, authorized: false, error: 'write_already_claimed'});

  ws.dispose();
});

// ============================================================================
// 2. Cercado yod:ppp:fence-claim al cambiar de caso, cerrar puesto y revocar sesión
// ============================================================================
test('2. Cercado yod:ppp:fence-claim se envía inmediatamente al cambiar expediente, cerrar el puesto o revocar sesión', async () => {
  const doc = makeFakeDoc();
  const container = doc.createElement('div');
  let return401OnVerify = false;

  const caseA = {
    case_id: 'caso-alpha',
    name: 'Caso Alpha',
    can_enqueue: true,
    goals: {ready: false},
    ppp: {case_id: 'caso-alpha', board_case_id: 'board-alpha', scenario_id: 'esc-a', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=board-alpha'}
  };
  const caseB = {
    case_id: 'caso-beta',
    name: 'Caso Beta',
    can_enqueue: true,
    goals: {ready: false},
    ppp: {case_id: 'caso-beta', board_case_id: 'board-beta', scenario_id: 'esc-b', url: 'https://yodesarrollomx.github.io/potenciales-yod/patrimonial.html?open=board-beta'}
  };
  let selection = caseA;

  const win = makeFakeWin({
    fetchImpl: async url => {
      const pathname = new URL(url).pathname;
      if (pathname === '/board/verify-approval' && return401OnVerify) {
        return Response.json({ok: false, error: 'unauthorized'}, {status: 401});
      }
      return Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: []});
    }
  });

  const transport = {
    async read({case_id}) {
      return {ok: true, case_id, source_revision: 'sr-1', context: {identity: {case_id, name: case_id}, documents: []}};
    },
    async mintFastSession({case_id}) {
      return {
        ok: true,
        case_id,
        endpoint: CLOUD_ENDPOINT,
        token: makeToken({caseId: case_id, channel: 'human_ui'}),
        expires_at: Date.now() + 300_000,
        channel: 'human_ui'
      };
    },
    onMessage(fn) {
      win.addEventListener('message', fn);
      return () => win.removeEventListener('message', fn);
    },
    dispose() {}
  };

  const ws = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container,
    getSelection: () => selection,
    transport,
    ownsTransport: false,
    win,
    doc
  });

  // 2a. Open case A -> switch to case B -> frame A MUST receive yod:ppp:fence-claim (all: true) BEFORE removal!
  ws.open(caseA, 'ppp');
  await waitTick(25);
  const frameA = container.findAll(n => n.tagName === 'IFRAME')[0];
  assert.ok(frameA);

  selection = caseB;
  ws.open(caseB, 'ppp');
  await waitTick(25);
  const fenceOnSwitch = frameA.postedMessages.find(m => m.msg.type === 'yod:ppp:fence-claim');
  assert.ok(fenceOnSwitch, 'Al cambiar de expediente debe enviarse yod:ppp:fence-claim al iframe anterior');
  assert.deepEqual(fenceOnSwitch.msg, {type: 'yod:ppp:fence-claim', version: 1, all: true});
  assert.equal(fenceOnSwitch.targetOrigin, PPP_ORIGIN);
  assert.equal(fenceOnSwitch.frameRemoved, false, 'yod:ppp:fence-claim debe enviarse ANTES de remover el iframe');

  // 2b. Session revocation (401 on /board/verify-approval) -> frame B receives fence-claim + fail-closed result!
  const frameB = container.findAll(n => n.tagName === 'IFRAME')[0];
  assert.ok(frameB && frameB !== frameA);
  return401OnVerify = true;
  win.emitMessage({
    origin: PPP_ORIGIN,
    source: frameB.contentWindow,
    data: {
      type: 'yod:ppp:verify-approval',
      version: 1,
      rpc_id: 'ppp-auth-revoked',
      case_id: 'board-beta',
      board_case_id: 'board-beta',
      request: {
        proposal_id: 'prop-b',
        receipt_id: 'hclick-22222222-2222-4222-8222-222222222222',
        case_id: 'caso-beta',
        board_case_id: 'board-beta',
        scenario_id: 'esc-b',
        action: 'ppp_apply_adjustment',
        base_version: 'rev-b',
        payload_hash: 'b'.repeat(64),
        claim_write: true,
        execution_id: 'exec-b'
      }
    }
  });
  await waitTick(30);
  const fenceOnRevoke = frameB.postedMessages.find(m => m.msg.type === 'yod:ppp:fence-claim');
  assert.ok(fenceOnRevoke, 'Al detectar revocación 401 debe cercar write-claims activos en el iframe');
  assert.deepEqual(fenceOnRevoke.msg, {type: 'yod:ppp:fence-claim', version: 1, all: true});
  const revokedReply = frameB.postedMessages.find(m => m.msg.rpc_id === 'ppp-auth-revoked');
  assert.ok(revokedReply);
  assert.equal(revokedReply.msg.result.ok, false);
  assert.equal(revokedReply.msg.result.authorized, false);

  // 2c. Re-open case B and dispose workspace -> frame C receives fence-claim BEFORE removal!
  return401OnVerify = false;
  ws.open(caseB, 'ppp');
  await waitTick(25);
  const frameC = container.findAll(n => n.tagName === 'IFRAME')[0];
  assert.ok(frameC);
  ws.dispose();
  const fenceOnDispose = frameC.postedMessages.find(m => m.msg.type === 'yod:ppp:fence-claim');
  assert.ok(fenceOnDispose, 'Al cerrar el puesto (dispose) debe enviarse yod:ppp:fence-claim');
  assert.deepEqual(fenceOnDispose.msg, {type: 'yod:ppp:fence-claim', version: 1, all: true});
  assert.equal(fenceOnDispose.frameRemoved, false);
});

// ============================================================================
// 3. fast-lane.mjs (webauthnEnrollOptions / webauthnFormatCredential) y
//    os/motores-presupuesto.mjs flujo Passkey WebAuthn L2 (solo clave pública)
// ============================================================================
test('3. fast-lane.mjs y os/motores-presupuesto.mjs: enrolamiento Passkey WebAuthn L2 (solo SPKI pública, 0 secretos)', async () => {
  // 3a. Verify fast-lane client methods directly
  const seenRequests = [];
  const client = createFastLaneClient({
    channel: 'human_ui',
    mint: async ({case_id}) => ({
      ok: true,
      case_id,
      endpoint: CLOUD_ENDPOINT,
      token: makeToken({caseId: case_id, channel: 'human_ui'}),
      expires_at: Date.now() + 300_000,
      channel: 'human_ui'
    }),
    fetchImpl: async (url, init) => {
      const pathname = new URL(url).pathname;
      const body = init?.body ? JSON.parse(init.body) : {};
      seenRequests.push({pathname, method: init.method, body});
      if (pathname === '/board/webauthn/enroll-options') {
        return Response.json({
          ok: true,
          publicKey: {
            challenge: 'Y2hhbGxlbmdlLW0xODA1LTAxMjM0NTY3ODkwMTIzNDU',
            rp: {id: 'yod-portal.pages.dev', name: 'El Despacho en Vivo · YOD'},
            user: {id: 'dXNlci1kaXJlY2Npb24tMDEyMzQ1Njc4OTA', name: 'direccion@aurum.test', displayName: 'Dirección'},
            pubKeyCredParams: [{type: 'public-key', alg: -7}],
            authenticatorSelection: {userVerification: 'required', residentKey: 'preferred'},
            timeout: 60000
          },
          allowed_origins: ['https://yod-portal.pages.dev']
        });
      }
      if (pathname === '/board/webauthn/format-credential') {
        if (body.private_key) {
          return Response.json({ok: false, error: 'private_key_forbidden'}, {status: 400});
        }
        return Response.json({
          ok: true,
          env_var: 'YOD_HUMAN_WEBAUTHN_CREDENTIALS_JSON',
          env_json: JSON.stringify([{
            credential_id: body.credential_id,
            actor: 'direccion@aurum.test',
            algorithm: 'ES256',
            public_key_spki_b64u: 'spki-clean',
            can_approve: true,
            sign_count: 0
          }], null, 2)
        });
      }
      return Response.json({ok: false, error: 'not_found'}, {status: 404});
    }
  });

  const opt = await client.webauthnEnrollOptions('caso-demo');
  assert.equal(opt.ok, true);
  assert.equal(opt.publicKey.rp.name, 'El Despacho en Vivo · YOD');

  const fmt = await client.webauthnFormatCredential('caso-demo', {
    credential_id: 'cred-demo-1',
    public_key_spki_b64: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE',
    device_label: 'Chromebook'
  });
  assert.equal(fmt.ok, true);
  assert.equal(fmt.env_var, 'YOD_HUMAN_WEBAUTHN_CREDENTIALS_JSON');

  await assert.rejects(
    client.webauthnFormatCredential('caso-demo', {credential_id: 'cred-demo-1', public_key_spki_b64: 'AAAA', private_key: 'SECRET'}),
    err => err instanceof FastLaneError && err.code === 'private_key_forbidden'
  );
  assert.deepEqual(seenRequests.map(r => r.pathname), [
    '/board/webauthn/enroll-options',
    '/board/webauthn/format-credential',
    '/board/webauthn/format-credential'
  ]);

  // 3b. Verify UI flow inside os/motores-presupuesto.mjs with REAL P-256 SPKI DER key
  const {publicKey: pubKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const spkiDer = Buffer.from(pubKey.export({type: 'spki', format: 'der'}));
  const expectedSpkiB64 = spkiDer.toString('base64');

  const doc = makeFakeDoc();
  const container = doc.createElement('div');
  const formatPayloads = [];
  let createdPublicKeyArgs = null;

  const panel = mountMotoresPresupuesto({
    container,
    doc,
    transport: {
      listAuthorized: async () => ({ok: true, cases: [{case_id: 'caso-demo', name: 'Piloto Demo'}]})
    },
    clientFactory: () => ({
      models: async () => ({
        ok: true,
        can_modify_policy: true,
        can_use_director_reserve: true,
        providers: {openai: {provider: 'openai', configured: true, privacy_tier: 'enterprise_zero_retention'}},
        catalog: [{canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', model: 'gpt-6.2-sol', configured: true, eligible_for_private_case: true, lanes: ['fast_chat', 'deep_goals', 'voice_live', 'council', 'computer_use', 'presentations', 'pdf_ocr']}],
        policy: {global: {preset: 'equilibrado'}, effective: {fast_chat: {primary: 'openai:gpt-6.2-sol'}, council: {roles: {}}}, case_override: null},
        billing: {policy: {total_cap_micro_usd: 40_000_000, director_reserve_micro_usd: 8_000_000}, ordinary_used_micro_usd: 0, reserve_used_micro_usd: 0}
      }),
      webauthnEnrollOptions: async () => ({
        ok: true,
        publicKey: {
          challenge: 'Y2hhbGxlbmdlLW0xODA1LTAxMjM0NTY3ODkwMTIzNDU',
          rp: {id: 'yod-portal.pages.dev', name: 'El Despacho en Vivo · YOD'},
          user: {id: 'dXNlci1kaXJlY2Npb24tMDEyMzQ1Njc4OTA', name: 'direccion@aurum.test', displayName: 'Dirección'},
          pubKeyCredParams: [{type: 'public-key', alg: -7}],
          authenticatorSelection: {userVerification: 'required', residentKey: 'preferred'},
          timeout: 60000
        },
        allowed_origins: ['https://yod-portal.pages.dev']
      }),
      webauthnFormatCredential: async (_caseId, payload) => {
        formatPayloads.push(structuredClone(payload));
        return {
          ok: true,
          env_var: 'YOD_HUMAN_WEBAUTHN_CREDENTIALS_JSON',
          env_json: JSON.stringify([{
            credential_id: payload.credential_id,
            actor: 'direccion@aurum.test',
            algorithm: 'ES256',
            public_key_spki_b64u: Buffer.from(payload.public_key_spki_b64, 'base64').toString('base64url'),
            can_approve: true,
            sign_count: 0,
            rp_id: payload.rp_id
          }], null, 2)
        };
      }
    }),
    createCredential: async ({publicKey}) => {
      createdPublicKeyArgs = publicKey;
      return {
        id: 'cred-ui-p256',
        rawId: new Uint8Array(Buffer.from('cred-ui-p256', 'base64url')),
        response: {
          getPublicKey: () => spkiDer.buffer.slice(spkiDer.byteOffset, spkiDer.byteOffset + spkiDer.byteLength)
        }
      };
    }
  });

  await panel.refresh();

  // Heading + clear security notice present before click
  const headings = container.findAll(n => n.tagName === 'H3').map(n => n.textContent);
  assert.ok(headings.includes('Llave de aprobación humana PPP (Passkey WebAuthn L2)'));
  const notes = container.findAll(n => n.className === 'motores-passkey-note').map(n => n.textContent);
  assert.ok(notes.some(t => /Solo clave pública; tu llave privada nunca sale de este dispositivo/i.test(t)));

  const enrollBtn = container.findAll(n => n.dataset?.action === 'webauthn-enroll')[0];
  assert.ok(enrollBtn);
  assert.equal(enrollBtn.textContent, 'Registrar este dispositivo (Chromebook / celular)');
  enrollBtn.click();
  await waitTick(30);

  // Verify WebAuthn create() args & SPKI-only submission
  assert.ok(createdPublicKeyArgs.challenge instanceof Uint8Array);
  assert.ok(createdPublicKeyArgs.user.id instanceof Uint8Array);
  assert.equal(createdPublicKeyArgs.authenticatorSelection.userVerification, 'required');
  assert.deepEqual(createdPublicKeyArgs.pubKeyCredParams, [{type: 'public-key', alg: -7}]);
  assert.equal(formatPayloads.length, 1);
  assert.equal(formatPayloads[0].public_key_spki_b64, expectedSpkiB64);
  assert.equal('private_key' in formatPayloads[0], false);

  // Verify rendered JSON output ready for Render
  const jsonBox = container.findAll(n => n.dataset?.passkeyJson === '1')[0];
  assert.ok(jsonBox, 'Debe mostrar el JSON público listo para copiar a Render');
  const parsed = JSON.parse(jsonBox.value);
  assert.equal(Array.isArray(parsed), true);
  assert.equal(parsed[0].algorithm, 'ES256');
  assert.equal(jsonBox.value.includes('PRIVATE KEY'), false);

  panel.dispose();
});

// ============================================================================
// 4. Invariantes Portal: 0/16 (+0/22) archivos PR #398 y agents.js = 470 B
// ============================================================================
test('4. Invariantes Portal: 0 archivos de Sala de Edición (PR #398) tocados y despacho3d/agents.js = 470 B intacto', () => {
  const agentsSize = statSync(join(ROOT, 'despacho3d', 'agents.js')).size;
  assert.equal(agentsSize, 470, `despacho3d/agents.js debe permanecer intacto en 470 B, obtenido ${agentsSize}`);

  const pr398Files = new Set([
    'marketing.html',
    'sala-de-edicion.html',
    'sala-de-edicion/index.html',
    'sala-de-edicion/app.js',
    'sala-de-edicion/styles.css',
    'sala-de-edicion/editor.mjs',
    'sala-de-edicion/canvas.mjs',
    'sala-de-edicion/export.mjs',
    'sala-de-edicion/prompts.mjs',
    'sala-de-edicion/templates.mjs',
    'sala-de-edicion/media.mjs',
    'sala-de-edicion/state.mjs',
    'sala-de-edicion/api.mjs',
    'embudo.html',
    'embudo/index.html',
    'embudo/app.js',
    'os/adapters/marketing.js',
    'os/marketing.js',
    'despacho3d/sala-edicion.mjs',
    'despacho3d/sala-imagen.mjs',
    'despacho3d/embudo.mjs',
    'despacho3d/agents.js'
  ]);

  const diffOut = execFileSync('git', ['-C', ROOT, 'diff', '--name-only', 'origin/main'], {encoding: 'utf8'});
  const untrackedOut = execFileSync('git', ['-C', ROOT, 'ls-files', '--others', '--exclude-standard'], {encoding: 'utf8'});
  const changed = [...diffOut.split('\n'), ...untrackedOut.split('\n')].map(s => s.trim()).filter(Boolean);
  const overlap = changed.filter(f => pr398Files.has(f));
  assert.deepEqual(overlap, [], `Ningún archivo de Sala de Edición (PR #398) ni agents.js debe tocarse: ${overlap.join(', ')}`);
});

// ============================================================================
// 5. R09-03: project-station.mjs conserva metadatos de congelamiento y variante hija
// ============================================================================
test('5. R09-03: nativeBoardState conserva base, active, frozen, read_only, archived, parent_scenario_id y variant_kind', async () => {
  const {nativeBoardState} = await import('../despacho3d/project-station.mjs');
  const selection = {
    case_id: 'torre-ruisenor',
    ppp: {case_id: 'torre-ruisenor', board_case_id: 'ptmrgilxy0i92x4', scenario_id: 'epdf30sep'}
  };
  const link = {bridge: true, board_case_id: 'ptmrgilxy0i92x4'};
  const versions = [
    {id: 'epdf30sep', name: 'EPDF 30 Sep', base: true, active: false, frozen: true, read_only: true, archived: false, variant_kind: 'base'},
    {id: 'epdf30sep-sim-1', name: 'Simulación 1', base: false, active: true, frozen: false, read_only: false, archived: false, parent_scenario_id: 'epdf30sep', variant_kind: 'simulated'}
  ];

  // Escenario base congelado
  const frozenBoard = nativeBoardState({
    case_id: 'ptmrgilxy0i92x4',
    board_case_id: 'ptmrgilxy0i92x4',
    scenario_id: 'epdf30sep',
    frozen: true,
    read_only: true,
    archived: false,
    base: true,
    active: true,
    variant_kind: 'base',
    version_context: {board_case_id: 'ptmrgilxy0i92x4', defended_scenario_id: 'epdf30sep', viewed_scenario_id: 'epdf30sep', read_only: true, versions}
  }, selection, link);
  assert.ok(frozenBoard);
  assert.equal(frozenBoard.case_id, 'torre-ruisenor');
  assert.equal(frozenBoard.frozen, true);
  assert.equal(frozenBoard.read_only, true);
  assert.equal(frozenBoard.base, true);
  assert.equal(frozenBoard.variant_kind, 'base');
  assert.equal(frozenBoard.version_context.versions[0].frozen, true);
  assert.equal(frozenBoard.version_context.versions[1].parent_scenario_id, 'epdf30sep');
  assert.equal(frozenBoard.version_context.versions[1].variant_kind, 'simulated');

  // Variante hija editable aceptada aun cuando selection.ppp.scenario_id apunta al padre epdf30sep
  const childBoard = nativeBoardState({
    case_id: 'ptmrgilxy0i92x4',
    board_case_id: 'ptmrgilxy0i92x4',
    scenario_id: 'epdf30sep-sim-1',
    frozen: false,
    read_only: false,
    archived: false,
    base: false,
    active: true,
    parent_scenario_id: 'epdf30sep',
    variant_kind: 'simulated',
    simulated: true,
    version_context: {board_case_id: 'ptmrgilxy0i92x4', defended_scenario_id: 'epdf30sep-sim-1', viewed_scenario_id: 'epdf30sep-sim-1', read_only: false, versions}
  }, selection, link);
  assert.ok(childBoard, 'Variante hija epdf30sep-sim-1 con parent_scenario_id=epdf30sep debe ser aceptada');
  assert.equal(childBoard.frozen, false);
  assert.equal(childBoard.parent_scenario_id, 'epdf30sep');
  assert.equal(childBoard.variant_kind, 'simulated');

  // Escenario ajeno sin parent_scenario_id coincidente sigue siendo rechazado
  const foreign = nativeBoardState({
    case_id: 'ptmrgilxy0i92x4',
    board_case_id: 'ptmrgilxy0i92x4',
    scenario_id: 'otro-escenario',
    version_context: {board_case_id: 'ptmrgilxy0i92x4', defended_scenario_id: 'otro-escenario', viewed_scenario_id: 'otro-escenario', read_only: true, versions: [{id: 'otro-escenario', name: 'Otro'}]}
  }, selection, link);
  assert.equal(foreign, null);
});
