'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {calendarioSala,normalizarCola,driveSala}=require('../os/embudo-pila.js')._internals;
const dia={fecha:'2026-12-17',pieza:'Corte A',gate:'pausa'};
const agenda={A:{titulo_actual:dia.pieza,calendario_publicaciones:{fecha:dia.fecha,hora:'19:30 America/Hermosillo',version_viva:'v7',publicacion:{instagram_reel:'https://www.instagram.com/reel/ejemplo/',historia_hora:'19:31',facebook:'pendiente'}}}};
test('Un turno coincidente conserva versión, horario local y pausa sin duplicarse',()=>{
  const r=calendarioSala(agenda,[dia,dia]);
  assert.equal(r.length,1);
  assert.deepEqual([r[0].version,r[0].hora,r[0].gate,r[0].revision],['v7','19:30','pausa','']);
  assert.deepEqual(r[0].destinos,['Enlace registrado','Hora registrada','Sin comprobante','Por conciliar']);
});
test('Las fechas divergentes se conservan con advertencia, las imposibles se omiten',()=>{
  const r=calendarioSala(agenda,[{...dia,fecha:'2026-12-18'},{...dia,fecha:'2026-02-30'}]);
  assert.equal(r.length,2);assert.match(r[0].revision,/Cotejar/);assert.equal(r[1].version,'');
});
test('Sólo se muestran archivos identificables de Drive y se descartan atributos privados de la liga',()=>{
  const archivo='https://drive.google.com/file/d/ejemplo_abc123/view';
  assert.equal(driveSala(archivo+'?usp=drive_link'),archivo);
  assert.equal(driveSala(archivo.replace('/view','/preview')),archivo);
  for (const x of ['javascript:void(0)',archivo.replace('.com/','.com.invalid/'),archivo.replace('https://','https://x@'),'https://drive.google.com/open?id=456'])assert.equal(driveSala(x),'');
});
test('Distingue una cola vacía de un error y orienta la revisión por pieza',()=>{
  assert.throws(()=>normalizarCola(null),/sin_cola/);
  assert.deepEqual(normalizarCola([]),[]);
  const filas=normalizarCola([{id:'1',pieza:'A',etapa:'voz',estado:'fallo',interno:'omitido'},{id:'2',pieza:'A',etapa:'corte',estado:'fallo'},{id:'3',pieza:'B',etapa:'voz',estado:'fallo'}]);
  assert.match(filas[0].nota,/Cotejar/);assert.equal(filas[1].nota,'Revisar el corte primero');
  assert.equal(filas[2].nota,'');assert.ok(!('interno' in filas[0]));
});
