'use strict';
// H1 · Smoke Playwright del entrypoint REAL despacho3d/index.html (sin stripping de office-shell.mjs
// ni mocks de window.YodRoomWork / window.YodResidentAgents).
// Sirve el repo real en 127.0.0.1 e intercepta únicamente Portero (despacho-v1) y Cloud sintéticos.
// Proxy cerrado en 127.0.0.1:9 + route.abort() para todo origen ajeno: 0 tráfico real a internet.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const SYNTH_PORTERO_URL = 'https://script.google.com/macros/s/AKfycbSyntheticOlaH000000000000000000/exec';
const SYNTH_CLOUD_ORIGIN = 'https://yod-synthetic-cloud.onrender.com';
const SOURCE_REVISION = 'rev-ola-h-1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

function makeAutonStatus(caseId, { admission, activity, reason, sourceRef, now = Date.now() }) {
  return {
    ok: true,
    schema: 1,
    case_id: caseId,
    admission,
    activity,
    reason,
    source_ref: sourceRef,
    source_revision: SOURCE_REVISION,
    observed_at: new Date(now).toISOString(),
    library_only: admission === 'baja'
  };
}

function buildSevenCases(now = Date.now()) {
  const mkCase = ({
    caseId,
    name,
    displayName,
    sheetId,
    operable,
    recordOnly,
    form,
    color,
    hairStyle,
    admission,
    activity,
    reason,
    row
  }) => ({
    ok: true,
    case_id: caseId,
    name,
    url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`,
    can_enqueue: operable,
    agent_ready: operable,
    ...(recordOnly ? { record_only: true } : {}),
    goals: { schema: 1, ready: operable, worker_ready: operable },
    avatar: {
      id: caseId,
      case_id: caseId,
      entity_kind: 'case',
      name,
      display_name: displayName,
      form,
      color,
      visual: { hairStyle }
    },
    auton_status: makeAutonStatus(caseId, {
      admission,
      activity,
      reason,
      sourceRef: `Proyectos!${row}`,
      now
    })
  });

  return [
    // 2 operables: Gastón + Torre Ruiseñor
    mkCase({
      caseId: 'gaston',
      name: 'Gastón',
      displayName: 'Gastón',
      sheetId: '1SynthGastonOlaH0000000000000001',
      operable: true,
      recordOnly: false,
      form: 'man',
      color: '#2c6b5d',
      hairStyle: 'crop',
      admission: 'alta',
      activity: 'waiting',
      reason: 'recorded_wait_not_live',
      row: 2
    }),
    mkCase({
      caseId: 'torre-ruisenor',
      name: 'Torre Ruiseñor',
      displayName: 'Ruiseñor',
      sheetId: '1SynthRuisenorOlaH00000000000002',
      operable: true,
      recordOnly: false,
      form: 'woman',
      color: '#3f6a7d',
      hairStyle: 'waves',
      admission: 'alta',
      activity: 'waiting',
      reason: 'recorded_wait_not_live',
      row: 3
    }),
    // 3 solo-consulta sin motor: La Cercada, HMO Sur, Luis
    mkCase({
      caseId: 'la-cercada',
      name: 'La Cercada',
      displayName: 'La Cercada',
      sheetId: '1SynthLaCercadaOlaH0000000000003',
      operable: false,
      recordOnly: true,
      form: 'young_female',
      color: '#7a6855',
      hairStyle: 'bob',
      admission: 'alta',
      activity: 'waiting',
      reason: 'recorded_consult_only',
      row: 4
    }),
    mkCase({
      caseId: 'hmo-sur',
      name: 'HMO Sur',
      displayName: 'HMO Sur',
      sheetId: '1SynthHmoSurOlaH0000000000000004',
      operable: false,
      recordOnly: true,
      form: 'young_male',
      color: '#5a6e58',
      hairStyle: 'swept',
      admission: 'alta',
      activity: 'waiting',
      reason: 'recorded_consult_only',
      row: 5
    }),
    mkCase({
      caseId: 'luis',
      name: 'Luis',
      displayName: 'Luis',
      sheetId: '1SynthLuisOlaH000000000000000005',
      operable: false,
      recordOnly: true,
      form: 'man',
      color: '#6b5e7a',
      hairStyle: 'curly',
      admission: 'alta',
      activity: 'waiting',
      reason: 'recorded_consult_only',
      row: 6
    }),
    // 1 standby
    mkCase({
      caseId: 'casa-alysa',
      name: 'Casa Alysa',
      displayName: 'Casa Alysa',
      sheetId: '1SynthCasaAlysaOlaH0000000000006',
      operable: false,
      recordOnly: true,
      form: 'woman',
      color: '#8c7456',
      hairStyle: 'bun',
      admission: 'standby',
      activity: null,
      reason: 'recorded_standby',
      row: 7
    }),
    // 1 baja
    mkCase({
      caseId: 'distrito-norte',
      name: 'Distrito Norte',
      displayName: 'Distrito Norte',
      sheetId: '1SynthDistritoNorteOlaH000000007',
      operable: false,
      recordOnly: true,
      form: 'child',
      color: '#6b7772',
      hairStyle: 'crop',
      admission: 'baja',
      activity: null,
      reason: 'recorded_baja',
      row: 8
    })
  ];
}

function mintSyntheticFastToken(caseId, channel = 'human_ui', now = Date.now()) {
  const ch = channel === 'voice' ? 'voice' : 'human_ui';
  const payload = {
    v: 1,
    case_id: caseId,
    sub: 'direccion@aurum.synthetic',
    channel: ch,
    human_approve: ch === 'human_ui',
    iat: now,
    exp: now + 600000
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', 'synthetic-ola-h-secret-key').update('yod-fast-v1.' + body).digest('hex');
  return {
    ok: true,
    case_id: caseId,
    channel: ch,
    token: `${body}.${sig}`,
    endpoint: SYNTH_CLOUD_ORIGIN,
    expires_at: now + 600000
  };
}

function decodeCaseFromAuthHeader(header) {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  try {
    const json = Buffer.from(token.slice(0, dot), 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    return typeof parsed?.case_id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function buildTuPalabraPayload(now = Date.now()) {
  const iso = new Date(now).toISOString();
  const items = [
    {
      item_id: 'tp-ola-h-ppp-1',
      kind: 'ppp',
      status: 'pending',
      case_id: 'torre-ruisenor',
      case_label: 'Torre Ruiseñor',
      proposal_id: 'prop-ola-h-1',
      title: 'Ajuste de superficie vendible · Torre Ruiseñor',
      summary: 'Propuesta sintética lista para validación en PPP.',
      created_at: iso,
      receipt: { receipt_id: 'rcpt-ola-h-1', external_reason: 'office_only' }
    },
    {
      item_id: 'tp-ola-h-council-1',
      kind: 'council',
      status: 'pending',
      case_id: 'gaston',
      case_label: 'Gastón',
      session_id: 'csess-ola-h-1',
      council_mode: 'routine',
      title: 'Dictamen de Consejo · Prioridad semanal',
      summary: 'Revisión sintética preparada para Dirección.',
      models_used: [{ canonical_id: 'gpt-5-mini' }],
      created_at: iso,
      receipt: { receipt_id: 'rcpt-ola-h-2', external_reason: 'office_only' }
    }
  ];
  return {
    ok: true,
    items,
    counts: { pending: 2, total: 2, ppp: 1, draft: 0, council: 1 }
  };
}

function handlePorteroOperation(body, state, now = Date.now()) {
  if (!body || body.tipo !== 'despacho-v1') return { ok: false, error: 'invalid_request' };
  const cases = buildSevenCases(now);
  const byId = new Map(cases.map(c => [c.case_id, c]));
  const op = body.operation;
  const payload = body.payload || {};

  if (op === 'listAuthorized') {
    return { ok: true, schema: 1, cases };
  }
  if (op === 'resolveCurrent') {
    const id = payload.case_id || state.currentCaseId || 'gaston';
    const found = byId.get(id);
    if (!found) return { ok: false, error: 'unauthorized' };
    state.currentCaseId = found.case_id;
    return found;
  }
  if (op === 'mintFastSession') {
    const found = byId.get(payload.case_id);
    if (!found || found.record_only === true || !found.can_enqueue || !found.agent_ready) {
      return { ok: false, error: 'agent_unavailable' };
    }
    return mintSyntheticFastToken(found.case_id, payload.channel || 'human_ui', now);
  }
  if (op === 'read') {
    const id = payload.case_id || state.currentCaseId || 'gaston';
    const found = byId.get(id);
    if (!found) return { ok: false, error: 'unauthorized' };
    return {
      ok: true,
      case_id: found.case_id,
      source_revision: SOURCE_REVISION,
      context: { identity: { case_id: found.case_id, name: found.name }, documents: [] },
      state: { updated_at: new Date(now).toISOString() },
      conversation: [],
      jobs: [],
      events: []
    };
  }
  if (op === 'readGoals') {
    return { ok: true, schema: 1, case_id: payload.case_id || state.currentCaseId, source_revision: SOURCE_REVISION, goals: [] };
  }
  if (op === 'readVisits') {
    return { ok: true, case_id: payload.case_id || state.currentCaseId, visits: [], revision: 0 };
  }
  if (op === 'readOfficePermissions') {
    return { ok: true, case_id: payload.case_id || state.currentCaseId, permissions: [] };
  }
  if (op === 'readOfficePending') {
    return { ok: true, case_id: payload.case_id || state.currentCaseId, pending: [] };
  }
  return { ok: true };
}

function handleCloudRequest(pathname, claims, now = Date.now()) {
  const caseId = claims?.case_id || 'gaston';
  if (pathname === '/fast/auton-status') {
    if (caseId === 'gaston') {
      return makeAutonStatus('gaston', {
        admission: 'alta',
        activity: 'working',
        reason: 'live_execution',
        sourceRef: 'Proyectos!2',
        now
      });
    }
    if (caseId === 'torre-ruisenor') {
      return makeAutonStatus('torre-ruisenor', {
        admission: 'alta',
        activity: 'waiting',
        reason: 'observed_wait',
        sourceRef: 'Proyectos!3',
        now
      });
    }
    return { ok: false, error: 'unavailable' };
  }
  if (pathname === '/computer/work') {
    return { ok: true, available: false, case_id: caseId, work: null, screen: null };
  }
  if (pathname === '/tu-palabra' || pathname === '/tu-palabra/list') {
    return buildTuPalabraPayload(now);
  }
  if (pathname === '/council/sessions' || pathname === '/council/read') {
    return { ok: true, schema: 1, case_id: caseId, sessions: [] };
  }
  if (pathname === '/board/state' || pathname === '/board/proposals' || pathname === '/board/snapshot') {
    return { ok: true, board: null, tablero: null, proposals: [], server_at: new Date(now).toISOString() };
  }
  if (pathname === '/voice/ready' || pathname === '/fast/hello') {
    return { ok: true, available: true };
  }
  if (pathname === '/fast/models') {
    return { ok: true, models: [], presets: {}, policy: {}, budget: {} };
  }
  if (pathname === '/fast/history') {
    return { ok: true, case_id: caseId, events: [], cursor: null };
  }
  if (pathname === '/fast/operations') {
    return { ok: true, operations: [] };
  }
  if (pathname === '/fast/goals') {
    return { ok: true, goals: [] };
  }
  if (pathname === '/fast/billing') {
    return { ok: true, billing: null };
  }
  if (pathname === '/drafts/list') {
    return { ok: true, drafts: [] };
  }
  return { ok: true };
}

function buildParentHostHtml() {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="data:,">
  <title>YOD OS · Host sintético H1</title>
</head>
<body style="margin:0;overflow:hidden">
  <iframe id="despachoFrame" title="El Despacho" src="/despacho3d/index.html" style="width:100vw;height:100vh;border:0;display:block" allow="fullscreen; microphone; autoplay"></iframe>
  <script src="/os/despacho-transport.js"></script>
  <script>
    (function() {
      var frame = document.getElementById('despachoFrame');
      var session = { token: 'synthetic-os-session-token-ola-h', epoch: 1, ready: true, allowed: true };
      var transport = window.YodDespachoTransport.create({
        endpoint: '${SYNTH_PORTERO_URL}',
        getSession: function() { return session; },
        timeout: 15000
      });
      window.addEventListener('message', function(e) {
        if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
        var q = e.data;
        if (!q || q.type !== 'yod:case:request' || q.version !== 1 || typeof q.id !== 'string') return;
        var fn = transport[q.method];
        if (typeof fn !== 'function') {
          frame.contentWindow.postMessage({ type: 'yod:case:result', version: 1, id: q.id, error: 'unavailable' }, e.origin);
          return;
        }
        Promise.resolve(fn(q.payload || {})).then(
          function(result) {
            frame.contentWindow.postMessage({ type: 'yod:case:result', version: 1, id: q.id, result: result }, e.origin);
          },
          function(err) {
            frame.contentWindow.postMessage({ type: 'yod:case:result', version: 1, id: q.id, error: (err && err.message) || 'unavailable' }, e.origin);
          }
        );
      });
    })();
  </script>
</body>
</html>`;
}

function startStaticServer() {
  const servedPaths = new Set();
  const hostHtml = Buffer.from(buildParentHostHtml(), 'utf8');
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/favicon.ico') {
      res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (u.pathname === '/__real-entrypoint-host.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(hostHtml);
      return;
    }
    const relPath = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname;
    const file = path.resolve(ROOT, '.' + relPath);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    servedPaths.add(u.pathname);
    // Serve real repo bytes verbatim — ZERO stripping of office-shell.mjs or despacho3d/index.html.
    const body = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  });
  return { server, servedPaths };
}

async function runViewportCheck(browser, base, servedPaths, outDir, cfg) {
  const { label, viewport, isMobile } = cfg;
  servedPaths.clear();
  const porteroState = { currentCaseId: 'gaston' };
  const porteroOps = [];
  const cloudCalls = [];
  const unhandledExternal = [];
  const consoleErrors = [];
  const pageErrors = [];

  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();

  page.on('pageerror', err => pageErrors.push(err?.message || String(err)));
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await context.route('**/*', async route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin === base) return route.continue();

    if (u.href === SYNTH_PORTERO_URL) {
      const headers = {
        'Access-Control-Allow-Origin': base,
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      let parsed = null;
      try { parsed = JSON.parse(req.postData() || '{}'); } catch {}
      porteroOps.push(parsed?.operation || 'unknown');
      const out = handlePorteroOperation(parsed, porteroState, Date.now());
      return route.fulfill({
        status: 200,
        headers,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(out)
      });
    }

    if (u.origin === SYNTH_CLOUD_ORIGIN) {
      const headers = {
        'Access-Control-Allow-Origin': base,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
      };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const claims = decodeCaseFromAuthHeader(req.headers()['authorization'] || req.headers()['Authorization'] || '');
      cloudCalls.push({ pathname: u.pathname, caseId: claims?.case_id || null, channel: claims?.channel || null });
      const out = handleCloudRequest(u.pathname, claims, Date.now());
      return route.fulfill({
        status: 200,
        headers,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(out)
      });
    }

    unhandledExternal.push({ method: req.method(), url: u.href });
    return route.abort('blockedbyclient');
  });

  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${base}/__real-entrypoint-host.html`, { waitUntil: 'load' });

    const frameHandle = await page.locator('#despachoFrame').elementHandle({ timeout: 30000 });
    const frame = (await frameHandle?.contentFrame()) || page.frames().find(f => f.url().endsWith('/despacho3d/index.html'));
    assert.ok(frame, `[${label}] debe abrir el iframe real /despacho3d/index.html`);
    await frame.waitForFunction(() => location.pathname.endsWith('/despacho3d/index.html'), {}, { timeout: 20000 });

    // 1. Assert real entrypoint boot: office-shell.mjs -> panel-loader.mjs -> panels/room-work-runtime.mjs -> window.YodRoomWork
    await frame.waitForFunction(() => Boolean(window.officeReady && window.YodOfficeShell && window.YodResidentAgents), {}, { timeout: 60000 });
    await frame.locator('#loading').waitFor({ state: 'hidden', timeout: 30000 });

    const entryScripts = await frame.locator('script[type="module"][src]').evaluateAll(nodes => nodes.map(n => n.getAttribute('src')));
    assert.deepEqual(entryScripts, ['office-shell.mjs?v=m1705'], `[${label}] despacho3d/index.html debe arrancar su script real sin stripping`);

    // Wait for BOTH initial resolveCurrent (selection === 'gaston') AND the first full live room-work round
    // (not just synchronous catalogStatus seeding) so no mid-boot render races with G1 DOM identity checks.
    await frame.waitForFunction(() => {
      const rw = window.YodRoomWork;
      if (!rw || typeof rw.snapshot !== 'function') return false;
      const snap = rw.snapshot();
      const gaston = snap.find(item => item?.case_id === 'gaston');
      const ruisenor = snap.find(item => item?.case_id === 'torre-ruisenor');
      const gastonBtn = document.querySelector('#resident-dock button[data-dock-case="gaston"]');
      const gastonCard = gastonBtn?.closest('.resident-dock-card');
      const gastonStatus = gastonCard?.querySelector('small')?.textContent || '';
      return window.YodOfficeShell?.panelLoader?.isLoaded('room-work') === true
        && window.YodResidentAgents?.getSelection?.()?.case_id === 'gaston'
        && snap.length === 7
        && snap.every(item => item?.auton_status && item.auton_status.admission !== 'unconfirmed' && item.auton_status.activity !== 'unconfirmed')
        && gaston?.auton_status?.reason === 'live_execution'
        && ruisenor?.auton_status?.reason === 'observed_wait'
        && gastonBtn?.getAttribute('aria-pressed') === 'true'
        && /Alta\s*·\s*trabajando/i.test(gastonStatus);
    }, {}, { timeout: 45000 });

    assert.equal(servedPaths.has('/despacho3d/office-shell.mjs'), true, `[${label}] debe servirse office-shell.mjs real`);
    assert.equal(servedPaths.has('/despacho3d/panels/room-work-runtime.mjs'), true, `[${label}] debe servirse panels/room-work-runtime.mjs real`);
    assert.ok(porteroOps.includes('listAuthorized') && porteroOps.includes('resolveCurrent') && porteroOps.includes('mintFastSession'), `[${label}] Portero sintético debe atender listAuthorized, resolveCurrent y mintFastSession`);

    const roomSnapshot = await frame.evaluate(() => window.YodRoomWork.snapshot());
    assert.equal(roomSnapshot.length, 7, `[${label}] YodRoomWork.snapshot() debe devolver los 7 casos`);
    const unconfirmed = roomSnapshot.filter(s => !s.auton_status || s.auton_status.admission === 'unconfirmed' || s.auton_status.activity === 'unconfirmed');
    assert.equal(unconfirmed.length, 0, `[${label}] 0 casos en unconfirmed`);

    // Verify #resident-dock displays all 7 cards and 0 "Estado sin confirmar"
    await frame.locator('#resident-dock .resident-dock-card').first().waitFor({ state: 'visible', timeout: 20000 });
    const dockReport = await frame.evaluate(() => {
      const cards = [...document.querySelectorAll('#resident-dock .resident-dock-card')];
      return cards.map(card => {
        const mainBtn = card.querySelector('button[data-dock-case]');
        const talkBtn = card.querySelector('button.resident-dock-talk');
        const status = card.querySelector('small')?.textContent || '';
        return {
          caseId: mainBtn?.dataset?.dockCase || null,
          status,
          talkDisabled: Boolean(talkBtn?.disabled),
          ariaPressed: mainBtn?.getAttribute('aria-pressed')
        };
      });
    });
    assert.equal(dockReport.length, 7, `[${label}] #resident-dock debe mostrar las 7 tarjetas`);
    assert.equal(dockReport.filter(r => /Estado sin confirmar/i.test(r.status)).length, 0, `[${label}] 0 tarjetas con «Estado sin confirmar»`);

    // 3 (G2). Verify Hablar (.resident-dock-talk) enabled on operable cases and disabled on non-operable / standby / baja
    const byDockId = new Map(dockReport.map(r => [r.caseId, r]));
    for (const operableId of ['gaston', 'torre-ruisenor']) {
      assert.equal(byDockId.get(operableId)?.talkDisabled, false, `[${label}] Hablar debe estar habilitado en ${operableId}`);
    }
    for (const blockedId of ['la-cercada', 'hmo-sur', 'luis', 'casa-alysa', 'distrito-norte']) {
      assert.equal(byDockId.get(blockedId)?.talkDisabled, true, `[${label}] Hablar debe estar deshabilitado en ${blockedId}`);
    }

    // 2 (G1). Verify #resident-dock buttons do NOT get recreated or lose clicks when room-work refreshes with newer checked_at
    const beforeCheckedAt = await frame.evaluate(() => {
      const btn = document.querySelector('#resident-dock button[data-dock-case="la-cercada"]');
      if (!btn) throw new Error('missing la-cercada dock button');
      window.__olaHDockBtnRef = btn;
      return window.YodRoomWork.snapshot().find(s => s.case_id === 'gaston')?.checked_at || 0;
    });
    await page.waitForTimeout(40);
    // If an in-flight background round was still finishing its finally(), retry refresh() until checked_at genuinely advances.
    await frame.waitForFunction(prev => {
      const cur = window.YodRoomWork?.snapshot?.().find(s => s.case_id === 'gaston')?.checked_at || 0;
      if (cur > prev) return true;
      void window.YodRoomWork?.refresh?.();
      return false;
    }, beforeCheckedAt, { timeout: 20000, polling: 120 });
    const afterRefresh = await frame.evaluate(() => {
      const nowBtn = document.querySelector('#resident-dock button[data-dock-case="la-cercada"]');
      const checkedAt = window.YodRoomWork.snapshot().find(s => s.case_id === 'gaston')?.checked_at || 0;
      return {
        checkedAt,
        sameNode: nowBtn === window.__olaHDockBtnRef,
        connected: Boolean(window.__olaHDockBtnRef?.isConnected)
      };
    });
    assert.ok(afterRefresh.checkedAt > beforeCheckedAt, `[${label}] room-work.refresh() debe emitir un checked_at más reciente`);
    assert.equal(afterRefresh.sameNode, true, `[${label}] G1: el botón del #resident-dock no debe recrearse ante nuevo checked_at`);
    assert.equal(afterRefresh.connected, true, `[${label}] G1: el botón del #resident-dock sigue conectado al DOM`);

    // Trigger another fresh refresh right as we click la-cercada (solo-consulta sin motor) to prove click is never dropped
    const laCercadaBtn = frame.locator('#resident-dock button[data-dock-case="la-cercada"]');
    await laCercadaBtn.scrollIntoViewIfNeeded();
    await frame.evaluate(() => { void window.YodRoomWork.refresh(); });
    await laCercadaBtn.click();

    await frame.waitForFunction(() => window.YodResidentAgents?.getSelection?.()?.case_id === 'la-cercada', {}, { timeout: 20000 });
    await frame.locator('.realtime-dialog').waitFor({ state: 'visible', timeout: 20000 });
    await frame.locator('.realtime-dialog .voice-close').click();
    await frame.locator('.realtime-dialog').waitFor({ state: 'hidden', timeout: 15000 });
    await frame.locator('#resident-dock').waitFor({ state: 'visible', timeout: 15000 });

    assert.equal(
      await frame.locator('#resident-dock button[data-dock-case="la-cercada"]').getAttribute('aria-pressed'),
      'true',
      `[${label}] La Cercada debe permanecer seleccionada tras cerrar el diálogo`
    );

    // 4 (G7). Verify floating Tu Palabra (.tp-fab) boots real, opens drawer even with non-motor case (la-cercada) selected
    const tpFab = frame.locator('.tp-fab');
    await tpFab.waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(servedPaths.has('/despacho3d/tu-palabra.mjs'), true, `[${label}] debe servirse tu-palabra.mjs real`);
    assert.equal(
      await frame.evaluate(() => window.YodOfficeShell?.panelLoader?.isLoaded('tu-palabra') === true),
      true,
      `[${label}] panel-loader debe registrar tu-palabra cargado`
    );

    const cloudCallsBeforeOpen = cloudCalls.length;
    await tpFab.click();
    const tpDrawer = frame.locator('.tp-drawer');
    await tpDrawer.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await tpFab.getAttribute('aria-expanded'), 'true', `[${label}] .tp-fab debe marcar aria-expanded=true`);

    // Wait for the fresh /tu-palabra roundtrip triggered by opening .tp-fab (not just cached cards from initial boot).
    await frame.waitForFunction(() => {
      const drawer = document.querySelector('.tp-drawer');
      if (!drawer || drawer.hidden) return false;
      const refreshBtn = drawer.querySelector('[data-tp-refresh]');
      const status = drawer.querySelector('.tp-status')?.textContent?.trim() || '';
      const cards = drawer.querySelectorAll('.tp-card').length;
      return cards >= 2 && refreshBtn && refreshBtn.disabled === false && status === '';
    }, {}, { timeout: 15000 });
    await tpDrawer.locator('.tp-card').first().waitFor({ state: 'visible', timeout: 15000 });
    const tpSummary = await frame.evaluate(() => {
      const drawer = document.querySelector('.tp-drawer');
      const cards = [...drawer.querySelectorAll('.tp-card')];
      const badge = drawer.querySelector('[data-tp-count]')?.textContent?.trim() || '';
      const filters = [...drawer.querySelectorAll('.tp-filter-btn')].map(b => b.textContent.trim());
      const status = drawer.querySelector('.tp-status')?.textContent?.trim() || '';
      return {
        selectedCase: window.YodResidentAgents?.getSelection?.()?.case_id || null,
        cardCount: cards.length,
        badge,
        filters,
        status
      };
    });
    assert.equal(tpSummary.selectedCase, 'la-cercada', `[${label}] G7: el caso activo al abrir Tu Palabra debe ser la-cercada (sin motor)`);
    assert.equal(tpSummary.cardCount, 2, `[${label}] Tu Palabra debe mostrar las 2 tarjetas sintéticas`);
    assert.equal(tpSummary.badge, '2', `[${label}] Tu Palabra debe mostrar el contador de 2 pendientes`);
    assert.ok(tpSummary.filters.includes('Todo (2)'), `[${label}] filtro Todo (2) visible`);
    assert.ok(tpSummary.filters.includes('PPP (1)'), `[${label}] filtro PPP (1) visible`);
    assert.ok(tpSummary.filters.includes('Consejo v2 (1)'), `[${label}] filtro Consejo v2 (1) visible`);
    assert.doesNotMatch(tpSummary.status, /No se pudo consultar/i, `[${label}] Tu Palabra no debe mostrar error`);

    const tpCallsAfterOpen = cloudCalls.slice(cloudCallsBeforeOpen).filter(c => c.pathname === '/tu-palabra' || c.pathname === '/tu-palabra/list');
    assert.ok(tpCallsAfterOpen.length >= 1, `[${label}] abrir .tp-fab debe consultar /tu-palabra`);
    assert.ok(
      tpCallsAfterOpen.every(c => c.channel === 'human_ui' && ['gaston', 'torre-ruisenor'].includes(c.caseId)),
      `[${label}] G7: Tu Palabra debe usar respaldo de caso operable con canal human_ui: ${JSON.stringify(tpCallsAfterOpen)}`
    );

    await page.screenshot({ path: path.join(outDir, `real-entrypoint-${label}.png`) });

    // 5. Assert 0 console.error, 0 pageerror, 0 boot errors, 0 external leaks
    const bootErrors = await frame.evaluate(() => Array.isArray(window.__yodDespachoBootErrors) ? window.__yodDespachoBootErrors : null);
    assert.deepEqual(bootErrors, [], `[${label}] window.__yodDespachoBootErrors debe estar vacío`);
    assert.deepEqual(consoleErrors, [], `[${label}] 0 console.error permitidos`);
    assert.deepEqual(pageErrors, [], `[${label}] 0 pageerror permitidos`);
    assert.deepEqual(unhandledExternal, [], `[${label}] 0 peticiones externas no interceptadas`);

    console.log(JSON.stringify({
      smoke: 'real-entrypoint-h1',
      viewport: label,
      cases: roomSnapshot.length,
      unconfirmed: unconfirmed.length,
      g1_dock_node_preserved: afterRefresh.sameNode,
      g2_operable_talk_enabled: true,
      g7_tu_palabra_cards: tpSummary.cardCount,
      boot_errors: bootErrors.length,
      console_errors: consoleErrors.length,
      page_errors: pageErrors.length
    }));
  } finally {
    await context.close();
  }
}

async function main() {
  const { chromium } = require('playwright');
  const { server, servedPaths } = startStaticServer();
  const outDir = process.env.BROWSER_EVIDENCE_DIR || '/tmp/yod-real-entrypoint';
  fs.mkdirSync(outDir, { recursive: true });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    headless: true,
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost' },
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });

  try {
    await runViewportCheck(browser, base, servedPaths, outDir, {
      label: 'escritorio',
      viewport: { width: 1366, height: 768 },
      isMobile: false
    });
    await runViewportCheck(browser, base, servedPaths, outDir, {
      label: 'movil',
      viewport: { width: 390, height: 844 },
      isMobile: true
    });
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = {
  SYNTH_PORTERO_URL,
  SYNTH_CLOUD_ORIGIN,
  SOURCE_REVISION,
  makeAutonStatus,
  buildSevenCases,
  mintSyntheticFastToken,
  decodeCaseFromAuthHeader,
  buildTuPalabraPayload,
  handlePorteroOperation,
  handleCloudRequest,
  buildParentHostHtml,
  startStaticServer,
  main
};
