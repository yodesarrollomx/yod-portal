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

async function startRealBackendServer() {
  const {createEstudioService} = await import(pathToFileURL(CLOUD_ROUTES_PATH).href);
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'yod-e2e-real-'));
  const media = {videoBytes: Buffer.alloc(0)};
  const errors404or409 = [];

  const svc = createEstudioService({
    stateDir,
    env: {},
    driveResumableInitiator: async ({descriptor}) => ({uploadUrl: `https://drive.example/u/${descriptor.uploadId}`}),
    driveMediaFetcher: async () => (media.videoBytes.length ? media.videoBytes : null),
    resolveAuth: () => ({actor: 'alejandro@yod', role: 'director', uiMode: 'director', parentalTokenValid: true})
  });

  // Sembrar proyecto real con 50 escenas en el backend REAL (m6-cloud createEstudioService)
  const {Readable} = await import('node:stream');
  async function invoke(method, url, body = null) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = method;
    req.url = url;
    req.headers = {'content-type': 'application/json'};
    const resObj = {status: 0, chunks: [], writeHead(s) { this.status = s; }, end(c) { if (c) this.chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); }};
    await svc.handle(req, resObj);
    return {status: resObj.status, json: () => JSON.parse(Buffer.concat(resObj.chunks).toString('utf8') || '{}')};
  }
  await invoke('POST', '/estudio/projects', {id: 'e2e-50', title: 'Película 50 Real'});
  let rev = 1;
  for (let i = 1; i <= 50; i++) {
    const scId = `sc-${String(i).padStart(3, '0')}`;
    const rS = await invoke('POST', '/estudio/scene-from-stamps', {
      projectId: 'e2e-50', expectedRevision: rev, clientSceneId: scId,
      spokenText: `Escena ${i}`, stamps: {placeId: 'casa', emotionId: 'alegre', shotId: 'magia'}
    });
    rev = rS.json().revision;
    const rT = await invoke('POST', '/estudio/takes/append', {
      projectId: 'e2e-50', sceneId: scId, expectedRevision: rev,
      take: {mimeType: 'video/webm', sizeBytes: 12000, durationSec: 1.5, driveFileId: `drvRealTake_${i}`, storedFileName: `${scId}-t01.webm`}
    });
    rev = rT.json().revision;
    const rTrim = await invoke('POST', '/estudio/scene/patch', {
      projectId: 'e2e-50', sceneId: scId, expectedRevision: rev,
      patch: {durationSec: 1.5, trim: {inSec: 0, outSec: 1.5}}
    });
    rev = rTrim.json().revision;
  }

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = u.pathname === '/' ? '/estudio/index.html' : u.pathname;
    const filePath = path.resolve(ROOT, '.' + rel);
    const isStaticAsset = filePath.startsWith(ROOT + path.sep) && fs.existsSync(filePath) && fs.statSync(filePath).isFile();
    if (!isStaticAsset && svc.handles(u.pathname)) {
      const origWriteHead = res.writeHead.bind(res);
      res.writeHead = (status, ...rest) => {
        if (status === 404 || status === 409) errors404or409.push({status, path: u.pathname});
        return origWriteHead(status, ...rest);
      };
      await svc.handle(req, res);
      return;
    }
    if (!isStaticAsset) {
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
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    media,
    errors404or409
  };
}

test('M6-07 (R7): E2E Chromium contra createEstudioService REAL, 50 escenas, WebM con video+audio reales, <=2 <video> en Estreno y sticker en escena activa', async t => {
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
  const ctx = await startRealBackendServer();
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
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required'
      ]
    });

    const context = await browser.newContext({viewport: {width: 1280, height: 800}, permissions: ['microphone']});
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    // Sintetizar WebM REAL con pista de VIDEO y pista de AUDIO reproducibles (sin mocks)
    await page.goto('about:blank');
    const webmBase64 = await page.evaluate(async () => {
      const synthesize = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 90;
        const c2d = canvas.getContext('2d');
        const vStream = canvas.captureStream(15);

        const audioCtx = new AudioContext();
        if (audioCtx.state === 'suspended') await audioCtx.resume();
        const dest = audioCtx.createMediaStreamDestination();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = 440;
        gain.gain.value = 0.1;
        osc.connect(gain);
        gain.connect(dest);
        osc.start();

        const combined = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : 'video/webm';
        const mr = new MediaRecorder(combined, {mimeType: mime});
        const chunks = [];
        mr.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const done = new Promise(resolve => { mr.onstop = resolve; });
        mr.start();
        for (let f = 0; f < 22; f++) {
          c2d.fillStyle = f % 2 === 0 ? '#2da9ff' : '#ffc93c';
          c2d.fillRect(0, 0, 160, 90);
          c2d.fillStyle = '#1c2742';
          c2d.fillRect((f * 6) % 140, 30, 20, 30);
          await new Promise(r => setTimeout(r, 70));
        }
        mr.stop();
        await done;
        osc.stop();
        await audioCtx.close();
        combined.getTracks().forEach(tr => tr.stop());
        const blob = new Blob(chunks, {type: 'video/webm'});
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      };
      let out = await synthesize();
      if (out.length < 2000) out = await synthesize();
      return out;
    });
    ctx.media.videoBytes = Buffer.from(webmBase64, 'base64');
    assert.ok(ctx.media.videoBytes.length > 1000, `WebM con audio demasiado pequeño: ${ctx.media.videoBytes.length}`);

    await page.addInitScript(origin => {
      window.YOD_ESTUDIO_API_BASE = origin;
      window.YOD_ESTUDIO_PROJECT_ID = 'e2e-50';
      window.YOD_ESTUDIO_SESSION_TOKEN = 'test-tok';
    }, ctx.baseUrl);

    await page.goto(`${ctx.baseUrl}/estudio/index.html`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20);

    // 1. Modo Niño + 0 jerga técnica
    assert.equal(await page.getAttribute('html', 'data-mode'), 'kid');
    const bodyText = await page.evaluate(() => document.body.innerText);
    assert.equal(/\b(drive|sincronizad[oa]|slot|precarga|double-buffer|token|json|edl|ffmpeg)\b/i.test(bodyText), false);

    // 2. Seleccionar escena 1 y confirmar reproducción NATIVA real (video + audio)
    await page.locator('.cine-scene-tile .cine-thumb').first().click();
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="current"]');
      return v && v.readyState >= 2 && v.videoWidth === 160;
    }, {timeout: 8000});
    await page.locator('button:has-text("Reproducir")').click();
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="current"]');
      return v && !v.paused && v.currentTime > 0.15;
    }, {timeout: 6000});

    // 3. Avanzar a escena 2 en el reproductor -> poner sticker 🔥 -> se guarda en escena 2 sin destruir <video>
    await page.locator('button:has-text("Siguiente ▶")').first().click();
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="current"]');
      return v && v.getAttribute('src')?.includes('takeId=tk-sc-002-01') && v.readyState >= 2;
    }, {timeout: 6000});
    const beforeSticker = await page.evaluate(() => {
      window.__sameVidR7 = document.querySelector('video[data-slot="current"]');
      return window.__sameVidR7.currentTime;
    });
    await page.locator('button[aria-label="Reacción 🔥"]').click();
    const afterSticker = await page.evaluate(() => ({
      sameNode: document.querySelector('video[data-slot="current"]') === window.__sameVidR7,
      currentTime: document.querySelector('video[data-slot="current"]')?.currentTime ?? -1,
      pinsText: document.querySelector('[data-panel="timecode-pins"]')?.innerText || ''
    }));
    assert.equal(afterSticker.sameNode, true, 'Sticker destruyó <video>');
    assert.ok(afterSticker.currentTime >= Math.max(0, beforeSticker - 0.05), 'Sticker reinició <video>');
    assert.match(afterSticker.pinsText, /🔥/);

    // 4. Recorrer TODAS las 50 escenas en Chromium real comprobando <= 2 <video> en los 50 pasos
    for (let step = 1; step < 50; step++) {
      const count = await page.evaluate(() => document.querySelectorAll('video').length);
      assert.ok(count <= 2, `Más de 2 <video> en paso ${step}: ${count}`);
      const nextBtn = page.locator('button:has-text("Siguiente ▶")').first();
      if (await nextBtn.isEnabled()) await nextBtn.click();
    }

    // 5. Micrófono nativo fake-device + MediaRecorder nativo -> aparece <audio controls>
    await page.locator('button:has-text("Grabar voz")').click();
    await page.locator('button:has-text("Detener")').waitFor({state: 'visible', timeout: 8000});
    await page.waitForTimeout(350);
    await page.locator('button:has-text("Detener")').click();
    await page.waitForSelector('audio[controls]', {timeout: 6000});

    // 6. Sala de Estreno con backend REAL: <= 2 <video> DURANTE Estreno + avance real
    await page.locator('button:has-text("¡Ver mi película!")').click();
    await page.locator('video[data-slot="premiere"]').waitFor({state: 'visible', timeout: 6000});
    const prem = await page.evaluate(() => ({
      totalVideos: document.querySelectorAll('video').length,
      src: document.querySelector('video[data-slot="premiere"]')?.getAttribute('src') || ''
    }));
    assert.ok(prem.totalVideos <= 2, `Hay ${prem.totalVideos} <video> durante Estreno`);
    assert.match(prem.src, /takeId=tk-sc-001-01/);
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="premiere"]');
      return v && v.readyState >= 2 && v.currentTime > 0.1;
    }, {timeout: 6000});
    await page.locator('button:has-text("✖ Salir del cine")').click();
    await page.waitForSelector('video[data-slot="current"]', {timeout: 15000});

    // 7. Recarga real: conserva las 50 escenas, video src estable por takeId, pista de doblaje y modo niño
    await page.reload({waitUntil: 'domcontentloaded', timeout: 45000});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20, undefined, {polling: 250, timeout: 30000});
    assert.equal(await page.getAttribute('html', 'data-mode'), 'kid');
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="current"]');
      return v && /takeId=tk-sc-001-01/.test(v.getAttribute('src') || '');
    }, undefined, {polling: 250, timeout: 15000});
    const dubCountAfterReload = await page.locator('audio[controls]').count();
    assert.ok(dubCountAfterReload >= 1, `Se esperaba >=1 <audio controls> tras recarga, hay ${dubCountAfterReload}`);

    assert.deepEqual(pageErrors, [], `Errores JS: ${pageErrors.join('; ')}`);
    assert.deepEqual(ctx.errors404or409, [], `Errores 404/409 en backend real: ${JSON.stringify(ctx.errors404or409)}`);
    await context.close();
  } finally {
    await browser?.close();
    ctx.server.closeAllConnections?.();
    ctx.server.close();
    await rm(ctx.stateDir, {recursive: true, force: true});
  }
});
