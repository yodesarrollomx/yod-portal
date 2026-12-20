'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {createHmac} = require('node:crypto');
const {pathToFileURL} = require('node:url');

const ROOT = path.join(__dirname, '..');
const CLOUD_ENDPOINT = 'https://yod-synth-cloud.onrender.com';
const tick = () => new Promise(r => setImmediate(r));

function makeFastToken(caseId, channel = 'human_ui') {
  const now = Date.now();
  const payload = {
    v: 1,
    case_id: caseId,
    sub: 'direccion@aurum.test',
    iat: now,
    exp: now + 300_000,
    jti: 'jti-' + Math.random().toString(16).slice(2),
    channel,
    human_approve: channel === 'human_ui'
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', 'c'.repeat(64)).update('yod-fast-v1.' + body).digest('hex');
  return `${body}.${sig}`;
}

function makeMiniDom() {
  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.style = {props: {}, setProperty(k, v) { this.props[k] = String(v); }};
      this.className = '';
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.open = false;
      this.type = '';
      this.value = '';
      this.title = '';
      this.href = '';
      this.target = '';
      this.rel = '';
      this.src = '';
      this.alt = '';
      this.name = '';
      this.required = false;
      this.tabIndex = 0;
      this.parentNode = null;
      this.parentElement = null;
      this.replaceChildrenCalls = 0;
      this.classList = {
        set: new Set(),
        add: (...cs) => cs.forEach(c => this.classList.set.add(c)),
        remove: (...cs) => cs.forEach(c => this.classList.set.delete(c)),
        toggle: (c, on) => {
          if (on === undefined) {
            if (this.classList.set.has(c)) this.classList.set.delete(c);
            else this.classList.set.add(c);
          } else if (on) this.classList.set.add(c);
          else this.classList.set.delete(c);
        },
        contains: c => this.classList.set.has(c)
      };
    }
    get childElementCount() { return this.children.length; }
    get textContent() {
      if (!this.children.length) return this._text;
      return this._text + this.children.map(c => c.textContent).join(' ');
    }
    set textContent(v) {
      this._text = String(v ?? '');
      if (this.children.length) this.children = [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); if (k === 'src') this.src = ''; }
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        if (typeof n === 'string') this._text += n;
        else { n.parentNode = this; n.parentElement = this; this.children.push(n); }
      }
    }
    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (!n) continue;
        if (typeof n === 'string') this._text = n + this._text;
        else { n.parentNode = this; n.parentElement = this; this.children.unshift(n); }
      }
    }
    replaceChildren(...nodes) {
      this.replaceChildrenCalls++;
      for (const c of this.children) { c.parentNode = null; c.parentElement = null; }
      this.children = [];
      this._text = '';
      this.append(...nodes);
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter(c => c !== this);
        this.parentNode = null;
        this.parentElement = null;
      }
    }
    contains(target) {
      if (target === this) return true;
      return this.children.some(c => c.contains?.(target));
    }
    closest() { return null; }
    focus() {}
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (list) this.listeners.set(type, list.filter(f => f !== fn));
    }
    dispatch(type, ev = {}) {
      for (const fn of [...(this.listeners.get(type) || [])]) fn({preventDefault() {}, target: this, ...ev});
    }
    click() {
      if (this.disabled) return;
      if (typeof this.onclick === 'function') this.onclick({preventDefault() {}, target: this});
      this.dispatch('click');
    }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) c.findAll(pred, out);
      return out;
    }
    querySelectorAll(sel) {
      if (sel.startsWith('[data-tab="')) {
        const val = sel.slice('[data-tab="'.length, -2);
        return this.findAll(n => n.dataset?.tab === val);
      }
      const mAttr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (mAttr) return this.findAll(el => mAttr[2] !== undefined ? el.getAttribute(mAttr[1]) === mAttr[2] : el.getAttribute(mAttr[1]) !== null);
      if (sel.startsWith('.')) return this.findAll(el => el.className.split(/\s+/).includes(sel.slice(1)));
      if (sel.startsWith('#')) return this.findAll(el => el.id === sel.slice(1));
      return this.findAll(el => el.tagName === sel.toUpperCase());
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const head = new El('head');
  const body = new El('body');
  const byId = new Map();
  const doc = {
    hidden: false,
    head,
    body,
    activeElement: null,
    createElement(tag) {
      const el = new El(tag);
      if (el.tagName === 'IFRAME') {
        el.postedMessages = [];
        el.contentWindow = { postMessage(msg, targetOrigin) { el.postedMessages.push({msg, targetOrigin}); } };
      }
      return el;
    },
    registerId(id, el) { el.id = id; byId.set(id, el); return el; },
    getElementById(id) { return byId.get(id) || body.querySelector('#' + id); },
    querySelector: sel => head.querySelector(sel) || body.querySelector(sel),
    querySelectorAll: sel => [...head.querySelectorAll(sel), ...body.querySelectorAll(sel)]
  };
  return {doc, El};
}

// ============================================================================
// G1 + G2: resident-dock.mjs signature ignores checked_at/observed_at & disables Talk
// ============================================================================
test('G1 + G2: resident-dock no destruye botones por checked_at/observed_at y deshabilita Hablar en casos sin motor/baja/standby', async () => {
  const {mountResidentDock} = await import('../despacho3d/resident-dock.mjs');
  const {doc} = makeMiniDom();
  const workspace = doc.registerId('workspace', doc.createElement('main'));
  doc.body.append(workspace);

  const now = Date.now();
  const profiles = [
    {id: 'ruisenor', case_id: 'ruisenor', entity_kind: 'case', name: 'Ruiseñor'},
    {id: 'la-cercada', case_id: 'la-cercada', entity_kind: 'case', name: 'La Cercada'},
    {id: 'baja-case', case_id: 'baja-case', entity_kind: 'case', name: 'Baja'},
    {id: 'standby-case', case_id: 'standby-case', entity_kind: 'case', name: 'Standby'}
  ];
  const catalogCases = [
    {case_id: 'ruisenor', name: 'Torre Ruiseñor', can_enqueue: true, agent_ready: true, record_only: false},
    {case_id: 'la-cercada', name: 'La Cercada', can_enqueue: false, agent_ready: false, record_only: true},
    {case_id: 'baja-case', name: 'Caso Baja', can_enqueue: true, agent_ready: true},
    {case_id: 'standby-case', name: 'Caso Standby', can_enqueue: true, agent_ready: true}
  ];
  let roomSub = null;
  const baseNow = Date.now() - 30000;
  let roomObs = [
    {case_id: 'ruisenor', phase: 'ready', checked_at: baseNow, auton_status: {case_id: 'ruisenor', admission: 'alta', activity: 'waiting', observed_at: baseNow}},
    {case_id: 'la-cercada', phase: 'ready', checked_at: baseNow, auton_status: {case_id: 'la-cercada', admission: 'alta', activity: 'waiting', observed_at: baseNow}},
    {case_id: 'baja-case', phase: 'ready', checked_at: baseNow, auton_status: {case_id: 'baja-case', admission: 'baja', activity: null, observed_at: baseNow}},
    {case_id: 'standby-case', phase: 'ready', checked_at: baseNow, auton_status: {case_id: 'standby-case', admission: 'standby', activity: null, observed_at: baseNow}}
  ];
  const menuCalls = [];
  const winListeners = new Map();
  const win = {
    YodResidentAgents: {
      getSelection: () => catalogCases[0],
      snapshot: () => ({phase: 'standby', selection: catalogCases[0]}),
      getAuthorizedProfiles: () => profiles,
      getAuthorizedCases: () => catalogCases,
      subscribeCatalog: fn => { fn({phase: 'current', cases: catalogCases}); return () => {}; },
      subscribeAuthorizedProfiles: fn => { fn(profiles); return () => {}; },
      subscribe: () => () => {},
      openForCase: async () => true
    },
    YodRoomWork: {
      snapshot: () => roomObs,
      subscribe: fn => { roomSub = fn; return () => {}; }
    },
    YodAgentMenu: {
      openForCase: async (id, target, opts) => { menuCalls.push({id, target, opts}); return true; }
    },
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, []); winListeners.get(ev).push(fn); },
    removeEventListener(ev, fn) { winListeners.set(ev, (winListeners.get(ev) || []).filter(f => f !== fn)); }
  };

  const dock = mountResidentDock({win, doc});
  const dockCards = dock.root.querySelector('.resident-dock-cards');
  const initialRebuilds = dockCards.replaceChildrenCalls;
  assert.ok(initialRebuilds >= 1);

  // G1: Emit 10 room-work updates changing ONLY checked_at and observed_at -> ZERO DOM rebuilds!
  for (let i = 1; i <= 10; i++) {
    roomObs = roomObs.map(o => ({
      ...o,
      checked_at: baseNow + i * 2000,
      auton_status: {...o.auton_status, observed_at: baseNow + i * 2000}
    }));
    roomSub(roomObs);
  }
  assert.equal(dockCards.replaceChildrenCalls, initialRebuilds, 'Cambiar checked_at/observed_at jamás debe destruir y recrear los botones del dock');

  // Changing visual admission/activity MUST repaint
  roomObs = roomObs.map(o => o.case_id === 'ruisenor' ? {...o, auton_status: {...o.auton_status, activity: 'working'}} : o);
  roomSub(roomObs);
  assert.equal(dockCards.replaceChildrenCalls, initialRebuilds + 1, 'Cambiar actividad visible sí repinta el dock');

  // G2: Talk button enabled ONLY on operable alta case (ruisenor), disabled on record_only, baja, standby
  const talkBtns = dockCards.querySelectorAll('.resident-dock-talk');
  assert.equal(talkBtns.length, 4);
  assert.equal(talkBtns[0].disabled, false, 'Ruiseñor operable alta debe tener Hablar habilitado');
  assert.equal(talkBtns[1].disabled, true, 'La Cercada (record_only/sin motor) debe tener Hablar deshabilitado');
  assert.equal(talkBtns[2].disabled, true, 'Baja debe tener Hablar deshabilitado');
  assert.equal(talkBtns[3].disabled, true, 'Standby debe tener Hablar deshabilitado');
  assert.ok(talkBtns[1].title.length > 0 && talkBtns[1].getAttribute('aria-label'));

  // Clicking explicit Talk on operable case forwards {explicitVoice: true}
  await dock.pick('ruisenor', true);
  assert.deepEqual(menuCalls, [{id: 'ruisenor', target: 'conversaciones', opts: {explicitVoice: true}}]);

  // Attempting Talk on blocked case never calls openForCase
  assert.equal(await dock.pick('la-cercada', true), false);
  assert.equal(menuCalls.length, 1);

  dock.dispose();
});

// ============================================================================
// G2: Explicit «Hablar» click starts live voice on Ruiseñor (Puesto 2), while
//     proximity/encounter stays blocked; non-motor station shows no false prompt
// ============================================================================
test('G2: clic explícito Hablar en Ruiseñor (Puesto 2) inicia voz en vivo, proximidad sigue bloqueada, y agent-menu bloquea no-operables', async () => {
  const {mountAgentMenu} = await import('../despacho3d/agent-menu.mjs');
  const {createDOM} = require('./helpers/puesto-dom.cjs');

  // 1) agent-menu explicit voice on Puesto 2 pilot vs blocked non-motor case
  {
    const {doc, win} = createDOM();
    const pilot = {case_id: 'torre-ruisenor', name: 'Torre Ruiseñor', avatar: {case_id: 'torre-ruisenor', name: 'Ruiseñor'}, can_enqueue: true, agent_ready: true};
    const noMotor = {case_id: 'la-cercada', name: 'La Cercada', avatar: {case_id: 'la-cercada', name: 'Cercada'}, can_enqueue: false, agent_ready: false, record_only: true};
    let current = pilot;
    const wsCalls = [];
    const btn = doc.createElement('button'); btn.id = 'circulo-open'; doc.body.append(btn);
    win.YodResidentAgents = {
      getSelection: () => current,
      getAuthorizedCases: () => [pilot, noMotor],
      subscribe: () => () => {},
      subscribeAuthorizedProfiles: () => () => {}
    };
    win.YodVoiceWorkspace = {
      openForCase: async (...args) => { wsCalls.push(args); return true; },
      isOpen: () => true
    };
    const prevCE = global.CustomEvent; global.CustomEvent = win.CustomEvent;
    try {
      assert.equal(mountAgentMenu({doc, win}), true);
      assert.equal(await win.YodAgentMenu.openForCase('torre-ruisenor', 'conversaciones', {explicitVoice: true}), true);
      assert.deepEqual(wsCalls[0][2], {startVoice: true, compactOnly: false, encounter: false, explicitVoice: true});

      current = noMotor;
      assert.equal(await win.YodAgentMenu.openForCase('la-cercada', 'conversaciones', {explicitVoice: true}), false);
      assert.equal(wsCalls.length, 1, 'Caso sin motor jamás debe disparar voz');
    } finally {
      if (prevCE === undefined) delete global.CustomEvent; else global.CustomEvent = prevCE;
    }
  }

  // 2) live-voice-core openForCase: explicitVoice=true on Puesto 2 pilot DOES call requestBegin(false), encounter=true does NOT
  {
    const src = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
    const start = src.indexOf('  async function openForCase(');
    const remainder = src.slice(start);
    const end = remainder.search(/\n  (?:async function|function|const workspace|open\.addEventListener)/);
    assert.ok(start > 0 && end > 0);
    const fnCode = remainder.slice(0, end) + '\nopenForCase';
    const selected = {case_id: 'torre-ruisenor', name: 'Torre Ruiseñor', avatar: {case_id: 'torre-ruisenor', name: 'Ruiseñor'}, can_enqueue: true, agent_ready: true};

    const runOpen = async opts => {
      let requests = 0;
      const openFn = new vm.Script(fnCode).runInNewContext({
        selection: selected,
        pilot: () => true,
        voice: {snapshot: () => ({phase: 'idle'})},
        active: () => false,
        accessPaused: false,
        voiceCaseId: null,
        dialog: {open: true},
        window: {YodResidentAgents: {getSelection: () => selected}},
        openBoard() {},
        requestBegin: async isEnc => { requests++; return !isEnc; }
      });
      await openFn(selected.case_id, 'ppp', opts);
      return requests;
    };

    assert.equal(await runOpen({startVoice: true, encounter: false, explicitVoice: true}), 1, 'Clic explícito Hablar en Ruiseñor SÍ inicia voz');
    assert.equal(await runOpen({startVoice: true, encounter: true, explicitVoice: false}), 0, 'Proximidad/encuentro en Ruiseñor sigue sin abrir mic');
    assert.equal(await runOpen({startVoice: true, encounter: false, explicitVoice: false}), 0, 'Apertura automática sin explicitVoice sigue bloqueada en Puesto 2');
  }
});

// ============================================================================
// G3: Live voice clears text_pending on release/stop/terminal errors & isolates by caseId
// ============================================================================
test('G3: live-voice limpia text_pending en stop/release/error terminal y aísla bloqueo por caseId sin trabar otros autones', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  let peer;
  class FakePeer {
    constructor() {
      peer = this;
      this.connectionState = 'connected';
      this.iceGatheringState = 'complete';
      this.channel = {readyState: 'open', send() {}, close() {}};
    }
    createDataChannel() { return this.channel; }
    addTrack() {}
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\noffer'}; }
    async setLocalDescription(v) { this.localDescription = v; }
    async setRemoteDescription(v) { this.remoteDescription = v; }
    close() {}
  }

  let textReply = {status: 404, body: {ok: false, error: 'session_unavailable'}};
  const voice = createLiveVoice({
    audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
    Peer: FakePeer,
    media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'E'.repeat(30) + '.' + 'e'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async url => {
      if (url.endsWith('/voice/session')) return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'live-g3'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}})};
      if (url.endsWith('/voice/message')) return {ok: textReply.status === 200, status: textReply.status, json: async () => textReply.body};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('case-a'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();

  // 1) Transient failure keeps text_pending ONLY for case-a, NEVER for case-b
  textReply = {status: 503, body: {ok: false, error: 'unavailable'}};
  assert.equal(await voice.sendText('Hola'), false);
  assert.equal(voice.stateForCase('case-a').text_pending, true, 'Caso A conserva retry pendiente tras fallo transitorio');
  assert.equal(voice.stateForCase('case-b').text_pending, false, 'Caso B jamás queda bloqueado por texto pendiente de Caso A');
  assert.equal(voice.stateForCase('case-b').text_sending, false);
  assert.equal(voice.stateForCase('case-b').text_notice, '');

  // 2) Transient failure followed by stop() clears text_pending/text_notice cleanly
  const stopping1 = voice.stop();
  assert.equal(voice.snapshot().text_pending, false, 'stop() limpia text_pending de inmediato');
  assert.equal(voice.snapshot().text_notice, '');
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping1;

  // 3) Terminal error (session_unavailable / 404) clears text_pending AND calls stop() immediately (Minor 1)
  assert.equal(await voice.start('case-a'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  textReply = {status: 404, body: {ok: false, error: 'session_unavailable'}};
  assert.equal(await voice.sendText('Hola'), false);
  assert.equal(voice.snapshot().text_pending, false, 'Error terminal session_unavailable debe limpiar text_pending');
  assert.equal(voice.stateForCase('case-a').text_pending, false);
  assert.equal(voice.snapshot().phase, 'closing', 'Error terminal en sendText dispara stop() inmediato sin esperar 2 s al poll');
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await tick();
  await tick();
  assert.equal(voice.snapshot().phase, 'idle');

  // 4) textSendSeq race guard (Minor 1): stale in-flight sendText from session 1 CANNOT clear text_sending of session 2
  let resolveSlowMsg;
  const voice2 = createLiveVoice({
    audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
    Peer: FakePeer,
    media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'E'.repeat(30) + '.' + 'e'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async url => {
      if (url.endsWith('/voice/session')) return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'live-seq'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}})};
      if (url.endsWith('/voice/message')) return new Promise(r => { resolveSlowMsg = r; });
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });
  assert.equal(await voice2.start('case-a'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  const slowSend1 = voice2.sendText('Mensaje lento 1');
  const firstResolve = resolveSlowMsg;
  const stopping2 = voice2.stop();
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping2;
  assert.equal(await voice2.start('case-a'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  const slowSend2 = voice2.sendText('Mensaje lento 2');
  const secondResolve = resolveSlowMsg;
  assert.equal(voice2.snapshot().text_sending, true);
  // Old slowSend1 settles now — MUST NOT clear text_sending of active slowSend2!
  firstResolve({ok: true, status: 200, json: async () => ({ok: true, request_id: 'old', status: 'accepted'})});
  await slowSend1;
  assert.equal(voice2.snapshot().text_sending, true, 'finally de un envío viejo jamás debe limpiar text_sending del envío vigente');
  secondResolve({ok: false, status: 503, json: async () => ({ok: false, error: 'unavailable'})});
  await slowSend2;
  assert.equal(voice2.snapshot().text_sending, false);
  const stopping3 = voice2.stop();
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping3;
  voice2.dispose();
  voice.dispose();
});

// ============================================================================
// G4: council-view Accept button remains re-checkable when pending.action === 'accept'
// ============================================================================
test('G4: council-view permite re-comprobar la misma aceptación si hubo incertidumbre sin crear duplicado', async () => {
  const {mountCouncil} = await import('../despacho3d/council-view.mjs');
  const {doc} = makeMiniDom();
  const host = doc.createElement('section');
  doc.body.append(host);

  const calls = [];
  let failOnce = true;
  const readyModel = {
    ok: true, schema: 1, case_id: 'case-c',
    sessions: [{
      id: 'sess-1', case_id: 'case-c', goal_id: 'g-1', title: 'Entrega financiera',
      revision: 2, state: 'ready', stage: 'potential', reviews: [], feedback: [], tasks: [],
      summary: 'Listo', updated_at: '2026-12-20T12:00:00.000Z', notification: {state: 'in_app_only'}
    }]
  };

  const view = mountCouncil({
    container: host, doc, getCase: () => 'case-c', canWrite: () => true, uuid: () => 'req-accept-1',
    request: async (path, body) => {
      calls.push({path, body});
      if (path === '/council/read') return readyModel;
      if (path === '/council/respond' && body?.action === 'accept') {
        if (failOnce) { failOnce = false; throw new Error('timeout'); }
        return {...readyModel, request_id: body.request_id, sessions: [{...readyModel.sessions[0], state: 'accepted', revision: 3}]};
      }
      throw new Error('unexpected:' + path);
    }
  });

  view.open('case-c');
  await tick();
  let acceptBtn = host.findAll(n => n.tagName === 'BUTTON' && /Aceptar esta entrega/.test(n.textContent))[0];
  assert.ok(acceptBtn && !acceptBtn.disabled);
  acceptBtn.click();
  await tick();

  // After uncertain timeout, Accept button MUST remain enabled with retry label
  acceptBtn = host.findAll(n => n.tagName === 'BUTTON' && /Comprobar la misma aceptación/.test(n.textContent))[0];
  assert.ok(acceptBtn, 'Botón debe cambiar a Comprobar la misma aceptación');
  assert.equal(acceptBtn.disabled, false, 'Aceptación incierta jamás debe quedar en deadlock irreversible');

  acceptBtn.click();
  await tick();
  const acceptCalls = calls.filter(c => c.path === '/council/respond' && c.body?.action === 'accept');
  assert.equal(acceptCalls.length, 2);
  assert.equal(acceptCalls[0].body.request_id, 'req-accept-1');
  assert.equal(acceptCalls[1].body.request_id, 'req-accept-1', 'Re-comprobación conserva el mismo request_id');
  view.clear();
});

// ============================================================================
// G5: room-work-runtime 5xx/timeout backoff, room-work concurrency, office-preparation retain, 8 seats
// ============================================================================
test('G5: room-work-runtime aplica backoff 60 s en 5xx/timeout, room-work admite concurrencia acotada, office-preparation conserva human_ui y hay 8 asientos caminables', async () => {
  // 5a. room-work-runtime backoff on 503 & timeout signal
  {
    const {mountRoomWorkRuntime} = await import('../despacho3d/panels/room-work-runtime.mjs');
    let now = Date.now();
    const fetchCalls = [];
    let listeners = new Map();
    const win = {
      YodResidentAgents: {
        subscribeAuthorizedProfiles: fn => { fn([{id: 'c-503', case_id: 'c-503', entity_kind: 'case', name: 'Caso 503'}]); return () => {}; },
        getSelection: () => ({case_id: 'c-503'})
      },
      addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); },
      removeEventListener() {},
      dispatchEvent() {},
      CustomEvent: function(t, o) { this.type = t; this.detail = o?.detail; }
    };
    const doc = {hidden: false, addEventListener() {}, removeEventListener() {}};
    const rt = mountRoomWorkRuntime({
      win, doc, now: () => now, requestTimeoutMs: 12000,
      transport: {
        mintFastSession: async ({case_id}) => ({ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: now + 300_000, channel: 'human_ui'})
      },
      fetchImpl: async (url, init) => {
        fetchCalls.push({url, hasSignal: Boolean(init?.signal)});
        return {ok: false, status: 503, json: async () => ({ok: false, error: 'unavailable'})};
      }
    });
    await tick();
    await new Promise(r => setTimeout(r, 25));
    const afterFirst = fetchCalls.length;
    assert.ok(afterFirst >= 1);
    assert.ok(fetchCalls.every(c => c.hasSignal), 'Polls de fondo deben llevar AbortSignal acotado');
    // Immediately polling again within 60s backoff must skip fetch!
    await rt.room.refresh();
    assert.equal(fetchCalls.length, afterFirst, 'Backoff 60 s en 503 evita tormenta de reintentos');
    rt.dispose();
  }

  // 5b. createRoomWork bounded concurrency prevents slow cases from starving others
  {
    const {createRoomWork} = await import('../despacho3d/room-work.mjs');
    let active = 0, peak = 0;
    const rw = createRoomWork({
      concurrency: 3,
      intervalMs: 60000,
      observeAutonStatus: true,
      request: async (path, _data, id) => {
        if (path === '/computer/work') {
          active++; peak = Math.max(peak, active);
          await new Promise(r => setTimeout(r, 15));
          active--;
          return {ok: true, available: false, case_id: id, work: null, screen: null};
        }
        return {ok: true, case_id: id, admission: 'alta', activity: 'waiting', observed_at: new Date().toISOString()};
      }
    });
    const list = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'].map(id => ({id, case_id: id, entity_kind: 'case', name: id}));
    rw.reconcile(list);
    await new Promise(r => setTimeout(r, 120));
    assert.equal(peak, 3, 'Concurrencia acotada a 3');
    assert.equal(rw.snapshot().length, 7);
    rw.dispose();
  }

  // 5c. office-preparation retain preserves read-only human_ui sessions when voice channel is pruned
  {
    const {createFastSessionPool} = await import('../despacho3d/office-preparation.mjs');
    let now = 1000, mints = 0;
    const pool = createFastSessionPool({now: () => now});
    const mint = async ({case_id, channel}) => { mints++; return {ok: true, case_id, channel, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id, channel), expires_at: now + 300_000}; };
    await pool.ensure('ro-case', mint, {channel: 'human_ui'});
    await pool.ensure('ro-case', mint, {channel: 'voice'});
    assert.equal(mints, 2);
    // Prune voice channel to only ['motor-case'] -> ro-case human_ui MUST survive (0 new mints), voice MUST be dropped (1 new mint)!
    pool.retain(['motor-case'], 'voice');
    await pool.ensure('ro-case', mint, {channel: 'human_ui'});
    assert.equal(mints, 2, 'Sesión human_ui de caso solo-lectura sobrevive al retain de voice sin re-mint');
    await pool.ensure('ro-case', mint, {channel: 'voice'});
    assert.equal(mints, 3, 'Sesión voice de caso no-operable sí se purga y requiere re-mint');
  }

  // 5d. 8 walkable, routable seats/slots in resident-motion + office-residents; autonResidence clock rule intact
  {
    const {WAITING_SEATS, residencePlacement, autonResidence} = await import('../despacho3d/resident-motion.mjs');
    const {allowed, bounds, annex, places} = await import('../despacho3d/office-layout.mjs');
    const {rutaEntre} = await import('../despacho3d/entorno-ruta.mjs');
    const {deskSeat} = await import('../despacho3d/office-station.mjs');
    assert.ok(WAITING_SEATS.length >= 8);
    assert.equal(autonResidence({case_id: 'c', admission: 'alta', activity: 'working', observed_at: 100001}, 'c', 100000).admission, 'unconfirmed');
    const seats = [
      deskSeat(7, -7.1), deskSeat(10.05, -7.1),
      deskSeat(7, -.85), deskSeat(10.05, -.85),
      deskSeat(7, 5.2), deskSeat(10.05, 5.2),
      deskSeat(7, 7.6), deskSeat(10.05, 7.6)
    ];
    for (const dest of ['inicio', 'waiting', 'standby', 'presenting', 'unconfirmed']) {
      const seen = new Set();
      for (let slot = 0; slot < 8; slot++) {
        const p = residencePlacement(dest, slot, seats[slot]);
        assert.ok(p, `${dest} slot ${slot} debe existir`);
        assert.ok(allowed(...p.xz), `${dest} slot ${slot} debe ser caminable`);
        const route = rutaEntre([places.entry.eye[0], places.entry.eye[2]], p.xz, allowed, [bounds, annex]);
        assert.ok(route?.length, `${dest} slot ${slot} debe tener ruta desde entrada`);
        seen.add(p.xz.join(','));
      }
      assert.equal(seen.size, 8, `${dest} debe tener 8 lugares distintos`);
    }
  }
});

// ============================================================================
// G7: Tu Palabra operable host fallback, clear() resets busy, exact filter counts, case switching
// ============================================================================
test('G7: Tu Palabra resetea busy en clear(), alinea contadores de píldoras con tarjetas, mapea nombres legibles, cambia caso y usa caso operable de respaldo', async () => {
  const {mountTuPalabra, formatCaseLabel} = await import('../despacho3d/tu-palabra.mjs');
  const {doc} = makeMiniDom();
  const host = doc.createElement('section');
  doc.body.append(host);

  let resolveFirstLoad;
  let calls = 0;
  const milestoneCalls = [];
  const sample = {
    ok: true,
    counts: {total: 3, pending: 1, by_kind: {ppp: 0, draft: 0, council: 1}},
    items: [
      {item_id: 'draft:1', kind: 'draft', case_id: 'torre-ruisenor', title: 'Borrador rechazado 1', status: 'rejected', receipt: {}},
      {item_id: 'draft:2', kind: 'draft', case_id: 'la-cercada', title: 'Borrador rechazado 2', status: 'rejected', receipt: {}},
      {item_id: 'council:1', kind: 'council', case_id: 'amalaya', session_id: 's-ama', title: 'Dictamen pendiente', status: 'pending', receipt: {}}
    ]
  };
  const labels = {'torre-ruisenor': 'Torre Ruiseñor', 'la-cercada': 'La Cercada', amalaya: 'Amalaya'};

  const tray = mountTuPalabra({
    container: host, doc,
    getCase: () => 'torre-ruisenor',
    getCaseLabel: id => labels[id] || '',
    request: async (path, opts) => {
      calls++;
      if (path === '/council/run-milestone') {
        milestoneCalls.push(opts);
        return {ok: true};
      }
      if (calls === 1) return new Promise(r => { resolveFirstLoad = r; });
      return structuredClone(sample);
    }
  });

  // Start load then clear() mid-flight -> busy MUST reset to false so next decide/refresh works!
  const pendingLoad = tray.refresh();
  tray.clear();
  resolveFirstLoad(structuredClone(sample));
  await pendingLoad;

  assert.equal(await tray.refresh(), true);
  // Pending badge = 1, while filter pills show exact card counts: Todo (3), Borradores (2), Consejo v2 (1)
  assert.equal(host.querySelector('[data-tp-count]').textContent, '1');
  assert.equal(host.querySelector('[data-tp-filter="all"]').textContent, 'Todo (3)');
  assert.equal(host.querySelector('[data-tp-filter="draft"]').textContent, 'Borradores (2)');
  assert.equal(host.querySelector('[data-tp-filter="council"]').textContent, 'Consejo v2 (1)');
  assert.ok(host.querySelector('[data-tp-group="pending"]'), 'Separa grupo Pendientes');
  assert.ok(host.querySelector('[data-tp-group="resolved"]'), 'Separa grupo Resueltos / con ajuste');
  assert.match(host.textContent, /Torre Ruiseñor/);
  assert.match(host.textContent, /La Cercada/);
  assert.equal(formatCaseLabel({case_id: 'hmo-sur'}, () => ''), 'Hmo Sur');

  // runMilestone forwards item.case_id for cross-case routing
  await tray.runMilestone(sample.items[2]);
  assert.equal(milestoneCalls[0]?.caseId, 'amalaya');
  tray.dispose();

  // Verify office-shell Tu Palabra fallback picks operable case when selected case lacks engine + AbortSignal.timeout
  const shellSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/office-shell.mjs'), 'utf8');
  assert.match(shellSrc, /pickTuPalabraHostCase/);
  assert.match(shellSrc, /AbortSignal\.timeout\(timeoutMs\)/);
  assert.match(shellSrc, /rt\?\.close\?\.\(\)/);
  assert.match(shellSrc, /residentApi\.openForCase\(cid\)/);
  const tpSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/tu-palabra.mjs'), 'utf8');
  assert.doesNotMatch(tpSrc, /z-index:2147482000/, 'Tu Palabra FAB no debe usar z-index extremo ni tapar dock/chinche');
});

// ============================================================================
// G8: Puesto 2 includes voice-screen-share & keeps Recuperar PPP visible; mobile 390px flex-wrap
// ============================================================================
test('G8: Puesto 2 conserva Ver contigo y Recuperar PPP, CSS móvil 390px hace flex-wrap y oculta Ver contigo sin getDisplayMedia', async () => {
  const {mountPuestoAgente} = await import('../despacho3d/puesto-agente.mjs');
  const {createDOM} = require('./helpers/puesto-dom.cjs');
  const {doc, win} = createDOM();
  const make = (tag, cls, id) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (id) n.id = id; return n; };
  const dialog = make('dialog', 'realtime-dialog has-workspace');
  const layout = make('div', 'voice-layout');
  const sidebar = make('div', 'voice-sidebar');
  const workspaceHost = make('div', 'voice-workspace');
  const root = make('section', 'agent-workspace');
  doc.body.append(dialog); dialog.append(layout); layout.append(sidebar, workspaceHost); workspaceHost.append(root);
  const heading = make('div', 'station-heading'); heading.append(make('button', 'voice-close'), make('button', null, 'station-menu')); sidebar.append(heading);
  for (const id of ['station-access', 'voice-title', 'voice-case', 'station-message-status']) sidebar.append(make('p', null, id));
  doc.getElementById('station-access').hidden = true;
  sidebar.append(make('div', 'station-profile-portrait'));
  const voiceCard = make('section', 'voice-state-card'); voiceCard.append(make('details', 'voice-options')); sidebar.append(voiceCard);
  for (const id of ['voice-start', 'voice-stop', 'voice-interrupt', 'voice-screen-share', 'voice-play', 'voice-save', 'voice-previous']) {
    voiceCard.append(make(id === 'voice-save' ? 'p' : 'button', null, id));
  }
  const chat = make('details', 'station-chat');
  const form = make('form', null, 'station-message-form');
  form.append(make('textarea', null, 'station-message'), make('button', null, 'station-send'));
  const tr = make('section', 'voice-transcript-details'); tr.append(make('div', null, 'voice-transcript'), make('button', null, 'voice-download'));
  chat.append(make('summary'), make('div', null, 'station-messages'), tr, form, make('button', null, 'station-refresh'), make('details', 'station-details'));
  sidebar.append(chat);
  const ppp = make('section'); ppp.dataset.panel = 'ppp'; root.append(ppp);

  const selection = {case_id: 'torre-ruisenor', name: 'Torre Ruiseñor', avatar: {case_id: 'torre-ruisenor', name: 'Ruiseñor'}, can_enqueue: true, goals: {ready: false}};
  const ui = mountPuestoAgente({
    dialog, sidebar, workspaceHost,
    workspace: {root, getTab: () => 'ppp', setTab() {}, presentationSnapshot: () => ({case_id: selection.case_id, selected: selection, goalState: {}})},
    getSelection: () => selection, doc, win
  });
  assert.equal(ui.setSelection(selection), true);
  const composerTools = dialog.querySelector('.puesto-composer-tools');
  assert.ok(composerTools.querySelector('#voice-screen-share'), 'Puesto 2 debe mover #voice-screen-share a .puesto-composer-tools');
  ui.dispose();

  const puestoCss = fs.readFileSync(path.join(ROOT, 'despacho3d/puesto-agente.css'), 'utf8');
  assert.match(puestoCss, /\.workspace-board-retry/, 'puesto-agente.css debe mantener visible .workspace-board-retry');
  assert.match(puestoCss, /\.puesto-composer-tools\{[^}]*flex-wrap:\s*wrap/);

  const wsCss = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace.css'), 'utf8');
  const mobSection = wsCss.slice(wsCss.indexOf('@media(max-width:850px){'));
  assert.match(mobSection, /\.voice-sidebar \.voice-state-card\{[^}]*height:\s*auto/);
  assert.match(mobSection, /\.voice-sidebar \.voice-actions\{[^}]*flex-wrap:\s*wrap/);

  const liveCoreSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.match(liveCoreSrc, /navigator\.mediaDevices\?\.getDisplayMedia/);
});

// ============================================================================
// G9: Non-destructive HTTP 403 in agent-workspace-core & yellow-drafts-view + skip motor tabs on record_only
// ============================================================================
test('G9: HTTP 403 puntual en sub-recurso no destruye la sesión ni llama clear(); 403 en yellow-drafts oculta limpio y clear() resetea busy', async t => {
  const {createWorkspace} = await import('../despacho3d/agent-workspace-core.mjs');
  const {mountYellowDraftsView} = await import('../despacho3d/yellow-drafts-view.mjs');

  // 9a. agent-workspace-core: 403 on /computer/state must NOT clear() workspace!
  const {doc} = makeMiniDom();
  const container = doc.createElement('div');
  doc.body.append(container);
  const caseOk = {
    case_id: 'case-403',
    name: 'Caso 403',
    can_enqueue: true,
    agent_ready: true,
    goals: {ready: false},
    ppp: {case_id: 'case-403', board_case_id: 'b-403', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=b-403'}
  };
  const winListeners = new Map();
  const requestedPaths = [];
  const win = {
    location: {href: 'https://yod-portal.pages.dev/despacho3d/', origin: 'https://yod-portal.pages.dev'},
    crypto: globalThis.crypto,
    fetch: async url => {
      const p = new URL(url).pathname;
      requestedPaths.push(p);
      if (p === '/computer/state') {
        return new Response(JSON.stringify({ok: false, error: 'browser_forbidden'}), {status: 403, headers: {'Content-Type': 'application/json'}});
      }
      return Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: [], sessions: [], items: [], drafts: []});
    },
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, []); winListeners.get(ev).push(fn); },
    removeEventListener() {},
    dispatchEvent() {}
  };
  const transport = {
    async read({case_id}) {
      return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: caseOk.name}, documents: []}};
    },
    async mintFastSession({case_id}) {
      return {ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: Date.now() + 300_000, channel: 'human_ui'};
    },
    onMessage() { return () => {}; },
    dispose() {}
  };
  const ws = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container, getSelection: () => caseOk, transport, ownsTransport: false, win, doc
  });
  t.after(() => ws.dispose());

  ws.open(caseOk, 'browser');
  await new Promise(r => setTimeout(r, 40));
  assert.ok(requestedPaths.includes('/computer/state'));
  assert.equal(ws.presentationSnapshot().case_id, 'case-403', 'HTTP 403 en /computer/state JAMÁS debe llamar clear() ni borrar selected');

  // 9b. Station without motor skips /board/state, /computer/state, /council/*, /knowledge/*
  const roCase = {case_id: 'case-ro', name: 'La Cercada', can_enqueue: false, agent_ready: false, record_only: true, goals: {ready: false}, ppp: {case_id: 'case-ro', board_case_id: 'b-ro', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=b-ro'}};
  const roPaths = [];
  const wsRo = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container: makeMiniDom().doc.createElement('div'),
    getSelection: () => roCase,
    transport: {
      ...transport,
      async read({case_id}) { return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: roCase.name}, documents: []}}; }
    },
    ownsTransport: false,
    win: {...win, fetch: async url => { roPaths.push(new URL(url).pathname); return Response.json({ok: true}); }},
    doc: makeMiniDom().doc
  });
  t.after(() => wsRo.dispose());
  wsRo.open(roCase, 'ppp');
  wsRo.setTab('meeting');
  wsRo.setTab('browser');
  wsRo.setTab('knowledge');
  await new Promise(r => setTimeout(r, 40));
  assert.deepEqual(roPaths, [], 'Expediente sin motor no debe disparar llamadas a /board/state, /computer/state, /council ni /knowledge');

  // 9c. yellow-drafts-view: 403 hides cleanly & clear() resets busy
  const ydHost = makeMiniDom().doc.createElement('section');
  let resolveFirst;
  let ydCalls = 0;
  const yd = mountYellowDraftsView({
    container: ydHost, doc: makeMiniDom().doc, getCase: () => 'case-yd',
    request: async () => {
      ydCalls++;
      if (ydCalls === 1) return new Promise(r => { resolveFirst = r; });
      if (ydCalls === 2) throw Object.assign(new Error('director_only_forbidden'), {status: 403, code: 'director_only_forbidden'});
      return {ok: true, drafts: []};
    }
  });
  const inflight = yd.open('case-yd');
  yd.clear();
  resolveFirst({ok: true, drafts: []});
  await inflight;
  assert.equal(await yd.open('case-yd'), false);
  assert.equal(ydHost.hidden, true);
  assert.equal(ydHost.children.length, 0, '403 oculta yellow-drafts sin residuos');
  yd.dispose();
});

// ============================================================================
// G10: os/motores-presupuesto.mjs epoch guard, no premature state mutation, retryBtn always shown
// ============================================================================
test('G10: os/motores-presupuesto no muta selectedCaseId antes de cargar, descarta respuestas viejas, muestra retryBtn y bloquea guardado desincronizado', async () => {
  const {mountMotoresPresupuesto} = await import('../os/motores-presupuesto.mjs');
  const {doc} = makeMiniDom();
  const container = doc.createElement('div');
  doc.body.append(container);

  const payload = cid => ({
    ok: true, schema: 2, case_id: cid, can_modify_policy: true, can_use_director_reserve: true,
    providers: {openai: {provider: 'openai', configured: true, privacy_tier: 'enterprise_zero_retention'}},
    catalog: [{canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', model: 'gpt-6.2-sol', lanes: ['fast_chat', 'deep_goals', 'council', 'computer_use', 'presentations', 'pdf_ocr'], configured: true, eligible_for_private_case: true}],
    policy: {global: {preset: 'equilibrado', lanes: {}}, case_override: null, effective: {}},
    budget_bounds: {min_monthly_usd: 5, max_monthly_usd: 250, default_monthly_usd: 40, default_director_reserve_usd: 8},
    billing: {policy: {total_cap_micro_usd: 40_000_000, ordinary_cap_micro_usd: 32_000_000, director_reserve_micro_usd: 8_000_000}, ordinary: {cap_micro_usd: 32_000_000, effective_micro_usd: 0}, director_reserve: {cap_micro_usd: 8_000_000, effective_micro_usd: 0, remaining_micro_usd: 8_000_000}, total_effective_micro_usd: 0}
  });

  let rejectB = false;
  let resolveSlowB;
  const savedOn = [];
  const panel = mountMotoresPresupuesto({
    container, doc,
    transport: {
      listAuthorized: async () => ({
        ok: true,
        cases: [
          {case_id: 'case-a', name: 'Proyecto A', can_enqueue: true, agent_ready: true},
          {case_id: 'case-b', name: 'Proyecto B', can_enqueue: true, agent_ready: true}
        ]
      })
    },
    clientFactory: cid => ({
      models: async id => {
        if (id === 'case-b' && rejectB) throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
        if (id === 'case-b' && resolveSlowB === 'arm') {
          return new Promise(r => { resolveSlowB = () => r(payload('case-b')); });
        }
        return payload(id);
      },
      saveModelPolicy: async (id, patch) => { savedOn.push({id, patch}); return {ok: true, policy: payload(id).policy, billing: payload(id).billing}; }
    })
  });

  assert.equal(await panel.refresh(), true);
  assert.equal(panel.getState().selectedCaseId, 'case-a');
  assert.equal(panel.getState().loadedCaseId, 'case-a');

  // Switch to case-b while it fails: selectedCaseId MUST remain 'case-a', retryBtn MUST be visible, save buttons MUST be disabled!
  rejectB = true;
  let caseSel = container.findAll(el => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Seleccionar autón')[0];
  caseSel.value = 'case-b';
  caseSel.dispatch('change');
  await tick();
  await tick();

  assert.equal(panel.getState().selectedCaseId, 'case-a', 'No debe mutar selectedCaseId antes de cargar con éxito');
  assert.equal(panel.getState().loadedCaseId, 'case-a');
  assert.equal(panel.getState().pendingCaseId, 'case-b');
  assert.equal(panel.getState().loadError, true);

  const retryBtn = container.findAll(el => el.className.includes('motores-retry-btn'))[0];
  assert.equal(retryBtn.hidden, false, 'retryBtn SIEMPRE debe mostrarse tras fallo de carga aunque exista data previa');

  const presetBtn = container.findAll(el => el.dataset?.preset === 'ahorro')[0];
  assert.equal(presetBtn.disabled, true, 'Controles de guardado deshabilitados cuando el caso no coincide con los datos cargados');
  presetBtn.click();
  await tick();
  assert.equal(savedOn.length, 0, 'No debe guardar contra datos desincronizados');

  // Clicking retryBtn after backend recovers loads case-b cleanly!
  rejectB = false;
  retryBtn.click();
  await tick();
  await tick();
  assert.equal(panel.getState().selectedCaseId, 'case-b');
  assert.equal(panel.getState().loadedCaseId, 'case-b');
  assert.equal(panel.getState().loadError, false);
  assert.equal(retryBtn.hidden, true);

  // Out-of-order response guard (loadEpoch): start slow load for case-b, immediately switch to case-a -> late case-b response discarded!
  resolveSlowB = 'arm';
  caseSel = container.findAll(el => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Seleccionar autón')[0];
  caseSel.value = 'case-b';
  caseSel.dispatch('change');
  await tick();
  caseSel = container.findAll(el => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Seleccionar autón')[0];
  caseSel.value = 'case-a';
  caseSel.dispatch('change');
  await tick();
  await tick();
  assert.equal(panel.getState().loadedCaseId, 'case-a');
  resolveSlowB();
  await tick();
  assert.equal(panel.getState().loadedCaseId, 'case-a', 'Respuesta fuera de orden de época vieja debe descartarse');

  panel.dispose();
});

// ============================================================================
// Audit Round 2: Explicit regression tests for Blockers 1, 2, 3, 6 and Minors 2, 3, 4
// ============================================================================
test('Bloqueante 1 [G5]: office-preparation conserva sesiones human_ui de casos solo-lectura cuando cambia el proyecto mientras /voice/ready está en vuelo', async () => {
  const {createFastSessionPool, createOfficePreparation} = await import('../despacho3d/office-preparation.mjs');
  let now = 5_000;
  let selected = 'motor-a';
  let mintCountRo = 0;
  let resolveReady;
  const sessions = createFastSessionPool({now: () => now});
  const mint = async ({case_id, channel}) => {
    if (case_id === 'ro-c' && channel === 'human_ui') mintCountRo++;
    return {ok: true, case_id, channel, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id, channel), expires_at: now + 300_000};
  };

  // Pre-warm human_ui session for read-only case ro-c
  await sessions.ensure('ro-c', mint, {channel: 'human_ui'});
  assert.equal(mintCountRo, 1);

  const authorized = [
    {case_id: 'motor-a', can_enqueue: true},
    {case_id: 'motor-b', can_enqueue: true},
    {case_id: 'ro-c', can_enqueue: false, record_only: true}
  ];
  let fetchN = 0;
  const prep = createOfficePreparation({
    sessions, mint, now: () => now, selectedOnly: true,
    getSelectedCase: () => selected,
    fetchImpl: async () => {
      fetchN++;
      if (fetchN === 1) {
        return new Promise(r => {
          resolveReady = () => r({ok: true, status: 200, json: async () => ({ok: true, available: true})});
        });
      }
      return {ok: true, status: 200, json: async () => ({ok: true, available: true})};
    }
  });

  const firstRun = prep.update(authorized);
  await tick();
  await tick();
  // Alejandro switches from motor-a to motor-b while /voice/ready for motor-a is still in flight
  selected = 'motor-b';
  resolveReady();
  await firstRun;
  await new Promise(r => setTimeout(r, 20));

  // Verify .finally() called update(authorizedCases), NOT update(items) -> ro-c human_ui MUST survive!
  assert.equal(sessions.has('ro-c', 'human_ui'), true, 'Sesión human_ui de caso solo-lectura sobrevive al cambio de proyecto en vuelo');
  await sessions.ensure('ro-c', mint, {channel: 'human_ui'});
  assert.equal(mintCountRo, 1, 'No provoca re-mint de human_ui tras cambio de caso');
  prep.close();
});

test('Bloqueante 2 [G7]: Ir al PPP desde Tu Palabra actualiza data-puesto-screen="ppp" en Ruiseñor y no deja panel en blanco ni aterriza en Conversación', async t => {
  const {createWorkspace} = await import('../despacho3d/agent-workspace-core.mjs');
  const {mountPuestoAgente} = await import('../despacho3d/puesto-agente.mjs');
  const {createDOM} = require('./helpers/puesto-dom.cjs');

  const {doc, win} = createDOM();
  win.location = {href: 'https://yod-portal.pages.dev/despacho3d/', origin: 'https://yod-portal.pages.dev'};
  win.crypto = globalThis.crypto;
  win.fetch = async () => Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: [], sessions: [], items: [], drafts: []});

  const make = (tag, cls, id) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (id) n.id = id; return n; };
  const dialog = make('dialog', 'realtime-dialog has-workspace');
  const layout = make('div', 'voice-layout');
  const sidebar = make('div', 'voice-sidebar');
  const workspaceHost = make('div', 'voice-workspace');
  doc.body.append(dialog); dialog.append(layout); layout.append(sidebar, workspaceHost);
  const heading = make('div', 'station-heading'); heading.append(make('button', 'voice-close'), make('button', null, 'station-menu')); sidebar.append(heading);
  for (const id of ['station-access', 'voice-title', 'voice-case', 'station-message-status']) sidebar.append(make('p', null, id));
  doc.getElementById('station-access').hidden = true;
  sidebar.append(make('div', 'station-profile-portrait'));
  const voiceCard = make('section', 'voice-state-card'); voiceCard.append(make('details', 'voice-options')); sidebar.append(voiceCard);
  for (const id of ['voice-start', 'voice-stop', 'voice-interrupt', 'voice-screen-share', 'voice-play', 'voice-save', 'voice-previous']) {
    voiceCard.append(make(id === 'voice-save' ? 'p' : 'button', null, id));
  }
  const chat = make('details', 'station-chat');
  const form = make('form', null, 'station-message-form');
  form.append(make('textarea', null, 'station-message'), make('button', null, 'station-send'));
  const tr = make('section', 'voice-transcript-details'); tr.append(make('div', null, 'voice-transcript'), make('button', null, 'voice-download'));
  chat.append(make('summary'), make('div', null, 'station-messages'), tr, form, make('button', null, 'station-refresh'), make('details', 'station-details'));
  sidebar.append(chat);

  const pilot = {
    case_id: 'torre-ruisenor', name: 'Torre Ruiseñor',
    avatar: {case_id: 'torre-ruisenor', name: 'Ruiseñor'},
    can_enqueue: true, agent_ready: true, goals: {ready: false},
    ppp: {case_id: 'torre-ruisenor', board_case_id: 'b-rui', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=b-rui'}
  };
  const transport = {
    async read({case_id}) {
      return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: pilot.name}, documents: []}};
    },
    async mintFastSession({case_id}) {
      return {ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: Date.now() + 300_000, channel: 'human_ui'};
    },
    onMessage() { return () => {}; },
    dispose() {}
  };

  const prevCE = global.CustomEvent;
  global.CustomEvent = win.CustomEvent;
  t.after(() => { if (prevCE === undefined) delete global.CustomEvent; else global.CustomEvent = prevCE; });

  const ws = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container: workspaceHost, getSelection: () => pilot, transport, ownsTransport: false, win, doc
  });
  t.after(() => ws.dispose());

  const puesto = mountPuestoAgente({
    dialog, sidebar, workspaceHost, workspace: ws, getSelection: () => pilot, doc, win
  });
  t.after(() => puesto.dispose());

  // 1) Initial entry into Ruiseñor lands on conversation (silent initial setTab('ppp'))
  puesto.setSelection(pilot);
  ws.open(pilot, 'ppp');
  assert.equal(dialog.dataset.puestoScreen, 'conversation', 'Apertura normal en Ruiseñor sigue aterrizando en Conversación');

  // 2) Navigate to meeting tab -> puesto screen becomes 'meeting'
  ws.setTab('meeting');
  assert.equal(dialog.dataset.puestoScreen, 'meeting');

  // 3) Explicit setTab('ppp') (as triggered by Ir al PPP from Tu Palabra) MUST dispatch yod-workspace-view and switch to 'ppp'!
  ws.setTab('ppp');
  assert.equal(dialog.dataset.puestoScreen, 'ppp', 'Ir al PPP en Ruiseñor desde meeting debe cambiar data-puesto-screen a ppp (no panel en blanco)');

  // 4) Static contract: office-shell openItemSurface & agent-workspace-core openTuPalabraTarget always call show(tab) including 'ppp'
  const shellSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/office-shell.mjs'), 'utf8');
  const wsSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  const liveCoreSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.doesNotMatch(shellSrc, /if\s*\(tab\s*!==\s*'ppp'\)\s*win\.YodVoiceWorkspace\?\.show/);
  assert.doesNotMatch(wsSrc, /if\s*\(targetTab\s*!==\s*'ppp'\)\s*win\?\.YodVoiceWorkspace\?\.show/);
  assert.match(shellSrc, /win\.YodVoiceWorkspace\?\.show\?\.\(tab\)/);
  assert.match(wsSrc, /win\?\.YodVoiceWorkspace\?\.show\?\.\(targetTab\)/);
  assert.match(liveCoreSrc, /show:\s*tab\s*=>\s*\{const ok=openBoard\(tab\);/);
});

test('Bloqueante 3 [G7]: Tu Palabra FAB y drawer no solapan .view-switch, #office-entry, #case-open, #scrim ni .sheet en desktop y móvil 390–700px', () => {
  const tpSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/tu-palabra.mjs'), 'utf8');
  // Desktop: top >= 148px (clears .view-switch at y=136px) and z-index: 8 (< #scrim:9 and .sheet:10)
  assert.match(tpSrc, /\.tp-fab\{[^}]*right:24px;top:148px;bottom:auto;z-index:8;/);
  assert.match(tpSrc, /\.tp-drawer\{[^}]*right:24px;top:200px;bottom:auto;z-index:8;/);
  // Mobile + narrow tablet (<=700px, covering 390px and 481-700px): clears #office-entry/#case-open (y=132..208px)
  assert.match(tpSrc, /@media\(max-width:700px\)\{[\s\S]*?\.tp-fab\{right:10px;top:216px;[^}]*\}[\s\S]*?\.tp-drawer\{right:8px;left:8px;top:264px;[^}]*max-height:calc\(100dvh - 340px\);[^}]*\}/);
});

test('Bloqueante 6 [G10]: motores-presupuesto recupera refresh() cuando todos los candidatos fallan inicialmente y aborta el bucle si el usuario cambia caso', async () => {
  const {mountMotoresPresupuesto} = await import('../os/motores-presupuesto.mjs');

  const payload = cid => ({
    ok: true, schema: 2, case_id: cid, can_modify_policy: true, can_use_director_reserve: true,
    providers: {openai: {provider: 'openai', configured: true, privacy_tier: 'enterprise_zero_retention'}},
    catalog: [{canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', model: 'gpt-6.2-sol', lanes: ['fast_chat'], configured: true, eligible_for_private_case: true}],
    policy: {global: {preset: 'equilibrado', lanes: {}}, case_override: null, effective: {}},
    budget_bounds: {min_monthly_usd: 5, max_monthly_usd: 250, default_monthly_usd: 40, default_director_reserve_usd: 8},
    billing: {policy: {total_cap_micro_usd: 40_000_000, ordinary_cap_micro_usd: 32_000_000, director_reserve_micro_usd: 8_000_000}, ordinary: {cap_micro_usd: 32_000_000, effective_micro_usd: 0}, director_reserve: {cap_micro_usd: 8_000_000, effective_micro_usd: 0, remaining_micro_usd: 8_000_000}, total_effective_micro_usd: 0}
  });

  // 6a: Initial refresh fails on BOTH candidates -> pendingCaseId resets to null, clicking retryBtn runs refresh() and succeeds on case-a
  {
    const {doc} = makeMiniDom();
    const container = doc.createElement('div'); doc.body.append(container);
    let failAll = true;
    const requested = [];
    const panel = mountMotoresPresupuesto({
      container, doc,
      transport: {
        listAuthorized: async () => ({
          ok: true,
          cases: [
            {case_id: 'case-a', name: 'Proyecto A', can_enqueue: true, agent_ready: true},
            {case_id: 'case-b', name: 'Proyecto B', can_enqueue: true, agent_ready: true}
          ]
        })
      },
      clientFactory: () => ({
        models: async id => {
          requested.push(id);
          if (failAll || id === 'case-b') throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
          return payload(id);
        },
        saveModelPolicy: async () => ({ok: true})
      })
    });

    assert.equal(await panel.refresh(), false);
    assert.equal(panel.getState().loadedCaseId, null);
    assert.equal(panel.getState().pendingCaseId, null, 'Si refresh inicial falla en todos los candidatos, pendingCaseId debe limpiarse');
    const retryBtn = container.findAll(el => el.className.includes('motores-retry-btn'))[0];
    assert.equal(retryBtn.hidden, false);

    // Backend recovers ONLY on case-a (case-b still fails) -> retryBtn MUST run refresh() and load case-a!
    failAll = false;
    requested.length = 0;
    retryBtn.click();
    await tick(); await tick(); await tick();
    assert.equal(requested[0], 'case-a', 'retryBtn sin datos previos debe re-ejecutar refresh() probando desde case-a');
    assert.equal(panel.getState().loadedCaseId, 'case-a');
    assert.equal(panel.getState().selectedCaseId, 'case-a');
    panel.dispose();
  }

  // 6b: External loadCase initiated mid-refresh() aborts the candidate loop immediately via loadEpoch
  {
    const {doc} = makeMiniDom();
    const container = doc.createElement('div'); doc.body.append(container);
    let rejectSlowA = null;
    let armSlowA = false;
    const requested = [];
    const panel = mountMotoresPresupuesto({
      container, doc,
      transport: {
        listAuthorized: async () => ({
          ok: true,
          cases: [
            {case_id: 'case-a', name: 'Proyecto A', can_enqueue: true, agent_ready: true},
            {case_id: 'case-b', name: 'Proyecto B', can_enqueue: true, agent_ready: true},
            {case_id: 'case-c', name: 'Proyecto C', can_enqueue: true, agent_ready: true}
          ]
        })
      },
      clientFactory: () => ({
        models: async id => {
          requested.push(id);
          if (id === 'case-a' && armSlowA) return new Promise((_, rej) => { rejectSlowA = () => rej(new Error('slow_fail')); });
          return payload(id);
        },
        saveModelPolicy: async () => ({ok: true})
      })
    });

    // Initial load succeeds on case-a so caseSel is mounted
    assert.equal(await panel.refresh(), true);
    assert.equal(panel.getState().loadedCaseId, 'case-a');

    // Start a second refresh() where case-a hangs and will fail
    armSlowA = true;
    requested.length = 0;
    const refreshPromise = panel.refresh();
    await tick(); await tick();
    // User switches explicitly to case-b while refresh() is awaiting case-a
    const caseSel = container.findAll(el => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Seleccionar autón')[0];
    assert.ok(caseSel);
    caseSel.value = 'case-b';
    caseSel.dispatch('change');
    await tick(); await tick();
    assert.equal(panel.getState().loadedCaseId, 'case-b');

    // Now case-a fails; refresh() loop MUST abort without trying case-c or overwriting case-b!
    rejectSlowA();
    await refreshPromise;
    await tick();
    assert.equal(panel.getState().loadedCaseId, 'case-b');
    assert.equal(requested.includes('case-c'), false, 'El bucle for de refresh() debe abortar si loadEpoch cambió externamente');
    panel.dispose();
  }
});

test('Menores M2, M3, M4: agent-menu consulta YodRoomWork, room-work-runtime aísla backoff por endpoint y conserva sesión human_ui en 403 puntual, agent-workspace-core revalida época tras 403', async t => {
  // M2: agent-menu consults win.YodRoomWork.snapshot() for auton_status (baja/standby)
  {
    const {mountAgentMenu} = await import('../despacho3d/agent-menu.mjs');
    const {createDOM} = require('./helpers/puesto-dom.cjs');
    const {doc, win} = createDOM();
    const sel = {case_id: 'c-baja', name: 'Caso Baja', avatar: {case_id: 'c-baja', name: 'Baja'}, can_enqueue: true, agent_ready: true};
    const btn = doc.createElement('button'); btn.id = 'circulo-open'; doc.body.append(btn);
    win.YodResidentAgents = {
      getSelection: () => sel,
      getAuthorizedCases: () => [sel],
      subscribe: () => () => {},
      subscribeAuthorizedProfiles: () => () => {}
    };
    win.YodRoomWork = {
      snapshot: () => [{case_id: 'c-baja', auton_status: {admission: 'baja'}}]
    };
    let wsCalls = 0;
    win.YodVoiceWorkspace = {openForCase: async () => { wsCalls++; return true; }, isOpen: () => true};
    const prevCE = global.CustomEvent; global.CustomEvent = win.CustomEvent;
    try {
      assert.equal(mountAgentMenu({doc, win}), true);
      assert.equal(await win.YodAgentMenu.openForCase('c-baja', 'conversaciones', {explicitVoice: true}), false);
      assert.equal(wsCalls, 0, 'agent-menu debe consultar YodRoomWork.snapshot() y bloquear voz cuando admission es baja');
    } finally {
      if (prevCE === undefined) delete global.CustomEvent; else global.CustomEvent = prevCE;
    }
  }

  // M3: room-work-runtime indexes unavailableUntil by `${path}:${caseId}` and preserves human_ui on non-revocation 403
  {
    const {mountRoomWorkRuntime} = await import('../despacho3d/panels/room-work-runtime.mjs');
    const {officeFastSessions} = await import('../despacho3d/office-preparation.mjs?v=m1705');
    officeFastSessions.forget();
    let now = Date.now();
    const seenUrls = [];
    const win = {
      YodResidentAgents: {
        subscribeAuthorizedProfiles: fn => { fn([{id: 'c-iso', case_id: 'c-iso', entity_kind: 'case', name: 'Caso Iso'}]); return () => {}; },
        getSelection: () => ({case_id: 'c-iso'})
      },
      addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
      CustomEvent: function(t, o) { this.type = t; this.detail = o?.detail; }
    };
    const doc = {hidden: false, addEventListener() {}, removeEventListener() {}};
    const rt = mountRoomWorkRuntime({
      win, doc, now: () => now, requestTimeoutMs: 12000,
      transport: {
        mintFastSession: async ({case_id}) => ({ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: now + 300_000, channel: 'human_ui'})
      },
      fetchImpl: async url => {
        const p = new URL(url).pathname;
        seenUrls.push(p);
        if (p === '/computer/work') return {ok: false, status: 403, json: async () => ({ok: false, error: 'browser_forbidden'})};
        if (p === '/fast/auton-status') return {ok: true, status: 200, json: async () => ({ok: true, case_id: 'c-iso', admission: 'alta', activity: 'waiting', observed_at: new Date(now).toISOString()})};
        return {ok: true, status: 200, json: async () => ({ok: true})};
      }
    });
    t.after(() => { rt.dispose(); officeFastSessions.forget(); });
    await new Promise(r => setTimeout(r, 35));
    assert.ok(seenUrls.includes('/computer/work'), 'Consultó /computer/work');
    assert.ok(seenUrls.includes('/fast/auton-status'), 'Error en /computer/work JAMÁS debe bloquear /fast/auton-status por 60 s');
    assert.equal(officeFastSessions.has('c-iso', 'human_ui'), true, '403 puntual (browser_forbidden) NO debe borrar la sesión compartida human_ui');
    rt.dispose();
    officeFastSessions.forget();
  }

  // M4 + R2: agent-workspace-core re-verifies own !== generation || disposed after await r.json() on 403; mobile CSS bounds voice-state-card and uses position:fixed on .voice-options[open] so overflow-y:auto never clips Audio y conexión
  const wsSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  assert.match(wsSrc, /if\(r\.status===403\)\{[\s\S]*?await r\.json\(\)[\s\S]*?if\(own!==generation\|\|disposed\)throw Error\('session_changed'\);/);
  const wsCss = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace.css'), 'utf8');
  const mobSection = wsCss.slice(wsCss.indexOf('@media(max-width:850px){'));
  assert.match(mobSection, /\.voice-sidebar \.voice-state-card\{[^}]*max-height:\s*132px;[^}]*overflow-y:\s*auto/);
  assert.match(mobSection, /\.voice-sidebar \.voice-options\[open\]\{[^}]*position:\s*fixed;[^}]*bottom:\s*136px/);

  // R1: reopening same case with open(selection, 'ppp') stays silent so Puesto 2 (Ruiseñor) lands in conversation instead of jumping to PPP
  {
    const {createWorkspace} = await import('../despacho3d/agent-workspace-core.mjs');
    const {doc} = makeMiniDom();
    const container = doc.createElement('div');
    doc.body.append(container);
    const sel = {
      case_id: 'torre-ruisenor',
      name: 'Torre Ruiseñor',
      can_enqueue: true,
      agent_ready: true,
      goals: {ready: false},
      ppp: {case_id: 'torre-ruisenor', board_case_id: 'b-rui', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=b-rui'}
    };
    const viewEvents = [];
    const win = {
      location: {href: 'https://yod-portal.pages.dev/despacho3d/', origin: 'https://yod-portal.pages.dev'},
      crypto: globalThis.crypto,
      CustomEvent: function(t, o) { this.type = t; this.detail = o?.detail; },
      fetch: async () => Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: [], sessions: [], items: [], drafts: []}),
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent(ev) { if (ev?.type === 'yod-workspace-view') viewEvents.push(ev.detail); }
    };
    const prevCE = global.CustomEvent; global.CustomEvent = win.CustomEvent;
    const transport = {
      async read({case_id}) { return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: sel.name}, documents: []}}; },
      async mintFastSession({case_id}) { return {ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: Date.now() + 300_000, channel: 'human_ui'}; },
      onMessage() { return () => {}; },
      dispose() {}
    };
    try {
      const ws = createWorkspace({mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}), container, getSelection: () => sel, transport, ownsTransport: false, win, doc});
      t.after(() => ws.dispose());
      ws.open(sel, 'ppp');
      ws.setActive(false);
      ws.open(sel, 'ppp');
      assert.deepEqual(viewEvents, [], 'Reabrir el mismo caso con open(sel, "ppp") NO debe despachar yod-workspace-view para no sacar a Ruiseñor de Conversación');
      ws.setTab('ppp');
      assert.deepEqual(viewEvents, [{case_id: 'torre-ruisenor', tab: 'ppp'}], 'Un cambio explícito setTab("ppp") SÍ despacha yod-workspace-view');
    } finally {
      if (prevCE === undefined) delete global.CustomEvent; else global.CustomEvent = prevCE;
    }
  }
});

// ============================================================================
// Guardrails: agents.js === 470 B, 0 PR #398 files, 0 forbidden tokens
// ============================================================================
test('Ola G guardrails Portal: agents.js = 470 B, 0 archivos PR #398 y 0 literales prohibidos en agent-workspace-core.mjs', () => {
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470);
  const wsSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  assert.doesNotMatch(wsSrc, /localStorage|sessionStorage|innerHTML|getUserMedia/);
  assert.match(wsSrc, /async function refresh\(\)\{/);

  const pr398 = new Set([
    'docs/Guia_Sala_YOD_OS.md',
    'mercado/hermosillo-2020-2030/index.html',
    'obra-app/index.html',
    'obra.html',
    'os/adapters/marketing.js',
    'os/app.js',
    'os/despacho-section.js',
    'os/embudo-estado.js',
    'os/embudo-pila.css',
    'os/embudo-pila.js',
    'os/index.html',
    'os/shell.js',
    'os/ui-chrome.js',
    'os/versiones.json',
    'os/yod-cargador.js',
    'tablero.html',
    'tests/embudo-estado.test.cjs',
    'tests/embudo-sala.test.cjs',
    'track-alysa.html',
    'track-codesarrollos.html',
    'track-maria.html'
  ]);
  const changed = execFileSync('git', ['diff', '--name-only', 'origin/main'], {cwd: ROOT, encoding: 'utf8'})
    .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  assert.deepEqual(changed.filter(f => pr398.has(f)), []);
});
