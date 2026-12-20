import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {Conversation, paginateHistory} from '../despacho3d/conversation.mjs';
import {mountComputerUsePanel} from '../despacho3d/computer-use-panel.mjs';
import {mountCouncil} from '../despacho3d/council-view.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readRepoFile = rel => readFileSync(join(ROOT, rel), 'utf8');
const tick = () => new Promise(r => setImmediate(r));

function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.style = {props: {}, setProperty(k, v) { this.props[k] = v; }};
      this.className = '';
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.open = false;
      this.type = '';
      this.value = '';
      this.href = '';
      this.target = '';
      this.rel = '';
      this.required = false;
      this.placeholder = '';
      this.rows = 0;
      this.parentNode = null;
      this.onclick = null;
      this.onchange = null;
      this.oninput = null;
      this.onsubmit = null;
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map(c => c.textContent).join(' ');
    }
    set textContent(v) {
      this._text = String(v ?? '');
      if (this.children.length) this.children = [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) {
      for (const n of nodes) {
        if (n && typeof n === 'object') {
          n.parentNode = this;
          this.children.push(n);
        }
      }
    }
    prepend(...nodes) {
      for (const n of [...nodes].reverse()) {
        if (n && typeof n === 'object') {
          n.parentNode = this;
          this.children.unshift(n);
        }
      }
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      this.append(...nodes);
    }
    contains(target) {
      if (target === this) return true;
      return this.children.some(c => c.contains?.(target));
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter(x => x !== this);
        this.parentNode = null;
      }
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, event = {}) {
      for (const fn of this.listeners.get(type) || []) {
        fn({preventDefault() {}, target: this, ...event});
      }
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
      const mAttr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (mAttr) return this.findAll(el => mAttr[2] !== undefined ? el.getAttribute(mAttr[1]) === mAttr[2] : el.getAttribute(mAttr[1]) !== null);
      const mTagAttr = /^([a-z0-9]+)\[([^=\]]+)(?:="([^"]*)")?\]$/i.exec(sel);
      if (mTagAttr) return this.findAll(el => el.tagName === mTagAttr[1].toUpperCase() && (mTagAttr[3] !== undefined ? el.getAttribute(mTagAttr[2]) === mTagAttr[3] : el.getAttribute(mTagAttr[2]) !== null));
      if (sel.startsWith('.')) return this.findAll(el => el.className.split(/\s+/).includes(sel.slice(1)));
      return this.findAll(el => el.tagName === sel.toUpperCase());
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }
  const head = new El('head');
  const body = new El('body');
  return {
    doc: {
      head,
      body,
      activeElement: null,
      createElement: tag => new El(tag),
      querySelector: sel => head.querySelector(sel) || body.querySelector(sel),
      querySelectorAll: sel => [...head.querySelectorAll(sel), ...body.querySelectorAll(sel)]
    }
  };
}

// ============================================================================
// 1. #4 Rewind bug in live-voice-core.mjs: lastAutoPagedModel tracks exact
//    state.model reference so refresh() with same revision never rewinds to
//    Page 1, while partial failures never enter a loop.
// ============================================================================
test('Ola D #4: live-voice-core.mjs catches up after open() and refresh() with same revision, never rewinds to Page 1 and never loops on error', async () => {
  const src = readRepoFile('despacho3d/live-voice-core.mjs');
  assert.doesNotMatch(src, /_lastAutoPagedRevision/, 'Must remove legacy chat._lastAutoPagedRevision');
  assert.match(src, /chat\._lastAutoPagedModel/, 'Must track exact state.model reference on chat._lastAutoPagedModel');
  assert.match(src, /chatTimer=setInterval\([^\n]+/, 'Single-line chatTimer contract must remain intact');

  // Extract production catchUpPaginatedHistory + renderChat directly from live-voice-core.mjs
  const start = src.indexOf('  let chatTimer=null,lastChatVoicePhase=');
  const end = src.indexOf("  dialog.querySelector('.station-chat').addEventListener('toggle'", start);
  assert.ok(start > 0 && end > start, 'Production pagination block exists');
  const prodBlock = src.slice(start, end);

  const CASE = {
    ok: true,
    case_id: 'CASE-REWIND',
    name: 'Proyecto Rewind',
    url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit',
    can_enqueue: true,
    agent_ready: true
  };
  const msgs = Array.from({length: 120}, (_, i) => ({
    case_id: CASE.case_id,
    message_id: `m-${i}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    created_at: '2026-12-20T12:00:00.000Z',
    body_json: JSON.stringify(i % 2 === 0 ? {message: `Pregunta ${i}`} : {reply: `Respuesta ${i}`})
  }));
  const manyEvents = Array.from({length: 1005}, (_, i) => ({
    case_id: CASE.case_id,
    event_id: `ev-${i}`,
    kind: 'turn_saved',
    created_at: '2026-12-20T12:00:00.000Z'
  }));

  let failSecondPage = false;
  let readCalls = 0;
  const transport = {
    resolveCurrent: async () => CASE,
    read: async p => {
      readCalls++;
      if (!p.limit && !p.cursor) {
        return {
          ok: true, case_id: CASE.case_id, source_revision: 'rev-same',
          state: {case_id: CASE.case_id, revision: 'rev-same', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'},
          context: {identity: {case_id: CASE.case_id, name: CASE.name}, documents: [], memory: []},
          conversation: msgs, jobs: [], events: manyEvents
        };
      }
      if (failSecondPage && p.cursor) throw new Error('timeout');
      const page = paginateHistory(msgs, {cursor: p.cursor || null, limit: p.limit || 50});
      return {
        ok: true, case_id: CASE.case_id, source_revision: 'rev-same',
        state: {case_id: CASE.case_id, revision: 'rev-same', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'},
        context: {identity: {case_id: CASE.case_id, name: CASE.name}, documents: [], memory: []},
        conversation: page.items, jobs: [], events: manyEvents.slice(0, 5),
        pagination: page.pagination
      };
    }
  };

  const {doc} = makeDom();
  const nodes = {
    'station-messages': doc.createElement('div'),
    'station-send': doc.createElement('button'),
    'station-write': doc.createElement('button'),
    'station-message': doc.createElement('textarea'),
    'station-message-status': doc.createElement('p')
  };
  const dialog = doc.createElement('dialog');
  dialog.dataset.voicePhase = 'idle';

  let chatRef = null;
  const api = vm.runInNewContext(`(function(){
    let selection = initialSelection;
    let generation = 1;
    let accessPaused = false;
    let discussionDraftCase = null;
    const chat = makeChat(state => renderChat(state));
    ${prodBlock}
    return {
      chat,
      renderChat,
      resetAutoPage(){ generation++; chat._autoPagingHistory = false; chat._lastAutoPagedModel = null; },
      getLastAutoPagedModel: () => chat._lastAutoPagedModel
    };
  })()`, {
    initialSelection: CASE,
    makeChat: notify => {
      chatRef = new Conversation({transport, notify});
      return chatRef;
    },
    document: doc,
    dialog,
    node: id => nodes[id],
    agentName: () => 'Autón',
    voice: {snapshot: () => ({phase: 'idle', text_pending: false, text_sending: false, text_notice: ''})},
    formatResponseBadge: () => null,
    queueMicrotask
  });

  // 1) Initial open() auto-recovers into pagination and catches up to Respuesta 119
  assert.equal(await api.chat.open(CASE.case_id), true);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(api.chat.hasMoreHistory, false);
  assert.match(nodes['station-messages'].textContent, /Respuesta 119/);

  // 2) Background refresh() with SAME source_revision ('rev-same') creates a new paged Page 1 model
  //    and MUST catch up automatically to Respuesta 119 (never stay rewound at Page 1!)
  assert.equal(await api.chat.refresh(), true);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(api.chat.hasMoreHistory, false, 'refresh() must not stay rewound to Page 1');
  assert.match(nodes['station-messages'].textContent, /Respuesta 119/);

  // 3) Transient failure on Page 2 MUST NOT loop infinitely
  failSecondPage = true;
  const beforeFailReads = readCalls;
  assert.equal(await api.chat.refresh(), true);
  await new Promise(r => setTimeout(r, 30));
  const afterFailReads = readCalls;
  assert.equal(afterFailReads - beforeFailReads, 2, '1 refresh page-1 read + 1 failed loadMore attempt, ZERO loop');
  assert.equal(api.chat.hasMoreHistory, true);
  // Extra renderChat calls on the same failed model must NOT re-trigger loadMore
  api.renderChat(api.chat);
  api.renderChat(api.chat);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(readCalls, afterFailReads, 'Same failed state.model must not re-trigger auto-paging');

  // 4) Once network recovers, a fresh refresh() creates a new state.model and catches up again
  failSecondPage = false;
  assert.equal(await api.chat.refresh(), true);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(api.chat.hasMoreHistory, false);
  assert.match(nodes['station-messages'].textContent, /Respuesta 119/);

  chatRef.close();
});

// ============================================================================
// 2. #1/#2 Cross-origin PPP frame.allow in agent-workspace-core.mjs
// ============================================================================
test('Ola D #1/#2: agent-workspace-core.mjs sets WebAuthn + FedCM Permissions-Policy on bridged PPP iframe only and keeps async function refresh()', () => {
  const src = readRepoFile('despacho3d/agent-workspace-core.mjs');
  assert.match(src, /async function refresh\(\)\{/);
  const start = src.indexOf(' function mountBoard(){');
  const end = src.indexOf(' // Closing a panel must not discard', start);
  assert.ok(start > 0 && end > start, 'mountBoard block exists');
  const mountBoardSrc = src.slice(start, end);

  const runMount = link => {
    const {doc} = makeDom();
    const pppHost = doc.createElement('div');
    const pppActions = doc.createElement('div');
    const pppNote = doc.createElement('p');
    const boardRetry = doc.createElement('button');
    const boardSummary = doc.createElement('p');
    const el = (tag, text, cls) => {
      const n = doc.createElement(tag);
      if (text !== undefined) n.textContent = text;
      if (cls) n.className = cls;
      return n;
    };
    return vm.runInNewContext(`(function(){
      let frame = null, boardLink = null, nonce = null;
      let selected = {case_id: 'case-1', name: 'Amalaya'};
      let conversation = {documents: []};
      ${mountBoardSrc}
      mountBoard();
      return frame;
    })()`, {
      el,
      resolveBoard: () => link,
      win: {crypto: {randomUUID: () => 'nonce-1'}},
      postBoard() {},
      startBoardHandshake() {},
      pppHost, pppActions, pppNote, boardRetry, boardSummary
    });
  };

  const bridgedFrame = runMount({
    bridge: true,
    surface: 'ppp',
    url: 'https://yodesarrollomx.github.io/potenciales-yod/patrimonial.html?open=case-1&embed=1&agent=1&view=cards',
    external: 'https://yodesarrollomx.github.io/potenciales-yod/patrimonial.html?open=case-1'
  });
  assert.equal(bridgedFrame.allow, 'publickey-credentials-get; identity-credentials-get');
  assert.equal(bridgedFrame.referrerPolicy, 'strict-origin-when-cross-origin');

  const sheetFrame = runMount({
    bridge: false,
    surface: 'sheet',
    url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit',
    external: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit'
  });
  assert.equal(sheetFrame.allow, '');
  assert.equal(sheetFrame.referrerPolicy, 'no-referrer');
});

// ============================================================================
// 3. computer-use-panel.mjs: researching/checkingBridge/loadingCaps never stay
//    stuck after epoch++ (refresh or clear)
// ============================================================================
test('Ola D computer-use-panel.mjs: researching and checkingBridge release unconditionally on epoch++ and clear() resets all busy flags', async () => {
  const {doc} = makeDom();
  const host = doc.createElement('div');
  doc.body.append(host);

  let resolveResearch1;
  let researchCalls = 0;
  let resolveBridge1;
  let bridgeCalls = 0;

  const panel = mountComputerUsePanel({
    container: host,
    doc,
    getCase: () => 'case-cu',
    localFetch: async () => {
      bridgeCalls++;
      if (bridgeCalls === 1) {
        return new Promise(resolve => { resolveBridge1 = resolve; });
      }
      return new Response(JSON.stringify({ok: true, service: 'yod-chrome-bridge', paired: true, connected: true}), {
        status: 200,
        headers: {'Content-Type': 'application/json'}
      });
    },
    request: async (path, opts = {}) => {
      if (path === '/computer/capabilities') {
        return {ok: true, active_model: {canonical_id: 'openai:gpt-6.1-terra', label: 'Terra'}, eligible_models: [], limits: {max_steps: 6}};
      }
      if (path === '/computer/research') {
        researchCalls++;
        if (researchCalls === 1) {
          return new Promise(resolve => { resolveResearch1 = resolve; });
        }
        return {
          ok: true,
          model_used: 'openai:gpt-6.1-terra',
          steps: [{step: 1, action: 'done', status: 'completed', cost_micro_usd: 1000}],
          citations: [],
          summary: 'Segunda corrida exitosa',
          total_cost_micro_usd: 1000,
          suspected_injections: 0
        };
      }
      throw new Error('unexpected:' + path);
    }
  });

  await panel.open('case-cu');
  panel.setFormValues({url: 'https://www.inegi.org.mx/datos', goal: 'Verificar datos'});

  // Start submitResearch + checkLocalBridgeOnce, then advance epoch via refresh()
  const pResearch1 = panel.submitResearch();
  const pBridge1 = panel.checkLocalBridgeOnce();
  await panel.refresh(); // bumps epoch!

  // Settle stale promises from previous epoch
  resolveResearch1({ok: true, summary: 'stale', steps: [], citations: [], total_cost_micro_usd: 0});
  resolveBridge1(new Response(JSON.stringify({ok: true, service: 'yod-chrome-bridge', paired: false, connected: false}), {status: 200}));
  assert.equal(await pResearch1, null, 'Stale research returns null');
  assert.deepEqual(await pBridge1, {available: false}, 'Stale bridge check returns unavailable');

  // Flags MUST NOT be stuck: subsequent calls MUST execute normally!
  const res2 = await panel.submitResearch();
  assert.equal(res2?.ok, true);
  assert.equal(res2?.summary, 'Segunda corrida exitosa');
  assert.equal(researchCalls, 2);

  const br2 = await panel.checkLocalBridgeOnce();
  assert.equal(br2.available, true);
  assert.equal(bridgeCalls, 2);

  // clear() must reset loadingCaps, researching, checkingBridge and hide container cleanly
  panel.clear();
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
  await panel.open('case-cu');
  assert.equal(host.hidden, false);
  panel.setFormValues({url: 'https://www.inegi.org.mx/datos', goal: 'Post-clear'});
  const res3 = await panel.submitResearch();
  assert.equal(res3?.ok, true);
  assert.equal(researchCalls, 3);

  panel.dispose();
});

// ============================================================================
// 4. office-shell.mjs (#31 activePendingTicket cleanup + #16 Tu Palabra dedup)
// ============================================================================
test('Ola D #31/#16: office-shell.mjs clears activePendingTicket in showRadial/openForCase/#circulo-open and deduplicates Tu Palabra boot while loading', async () => {
  const src = readRepoFile('despacho3d/office-shell.mjs');
  assert.match(src, /showRadial\(caseId,\s*opts\)\s*\{\s*activePendingTicket\s*=\s*null;/);
  assert.match(src, /openForCase\(caseId,\s*target\)\s*\{\s*activePendingTicket\s*=\s*null;/);
  assert.match(src, /sceneController\.on\(circuloBtn,\s*'click',\s*\(\)\s*=>\s*\{\s*activePendingTicket\s*=\s*null;/);
  assert.match(src, /if\s*\(tuPalabraAutoCheckedCase\s*===\s*sel\.case_id\s*&&\s*\(tuPalabraRuntime\s*\|\|\s*tuPalabraLoading\)\)\s*return;/);

  // Behavioral check of production circuloFacade block
  const cStart = src.indexOf('  let circuloRuntime = null;');
  const cEnd = src.indexOf('  // --- Lightweight lazy trigger for Entorno', cStart);
  assert.ok(cStart > 0 && cEnd > cStart);
  const circuloSrc = src.slice(cStart, cEnd);

  let resolveCirculoMod;
  const {doc} = makeDom();
  const circuloBtn = doc.createElement('button');
  const fakeWin = {};
  const circuloApi = vm.runInNewContext(`(function(){
    let disposed = false;
    ${circuloSrc}
    return {circuloFacade, circuloBtn};
  })()`, {
    win: fakeWin,
    doc: {getElementById: id => id === 'circulo-open' ? circuloBtn : null},
    state: {},
    registerRuntimeHandle() {},
    sceneController: {on: (el, ev, fn) => el.addEventListener(ev, fn)},
    panelLoader: {
      load: () => new Promise(resolve => { resolveCirculoMod = resolve; }),
      clearFloatingPanelError() {},
      showFloatingPanelError() {}
    }
  });

  // Start pending while module is loading -> ticket is pending
  const t1 = circuloApi.circuloFacade.showPending('torre-ruisenor');
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t1), true);
  // showRadial supersedes pending -> MUST clear activePendingTicket immediately
  circuloApi.circuloFacade.showRadial('gaston');
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t1), false);

  // Start pending again, then openForCase -> MUST clear activePendingTicket immediately
  const t2 = circuloApi.circuloFacade.showPending('torre-ruisenor');
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t2), true);
  void circuloApi.circuloFacade.openForCase('gaston', 'ppp');
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t2), false);

  // Start pending again, then click #circulo-open -> MUST clear activePendingTicket immediately
  const t3 = circuloApi.circuloFacade.showPending('torre-ruisenor');
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t3), true);
  circuloBtn.click();
  assert.equal(circuloApi.circuloFacade.isPending('torre-ruisenor', t3), false);

  resolveCirculoMod({
    mountCirculoPanel: () => ({
      open() {}, showRadial() {}, showPending() { return 99; },
      openForCase: async () => true, isPending: () => false, close() {}, isOpen: () => false
    })
  });
  await tick();

  // Behavioral check of production maybeBootTuPalabra deduplication while loading
  const tpStart = src.indexOf('  let tuPalabraRuntime = null;');
  const tpEnd = src.indexOf('  async function openTuPalabra()', tpStart);
  assert.ok(tpStart > 0 && tpEnd > tpStart);
  const tpSrc = src.slice(tpStart, tpEnd);

  let resolveTpMod;
  let refreshCalls = 0;
  const tpApi = vm.runInNewContext(`(function(){
    let disposed = false;
    const residentApi = null;
    ${tpSrc}
    return {maybeBootTuPalabra};
  })()`, {
    doc: {hidden: false},
    win: {},
    state: {getSelection: () => ({case_id: 'case-tp', can_enqueue: true})},
    officeFastSessions: {},
    transport: {},
    registerRuntimeHandle() {},
    sceneController: {registerDisposable() {}},
    setShellTimer() {},
    panelLoader: {
      load: () => new Promise(resolve => { resolveTpMod = resolve; })
    }
  });

  const sel = {case_id: 'case-tp', can_enqueue: true};
  // Call maybeBootTuPalabra 3 times back-to-back while module is still loading
  tpApi.maybeBootTuPalabra(sel);
  tpApi.maybeBootTuPalabra(sel);
  tpApi.maybeBootTuPalabra(sel);
  resolveTpMod({
    mountTuPalabraLauncher: () => ({
      refresh: async () => { refreshCalls++; return true; },
      open: async () => true,
      dispose() {}
    })
  });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(refreshCalls, 1, 'Must issue only 1 GET /tu-palabra refresh while module is loading');
});

// ============================================================================
// 5. council-view.mjs (#14): archive inactive sessions when at 15-session cap
//    or after archive_required error with 0 closed sessions
// ============================================================================
function makeCouncilModel(states, caseId = 'case-council') {
  return {
    ok: true,
    schema: 1,
    case_id: caseId,
    sessions: states.map((state, idx) => ({
      id: `session-${idx + 1}`,
      case_id: caseId,
      goal_id: `goal-${idx + 1}`,
      title: `Entrega ${idx + 1}`,
      revision: 1,
      state,
      stage: 'potential',
      reviews: [],
      feedback: [],
      tasks: [],
      summary: 'Resumen sintético',
      updated_at: '2026-12-20T12:00:00.000Z',
      notification: {state: 'in_app_only'}
    }))
  };
}

test('Ola D #14: council-view.mjs enables Archivar inactivas (N) with {include_inactive: true} when 15 active sessions have 0 closed sessions', async () => {
  const {doc} = makeDom();
  const host = doc.createElement('section');
  const calls = [];
  let serverModel = makeCouncilModel([
    ...Array(12).fill('ready'),
    ...Array(3).fill('reviewing')
  ]);

  const view = mountCouncil({
    container: host,
    doc,
    getCase: () => 'case-council',
    canWrite: () => true,
    uuid: () => 'req-arch-1',
    request: async (path, body) => {
      calls.push({path, body});
      if (path === '/council/read') return serverModel;
      if (path === '/council/archive') {
        assert.equal(body.include_inactive, true, 'Must send {include_inactive: true}');
        serverModel = makeCouncilModel(Array(3).fill('reviewing'));
        return {...serverModel, archived_count: 12};
      }
      throw new Error('unexpected:' + path);
    }
  });

  view.open('case-council');
  await tick();

  const archBtn = host.querySelector('[data-council-archive="true"]');
  assert.ok(archBtn, 'Archive button must render at 15 sessions');
  assert.equal(archBtn.disabled, false, 'Archive button must be enabled for inactive sessions');
  assert.equal(archBtn.textContent, 'Archivar inactivas (12)');
  assert.equal(archBtn.getAttribute('data-council-archive-mode'), 'inactive');

  archBtn.click();
  await tick();

  const archCall = calls.find(c => c.path === '/council/archive');
  assert.deepEqual(archCall, {path: '/council/archive', body: {request_id: 'req-arch-1', include_inactive: true}});
  assert.match(host.textContent, /Se archivaron 12 sesión\(es\) inactiva\(s\)/);
  view.clear();
});

test('Ola D #14: council-view.mjs unlocks Archivar inactivas (N) after archive_required error even below 15 visible sessions, and keeps closed-only mode when closed sessions exist', async () => {
  // Case A: 12 ready sessions -> archive button disabled until archive_required arrives
  {
    const {doc} = makeDom();
    const host = doc.createElement('section');
    const calls = [];
    const model12 = makeCouncilModel(Array(12).fill('ready'));

    const view = mountCouncil({
      container: host,
      doc,
      getCase: () => 'case-council',
      canWrite: () => true,
      uuid: () => 'req-arch-2',
      request: async (path, body) => {
        calls.push({path, body});
        if (path === '/council/read') return model12;
        if (path === '/council/run-milestone') {
          const err = new Error('archive_required');
          err.code = 'archive_required';
          throw err;
        }
        if (path === '/council/archive') {
          return {...makeCouncilModel(['ready']), archived_count: 11};
        }
        throw new Error('unexpected:' + path);
      }
    });

    view.open('case-council');
    await tick();

    let archBtn = host.querySelector('[data-council-archive="true"]');
    assert.ok(archBtn);
    assert.equal(archBtn.disabled, true, 'Below 15 and before archive_required, 0 closed sessions stays disabled');

    // Trigger archive_required via runMilestone
    assert.equal(await view.runMilestone(), false);
    archBtn = host.querySelector('[data-council-archive="true"]');
    assert.equal(archBtn.disabled, false, 'archive_required unlocks inactive archiving');
    assert.equal(archBtn.textContent, 'Archivar inactivas (12)');
    assert.match(host.textContent, /Archivar inactivas/);

    archBtn.click();
    await tick();
    const archCall = calls.find(c => c.path === '/council/archive');
    assert.deepEqual(archCall, {path: '/council/archive', body: {request_id: 'req-arch-2', include_inactive: true}});
    view.clear();
  }

  // Case B: 15 sessions with 2 accepted -> keeps closed-only mode without include_inactive
  {
    const {doc} = makeDom();
    const host = doc.createElement('section');
    const calls = [];
    const modelMixed = makeCouncilModel([...Array(13).fill('ready'), 'accepted', 'interrupted']);

    const view = mountCouncil({
      container: host,
      doc,
      getCase: () => 'case-council',
      canWrite: () => true,
      uuid: () => 'req-arch-3',
      request: async (path, body) => {
        calls.push({path, body});
        if (path === '/council/read') return modelMixed;
        if (path === '/council/archive') {
          return {...makeCouncilModel(Array(13).fill('ready')), archived_count: 2};
        }
        throw new Error('unexpected:' + path);
      }
    });

    view.open('case-council');
    await tick();
    const archBtn = host.querySelector('[data-council-archive="true"]');
    assert.equal(archBtn.disabled, false);
    assert.equal(archBtn.textContent, 'Archivar cerradas (2)');
    assert.equal(archBtn.getAttribute('data-council-archive-mode'), 'closed');

    archBtn.click();
    await tick();
    const archCall = calls.find(c => c.path === '/council/archive');
    assert.deepEqual(archCall, {path: '/council/archive', body: {request_id: 'req-arch-3'}});
    view.clear();
  }
});

// ============================================================================
// 6. Guardrails: agents.js === 470 B and 0 PR #398 files touched
// ============================================================================
test('Ola D guardrails: despacho3d/agents.js === 470 B and 0 Sala de Edición (PR #398) files touched', () => {
  assert.equal(statSync(join(ROOT, 'despacho3d', 'agents.js')).size, 470);
  const pr398Files = new Set([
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
  assert.deepEqual(changed.filter(f => pr398Files.has(f)), []);
});
