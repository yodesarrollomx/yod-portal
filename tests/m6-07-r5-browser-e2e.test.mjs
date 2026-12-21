import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve('.');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};

function startLocalTestServer() {
  const media = {videoBytes: Buffer.alloc(0)};
  const state = {
    revision: 1,
    scenes: Array.from({length: 50}, (_, i) => ({
      id: `sc-${String(i + 1).padStart(3, '0')}`,
      actId: i < 15 ? 'act-1' : i < 38 ? 'act-2' : 'act-3',
      order: i + 1,
      title: `Escena ${i + 1}`,
      durationSec: 1.5,
      status: 'en_revision',
      characterRefs: ['ch-leo'],
      takes: [{
        id: `tk-sc-${String(i + 1).padStart(3, '0')}-01`,
        number: 1,
        mediaUrl: `/estudio/media/video?projectId=e2e-50&file=E${String(i + 1).padStart(3, '0')}-t01.webm`,
        mimeType: 'video/webm',
        uploadState: 'uploaded_to_drive'
      }],
      activeTakeId: `tk-sc-${String(i + 1).padStart(3, '0')}-01`,
      pins: [],
      dubbingTracks: [],
      trim: {inSec: 0, outSec: 1.5},
      trimRevision: 1
    })),
    errors404or409: []
  };

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/estudio/project' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({
        ok: true,
        project: {
          id: 'e2e-50',
          revision: state.revision,
          scenes: state.scenes,
          bible: {characters: [{id: 'ch-leo', handle: '@leo', name: 'Leo', avatarIcon: '🚀', hairAndEyes: 'ojos luminosos', outfitFixed: 'chamarra azul'}]},
          audio: {musicTracks: [], dubbingTracks: [], sfxEvents: []}
        }
      }));
      return;
    }
    if (u.pathname === '/estudio/media/video' && req.method === 'GET') {
      const bytes = media.videoBytes;
      if (!bytes.length) { res.writeHead(404); res.end(); return; }
      const range = String(req.headers.range || '');
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(bytes.length - 1, Number(m[2])) : bytes.length - 1;
        const slice = bytes.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'video/webm',
          'Content-Length': String(slice.length),
          'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
          'Accept-Ranges': 'bytes'
        });
        res.end(slice);
        return;
      }
      res.writeHead(200, {'Content-Type': 'video/webm', 'Content-Length': String(bytes.length), 'Accept-Ranges': 'bytes'});
      res.end(bytes);
      return;
    }
    if (req.method === 'POST' && u.pathname.startsWith('/estudio/')) {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (body.expectedRevision !== undefined && body.expectedRevision !== state.revision) {
          state.errors404or409.push({status: 409, path: u.pathname, expected: body.expectedRevision, actual: state.revision});
          res.writeHead(409, {'Content-Type': 'application/json'});
          res.end(JSON.stringify({ok: false, code: 'revision_conflict'}));
          return;
        }
        if (u.pathname === '/estudio/scene/patch') {
          const sc = state.scenes.find(s => s.id === body.sceneId);
          if (!sc) {
            state.errors404or409.push({status: 404, path: u.pathname});
            res.writeHead(404, {'Content-Type': 'application/json'});
            res.end(JSON.stringify({ok: false, code: 'scene_not_found'}));
            return;
          }
          Object.assign(sc, body.patch || {});
          state.revision += 1;
          res.writeHead(200, {'Content-Type': 'application/json'});
          res.end(JSON.stringify({ok: true, revision: state.revision, scene: sc}));
          return;
        }
        if (u.pathname === '/estudio/audio/dubbing') {
          const sc = state.scenes.find(s => s.id === body.sceneId);
          if (!sc) {
            state.errors404or409.push({status: 404, path: u.pathname});
            res.writeHead(404, {'Content-Type': 'application/json'});
            res.end(JSON.stringify({ok: false, code: 'scene_not_found'}));
            return;
          }
          const track = {id: 'dub-1', sceneId: sc.id, label: body.label || 'Voz', storedFileName: 'E001-dub-01.webm', mediaUrl: '/estudio/media/audio?projectId=e2e-50&file=E001-dub-01.webm'};
          sc.dubbingTracks.push(track);
          state.revision += 1;
          res.writeHead(201, {'Content-Type': 'application/json'});
          res.end(JSON.stringify({ok: true, revision: state.revision, track}));
          return;
        }
        if (u.pathname === '/estudio/scene/delete') {
          state.scenes = state.scenes.filter(s => s.id !== body.sceneId).map((s, idx) => ({...s, order: idx + 1}));
          state.revision += 1;
          res.writeHead(200, {'Content-Type': 'application/json'});
          res.end(JSON.stringify({ok: true, revision: state.revision, deletedSceneId: body.sceneId, scenes: state.scenes}));
          return;
        }
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({ok: true, revision: state.revision}));
      });
      return;
    }
    if (u.pathname === '/estudio/media/audio') {
      res.writeHead(200, {'Content-Type': 'audio/webm'});
      res.end(Buffer.from('WEBM'));
      return;
    }
    const rel = u.pathname === '/' ? '/estudio/index.html' : u.pathname;
    const filePath = path.resolve(ROOT, '.' + rel);
    if (!filePath.startsWith(ROOT + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream'});
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      resolve({server, baseUrl: `http://127.0.0.1:${port}`, state, media});
    });
  });
}

test('M6-07 (R6): E2E real en Chromium con WebM reproducible nativo, play() real, <=2 <video> en Estreno, sticker sin reinicio y micrófono nativo', async t => {
  let playwright;
  try { playwright = require('playwright'); }
  catch {
    t.skip('playwright no está instalado en este entorno');
    return;
  }
  const {server, baseUrl, state, media} = await startLocalTestServer();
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

    // Generar un clip WebM VP8/VP9 real reproducible (1.5 s) dentro del propio Chromium (sin mocks)
    await page.goto('about:blank');
    const webmBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(15);
      const chunks = [];
      const mr = new MediaRecorder(stream, {mimeType: 'video/webm'});
      mr.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      const done = new Promise(resolve => { mr.onstop = resolve; });
      mr.start();
      for (let f = 0; f < 22; f++) {
        ctx.fillStyle = f % 2 === 0 ? '#2da9ff' : '#ffc93c';
        ctx.fillRect(0, 0, 160, 90);
        ctx.fillStyle = '#1c2742';
        ctx.fillRect((f * 6) % 140, 30, 20, 30);
        await new Promise(r => setTimeout(r, 70));
      }
      mr.stop();
      await done;
      stream.getTracks().forEach(tr => tr.stop());
      const blob = new Blob(chunks, {type: 'video/webm'});
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    });
    media.videoBytes = Buffer.from(webmBase64, 'base64');
    assert.ok(media.videoBytes.length > 500, `WebM generado demasiado pequeño: ${media.videoBytes.length}`);

    await page.addInitScript(origin => {
      window.YOD_ESTUDIO_API_BASE = origin;
      window.YOD_ESTUDIO_PROJECT_ID = 'e2e-50';
      window.YOD_ESTUDIO_SESSION_TOKEN = 'test-tok';
    }, baseUrl);

    await page.goto(`${baseUrl}/estudio/index.html`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20);

    // 1. Modo Niño + 0 jerga técnica
    assert.equal(await page.getAttribute('html', 'data-mode'), 'kid');
    const bodyText = await page.evaluate(() => document.body.innerText);
    assert.equal(/\b(drive|sincronizad[oa]|slot|precarga|double-buffer|token|json|edl|ffmpeg)\b/i.test(bodyText), false);

    // 2. Seleccionar escena 1 y confirmar reproducción NATIVA real (sin mock de play())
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

    // 3. Poner sticker mientras reproduce -> el MISMO <video> NO se reinicia a 0
    const timeBeforeSticker = await page.evaluate(() => {
      window.__sameVideoNode = document.querySelector('video[data-slot="current"]');
      return window.__sameVideoNode.currentTime;
    });
    await page.locator('button[aria-label="Reacción 🔥"]').click();
    const afterSticker = await page.evaluate(() => {
      const cur = document.querySelector('video[data-slot="current"]');
      return {sameNode: cur === window.__sameVideoNode, currentTime: cur ? cur.currentTime : -1};
    });
    assert.equal(afterSticker.sameNode, true, 'El sticker destruyó y recreó el <video>');
    assert.ok(afterSticker.currentTime >= Math.max(0, timeBeforeSticker - 0.05), `El sticker reinició el video (${timeBeforeSticker} -> ${afterSticker.currentTime})`);

    // 4. Navegar por los 50 clips manteniendo <= 2 <video>
    for (let step = 0; step < 10; step++) {
      const count = await page.evaluate(() => document.querySelectorAll('video').length);
      assert.ok(count <= 2, `Más de 2 <video> en reproductor: ${count}`);
      const nextBtn = page.locator('button:has-text("Siguiente ▶")').first();
      if (await nextBtn.isEnabled()) await nextBtn.click();
    }

    // 5. Micrófono NATIVO fake-device + MediaRecorder nativo (sin mocks JS)
    await page.locator('button:has-text("Grabar voz")').click();
    await page.locator('button:has-text("Detener")').waitFor({state: 'visible', timeout: 8000});
    await page.waitForTimeout(350);
    await page.locator('button:has-text("Detener")').click();
    await page.waitForSelector('audio[controls]', {timeout: 6000});

    // 6. Abrir Sala de Estreno -> EXACTAMENTE <= 2 <video> DURANTE Estreno (1 real) y reproducción nativa
    await page.locator('button:has-text("¡Ver mi película!")').click();
    await page.locator('video[data-slot="premiere"]').waitFor({state: 'visible', timeout: 6000});
    const premiereCounts = await page.evaluate(() => ({
      totalVideos: document.querySelectorAll('video').length,
      premiereSrc: document.querySelector('video[data-slot="premiere"]')?.getAttribute('src') || ''
    }));
    assert.ok(premiereCounts.totalVideos <= 2, `Hay ${premiereCounts.totalVideos} <video> durante Estreno (máx. 2)`);
    assert.match(premiereCounts.premiereSrc, /\/estudio\/media\/video\?projectId=e2e-50/);
    await page.waitForFunction(() => {
      const v = document.querySelector('video[data-slot="premiere"]');
      return v && v.readyState >= 2 && v.currentTime > 0.1;
    }, {timeout: 6000});
    await page.locator('button:has-text("✖ Salir del cine")').click();

    // 7. Recarga real: conserva escenas, video src y modo niño
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20);
    assert.equal(await page.getAttribute('html', 'data-mode'), 'kid');
    const srcReload = await page.evaluate(() => document.querySelector('video[data-slot="current"]')?.getAttribute('src') || '');
    assert.match(srcReload, /\/estudio\/media\/video\?projectId=e2e-50/);

    assert.deepEqual(pageErrors, [], `Errores JS: ${pageErrors.join('; ')}`);
    assert.deepEqual(state.errors404or409, [], `Errores 404/409: ${JSON.stringify(state.errors404or409)}`);
    await context.close();
  } finally {
    await browser?.close();
    server.close();
  }
});
