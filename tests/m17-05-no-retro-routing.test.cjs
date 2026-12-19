'use strict';
// M17-05 · Bloque A (O01–O04): Retiro definitivo de Oficina Retro, normalización sin bucles,
// destino canónico SYS-DESPACHO, purga defensiva de cachés Retro y exclusión absoluta PR #398.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cp = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PR398_FORBIDDEN_FILES = Object.freeze([
  'os/embudo-estado.js',
  'os/embudo-pila.js',
  'os/embudo-pila.css',
  'os/adapters/marketing.js',
  'os/ui-chrome.js',
  'os/yod-cargador.js',
  'docs/Guia_Sala_YOD_OS.md',
  'mercado/hermosillo-2020-2030/index.html',
  'obra-app/index.html',
  'obra.html',
  'tablero.html',
  'track-alysa.html',
  'track-codesarrollos.html',
  'track-maria.html',
  'tests/embudo-estado.test.cjs',
  'tests/embudo-sala.test.cjs'
]);

function walkCodeFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'vendor') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkCodeFiles(full, out);
    else if (/\.(?:html|[cm]?js|css|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function loadDespachoSection() {
  const ctx = vm.createContext({ Promise, URL });
  vm.runInContext(read('os/despacho-section.js'), ctx);
  return ctx.YodDespachoSection;
}

function makeLocationMock(initialHref) {
  const u = new URL(initialHref);
  const loc = {
    origin: u.origin,
    pathname: u.pathname,
    search: u.search,
    hash: u.hash,
    get href() { return this.origin + this.pathname + this.search + this.hash; }
  };
  let replaceCalls = 0;
  const history = {
    state: { kept: true },
    replaceState(_st, _t, next) {
      replaceCalls++;
      const parsed = new URL(next, loc.origin + loc.pathname);
      loc.pathname = parsed.pathname;
      loc.search = parsed.search;
      loc.hash = parsed.hash;
    }
  };
  return { loc, history, get replaceCalls() { return replaceCalls; } };
}

test('O01 · Positiva y Negativa: despacho-retro eliminado y 0 imports, botones, rutas o ?v=retro1 en código', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'despacho-retro')), false, 'despacho-retro/ debe estar eliminado');
  for (const legacyTest of [
    'tests/despacho-retro.test.cjs',
    'tests/despacho-retro-host.test.cjs',
    'tests/despacho-retro-integration.test.cjs',
    'tests/despacho-retro-browser.cjs'
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, legacyTest)), false, `${legacyTest} debe estar eliminado`);
  }

  const runtimeDirs = ['os', 'despacho3d', 'scripts', 'chinche'];
  const offenders = [];
  for (const d of runtimeDirs) {
    for (const file of walkCodeFiles(path.join(ROOT, d))) {
      const rel = path.relative(ROOT, file);
      if (rel === 'chinche/cobertura.json') continue;
      const content = fs.readFileSync(file, 'utf8');
      if (/\?v=retro1\b/.test(content)) offenders.push(`${rel}: ?v=retro1`);
      if (/RETRO_FRAME_PATH/.test(content)) offenders.push(`${rel}: RETRO_FRAME_PATH`);
      if (rel !== 'os/despacho-section.js' && /despacho-retro/.test(content)) {
        offenders.push(`${rel}: despacho-retro`);
      }
      if (rel === 'os/despacho-section.js') {
        // Negative check: os/despacho-section.js may ONLY inspect/purge legacy retro URLs/caches, never load or frame it.
        assert.doesNotMatch(content, /despacho-retro\/index\.html/, 'despacho-section.js nunca debe cargar despacho-retro/index.html');
        assert.doesNotMatch(content, /oficina retro/i, 'título retro eliminado');
      }
    }
  }
  assert.deepEqual(offenders, [], 'Referencias residuales a Retro detectadas: ' + offenders.join(', '));
  assert.doesNotMatch(read('os/index.html'), /despacho-retro|office=retro|id="despachoBandeja"/);
  assert.doesNotMatch(read('chinche/registro.json'), /despacho-retro/);
  assert.doesNotMatch(read('scripts/versiones.cjs'), /RETRO_FRAME_PATH|despacho-retro/);
});

test('O02 · Positiva y Negativa: normalizeOfficeLocation idempotente sin bucles para query, hash, favoritos y popstate/hashchange', () => {
  const { normalizeOfficeLocation, create } = loadDespachoSection();
  const cases = [
    ['https://yod-portal.pages.dev/os/?office=retro#/despacho', 'https://yod-portal.pages.dev/os/#/despacho', true],
    ['https://yod-portal.pages.dev/os/?x=1&office=retro&v=2#/despacho', 'https://yod-portal.pages.dev/os/?x=1&v=2#/despacho', true],
    ['https://yod-portal.pages.dev/os/#/despacho?office=retro', 'https://yod-portal.pages.dev/os/#/despacho', true],
    ['https://yod-portal.pages.dev/os/#/despacho?foo=1&office=retro&bar=2', 'https://yod-portal.pages.dev/os/#/despacho?foo=1&bar=2', true],
    ['https://yod-portal.pages.dev/despacho-retro/index.html?office=retro', 'https://yod-portal.pages.dev/os/#/despacho', true],
    ['https://yod-portal.pages.dev/os/#/despacho', 'https://yod-portal.pages.dev/os/#/despacho', false],
    ['https://yod-portal.pages.dev/os/?keep=1#/embudo/sala', 'https://yod-portal.pages.dev/os/?keep=1#/embudo/sala', false]
  ];

  for (const [input, expected, shouldChange] of cases) {
    const m = makeLocationMock(input);
    const win = { location: m.loc, history: m.history };
    const first = normalizeOfficeLocation(win);
    assert.equal(first.changed, shouldChange, input);
    assert.equal(m.loc.href, expected, input);
    assert.equal(m.replaceCalls, shouldChange ? 1 : 0, 'replaceState <= 1 vez en primera pasada: ' + input);

    // Idempotence / anti-loop guarantee: second and third calls do 0 replaceState!
    const second = normalizeOfficeLocation(win);
    const third = normalizeOfficeLocation(win);
    assert.equal(second.changed, false, 'idempotente: ' + input);
    assert.equal(third.changed, false, 'sin bucle: ' + input);
    assert.equal(m.replaceCalls, shouldChange ? 1 : 0, '0 llamadas extra a replaceState');
  }

  // Full section integration across popstate & hashchange with ?office=retro always mounts 3D only.
  const m = makeLocationMock('https://yod-portal.pages.dev/os/?office=retro#/despacho');
  const events = {};
  const win = { location: m.loc, history: m.history, addEventListener(k, fn) { (events[k] ||= []).push(fn); } };
  const makeNode = () => {
    const attrs = new Map(), cls = new Set();
    return {
      hidden: false, children: [], textContent: '', contentWindow: {},
      classList: { toggle(k, on) { on ? cls.add(k) : cls.delete(k); } },
      getAttribute: k => attrs.get(k) || null, setAttribute(k, v) { attrs.set(k, v); }, removeAttribute(k) { attrs.delete(k); },
      addEventListener() {}, appendChild(n) { n.parent = this; this.children.push(n); },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
    };
  };
  const nodes = new Map(['seccionDespacho', 'despachoCanvas', 'despachoEstado', 'despachoAbrir'].map(k => [k, makeNode()]));
  const frames = [];
  const doc = {
    body: makeNode(),
    getElementById: k => nodes.get(k) || null,
    querySelector: () => makeNode(),
    querySelectorAll: () => [],
    createElement(tag) { assert.equal(tag, 'iframe'); const f = makeNode(); frames.push(f); return f; }
  };
  const section = create({
    window: win, document: doc,
    readAccess: () => ({ ready: true, allowed: true, epoch: 1 })
  });
  assert.equal(frames.length, 1);
  assert.match(frames[0].getAttribute('src'), /^\.\.\/despacho3d\/index\.html\?v=/);
  assert.equal(frames[0].title, 'El Despacho · oficina 3D');
  assert.equal(m.loc.href, 'https://yod-portal.pages.dev/os/#/despacho');
  assert.equal(m.replaceCalls, 1);

  // Back/forward popstate with legacy ?office=retro normalizes once and never loads retro.
  m.loc.search = '?office=retro';
  m.loc.hash = '#/despacho?office=retro';
  for (const fn of events.popstate || []) fn();
  assert.equal(m.loc.href, 'https://yod-portal.pages.dev/os/#/despacho');
  assert.equal(m.replaceCalls, 2);
  assert.equal(section.isAuthorized(), true);
  assert.doesNotMatch(frames.at(-1).getAttribute('src'), /despacho-retro|office=retro/);

  // Root index.html strips office=retro while preserving legitimate query params & hash.
  const rootHtml = read('index.html');
  assert.match(rootHtml, /location\.replace\('os\/'/);
  const inlineScript = rootHtml.match(/<script>([\s\S]*?)<\/script>/)[1];
  let replaced = null;
  vm.runInNewContext(inlineScript, {
    location: {
      search: '?x=1&office=retro&v=2',
      hash: '#/despacho?office=retro',
      replace(target) { replaced = target; },
      href: ''
    }
  });
  assert.equal(replaced, 'os/?x=1&v=2#/despacho');

  // Cloudflare Pages _redirects covers old bookmarks to /despacho-retro/*
  const redirects = read('_redirects');
  assert.match(redirects, /^\/despacho-retro\s+\/os\/#\/despacho\s+301$/m);
  assert.match(redirects, /^\/despacho-retro\/\*\s+\/os\/#\/despacho\s+301$/m);
});

test('O03 · Positiva y Negativa: destino canónico SYS-DESPACHO + allowlist legacy + rechazo malicioso', () => {
  const CANONICAL = 'https://yodesarrollomx.github.io/yod-portal/os/#/despacho';
  const catalogo = require('../os/catalogo.js');
  const PortalCore = require('../portal-core.js');
  const despachoCat = catalogo.find(x => x.id === 'SYS-DESPACHO');
  assert.equal(despachoCat.destino, CANONICAL);
  assert.equal(PortalCore.destinations['SYS-DESPACHO'][0], CANONICAL);
  assert.ok(PortalCore.destinations['SYS-DESPACHO'].includes('https://yod-portal.pages.dev/os/#/despacho'));

  // Transition allowlist still accepts legacy yod-despacho rows from Control Maestro Sheets.
  assert.equal(
    PortalCore.safeUrl('https://yodesarrollomx.github.io/yod-despacho/', 'SYS-DESPACHO'),
    'https://yodesarrollomx.github.io/yod-despacho/'
  );
  assert.equal(
    PortalCore.safeUrl('https://tableros.yodesarrollo.mx/yod-despacho/', 'SYS-DESPACHO'),
    'https://tableros.yodesarrollo.mx/yod-despacho/'
  );

  // Negative: malicious, downgraded http, or retro URLs MUST be rejected by safeUrl.
  for (const bad of [
    'https://evil.example/yod-despacho/',
    'http://yodesarrollomx.github.io/yod-portal/os/#/despacho',
    'javascript:alert(1)',
    'https://yodesarrollomx.github.io/yod-portal/despacho-retro/',
    'https://yodesarrollomx.github.io/yod-despacho.evil.test/'
  ]) {
    assert.equal(PortalCore.safeUrl(bad, 'SYS-DESPACHO'), '', 'Debe rechazar URL maliciosa: ' + bad);
  }

  // UI & auxiliary page links point to canonical destination, never legacy yod-despacho.
  assert.match(read('os/index.html'), /id="despacho-card"[^>]*>[\s\S]*?href="https:\/\/yodesarrollomx\.github\.io\/yod-portal\/os\/#\/despacho"/);
  assert.doesNotMatch(read('despacho3d/terreno.html'), /yod-despacho/);
  assert.match(read('despacho3d/terreno.html'), /href="\.\.\/os\/#\/despacho"/);
  assert.match(read('os/shell.js'), /'SYS-DESPACHO': 'https:\/\/yodesarrollomx\.github\.io\/yod-portal\/os\/#\/despacho'/);
});

test('O04 / R3-01 / R4-01 · Positiva y Negativa: purga acotada por origen, ruta raíz y nombres propios de YOD/Despacho Retro + idempotencia', async () => {
  const manifest = JSON.parse(read('os/manifest.webmanifest'));
  assert.equal(manifest.start_url, './');
  assert.doesNotMatch(JSON.stringify(manifest), /retro/i);

  const { purgeLegacyRetroCaches } = loadDespachoSection();
  const sharedEntries = new Map([
    ['https://yod-portal.pages.dev/yod-portal/despacho-retro/index.html', true],
    ['https://yod-portal.pages.dev/despacho-retro/index.html?office=retro', true],
    ['https://yod-portal.pages.dev/yod-portal/os/?office=retro', true],
    ['https://yod-portal.pages.dev/os/#/despacho?office=retro', true],
    ['https://yod-portal.pages.dev/otra-app/?office=retro', true],
    ['https://yod-portal.pages.dev/otra-app/despacho-retro/img.png', true],
    ['https://example.org/os/?office=retro', true],
    ['https://example.org/despacho-retro/index.html', true],
    ['https://yod-portal.pages.dev/os/app.js', true]
  ]);
  const bareRetroEntries = new Map([
    ['https://yod-portal.pages.dev/otra-app/retro/theme.css', true]
  ]);
  const retroCacheEntries = new Map([
    ['https://yod-portal.pages.dev/otra-app/retro/data.json', true]
  ]);
  const retroClientesEntries = new Map([
    ['https://yod-portal.pages.dev/clientes/retro-v1.json', true]
  ]);
  const feedbackEntries = new Map([
    ['https://yod-portal.pages.dev/clientes/retroalimentacion.json', true]
  ]);
  const despachoFeedbackEntries = new Map([
    ['https://yod-portal.pages.dev/encuestas/satisfaccion.json', true]
  ]);
  const mkCache = map => ({
    keys: async () => [...map.keys()].map(url => ({ url })),
    delete: async req => map.delete(req.url)
  });
  const cacheStore = new Map([
    ['yod-retro-v1', { keys: async () => [], delete: async () => true }],
    ['yod-despacho-retro-v1', { keys: async () => [], delete: async () => true }],
    ['retro', mkCache(bareRetroEntries)],
    ['retro-cache', mkCache(retroCacheEntries)],
    ['retro-v1-clientes', mkCache(retroClientesEntries)],
    ['retroalimentacion-clientes-v1', mkCache(feedbackEntries)],
    ['yod-despacho-retroalimentacion-v1', mkCache(despachoFeedbackEntries)],
    ['yod-portal-shared', mkCache(sharedEntries)]
  ]);
  const unregistered = [];
  const activeWorkers = [
    { active: { scriptURL: 'https://yod-portal.pages.dev/despacho-retro/sw.js' }, scope: 'https://yod-portal.pages.dev/despacho-retro/', id: 'despacho-retro' },
    { active: { scriptURL: 'https://yod-portal.pages.dev/yod-portal/despacho-retro/sw.js' }, scope: 'https://yod-portal.pages.dev/yod-portal/despacho-retro/', id: 'yod-portal-despacho-retro' },
    { active: { scriptURL: 'https://yod-portal.pages.dev/otra-app/despacho-retro/sw.js' }, scope: 'https://yod-portal.pages.dev/otra-app/despacho-retro/', id: 'otra-app' },
    { active: { scriptURL: 'https://example.org/despacho-retro/sw.js' }, scope: 'https://example.org/despacho-retro/', id: 'foreign-origin' },
    { active: { scriptURL: 'https://yod-portal.pages.dev/os/sw.js' }, scope: 'https://yod-portal.pages.dev/os/', id: 'os' }
  ];
  let liveWorkers = activeWorkers.map(w => ({
    ...w,
    unregister: async () => {
      unregistered.push(w.id);
      liveWorkers = liveWorkers.filter(item => item.id !== w.id);
      return true;
    }
  }));
  const win = {
    location: { origin: 'https://yod-portal.pages.dev', href: 'https://yod-portal.pages.dev/os/' },
    caches: {
      keys: async () => [...cacheStore.keys()],
      delete: async name => cacheStore.delete(name),
      open: async name => cacheStore.get(name)
    },
    navigator: {
      serviceWorker: {
        getRegistrations: async () => [...liveWorkers]
      }
    }
  };

  const report = await purgeLegacyRetroCaches(win);
  assert.equal(report.removedCaches, 2, 'Elimina exactamente yod-retro-v1 y yod-despacho-retro-v1');
  assert.equal(report.removedEntries, 4, 'Purga solo las 4 entradas autorizadas del mismo origen');
  assert.equal(report.unregisteredWorkers, 2, 'Desregistra solo los 2 SW autorizados del mismo origen');

  assert.equal(cacheStore.has('yod-retro-v1'), false, 'yod-retro-v1 eliminada');
  assert.equal(cacheStore.has('yod-despacho-retro-v1'), false, 'yod-despacho-retro-v1 eliminada');
  for (const neighbor of ['retro', 'retro-cache', 'retro-v1-clientes', 'retroalimentacion-clientes-v1', 'yod-despacho-retroalimentacion-v1']) {
    assert.equal(cacheStore.has(neighbor), true, `R4-01: caché ajena "${neighbor}" conservada íntegra`);
  }
  assert.equal(bareRetroEntries.size, 1);
  assert.equal(retroCacheEntries.size, 1);
  assert.equal(retroClientesEntries.size, 1);
  assert.equal(feedbackEntries.size, 1);
  assert.equal(despachoFeedbackEntries.size, 1);

  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/yod-portal/despacho-retro/index.html'), false);
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/despacho-retro/index.html?office=retro'), false);
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/yod-portal/os/?office=retro'), false);
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/os/#/despacho?office=retro'), false);
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/otra-app/?office=retro'), true, '/otra-app/?office=retro conservada');
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/otra-app/despacho-retro/img.png'), true, '/otra-app/despacho-retro/img.png conservada');
  assert.equal(sharedEntries.has('https://example.org/os/?office=retro'), true, 'Otro origen https://example.org/os/?office=retro conservado');
  assert.equal(sharedEntries.has('https://example.org/despacho-retro/index.html'), true, 'Otro origen despacho-retro conservado');
  assert.equal(sharedEntries.has('https://yod-portal.pages.dev/os/app.js'), true);
  assert.deepEqual(unregistered.sort(), ['despacho-retro', 'yod-portal-despacho-retro']);

  // R4-01: Segunda ejecución consecutiva produce 0 eliminaciones (idempotente).
  const report2 = await purgeLegacyRetroCaches(win);
  assert.equal(report2.removedCaches, 0, 'R4-01: 2ª ejecución consecutiva elimina 0 cachés');
  assert.equal(report2.removedEntries, 0, 'R4-01: 2ª ejecución consecutiva elimina 0 entradas');
  assert.equal(report2.unregisteredWorkers, 0, 'R4-01: 2ª ejecución consecutiva desregistra 0 SW');
});

test('Exclusión PR #398 · 0 ediciones en los 16 archivos prohibidos de Sala de Edición / Embudo', () => {
  const hasOriginMain = cp.spawnSync('git', ['-C', ROOT, 'rev-parse', '--verify', 'origin/main^{commit}'], { encoding: 'utf8' }).status === 0;
  const range = hasOriginMain ? 'origin/main...HEAD' : 'b59193d6d5..HEAD';
  const diff = cp.spawnSync('git', ['-C', ROOT, 'diff', '--name-only', range], { encoding: 'utf8' });
  const working = cp.spawnSync('git', ['-C', ROOT, 'status', '--porcelain'], { encoding: 'utf8' });
  assert.equal(diff.status, 0, diff.stderr);
  const changed = new Set(diff.stdout.split('\n').map(s => s.trim()).filter(Boolean));
  for (const line of working.stdout.split('\n')) {
    const file = line.slice(3).trim();
    if (file) changed.add(file);
  }
  const violations = PR398_FORBIDDEN_FILES.filter(f => changed.has(f));
  assert.deepEqual(violations, [], 'Violación de ZONA PROHIBIDA PR #398: ' + violations.join(', '));
});
