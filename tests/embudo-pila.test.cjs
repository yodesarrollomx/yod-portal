'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const { _internals } = require('../os/embudo-pila.js');
const css = fs.readFileSync(path.join(root, 'os/embudo-pila.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'os/embudo-pila.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'os/index.html'), 'utf8');
const versiones = JSON.parse(fs.readFileSync(path.join(root, 'os/versiones.json'), 'utf8'));

test('buildAnglesFromSpark bloquea muletilla «¿Y si...?» y arma 2 ganadores + 1 experimento', () => {
  const angles = _internals.buildAnglesFromSpark('¿Y si un dueño pregunta cuánto cuesta construir su terreno?');
  assert.equal(angles.length, 3);
  assert.equal(angles.filter(a => a.categoria === 'ganador').length, 2);
  assert.equal(angles.filter(a => a.categoria === 'experimento').length, 1);
  for (const a of angles) {
    assert.doesNotMatch(a.titulo, /^¿?\s*y\s+si\b/i);
  }
});

test('extractPendingProposals filtra cerradas y normaliza rutas relativas e idiomas', () => {
  const pending = _internals.extractPendingProposals({
    fecha: '2026-12-15',
    propuestas: [
      { id: 'done-1', titulo: 'Ya cerrada', tipo: 'laminas', laminas: ['laminas/a/L1.jpg'] },
      { id: 'pend-1', titulo: 'Abierta', tipo: 'laminas', laminas: ['laminas/b/L1.jpg', 'laminas/b/L2.jpg'] },
      { id: 'eje-1', titulo: 'Eje abierto', tipo: 'eje', opciones: [{ titulo: 'Op A', texto: 'Txt A' }, { titulo: 'Op B', texto: 'Txt B' }] }
    ],
    decisiones: {
      propuestas: {
        'done-1': { laminas: ['si'] },
        'pend-1': { laminas: ['si', ''] }
      }
    }
  });
  assert.deepEqual(pending.map(p => p.id), ['pend-1', 'eje-1']);
  assert.equal(pending[0].laminas[0].visual, 'https://yodesarrollomx.github.io/sala-edicion/laminas/b/L1.jpg');
  assert.equal(pending[1].isEje, true);
  assert.equal(pending[1].laminas.length, 2);
});

test('extractReadyQueue excluye publicadas y conserva carpeta Drive', () => {
  const q = _internals.extractReadyQueue({
    expedientes: {
      'Pieza Uno': {
        paquete: {
          orden: 2,
          slug: 'pieza-uno',
          formato: 'Carrusel',
          url: 'https://drive.google.com/drive/folders/abc',
          imagenes: [{ n: 1, src: 'laminas/x/L1.jpg' }]
        },
        copy: { texto: 'Texto base', comentario: 'https://yodesarrollomx.github.io/plan-potencial/?utm_source=ig' }
      },
      'Pieza Publicada': {
        paquete: { orden: 1, slug: 'pub', imagenes: [{ n: 1, src: 'laminas/y/L1.jpg' }] }
      }
    },
    publicadas: ['Pieza Publicada']
  }, {});
  assert.equal(q.length, 1);
  assert.equal(q[0].nombre, 'Pieza Uno');
  assert.equal(q[0].drive_url, 'https://drive.google.com/drive/folders/abc');
});

test('payloads POST compatibles con GAS Sala (decidir, produccion, ideas)', () => {
  const dec = _internals.buildDecisionPayload({
    token: 'tok-1', fecha: '2026-12-15', role: 'admin', pieceId: 'p-1', laminaCount: 3, mark: 'si'
  });
  assert.equal(dec.accion, 'decidir');
  assert.deepEqual(dec.propuestas['p-1'].laminas, ['si', 'si', 'si']);

  const pub = _internals.buildPublishPayload({
    token: 'tok-1', fecha: '2026-12-15', pieza: 'Mi Pieza', finalCopy: 'Editado', originalCopy: 'Orig',
    postUrl: 'https://instagram.com/p/123', role: 'admin'
  });
  assert.equal(pub.accion, 'produccion');
  assert.equal(pub.estado, 'publicada');
  assert.equal(JSON.parse(pub.detalle).texto_final, 'Editado');

  const idea = _internals.buildIdeaPayload({
    token: 'tok-1', id: 'i-1', titulo: '3 cifras', formato: 'Carrusel', angulo: 'Dato duro', fecha: '2026-12-15'
  });
  assert.equal(idea.accion, 'ideas');
  assert.equal(idea.forzar, 1);
  assert.equal(idea.filas[0].origen, 'yod-os-pila');
});

test('guardia fail-closed en navegador sin sesión y sin permiso SYS-MARKETING', () => {
  const renders = [];
  const fakeHost = {
    innerHTML: '',
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  Object.defineProperty(fakeHost, 'innerHTML', {
    set(v) { renders.push(v); this._h = v; },
    get() { return this._h || ''; }
  });
  const ctxObj = {
    document: {
      addEventListener() {},
      body: { appendChild() {} },
      createElement: () => ({ style: {}, select() {}, remove() {} })
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: () => { throw new Error('No debe llamar fetch sin sesion validada'); },
    AbortController,
    Date,
    Math,
    JSON,
    URLSearchParams,
    encodeURIComponent,
    setTimeout,
    clearTimeout
  };
  ctxObj.window = ctxObj;
  const ctx = vm.createContext(ctxObj);
  vm.runInContext(js, ctx);
  assert.ok(ctx.YodEmbudoPila);
  ctx.YodEmbudoPila.mount(fakeHost, { token: '', role: 'vista', profileReady: false, canOpenMarketing: false });
  assert.match(fakeHost.innerHTML, /Validando tu acceso/);
  ctx.YodEmbudoPila.updateAuth({ token: 't', role: 'vista', profileReady: true, canOpenMarketing: false });
  assert.match(fakeHost.innerHTML, /Sin permiso/);
  assert.ok(renders.length >= 2);
});

test('cero captura manual de citas/cierres y cero exposición de Flujo general o MOAC', () => {
  assert.doesNotMatch(js, /\+1\s*Cita|\+1\s*Cierre|\+\s*Nueva\s*Cita|\+\s*Nuevo\s*Cierre|addCitaPPP|addCierrePPP/i);
  assert.doesNotMatch(js, /482[,.]?500|MOAC|tareas vencidas/i);
});

test('CSS encapsulado dentro de #seccionEmbudo y os/index.html integrado con versiones vigentes', () => {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{|@keyframes[^{]*\{/g, '');
  for (const line of cleaned.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('@') || !t.includes('{')) continue;
    const sel = t.split('{')[0].trim();
    assert.ok(sel.startsWith('#seccionEmbudo'), 'Regla fuera de #seccionEmbudo: ' + sel);
  }
  assert.ok(html.includes('href="embudo-pila.css?v=' + versiones.propia + '"'));
  assert.ok(html.includes('src="embudo-pila.js?v=' + versiones.propia + '"'));
  assert.match(html, /id="embudoPilaMount"/);
  assert.match(html, /id="embClassicDoors"[\s\S]*<a class="emb-card destacada" href="#\/embudo\/sala">/);
});
