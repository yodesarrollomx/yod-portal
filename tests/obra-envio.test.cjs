'use strict';
/* CHG-OBRA-FIRMA-ENVIO-20261206 · obra.html: un envío, un avance.
   Perder la respuesta no prueba que el motor no guardó: cada captura lleva id_envio para que el motor
   ignore el repetido. La cola sin señal guarda la huella de la llave (nunca la llave), sólo manda con
   esa misma sesión y saca lo que el motor rechaza. Se corta por texto como tests/obra-cargador.test.cjs;
   ninguna petición real, hosts .invalid y llaves sintéticas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require.resolve('../obra.html'), 'utf8');
const guion = /<script>\n\(function\(\)\{\n"use strict";\n([\s\S]*?)\n\}\)\(\);\n<\/script>/.exec(html);
assert.ok(guion, 'obra.html: <script> en línea con su IIFE');
const SRC = guion[1];

function linea(prefijo) {
  const m = new RegExp('^' + prefijo.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&') + '.*$', 'm').exec(SRC);
  assert.ok(m, 'línea «' + prefijo + '» en obra.html');
  return m[0];
}
function corte(nombre) {
  const m = new RegExp('^(?:async )?function ' + nombre + '\\(|^const ' + nombre + '=', 'm').exec(SRC);
  assert.ok(m, nombre + ' existe en obra.html');
  const resto = SRC.slice(m.index), primera = resto.slice(0, resto.indexOf('\n'));
  if (/^const /.test(primera) || primera.endsWith('}')) return primera;
  const fin = /^}\s*$/m.exec(resto);
  assert.ok(fin, nombre + ' tiene cierre en columna 0');
  return resto.slice(0, fin.index + fin[0].length);
}

const TOK_A = 'sy-prueba-obra-envio-000000000000A';
const TOK_B = 'sy-prueba-obra-envio-000000000000B';
const GAS = 'https://motor.invalid/exec';

function mundo({ llave = TOK_A, respuestas = [] } = {}) {
  const nodos = {};
  const nodo = id => (nodos[id] = nodos[id] || { id, style: {}, hidden: false, textContent: '', className: '' });
  const almacen = new Map();
  const enviados = [];
  const caja = vm.createContext({
    console, JSON, Math, Date, Object, Promise, String, Number, setTimeout,
    localStorage: { getItem: k => (almacen.has(k) ? almacen.get(k) : null), setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k) },
    document: { getElementById: id => nodos[id] || null, createElement: () => nodo('nuevo'), body: { appendChild: n => { nodos[n.id] = n; } } },
    navigator: { onLine: true },
    crypto: { randomUUID: () => '11111111-2222-4333-8444-555555555555' },
    addEventListener() {},
    cargar: async () => {}, pintar: () => { if (nodos.capMsg) nodos.capMsg.textContent = ''; }
  });
  nodo('capMsg');
  vm.runInContext('const GAS=' + JSON.stringify(GAS) + ';\nlet K=' + JSON.stringify(llave) + ';\n' +
    ['razon', 'mandar', 'nuevoIdEnvio', 'huella'].map(corte).join('\n') + '\n' + linea('const LSCOLA=') + '\n' +
    ['colaLee', 'colaGuarda', 'pintarColaLocal', 'mandarOGuardar'].map(corte).join('\n') + '\n' + linea('let drenando=') + '\n' +
    corte('drenarCola') + '\nthis.api={mandarOGuardar,drenarCola,colaLee,colaGuarda,huella,nuevoIdEnvio,setK:v=>{K=v;}};', caja);
  const ErrorRed = vm.runInContext('TypeError', caja);
  caja.fetch = async (url, opt) => {
    const cuerpo = JSON.parse(opt.body);
    enviados.push(cuerpo);
    const r = respuestas.length ? respuestas.shift() : { ok: true, r: { id: 'AV-0001' } };
    if (r === 'red') throw new ErrorRed('Failed to fetch');
    return { json: async () => r };
  };
  return { api: caja.api, enviados, nodos, almacen };
}

test('sin señal: la cola guarda el cuerpo con su id_envio y la huella de la llave, no la llave', async () => {
  const m = mundo({ respuestas: ['red'] });
  const r = await m.api.mandarOGuardar({ accion: 'proponer', id_envio: m.api.nuevoIdEnvio(), detalle: [{ id_concepto: 'C1', cantidad_ejecutada: 2 }] });
  assert.equal(r.sinSenal, true);
  const crudo = m.almacen.get('yod_obra_cola_v1');
  assert.ok(!crudo.includes(TOK_A), 'la llave nunca se guarda en la cola');
  const q = JSON.parse(crudo);
  assert.equal(q.length, 1);
  assert.equal(q[0].cuerpo.id_envio, '11111111-2222-4333-8444-555555555555');
  assert.equal(q[0].dueno, m.api.huella(TOK_A));
});

test('al volver la señal se reenvía el MISMO id_envio, para que el motor pueda ignorar el repetido', async () => {
  const m = mundo({ respuestas: ['red', { ok: true, r: { id: 'AV-0002', repetido: true } }] });
  await m.api.mandarOGuardar({ accion: 'proponer', id_envio: 'envio-unico-0001' });
  await m.api.drenarCola();
  assert.equal(m.enviados.length, 2);
  assert.equal(m.enviados[0].id_envio, 'envio-unico-0001');
  assert.equal(m.enviados[1].id_envio, 'envio-unico-0001');
  assert.equal(m.api.colaLee().length, 0);
});

test('lo que el motor rechaza sale de la cola y se avisa una vez, después de repintar', async () => {
  const m = mundo({ respuestas: ['red', { ok: false, error: 'El concepto C9 se pasa del catálogo' }] });
  await m.api.mandarOGuardar({ accion: 'proponer', id_envio: 'envio-rechazado-01' });
  await m.api.drenarCola();
  assert.equal(m.api.colaLee().length, 0, 'un rechazo no se reintenta para siempre');
  assert.match(m.nodos.capMsg.textContent, /se pasa del catálogo/);
  assert.equal(m.nodos.capMsg.className, 'msg err');
  await m.api.drenarCola();
  assert.equal(m.enviados.length, 2, 'ya no se vuelve a mandar');
});

test('sin red otra vez: el avance sigue en la cola', async () => {
  const m = mundo({ respuestas: ['red', 'red'] });
  await m.api.mandarOGuardar({ accion: 'proponer', id_envio: 'envio-sin-red-0001' });
  await m.api.drenarCola();
  assert.equal(m.api.colaLee().length, 1);
});

test('el avance de otra persona en el mismo celular no sale con la sesión de quien está abierto', async () => {
  const m = mundo({ respuestas: ['red'] });
  await m.api.mandarOGuardar({ accion: 'proponer', id_envio: 'envio-de-a-000001' });
  m.api.setK(TOK_B);
  await m.api.drenarCola();
  assert.equal(m.enviados.length, 1, 'con la llave de B no se manda lo de A');
  assert.equal(m.api.colaLee().length, 1);
  m.api.setK(TOK_A);
  await m.api.drenarCola();
  assert.equal(m.enviados.length, 2);
  assert.equal(m.api.colaLee().length, 0);
});

test('la cola vieja (sin dueño) se sigue mandando como antes', async () => {
  const m = mundo();
  m.api.colaGuarda([{ cuerpo: { accion: 'proponer' }, ts: 1 }]);
  await m.api.drenarCola();
  assert.equal(m.enviados.length, 1);
  assert.equal(m.api.colaLee().length, 0);
});

test('la captura manda id_envio', () => {
  assert.match(SRC, /mandarOGuardar\(\{accion:"proponer",id_envio:nuevoIdEnvio\(\),/);
});
