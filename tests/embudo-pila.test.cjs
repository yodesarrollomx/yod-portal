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
const appJs = fs.readFileSync(path.join(root, 'os/app.js'), 'utf8');
const versiones = JSON.parse(fs.readFileSync(path.join(root, 'os/versiones.json'), 'utf8'));

test('parseMediaManifest y resolveAssetUrl prefieren .jpg en Releases y rechazan URLs ajenas', () => {
  const validJpg = 'https://github.com/yodesarrollomx/sala-edicion/releases/download/sala-media-abc/foto.jpg';
  const validPng = 'https://github.com/yodesarrollomx/sala-edicion/releases/download/sala-media-abc/foto.png';
  const map = _internals.parseMediaManifest({
    schema: 1,
    repo: 'yodesarrollomx/sala-edicion',
    entries: {
      'laminas/pieza/L1-1.jpg': { url: validJpg },
      'laminas/pieza/L1-1.png': { url: validPng },
      'laminas/pieza/evil.jpg': { url: 'https://evil.example/evil.jpg' }
    }
  });
  assert.equal(_internals.resolveAssetUrl('laminas/pieza/L1-1.png', map), validJpg);
  assert.equal(_internals.resolveAssetUrl('./laminas/pieza/L1-1.jpg', map), validJpg);
  assert.equal(_internals.resolveAssetUrl('laminas/pieza/evil.jpg', map), 'https://yodesarrollomx.github.io/sala-edicion/laminas/pieza/evil.jpg');
});

test('extractPendingProposals filtra cerradas y soporta eje con objeto {porque, candidatas} + video', () => {
  const relUrl = 'https://github.com/yodesarrollomx/sala-edicion/releases/download/sala-media-abc/l1.jpg';
  const mediaMap = { 'laminas/b/L1.jpg': relUrl };
  const pending = _internals.extractPendingProposals({
    fecha: '2026-12-16',
    propuestas: [
      { id: 'done-1', titulo: 'Ya cerrada', tipo: 'laminas', laminas: ['laminas/a/L1.jpg'] },
      { id: 'done-eje', titulo: 'Eje cerrado', tipo: 'eje', opciones: { porque: 'x', candidatas: [{ titulo: 'Ok' }] } },
      { id: 'pend-1', titulo: 'Abierta', tipo: 'laminas', laminas: ['laminas/b/L1.jpg', 'laminas/b/L2.jpg'] },
      {
        id: 'vid-eje',
        titulo: 'Video por revisar',
        tipo: 'eje',
        laminas: [],
        video: 'https://drive.google.com/file/d/abc123/preview',
        opciones: { porque: 'Revisa labios y voz', candidatas: [{ titulo: 'Conservar corte', texto: 'Bien' }] }
      }
    ],
    decisiones: {
      propuestas: {
        'done-1': { laminas: ['si'] },
        'done-eje': { firmas: [[{ quien: 'Alejandro', marca: 'no', nota: '' }]] },
        'pend-1': { laminas: ['si', ''] }
      }
    }
  }, mediaMap);

  assert.deepEqual(pending.map(p => p.id), ['pend-1', 'vid-eje']);
  assert.equal(pending[0].laminas[0].visual, relUrl);
  assert.equal(pending[1].isEje, true);
  assert.equal(pending[1].videoUrl, 'https://drive.google.com/file/d/abc123/preview');
  assert.equal(pending[1].porque, 'Revisa labios y voz');
});

test('extractReadyQueue respeta orden, excluye publicadas/vetadas/en cambio y conserva Drive y revisión', () => {
  const res = _internals.extractReadyQueue({
    expedientes: {
      'v4:mundo:1': { foo: true },
      'salida:plan': {
        v: 1,
        orden: ['Pieza B', 'Pieza A'],
        por_semana: 4,
        visto: {
          'Pieza B': { m: 'va', sello: 'sello-b' },
          'Pieza Vetada': { m: 'no', sello: 'sello-v' }
        }
      },
      'cambio:pieza-cambio': {
        v: 1,
        pieza: 'Pieza Cambio',
        tira: 'tira-c',
        ordenes: [{ n: 1, nota: 'Cambiar título' }]
      },
      'Pieza A': {
        paquete: { orden: 1, id: 'tira-a', slug: 'pieza-a', sello: 'sello-a', formato: 'Carrusel', url: 'https://drive.google.com/drive/folders/aaa', imagenes: [{ n: 1, src: 'laminas/a/1.jpg', dice: 'Hola' }] },
        copy: { texto: 'Copy A', instagram: 'Copy A #yod', comentario: 'https://yodesarrollomx.github.io/plan-potencial/?utm_source=instagram', revision: ['Buena portada'] }
      },
      'Pieza B': {
        paquete: { orden: 2, id: 'tira-b', slug: 'pieza-b', sello: 'sello-b', formato: 'Lámina', url: 'https://drive.google.com/drive/folders/bbb', imagenes: [{ n: 1, src: 'laminas/b/1.jpg' }] },
        copy: { texto: 'Copy B' }
      },
      'Pieza Vetada': {
        paquete: { orden: 1, id: 'tira-v', slug: 'pieza-vetada', sello: 'sello-v', imagenes: [{ n: 1, src: 'laminas/v/1.jpg' }] }
      },
      'Pieza Cambio': {
        paquete: { orden: 1, id: 'tira-c', slug: 'pieza-cambio', sello: 'sello-c', imagenes: [{ n: 1, src: 'laminas/c/1.jpg' }] }
      },
      'Pieza Publicada': {
        paquete: { orden: 1, id: 'tira-p', slug: 'pub', imagenes: [{ n: 1, src: 'laminas/p/1.jpg' }] }
      }
    },
    publicadas: ['Pieza Publicada']
  }, {}, { 'laminas/b/1.jpg': 'https://github.com/yodesarrollomx/sala-edicion/releases/download/sala-media-1/b1.jpg' });

  assert.deepEqual(res.items.map(x => x.nombre), ['Pieza B', 'Pieza A']);
  assert.equal(res.items[0].libroMarca, 'va');
  assert.equal(res.items[0].visual, 'https://github.com/yodesarrollomx/sala-edicion/releases/download/sala-media-1/b1.jpg');
  assert.equal(res.items[1].drive_url, 'https://drive.google.com/drive/folders/aaa');
  assert.deepEqual(res.items[1].copy_revision, ['Buena portada']);
  assert.equal(res.enCambioCount, 1);
  assert.equal(res.vetadasCount, 1);
  assert.equal(res.plan.por_semana, 4);
});

test('readTopWinners enlaza portadas del catálogo y devuelve máximo 3 ganadoras', () => {
  const w = _internals.readTopWinners({
    aprendizaje: [
      { titulo: 'Top 1', formato: 'Reel', alcance: 176, er: 9.66, permalink: 'https://www.instagram.com/reel/abc/', cuenta: 'Yo Desarrollo' }
    ],
    catalogo: [
      { permalinks: { IG: 'https://www.instagram.com/reel/abc/' }, cover: 'https://yodesarrollomx.github.io/aurum-board/covers/1.jpg' },
      { pieza: 'Extra', titulo: 'Extra 2', formato: 'Carrusel', permalinks: { IG: 'https://www.instagram.com/p/def/' }, cover: 'https://yodesarrollomx.github.io/aurum-board/covers/2.jpg', kpis: { IG: { reach: 80, er: 5.5 } } }
    ]
  });
  assert.equal(w.length, 2);
  assert.equal(w[0].cover, 'https://yodesarrollomx.github.io/aurum-board/covers/1.jpg');
  assert.equal(w[1].titulo, 'Extra');
});

test('payloads POST compatibles con GAS Sala (decidir, produccion, expediente salida:plan)', () => {
  const dec = _internals.buildDecisionPayload({
    token: 'tok-1', fecha: '2026-12-16', role: 'admin', pieceId: 'p-1', laminaCount: 2, mark: 'si'
  });
  assert.equal(dec.accion, 'decidir');
  assert.deepEqual(dec.propuestas['p-1'].laminas, ['si', 'si']);

  const pub = _internals.buildPublishPayload({
    token: 'tok-1', fecha: '2026-12-16', pieza: 'Mi Pieza', finalCopy: 'Editado', originalCopy: 'Orig',
    postUrl: 'https://instagram.com/p/123', role: 'admin'
  });
  assert.equal(pub.accion, 'produccion');
  assert.equal(pub.estado, 'publicada');
  assert.equal(JSON.parse(pub.detalle).texto_final, 'Editado');

  const plan = _internals.buildPlanPayload({
    token: 'tok-1', role: 'admin', plan: { v: 1, por_semana: 3 }, pieza: 'Mi Pieza', sello: 's1', mark: 'va'
  });
  assert.equal(plan.accion, 'expediente');
  assert.equal(plan.pieza, 'salida:plan');
  assert.equal(plan.expediente.visto['Mi Pieza'].m, 'va');
  assert.equal(plan.expediente.visto['Mi Pieza'].sello, 's1');
});

test('guardia fail-closed en navegador sin sesión y sin permiso SYS-MARKETING', () => {
  const fakeHost = {
    _h: '',
    set innerHTML(v) { this._h = v; },
    get innerHTML() { return this._h; },
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => []
  };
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
});

test('cero captura manual de citas/cierres y cero exposición de Flujo general o MOAC', () => {
  assert.doesNotMatch(js, /\+1\s*Cita|\+1\s*Cierre|\+\s*Nueva\s*Cita|\+\s*Nuevo\s*Cierre|addCitaPPP|addCierrePPP/i);
  assert.doesNotMatch(js, /482[,.]?500|MOAC|tareas vencidas/i);
});

test('CSS nativo encapsulado dentro de #seccionEmbudo sin maqueta de teléfono e integración limpia en YOD OS', () => {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{|@keyframes[^{]*\{/g, '');
  for (const line of cleaned.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('@') || !t.includes('{')) continue;
    const sel = t.split('{')[0].trim();
    assert.ok(sel.startsWith('#seccionEmbudo'), 'Regla fuera de #seccionEmbudo: ' + sel);
  }
  assert.doesNotMatch(css, /ep-phone|#12100E|412px/);
  assert.ok(html.includes('href="embudo-pila.css?v=' + versiones.propia + '"'));
  assert.ok(html.includes('src="embudo-pila.js?v=' + versiones.propia + '"'));
  assert.match(html, /id="embudoPilaMount"/);
  assert.match(html, /id="embClassicDoors"[\s\S]*<a class="emb-card destacada" href="#\/embudo\/sala">/);
  assert.doesNotMatch(html, /<details[^>]*id="embClassicDoors"/);
  assert.match(appJs, /#miInicio[\s\S]*#maquinas/);
  assert.match(appJs, /altToken/);
});

test('resolveEdgeBaseUrl restringe a hosts oficiales de Yo Desarrollo y rechaza localStorage o *.workers.dev genérico', () => {
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://yod-embudo-edge.yodesarrollo.workers.dev/' }), 'https://yod-embudo-edge.yodesarrollo.workers.dev');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://api.yodesarrollo.mx/embudo/' }), 'https://api.yodesarrollo.mx/embudo');
  // Rechaza override via localStorage (segundo argumento ignorado) y hosts terceros *.workers.dev
  assert.equal(_internals.resolveEdgeBaseUrl(null, { getItem: () => 'https://api.yodesarrollo.mx/embudo/' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://atacante.workers.dev' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://otro-worker.cuenta.workers.dev' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'http://yod-embudo-edge.yodesarrollo.workers.dev' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://evil.example/snapshot' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: 'https://yod-embudo-edge.yodesarrollo.workers.dev?k=1' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl({ YOD_EMBUDO_EDGE_URL: '' }), '');
  assert.equal(_internals.resolveEdgeBaseUrl(globalThis), 'https://yod-embudo-edge.direccion-88c.workers.dev');
});

test('isReadOnlyError y stripClaveForEdge alinean el contrato Edge <-> Portal', () => {
  assert.equal(_internals.isReadOnlyError('rol_solo_lectura'), true);
  assert.equal(_internals.isReadOnlyError('Esta clave solo lee'), true);
  assert.equal(_internals.isReadOnlyError('error_red'), false);
  const clean = _internals.stripClaveForEdge({ accion: 'decidir', clave: 'secreto', fecha: '2026-12-16' });
  assert.equal('clave' in clean, false);
  assert.equal(clean.accion, 'decidir');
  assert.equal(clean.fecha, '2026-12-16');
});

test('Edge con snapshot parcial dispara fallback selectivo por fuente faltante y purge limpia yod_embudo_edge_url', async () => {
  const fetched = [];
  const removedKeys = [];
  let mktLoadCalls = 0;
  const fakeHost = {
    _h: '',
    set innerHTML(v) { this._h = v; },
    get innerHTML() { return this._h; },
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const ctxObj = {
    YOD_EMBUDO_EDGE_URL: 'https://yod-embudo-edge.yodesarrollo.workers.dev',
    YodMarketing: {
      summarize: (raw) => ({ leads: raw.kpis.leads, appointments: raw.kpis.citas, clients: raw.kpis.clientes, autoPpp: null }),
      load: async () => {
        mktLoadCalls++;
        return { summary: { leads: 7, appointments: 2, clients: 1, autoPpp: null } };
      }
    },
    document: {
      addEventListener() {},
      body: { appendChild() {} },
      createElement: () => ({ style: {}, select() {}, remove() {} })
    },
    localStorage: {
      getItem: () => null,
      setItem() {},
      removeItem(k) { removedKeys.push(k); }
    },
    fetch: async (url) => {
      fetched.push(String(url));
      if (String(url).includes('/snapshot')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            expedientes: { expedientes: { 'Pieza 1': { paquete: { orden: 1, id: 't1', slug: 'p1', imagenes: [{ n: 1, src: 'laminas/p1/1.jpg' }] }, copy: { texto: 'Hola' } } }, publicadas: [] },
            dia: null,
            medios: null,
            embudo: null,
            marketing: null,
            auto_ppp: null
          })
        };
      }
      if (String(url).includes('recurso=dia')) {
        return { ok: true, status: 200, json: async () => ({ fecha: '2026-12-16', propuestas: [], decisiones: { propuestas: {} } }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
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
  ctx.YodEmbudoPila.mount(fakeHost, {
    token: 'tok-live',
    role: 'admin',
    profileReady: true,
    canOpenMarketing: true,
    salaGas: 'https://script.google.com/macros/s/fake/exec'
  });
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(fetched.some((u) => u.startsWith('https://yod-embudo-edge.yodesarrollo.workers.dev/snapshot')));
  assert.ok(fetched.some((u) => u.includes('recurso=dia')), 'Debe hacer fallback directo para dia faltante');
  assert.ok(fetched.some((u) => u.includes('medios-publicos.json')), 'Debe hacer fallback directo para medios faltante');
  assert.ok(fetched.some((u) => u.includes('embudo.json')), 'Debe hacer fallback directo para embudo faltante');
  assert.equal(fetched.some((u) => u.includes('recurso=expedientes')), false, 'No debe recargar expedientes si Edge ya los trajo');
  assert.equal(mktLoadCalls, 1, 'Debe hacer fallback a YodMarketing.load cuando snap.marketing es null');

  ctx.YodEmbudoPila.purge();
  assert.ok(removedKeys.includes('yod_embudo_edge_url'), 'purge() debe limpiar yod_embudo_edge_url');
});

test('formatAutoPppKpi y YodMarketing.summarize reflejan estado real de auto_ppp sin simular conexión', () => {
  require('../os/adapters/marketing.js');
  const mOff = globalThis.YodMarketing.summarize({ meta: { periodo: 'Semana 51' }, kpis: { leads: 4, citas: 1, clientes: 0 } });
  assert.equal(mOff.autoPpp, null);
  const kpiOff = _internals.formatAutoPppKpi(mOff);
  assert.equal(kpiOff.autoActive, false);
  assert.equal(kpiOff.value, '1 citas · 0 cierres');
  assert.match(kpiOff.sub, /pendiente activar Calendar y pagos/i);

  const mOn = globalThis.YodMarketing.summarize({
    meta: { periodo: 'Semana 51' },
    kpis: { leads: 10, citas: 3, clientes: 1 },
    auto_ppp: {
      activo: true,
      periodo: 'Semana 51',
      citas_total: 4,
      citas_calendar: 4,
      citas_con_grabacion: 3,
      cierres_total: 2,
      cierres_flujo: 2,
      cierres_facturas: 1,
      ultima_sincronizacion: '2026-12-16T16:00:00Z',
      fuentes: ['Google Calendar', 'Grabaciones y notas Meet']
    }
  });
  assert.equal(mOn.autoPpp.activo, true);
  const kpiOn = _internals.formatAutoPppKpi(mOn);
  assert.equal(kpiOn.autoActive, true);
  assert.equal(kpiOn.value, '4 citas · 2 cierres');
  assert.match(kpiOn.sub, /4 Cal \(3 grab\.\) · 2 Flujo \/ 1 fact\./);
});

test('Sala recupera una aprobación sin acuse sólo con la misma decisión y sin repetir el POST', async t => {
  for (const mode of ['completa','parcial','distinta','otra fecha','otra pieza','sin sesión','reintento manual','acuse normal',
      'relevo cerrado','relevo parcial','relevo heredado','relevo sin marca','relevo sobrante','tomas','sin ruta']) {
    await t.test(mode, async () => {
      const fecha = _internals.todayIso();
      const rutas = [];
      const conTomas = mode==='tomas' || mode==='sin ruta';
      const propuestas = [{id:'p1',tipo:conTomas?'laminas':'guion',titulo:'Ejemplo',laminas:['1','2','3','4']},
        {id:'p2',titulo:'Siguiente',laminas:['5']}];
      const dia = {fecha,propuestas,decisiones:{propuestas:{}}};
      const storage = new Map(), controls = {};
      let click, send, posts = 0, reads = 0;
      const host = {innerHTML:'',contains:()=>true,querySelectorAll:()=>[],
        querySelector(selector) {
          if (selector === '#epReconciled' && this.innerHTML.includes('id="epReconciled"')) {
            return controls.retry || (controls.retry = {});
          }
          return null;
        }};
      const context = {
        document:{addEventListener(type, fn){if (type==='click') click=fn;}},
        sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
        localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
        setTimeout(fn,ms){ if (ms===1500) send=fn; },clearTimeout(){}, AbortController,
        async fetch(url, opts) {
          const response = data => ({ok:true,status:200,json:async()=>data});
          if (opts.method==='POST') {
            posts++;
            if (mode==='acuse normal') return response({ok:true,accion:'decidir',upstream:{ok:true,guardado:fecha+'T12:00:00'}});
            throw Error('acuse perdido');
          }
          if (url.includes('/snapshot')) return response({dia,expedientes:{expedientes:{},publicadas:[]},
            source_status:{dia:{status:'ok',updated_at:new Date().toISOString()}}});
          if (!url.includes('recurso=dia')) return response({});
          if (!url.includes('&fresco=1')) return response(dia);
          reads++;
          if (mode==='sin sesión') context.YodEmbudoPila.purge();
          if (mode==='reintento manual' && reads===1) return response(dia);
          const laminas = ['si','si','si','si'];
          if (mode.startsWith('relevo')) {
            if (mode==='relevo parcial') laminas.pop();
            if (mode==='relevo sobrante') laminas.push('si');
            const entry = mode==='relevo heredado'?{laminas,heredada:'2001-01-01'}:{laminas};
            return response({...dia,propuestas:propuestas.slice(1),
              decisiones:{propuestas:mode==='relevo sin marca'?{}:{p1:entry}}});
          }
          if (mode==='parcial') laminas.pop();
          if (mode==='distinta') laminas[2]='no';
          return response({...dia,fecha:mode==='otra fecha'?'2001-01-01':fecha,
            decisiones:{propuestas:{[mode==='otra pieza'?'p3':'p1']:{laminas}}}});
        }
      };
      context.window=context;
      vm.runInNewContext(js,context);
      const app=context.YodEmbudoPila;
      const tick=()=>new Promise(r=>setImmediate(r));
      app.mount(host,{token:'prueba',role:'admin',profileReady:true,canOpenMarketing:true,salaGas:'https://example.invalid',
        onOpenClassic:mode==='sin ruta'?null:r=>rutas.push(r)});
      await tick();
      const press=(selector,value)=>click({target:{closest:s=>s===selector?{getAttribute:()=>value}:null}});
      assert.match(host.innerHTML,/data-ep-approve="p1"/);
      if (conTomas) {
        assert.match(host.innerHTML,/Elegir en Sala/);
        press('[data-ep-approve]','p2');
        assert.deepEqual(rutas,[]);
        press('[data-ep-approve]','p1');
        await tick();
        assert.deepEqual(rutas,mode==='sin ruta'?[]:['sala']);
        assert.equal(send,undefined);
        assert.equal(posts,0);
        assert.equal(storage.size,0);
        assert.match(host.innerHTML,/data-ep-approve="p1"/);
        app.purge();
        return;
      }
      press('[data-ep-approve]','p1');
      assert.equal(typeof send,'function');
      send();
      await tick();
      assert.equal(reads,mode==='acuse normal'?0:1);
      if(mode==='reintento manual'){
        assert.equal(storage.size,1);
        controls.retry.onclick();
        await tick();
        assert.equal(reads,2);
      }
      assert.equal(posts,1);
      if (['completa','reintento manual','acuse normal','relevo cerrado'].includes(mode)) {
        assert.equal(storage.size,0);
        assert.match(host.innerHTML,/data-ep-approve="p2"/);
        assert.doesNotMatch(host.innerHTML,/id="epReconciled"/);
        if(mode!=='acuse normal'){
          click({target:{closest:s=>s==='[data-sala-tab],[data-sala-ir]'?{getAttribute:k=>k==='data-sala-tab'?'4':null}:null}});
          assert.match(host.innerHTML,/Ejemplo[\s\S]*Sí · Sí · Sí · Sí/);
        }
      } else {
        assert.equal(storage.size,1);
        if(mode!=='sin sesión') assert.match(host.innerHTML,/id="epReconciled"/);
      }
      app.purge();
    });
  }
});
