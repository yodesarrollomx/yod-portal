import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  TU_PALABRA_FILTERS,
  formatReceiptStatus,
  formatModelsLine,
  mountTuPalabra,
  mountTuPalabraLauncher
} from '../despacho3d/tu-palabra.mjs';
import {validateCouncil, councilRoleName} from '../despacho3d/council-model.mjs';
import {mountCouncil} from '../despacho3d/council-view.mjs';
import {createFastLaneClient, FastLaneError} from '../despacho3d/fast-lane.mjs';
import {PANEL_REGISTRY} from '../despacho3d/panel-loader.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.style = {
        props: new Map(),
        setProperty(k, v) { this.props.set(k, String(v)); }
      };
      this.className = '';
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.type = '';
      this.parentNode = null;
      this.onclick = null;
      this.onchange = null;
      this.onsubmit = null;
      this.oninput = null;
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
      const valid = nodes.filter(n => n && typeof n === 'object');
      for (const n of valid) n.parentNode = this;
      this.children.unshift(...valid);
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      this.append(...nodes);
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
    contains(node) {
      if (node === this) return true;
      return this.children.some(c => c.contains(node));
    }
    click() {
      if (this.disabled) return;
      if (typeof this.onclick === 'function') this.onclick({preventDefault() {}, target: this});
      for (const fn of this.listeners.get('click') || []) fn({preventDefault() {}, target: this});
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
  const doc = {
    head,
    body,
    activeElement: null,
    createElement: tag => new El(tag),
    querySelector: sel => head.querySelector(sel) || body.querySelector(sel),
    querySelectorAll: sel => [...head.querySelectorAll(sel), ...body.querySelectorAll(sel)]
  };
  return {doc, El};
}

function makeSampleInbox(overrides = {}) {
  const items = overrides.items || [
    {
      item_id: 'ppp:prop-1',
      kind: 'ppp',
      case_id: 'caso-hmo',
      case_label: 'Torre Ruiseñor',
      proposal_id: 'prop-1',
      title: 'Propuesta de ajuste PPP',
      summary: 'Ajustar superficie del terreno a 5,200 m².',
      severity: 'routine',
      status: 'pending',
      requires_webauthn: true,
      receipt: {
        receipt_id: 'tp-rcpt-ppp1',
        item_id: 'ppp:prop-1',
        kind: 'ppp',
        case_id: 'caso-hmo',
        severity: 'routine',
        status: 'pending',
        external_notified: false,
        external_reason: 'in_app_only_routine'
      }
    },
    {
      item_id: 'draft:gmail:d-901',
      kind: 'draft',
      case_id: 'caso-hmo',
      case_label: 'Torre Ruiseñor',
      title: 'Borrador de correo: Avance de obra',
      summary: 'Resumen mensual listo para autorización de Dirección.',
      severity: 'routine',
      status: 'pending',
      model_used: 'openai:gpt-6.1-terra',
      draft: {channel: 'gmail', gmail_draft_id: 'd-901', recipient_label: 'Socio A'},
      receipt: {
        receipt_id: 'tp-rcpt-drf1',
        item_id: 'draft:gmail:d-901',
        kind: 'draft',
        case_id: 'caso-hmo',
        severity: 'routine',
        status: 'pending',
        external_notified: false,
        external_reason: 'in_app_only_routine'
      }
    },
    {
      item_id: 'council:sess-1',
      kind: 'council',
      case_id: 'caso-hmo',
      case_label: 'Torre Ruiseñor',
      session_id: 'sess-1',
      title: 'Dictamen de corrida financiera',
      summary: 'Revisión rápida concluida con respaldo documental.',
      severity: 'routine',
      status: 'pending',
      council_mode: 'routine',
      model_used: 'openai:gpt-6.2-sol',
      models_used: [{role: 'quick_review', canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', verdict: 'pass'}],
      receipt: {
        receipt_id: 'tp-rcpt-cn1',
        item_id: 'council:sess-1',
        kind: 'council',
        case_id: 'caso-hmo',
        severity: 'routine',
        status: 'pending',
        external_notified: false,
        external_reason: 'in_app_only_routine',
        model_used: 'openai:gpt-6.2-sol'
      }
    }
  ];
  return {
    ok: true,
    schema: 1,
    case_id: 'caso-hmo',
    scope: 'case',
    counts: {
      total: items.length,
      pending: items.filter(i => i.status === 'pending').length,
      by_kind: {
        ppp: items.filter(i => i.kind === 'ppp' && i.status === 'pending').length,
        draft: items.filter(i => i.kind === 'draft' && i.status === 'pending').length,
        council: items.filter(i => i.kind === 'council' && i.status === 'pending').length
      }
    },
    items,
    receipts: items.map(i => i.receipt),
    updated_at: new Date().toISOString()
  };
}

function makeFakeToken(claims) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${'b'.repeat(64)}`;
}

// ============================================================================
// 1. Tu Palabra tray: badge, 4 filters, models, receipts, manual 3-model milestone, F5 persistence
// ============================================================================
test('1. Bandeja Tu Palabra: badge real, filtros (Todo/PPP/Borradores/Consejo v2), modelos, recibos, botón 3 modelos en paralelo y persistencia tras F5', async () => {
  const {doc} = makeDom();
  const host = doc.createElement('section');
  doc.body.append(host);

  // Simulated /var/data durable backend state that persists across reload (F5)
  let serverState = makeSampleInbox();
  const calls = [];
  let openedPpp = null;

  const request = async (path, opts = {}) => {
    calls.push({path, method: opts.method || 'GET', body: opts.body || null});
    if (path.startsWith('/tu-palabra') && (opts.method || 'GET') === 'GET') {
      return structuredClone(serverState);
    }
    if (path === '/council/run-milestone') {
      const target = serverState.items.find(i => i.session_id === opts.body.session_id);
      target.council_mode = 'milestone';
      target.severity = 'milestone';
      target.models_used = [
        {role: 'development', canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', verdict: 'pass'},
        {role: 'market_capital', canonical_id: 'google:gemini-4-neon', provider: 'google', verdict: 'pass'},
        {role: 'critic', canonical_id: 'anthropic:claude-opus-5.5', provider: 'anthropic', verdict: 'pass'}
      ];
      target.model_used = 'openai:gpt-6.2-sol, google:gemini-4-neon, anthropic:claude-opus-5.5';
      target.receipt.severity = 'milestone';
      target.receipt.external_notified = true;
      target.receipt.external_reason = 'sent_milestone';
      return {ok: true, mode: 'milestone', session: {id: target.session_id}, models_used: target.models_used};
    }
    if (path === '/tu-palabra/decide') {
      const target = serverState.items.find(i => i.item_id === opts.body.item_id);
      target.status = opts.body.decision;
      target.receipt.status = opts.body.decision;
      target.receipt.decision_note = 'Guardado en /var/data';
      serverState.counts.pending = serverState.items.filter(i => i.status === 'pending').length;
      serverState.counts.by_kind[target.kind] = serverState.items.filter(i => i.kind === target.kind && i.status === 'pending').length;
      return {ok: true, request_id: opts.body.request_id, item: target, receipt: target.receipt, counts: serverState.counts};
    }
    throw Error('unexpected_path:' + path);
  };

  assert.deepEqual(TU_PALABRA_FILTERS.map(f => f.label), ['Todo', 'PPP', 'Borradores', 'Consejo v2']);
  assert.equal(formatReceiptStatus({external_notified: false, external_reason: 'in_app_only_routine'}), 'Solo en oficina');
  assert.equal(formatReceiptStatus({external_notified: true, external_reason: 'sent_milestone'}), 'Aviso de hito enviado');

  const tray = mountTuPalabra({
    container: host,
    doc,
    request,
    getCase: () => 'caso-hmo',
    canWrite: () => true,
    onOpenPpp: item => { openedPpp = item; },
    uuid: () => 'req-ui-1'
  });

  await tray.open('caso-hmo');
  assert.equal(host.hidden, false);
  assert.equal(host.querySelector('[data-tp-count]').textContent, '3');
  assert.equal(host.querySelectorAll('.tp-card').length, 3);
  assert.match(host.textContent, /Solo en oficina/);
  assert.match(host.textContent, /openai:gpt-6\.2-sol/);
  assert.match(host.textContent, /Borrador Gmail · ID d-901/);

  // Filter buttons work accurately
  host.querySelector('[data-tp-filter="ppp"]').click();
  assert.equal(host.querySelectorAll('.tp-card').length, 1);
  assert.equal(host.querySelector('.tp-card').getAttribute('data-kind'), 'ppp');
  // Clicking PPP CTA opens PPP board (never bypasses WebAuthn!)
  host.querySelector('[data-tp-open-ppp]').click();
  assert.equal(openedPpp.proposal_id, 'prop-1');

  host.querySelector('[data-tp-filter="draft"]').click();
  assert.equal(host.querySelectorAll('.tp-card').length, 1);
  assert.equal(host.querySelector('.tp-card').getAttribute('data-kind'), 'draft');

  host.querySelector('[data-tp-filter="council"]').click();
  assert.equal(host.querySelectorAll('.tp-card').length, 1);
  assert.equal(host.querySelector('.tp-card').getAttribute('data-kind'), 'council');

  // Click manual button "Pedir Consejo completo (3 modelos en paralelo)"
  const msBtn = host.querySelector('[data-tp-milestone]');
  assert.equal(msBtn.textContent, 'Pedir Consejo completo (3 modelos en paralelo)');
  msBtn.click();
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.ok(calls.some(c => c.path === '/council/run-milestone' && c.body?.session_id === 'sess-1'));
  assert.match(host.textContent, /openai:gpt-6\.2-sol · google:gemini-4-neon · anthropic:claude-opus-5\.5/);
  assert.match(host.textContent, /Aviso de hito enviado/);
  assert.equal(formatModelsLine(serverState.items[2]), 'openai:gpt-6.2-sol · google:gemini-4-neon · anthropic:claude-opus-5.5');

  // Approve council item -> durable decision
  await tray.decide(serverState.items[2], 'approved');
  assert.equal(host.querySelector('[data-tp-count]').textContent, '2');
  assert.match(host.textContent, /Aprobado/);

  // Simulate full F5 page reload: dispose old UI and mount a brand-new instance reading GET /tu-palabra
  tray.dispose();
  assert.equal(host.children.length, 0);

  const reloaded = mountTuPalabra({
    container: host,
    doc,
    request,
    getCase: () => 'caso-hmo',
    canWrite: () => true
  });
  await reloaded.open('caso-hmo');
  assert.equal(host.querySelector('[data-tp-count]').textContent, '2', 'Tras F5 conserva conteo exacto desde /var/data');
  assert.match(host.textContent, /Aviso de hito enviado/, 'Tras F5 conserva estado del recibo durable');
  assert.match(host.textContent, /tp-rcpt-cn1/, 'Tras F5 conserva receipt_id durable');
  assert.match(host.textContent, /Aprobado/, 'Tras F5 conserva decisión durable');

  // Verify responsive CSS injected for desktop (1280px) and mobile (390px, zero horizontal overflow)
  const cssEl = doc.querySelector('style[data-yod-tu-palabra-css]');
  assert.ok(cssEl, 'Estilos responsivos de Tu Palabra inyectados');
  assert.match(cssEl.textContent, /box-sizing:border-box/);
  assert.match(cssEl.textContent, /overflow-x:hidden/);
  assert.match(cssEl.textContent, /overflow-wrap:anywhere/);
  assert.match(cssEl.textContent, /@media\(max-width:480px\)/);

  reloaded.dispose();
});

// ============================================================================
// 2. 403 director_only_forbidden: Tu Palabra & Council View hide cleanly with 0 residue
// ============================================================================
test('2. Ocultamiento limpio ante 403 director_only_forbidden en Tu Palabra, Launcher y Council View sin dejar residuos', async () => {
  const {doc} = makeDom();
  const forbiddenErr = () => Object.assign(new Error('director_only_forbidden'), {status: 403, code: 'director_only_forbidden'});

  // 2a. mountTuPalabra hides completely on 403
  const tpHost = doc.createElement('section');
  doc.body.append(tpHost);
  let lastMeta = null;
  const tray = mountTuPalabra({
    container: tpHost,
    doc,
    request: async () => { throw forbiddenErr(); },
    onCountChange: (count, info) => { lastMeta = {count, info}; }
  });
  const loaded = await tray.open('caso-hmo');
  assert.equal(loaded, false);
  assert.equal(tray.isForbidden(), true);
  assert.equal(tpHost.hidden, true);
  assert.equal(tpHost.children.length, 0, 'Cero nodos residuales tras 403');
  assert.equal(tpHost.textContent, '', 'Cero texto residual tras 403');
  assert.equal(lastMeta.count, 0);
  assert.equal(lastMeta.info.forbidden, true);
  tray.dispose();

  // 2b. mountTuPalabraLauncher hides FAB & drawer completely on 403
  const launcher = mountTuPalabraLauncher({
    doc,
    request: async () => { throw forbiddenErr(); }
  });
  await launcher.refresh();
  assert.equal(launcher.isForbidden(), true);
  const fab = doc.querySelector('[data-tu-palabra-launcher]');
  assert.equal(fab.hidden, true);
  launcher.dispose();

  // 2c. mountCouncil hides cleanly on 403 and supports Consejo v2 manual 3-model milestone for Dirección
  const councilHost = doc.createElement('section');
  doc.body.append(councilHost);
  const cForbidden = mountCouncil({
    container: councilHost,
    doc,
    getCase: () => 'caso-hmo',
    canWrite: () => true,
    request: async () => { throw forbiddenErr(); }
  });
  cForbidden.open('caso-hmo');
  await new Promise(r => setImmediate(r));
  assert.equal(cForbidden.isHidden(), true);
  assert.equal(councilHost.hidden, true);
  assert.equal(councilHost.children.length, 0, 'Council View sin residuos ante 403');
  cForbidden.clear();

  // 2d. Council View with Consejo v2 routine -> manual milestone 3 models
  assert.equal(councilRoleName('market_capital'), 'Mercado y Capital');
  assert.equal(councilRoleName('quick_review'), 'Revisión rápida');

  const routineModel = {
    ok: true,
    schema: 1,
    case_id: 'caso-hmo',
    sessions: [{
      id: 'sess-v2',
      case_id: 'caso-hmo',
      goal_id: 'g-1',
      title: 'Entrega comercial',
      revision: 2,
      mode: 'routine',
      severity: 'routine',
      state: 'ready',
      stage: 'potential',
      deterministic_check: {ok: true, tokens_used: 0, issues: []},
      reviews: [{role: 'quick_review', round: 1, verdict: 'pass', comment: 'Completo e1', evidence_ids: ['e1'], model_used: 'openai:gpt-6.2-sol', provider_used: 'openai'}],
      feedback: [],
      tasks: [],
      summary: 'Resumen respaldado',
      updated_at: new Date().toISOString(),
      notification: {state: 'in_app_only', reason: 'in_app_only_routine'}
    }]
  };
  assert.equal(validateCouncil(routineModel, 'caso-hmo').sessions[0].mode, 'routine');

  const milestoneModel = structuredClone(routineModel);
  milestoneModel.sessions[0].mode = 'milestone';
  milestoneModel.sessions[0].severity = 'milestone';
  milestoneModel.sessions[0].revision = 3;
  milestoneModel.sessions[0].notification = {state: 'sent', reason: 'sent_milestone'};
  milestoneModel.sessions[0].reviews.push(
    {role: 'development', round: 2, verdict: 'pass', comment: 'OK dev', evidence_ids: ['e1'], model_used: 'openai:gpt-6.2-sol', provider_used: 'openai'},
    {role: 'market_capital', round: 2, verdict: 'pass', comment: 'OK mkt', evidence_ids: ['e1'], model_used: 'google:gemini-4-neon', provider_used: 'google'},
    {role: 'critic', round: 2, verdict: 'pass', comment: 'OK crit', evidence_ids: ['e1'], model_used: 'anthropic:claude-opus-5.5', provider_used: 'anthropic'}
  );

  const councilCalls = [];
  const cDirector = mountCouncil({
    container: councilHost,
    doc,
    getCase: () => 'caso-hmo',
    canWrite: () => true,
    uuid: () => 'ms-cv-1',
    request: async (path, body) => {
      councilCalls.push({path, body});
      if (path === '/council/read') return routineModel;
      if (path === '/council/run-milestone') return milestoneModel;
      throw Error('unexpected');
    }
  });
  cDirector.open('caso-hmo');
  await new Promise(r => setImmediate(r));
  assert.match(councilHost.textContent, /Modo Rutina/);
  assert.match(councilHost.textContent, /Modelo: openai:gpt-6\.2-sol/);
  assert.match(councilHost.textContent, /Correo: Solo en oficina/);

  const cvMsBtn = councilHost.querySelector('[data-council-milestone="true"]');
  assert.equal(cvMsBtn.textContent, 'Pedir Consejo completo (3 modelos en paralelo)');
  cvMsBtn.click();
  await new Promise(r => setImmediate(r));
  assert.ok(councilCalls.some(c => c.path === '/council/run-milestone' && c.body.session_id === 'sess-v2'));
  assert.match(councilHost.textContent, /Modo Hito \(3 modelos en paralelo\)/);
  assert.match(councilHost.textContent, /google:gemini-4-neon/);
  assert.match(councilHost.textContent, /anthropic:claude-opus-5\.5/);
  cDirector.clear();
});

// ============================================================================
// 3. fast-lane.mjs client methods + lazy wiring + 0/22 PR #398 files + agents.js 470 B
// ============================================================================
test('3. fast-lane.mjs client (tuPalabra/decide/runCouncilMilestone), carga diferida en panel-loader/office-shell, 0 archivos PR #398 y agents.js 470 B', async () => {
  const now = Date.now();
  const token = makeFakeToken({v: 1, case_id: 'caso-hmo', sub: 'direccion@aurum.test', channel: 'human_ui', iat: now, exp: now + 300_000});
  const requests = [];
  let mode403 = false;

  const client = createFastLaneClient({
    channel: 'human_ui',
    mint: async () => ({ok: true, case_id: 'caso-hmo', token, endpoint: 'https://yod-cloud.onrender.com', expires_at: now + 300_000, channel: 'human_ui'}),
    fetchImpl: async (url, init) => {
      requests.push({url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : null});
      if (mode403) {
        return new Response(JSON.stringify({ok: false, error: 'director_only_forbidden'}), {status: 403, headers: {'Content-Type': 'application/json'}});
      }
      return new Response(JSON.stringify({ok: true, items: [], counts: {total: 0, pending: 0, by_kind: {ppp: 0, draft: 0, council: 0}}}), {status: 200, headers: {'Content-Type': 'application/json'}});
    }
  });

  const tp = await client.tuPalabra({case_id: 'caso-hmo', scope: 'global'});
  assert.equal(tp.ok, true);
  assert.match(requests.at(-1).url, /\/tu-palabra\?scope=global$/);

  await client.tuPalabraDecide({case_id: 'caso-hmo', request_id: 'req-d1', item_id: 'draft:1', decision: 'approved'});
  assert.match(requests.at(-1).url, /\/tu-palabra\/decide$/);

  await client.runCouncilMilestone({case_id: 'caso-hmo', request_id: 'req-m1', session_id: 'sess-1'});
  assert.match(requests.at(-1).url, /\/council\/run-milestone$/);

  mode403 = true;
  await assert.rejects(
    client.tuPalabra({case_id: 'caso-hmo'}),
    err => err instanceof FastLaneError && err.code === 'director_only_forbidden' && err.status === 403
  );

  // Lazy registration in panel-loader.mjs & zero static import of tu-palabra.mjs in office-shell.mjs
  assert.equal(PANEL_REGISTRY['tu-palabra']?.module, './tu-palabra.mjs?v=m1803');
  const shellSrc = readFileSync(join(ROOT, 'despacho3d', 'office-shell.mjs'), 'utf8');
  assert.equal(/^\s*import\s+.*tu-palabra\.mjs/m.test(shellSrc), false, 'office-shell.mjs NO debe importar estáticamente tu-palabra.mjs');
  assert.match(shellSrc, /panelLoader\.load\('tu-palabra'\)/);

  const wsSrc = readFileSync(join(ROOT, 'despacho3d', 'agent-workspace-core.mjs'), 'utf8');
  assert.match(wsSrc, /createLazyPanel\('\.\/tu-palabra\.mjs\?v=m1803'/);
  assert.match(wsSrc, /director_only_forbidden/);

  // Invariant: despacho3d/agents.js intact at exact 470 bytes
  assert.equal(statSync(join(ROOT, 'despacho3d', 'agents.js')).size, 470, 'despacho3d/agents.js debe permanecer intacto en 470 B');

  // Invariant: ZERO PR #398 (Sala de Edición) files touched
  const pr398Files = new Set([
    'architecture-impact.json',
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
  const overlap = changed.filter(f => pr398Files.has(f));
  assert.deepEqual(overlap, [], `Ningún archivo de Sala de Edición (PR #398) debe tocarse: ${overlap.join(', ')}`);
});
