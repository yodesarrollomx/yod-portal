/* Indicadores de Sala. Sólo señales de lectura, nunca tokens ni datos de expedientes. */
(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.YodEmbudoEstado = factory(root);
})(typeof window !== 'undefined' ? window : null, function (win) {
  'use strict';
  const minuto = 60000, zona = 'America/Hermosillo';
  const nombres = {dia:'Mesa del día', expedientes:'Expedientes', medios:'Medios', embudo:'Métricas', marketing:'CRM'};
  const etiquetas = {verde:'Comprobado', ambar:'Revisar', gris:'Sin verificar', rojo:'Fallo'};
  const grupos = [['Mesa','dia'],['Salida','expedientes','medios'],['Embudo','embudo','marketing'],['Motores','productor','ejecutor']];
  const diaHmo = new Intl.DateTimeFormat('sv-SE', {timeZone:zona,year:'numeric',month:'2-digit',day:'2-digit'});
  const horaHmo = new Intl.DateTimeFormat('es-MX', {timeZone:zona,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function instante(valor) {
    if (typeof valor !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(valor)) return NaN;
    const t = Date.parse(valor);
    const dia = new Date(valor.slice(0,10)+'T00:00Z');
    return Number.isFinite(t) && Number.isFinite(+dia) && dia.toISOString().slice(0,10)===valor.slice(0,10) ? t : NaN;
  }
  function hora(valor) {
    const t = instante(valor);
    return Number.isFinite(t) ? horaHmo.format(t) : 'Hora sin confirmar';
  }
  function senal(clave, nombre, color, motivo, fecha) {
    return {clave, nombre, color, motivo, hora:hora(fecha)};
  }
  function fuente(k, datos, ahora) {
    const f = (datos.fuentes || {})[k] || {};
    const s = (color, motivo, fecha) => senal(k,nombres[k],color,motivo,fecha);
    if (!['edge','direct'].includes(datos.modo) || !['ok','error','stale'].includes(f.status))
      return s('gris','Sin lectura confirmada. Comprueba tu acceso.');
    const intento = instante(f.checked_at), lectura = instante(f.updated_at);
    if (!(intento<=ahora)) return s('gris','Falta una hora válida de comprobación.');
    if (ahora-intento>15*minuto) return s('ambar','La comprobación venció. Actualiza la lectura.',f.checked_at);
    if (f.status==='error') return s('rojo','Falló la consulta. Actualiza antes de decidir.',f.checked_at);
    if (f.status==='stale') return s('ambar','Fuente desactualizada. Comprueba el dato original.',f.updated_at);
    if (!(lectura<=intento)) return s('gris','Hora de origen sin validar. Vuelve a consultar.');
    if (ahora-lectura>15*minuto) return s('ambar','Última lectura hace más de 15 minutos. Actualiza.',f.updated_at);
    if (k==='dia' && datos.fecha!==diaHmo.format(ahora)) return s('ambar','La Mesa no corresponde a hoy. Actualiza antes de votar.',f.updated_at);
    if (k==='embudo') {
      // El archivo editorial histórico guarda fecha local, sin zona. Sólo basta para detectar antigüedad.
      if(typeof datos.generado==='string' && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(datos.generado)){
        const local=datos.generado.replace(' ','T')+'-07:00';
        if(ahora-instante(local)>48*60*minuto)
          return s('ambar','Corte histórico. Revisa Métricas antes de comparar.',local);
      }
      const corte=instante(datos.generado);
      if (!(corte<=ahora)) return s('gris','La fuente respondió. Falta confirmar la fecha del corte.',f.updated_at);
      if (ahora-corte>48*60*minuto) return s('ambar','El corte supera 48 horas. Revisa Métricas.',datos.generado);
      return s('verde','Corte editorial vigente. Lectura del '+hora(f.updated_at)+'.',datos.generado);
    }
    return s('verde', k==='marketing'?'Lectura del tablero comercial. No acredita citas ni cobros.':'Lectura reciente.',f.updated_at);
  }
  function motor(k, informe, salud, ahora) {
    const s=(color,motivo,t)=>senal(k,k==='productor'?'Productor':'Ejecutor',color,motivo,t);
    if (!salud || !salud.validReport(informe)) return s('gris','Falta un informe válido de YOD. Actualiza el estado.');
    const tarea=informe.checks.find(r=>r.id==='rutina:'+k && r.components.includes('SVC-SALA-'+k.toUpperCase()));
    const horario=informe.source==='render' && informe.checks.find(r=>r.id==='horario:'+k &&
      r.components.includes('SYS-SALA') && r.components.includes('EXT-ACTIONS'));
    const c=tarea||horario;
    if (!c) return s('gris','El monitor no acreditó esta rutina.');
    const color=salud.color(c,informe,ahora,true);
    if (!(instante(informe.generado_en)<=ahora && instante(c.revisado_en)<=ahora && Number.isFinite(instante(c.vence_en))))
      return s('gris','Faltan fechas válidas del monitor.');
    if (color==='rojo') return s('rojo','La última ejecución falló. Revisa la rutina antes de repetir.',c.revisado_en);
    if (color==='corriendo') return s('ambar','En curso. Espera el resultado.',c.revisado_en);
    if (color==='atrasado') return s('ambar','Prueba vencida. Consulta el monitor de Sala.',c.revisado_en);
    if(!tarea && color!=='verde'){
      const enlace=informe.checks.find(r=>r.id==='conexion-horarios');
      if(enlace && salud.color(enlace,informe,ahora,true)!=='verde')
        return s('ambar','Sin confirmación de GitHub. Revisa la conexión de horarios en Estado de los sistemas.',c.revisado_en);
    }
    const fin=instante(c.ultima_ejecucion);
    if (color==='ambar' && ahora-fin>(k==='productor'?3:6)*60*minuto)
      return s('ambar','Última ejecución fuera de plazo. Revisa la rutina.',c.ultima_ejecucion);
    if (color!=='verde' || !(fin<=ahora)) return s('gris','Última ejecución sin confirmar.',c.revisado_en);
    if (ahora-fin>(k==='productor'?3:6)*60*minuto) return s('ambar','La última ejecución superó su plazo.',c.ultima_ejecucion);
    return s('verde','Última ejecución completada.',c.ultima_ejecucion);
  }
  function resumen(filas) {
    return ['rojo','ambar','gris','verde'].find(c=>filas.some(f=>f.color===c)) || 'gris';
  }
  function evaluar(datos, informe, salud, ahora, sinRed, fallo) {
    const filas=Object.keys(nombres).map(k=>fuente(k,datos||{},ahora));
    if (fallo) filas.forEach(r=>{r.color='rojo';r.motivo='No se pudo consultar Sala. Verifica tu sesión y actualiza.';});
    filas.push(motor('productor',informe,salud,ahora),motor('ejecutor',informe,salud,ahora));
    if (sinRed) filas.forEach(r=>{r.color='gris';r.motivo='Sin red. Comprueba la conexión de este dispositivo.';});
    const luces=grupos.map(([nombre,...ids])=>({nombre,color:resumen(filas.filter(r=>ids.includes(r.clave)))}));
    return {filas,luces,color:sinRed?'rojo':resumen(luces)};
  }
  if (!win) return {evaluar,fuente,motor,instante,resumen};

  const doc=win.document;
  const css=`
#ye-estado{position:fixed;bottom:calc(10px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);z-index:95;width:max-content;max-width:calc(100vw - 150px);color:#29251e;font:500 13px/1.38 'Instrument Sans',system-ui,sans-serif}
#ye-estado *{box-sizing:border-box}
#ye-estado [hidden]{display:none!important}
#ye-estado button{color:inherit;background:#fffdf8;border:1px solid #d9d0bf;border-radius:22px;padding:9px 13px;min-height:40px;cursor:pointer;font:inherit;font-weight:600}
#ye-estado button:focus-visible{outline:3px solid #9a7136;outline-offset:2px}
#ye-estado .ye-barra{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;box-shadow:0 3px 20px #2d251827;min-height:44px;font-size:12px}
#ye-estado .ye-grupo,#ye-estado .ye-rotulo{display:flex;align-items:center;gap:6px;white-space:nowrap}
#ye-estado .ye-rotulo{border-left:1px solid #ddd4c6;padding-left:12px}
#ye-estado .ye-barra[aria-expanded=true] .ye-flecha{transform:rotate(180deg)}
#ye-estado [data-luz]{--ye:#797772}
#ye-estado [data-luz=verde]{--ye:#237442}
#ye-estado [data-luz=rojo]{--ye:#b03727}
#ye-estado [data-luz=ambar]{--ye:#996109}
#ye-estado .ye-grupo:before,#ye-estado .ye-estado:before{content:'';display:inline-block;height:8px;width:8px;border-radius:50%;background:var(--ye);box-shadow:0 0 0 2px color-mix(in srgb,var(--ye) 13%,transparent)}
#ye-estado .ye-barra[data-luz=rojo]{border-color:#c97261;background:#fff5f1}
#ye-estado .ye-barra[data-luz=rojo] .ye-rotulo{color:#a53223}
#ye-estado .ye-panel{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);width:min(440px,calc(100vw - 24px));max-height:70vh;max-height:min(70dvh,620px);overflow:auto;overscroll-behavior:contain;border:1px solid #d9d0bf;background:#fffdf8;box-shadow:0 15px 50px #1d18182b;padding:16px;border-radius:17px}
#ye-estado .ye-panel header,#ye-estado .ye-cab{display:flex;align-items:center;gap:7px;justify-content:space-between;background:transparent;color:inherit;padding:0;position:static}
#ye-estado .ye-panel header strong{font:400 26px/1.1 'Instrument Serif',Georgia,serif}
#ye-estado .ye-panel p{margin:5px 0 9px;color:#62594d;font-size:12px;line-height:1.4}
#ye-estado .ye-fila{padding:9px 0;border-top:1px solid #e7dfd1}
#ye-estado .ye-fila p{margin:3px 0 0}
#ye-estado .ye-estado{display:flex;gap:6px;align-items:center;font-size:12px;font-weight:600}
#ye-estado .ye-cab b{margin-right:auto}
#ye-estado .ye-hora{font-size:11px;color:#675f52}
#ye-estado .ye-aviso{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);width:max-content;max-width:100%;background:#28231e;color:white;padding:7px 12px;border-radius:12px;text-align:center;pointer-events:none}
#ye-estado .ye-aviso:empty{padding:0}
#ye-estado .ye-panel:not([hidden])~.ye-aviso{width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
body.ye-activo #seccionEmbudo:after{content:'';display:block;height:calc(78px + env(safe-area-inset-bottom,0px));grid-column:1/-1}
body.ye-activo #seccionEmbudo .ep-toast{bottom:calc(70px + env(safe-area-inset-bottom,0px))}
body:has(#embudoMask.open) #ye-estado,body:has(#seccionEmbudo .ep-zoom:not([hidden])) #ye-estado{display:none}
@media(max-width:700px){
 #ye-estado{max-width:none;left:10px;right:76px;transform:none;width:auto}
 #ye-estado .ye-barra{font-size:11px;gap:4px;padding:7px 11px}
 #ye-estado .ye-grupo{gap:4px}
 #ye-estado .ye-grupo:before{width:7px;height:7px}
 #ye-estado .ye-panel{left:0;transform:none}
 #ye-estado .ye-rotulo{padding-left:7px;gap:3px}
 #ye-estado .ye-grupo{font-size:11px}
}
@media(max-width:475px) and (min-width:431px){#ye-estado .ye-barra{font-size:11px;padding:6px 9px}#ye-estado .ye-grupo{gap:3px;font-size:10.5px}}
@media(max-width:430px){#ye-estado .ye-grupo .ye-txt{display:none}#ye-estado .ye-barra{font-size:12px;gap:8px;padding:8px 13px}#ye-estado .ye-grupo:before{height:10px;width:10px}#ye-estado .ye-rotulo{flex:1;justify-content:space-between;padding-left:10px}}
`;
  let host,style,toggle,panel,lista,refrescar,leyenda,aviso,opciones;
  let datosActuales=null,informe=null,falloLectura=false,sinRed=false,previo=null;
  let solicitud=null,limite,temporizador,mensaje,ultimaConsulta=0,primera=true;
  function nodo(tag,clase,texto) {
    const n=doc.createElement(tag);n.className=clase;
    if (texto) n.textContent=texto;
    if (tag==='button') n.type='button';
    return n;
  }
  function avisar(texto) {
    clearTimeout(mensaje);aviso.textContent=texto;
    mensaje=setTimeout(()=>{if(aviso) aviso.textContent='';},6500);
  }
  function pintar() {
    if (!host) return;
    const estado=evaluar(datosActuales,informe,win.YodSalud,Date.now(),sinRed,falloLectura);
    const fallos=estado.filas.filter(f=>f.color==='rojo').map(f=>f.nombre);
    const revisar=estado.filas.filter(f=>f.color!=='verde').length;
    const resumenBreve=sinRed?'Sin red':falloLectura?'Sin lectura':fallos.length?fallos.length+' con fallo':
      primera&&!datosActuales?'Consultando':revisar?revisar+' por revisar':'En línea';
    const titulo='Estado de Sala · '+resumenBreve+'. '+estado.luces.map(l=>l.nombre+' '+etiquetas[l.color]).join(', ');
    toggle.setAttribute('aria-label',titulo);toggle.title=titulo;toggle.dataset.luz=estado.color;
    const elementos=estado.luces.map(l=>{
      const g=nodo('span','ye-grupo');g.dataset.luz=l.color;
      g.title=l.nombre+' · '+etiquetas[l.color];
      g.append(nodo('span','ye-txt',l.nombre));return g;
    });
    const estadoCorto=nodo('span','ye-rotulo',resumenBreve);
    estadoCorto.append(nodo('span','ye-flecha','⌃'));
    toggle.replaceChildren(...elementos,estadoCorto);
    leyenda.textContent=(sinRed?'Sin red':falloLectura?'Lectura pendiente':datosActuales?.modo==='edge'?'Lectura vía Edge':datosActuales?.modo==='direct'?'Lectura directa':'Sin lectura confirmada')+
      ' · Hora de Hermosillo. Las luces indican lecturas y ejecuciones, no entregas en redes.';
    const filas=estado.filas.map(f=>{
      const fila=nodo('div','ye-fila'),cab=nodo('div','ye-cab');
      const estadoFila=nodo('span','ye-estado',etiquetas[f.color]);estadoFila.dataset.luz=f.color;
      cab.append(nodo('b','',f.nombre),estadoFila,nodo('span','ye-hora',f.hora));
      fila.append(cab,nodo('p','',f.motivo));return fila;
    });
    lista.replaceChildren(...filas);
    const colores=estado.filas.map(f=>f.color);
    const anterior=previo;previo={sinRed,falloLectura,fallos,color:estado.color,colores};
    const vencidos=estado.filas.filter((f,i)=>anterior?.colores[i]==='verde'&&f.color==='ambar');
    if (sinRed && !anterior?.sinRed) avisar('Sin conexión. Revisa tu red antes de guardar.');
    else if (anterior?.sinRed && !sinRed) avisar('Volvió la red. Actualiza para comprobar los datos.');
    else if (falloLectura && !anterior?.falloLectura) avisar('Falló la lectura de Sala. Comprueba el acceso.');
    else if (fallos.some(f=>!anterior?.fallos.includes(f))) avisar('Revisa '+fallos.join(', ')+'.');
    else if (anterior?.color!=='verde' && estado.color==='verde') avisar('Todas las comprobaciones están vigentes.');
    else if (anterior && estado.filas.some(f=>anterior.fallos.includes(f.nombre)&&f.color==='verde')) avisar('Se recuperó una lectura. Consulta el detalle.');
    else if (vencidos.length) avisar('Por revisar · '+vencidos.map(f=>f.nombre).join(', '));
    else if (anterior?.color==='verde'&&estado.color!=='verde') avisar('Hay comprobaciones por revisar.');
  }
  function cancelar() {
    clearTimeout(limite);
    if(solicitud) solicitud.abort();
    solicitud=null;
  }
  async function consultar() {
    const salud=win.YodSalud;
    if(!host||sinRed||doc.hidden||solicitud||!salud||!win.fetch||!win.AbortController) return;
    const control=solicitud=new win.AbortController();
    ultimaConsulta=Date.now();
    limite=setTimeout(()=>control.abort(),12000);
    async function leer(url) {
      const r=await win.fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:control.signal});
      if (r.status!==200) return null;
      return r.json();
    }
    try {
      const intentos=await Promise.allSettled([leer(salud.reportUrl),leer(salud.cloudUrl)]);
      if (solicitud!==control) return;
      informe=salud.chooseReport(intentos.filter(x=>x.status==='fulfilled').map(x=>x.value),Date.now());
    } catch(e) {
      if(solicitud===control) informe=null;
    } finally {
      if(solicitud===control){solicitud=null;clearTimeout(limite);pintar();}
    }
  }
  function cambiarRed() {
    if(!host) return;
    sinRed=win.navigator.onLine===false;
    cancelar();informe=null;datosActuales=null;primera=false;falloLectura=false;pintar();
    if(!sinRed) consultar();
  }
  function reanudar() {
    clearInterval(temporizador);
    if(doc.hidden){cancelar();return;}
    pintar();
    temporizador=setInterval(()=>{
      if (doc.hidden) return;
      pintar();
      if(Date.now()-ultimaConsulta>=5*minuto) consultar();
    },60000);
    if(Date.now()-ultimaConsulta>=5*minuto) consultar();
  }
  function abrir(si) {
    panel.hidden=!si;toggle.setAttribute('aria-expanded',String(si));
    if(si) refrescar.focus(); else toggle.focus({preventScroll:true});
  }
  function tecla(e) {
    if (e.key==='Escape'&&!panel.hidden) {e.stopPropagation();abrir(false);}
  }
  function fuera(e) {if(host && !host.contains(e.target)) {panel.hidden=true;toggle.setAttribute('aria-expanded','false');}}
  function montar(opts) {
    opciones=opts||{};
    if(host) return;
    sinRed=win.navigator.onLine===false;
    style=nodo('style','',css);doc.head.append(style);
    host=nodo('div','');host.id='ye-estado';
    toggle=nodo('button','ye-barra');
    toggle.setAttribute('aria-controls','ye-panel');toggle.setAttribute('aria-expanded','false');
    panel=nodo('section','ye-panel');panel.id='ye-panel';panel.hidden=true;panel.setAttribute('aria-label','Estado de Sala');
    const head=nodo('header','');
    refrescar=nodo('button','','Actualizar');
    head.append(nodo('strong','','Estado de Sala'),refrescar);
    leyenda=nodo('p','');lista=nodo('div','');
    aviso=nodo('div','ye-aviso');aviso.setAttribute('role','status');aviso.setAttribute('aria-atomic','true');
    const guia=nodo('a','','Guía de uso de la Sala ↗');
    guia.href='https://github.com/yodesarrollomx/yod-portal/blob/main/docs/Guia_Sala_YOD_OS.md';
    guia.target='_blank';guia.rel='noopener noreferrer';
    panel.append(head,leyenda,lista,guia);host.append(toggle,panel,aviso);doc.body.append(host);
    doc.body.classList.add('ye-activo');
    toggle.onclick=()=>abrir(panel.hidden);
    refrescar.onclick=async function() {
      if (this.disabled) return;
      if (win.navigator.onLine===false) {avisar('Comprueba la red antes de actualizar.');return;}
      this.disabled=true;this.textContent='Revisando…';
      try {
        await Promise.all([consultar(),Promise.resolve().then(()=>this===refrescar&&opciones.actualizar?.())]);
      } catch(e) {if (this===refrescar) fallo();}
      finally {if (this===refrescar){this.disabled=false;this.textContent='Actualizar';}}
    };
    doc.addEventListener('keydown',tecla,true);doc.addEventListener('pointerdown',fuera);
    doc.addEventListener('visibilitychange',reanudar);
    win.addEventListener('offline',cambiarRed);win.addEventListener('online',cambiarRed);
    reanudar();
  }
  function datos(d) {
    if (!d) return;
    const fuentes={};
    Object.keys(nombres).forEach(k=>{
      const f=d.fuentes?.[k];
      if(f) fuentes[k]={status:f.status,updated_at:f.updated_at,checked_at:f.checked_at};
    });
    datosActuales={fuentes,modo:d.modo,fecha:d.fecha,generado:d.generado};
    primera=false;falloLectura=false;pintar();
  }
  function fallo() {falloLectura=true;primera=false;datosActuales=null;pintar();}
  function detener() {
    cancelar();clearInterval(temporizador);clearTimeout(mensaje);
    doc.removeEventListener('keydown',tecla,true);doc.removeEventListener('pointerdown',fuera);
    doc.removeEventListener('visibilitychange',reanudar);
    win.removeEventListener('offline',cambiarRed);win.removeEventListener('online',cambiarRed);
    if (host) host.remove();if(style) style.remove();
    doc.body?.classList.remove('ye-activo');
    host=style=toggle=panel=lista=refrescar=leyenda=aviso=opciones=null;
    previo=informe=datosActuales=null;falloLectura=false;primera=true;ultimaConsulta=0;
  }
  return {montar,datos,fallo,detener};
});
