'use strict';
// M17-05 · Bloque B (O05–O10): Descomposición modular real de agents.js (640 KB),
// carga diferida por panel, singletons estrictos, conservación de estado en 100 ciclos,
// aislamiento de fallos con Reintentar, dispose determinista y presupuesto JS >=50%.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const DESPACHO = path.join(ROOT, 'despacho3d');
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

// Certified Ola 3 baseline (commit fe1ef3522e21440aa8851e1e8f2ac04afabac2b6)
const BASELINE_STATIC_RAW = 1537389;
const BASELINE_STATIC_GZIP = 475842;
const BASELINE_BOOT_RAW = 1675077;
const BASELINE_BOOT_GZIP = 530112;

function walkInitialGraph(includeEagerBoot = false) {
  const html = fs.readFileSync(path.join(DESPACHO, 'index.html'), 'utf8');
  const mapM = html.match(/<script\s+type="importmap"[^>]*>([\s\S]*?)<\/script>/i);
  const importMap = mapM ? (JSON.parse(mapM[1]).imports || {}) : {};
  const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map(m => {
    const srcM = m[1].match(/\bsrc=['"]([^'"]+)['"]/i);
    return { src: srcM ? srcM[1] : null, attrs: m[1] };
  });

  const visited = new Map();
  const byRel = new Map();
  const queue = [];

  function resolveSpec(spec, fromFile) {
    if (importMap[spec]) spec = importMap[spec];
    if (!spec || /^(?:https?:|data:)/.test(spec) || (!spec.startsWith('.') && !spec.startsWith('/'))) return null;
    const [clean, query = ''] = spec.split('?');
    const abs = spec.startsWith('/') ? path.resolve(ROOT, '.' + clean) : path.resolve(fromFile === 'HTML' ? DESPACHO : path.dirname(fromFile), clean);
    const rel = path.relative(ROOT, abs);
    return { abs, rel, query, urlKey: rel + (query ? '?' + query : '') };
  }

  for (const s of scripts) {
    if (!s.src) continue;
    const res = resolveSpec(s.src.startsWith('.') || s.src.startsWith('/') ? s.src : './' + s.src, 'HTML');
    if (res) queue.push(res);
  }

  while (queue.length) {
    const item = queue.shift();
    if (visited.has(item.urlKey) || !fs.existsSync(item.abs) || !fs.statSync(item.abs).isFile()) continue;
    const buf = fs.readFileSync(item.abs);
    const isVendor = item.rel.includes('/vendor/');
    visited.set(item.urlKey, { ...item, raw: buf.length, gzip: zlib.gzipSync(buf).length, isVendor });
    if (!byRel.has(item.rel)) byRel.set(item.rel, new Set());
    byRel.get(item.rel).add(item.urlKey);

    if (!isVendor) {
      const code = buf.toString('utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
      const staticRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g;
      let m;
      while ((m = staticRe.exec(code)) !== null) {
        const next = resolveSpec(m[1] || m[2], item.abs);
        if (next && !visited.has(next.urlKey)) queue.push(next);
      }
      if (includeEagerBoot && item.rel.endsWith('scene-controller.mjs')) {
        const dynRe = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
        while ((m = dynRe.exec(code)) !== null) {
          if (m[1].includes('office-accessible') || m[1].includes('/panels/')) continue;
          const next = resolveSpec(m[1], item.abs);
          if (next && !visited.has(next.urlKey)) queue.push(next);
        }
      }
    }
  }

  let appRaw = 0, appGzip = 0, appUrls = 0;
  const duplicates = [];
  for (const entry of visited.values()) {
    if (entry.isVendor) continue;
    appRaw += entry.raw;
    appGzip += entry.gzip;
    appUrls++;
  }
  for (const [rel, urls] of byRel.entries()) {
    if (rel.includes('/vendor/')) continue;
    if (urls.size > 1) duplicates.push({ file: rel, urls: [...urls] });
  }
  return { scripts, visited, appRaw, appGzip, appUrls, duplicates, rels: new Set([...byRel.keys()]) };
}

function makeFakeDoc() {
  let doc;
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.className = '';
      this.textContent = '';
      this.hidden = false;
      this.value = '';
      this.ownerDocument = null;
      this.classList = {
        set: new Set(),
        toggle(c, on) { if (on === undefined) { this.set.has(c) ? this.set.delete(c) : this.set.add(c); } else if (on) this.set.add(c); else this.set.delete(c); },
        contains(c) { return this.set.has(c); }
      };
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parentNode = this; this.children.push(n); } } }
    appendChild(n) { this.append(n); return n; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    click() { for (const fn of this.listeners.get('click') || []) fn({ preventDefault() {} }); }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) c.findAll(pred, out);
      return out;
    }
  }
  doc = {
    head: null,
    body: null,
    createElement: tag => { const el = new El(tag); el.ownerDocument = doc; return el; },
    querySelectorAll: () => []
  };
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  return { doc, El };
}

test('O05 + O10 · Positiva y Negativa: 6 módulos núcleo, 0 paneles pesados en arranque, 0 duplicados ?v=, >=50% reducción', () => {
  // Verify 6 required core modules & deferred panels exist.
  for (const core of [
    'despacho3d/office-shell.mjs',
    'despacho3d/office-state.mjs',
    'despacho3d/panel-loader.mjs',
    'despacho3d/scene-controller.mjs',
    'despacho3d/voice-controller.mjs',
    'despacho3d/agent-workspace.mjs'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, core)), 'Falta módulo núcleo: ' + core);
  }
  for (const panel of [
    'agents-modal.mjs', 'terminal-panel.mjs', 'voice-runtime.mjs', 'ppp-panel.mjs',
    'knowledge-panel.mjs', 'council-panel.mjs', 'goals-panel.mjs', 'work-panel.mjs',
    'documents-panel.mjs', 'avatar-panel.mjs', 'entorno-panel.mjs', 'biblioteca-panel.mjs',
    'circulo-panel.mjs'
  ]) {
    assert.ok(fs.existsSync(path.join(DESPACHO, 'panels', panel)), 'Falta panel diferido: ' + panel);
  }

  // Monolithic 640 KB agents.js is retired (< 2 KB lightweight shim).
  assert.ok(fs.statSync(path.join(DESPACHO, 'agents.js')).size < 2048, 'agents.js monolito de 640 KB debe estar retirado');

  const staticGraph = walkInitialGraph(false);
  const bootGraph = walkInitialGraph(true);

  // Single module script entry, zero inline executable scripts (only importmap).
  const moduleScripts = staticGraph.scripts.filter(s => /type=['"]module['"]/i.test(s.attrs));
  assert.equal(moduleScripts.length, 1, 'Exactamente 1 <script type="module"> de entrada');
  assert.equal(moduleScripts[0].src, 'office-shell.mjs?v=m1705');
  const inlineScripts = staticGraph.scripts.filter(s => !s.src && !/type=['"]importmap['"]/i.test(s.attrs));
  assert.equal(inlineScripts.length, 0, 'Cero <script> inline sueltos (setTimeout 18000 gestionado en office-shell)');

  // Zero ?v= duplicate downloads across entire startup graph.
  assert.deepEqual(staticGraph.duplicates, [], '0 duplicados ?v= en grafo estático');
  assert.deepEqual(bootGraph.duplicates, [], '0 duplicados ?v= en grafo de arranque');

  // Negative O05: NONE of the deferred heavy modules may appear in initial startup graph!
  const forbiddenAtBoot = [
    'despacho3d/agents.js',
    'despacho3d/panels/agents-modal.mjs',
    'despacho3d/panels/terminal-panel.mjs',
    'despacho3d/panels/voice-runtime.mjs',
    'despacho3d/panels/ppp-panel.mjs',
    'despacho3d/panels/knowledge-panel.mjs',
    'despacho3d/panels/council-panel.mjs',
    'despacho3d/panels/goals-panel.mjs',
    'despacho3d/panels/work-panel.mjs',
    'despacho3d/panels/documents-panel.mjs',
    'despacho3d/panels/avatar-panel.mjs',
    'despacho3d/panels/entorno-panel.mjs',
    'despacho3d/panels/biblioteca-panel.mjs',
    'despacho3d/panels/circulo-panel.mjs',
    'despacho3d/live-voice-core.mjs',
    'despacho3d/live-voice.mjs',
    'despacho3d/agent-workspace-core.mjs',
    'despacho3d/knowledge-board.mjs',
    'despacho3d/council-view.mjs',
    'despacho3d/goals.mjs',
    'despacho3d/document-tray.mjs',
    'despacho3d/entorno.mjs',
    'despacho3d/biblioteca.mjs',
    'despacho3d/circulo.mjs',
    'despacho3d/conversation.mjs',
    'despacho3d/hairline-access.bundle.mjs',
    'despacho3d/office-accessible.mjs'
  ];
  for (const mod of forbiddenAtBoot) {
    assert.equal(bootGraph.rels.has(mod), false, `O05 violado: ${mod} cargado en arranque inicial`);
  }

  // O10: >= 50% reduction in raw and gzip initial JS vs certified Ola 3 baseline.
  const staticRawPct = ((BASELINE_STATIC_RAW - staticGraph.appRaw) / BASELINE_STATIC_RAW) * 100;
  const staticGzipPct = ((BASELINE_STATIC_GZIP - staticGraph.appGzip) / BASELINE_STATIC_GZIP) * 100;
  const bootRawPct = ((BASELINE_BOOT_RAW - bootGraph.appRaw) / BASELINE_BOOT_RAW) * 100;
  const bootGzipPct = ((BASELINE_BOOT_GZIP - bootGraph.appGzip) / BASELINE_BOOT_GZIP) * 100;

  assert.ok(staticRawPct >= 50, `Reducción estática raw debe ser >=50%, obtenido ${staticRawPct.toFixed(2)}%`);
  assert.ok(staticGzipPct >= 50, `Reducción estática gzip debe ser >=50%, obtenido ${staticGzipPct.toFixed(2)}%`);
  assert.ok(bootRawPct >= 50, `Reducción boot raw debe ser >=50%, obtenido ${bootRawPct.toFixed(2)}%`);
  assert.ok(bootGzipPct >= 50, `Reducción boot gzip debe ser >=50%, obtenido ${bootGzipPct.toFixed(2)}%`);
});

test('O05 · Singleflight y caché en panel-loader: 5 cargas simultáneas = 1 import(); 100 re-visitas = 0 imports extra', async () => {
  const { createPanelLoader } = await imp('despacho3d/panel-loader.mjs');
  const { doc } = makeFakeDoc();
  let importCount = 0;
  const loader = createPanelLoader({
    doc,
    styleLoader: async () => {},
    importer: async (_spec, panelId) => {
      importCount++;
      await new Promise(r => setTimeout(r, 5));
      return { panelId, mount: () => ({ update() {}, dispose() {} }) };
    }
  });

  // Negative/Concurrency: 5 simultaneous loads of the same panel trigger exactly 1 dynamic import.
  const concurrent = await Promise.all(Array.from({ length: 5 }, () => loader.load('council')));
  assert.equal(importCount, 1);
  assert.ok(concurrent.every(m => m === concurrent[0]));
  assert.equal(loader.isLoaded('council'), true);
  assert.equal(loader.isLoaded('terminal'), false, 'Panel no pedido permanece sin descargar');

  for (let i = 0; i < 100; i++) {
    await loader.load('council');
  }
  assert.equal(importCount, 1, '100 re-visitas servidas 100% desde caché');
  assert.equal(loader.getMetrics().cacheHits, 100);
  loader.dispose();
});

test('O06 · Positiva y Negativa: singletons estrictos de Escena 3D, Voz y FrameTransport bajo concurrencia', async () => {
  const { createOfficeState } = await imp('despacho3d/office-state.mjs');
  const { createSceneController } = await imp('despacho3d/scene-controller.mjs');
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');

  let transportCreated = 0;
  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => `uuid-${Math.random().toString(16).slice(2)}` },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };
  const state = createOfficeState({
    win: fakeWin,
    transportFactory: () => { transportCreated++; return { dispose() {} }; }
  });
  const tList = Array.from({ length: 20 }, () => state.getTransport());
  assert.equal(transportCreated, 1, 'Exactamente 1 transporte compartido');
  assert.ok(tList.every(t => t === tList[0]));

  // Scene singleton under concurrent mount() calls.
  let sceneStarts = 0;
  const sceneCtrl = createSceneController({
    win: fakeWin,
    doc: null,
    state,
    startSceneImpl: async () => {
      sceneStarts++;
      await new Promise(r => setTimeout(r, 5));
      return { scene: { traverse() {} }, renderer: { dispose() {} }, orbit: { dispose() {} } };
    }
  });
  const [s1, s2, s3] = await Promise.all([sceneCtrl.mount(), sceneCtrl.mount(), sceneCtrl.mount()]);
  const s4 = await sceneCtrl.mount();
  assert.equal(sceneStarts, 1, '0 escenas duplicadas bajo montajes simultáneos');
  assert.equal(sceneCtrl.getInstanceCount(), 1);
  assert.ok(s1 === s2 && s2 === s3 && s3 === s4);

  // Voice singleton under 10 concurrent double-clicks on "Hablar".
  let voiceCreated = 0;
  const voiceCtrl = createVoiceController({ win: fakeWin, doc: null, state });
  const factory = async ({ session_id, case_id }) => {
    voiceCreated++;
    await new Promise(r => setTimeout(r, 5));
    return { session_id, case_id, close() {} };
  };
  const sessions = await Promise.all(
    Array.from({ length: 10 }, () => voiceCtrl.startSession({ caseId: 'caso-01', sessionFactory: factory }))
  );
  assert.equal(voiceCreated, 1, '0 sesiones de Voz duplicadas bajo 10 clics simultáneos');
  assert.equal(voiceCtrl.getState().sessionsCreated, 1);
  assert.equal(voiceCtrl.getState().duplicateAttemptsBlocked, 9);
  assert.ok(sessions.every(s => s.session_id === sessions[0].session_id));

  voiceCtrl.dispose();
  sceneCtrl.dispose();
  state.dispose();
});

test('O07 + O10 · 100 ciclos de cambio de pestañas: p95 < 200 ms, 0 Voz duplicada, 0 pérdida de borrador y limpieza al cambiar sesión', async () => {
  const { createOfficeState } = await imp('despacho3d/office-state.mjs');
  const { createPanelLoader } = await imp('despacho3d/panel-loader.mjs');
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  const { createLightWorkspace } = await imp('despacho3d/agent-workspace.mjs');

  const { doc } = makeFakeDoc();
  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => `v-${Date.now()}-${Math.random()}` },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };
  const state = createOfficeState({ win: fakeWin, transportFactory: () => ({ dispose() {} }) });
  const loader = createPanelLoader({
    doc,
    styleLoader: async () => {},
    importer: async (_spec, panelId) => ({
      mount: (host, ctx) => {
        const p = doc.createElement('p');
        p.textContent = `${panelId}:${ctx.state.getActiveCaseId()}`;
        host.replaceChildren(p);
        return { update() {}, dispose() {} };
      }
    })
  });
  const voice = createVoiceController({ win: fakeWin, doc: null, state });
  const ws = createLightWorkspace({ container: doc.body, state, panelLoader: loader, voiceController: voice, doc });

  // Populate rich state BEFORE 100 tab switches.
  state.setSelection({ case_id: 'caso-01', name: 'Proyecto Alfa' });
  state.setSelectedEntity({ type: 'avatar', id: 'auton-alfa' });
  state.setCameraPose({ mode: 'walk', selected: 'potential', position: [7.2, 1.6, -5.4], rotation: [0, 1.2, 0], zoom: 1.5 });
  state.updateConversation('caso-01', { revision: 'rev-7', context_version: 7, messages: [{ id: 'm1', role: 'user', body: 'Hola' }] });
  state.trackPendingOp({ request_id: 'req-m1705-001', case_id: 'caso-01', kind: 'chat_send', message: 'Pendiente real' });
  state.setDraft('caso-01', 'chat', 'Borrador crítico del expediente 01 sin enviar');
  state.setDraft('caso-01', 'knowledge', 'Nota técnica versión B');

  let voiceSessions = 0;
  await voice.startSession({
    caseId: 'caso-01',
    sessionFactory: async ({ session_id }) => { voiceSessions++; return { session_id, close() {} }; }
  });
  const initialVoiceId = voice.getState().activeSessionId;

  const tabs = ['ppp', 'activity', 'tasks', 'knowledge', 'meeting', 'sources', 'avatar'];
  // Warm up once (first-time lazy load of each panel).
  for (const t of tabs) await ws.selectTab(t);

  // Measure 100 consecutive tab switches on already-loaded panels (O10).
  const durations = [];
  for (let i = 0; i < 100; i++) {
    const target = tabs[i % tabs.length];
    const t0 = performance.now();
    const res = await ws.selectTab(target);
    const dt = performance.now() - t0;
    assert.equal(res.ok, true);
    durations.push(dt);
  }
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.floor(durations.length * 0.95)];

  assert.ok(p95 < 200, `p95 cambio de pestaña cargada debe ser < 200 ms, obtenido ${p95.toFixed(2)} ms`);
  assert.equal(voiceSessions, 1, '0 sesiones de Voz duplicadas tras 100 ciclos');
  assert.equal(voice.getState().activeSessionId, initialVoiceId);
  assert.equal(voice.getState().phase, 'active');

  // O07: 100% state preservation after 100 consecutive switches.
  assert.equal(state.getActiveCaseId(), 'caso-01');
  assert.equal(state.getDraft('caso-01', 'chat'), 'Borrador crítico del expediente 01 sin enviar');
  assert.equal(state.getDraft('caso-01', 'knowledge'), 'Nota técnica versión B');
  assert.deepEqual(state.getSelectedEntity(), { type: 'avatar', id: 'auton-alfa' });
  assert.deepEqual(state.getCameraPose().position, [7.2, 1.6, -5.4]);
  assert.equal(state.getConversation('caso-01').context_version, 7);
  assert.equal(state.getPendingOps('caso-01').length, 1);
  assert.equal(state.getPendingOps('caso-01')[0].request_id, 'req-m1705-001');

  // Negative: session change / revocation MUST purge drafts & pending ops cleanly.
  state.resetForSessionChange();
  assert.equal(state.getDraft('caso-01', 'chat'), '');
  assert.equal(state.getPendingOps().length, 0);
  assert.equal(state.getActiveCaseId(), null);

  ws.dispose();
  voice.dispose();
  loader.dispose();
  state.dispose();
});

test('O08 · Positiva y Negativa: fallo en chunk diferido aislado a su panel + Reintentar recupera sin afectar 3D, Voz ni otras pestañas', async () => {
  const { createOfficeState } = await imp('despacho3d/office-state.mjs');
  const { createPanelLoader } = await imp('despacho3d/panel-loader.mjs');
  const { createSceneController } = await imp('despacho3d/scene-controller.mjs');
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  const { createLightWorkspace } = await imp('despacho3d/agent-workspace.mjs');

  const { doc } = makeFakeDoc();
  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => 'voice-o08-1' },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };
  const state = createOfficeState({ win: fakeWin, transportFactory: () => ({ dispose() {} }) });
  state.setSelection({ case_id: 'caso-08', name: 'Caso O08' });

  let councilShouldFail = true;
  let councilAttempts = 0;
  const loader = createPanelLoader({
    doc,
    styleLoader: async () => {},
    importer: async (_spec, panelId) => {
      if (panelId === 'council') {
        councilAttempts++;
        if (councilShouldFail) throw new Error('network_chunk_503');
      }
      return {
        mount: host => {
          const ok = doc.createElement('div');
          ok.setAttribute('data-mounted-panel', panelId);
          ok.textContent = `Panel ${panelId} listo`;
          host.replaceChildren(ok);
          return { update() {}, dispose() {} };
        }
      };
    }
  });

  const sceneCtrl = createSceneController({
    win: fakeWin, doc: null, state,
    startSceneImpl: async () => ({ scene: { traverse() {} }, renderer: { dispose() {} }, orbit: { dispose() {} } })
  });
  await sceneCtrl.mount();
  const voice = createVoiceController({ win: fakeWin, doc: null, state });
  await voice.startSession({ caseId: 'caso-08', sessionFactory: async ({ session_id }) => ({ session_id, close() {} }) });

  const ws = createLightWorkspace({ container: doc.body, state, panelLoader: loader, voiceController: voice, doc });

  // Open PPP first -> succeeds.
  const pppRes = await ws.selectTab('ppp');
  assert.equal(pppRes.ok, true);

  // Inject failure on Council (meeting tab) -> isolated error boundary ONLY in council host!
  const failRes = await ws.selectTab('meeting');
  assert.equal(failRes.ok, false);
  assert.equal(councilAttempts, 1);
  const meetingHost = ws.getHost('meeting');
  const alerts = meetingHost.findAll(n => n.getAttribute('role') === 'alert');
  const retryBtns = meetingHost.findAll(n => n.getAttribute('data-panel-retry') === 'council');
  assert.equal(alerts.length, 1, 'Aviso accesible role="alert" dentro del panel fallido');
  assert.equal(retryBtns.length, 1, 'Botón Reintentar dentro del panel fallido');

  // Verify isolation: 3D scene, active Voice, and other tabs remain 100% operational!
  assert.equal(sceneCtrl.isMounted(), true, 'Escena 3D sigue montada e intacta');
  assert.equal(voice.getState().phase, 'active', 'Sesión de Voz sigue activa');
  const workRes = await ws.selectTab('activity');
  assert.equal(workRes.ok, true, 'Otras pestañas operan normalmente');
  assert.equal(ws.getHost('ppp').findAll(n => n.getAttribute('role') === 'alert').length, 0);

  // Restore network and click Retry -> Council loads cleanly!
  councilShouldFail = false;
  retryBtns[0].click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(councilAttempts, 2);
  assert.equal(meetingHost.findAll(n => n.getAttribute('role') === 'alert').length, 0);
  assert.equal(meetingHost.findAll(n => n.getAttribute('data-mounted-panel') === 'council').length, 1);

  ws.dispose();
  voice.dispose();
  sceneCtrl.dispose();
  loader.dispose();
  state.dispose();
});

test('O09 · Positiva y Negativa: dispose() determinista libera 100% geometrías, materiales, texturas, listeners, timers y renderer; idempotente', async () => {
  const { createSceneController } = await imp('despacho3d/scene-controller.mjs');

  let disposedGeos = 0, disposedMats = 0, disposedTex = 0, disposedOrbit = 0, disposedObs = 0, disposedDisposables = 0;
  let rendererDisposed = false, canvasRemoved = false;

  const makeTex = () => ({ dispose() { disposedTex++; } });
  const sharedTex = makeTex();
  const envTex = makeTex();
  const mats = [
    { map: makeTex(), normalMap: makeTex(), roughnessMap: sharedTex, dispose() { disposedMats++; } },
    { map: sharedTex, emissiveMap: makeTex(), dispose() { disposedMats++; } }
  ];
  const meshes = [
    { geometry: { dispose() { disposedGeos++; } }, material: mats[0] },
    { geometry: { dispose() { disposedGeos++; } }, material: [mats[0], mats[1]] },
    { geometry: { dispose() { disposedGeos++; } }, material: mats[1] }
  ];
  const fakeScene = {
    environment: envTex,
    traverse(fn) { meshes.forEach(fn); }
  };
  const fakeRenderer = {
    domElement: { remove() { canvasRemoved = true; } },
    dispose() { rendererDisposed = true; }
  };

  const listeners = new Set();
  const fakeTarget = {
    addEventListener(type, fn, opts) {
      const rec = { type, fn };
      listeners.add(rec);
      opts?.signal?.addEventListener?.('abort', () => listeners.delete(rec), { once: true });
    },
    removeEventListener(type, fn) {
      for (const r of listeners) if (r.type === type && r.fn === fn) listeners.delete(r);
    }
  };

  const ctrl = createSceneController({
    win: fakeTarget,
    doc: null,
    startSceneImpl: async ctx => {
      ctx.on(fakeTarget, 'keydown', () => {});
      ctx.on(fakeTarget, 'resize', () => {});
      ctx.on(fakeTarget, 'pointermove', () => {});
      ctx.registerTimer(() => {}, 60000);
      ctx.registerInterval(() => {}, 60000);
      ctx.registerObserver({ disconnect() { disposedObs++; } });
      ctx.registerDisposable({ dispose() { disposedDisposables++; } });
      return { scene: fakeScene, renderer: fakeRenderer, orbit: { dispose() { disposedOrbit++; } } };
    }
  });

  await ctrl.mount();
  assert.equal(ctrl.getActiveListenerCount(), 3);
  assert.equal(ctrl.getActiveTimerCount(), 2);
  assert.equal(listeners.size, 3);

  const report = ctrl.dispose();
  assert.equal(report.disposed, true);
  assert.equal(ctrl.getActiveListenerCount(), 0, '0 listeners vivos');
  assert.equal(listeners.size, 0, 'AbortController desregistró todos los listeners');
  assert.equal(ctrl.getActiveTimerCount(), 0, '0 timers vivos');
  assert.equal(disposedGeos, 3, '100% geometrías liberadas');
  assert.equal(disposedMats, 2, '100% materiales liberados sin duplicar');
  assert.equal(disposedTex, 5, '100% texturas (incl. sharedTex y environment) liberadas sin duplicar');
  assert.equal(disposedOrbit, 1);
  assert.equal(disposedObs, 1);
  assert.equal(disposedDisposables, 1);
  assert.equal(rendererDisposed, true);
  assert.equal(canvasRemoved, true);

  // Negative: second dispose() is idempotent and mount() after dispose rejects cleanly.
  const second = ctrl.dispose();
  assert.equal(second.idempotent, true);
  assert.equal(disposedGeos, 3, 'No doble-dispose de geometrías');
  await assert.rejects(() => ctrl.mount(), /scene_controller_disposed/);
});

test('R2-02 (O05) · Grafo estático de voice-runtime / live-voice-core / agent-workspace-core no arrastra paneles pesados', () => {
  const visited = new Set();
  const queue = [path.join(ROOT, 'despacho3d/panels/voice-runtime.mjs')];
  while (queue.length) {
    const abs = queue.shift();
    const rel = path.relative(ROOT, abs);
    if (visited.has(rel) || !fs.existsSync(abs)) continue;
    visited.add(rel);
    const code = fs.readFileSync(abs, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
    const staticRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g;
    let m;
    while ((m = staticRe.exec(code)) !== null) {
      const spec = m[1] || m[2];
      if (!spec || (!spec.startsWith('.') && !spec.startsWith('/'))) continue;
      const clean = spec.split('?')[0];
      const next = spec.startsWith('/') ? path.resolve(ROOT, '.' + clean) : path.resolve(path.dirname(abs), clean);
      queue.push(next);
    }
  }
  const forbiddenHeavyPanels = [
    'despacho3d/council-view.mjs',
    'despacho3d/document-tray.mjs',
    'despacho3d/work-view.mjs',
    'despacho3d/knowledge-board.mjs',
    'despacho3d/meeting-view.mjs',
    'despacho3d/meeting-archive.mjs',
    'despacho3d/native-moac.mjs',
    'despacho3d/avatar-card.mjs',
    'despacho3d/entorno.mjs',
    'despacho3d/biblioteca.mjs',
    'despacho3d/panels/terminal-panel.mjs'
  ];
  for (const heavy of forbiddenHeavyPanels) {
    assert.equal(visited.has(heavy), false, `voice-runtime no debe importar estáticamente ${heavy}`);
  }
});

test('R2-03 (O06) · Transporte único real (1 listener message), vista prestada no destruye singleton y startSession rechazado no crea sesión ficticia', async () => {
  const { createOfficeState } = await imp('despacho3d/office-state.mjs');
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  const { crearControladorEntorno } = await imp('despacho3d/entorno.mjs');

  const msgListeners = new Set();
  const winListeners = new Map();
  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev', search: '?entorno=1' },
    parent: { postMessage() {} },
    crypto: { randomUUID: () => 'uuid-r2-03' },
    addEventListener(type, fn) {
      if (type === 'message') msgListeners.add(fn);
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'message') msgListeners.delete(fn);
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent() {}
  };

  const state = createOfficeState({ win: fakeWin });
  const primary = state.getFrameTransport();
  assert.equal(msgListeners.size, 1, 'Arranque: exactamente 1 listener message en window');

  // Shared borrowed view must NOT add a listener and its dispose() must NOT tear down primary transport.
  const borrowed1 = state.getSharedTransport();
  const borrowed2 = state.getSharedTransport();
  assert.equal(msgListeners.size, 1);
  borrowed1.dispose();
  assert.equal(primary.isAlive(), true, 'dispose() de consumidor no apaga transporte compartido');
  assert.equal(msgListeners.size, 1);

  // Entorno with injected shared transport must add 0 extra message listeners and clean up 100% on dispose().
  const { doc } = makeFakeDoc();
  const entornoBtn = doc.createElement('button');
  entornoBtn.id = 'entorno-open';
  doc.body.append(entornoBtn);
  const origGetById = doc.getElementById;
  doc.getElementById = id => id === 'entorno-open' ? entornoBtn : origGetById(id);
  const entornoCtrl = crearControladorEntorno({
    win: fakeWin, doc, transport: borrowed2, persistentes: true, politica: true, bindButton: false
  });
  assert.ok(entornoCtrl && entornoCtrl.ok);
  assert.equal(msgListeners.size, 1, 'Tras montar Entorno (Visitas + Permisos): sigue en 1 listener message');
  entornoCtrl.dispose();
  assert.equal(winListeners.get('yod-agent-arrived')?.size || 0, 0, 'Entorno dispose() limpia yod-agent-arrived');
  assert.equal(winListeners.get('yod-residents-ready')?.size || 0, 0, 'Entorno dispose() limpia yod-residents-ready');
  assert.equal(winListeners.get('yod-agents-ready')?.size || 0, 0, 'Entorno dispose() limpia yod-agents-ready');
  assert.equal(msgListeners.size, 1, 'Transporte singleton sigue vivo tras dispose() de Entorno');

  // Rejected openForCase() returning false MUST NOT create a fake active session or increment sessionsCreated.
  const voice = createVoiceController({
    win: fakeWin,
    doc: null,
    state,
    runtimeLoader: async () => ({
      mountVoiceRuntime: () => ({
        openForCase: async () => false,
        dispose() {}
      })
    })
  });
  const rejected = await voice.startSession({ caseId: 'caso-denegado' });
  assert.equal(rejected, null, 'startSession devuelve null cuando openForCase devuelve false');
  assert.equal(voice.getState().sessionsCreated, 0, '0 incrementos a sessionsCreated tras rechazo');
  assert.equal(voice.getState().activeSessions, 0, '0 sesiones activas tras rechazo');
  assert.equal(voice.getState().phase, 'idle', 'Fase regresa a idle (jamás active)');
  const openOk = await voice.openForCase('caso-denegado', 'ppp', { startVoice: true });
  assert.equal(openOk, false, 'openForCase(startVoice:true) devuelve false si la sesión fue rechazada');

  voice.dispose();
  state.dispose();
  assert.equal(msgListeners.size, 0, 'Tras officeState.dispose(): 0 listeners message vivos en window');
});

test('R2-04 (O07/O08) · Error boundary flotante con Reintentar + &retry=N y cancelación de apertura tardía en Voz', async () => {
  const { createPanelLoader } = await imp('despacho3d/panel-loader.mjs');
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  const { doc } = makeFakeDoc();
  const seenSpecs = [];
  let failOnce = true;

  const loader = createPanelLoader({
    doc,
    styleLoader: async () => {},
    importer: async spec => {
      seenSpecs.push(spec);
      if (failOnce) {
        failOnce = false;
        throw new Error('http_503');
      }
      return {
        mountVoiceRuntime: () => ({
          openForCase: async () => ({ close() {} }),
          dispose() {}
        })
      };
    }
  });

  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => 'voice-r2-04' },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };
  const voice = createVoiceController({ win: fakeWin, doc, panelLoader: loader });

  // 1) First open hits 503 -> returns false (0 unhandledrejection), shows floating role="alert" + Reintentar.
  const firstOk = await voice.openForCase('caso-r2-04', 'ppp', { startVoice: true });
  assert.equal(firstOk, false);
  assert.equal(voice.getState().sessionsCreated, 0);
  assert.equal(voice.getState().phase, 'idle');
  assert.equal(doc.body.findAll(n => n.getAttribute('role') === 'alert').length, 1);
  assert.equal(doc.body.findAll(n => n.getAttribute('data-panel-retry') === 'voice-runtime').length, 1);

  // 2) Retry uses cache-buster &retry=1 and recovers cleanly.
  const secondOk = await voice.openForCase('caso-r2-04', 'ppp', { startVoice: true });
  assert.equal(secondOk, true);
  assert.equal(seenSpecs.length, 2);
  assert.match(seenSpecs[1], /retry=1/, 'Reintento agrega &retry=1 para evitar caché negativa ESM');
  assert.equal(doc.body.findAll(n => n.getAttribute('role') === 'alert').length, 0);
  assert.equal(voice.getState().sessionsCreated, 1);
  assert.equal(voice.getState().phase, 'active');

  // 3) Slow runtime load cancelled by close() before resolution leaves session idle/closed.
  let resolveSlow;
  const slowVoice = createVoiceController({
    win: fakeWin,
    doc: null,
    runtimeLoader: () => new Promise(r => { resolveSlow = r; })
  });
  const pendingOpen = slowVoice.startSession({ caseId: 'caso-slow' });
  slowVoice.close();
  resolveSlow({ mountVoiceRuntime: () => ({ openForCase: async () => ({ close() {} }), dispose() {} }) });
  const slowResult = await pendingOpen;
  assert.equal(slowResult, null, 'Apertura cancelada durante importación lenta no activa sesión');
  assert.equal(slowVoice.getState().sessionsCreated, 0);
  assert.equal(slowVoice.getState().activeSessions, 0);

  slowVoice.dispose();
  voice.dispose();
  loader.dispose();
});

test('R3-02 (O06) · Voz: 2 aperturas simultáneas mismo caso (1 apertura), cambio A->B sin autocancelar, y cierre interno->reapertura real', async () => {
  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  let dialogOpen = false;
  let dialogCase = null;
  let openCalls = [];
  let closeDialogCb = null;

  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => `voice-r3-${openCalls.length + 1}` },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };

  const voice = createVoiceController({
    win: fakeWin,
    doc: null,
    runtimeLoader: async () => ({
      mountVoiceRuntime: ({ onDialogClose }) => {
        closeDialogCb = onDialogClose;
        return {
          isOpen: () => dialogOpen,
          isDialogOpen: () => dialogOpen,
          async closeSession() {
            dialogOpen = false;
            dialogCase = null;
          },
          async openForCase(caseId) {
            await new Promise(r => setTimeout(r, 15));
            if (caseId === 'caso-denegado') return false;
            if (dialogOpen && dialogCase && dialogCase !== caseId) return false;
            openCalls.push(caseId);
            dialogOpen = true;
            dialogCase = caseId;
            return true;
          },
          dispose() { dialogOpen = false; dialogCase = null; }
        };
      }
    })
  });

  // 1) Two concurrent opens for same case A -> BOTH succeed with exactly 1 effective open!
  const [ok1, ok2] = await Promise.all([
    voice.openForCase('caso-A', 'ppp', { startVoice: true }),
    voice.openForCase('caso-A', 'ppp', { startVoice: true })
  ]);
  assert.equal(ok1, true, 'Primera apertura concurrente A exitosa');
  assert.equal(ok2, true, 'Segunda apertura concurrente A comparte singleflight y es exitosa');
  assert.deepEqual(openCalls, ['caso-A'], 'Exactamente 1 apertura efectiva');
  assert.equal(voice.getState().sessionsCreated, 1);
  assert.equal(voice.getState().activeSessions, 1);
  assert.equal(voice.getState().activeCaseId, 'caso-A');
  assert.equal(dialogOpen, true);

  // 2) Case switch A -> B closes A without cancelling B's own generation and opens B exactly once!
  const switchOk = await voice.openForCase('caso-B', 'ppp', { startVoice: true });
  assert.equal(switchOk, true, 'Cambio A->B abre B limpiamente');
  assert.deepEqual(openCalls, ['caso-A', 'caso-B'], 'B se abre exactamente 1 vez');
  assert.equal(voice.getState().activeCaseId, 'caso-B');
  assert.equal(voice.getState().activeSessions, 1);
  assert.equal(voice.getState().phase, 'active');
  assert.equal(dialogOpen, true);
  assert.equal(dialogCase, 'caso-B');

  // 3) Internal dialog close -> voiceController transitions to idle -> reopen B really reopens dialog!
  dialogOpen = false;
  dialogCase = null;
  closeDialogCb();
  assert.equal(voice.getState().phase, 'idle', 'Cierre interno del diálogo sincroniza controlador a idle');
  assert.equal(voice.getState().activeSessions, 0);

  const reopenOk = await voice.openForCase('caso-B', 'ppp', { startVoice: true });
  assert.equal(reopenOk, true, 'Reapertura tras cierre interno exitosa');
  assert.equal(dialogOpen, true, 'Diálogo vuelve a quedar realmente abierto');
  assert.equal(dialogCase, 'caso-B');
  assert.deepEqual(openCalls, ['caso-A', 'caso-B', 'caso-B']);

  // 4) Rejected case -> false, 0 fake sessions, idle!
  const beforeCreated = voice.getState().sessionsCreated;
  const deniedOk = await voice.openForCase('caso-denegado', 'ppp', { startVoice: true });
  assert.equal(deniedOk, false);
  assert.equal(voice.getState().sessionsCreated, beforeCreated);
  assert.equal(voice.getState().activeSessions, 0);
  assert.equal(voice.getState().phase, 'idle');

  voice.dispose();
});

test('R3-03 (O08) · Paneles internos diferidos de agent-workspace-core y voice-runtime tienen frontera role="alert" + Reintentar + &retry=N (0 catch silenciosos)', () => {
  const wsCore = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  const voiceRt = fs.readFileSync(path.join(ROOT, 'despacho3d/panels/voice-runtime.mjs'), 'utf8');

  // Zero silent .catch(()=>null) or .catch(()=>{}) swallowing deferred module load failures!
  assert.doesNotMatch(wsCore, /import\([^)]+\)\.then[\s\S]{0,160}\.catch\(\(\)=>(?:null|\{\})\)/, 'agent-workspace-core no debe tragar fallos de import() silenciosamente');
  assert.doesNotMatch(voiceRt, /import\([^)]+\)\.then[\s\S]{0,160}\.catch\(\(\)\s*=>\s*null\)/, 'voice-runtime no debe tragar fallos de avatar-card.mjs silenciosamente');

  // All 7 internal deferred workspace modules + avatar-card have explicit &retry= + role="alert" + data-panel-retry.
  for (const mod of ['knowledge-board.mjs', 'council-view.mjs', 'meeting-view.mjs', 'meeting-archive.mjs', 'work-view.mjs', 'document-tray.mjs', 'native-moac.mjs']) {
    assert.match(wsCore, new RegExp(mod.replace('.', '\\.')), `agent-workspace-core referencia diferida a ${mod}`);
  }
  assert.match(wsCore, /renderLazyError/);
  assert.match(wsCore, /box\.setAttribute\('role','alert'\)/);
  assert.match(wsCore, /data-panel-retry/);
  assert.match(wsCore, /&retry=/);
  assert.match(voiceRt, /setAttribute\('role', 'alert'\)/);
  assert.match(voiceRt, /data-panel-retry/);
  assert.match(voiceRt, /&retry=\$\{retryCount\}/);
});

test('R4-02 (O06) · Cierre nativo tardío de A al cambiar A->B jamás invalida B ya abierto; cierre humano de B sí limpia y reabre', async () => {
  const liveVoiceCore = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.match(liveVoiceCore, /dialog\.addEventListener\('close',\s*\(\)\s*=>\s*\{if\(!dialog\.open&&!switchingDialog&&!disposed\)onDialogClose\?\.\(\);\},/, 'live-voice-core verifica !dialog.open antes de propagar onDialogClose');

  const { createVoiceController } = await imp('despacho3d/voice-controller.mjs');
  let dialogOpen = false;
  let dialogCase = null;
  let closeDialogCb = null;
  const pendingCloseTimers = [];

  const fakeWin = {
    location: { origin: 'https://yod-portal.pages.dev' },
    crypto: { randomUUID: () => `voice-r4-${Math.random().toString(16).slice(2, 8)}` },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
  };

  const voice = createVoiceController({
    win: fakeWin,
    doc: null,
    runtimeLoader: async () => ({
      mountVoiceRuntime: ({ onDialogClose }) => {
        closeDialogCb = onDialogClose;
        return {
          isOpen: () => dialogOpen,
          isDialogOpen: () => dialogOpen,
          async closeSession() {
            const closedCase = dialogCase;
            dialogOpen = false;
            dialogCase = null;
            // Simula el evento nativo 'close' del <dialog> que el navegador entrega en una macrotask posterior!
            pendingCloseTimers.push(setTimeout(() => closeDialogCb?.({ caseId: closedCase }), 10));
          },
          async openForCase(caseId) {
            dialogOpen = true;
            dialogCase = caseId;
            return true;
          },
          dispose() {
            while (pendingCloseTimers.length) clearTimeout(pendingCloseTimers.pop());
            dialogOpen = false;
            dialogCase = null;
          }
        };
      }
    })
  });

  // 1) Abrir A (sessionsCreated === 1)
  assert.equal(await voice.openForCase('caso-A', 'ppp', { startVoice: true }), true);
  assert.equal(voice.getState().sessionsCreated, 1);

  // 2) Cambiar A -> B (sessionsCreated === 2) y esperar la entrega del evento 'close' tardío de A
  assert.equal(await voice.openForCase('caso-B', 'ppp', { startVoice: true }), true);
  const bSessionId = voice.getState().activeSessionId;
  assert.equal(voice.getState().sessionsCreated, 2);

  await new Promise(r => setTimeout(r, 35));
  // Aunque el evento 'close' de A ya se entregó (y también disparando sin info con dialogOpen=true), B sigue activo!
  closeDialogCb?.();
  assert.equal(dialogOpen, true);
  assert.equal(voice.getState().activeSessions, 1, 'R4-02: B sigue activo tras evento close tardío de A');
  assert.equal(voice.getState().activeCaseId, 'caso-B');
  assert.equal(voice.getState().activeSessionId, bSessionId, 'R4-02: conserva el mismo session_id de B');

  // Re-solicitar B reutiliza sesión sin incrementar sessionsCreated (sigue en 2)!
  assert.equal(await voice.openForCase('caso-B', 'ppp', { startVoice: true }), true);
  assert.equal(voice.getState().sessionsCreated, 2, 'R4-02: volver a pedir B conserva sessionsCreated === 2');
  assert.equal(voice.getState().activeSessionId, bSessionId);

  // 3) Cierre humano real de B sí limpia a idle y permite reabrir limpiamente
  dialogOpen = false;
  dialogCase = null;
  closeDialogCb?.();
  assert.equal(voice.getState().activeSessions, 0);
  assert.equal(voice.getState().phase, 'idle');

  assert.equal(await voice.openForCase('caso-B', 'ppp', { startVoice: true }), true);
  assert.equal(dialogOpen, true);
  assert.equal(voice.getState().activeSessions, 1);
  assert.equal(voice.getState().sessionsCreated, 3);

  voice.dispose();
});

test('R4-03 (O08/O10) · Retrato compacto móvil de Avatar + recuperación sincronizada entre retrato lateral y pestaña Avatar', () => {
  const voiceRt = fs.readFileSync(path.join(ROOT, 'despacho3d/panels/voice-runtime.mjs'), 'utf8');
  const wsCss = fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace.css'), 'utf8');

  assert.match(voiceRt, /panel-error-boundary-compact/, 'voice-runtime emite variante compacta para retrato lateral');
  assert.match(voiceRt, /Reintentar carga de avatar/, 'botón compacto tiene aria-label accesible explícito');
  assert.match(voiceRt, /createAvatarCardFactory/, 'fábrica compartida sincroniza recuperación entre retrato y pestaña Avatar');
  assert.match(voiceRt, /notifyLoaded/, 'al cargar avatar-card.mjs notifica a todos los consumidores registrados');

  assert.match(wsCss, /@media\(max-width:850px\)\{[^}]*\.station-profile-portrait\{[^}]*overflow:hidden/, 'retrato móvil recorta estrictamente su caja de 40x56px');
  assert.match(wsCss, /\.station-profile-portrait\s+\.panel-error-boundary\.panel-error-boundary-compact\{[^}]*width:40px;max-width:40px;height:44px;max-height:44px/, 'alerta compacta móvil contenida en <= 40x44px');
  assert.match(wsCss, /\.realtime-dialog\s+\.station-heading\s+\.voice-close\{[^}]*box-sizing:border-box;max-width:82px;padding-inline:2px/, 'R4-03B: Volver al despacho acotado a <=82px en móvil sin invadir el retrato');
});
