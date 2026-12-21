'use strict';
// Ola H · Candados estructurales anti-recurrencia en CI (Portal: H1, H2, H3, H5).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const cp = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

// ============================================================================
// H1 · Smoke Playwright del entrypoint real despacho3d/index.html
// ============================================================================
test('H1 · Contrato del smoke script real y cableado en conocimiento-browser.yml (sin stripping ni fake YodRoomWork)', () => {
  const scriptPath = path.join(ROOT, 'scripts/probar-despacho-real-entrypoint-browser.cjs');
  assert.ok(fs.existsSync(scriptPath), 'Debe existir scripts/probar-despacho-real-entrypoint-browser.cjs');

  const check = cp.spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);

  const src = fs.readFileSync(scriptPath, 'utf8');
  // Must NOT strip office-shell.mjs or fake window.YodRoomWork / window.YodResidentAgents
  assert.doesNotMatch(src, /replace\(\/<script type="module"/, 'H1 no debe hacer regex-stripping de despacho3d/index.html');
  assert.doesNotMatch(src, /window\.YodRoomWork\s*=/, 'H1 no debe inyectar un window.YodRoomWork falso');
  assert.doesNotMatch(src, /window\.YodResidentAgents\s*=/, 'H1 no debe inyectar un window.YodResidentAgents falso');

  // Must follow closed-network conventions + verify desktop 1366x768 & mobile 390x844
  assert.match(src, /route\.abort\(['"]blockedbyclient['"]\)/, 'Debe bloquear tráfico externo con route.abort');
  assert.match(src, /BROWSER_EXECUTABLE/, 'Debe soportar BROWSER_EXECUTABLE');
  assert.match(src, /BROWSER_EVIDENCE_DIR/, 'Debe soportar BROWSER_EVIDENCE_DIR');
  assert.match(src, /width:\s*1366,\s*height:\s*768/, 'Debe probar escritorio 1366x768');
  assert.match(src, /width:\s*390,\s*height:\s*844/, 'Debe probar móvil 390x844');
  assert.match(src, /__yodDespachoBootErrors/, 'Debe verificar window.__yodDespachoBootErrors vacío');
  assert.match(src, /\.resident-dock-talk/, 'Debe verificar botón Hablar en #resident-dock (G2)');
  assert.match(src, /\.tp-fab/, 'Debe verificar botón flotante Tu Palabra (G7)');
  assert.match(src, /consoleErrors/, 'Debe verificar 0 console.error');
  assert.match(src, /pageErrors/, 'Debe verificar 0 pageerror');

  // Workflow wiring
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/conocimiento-browser.yml'), 'utf8');
  const pathHits = wf.match(/scripts\/probar-despacho-real-entrypoint-browser\.cjs/g) || [];
  assert.ok(pathHits.length >= 3, 'Debe aparecer en push.paths, pull_request.paths y el step del job');
  assert.match(wf, /Smoke entrypoint real del Despacho \(H1\)/, 'Debe incluir el paso Smoke entrypoint real del Despacho (H1)');
});

test('H1 · Validación viva de los 7 casos sintéticos, Portero, Cloud, room-work y servidor estático verbatim contra módulos reales', async () => {
  const h1 = require('../scripts/probar-despacho-real-entrypoint-browser.cjs');
  const { validateSelection } = await imp('despacho3d/selection-contract.mjs');
  const { validateAutonStatus } = await imp('despacho3d/auton-status.mjs');
  const { validateFastSession } = await imp('despacho3d/fast-lane.mjs');
  const { avatarPresence } = await imp('despacho3d/avatar-presence.mjs');
  const { mountRoomWorkRuntime } = await imp('despacho3d/panels/room-work-runtime.mjs');

  const now = Date.now();
  const cases = h1.buildSevenCases(now);
  assert.equal(cases.length, 7);

  // Every synthetic case must satisfy real production validateSelection()
  const validated = cases.map(c => validateSelection(c));
  assert.equal(validated.length, 7);

  // Portero synthetic operations
  const porteroState = { currentCaseId: 'gaston' };
  const listed = h1.handlePorteroOperation({ tipo: 'despacho-v1', operation: 'listAuthorized', payload: {} }, porteroState, now);
  assert.equal(listed.ok, true);
  assert.equal(listed.schema, 1);
  assert.equal(listed.cases.length, 7);

  for (const opId of ['gaston', 'torre-ruisenor']) {
    const minted = h1.handlePorteroOperation({ tipo: 'despacho-v1', operation: 'mintFastSession', payload: { case_id: opId, channel: 'human_ui' } }, porteroState, now);
    const validSess = validateFastSession(minted, opId, now, 'human_ui');
    assert.equal(validSess.case_id, opId);
    assert.equal(validSess.channel, 'human_ui');
  }
  for (const blockedId of ['la-cercada', 'hmo-sur', 'luis', 'casa-alysa', 'distrito-norte']) {
    const denied = h1.handlePorteroOperation({ tipo: 'despacho-v1', operation: 'mintFastSession', payload: { case_id: blockedId, channel: 'human_ui' } }, porteroState, now);
    assert.equal(denied.ok, false);
  }

  // Real mountRoomWorkRuntime against H1 Portero + Cloud mocks must confirm all 7 cases with 0 unconfirmed
  const profiles = validated.map(v => v.avatar);
  const listeners = new Map();
  const win = {
    YodResidentAgents: { subscribeAuthorizedProfiles(fn) { fn(profiles); return () => {}; } },
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    dispatchEvent() {}
  };
  const doc = { hidden: false, addEventListener() {}, removeEventListener() {} };
  const transport = {
    async mintFastSession(payload) {
      return h1.handlePorteroOperation({ tipo: 'despacho-v1', operation: 'mintFastSession', payload }, porteroState, Date.now());
    }
  };
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const claims = h1.decodeCaseFromAuthHeader(init.headers?.Authorization || '');
    const body = h1.handleCloudRequest(u.pathname, claims, Date.now());
    return { ok: true, status: 200, async json() { return body; } };
  };

  const rt = mountRoomWorkRuntime({ win, doc, transport, intervalMs: 60000, fetchImpl, observeAutonStatus: true });
  await new Promise(r => setTimeout(r, 60));
  const snap = win.YodRoomWork.snapshot();
  assert.equal(snap.length, 7);
  const byId = new Map(snap.map(s => [s.case_id, s]));
  for (const p of profiles) {
    const obs = byId.get(p.case_id);
    assert.ok(obs?.auton_status, `falta auton_status para ${p.case_id}`);
    validateAutonStatus({ ok: true, ...obs.auton_status }, p.case_id, Date.now());
    const pres = avatarPresence({ profile: p, observation: obs, now: Date.now() });
    assert.notEqual(pres.label, 'Estado sin confirmar', `${p.case_id} no puede quedar sin confirmar`);
  }
  assert.equal(avatarPresence({ profile: profiles[0], observation: byId.get('gaston'), now: Date.now() }).label, 'Alta · trabajando');
  assert.equal(avatarPresence({ profile: profiles[1], observation: byId.get('torre-ruisenor'), now: Date.now() }).label, 'Alta · en espera');
  assert.equal(avatarPresence({ profile: profiles[5], observation: byId.get('casa-alysa'), now: Date.now() }).label, 'Stand-by');
  assert.equal(avatarPresence({ profile: profiles[6], observation: byId.get('distrito-norte'), now: Date.now() }).label, 'Baja · biblioteca');
  rt.dispose();

  // Static server must serve despacho3d/index.html verbatim byte-for-byte
  const { server } = h1.startStaticServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    const served = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/despacho3d/index.html`, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }).on('error', reject);
    });
    const disk = fs.readFileSync(path.join(ROOT, 'despacho3d/index.html'));
    assert.equal(Buffer.compare(served, disk), 0, 'El servidor de H1 debe servir despacho3d/index.html byte a byte sin modificar');
  } finally {
    await new Promise(r => server.close(r));
  }
});

// ============================================================================
// H2 · Encender las 8 suites .mjs silenciosas en arquitectura.yml
// ============================================================================
test('H2 · arquitectura.yml ejecuta tests/*.cjs tests/*.mjs y existen las 8 suites M18 .mjs', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/arquitectura.yml'), 'utf8');
  assert.match(wf, /run:\s*node --test tests\/\*\.cjs tests\/\*\.mjs\b/, 'arquitectura.yml debe ejecutar tanto tests/*.cjs como tests/*.mjs');
  const mjsFiles = fs.readdirSync(path.join(ROOT, 'tests')).filter(f => f.endsWith('.mjs')).sort();
  assert.ok(mjsFiles.length >= 8, `Se esperan al menos 8 suites .mjs, encontradas ${mjsFiles.length}`);
});

// ============================================================================
// H3 · _headers Cloudflare Pages + 0 desfase ?v= en despacho3d/ + candado versiones.cjs
// ============================================================================
test('H3 · _headers de Cloudflare Pages existe con reglas exactas de revalidación para HTML, /os/* y /despacho3d/*', () => {
  const headersPath = path.join(ROOT, '_headers');
  assert.ok(fs.existsSync(headersPath), 'Debe existir _headers en la raíz del repo');
  const raw = fs.readFileSync(headersPath, 'utf8');
  assert.match(raw, /^\/\*\.html\r?\n  Cache-Control: public, max-age=0, must-revalidate$/m);
  assert.match(raw, /^\/os\/\*\r?\n  Cache-Control: public, max-age=0, must-revalidate$/m);
  assert.match(raw, /^\/despacho3d\/\*\r?\n  Cache-Control: public, max-age=0, must-revalidate$/m);
});

test('H3 · Cero desfase ?v= en despacho3d/ y versiones.cjs --check rechaza un skew artificial (ignorando &retry=...)', t => {
  const V = require('../scripts/versiones.cjs');
  assert.deepEqual(V.auditarDespachoUnicidad(ROOT), [], 'El repo real debe tener 0 módulos con ?v= divergente en despacho3d/');

  // Confirmar archivos corregidos específicamente en H3
  assert.match(fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8'), /\.\/puesto-agente\.mjs\?v=m1705/);
  assert.match(fs.readFileSync(path.join(ROOT, 'despacho3d/manus-panel.mjs'), 'utf8'), /\.\/authority-lease\.mjs\?v=m1705/);
  assert.match(fs.readFileSync(path.join(ROOT, 'despacho3d/manus-client.mjs'), 'utf8'), /\.\/fast-lane\.mjs\?v=m1705/);
  const demo = fs.readFileSync(path.join(ROOT, 'despacho3d/puesto-demo.html'), 'utf8');
  assert.match(demo, /\.\/agent-workspace\.mjs\?v=m1705/);
  assert.match(demo, /\.\/work-observer\.mjs\?v=m1705/);

  // Prueba negativa con repo temporal sintético: skew artificial DEBE fallar con exit 1
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ola-h-versiones-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  };
  write('os/versiones.json', JSON.stringify({ propia: 'T1', potenciales: 'P1' }));
  write('os/shell.js', [
    "var a='yod-acceso.js?v=T1';",
    "var b='proyectos.js?v=T1';",
    "var c='ui-chrome.css?v=T1'; var d='ui-chrome.js?v=T1';",
    'var CHINCHE_V = "T1";'
  ].join('\n'));
  write('os/yod-cargador.js', "var s='yod-acceso.js?v=T1';\n");
  write('os/ui-chrome.js', "var f='ui-figures.bundle.mjs?v=T1';\n");
  write('os/app.js', "var TABLERO_V='T1'; import('../despacho3d/equipo.mjs?v=T1');\n");
  write('os/despacho-section.js', "var FRAME_PATH='../despacho3d/index.html?v=T1';\n");
  write('despacho3d/shared.mjs', 'export const ok = true;\n');
  write('despacho3d/a.mjs', "import { ok } from './shared.mjs?v=m1705';\n");
  write('despacho3d/b.mjs', "import { ok } from './shared.mjs?v=m1803';\n");
  write('despacho3d/c.mjs', "import { ok } from './shared.mjs?v=m1705&retry=2';\n");

  const failRun = cp.spawnSync(process.execPath, [path.join(ROOT, 'scripts/versiones.cjs'), '--check', '--root', dir], { encoding: 'utf8' });
  assert.equal(failRun.status, 1, 'Skew artificial en despacho3d/ debe fallar --check con exit 1');
  assert.match(failRun.stdout, /despacho3d\/shared\.mjs/, 'Debe reportar el módulo destino');
  assert.match(failRun.stdout, /v=m1705/, 'Debe reportar etiqueta m1705');
  assert.match(failRun.stdout, /v=m1803/, 'Debe reportar etiqueta divergente m1803');

  // Al unificar b.mjs a m1705 (conservando &retry=2 en c.mjs), --check DEBE pasar con exit 0
  write('despacho3d/b.mjs', "import { ok } from './shared.mjs?v=m1705';\n");
  assert.deepEqual(V.auditarDespachoUnicidad(dir), [], '&retry=2 con misma base v=m1705 no debe generar falso skew');
  const passRun = cp.spawnSync(process.execPath, [path.join(ROOT, 'scripts/versiones.cjs'), '--check', '--root', dir], { encoding: 'utf8' });
  assert.equal(passRun.status, 0, passRun.stdout + passRun.stderr);
});

// ============================================================================
// H5 · Eliminar .catch(() => null) / .catch(() => {}) silenciosos en office-shell.mjs
// ============================================================================
test('H5 · office-shell.mjs reporta fallos de arranque vía console.error, __yodDespachoBootErrors (máx 20, sin secretos) y evento', async () => {
  const shellSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/office-shell.mjs'), 'utf8');
  assert.match(shellSrc, /function reportBootFailure\(subsystem, err\)/, 'Debe definir helper reportBootFailure');
  assert.doesNotMatch(shellSrc, /\.catch\(\s*\(\s*\)\s*=>\s*(?:null|\{\s*\})\s*\)/, 'No deben quedar .catch(() => null) ni .catch(() => {}) silenciosos en office-shell.mjs');
  assert.match(shellSrc, /reportBootFailure\('room-work',\s*err\)/);
  assert.match(shellSrc, /reportBootFailure\('tu-palabra',\s*err\)/);

  // Live behavioral test of mountOfficeShell with a failing panelLoader
  const { mountOfficeShell } = await imp('despacho3d/office-shell.mjs');
  const listeners = new Map();
  const dispatched = [];
  const win = {
    __yodSkipAutoShell: true,
    location: { origin: 'https://yod-portal.pages.dev', href: 'https://yod-portal.pages.dev/despacho3d/', search: '' },
    parent: null,
    crypto: globalThis.crypto,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      dispatched.push(ev);
      for (const fn of [...(listeners.get(ev.type) || [])]) {
        try { fn(ev); } catch {}
      }
    }
  };
  win.parent = win;
  const makeNode = tag => ({
    tagName: String(tag).toUpperCase(),
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    getAttribute: () => null,
    append() {},
    prepend() {},
    remove() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  });
  const workspaceNode = makeNode('main');
  const doc = {
    hidden: false,
    head: makeNode('head'),
    body: makeNode('body'),
    getElementById: id => (id === 'workspace' ? workspaceNode : null),
    querySelector: sel => (sel === '#workspace' ? workspaceNode : null),
    querySelectorAll: () => [],
    createElement: makeNode,
    addEventListener() {},
    removeEventListener() {}
  };
  const failingLoader = {
    load: async panelId => {
      throw new Error(`chunk_failed_${panelId} Bearer super-secret-token-xyz`);
    },
    clearFloatingPanelError() {},
    showFloatingPanelError() {},
    dispose() {}
  };

  const origConsoleError = console.error;
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;
  const origMutationObserver = globalThis.MutationObserver;
  const logged = [];
  console.error = (...args) => { logged.push(args); };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  let shell = null;
  try {
    shell = mountOfficeShell({
      win,
      doc,
      panelLoader: failingLoader,
      startSceneImpl: async () => ({ scene: null, renderer: null, orbit: null })
    });
    await shell.scenePromise;
    assert.deepEqual(win.__yodDespachoBootErrors, [], 'Al arrancar sin fallos, __yodDespachoBootErrors inicia vacío');
    assert.equal((listeners.get('message') || new Set()).size, 1, 'R2-03: exactamente 1 listener message');

    const rwResult = await shell.ensureRoomWork();
    assert.equal(rwResult, null);
    const tpResult = await shell.openTuPalabra();
    assert.equal(tpResult, false);

    assert.equal(win.__yodDespachoBootErrors.length, 2);
    assert.equal(win.__yodDespachoBootErrors[0].subsystem, 'room-work');
    assert.equal(win.__yodDespachoBootErrors[1].subsystem, 'tu-palabra');
    assert.doesNotMatch(win.__yodDespachoBootErrors[0].message, /super-secret-token-xyz/, 'Jamás exponer Bearer tokens en __yodDespachoBootErrors');
    assert.match(win.__yodDespachoBootErrors[0].message, /Bearer \[redacted\]/);
    assert.ok(logged.some(a => String(a[0]).includes('[despacho] boot failed (room-work):')));
    assert.ok(logged.some(a => String(a[0]).includes('[despacho] boot failed (tu-palabra):')));

    const bootEvents = dispatched.filter(e => e.type === 'yod-despacho-boot-error');
    assert.equal(bootEvents.length, 2);
    assert.equal(bootEvents[0].detail.subsystem, 'room-work');
    assert.equal(bootEvents[1].detail.subsystem, 'tu-palabra');

    // Cap at max 20 entries
    for (let i = 0; i < 25; i++) shell.reportBootFailure('stress-' + i, new Error('e-' + i));
    assert.equal(win.__yodDespachoBootErrors.length, 20, '__yodDespachoBootErrors debe acotarse a máx 20 entradas');
    assert.equal(win.__yodDespachoBootErrors.at(-1).subsystem, 'stress-24');
  } finally {
    shell?.dispose?.();
    console.error = origConsoleError;
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
    if (origMutationObserver === undefined) delete globalThis.MutationObserver;
    else globalThis.MutationObserver = origMutationObserver;
  }
  assert.equal((listeners.get('message') || new Set()).size, 0, 'R2-03: dispose limpia el listener message');
});

// ============================================================================
// Invariantes inquebrantables Portal
// ============================================================================
test('Ola H invariantes Portal: despacho3d/agents.js === 470 B y 0 archivos PR #398 tocados', () => {
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470);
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
  const changed = cp.execFileSync('git', ['diff', '--name-only', 'origin/main'], { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  assert.deepEqual(changed.filter(f => pr398.has(f)), [], '0 archivos PR #398 pueden estar tocados');
});
