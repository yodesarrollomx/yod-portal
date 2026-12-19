import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  PUBLIC_READONLY_BADGE_LABEL,
  RESEARCH_SUBMIT_LABEL,
  LOCAL_BRIDGE_HEALTH_URL,
  LOCAL_BRIDGE_UNAVAILABLE_TEXT,
  SEMAPHORE_EXPLANATION,
  isSafePublicCitationUrl,
  formatMicroUsd,
  mountComputerUsePanel
} from '../despacho3d/computer-use-panel.mjs';
import {createFastLaneClient, FastLaneError} from '../despacho3d/fast-lane.mjs';
import {PANEL_REGISTRY, createPanelLoader} from '../despacho3d/panel-loader.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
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
      createElement: tag => new El(tag),
      querySelector: sel => head.querySelector(sel) || body.querySelector(sel),
      querySelectorAll: sel => [...head.querySelectorAll(sel), ...body.querySelectorAll(sel)]
    }
  };
}

function makeFakeToken(claims) {
  const body = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return `${body}.${'a'.repeat(64)}`;
}

// ============================================================================
// 1. Nivel 1 UI: etiqueta solo web pública, modelo activo + selector puntual,
//    pasos ejecutados, citas HTTPS seguras, costo exacto USD y alerta de inyección
// ============================================================================
test('1. computer-use-panel.mjs Nivel 1: etiqueta solo web pública, selector de modelos, citas seguras, costo USD y alerta prompt injection', async () => {
  // Validadores puros
  assert.equal(isSafePublicCitationUrl('https://www.inegi.org.mx/mercados/sonora'), true);
  assert.equal(isSafePublicCitationUrl('http://www.inegi.org.mx/mercados'), false);
  assert.equal(isSafePublicCitationUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicCitationUrl('https://127.0.0.1/admin'), false);
  assert.equal(isSafePublicCitationUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicCitationUrl('https://bbva.mx/login'), false);
  assert.equal(isSafePublicCitationUrl('https://sat.gob.mx/'), false);
  assert.equal(isSafePublicCitationUrl('https://mail.google.com/'), false);
  assert.equal(isSafePublicCitationUrl('https://yodesarrollomx.github.io/potenciales-yod/'), false);

  assert.equal(formatMicroUsd(2256), '$0.002256 USD');
  assert.equal(formatMicroUsd(6512), '$0.006512 USD');
  assert.equal(formatMicroUsd(1_500_000), '$1.5000 USD');
  assert.equal(formatMicroUsd(0), '$0.0000 USD');

  const {doc} = makeDom();
  const host = doc.createElement('div');
  doc.body.append(host);

  const apiCalls = [];
  let localBridgeCalls = 0;

  const panel = mountComputerUsePanel({
    container: host,
    doc,
    getCase: () => 'caso-hmo',
    localFetch: async () => {
      localBridgeCalls++;
      throw new Error('bridge_off');
    },
    request: async (path, opts = {}) => {
      apiCalls.push({path, method: opts.method || 'GET', body: opts.body});
      if (path === '/computer/capabilities') {
        return {
          ok: true,
          case_id: 'caso-hmo',
          sandbox_mode: 'public_readonly',
          active_model: {
            canonical_id: 'openai:gpt-6.1-terra',
            provider: 'openai',
            model: 'gpt-6.1-terra',
            label: 'OpenAI · GPT-6.1 Terra'
          },
          eligible_models: [
            {canonical_id: 'openai:gpt-6.1-terra', provider: 'openai', label: 'OpenAI · GPT-6.1 Terra', configured: true},
            {canonical_id: 'google:gemini-3.8-flash', provider: 'google', label: 'Google · Gemini 3.8 Flash', configured: true}
          ],
          limits: {max_steps: 6, sandbox_mode: 'public_readonly'}
        };
      }
      if (path === '/computer/research') {
        return {
          ok: true,
          sandbox_mode: 'public_readonly',
          model_used: opts.body.model_id || 'openai:gpt-6.1-terra',
          model_label: opts.body.model_id === 'google:gemini-3.8-flash' ? 'Google · Gemini 3.8 Flash' : 'OpenAI · GPT-6.1 Terra',
          provider: opts.body.model_id === 'google:gemini-3.8-flash' ? 'google' : 'openai',
          steps: [
            {step: 1, action: 'open', url: 'https://www.inegi.org.mx/mercados', status: 'completed', blocked: false, cost_micro_usd: 2256},
            {step: 2, action: 'done', url: 'https://www.inegi.org.mx/mercados', status: 'completed', blocked: false, cost_micro_usd: 2000}
          ],
          citations: [
            {url: 'https://www.inegi.org.mx/mercados', title: 'INEGI Mercados'},
            {url: 'javascript:alert(1)', title: 'Inyección XSS'},
            {url: 'https://bbva.mx/privado', title: 'Banco bloqueado'}
          ],
          summary: 'Valor de vivienda pública consultado en INEGI.',
          total_cost_micro_usd: 4256,
          suspected_injections: 2
        };
      }
      throw new Error('unexpected_path:' + path);
    }
  });

  await panel.open('caso-hmo');

  // Cero polling automático al puente local al abrir el panel
  assert.equal(localBridgeCalls, 0, 'Nunca debe hacer polling automático al puente local 127.0.0.1:8799');

  // Etiqueta fija de solo web pública + modelo activo + botón principal
  const badge = host.querySelector('[data-cu-readonly-badge="true"]');
  assert.ok(badge);
  assert.equal(badge.textContent, PUBLIC_READONLY_BADGE_LABEL);

  const activePill = host.querySelector('[data-cu-active-model="openai:gpt-6.1-terra"]');
  assert.ok(activePill);
  assert.match(activePill.textContent, /OpenAI · GPT-6\.1 Terra/);

  const select = host.querySelector('[data-cu-model-select="true"]');
  assert.ok(select);
  assert.equal(select.children.length, 3, 'Automático + 2 modelos Computer Use disponibles');

  const submitBtn = host.querySelector('[data-cu-submit="true"]');
  assert.equal(submitBtn.textContent, RESEARCH_SUBMIT_LABEL);

  // Ejecutar investigación puntual con Google Gemini 3.8 Flash
  panel.setFormValues({
    url: 'https://www.inegi.org.mx/mercados',
    goal: 'Consultar indicadores públicos',
    model_id: 'google:gemini-3.8-flash',
    detail: 'high'
  });
  const res = await panel.submitResearch();
  assert.equal(res.ok, true);
  assert.equal(apiCalls.at(-1).path, '/computer/research');
  assert.equal(apiCalls.at(-1).method, 'POST');
  assert.equal(apiCalls.at(-1).body.model_id, 'google:gemini-3.8-flash');
  assert.equal(apiCalls.at(-1).body.detail, 'high');

  // Pasos ejecutados, costo exacto USD y alerta de prompt injection visibles
  const steps = host.querySelectorAll('[data-cu-step]');
  assert.equal(steps.length, 2);

  const costEl = host.querySelector('[data-cu-cost-usd]');
  assert.ok(costEl);
  assert.equal(costEl.getAttribute('data-cu-cost-micro-usd'), '4256');
  assert.match(costEl.textContent, /\$0\.004256 USD/);

  const injectionAlert = host.querySelector('[data-cu-injection-alert="2"]');
  assert.ok(injectionAlert, 'Debe mostrar alerta visible si detectó prompt injection');
  assert.equal(injectionAlert.getAttribute('role'), 'alert');
  assert.match(injectionAlert.textContent, /prompt injection/i);

  // Citas clicables seguras: solo la URL pública HTTPS sobrevive con target="_blank" y rel="noopener noreferrer"
  const citationLinks = host.querySelectorAll('a[data-cu-citation-link="true"]');
  assert.equal(citationLinks.length, 1, 'Citas javascript: y bbva.mx deben descartarse');
  assert.equal(citationLinks[0].getAttribute('href'), 'https://www.inegi.org.mx/mercados');
  assert.equal(citationLinks[0].getAttribute('target'), '_blank');
  assert.equal(citationLinks[0].getAttribute('rel'), 'noopener noreferrer');

  panel.dispose();
});

// ============================================================================
// 2. Nivel 2 UI: colapsado por defecto (<details>), leyenda Semáforo 1T,
//    0 polling automático y consulta manual limpia sin errores en consola
// ============================================================================
test('2. computer-use-panel.mjs Nivel 2: colapsado por defecto, Semáforo claro, 0 polling automático y consulta manual limpia', async () => {
  const {doc} = makeDom();
  const host = doc.createElement('div');
  doc.body.append(host);

  const bridgeUrls = [];
  let bridgeMode = 'offline';

  // Capturar cualquier ruido accidental en console.error / console.warn
  const consoleErrors = [];
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...a) => consoleErrors.push(a.join(' '));
  console.warn = (...a) => consoleErrors.push(a.join(' '));

  try {
    const panel = mountComputerUsePanel({
      container: host,
      doc,
      request: async () => ({ok: true, active_model: null, eligible_models: [], limits: {max_steps: 6}}),
      localFetch: async url => {
        bridgeUrls.push(url);
        if (bridgeMode === 'offline') throw new Error('Failed to fetch');
        return new Response(JSON.stringify({
          ok: true,
          service: 'yod-chrome-bridge',
          version: '1.0.0',
          paired: true,
          connected: true
        }), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
    });

    await panel.open('caso-hmo');

    // Nivel 2 colapsado por defecto (<details> con open === false)
    const details = host.querySelector('details[data-cu-level2-details="true"]');
    assert.ok(details);
    assert.equal(details.open, false, 'Nivel 2 debe iniciar colapsado por defecto');

    // Leyenda completa del Semáforo 1T
    const legend = host.querySelector('[data-cu-semaphore-legend="true"]');
    assert.ok(legend);
    assert.match(legend.textContent, new RegExp(SEMAPHORE_EXPLANATION.green.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(legend.textContent, new RegExp(SEMAPHORE_EXPLANATION.yellow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(legend.textContent, new RegExp(SEMAPHORE_EXPLANATION.red.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    // Sin clic manual -> 0 consultas a 127.0.0.1:8799
    assert.equal(bridgeUrls.length, 0);

    // Clic manual cuando el puente está apagado / celular -> texto limpio, 0 errores en consola
    const checkBtn = host.querySelector('[data-cu-check-bridge="true"]');
    assert.ok(checkBtn);
    checkBtn.click();
    await new Promise(r => setTimeout(r, 10));

    assert.deepEqual(bridgeUrls, [LOCAL_BRIDGE_HEALTH_URL]);
    const statusOffline = host.querySelector('[data-cu-bridge-status="true"]');
    assert.equal(statusOffline.textContent, LOCAL_BRIDGE_UNAVAILABLE_TEXT);
    assert.equal(consoleErrors.length, 0, 'No debe emitir errores en consola cuando el puente local no responde');

    // Clic manual cuando el puente local responde activo
    bridgeMode = 'online';
    const checkBtn2 = host.querySelector('[data-cu-check-bridge="true"]');
    checkBtn2.click();
    await new Promise(r => setTimeout(r, 10));
    const statusOnline = host.querySelector('[data-cu-bridge-status="true"]');
    assert.match(statusOnline.textContent, /YOD Chrome Bridge activo en esta Chromebook/);
    assert.equal(consoleErrors.length, 0);

    panel.dispose();
  } finally {
    console.error = origError;
    console.warn = origWarn;
  }

  // Verificar estáticamente que computer-use-panel.mjs no tiene setInterval ni polling automático
  const panelSrc = readFileSync(join(ROOT, 'despacho3d', 'computer-use-panel.mjs'), 'utf8');
  assert.equal(/setInterval\s*\(/.test(panelSrc), false, 'computer-use-panel.mjs JAMÁS debe hacer polling automático con setInterval');
});

// ============================================================================
// 3. Cliente fast-lane.mjs (computerCapabilities / computerResearch),
//    panel-loader.mjs ('computer-use' -> ./computer-use-panel.mjs?v=m1806),
//    agent-workspace-core.mjs, agents.js = 470 B y 0/16 (+0/22) archivos PR #398
// ============================================================================
test('3. fast-lane.mjs client, panel-loader lazy, workspace mount, agents.js = 470 B y 0 archivos PR #398 tocados', async () => {
  const now = Date.now();
  const token = makeFakeToken({v: 1, case_id: 'caso-hmo', sub: 'direccion@aurum.test', channel: 'human_ui', iat: now, exp: now + 300_000});
  const seen = [];
  let forceError = null;

  const client = createFastLaneClient({
    channel: 'human_ui',
    mint: async () => ({ok: true, case_id: 'caso-hmo', token, endpoint: 'https://yod-cloud.onrender.com', expires_at: now + 300_000, channel: 'human_ui'}),
    fetchImpl: async (url, init) => {
      seen.push({url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : null});
      if (forceError) {
        return new Response(JSON.stringify({ok: false, error: forceError.code}), {status: forceError.status, headers: {'Content-Type': 'application/json'}});
      }
      if (url.endsWith('/computer/capabilities')) {
        return new Response(JSON.stringify({
          ok: true,
          sandbox_mode: 'public_readonly',
          active_model: {canonical_id: 'openai:gpt-6.1-terra', label: 'OpenAI · GPT-6.1 Terra'},
          eligible_models: [],
          limits: {max_steps: 6, sandbox_mode: 'public_readonly'}
        }), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
      if (url.endsWith('/computer/research')) {
        return new Response(JSON.stringify({
          ok: true,
          sandbox_mode: 'public_readonly',
          model_used: 'openai:gpt-6.1-terra',
          provider: 'openai',
          steps: [],
          citations: [],
          summary: 'Listo',
          total_cost_micro_usd: 2256,
          suspected_injections: 0
        }), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
      return new Response('{}', {status: 404});
    }
  });

  const caps = await client.computerCapabilities('caso-hmo');
  assert.equal(caps.ok, true);
  assert.equal(caps.limits.max_steps, 6);
  assert.match(seen.at(-1).url, /\/computer\/capabilities$/);
  assert.equal(seen.at(-1).method, 'GET');

  const research = await client.computerResearch('caso-hmo', {
    url: 'https://www.inegi.org.mx/mercados',
    goal: 'Consultar datos públicos',
    detail: 'low'
  });
  assert.equal(research.ok, true);
  assert.equal(research.total_cost_micro_usd, 2256);
  assert.match(seen.at(-1).url, /\/computer\/research$/);
  assert.equal(seen.at(-1).method, 'POST');

  forceError = {status: 403, code: 'computer_use_url_blocked'};
  await assert.rejects(
    client.computerResearch('caso-hmo', {url: 'https://bbva.mx/', goal: 'Bloqueado'}),
    err => err instanceof FastLaneError && err.code === 'computer_use_url_blocked' && err.status === 403
  );

  forceError = {status: 400, code: 'computer_use_model_ineligible'};
  await assert.rejects(
    client.computerResearch('caso-hmo', {url: 'https://www.inegi.org.mx/', goal: 'Test', model_id: 'openai:gpt-6-luna'}),
    err => err instanceof FastLaneError && err.code === 'computer_use_model_ineligible' && err.status === 400
  );

  // Registro lazy en panel-loader.mjs y carga vía createPanelLoader
  assert.equal(PANEL_REGISTRY['computer-use']?.module, './computer-use-panel.mjs?v=m1806');
  const {doc} = makeDom();
  const host = doc.createElement('div');
  const loader = createPanelLoader({
    doc,
    importer: async spec => {
      assert.equal(spec, './computer-use-panel.mjs?v=m1806');
      return import('../despacho3d/computer-use-panel.mjs');
    }
  });
  const mounted = await loader.mountPanel('computer-use', host, {
    doc,
    request: async () => ({ok: true, active_model: null, eligible_models: [], limits: {max_steps: 6}})
  });
  assert.equal(mounted.ok, true);
  assert.ok(host.querySelector('[data-computer-use-panel="true"]'));
  loader.dispose();

  // Carga diferida: office-shell.mjs NO importa computer-use-panel.mjs estáticamente; agent-workspace-core.mjs sí lo monta lazy
  const shellSrc = readFileSync(join(ROOT, 'despacho3d', 'office-shell.mjs'), 'utf8');
  assert.equal(/^\s*import\s+.*computer-use-panel\.mjs/m.test(shellSrc), false, 'office-shell.mjs NO debe importar estáticamente computer-use-panel.mjs');
  const wsSrc = readFileSync(join(ROOT, 'despacho3d', 'agent-workspace-core.mjs'), 'utf8');
  assert.match(wsSrc, /createLazyPanel\('\.\/computer-use-panel\.mjs\?v=m1806'/);

  // Invariante: despacho3d/agents.js intacto en 470 B exactos
  assert.equal(statSync(join(ROOT, 'despacho3d', 'agents.js')).size, 470, 'despacho3d/agents.js debe permanecer intacto en 470 B');

  // Invariante: 0 archivos de Sala de Edición (PR #398) tocados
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
  assert.deepEqual(overlap, [], `Ningún archivo de PR #398 debe tocarse: ${overlap.join(', ')}`);
});
