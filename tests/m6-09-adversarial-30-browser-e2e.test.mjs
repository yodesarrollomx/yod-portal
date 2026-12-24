import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve('.');
const CLOUD_ROUTES_PATH = path.resolve(ROOT, '../m6-cloud/cloud/estudio-routes.mjs');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};

function parseRgb(str) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(str || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function relativeLuminance([r, g, b]) {
  const chan = c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

function wcagContrast(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function startServer() {
  const {createEstudioService} = await import(pathToFileURL(CLOUD_ROUTES_PATH).href);
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'yod-adv30-e2e-'));
  const media = {videoBytes: Buffer.alloc(0)};
  let failNextPatchWith409 = false;
  const svc = createEstudioService({
    stateDir,
    env: {YOD_WORKER_KEY: 'c'.repeat(64)},
    driveResumableInitiator: async ({descriptor}) => ({uploadUrl: `https://drive.example/u/${descriptor.uploadId}`}),
    driveMediaFetcher: async () => (media.videoBytes.length ? media.videoBytes : null),
    resolveAuth: () => ({actor: 'alejandro@yod', role: 'director', uiMode: 'director', parentalTokenValid: false})
  });

  const {Readable} = await import('node:stream');
  async function invoke(method, url, body = null) {
    const r = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    r.method = method;
    r.url = url;
    r.headers = {'content-type': 'application/json'};
    const o = {status: 0, chunks: [], writeHead(s) { this.status = s; }, end(c) { if (c) this.chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); }};
    await svc.handle(r, o);
    return {status: o.status, json: () => JSON.parse(Buffer.concat(o.chunks).toString('utf8') || '{}')};
  }

  // Proyecto con PIN real (4829) para probar bloqueo 429 y desbloqueo posterior en otro proyecto
  await invoke('POST', '/estudio/projects', {id: 'adv-lock', title: 'Bloqueo PIN', parentalPin: '4829', uiMode: 'director'});
  await invoke('POST', '/estudio/scene-from-stamps', {projectId: 'adv-lock', clientSceneId: 'sc-001', spokenText: 'Escena estampa', stamps: {placeId: 'casa', emotionId: 'alegre', shotId: 'lejos'}});
  await invoke('POST', '/estudio/projects', {id: 'adv-open', title: 'Película Mixta', parentalPin: '1234', uiMode: 'director'});
  await invoke('POST', '/estudio/scene-from-stamps', {projectId: 'adv-open', clientSceneId: 'sc-001', spokenText: 'Solo voz y estampa', stamps: {placeId: 'bosque', emotionId: 'heroe', shotId: 'magia'}});
  await invoke('POST', '/estudio/scene-from-stamps', {projectId: 'adv-open', clientSceneId: 'sc-002', spokenText: 'Video recortado', stamps: {placeId: 'playa', emotionId: 'risa', shotId: 'accion'}});
  await invoke('POST', '/estudio/takes/append', {
    projectId: 'adv-open', sceneId: 'sc-002', expectedRevision: 3,
    take: {mimeType: 'video/webm', sizeBytes: 12000, durationSec: 1.5, driveFileId: 'drvMixTake2', storedFileName: 'sc-002-t01.webm'}
  });
  await invoke('POST', '/estudio/scene/patch', {
    projectId: 'adv-open', sceneId: 'sc-002', expectedRevision: 4,
    patch: {durationSec: 1.5, trim: {inSec: 0.4, outSec: 1.2}}
  });
  const dubAudioUrl = `data:audio/webm;base64,${Buffer.from('WEBM_MINI_DUB_0123456789').toString('base64')}`;
  await invoke('POST', '/estudio/audio/dubbing', {
    projectId: 'adv-open', sceneId: 'sc-001', expectedRevision: 5,
    audioDataUrl: dubAudioUrl, mimeType: 'audio/webm', label: 'Voz Mía'
  });

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = u.pathname === '/' ? '/estudio/index.html' : u.pathname;
    const filePath = path.resolve(ROOT, '.' + rel);
    const isStatic = filePath.startsWith(ROOT + path.sep) && fs.existsSync(filePath) && fs.statSync(filePath).isFile();
    if (!isStatic && svc.handles(u.pathname)) {
      if (u.pathname === '/estudio/scene/patch' && failNextPatchWith409) {
        failNextPatchWith409 = false;
        res.writeHead(409, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({ok: false, code: 'revision_conflict'}));
        return;
      }
      await svc.handle(req, res);
      return;
    }
    if (!isStatic) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream'});
    fs.createReadStream(filePath).pipe(res);
  });

  server.keepAliveTimeout = 200;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    server,
    stateDir,
    media,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    trigger409Once: () => { failNextPatchWith409 = true; }
  };
}

test('Ataque #30: Tortura E2E Real Chromium (localStorage envenenado, móvil 390px, avatar, SFX x15, PIN 429, contraste WCAG Director, archivo inválido, Estreno mixto + Escape, 409)', async t => {
  if (!fs.existsSync(CLOUD_ROUTES_PATH)) {
    t.skip('worktree hermano m6-cloud no disponible');
    return;
  }
  let playwright;
  try { playwright = require('playwright'); }
  catch {
    t.skip('playwright no está instalado en este entorno');
    return;
  }

  const ctx = await startServer();
  let browser;
  try {
    const candidates = [
      '/home/direccion/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
      '/home/direccion/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
      '/usr/bin/google-chrome'
    ];
    const executablePath = candidates.find(p => fs.existsSync(p));
    browser = await playwright.chromium.launch({
      headless: true,
      ...(executablePath ? {executablePath} : {}),
      args: [
        '--no-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required'
      ]
    });

    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    // Sintetizar WebM real de ~1.5s para Escena 2
    await page.goto('about:blank');
    const webmBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const c2d = canvas.getContext('2d');
      const vStream = canvas.captureStream(15);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
      const mr = new MediaRecorder(vStream, {mimeType: mime});
      const chunks = [];
      mr.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      const done = new Promise(resolve => { mr.onstop = resolve; });
      mr.start();
      for (let f = 0; f < 22; f++) {
        c2d.fillStyle = f % 2 === 0 ? '#22c58b' : '#ff5c5c';
        c2d.fillRect(0, 0, 160, 90);
        await new Promise(r => setTimeout(r, 70));
      }
      mr.stop();
      await done;
      vStream.getTracks().forEach(tr => tr.stop());
      const blob = new Blob(chunks, {type: 'video/webm'});
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    });
    ctx.media.videoBytes = Buffer.from(webmBase64, 'base64');

    // 1) localStorage envenenado antes de abrir adv-lock
    await page.addInitScript(({origin}) => {
      localStorage.setItem('yod_cine_state_v2', JSON.stringify({
        schema: 'yod-cine-client-state/v2',
        characters: [null, {bad: true}],
        scenes: [null, 'corrupto', {}],
        filters: null,
        audio: null
      }));
      window.YOD_ESTUDIO_API_BASE = origin;
      window.YOD_ESTUDIO_PROJECT_ID = 'adv-lock';
      window.YOD_ESTUDIO_SESSION_TOKEN = 'test-tok';
    }, {origin: ctx.baseUrl});

    await page.goto(`${ctx.baseUrl}/estudio/index.html`, {waitUntil: 'domcontentloaded'});
    await page.waitForSelector('.cine-scene-tile', {timeout: 10000});

    // 2) Móvil 390px sin desbordamiento horizontal + botones principales >= 56px + 0 jerga
    const mobileMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      btnHeight: document.querySelector('.cine-btn')?.getBoundingClientRect().height || 0,
      text: document.body.innerText
    }));
    assert.ok(mobileMetrics.scrollWidth <= mobileMetrics.clientWidth + 1, `Overflow móvil: ${mobileMetrics.scrollWidth} > ${mobileMetrics.clientWidth}`);
    assert.ok(mobileMetrics.btnHeight >= 56, `Botón infantil muy chico: ${mobileMetrics.btnHeight}px`);
    assert.equal(/\b(drive|sincronizad[oa]|slot|precarga|double-buffer|token|json|edl|ffmpeg|timecode)\b/i.test(mobileMetrics.text), false);

    // 3) Cambiar avatar real a Mía y reclamar escena (se autoselecciona sc-001 al cargar del servidor)
    await page.locator('button[data-avatar-id="ch-mia"]').click();
    await page.locator('button:has-text("🙋 ¡Yo!")').first().click();
    await page.waitForFunction(() => document.querySelector('.cine-scene-tile')?.innerText.includes('Mía'), {timeout: 6000});

    // 4) Aporreo infantil: 15 clics rápidos en Aplausos y sticker sin timecode en Modo Niño
    await page.locator('button:has-text("Aplausos")').waitFor({state: 'visible', timeout: 6000});
    for (let i = 0; i < 15; i++) {
      await page.locator('button:has-text("Aplausos")').click();
    }
    await page.locator('button[aria-label="Reacción 🔥"]').click();
    const kidPinText = await page.locator('[data-panel="timecode-pins"]').innerText();
    assert.match(kidPinText, /🔥/);
    assert.equal(/\d{2}:\d{2}\.\d{3}/.test(kidPinText), false, `Timecode visible en Modo Niño: ${kidPinText}`);

    // 5) Fuerza bruta PIN en adv-lock: 5 fallos -> mensaje de bloqueo 429
    await page.locator('button:has-text("Papá / Mamá")').click();
    for (let attempt = 1; attempt <= 5; attempt++) {
      await page.keyboard.type('0000');
      if (attempt < 5) {
        await page.waitForFunction(() => document.querySelector('.cine-modal')?.innerText.includes('Intenta otra vez'), {timeout: 5000});
      }
    }
    await page.waitForFunction(() => document.querySelector('.cine-modal')?.innerText.includes('Espera unos minutos'), {timeout: 6000});
    await page.keyboard.press('Escape');

    // 6) Abrir adv-open en viewport 1280px, entrar a Director con teclado (1234), verificar contraste WCAG >= 4.5:1 en .cine-btn--ghost
    await page.setViewportSize({width: 1280, height: 800});
    await page.addInitScript(({origin}) => {
      localStorage.removeItem('yod_cine_state_v2');
      window.YOD_ESTUDIO_API_BASE = origin;
      window.YOD_ESTUDIO_PROJECT_ID = 'adv-open';
      window.YOD_ESTUDIO_SESSION_TOKEN = 'test-tok';
    }, {origin: ctx.baseUrl});
    await page.goto(`${ctx.baseUrl}/estudio/index.html`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length === 2, {timeout: 10000});

    await page.locator('button:has-text("Papá / Mamá")').click();
    await page.keyboard.type('1234');
    await page.waitForFunction(() => document.documentElement.getAttribute('data-mode') === 'director', {timeout: 6000});

    const ghostColors = await page.evaluate(() => {
      const btn = document.querySelector('.cine-btn--ghost');
      const cs = getComputedStyle(btn);
      return {color: cs.color, bg: cs.backgroundColor};
    });
    const ratio = wcagContrast(parseRgb(ghostColors.color), parseRgb(ghostColors.bg));
    assert.ok(ratio >= 4.5, `Contraste insuficiente en Director .cine-btn--ghost: ${ratio.toFixed(2)} (${ghostColors.color} sobre ${ghostColors.bg})`);

    // 7) Subir archivo inválido (0 bytes .txt) -> rechazado limpiamente sin crear toma
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({name: 'malo.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0)});
    await page.waitForFunction(() => document.body.innerText.includes('Archivo inválido'), {timeout: 5000});
    const takeCount = await page.locator('button:has-text("Elegir esta"), button:has-text("¡Es mi favorita!")').count();
    assert.equal(takeCount, 0);

    // 8) Conflicto 409 simulado al reclamar -> muestra banner de reconciliación y se recupera
    ctx.trigger409Once();
    await page.locator('button:has-text("🙋 ¡Yo!")').first().click();
    await page.waitForFunction(() => Boolean(document.querySelector('.cine-conflict-banner')), {timeout: 6000});
    await page.locator('button:has-text("Recargar última versión")').click();

    // 9) Sala de Estreno mixta: Escena 1 sin video + doblaje -> avanzar a Escena 2 WebM con trim.inSec = 0.4 -> cerrar con Escape
    await page.locator('button:has-text("¡Ver mi película!")').click();
    await page.waitForFunction(() => document.querySelector('.cine-premiere-stage')?.innerText.includes('Escena 1 de 2'), {timeout: 6000});
    await page.locator('.cine-premiere-stage button:has-text("Siguiente escena")').click();
    await page.locator('video[data-slot="premiere"]').waitFor({state: 'visible', timeout: 6000});
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="premiere"]');
      return v && v.readyState >= 2 && v.currentTime >= 0.35;
    }, {timeout: 6000});
    const videoCount = await page.evaluate(() => document.querySelectorAll('video').length);
    assert.ok(videoCount <= 2, `Más de 2 <video> en Estreno: ${videoCount}`);

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.cine-modal-backdrop[aria-label="Sala de Estreno"]')?.hidden === true, {timeout: 6000});

    assert.deepEqual(pageErrors, [], `Errores JS: ${pageErrors.join('; ')}`);
    await context.close();
  } finally {
    await browser?.close();
    ctx.server.closeAllConnections?.();
    ctx.server.close();
    await rm(ctx.stateDir, {recursive: true, force: true});
  }
});
