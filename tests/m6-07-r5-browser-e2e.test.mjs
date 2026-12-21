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
  const state = {
    revision: 1,
    scenes: Array.from({length: 50}, (_, i) => ({
      id: `sc-${String(i + 1).padStart(3, '0')}`,
      actId: i < 15 ? 'act-1' : i < 38 ? 'act-2' : 'act-3',
      order: i + 1,
      title: `Escena ${i + 1}`,
      durationSec: 10,
      status: 'en_revision',
      characterRefs: ['ch-leo'],
      takes: [{
        id: `tk-sc-${String(i + 1).padStart(3, '0')}-01`,
        number: 1,
        mediaUrl: `/estudio/media/video?projectId=e2e-50&file=E${String(i + 1).padStart(3, '0')}-t01.mp4`,
        mimeType: 'video/mp4',
        uploadState: 'uploaded_to_drive'
      }],
      activeTakeId: `tk-sc-${String(i + 1).padStart(3, '0')}-01`,
      pins: [],
      dubbingTracks: [],
      trim: {inSec: 0, outSec: 10},
      trimRevision: 1
    })),
    errors404or409: []
  };

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/estudio/project' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({ok: true, project: {id: 'e2e-50', revision: state.revision, scenes: state.scenes, bible: {characters: [{id: 'ch-leo', handle: '@leo', name: 'Leo', avatarIcon: '🚀', hairAndEyes: 'ojos luminosos', outfitFixed: 'chamarra azul'}]}, audio: {musicTracks: [], dubbingTracks: [], sfxEvents: []}}}));
      return;
    }
    if (u.pathname === '/estudio/media/video' && req.method === 'GET') {
      const dummy = Buffer.alloc(64, 0x00);
      res.writeHead(200, {'Content-Type': 'video/mp4', 'Content-Length': String(dummy.length), 'Accept-Ranges': 'bytes'});
      res.end(dummy);
      return;
    }
    if (req.method === 'POST' && u.pathname.startsWith('/estudio/')) {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (body.expectedRevision !== undefined && body.expectedRevision !== state.revision) {
          state.errors404or409.push({status: 409, path: u.pathname});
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
      resolve({server, baseUrl: `http://127.0.0.1:${port}`, state});
    });
  });
}

test('M6-07 (R5): E2E real en Chromium headless (50 clips <=2 <video>, recarga, mic sin huérfanos, 0 jerga, 0 404/409)', async t => {
  let playwright;
  try { playwright = require('playwright'); }
  catch {
    t.skip('playwright no está instalado en este entorno');
    return;
  }
  const {server, baseUrl, state} = await startLocalTestServer();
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
      args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({viewport: {width: 1280, height: 800}});
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', e => pageErrors.push(e.message));

    await page.addInitScript(origin => {
      window.YOD_ESTUDIO_API_BASE = origin;
      window.YOD_ESTUDIO_PROJECT_ID = 'e2e-50';
      window.YOD_ESTUDIO_SESSION_TOKEN = 'test-tok';
      window.__tracksStopped = 0;
      window.__playCalls = 0;
      HTMLMediaElement.prototype.play = function () {
        window.__playCalls += 1;
        return Promise.resolve();
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          async getUserMedia() {
            return {getTracks: () => [{stop() { window.__tracksStopped += 1; }}]};
          }
        }
      });
      window.MediaRecorder = class FakeMR {
        constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
        start() { this.state = 'recording'; }
        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({data: new Blob(['AUDIO'], {type: 'audio/webm'})});
          this.onstop?.();
        }
      };
    }, baseUrl);

    await page.goto(`${baseUrl}/estudio/index.html`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20);

    // 1. Modo Niño + cero jerga técnica visible
    const kidMode = await page.getAttribute('html', 'data-mode');
    assert.equal(kidMode, 'kid');
    const bodyText = await page.evaluate(() => document.body.innerText);
    assert.equal(/\b(drive|sincronizad[oa]|slot|precarga|double-buffer|token|json|edl|ffmpeg)\b/i.test(bodyText), false, `Jerga visible en Modo Niño: ${bodyText.slice(0, 300)}`);

    // 2. Navegar los 50 clips en el reproductor real y confirmar <= 2 <video> + src real
    for (let step = 0; step < 50; step++) {
      const counts = await page.evaluate(() => {
        const vids = [...document.querySelectorAll('video')];
        return {count: vids.length, curSrc: vids[0]?.getAttribute('src') || ''};
      });
      assert.ok(counts.count <= 2, `Más de 2 <video> activos: ${counts.count}`);
      assert.match(counts.curSrc, /\/estudio\/media\/video\?projectId=e2e-50/);
      if (step < 49) {
        const nextBtn = page.locator('button:has-text("Siguiente ▶")').first();
        if (await nextBtn.isEnabled()) await nextBtn.click();
      }
    }
    const memInfo = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / (1024 * 1024)) : null));
    if (memInfo !== null) assert.ok(memInfo < 200, `Memoria JS excesiva en Chromium: ${memInfo} MB`);

    // 3. Seleccionar escena 1 -> iniciar grabación -> agregar estampa (re-render) -> Detener -> 0 micrófonos huérfanos
    await page.locator('.cine-scene-tile .cine-thumb').first().click();
    await page.locator('button:has-text("Grabar voz")').waitFor({state: 'visible', timeout: 5000});
    await page.locator('button:has-text("Grabar voz")').click();
    await page.locator('button:has-text("Detener")').waitFor({state: 'visible', timeout: 6000});
    await page.locator('button[aria-label="Reacción 🔥"]').click();
    // Tras re-render por estampa, el botón Detener sigue visible y funcional
    await page.locator('button:has-text("Detener")').waitFor({state: 'visible', timeout: 4000});
    await page.locator('button:has-text("Detener")').click();
    await page.waitForFunction(() => window.__tracksStopped >= 1);
    const tracksStopped = await page.evaluate(() => window.__tracksStopped);
    assert.ok(tracksStopped >= 1);

    // 4. Abrir Sala de Estreno y avanzar escena comprobando autoplay real y limpieza al cerrar
    await page.locator('button:has-text("¡Ver mi película!")').click();
    await page.locator('video[data-slot="premiere"]').waitFor({state: 'visible', timeout: 6000});
    const playBefore = await page.evaluate(() => window.__playCalls);
    await page.locator('button:has-text("Siguiente escena ▶")').click();
    const playAfter = await page.evaluate(() => window.__playCalls);
    assert.ok(playAfter > playBefore, `Premiere no mantuvo autoplay entre escenas (${playBefore} -> ${playAfter})`);
    await page.locator('button:has-text("✖ Salir del cine")').click();

    // 5. Recargar página y comprobar persistencia de escenas, fuente video y modo niño seguro
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.cine-scene-tile').length >= 20);
    assert.equal(await page.getAttribute('html', 'data-mode'), 'kid');
    const srcAfterReload = await page.evaluate(() => document.querySelector('video[data-slot="current"]')?.getAttribute('src') || '');
    assert.match(srcAfterReload, /\/estudio\/media\/video\?projectId=e2e-50/);

    assert.deepEqual(pageErrors, [], `Errores JS en navegador: ${pageErrors.join('; ')}`);
    assert.deepEqual(state.errors404or409, [], `Errores 404/409 detectados: ${JSON.stringify(state.errors404or409)}`);
    await context.close();
  } finally {
    await browser?.close();
    server.close();
  }
});
