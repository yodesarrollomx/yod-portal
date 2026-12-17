'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const salud = require('../os/yod-salud.js');
const {evaluar,fuente,motor,instante} = require('../os/embudo-estado.js');

const minuto = 60000;
const ahora = Date.parse('2026-12-18T06:56:00Z'); // 23:56 HMO del 17
const hace = m => new Date(ahora-m*minuto).toISOString();
function datos() {
  return {modo:'edge',fecha:'2026-12-17',generado:hace(130),fuentes:Object.fromEntries(
    ['dia','expedientes','medios','embudo','marketing'].map(k=>[k,{status:'ok',updated_at:hace(4),checked_at:hace(2)}])
  )};
}
function informe() {
  return {schema:1,source:'github',run_id:'123',generado_en:hace(5),code_sha:'a'.repeat(40),
    checks:['productor','ejecutor'].map(k=>({id:'rutina:'+k,nombre:k,components:['SVC-SALA-'+k.toUpperCase()],
      detalle:'Estado de prueba',estado:'ok',revisado_en:hace(5),vence_en:hace(-40),ultima_ejecucion:hace(50)}))};
}
test('Sólo siete comprobaciones vigentes dan el conjunto verde',()=>{
  const s=evaluar(datos(),informe(),salud,ahora);
  assert.equal(s.color,'verde');assert.equal(s.filas.length,7);
  assert.deepEqual(s.luces.map(x=>x.nombre),['Mesa','Salida','Embudo','Motores']);
  assert.equal(evaluar({},null,null,ahora).color,'gris');
});
test('Un informe o una fuente ausentes impiden el verde incluso si hay caché',()=>{
  const d=datos();
  assert.equal(evaluar(d,null,salud,ahora).color,'gris');
  delete d.fuentes.expedientes;
  assert.equal(evaluar(d,informe(),salud,ahora).luces[1].color,'gris');
  d.fuentes.marketing.status='unconfigured';
  assert.equal(fuente('marketing',d,ahora).color,'gris');
  d.modo='cache';assert.equal(fuente('dia',d,ahora).color,'gris');
});
test('Un fallo aislado identifica el grupo correcto y expira',()=>{
  const d=datos();d.fuentes.medios.status='error';
  const s=evaluar(d,informe(),salud,ahora);
  assert.equal(s.color,'rojo');
  assert.deepEqual(s.luces.map(l=>l.color),['verde','rojo','verde','verde']);
  assert.equal(fuente('medios',d,ahora+14*minuto).color,'ambar');
});
test('El día cambia a medianoche de Hermosillo incluso con lectura reciente',()=>{
  assert.equal(fuente('dia',datos(),ahora+3*minuto).color,'verde');
  assert.equal(fuente('dia',datos(),ahora+4*minuto).color,'ambar');
});
test('Directo requiere hora de fuente y de comprobación. Las fechas futuras e imposibles se rechazan',()=>{
  const d=datos();d.modo='direct';
  const f=d.fuentes.expedientes;
  assert.equal(fuente('expedientes',d,ahora).color,'verde');
  for(const v of [null,0,'ayer',undefined,hace(-1),'2026-02-30T15:30:00Z']) {
    f.checked_at=v;
    assert.equal(fuente('expedientes',d,ahora).color,'gris');
  }
  f.checked_at=hace(1);f.updated_at=hace(16);
  assert.equal(fuente('expedientes',d,ahora).color,'ambar');
  assert.ok(Number.isNaN(instante('2026-01-02')));
});
test('La fecha editorial importa aun cuando Edge pudo leer el archivo',()=>{
  const d=datos();d.generado=hace(48*60+1);
  assert.equal(fuente('embudo',d,ahora).color,'ambar');
  delete d.generado;
  assert.equal(fuente('embudo',d,ahora).color,'gris');
});
test('El monitor exige contrato, vigencia y ejecución propia para cada rutina',()=>{
  const r=informe();
  r.checks[1].estado='fallo';assert.equal(motor('ejecutor',r,salud,ahora).color,'rojo');
  r.checks[1].estado='ejecutando';assert.equal(motor('ejecutor',r,salud,ahora).color,'ambar');
  r.checks[0].ultima_ejecucion=hace(181);assert.equal(motor('productor',r,salud,ahora).color,'ambar');
  r.checks[0].components=[];assert.equal(motor('productor',r,salud,ahora).color,'gris');
  r.generado_en=hace(46);assert.equal(motor('ejecutor',r,salud,ahora).color,'ambar');
  r.code_sha='sin-validar';assert.equal(motor('ejecutor',r,salud,ahora).color,'gris');
});
test('Perder la red invalida todas las luces sin afirmar que se cayeron los servidores',()=>{
  const e=evaluar(datos(),informe(),salud,ahora,true);
  assert.equal(e.color,'rojo');assert.ok(e.luces.every(x=>x.color==='gris'));
  const caida=evaluar(datos(),informe(),salud,ahora,false,true);
  assert.equal(caida.color,'rojo');assert.equal(caida.luces[3].color,'verde');
});
test('El corte histórico local queda en ámbar y una fecha reciente sin zona no da verde',()=>{
  const d=datos();d.generado='2026-09-15 08:35';
  assert.equal(fuente('embudo',d,ahora).color,'ambar');
  d.generado='2026-12-17 08:35';
  assert.equal(fuente('embudo',d,ahora).color,'gris');
});
test('Vigilante de Render distingue un horario de una ejecución real',()=>{
  const r=informe();r.source='render';r.cycle_id='h-00000000-0000-0000-0000-000000000000';
  const c=r.checks[0];c.id='horario:productor';c.components=['SYS-SALA','EXT-ACTIONS'];
  const evaluar=()=>motor('productor',r,salud,ahora);
  assert.equal(evaluar().color,'verde');
  c.ultima_ejecucion=null;assert.equal(evaluar().color,'gris');
  c.estado='sin_confirmar';r.checks.push({...c,id:'conexion-horarios'});
  assert.equal(evaluar().color,'ambar');assert.match(evaluar().motivo,/conexión/);
  c.estado='fallo';assert.equal(evaluar().color,'rojo');
  c.estado='ejecutando';assert.equal(evaluar().color,'ambar');
  c.components=['EXT-ACTIONS'];assert.equal(evaluar().color,'gris');
});
