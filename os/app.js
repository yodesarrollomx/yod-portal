(function(){
  'use strict';

  /* NAVIGATION-BEGIN */
  // Generado desde os/catalogo.js: presentación común; no concede accesos.
  var NAV_ORDER = ["SYS-DESPACHO","SYS-POTENCIALES","SYS-MERCADO","SYS-PPP2","SYS-TRACK","SYS-MIRAMAR","SYS-TAREAS","SYS-FLUJO","SYS-INTERIORES","SYS-INVERSION","SYS-MARKETING","SYS-OBRA","SYS-CONTROL"];
  var NAV_HIDDEN = ["SYS-MERCADO","SYS-PPP2"];
  var NAV_PARENT = {"SYS-MIRAMAR":"SYS-TRACK"};
  function orderedModules(rows) {
    var seen = Object.create(null);
    return (Array.isArray(rows) ? rows : []).filter(function (row) {
      if (!row || !row.system_id || NAV_HIDDEN.indexOf(row.system_id) >= 0 || seen[row.system_id]) return false;
      seen[row.system_id] = true; return true;
    }).sort(function (a, b) {
      var ai = NAV_ORDER.indexOf(a.system_id), bi = NAV_ORDER.indexOf(b.system_id);
      if (ai < 0) ai = NAV_ORDER.length; if (bi < 0) bi = NAV_ORDER.length;
      return ai - bi || String(a.system_id).localeCompare(String(b.system_id));
    });
  }
  function sidebarModules(rows, available) {
    var sorted = orderedModules(rows);
    var ids = sorted.filter(function (row) { return !available || available(row); }).map(function (row) { return row.system_id; });
    return sorted.filter(function (row) { return !NAV_PARENT[row.system_id] || ids.indexOf(NAV_PARENT[row.system_id]) < 0; });
  }
  /* NAVIGATION-END */

  var CATALOG_ENDPOINT='https://script.google.com/macros/s/AKfycby5LKYKRwl0EsNgppOIeD_ArST8vSXRgNO4ns8XZbFW4yjfglzu4io_vhabB8h-J792Tw/exec?action=read&resource=Portal';
  // Fase 1: el cargador recibe sólo la BASE (él arma ?action=read&resource=Portal&k=…); el camino legacy
  // sigue usando CATALOG_ENDPOINT tal cual. Una sola copia del id: la de arriba.
  var CATALOG_BASE=CATALOG_ENDPOINT.split('?')[0];
  /* El portal validaba la sesión SIEMPRE contra el portero del dominio
     aurumarquitectos.com (hoy suspendido): aunque el gate ya te dejara pasar, el
     portal se quedaba en "Verificando Acceso…" para siempre. Después usó un relevo
     original → respaldo; desde O6 (T-203) el respaldo ya no se consulta (ver
     canjearConRelevo_) y la cabina habla SOLO con el ORIGINAL. */
  var PORTERO_ORIGINAL=(window.YOD_PORTERO||{}).original;   // única copia: os/yod-acceso.js
  /* El ORIGINAL siempre. Antes el relevo se pegaba en localStorage y, al reactivarse
     Google, el navegador seguía en el respaldo (que no conoce correos ni login de
     Google); esa llave sobrante se limpia aquí. */
  try{localStorage.removeItem('pyod_portero');}catch(e){}
  function conLimite_(p,ms,cancelar){
    var timer;
    return Promise.race([p,new Promise(function(_,rj){timer=setTimeout(function(){
      // Fijar timeout antes de abortar: AbortError no debe ocultar el diagnóstico.
      rj(new Error('timeout'));if(cancelar)cancelar();
    },ms||LIMITE_MS);})]).finally(function(){clearTimeout(timer);});
  }
  // El Portero (Apps Script) hoy tarda entre 3 y 25 s: esperar 12 s lo daba por muerto
  // y el OS se ponía «Sin conexión» con el backend vivo. 25 s + reintento en fondo.
  var LIMITE_MS=25000, LIMITE_FRIO_MS=75000, REINTENTO_MS=15000, REINTENTOS_MAX=3;
  async function canjearConRelevo_(token,opts){
    if(typeof cargadorActivo_==='function'&&cargadorActivo_())return canjearConCargador_(token,opts);
    // Sólo metadatos permitidos: nunca URL, token, cuerpo ni mensajes de terceros.
    var diagnostico=[];
    async function intenta(base,origen){
      var inicio=Date.now(),fase='cabeceras',status=0,codigo='red';
      try{
        var controller=new AbortController();
        // El mismo plazo cubre cabeceras y cuerpo; no se reinicia al recibir headers.
        return await conLimite_((async function(){
          var r=await fetch(base+'?recurso=canje&t='+encodeURIComponent(token),{cache:'no-store',credentials:'omit',signal:controller.signal});
          if(controller.signal.aborted)throw new Error('timeout');
          status=Number(r.status)||0;
          if(r.status===401||r.status===403){codigo='http';return {ok:false,error:'HTTP '+r.status};}
          if(r.ok===false){codigo='http';return {ok:false,error:'http'};}
          fase='cuerpo';var raw=await r.text();
          if(controller.signal.aborted)throw new Error('timeout');
          fase='formato';
          var data;try{data=JSON.parse(raw);}catch(_e){codigo='formato';return {ok:false,error:'formato'};}
          if(!data||typeof data!=='object'){codigo='formato';return {ok:false,error:'formato'};}
          codigo=data.ok?'ok':'rechazo';return data;
        })(),undefined,function(){controller.abort();});
      }catch(e){codigo=e&&e.message==='timeout'?'timeout':'red';return {ok:false,error:codigo};}
      finally{diagnostico.push({origen:origen,fase:fase,codigo:codigo,http:status,duracion_ms:Math.max(0,Date.now()-inicio)});}
    }
    var d=await intenta(PORTERO_ORIGINAL,'original');
    if(!d.ok&&!rechazoAcceso(d.error)){
      // O6 (T-203, 31-oct-2026) · el respaldo contesta 404 «Page Not Found» desde el 23-sep (esa implementación ya
      // no existe en Google): saltar a él convertía cada tardanza del ORIGINAL en una sesión «por validar». El
      // segundo intento vuelve a ser el ORIGINAL tras 1.5 s, igual que el marco (shell.js, T-105). Un rechazo
      // explícito del primero es concluyente y ni entra aquí. Si el segundo intento contesta con éxito o con un
      // rechazo explícito del propio Portero, esa es la respuesta; si cae otra vez queda el diagnóstico del primero
      // (los dos van al log: 'original' y 'original-2').
      await new Promise(function(listo){setTimeout(listo,1500);});
      var otra=await intenta(PORTERO_ORIGINAL,'original-2');
      if(otra&&(otra.ok||rechazoAcceso(otra.error)))d=otra;
    }
    if(!d.ok)console.warn('[YOD OS] diagnóstico de transporte del canje',diagnostico);
    return d;
  }
  /* ══ FASE 1 · «UN CARGADOR» (T-102) ═══════════════════════════════════════════
     La cabina usa window.YodCargador (os/yod-cargador.js) para abrir rápido: la
     identidad y el catálogo salen de la última copia buena y se revalidan en
     segundo plano. Este bloque es ADITIVO: las funciones de siempre
     (canjearConRelevo_, loadIdentityOnce, loadCatalog, cerrarSesion) abren con UNA
     línea que delega aquí sólo si cargadorActivo_(); sin cargador, o con
     ?cargador=legacy (o localStorage.yodcg_legacy='1'), corre el código de siempre
     sin cambiarle una coma. Esas funciones se retiran cuando se retire el interruptor.
     Lo que NO cambia con el cargador: el muro sigue siendo cada backend (regla 6),
     el catálogo no otorga permisos (regla 3), un token distinto nunca hereda la
     identidad pintada (se bloquea primero) y un rechazo oculta TODO lo privado y
     a la tercera cierra la sesión, igual que hoy. */
  function cargadorActivo_(){var c=window.YodCargador;return !!(c&&c.v&&!c.legacy);}
  // Misma forma de salida que canjearConRelevo_: {ok:true,token,rol,boards,nombre,correo[,origen,edadMs]}
  // o {ok:false,error[,rechazo,origen]}. fuerzaRed ignora la copia guardada (⟳, reintentos, sesión ya pintada).
  async function canjearConCargador_(token,opts){
    var fuerzaRed=opts&&opts.fuerzaRed!==undefined?Boolean(opts.fuerzaRed):((state.profileReady&&state.sessionToken===token)||(state.canjeRetry||0)>0);
    try{
      var r=await window.YodCargador.sesion.canjear({modo:fuerzaRed?'red':'cache-primero'});
      return r&&typeof r==='object'?r:{ok:false,error:'sin-respuesta'};
    }catch(e){return {ok:false,error:e&&e.message==='timeout'?'timeout':'red'};}
  }
  // ¿Ya hay respuesta? Una copia guardada resuelve por microtareas y gana esta carrera; la red no.
  // Si pierde, el flujo sigue exactamente como antes (se bloquea y se espera).
  function respuestaInmediata_(promesa){
    return Promise.race([promesa,new Promise(function(res){setTimeout(function(){res(null);},0);})]);
  }
  function cerrarCargador_(token,motivo){
    try{return window.YodCargador.sesion.cerrar({token:token,motivo:motivo});}catch(_e){return false;}
  }
  // Un rechazo vivo tira TODA copia guardada: una recarga no puede resucitar la identidad.
  function purgarCargador_(){try{window.YodCargador.purgar();}catch(_e){}}
  function configurarCatalogo_(){
    var c=window.YodCargador;
    if(state.cargadorConfigurado||!c||typeof c.config!=='function')return;
    try{c.config({catalogo:{url:CATALOG_BASE}});state.cargadorConfigurado=true;}catch(_e){}
  }
  function edadCopia_(ms){return ms>0?' '+edadTexto(ms):'';}
  function mostrarTiempo_(ms,origen){
    var el=$('yodTiempo');if(!el||!(ms>0))return;
    // O5 (T-203): el tiempo del primer dato es de diagnóstico, no de operación. Lo ve Dirección (rol admin de la
    // identidad aplicada) o quien lo pida con ?tiempos=1; para el resto la etiqueta sigue oculta (y vacía).
    var pedido=false;try{pedido=/[?&]tiempos=1(?:[&#]|$)/.test(String(location.search||''));}catch(_e){}
    if(state.role!=='admin'&&!pedido)return;
    el.textContent='⏱ '+(ms/1000).toFixed(1)+' s · '+(origen==='cache'?'caché':'red');el.hidden=false;
  }
  // Primer dato REAL de la cabina (catálogo pintado, de caché o de red): una vez por página.
  function marcarPrimerDato_(origen){
    if(state.primerDatoMarcado)return;state.primerDatoMarcado=true;
    var o=origen==='cache'?'cache':'red',t=0;
    try{var m=window.YodCargador.telemetria.primerDato(o);t=Number(m&&m.t)||0;}catch(_e){}
    if(!t){try{t=Math.round(performance.now());}catch(_e){}}
    mostrarTiempo_(t,o);
  }
  // Mismas guardas que la respuesta en vivo: el backend firma actor='SESSION'; cualquier otra cosa no se pinta.
  function catalogoAutenticado_(body){return !!(body&&body.ok&&Array.isArray(body.rows)&&body.actor==='SESSION');}
  function pintarCatalogo_(data,origen,nota){
    state.catalogIds=Array.isArray(data.known_system_ids)?data.known_system_ids.filter(function(id){return typeof id==='string';}):null;
    renderModules(data.rows);nombrarAccionesRapidas();
    $('updated-at').textContent=nota||selloDato(data);
    marcarPrimerDato_(origen);
  }
  async function loadCatalogConCargador_(){
    if(!state.profileReady)return;
    var ep=state.sesionEpoch;var readRevision=state.loadPlan?state.loadPlan.revision():null;
    if(state.loading&&state.catalogEpoch===ep)return;state.catalogEpoch=ep;state.loading=true;$('refresh').disabled=true;var _mr=$('mobile-refresh');if(_mr)_mr.disabled=true;setConnection('','Actualizando');
    var c=window.YodCargador,_tk='',edadGuardada=0;
    var vigente=function(){return mismaSesion(_tk,ep)&&!(state.loadPlan&&state.loadPlan.revision()!==readRevision);};
    try{
      try{_tk=localStorage.getItem(TOKEN_KEY)||'';}catch(_e){}
      configurarCatalogo_();
      // 1) Lo último bueno se pinta ANTES de la red, con las guardas de la respuesta en vivo; si no hay
      //    copia, la rejilla espera como siempre (nunca se asoma CAT_RESPALDO de relleno).
      var r=await c.catalogo({token:_tk,alViejo:function(body,meta){
        if(!vigente()||!catalogoAutenticado_(body))return;
        edadGuardada=Number(meta&&meta.edadMs)||0;
        pintarCatalogo_(body,'cache','Datos guardados'+edadCopia_(edadGuardada)+' · actualizando…');
      }});
      if(!vigente())return;
      // 2) Una copia que el backend firmó SIN sesión (no pudo autenticar ese día) no sirve: una vez, en vivo y sin caché.
      if(r&&r.origen==='cache'&&r.data&&!catalogoAutenticado_(r.data)){
        r=await c.get(CATALOG_BASE,{action:'read',resource:'Portal',k:_tk},{viejoMs:0,frescoMs:0,telemetria:'catalogo'});
        if(!vigente())return;
      }
      var data=r&&r.data;
      if(!r||(r.ok===false&&!data)){var st=Number(r&&r.status)||0;throw new Error(st===401||st===403?'HTTP '+st:String((r&&r.error)||'sin-respuesta'));}
      if(!data||!data.ok||!Array.isArray(data.rows))throw new Error((data&&data.error)||'Respuesta incompleta');
      // Solo 'SESSION' confirma el canje de esta fuente (ver loadCatalog): actor ausente, desconocido o 'PUBLIC'
      // exige el respaldo autorizado.
      var _autenticado=data.actor==='SESSION';
      var _tokenVivo=!!_tk&&state.profileReady;
      if(_tokenVivo&&!_autenticado){catalogoSinAcceso();return;}
      state.catRetry=0;
      // una copia fresca se entrega sin pasar por alViejo: su edad viene en la propia respuesta
      var edadFinal=Number(r.edadMs)||edadGuardada;
      if(r.origen==='cache-fallback'){
        // Sin red pero con copia: NO es un fallo (nada de reintentos ni de respaldo de relleno); se dice con calma.
        // O5 (T-203): ya no se pinta con el chip de error (rojo): el estado de aviso es el mismo chip en color neutro.
        pintarCatalogo_(data,'cache','Sin conexión · datos guardados'+edadCopia_(edadFinal));setConnection('aviso','Sin conexión · datos guardados');return;
      }
      if(r.origen==='cache'){pintarCatalogo_(data,'cache','Datos guardados'+edadCopia_(edadFinal));setConnection('ok','En línea');return;}
      pintarCatalogo_(data,'red');setConnection('ok','En línea');
    }catch(error){
      if(!vigente())return;
      if(rechazoAcceso(error)){catalogoSinAcceso();return;}
      state.catRetry=(state.catRetry||0)+1;
      if(state.catRetry<=REINTENTOS_MAX){setConnection('error','Portero lento · reintentando');$('updated-at').textContent='Reintentando en fondo';setTimeout(loadCatalog,REINTENTO_MS);}
      else{setConnection('error','Sin conexión');$('updated-at').textContent='No se pudo actualizar';}
      // Igual que loadCatalog: teniendo sesión y sin nada pintado, el mejor catálogo conocido (último bueno o respaldo curado).
      if(!state.modules.length){
        var _tk2='';try{_tk2=localStorage.getItem(TOKEN_KEY)||'';}catch(_e){}
        var _ant2=state.rawRows;
        if(!Array.isArray(_ant2))_ant2=[];
        var _mejor2=(_ant2.length>=CAT_RESPALDO.length)?_ant2:CAT_RESPALDO;
        if(_tk2&&state.profileReady){
          renderModules(_mejor2);nombrarAccionesRapidas();
          $('updated-at').textContent=(_mejor2===CAT_RESPALDO)?'Mostrando la lista de respaldo':'Mostrando el último catálogo bueno';
        }else{
          var grid=$('module-grid');grid.setAttribute('aria-busy','false');grid.innerHTML='<div class="empty-state">Control Maestro no respondió. Por seguridad no se habilitaron enlaces. Intenta actualizar de nuevo.</div>';
        }
      }
    }finally{
      if(state.catalogEpoch===ep){state.loading=false;$('refresh').disabled=false;var _mr2=$('mobile-refresh');if(_mr2)_mr2.disabled=false;}
      // el Portero rechazó esta credencial MIENTRAS el catálogo volaba: el cargador acaba de guardar su copia tras la purga
      if(_tk&&state.rechazadoEnFondo===_tk)purgarCargador_();
    }
  }
  // Copia deliberada de loadIdentityOnce (ver nota del bloque): pide el canje al cargador ANTES de bloquear.
  // Si la respuesta es la copia guardada (origen:'cache') NO se bloquea ni se parpadea: se aplica la identidad
  // al instante y el cargador la revalida en segundo plano (sesionRefrescada_ / sesionRechazadaEnFondo_).
  async function loadIdentityConCargador_(){
    var token=tokenActual(),request=++state.identityRequest;
    var yaValidada=Boolean(token)&&state.profileReady&&state.sessionToken===token;
    // ⟳ y los reintentos piden red; sólo una carga en frío (sin nada pintado) puede salir de la copia guardada.
    var fuerzaRed=yaValidada||(state.canjeRetry||0)>0;
    var ep=state.sesionEpoch;
    function vigente(){return request===state.identityRequest&&ep===state.sesionEpoch&&token===tokenActual();}
    var promesa=token?canjearConRelevo_(token,{fuerzaRed:fuerzaRed}):null;
    var rapido=null;
    if(promesa&&!fuerzaRed&&!state.profileReady){
      // un rechazo de la promesa no se atiende aquí: abajo, con el resto de los fallos del canje
      try{rapido=await respuestaInmediata_(promesa);}catch(_e){rapido=null;}
      if(!vigente())return;
    }
    var desdeCopia=Boolean(rapido&&rapido.ok===true&&rapido.origen==='cache'&&rapido.token===token);
    if(!desdeCopia){
      if(!yaValidada){
        bloquearSesion(Boolean(token));ep=state.sesionEpoch;
        // el bloqueo subió la época: el vuelo en curso la sigue para que los avisos simultáneos se deduplicen igual
        var vuelo=state.identityFlight;if(vuelo&&vuelo.token===token)vuelo.epoch=ep;
      }else setConnection('loading','Sesión activa · comprobando acceso');
    }
    if(!token){$('access-status').textContent='Requiere acceso';return;}
    if(!desdeCopia)$('access-status').textContent='Validando tu acceso…';
    try{
      var data=rapido||await promesa;
      if(!vigente())return;
      if(!data||data.ok!==true||data.token!==token||typeof data.rol!=='string'||!data.rol.trim()||typeof data.boards!=='string'){var diag='canje:'+((data&&data.error)||'sin-respuesta');var err=new Error(diag);err._diag=diag;throw err;}
      // una copia sólo existe después de un éxito vivo posterior a la última purga (los rechazos la tiran): limpia los golpes
      try{localStorage.removeItem('yod_canje_fail');}catch(_e){}
      state.rechazadoEnFondo='';
      var viva=data.origen!=='cache';
      // verifiedAt dice la verdad: una identidad de copia guardada tiene la edad de la copia, no la de ahora
      state.canjeRetry=0;state.sessionToken=token;state.verifiedAt=Date.now()-(viva?0:Math.max(0,Number(data.edadMs)||0));applyIdentity(data);
      var dataLoads=Promise.allSettled([coordinatedPortalLoad('catalog',loadCatalog,1,'catalog'),startData(token)]);
      if(!(window.YodLoadConfig&&window.YodLoadConfig.enabled))await dataLoads;
    }catch(err){
      if(!vigente())return;
      var d=(err&&err._diag)||'error';
      var LENTO={'canje:sin-respuesta':1,'canje:timeout':1,'canje:servidor':1,
                 'canje:token_red':1,'canje:red':1,'canje:http':1,'canje:formato':1,'error':1,
                 // el cargador avisa «token_distinto» donde el camino viejo (data.token!==token) decía «sin-respuesta»: igual de transitorio
                 'canje:token_distinto':1};
      var MUERTO={'canje:clave':1,'canje:liga':1,'canje:revocado':1,'canje:expirado':1};
      function reintentar(){
        state.canjeRetry=(state.canjeRetry||0)+1;
        var espera=Math.min(30000,REINTENTO_MS*Math.pow(2,Math.min(5,state.canjeRetry-1)));
        setTimeout(function(){if(request===state.identityRequest&&tokenActual()===token)loadIdentity();},espera);
      }
      if(LENTO[d]&&yaValidada&&state.verifiedAt&&Date.now()-state.verifiedAt<5*60000){
        setConnection('error','Sesión activa · reconectando');
        $('access-status').textContent='Sesión activa · reintentando';
        reintentar();
        console.warn('[YOD OS] Portero temporalmente no disponible; se conserva la sesión validada:',d);
        return;
      }
      bloquearSesion();
      if(LENTO[d]){
        setConnection('error','Portero lento · reintentando');
        reintentar();
      }
      if(rechazoAcceso(d.replace(/^canje:/,'')))purgarCargador_();
      if(MUERTO[d]){
        var n=0;try{n=(parseInt(localStorage.getItem('yod_canje_fail')||'0',10)||0)+1;localStorage.setItem('yod_canje_fail',String(n));}catch(_e){}
        if(n>=3){cerrarCargador_(token,'rechazado');try{localStorage.removeItem('yod_canje_fail');}catch(_e){}location.reload();return;}
      }
      $('user-role').textContent=LENTO[d]?'Reconectando…':'Sesión por validar';$('access-status').textContent=frasePendiente(d);
      console.warn('[YOD OS] identidad no validada:',d);
    }
  }
  // Resultado FRESCO de la revalidación en segundo plano (yodcargador:sesion). Si no cambió nada, sólo se anota
  // que ya es verdad de ahora; si cambió quién eres o qué puedes ver, se trata como identidad nueva.
  function sesionRefrescada_(d){
    var token=tokenActual();
    if(!d||d.ok!==true||!token||!state.profileReady||state.sessionToken!==token)return;
    if(d.token!==undefined&&d.token!==token)return;
    if(d.token===undefined&&d.correo&&String(d.correo).trim().toLowerCase()!==state.verifiedEmail)return;
    if(typeof d.rol!=='string'||!d.rol.trim()||typeof d.boards!=='string')return;
    var igual=String(d.rol).toLowerCase()===state.role&&d.boards===state.boards&&String(d.nombre||'').trim()===state.personName&&String(d.correo||'').trim().toLowerCase()===state.verifiedEmail;
    state.verifiedAt=Date.now();
    if(igual)return;
    bloquearSesion(true);
    state.canjeRetry=0;state.sessionToken=token;state.verifiedAt=Date.now();applyIdentity(d);
    Promise.allSettled([coordinatedPortalLoad('catalog',loadCatalog,1,'catalog'),startData(token)]);
  }
  // El Portero rechazó, en segundo plano, la sesión que se pintó desde la copia guardada: mismo trato que un
  // rechazo explícito del canje (loadIdentityOnce) — se oculta todo lo privado y a la tercera se cierra la sesión.
  function sesionRechazadaEnFondo_(d){
    var token=tokenActual();
    if(!token||!d||(d.token&&d.token!==token))return;
    var diag='canje:'+String(d.error||'revocado');
    var MUERTO={'canje:clave':1,'canje:liga':1,'canje:revocado':1,'canje:expirado':1};
    purgarCargador_();state.rechazadoEnFondo=token;state.canjeRetry=Math.max(1,state.canjeRetry||0);
    bloquearSesion();
    if(MUERTO[diag]){
      var n=0;try{n=(parseInt(localStorage.getItem('yod_canje_fail')||'0',10)||0)+1;localStorage.setItem('yod_canje_fail',String(n));}catch(_e){}
      if(n>=3){cerrarCargador_(token,'rechazado');try{localStorage.removeItem('yod_canje_fail');}catch(_e){}location.reload();return;}
    }
    $('user-role').textContent='Sesión por validar';$('access-status').textContent=frasePendiente(diag);
    console.warn('[YOD OS] el Portero rechazó la sesión en segundo plano:',diag);
  }
  function suscribirCargador_(){
    var c=window.YodCargador;
    if(!cargadorActivo_()||state.cargadorSuscrito||!c.sesion||typeof c.sesion.alCambiar!=='function')return;
    state.cargadorSuscrito=true;configurarCatalogo_();
    c.sesion.alCambiar(function(ev){
      var tipo=String(ev&&ev.type||''),d=(ev&&ev.detail)||{};
      if(tipo==='yodcargador:sesion-rechazada')sesionRechazadaEnFondo_(d);
      else if(tipo==='yodcargador:sesion')sesionRefrescada_(d);
      // 'sesion-cerrada' y el 'storage' de otra pestaña ya los atiende esta página (cerrarSesion, addEventListener('storage'))
    });
  }
  // Respaldo curado del catálogo (4-sep-2026). Los títulos y textos dicen LO MISMO que
  // la pestaña Portal del Control Maestro — si allá se renombra un tablero, aquí también.
  // Real de Miramar no aparece en esta lista A PROPÓSITO: al menú no se asoma, se entra
  // por Codesarrollos (su pin PRJ-RM en el Track abre real-miramar-board). Por eso el
  // orden salta del 3 al 5; no le agregues la fila.
  // Solo entra en juego cuando el catálogo llega recortado Y el último bueno también:
  // es decir, cuando el backend no pudo autenticar y no queda memoria que valga. Sin
  // esto, el menú se caía a 2 módulos con la sesión abierta. La URL va vacía a
  // propósito: la resuelve portal-core con su destino canónico. Lo que cada quien PUEDE
  // abrir lo sigue filtrando su lista de códigos, y el muro real sigue siendo cada backend.
  var CAT_RESPALDO=[
    {system_id:'SYS-DESPACHO',orden:'1',visible:'SI',titulo_portal:'El Despacho',descripcion_portal:'Tu pantalla de trabajo: por cada frente del negocio, quien te esta esperando mas. Se firma aqui y se escribe en el tablero.',audiencia:'Direccion',icono:'message-2',miniatura:'thumbs/track.svg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-POTENCIALES',orden:'2',visible:'SI',titulo_portal:'PPP',descripcion_portal:'Abre un plan en blanco, captura los datos del terreno y compara escenarios en su libro de Sheets.',audiencia:'Dirección y análisis',icono:'map-pin',miniatura:'thumbs/potenciales.svg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-MERCADO',orden:'2',visible:'SI',titulo_portal:'Mercado Hermosillo',descripcion_portal:'Oferta y demanda de vivienda nueva en Hermosillo, año por año 2020–2030: curvas que se mueven, cada cifra con su fuente y la pendiente como supuesto visible.',audiencia:'Dirección y análisis',icono:'chart-line',miniatura:'thumbs/track.svg',url:'',estado:'Activo',sensibilidad:'Interno'},
    /* PPP 2 (CHG-PPP2-20261112): el vivero de planes; sin fila en el Sheet todavía. */
    {system_id:'SYS-PPP2',orden:'2',visible:'SI',titulo_portal:'PPP',descripcion_portal:'Planes de potencial con libro propio, ruta guiada y escenarios.',audiencia:'Dirección y análisis',icono:'seedling',miniatura:'thumbs/track.svg',url:'',estado:'Activo',sensibilidad:'Interno'},
    {system_id:'SYS-TRACK',orden:'3',visible:'SI',titulo_portal:'Codesarrollos',descripcion_portal:'Los codesarrollos en curso (Real de Miramar, Casa Alysa, Casa María), cada uno con su etapa y su tablero.',audiencia:'Dirección y tramitología',icono:'route',miniatura:'thumbs/track.svg',url:'',estado:'Activo',sensibilidad:'Interno'},
    /* Real de Miramar faltaba en el respaldo: si el Sheet no contestaba, el
       codesarrollo mas grande desaparecia de la rejilla sin que nadie lo notara. */
    {system_id:'SYS-MIRAMAR',orden:'4',visible:'SI',titulo_portal:'Real de Miramar',descripcion_portal:'Tramitologia e hitos del desarrollo en Guaymas: que falta, quien lo tiene y desde cuando.',audiencia:'Direccion y tramitologia',icono:'building-community',miniatura:'thumbs/miramar.jpg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-TAREAS',orden:'5',visible:'SI',titulo_portal:'MOAC',descripcion_portal:'La operación semanal: qué le toca a cada quien, qué va tarde y qué se cierra esta semana.',audiencia:'Todo el equipo',icono:'layout-kanban',miniatura:'thumbs/tareas.jpg',url:'',estado:'Activo',sensibilidad:'Interno'},
    {system_id:'SYS-FLUJO',orden:'6',visible:'SI',titulo_portal:'Flujo',descripcion_portal:'El dinero al día: saldos, movimientos, pagos por venir e ingresos esperados.',audiencia:'Dirección y Genaro',icono:'cash',miniatura:'thumbs/finanzas.jpg',url:'',estado:'Activo',sensibilidad:'Restringido'},
    {system_id:'SYS-INTERIORES',orden:'7',visible:'SI',titulo_portal:'AURUM',descripcion_portal:'El expediente de la casa del cliente: interiores, piezas, presupuesto y sus planos en Drive.',audiencia:'Cliente, Sayri y diseño',icono:'armchair',miniatura:'thumbs/interiores.jpg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-INVERSION',orden:'8',visible:'SI',titulo_portal:'Masterbrokers',descripcion_portal:'Oportunidades, material comercial, seguimiento con YOD y acuerdos del Masterbroker.',audiencia:'Masterbrokers y Dirección',icono:'presentation',miniatura:'thumbs/presentacion.jpg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-MARKETING',orden:'9',visible:'SI',titulo_portal:'Embudo comercial',descripcion_portal:'De dónde llegan los leads y en qué se convierten: contenido, alcance, citas y cierres.',audiencia:'Marketing',icono:'chart-line',miniatura:'thumbs/redes.jpg',url:'',estado:'Activo',sensibilidad:'Confidencial'},
    {system_id:'SYS-OBRA',orden:'10',visible:'SI',titulo_portal:'Obra en vivo',descripcion_portal:'Avance de obra de Casa Alysa, medido por concepto y con evidencias de campo.',audiencia:'Equipo de obra',icono:'building-crane',miniatura:'thumbs/obra.jpg',url:'',estado:'Activo',sensibilidad:'Confidencial'}
  ];
  var TOKEN_KEY='pyod_clave_v1';
  var SALA_GAS='https://script.google.com/macros/s/AKfycbx61UWsEYCL_dHzi0JrUv3GuAUFSDWW4iCmlNmbDDvWBIYY4Hhqkf6sYmt4d8UGIlk7MA/exec';
  var ICONS={
    'SYS-DESPACHO':'layout-grid',
    'SYS-POTENCIALES':'map-2',
    'SYS-MERCADO':'chart-line',
    'SYS-PPP2':'seedling',
    'SYS-TRACK':'route',
    'SYS-MIRAMAR':'building-community',
    'SYS-TAREAS':'checklist',
    'SYS-FLUJO':'wallet',
    'SYS-INTERIORES':'armchair-2',
    'SYS-INVERSION':'presentation-analytics',
    'SYS-MARKETING':'speakerphone',
    'SYS-OBRA':'building-skyscraper'
  };
  // Etiqueta del tablero embebido (caché de 10 min de Pages). No se edita aquí: la escribe
  // node scripts/versiones.cjs --aplicar desde os/versiones.json, igual que todos los ?v=.
  var TABLERO_V='20261217-sala-enlinea1';
  var state={modules:[],rawRows:[],role:'vista',boards:'',profileReady:false,loading:false,opsScope:'mias',allTasks:[],sesionEpoch:0,sessionToken:'',identityRequest:0,pulseCache:{},opsCache:null,marketingSummary:null,verifiedAt:0};
  var $=function(id){return document.getElementById(id);};
  // ¿hay clave guardada? distingue «sin sesión» de «sesión validándose»
  function hayToken(){try{return !!localStorage.getItem(TOKEN_KEY);}catch(_e){return false;}}
  // Higiene de sesión en equipos compartidos: purga los datos sensibles cacheados
  // (la lista de tareas de todos los responsables) y, al cerrar sesión, el token del Portero.
  var SENSITIVE_CACHES=['aurum-cache-v5','yod_ops_me','yod_pulse_v1','yod_portal_cat_v1','codeyod-cache-v1','yod_embudo_pila_cache_v1'];
  // Las llaves de la Sala SOLO se borran al cerrar sesión a propósito: un rechazo pasajero del
  // Portero no debe tirar la llave propia de la Sala ni la cola de decisiones sin subir.
  var LLAVES_SALA=['sala_clave','sala_gas','sala_rol','sala_resumen_v1','sala_salida_local_v1','sala_salida_plan_v1'];   // 9-nov: también lo que la Sala guarda de su montón
  // sesionEpoch: cada purga invalida las cargas en vuelo, para que una respuesta
  // que llegue tarde no vuelva a pintar (ni a cachear) datos de la sesión anterior.
  function tokenActual(){try{return localStorage.getItem(TOKEN_KEY)||'';}catch(_e){return '';}}
  function rechazoAcceso(error){return ['liga','clave','expirado','revocado','sin_sesion','sin_acceso','sin acceso','denegado','no autorizado','unauthorized','forbidden','http 401','http 403'].includes(String(error&&error.message||error||'').trim().toLowerCase());}
  function mismaSesion(token,ep){return state.profileReady&&state.sessionToken===token&&tokenActual()===token&&state.sesionEpoch===ep;}
  function purgarDatosSensibles(){
    state.sesionEpoch++;state.pulseCache={};state.opsCache=null;state.marketingSummary=null;state.allTasks=[];
    if(state.loadPlan)state.loadPlan.revoke();
    if(window.cerrarDespachoPrivado)window.cerrarDespachoPrivado();
    if(window.YodEmbudoPila&&window.YodEmbudoPila.purge)window.YodEmbudoPila.purge();
    SENSITIVE_CACHES.forEach(function(k){try{localStorage.removeItem(k);}catch(_e){}});
    try{sessionStorage.removeItem('yod_id_v1');}catch(_e){}
  }
  // La identidad siempre viene de un canje fresco. Las copias legacy (una usaba
  // 14 caracteres, la otra ni siquiera eso) nunca conceden permisos.
  function bloquearSesion(validando){
    purgarDatosSensibles();state.profileReady=false;state.role='vista';state.boards='';
    document.querySelectorAll('[data-sala-listas]').forEach(function(el){el.textContent=el.getAttribute('data-sala-listas');});   // sin sesión, el texto fijo
    state.personName='';state.verifiedEmail='';state.sessionToken='';state.rawRows=[];state.catalogIds=null;state.modules=[];
    ['finance-panel','marketing-panel','decision-panel','reconcile-panel','search-results'].forEach(function(id){var p=$(id);if(p)p.replaceChildren();});
    ['pulso','reconcile','quick-section'].forEach(function(id){var p=$(id);if(p)p.classList.add('hidden');});
    var inicio=$('miInicio');if(inicio){inicio.hidden=true;inicio.replaceChildren();}
    document.querySelectorAll('.admin-only').forEach(function(el){el.classList.add('hidden');});
    $('user-name').textContent='Equipo YOD';$('first-name').textContent='equipo';$('avatar').textContent='YO';
    $('user-role').textContent=validando?'Validando acceso…':(tokenActual()?'Sesión por validar':'Sin sesión');
    var chip=$('role-chip');if(chip){chip.textContent='Por validar';chip.className='role-chip';}
    renderOperationsSinSesion();tableroSinSesion();renderModules([]);
    if(validando){
      $('operation-panel').innerHTML='<div class="operation-message"><i class="ti ti-loader-2 spin"></i><span>Validando tu acceso para consultar tareas…</span></div>';
      var aviso=$('board-locked-t');if(aviso)aviso.textContent='Validando tu acceso para abrir el tablero…';
    }
    if(window.revisarPuertaEmbudo)window.revisarPuertaEmbudo();
    if(window.revisarPuertaDespacho)window.revisarPuertaDespacho();
  }
  // Solo memoria de esta página y sesión, con sello; nunca se persiste el token.
  function pulseCacheRead(k,token){var c=state.pulseCache[k];return c&&mismaSesion(token,c.ep)?c:null;}
  function pulseCacheWrite(k,summary,token){if(mismaSesion(token,state.sesionEpoch))state.pulseCache[k]={summary:summary,ts:Date.now(),ep:state.sesionEpoch};}
  function edadSello(ts){var m=Math.round((Date.now()-ts)/60000);return m<1?'de hace un momento':m<60?('de hace '+m+' min'):('de hace '+Math.round(m/60)+' h');}
  function marcarCache(panelId,ts){var p=$(panelId);if(!p)return;var n=document.createElement('small');n.className='pulse-cache-note';n.style.cssText='display:block;margin-top:8px;opacity:.6;font-size:11px';n.textContent='Datos '+edadSello(ts)+' · actualizando…';p.appendChild(n);}
  // Si la consulta en vivo falla y había caché, el sello deja de mentir con un
  // «actualizando…» que ya no está pasando: se conserva el dato con su edad real.
  function marcarCacheFallo(panelId){var p=$(panelId);if(!p)return;var n=p.querySelector('.pulse-cache-note');if(n)n.textContent=n.textContent.replace(' · actualizando…',' · no se pudo actualizar');}
  function cerrarSesion(){if(typeof cargadorActivo_==='function'&&cargadorActivo_())cerrarCargador_(tokenActual(),'salir');try{localStorage.removeItem(TOKEN_KEY);LLAVES_SALA.forEach(function(k){localStorage.removeItem(k);});}catch(_e){}purgarDatosSensibles();try{location.reload();}catch(_e){location.href=location.pathname;}}

  function greeting(){var h=new Date().getHours();return h<12?'Buenos días':h<19?'Buenas tardes':'Buenas noches';}
  function timeLabel(date){return new Intl.DateTimeFormat('es-MX',{hour:'2-digit',minute:'2-digit'}).format(date);}
  function edadTexto(ms){
    var m=Math.floor(ms/60000); if(m<2)return'hace un momento'; if(m<60)return'hace '+m+' min';
    var h=Math.floor(m/60); if(h<24)return'hace '+h+(h===1?' hora':' horas');
    var d=Math.floor(h/24); if(d<31)return'hace '+d+(d===1?' día':' días');
    var me=Math.floor(d/30); return'hace '+me+(me===1?' mes':' meses');
  }
  /* Antes decía "Hoy, 10:32" con la hora del NAVEGADOR: parecía recién actualizado
     aunque el Sheet llevara meses sin tocarse. Si la respuesta trae la fecha del
     dato, esa manda; si no, se dice claramente que es la hora de consulta. */
  function selloDato(data){
    var crudo=data&&(data.generated_at||data.updated_at||data.actualizado);
    if(crudo){
      var f=new Date(crudo);
      if(!isNaN(f)) return 'Datos del '+new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'long'}).format(f)+
                            ' · '+edadTexto(Date.now()-f.getTime());
    }
    return 'Consultado a las '+timeLabel(new Date());
  }
  function setConnection(kind,text){var el=$('connection');el.className='connection '+kind;el.innerHTML='<i class="ti ti-'+(kind==='ok'?'cloud-check':(kind==='error'||kind==='aviso')?'cloud-off':'loader-2 spin')+'"></i> '+text;}
  function safeText(value){return String(value==null?'':value);}
  function initials(name){return safeText(name).split(/\s+/).filter(Boolean).slice(0,2).map(function(v){return v.charAt(0);}).join('').toUpperCase()||'YO';}
  function money(value){return new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(Number(value)||0);}
  function percent(value){return new Intl.NumberFormat('es-MX',{style:'percent',maximumFractionDigits:0}).format(Number(value)||0);}

  // Un destino que no vive en nuestros dominios (p.ej. un artifact de claude.ai)
  // se abre en pestana nueva: si no, el clic reemplaza YOD OS y se pierde el menu.
  function esPropio(u){return /^#\//.test(String(u||''))||/^https:\/\/(yodesarrollomx\.github\.io|tableros\.yodesarrollo\.mx|alexpueblag\.github\.io|aurumarquitectos\.github\.io)\//.test(String(u||''));}
  function hrefDe(url){
    // el embudo se abre DENTRO del OS en su cabina nativa (#/embudo)
    if(window.PortalCore.safeUrl(url,'SYS-DESPACHO'))return '#/despacho';
    return esEmbudo(url) ? '#/embudo' : url;
  }  function moduleNode(row){
    var url=hrefDe(window.PortalCore.resolveUrl(row));if(!url)return null;
    // Control Maestro gobierna la disponibilidad: si el estado no es Activo, la tarjeta
    // se muestra pero NO se convierte en enlace (antes siempre decía "Disponible" y abría).
    var on=window.PortalCore.enabled(row),b=window.PortalCore.badge(row);
    var link=document.createElement(on?'a':'div');link.className='module-card'+(on?'':' module-card-off');
    link.dataset.systemId=row.system_id;
    if(on){link.href=url;link.rel='noopener';if(!esPropio(url))link.target='_blank';}else{link.setAttribute('aria-disabled','true');}
    var top=document.createElement('div');top.className='module-top';
    var icon=document.createElement('span');icon.className='module-icon';icon.innerHTML='<i class="ti ti-'+(ICONS[row.system_id]||window.PortalCore.safeIcon(row.icono))+'"></i>';
    var status=document.createElement('span');status.className='module-state';status.textContent=on?'Disponible':b.text;top.append(icon,status);
    var title=document.createElement('h3');title.textContent=moduleTitle(row);
    var desc=document.createElement('p');desc.textContent=safeText(row.descripcion_portal)||'Abrir espacio de trabajo.';
    var foot=document.createElement('footer');var audience=document.createElement('span');audience.textContent=safeText(row.audiencia)||'Equipo autorizado';var arrow=document.createElement('i');arrow.className='ti ti-arrow-up-right';foot.append(audience,arrow);
    link.append(top,title,desc,foot);return link;
  }


  /* «Hay algo nuevo» (Fase 4): una huella de lo que el Pulso ve de cada tablero
     (tareas, tesorería, embudo). Al ENTRAR a ese tablero, el marco (shell.js)
     apunta yod_visto_<SYS>; la siguiente vez que el OS carga, esa huella pasa a
     ser la base. Si la huella cambia después de tu última visita: punto dorado. */
  var nuevos={};
  function huellaDe(x){try{var t=JSON.stringify(x)||'';var h=0;for(var i=0;i<t.length;i++){h=(h*31+t.charCodeAt(i))|0;}return String(h);}catch(_e){return '';}}
  function marcaNuevo(sys,dato){
    try{var h=huellaDe(dato);if(!h)return;
      var base=localStorage.getItem('yod_base_'+sys),baseT=+(localStorage.getItem('yod_base_t_'+sys)||0),visto=+(localStorage.getItem('yod_visto_'+sys)||0);
      if(!base||visto>baseT){localStorage.setItem('yod_base_'+sys,h);localStorage.setItem('yod_base_t_'+sys,String(Date.now()));nuevos[sys]=false;}
      else nuevos[sys]=(base!==h);
      if(nuevos[sys])localStorage.setItem('yod_nuevo_'+sys,'1');else localStorage.removeItem('yod_nuevo_'+sys);
      document.querySelectorAll('[data-system-id="'+sys+'"]').forEach(function(a){a.classList.toggle('hay-nuevo',!!nuevos[sys]);a.title=nuevos[sys]?'Hay algo nuevo desde tu última visita':'';});
    }catch(_e){}
  }
  /* SALA-LISTAS-BEGIN */
  /* Lo listo para lanzar (9-nov-2026 · Dirección: «conecta todo listo en YOD OS para poder publicar… quiero hacer
     montón… armando un paquete para ir lanzando»). La Sala de Edición vive en este mismo origen y deja en el aparato
     `sala_resumen_v1` = {listas, cuando}: cuántas publicaciones tiene listas y cuándo lo vio. Aquí sólo se lee ese
     número: sin red, sin llaves y sin títulos. No es un permiso ni una cifra en vivo: si falta, es inválido o tiene
     más de siete días, se usa el texto fijo. La verdad sigue viviendo en la Sala y en su hoja. */
  var SALA_RESUMEN='sala_resumen_v1',SALA_RESUMEN_VIGENCIA=7*24*60*60*1000;
  function salaListas(){
    try{
      var r=JSON.parse(localStorage.getItem(SALA_RESUMEN)||'null');
      if(!r||typeof r!=='object'||Array.isArray(r))return null;
      var n=r.listas,t=r.cuando,ahora=Date.now();
      if(typeof n!=='number'||!Number.isInteger(n)||n<0||n>999)return null;
      if(typeof t!=='number'||!Number.isFinite(t)||t>ahora+60000||ahora-t>SALA_RESUMEN_VIGENCIA)return null;
      return {listas:n,cuando:t};
    }catch(_e){return null;}
  }
  function textoSalaListas(fijo){
    var r=salaListas();if(!r)return fijo;
    return r.listas===0?'Nada listo todavía':r.listas===1?'1 lista para lanzar':r.listas+' listas para lanzar';
  }
  /* SALA-LISTAS-END */
  // Las tarjetas que dicen cuántas hay listas se repintan cuando la Sala (en la máscara) actualiza su número.
  function pintarSalaListas(){
    // sin sesión validada sólo se ve el texto fijo: el número es para quien ya entró
    var r=state.profileReady?salaListas():null;
    document.querySelectorAll('[data-sala-listas]').forEach(function(el){var fijo=el.getAttribute('data-sala-listas');el.textContent=state.profileReady?textoSalaListas(fijo):fijo;
      // no es una cifra en vivo: se dice de cuándo es
      el.title=r?'Lo que la Sala vio en este aparato '+edadTexto(Date.now()-r.cuando):'';});
  }
  window.addEventListener('storage',function(e){if(e.key===SALA_RESUMEN||e.key===null)pintarSalaListas();});
  /* Fase 4 · un inicio por persona. Dirección arranca en dinero y decisiones
     (el Pulso sube arriba del tablero); Sayri, en la Sala y sus pendientes (la
     operación sube, filtrada a su nombre). El resto ve el Inicio de siempre. */
  function pintarMiInicio(data,persona){
    pintarSalaListas();   // la puerta de la Sala en «Embudo comercial» vale para cualquier persona con sesión
    var box=$('miInicio'),cont=document.querySelector('.content'),tab=$('tablero');if(!box||!cont||!tab)return;
    var quien=String((data&&(data.nombre||''))+' '+(data&&(data.correo||''))).toLowerCase();
    var tarjetas=null,sube=null,titulo='';
    function t(ic,h,p,href){return '<a class="mi-card" href="'+href+'"><i class="ti ti-'+ic+'"></i><b>'+h+'</b><span>'+p+'</span></a>';}
    // la tarjeta que lleva al montón de la Sala: el texto fijo viaja en el atributo y el número se pinta aparte
    function tSala(ic,h,fijo){return '<a class="mi-card" href="#/embudo/sala"><i class="ti ti-'+ic+'"></i><b>'+h+'</b><span data-sala-listas="'+fijo+'">'+fijo+'</span></a>';}
    if(persona==='direccion'){
      titulo='Dinero y decisiones';sube=$('pulso');
      tarjetas=t('wallet','Tesorería','Saldo, pagos y lo que entra','#pulso')+t('gavel','Decisiones','Lo que espera tu palabra','#pulso')+tSala('send','Publicaciones','Tu montón listo para lanzar')+t('layout-grid','El Despacho','Tu pantalla de trabajo','#/despacho');
    }else if(/sayri/.test(quien)){
      titulo='La Sala y tus pendientes';sube=$('operacion');
      try{if(!localStorage.getItem('yod_ops_me')&&data.nombre)localStorage.setItem('yod_ops_me',data.nombre);}catch(_e){}
      tarjetas=tSala('movie','Sala de Edición','Lo que se produce hoy')+t('checklist','Mis pendientes','Tus tareas de la semana','#operacion')+t('armchair-2','AURUM','Interiores de los clientes','https://yodesarrollomx.github.io/interiores-aurum/');
    }
    if(!tarjetas){box.hidden=true;return;}
    box.innerHTML='<div class="section-head"><div><p class="eyebrow">Tu inicio</p><h2>'+titulo+'</h2></div></div><div class="mi-grid">'+tarjetas+'</div>';
    box.hidden=/^#\/embudo(\/|$)/.test(location.hash||'');pintarSalaListas();
    if(sube&&sube.parentNode===cont&&sube.nextElementSibling!==tab)cont.insertBefore(sube,tab);
  }
  function moduleTitle(row){return row.system_id==='SYS-INVERSION'?(state.role==='admin'?'Master Developer':'Master Broker'):(safeText(row.titulo_portal)||safeText(row.system_id));}
  function sidebarNode(row){
    var url=window.PortalCore.resolveUrl(row);if(!url)return null;
    var on=window.PortalCore.enabled(row);
    var a=document.createElement(on?'a':'span');a.className='nav-item'+(on?'':' nav-item-off');
    if(on){a.href=hrefDe(url);a.rel='noopener';if(!esPropio(hrefDe(url)))a.target='_blank';}else{a.setAttribute('aria-disabled','true');}
    a.dataset.systemId=row.system_id;if(nuevos[row.system_id]){a.classList.add('hay-nuevo');a.title='Hay algo nuevo desde tu última visita';}
    var i=document.createElement('i');i.className='ti ti-'+(ICONS[row.system_id]||window.PortalCore.safeIcon(row.icono));
    var s=document.createElement('span');s.textContent=moduleTitle(row);
    a.append(i,s);return a;
  }

  /* ── Trampa de foco: una sola para la máscara y para el cajón móvil ──
     Sin esto, con Tab te salías del diálogo al menú y a la cabecera que quedan
     tapados detrás del velo. Devuelve la función que la suelta. */
  var FOCO_SEL='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),iframe,[tabindex]:not([tabindex="-1"])';
  function trapFocus(container){
    if(!container)return function(){};
    function foco(){return Array.prototype.filter.call(container.querySelectorAll(FOCO_SEL),function(el){return el.offsetParent!==null||el===document.activeElement;});}
    function onKey(e){
      if(e.key!=='Tab'||document.querySelector('dialog[open]'))return;
      var f=foco();if(!f.length)return;
      var pri=f[0],ult=f[f.length-1],dentro=container.contains(document.activeElement);
      if(e.shiftKey&&(!dentro||document.activeElement===pri)){e.preventDefault();ult.focus();}
      else if(!e.shiftKey&&(!dentro||document.activeElement===ult)){e.preventDefault();pri.focus();}
    }
    document.addEventListener('keydown',onKey,true);
    return function(){document.removeEventListener('keydown',onKey,true);};
  }

  // La sección privada solo conoce autorización/época; ninguna credencial sale del OS.
  var despachoPins=null,despachoConversation=null,despachoTeam=null;
  var despachoSection=window.YodDespachoSection.create({
    window:window,document:document,
    renderScene:function(){return new URLSearchParams(location.search).get('equipo-aceptacion')!=='1';},
    readAccess:function(){return {ready:Boolean(state.sessionToken)&&mismaSesion(state.sessionToken,state.sesionEpoch),allowed:window.YodAccessPolicy.canOpen(state.boards,'SYS-DESPACHO',state.role),epoch:state.sesionEpoch};},
    onTeardown:function(){if(despachoTeam)despachoTeam.teardown();if(despachoPins)despachoPins.clear();if(despachoConversation)despachoConversation.clear();if(state.loadPlan)state.loadPlan.clearSelection();},
    revalidate:function(){loadIdentity();}
  });
  if(window.YodDespachoTransport)window.YODCaseTransport=window.YodDespachoTransport.create({
    endpoint:PORTERO_ORIGINAL,
    getSession:function(){return {ready:Boolean(state.sessionToken)&&mismaSesion(state.sessionToken,state.sesionEpoch),allowed:window.YodAccessPolicy.canOpen(state.boards,'SYS-DESPACHO',state.role),token:state.sessionToken,epoch:state.sesionEpoch};}
  });
  if(window.YodDespachoConversation)despachoConversation=window.YodDespachoConversation.bind({
    isAuthorized:function(){return despachoSection.isAuthorized();},
    getIframeWindow:function(){return despachoSection.getIframeWindow();},
    getEpoch:function(){return state.sesionEpoch;},
    getTransport:function(){return window.YODCaseTransport;},
    onSelection:function(id){
      if(!window.YodLoadConfig||!window.YodLoadConfig.enabled)return;
      var ep=state.sesionEpoch,frame=despachoSection.getIframeWindow();
      window.YodLoadPlanReady.then(function(plan){
        if(!plan||ep!==state.sesionEpoch||frame!==despachoSection.getIframeWindow()||!despachoSection.isAuthorized())return;
        state.loadPlan=plan;plan.setSession(ep);plan.select(id);
      });
    },
    scheduleRead:window.YodLoadConfig&&window.YodLoadConfig.enabled?function(method,payload,lane,run,isCurrent){
      var ep=state.sesionEpoch;
      return window.YodLoadPlanReady.then(function(plan){
        if(ep!==state.sesionEpoch||!isCurrent())throw Error('session_changed');
        if(!plan)return null;state.loadPlan=plan;plan.setSession(ep);
        return plan.readCase(method,payload,lane,run,isCurrent);
      });
    }:null,
    scheduleWrite:window.YodLoadConfig&&window.YodLoadConfig.enabled?function(method,payload,run,isCurrent){
      var ep=state.sesionEpoch;
      return window.YodLoadPlanReady.then(function(plan){
        if(ep!==state.sesionEpoch||!isCurrent())throw Error('session_changed');
        if(!plan)return null;state.loadPlan=plan;plan.setSession(ep);
        return plan.writeCase(method,payload,run,isCurrent,async function(){
          plan.invalidate();
          var readMethod=method==='enqueue'?'read':method==='recordVisit'?'readVisits':'readGoals';
          await plan.readCase(readMethod,{case_id:payload.case_id},'reconcile',async function(){
            if(!isCurrent())throw Error('session_changed');
            return {result:await window.YODCaseTransport[readMethod]({case_id:payload.case_id}),error:null};
          },isCurrent);
          notifyContinuityFrame();
        });
      });
    }:null
  });
  function notifyContinuityFrame(){
    if(despachoSection.isAuthorized())despachoSection.getIframeWindow()?.postMessage({type:'yod:data:changed',version:1},location.origin);
  }
  if(window.YodLoadConfig&&window.YodLoadConfig.enabled)window.YodLoadPlanReady.then(function(plan){
    if(!plan)return;
    window.YodContinuityWake=async function(){
      plan.invalidate();await loadIdentity();
      if(state.profileReady)notifyContinuityFrame();
    };
  });
  /* Equipo (bitácora Claude ↔ ChatGPT) se monta sólo cuando su adaptador del Portero esté
     instalado (docs/arquitectura/despacho-equipo.md). Hoy readTeam contesta «unavailable»:
     el botón abría una ventana que nunca cargaba y, encima, tapaba «Volver a la sala 3D»,
     el título del Entorno y los velos de los diálogos (barrido del Despacho, 10-nov-2026).
     Para encenderlo: EQUIPO_CONECTADO=true en el mismo PR que acredite el adaptador. */
  var EQUIPO_CONECTADO=false;
  if(EQUIPO_CONECTADO&&window.YodDespachoEquipoHost&&window.YODCaseTransport&&$('despachoEquipo')){
    despachoTeam=window.YodDespachoEquipoHost.create({
      container:$('despachoEquipo'),host:window,
      getAccess:function(){return {allowed:state.role==='admin'&&despachoSection.isAuthorized()&&mismaSesion(state.sessionToken,state.sesionEpoch),epoch:state.sesionEpoch};},
      transport:{
        read:function(){return window.YODCaseTransport.readTeam({});},
        write:function(intent){return window.YODCaseTransport.writeTeam(intent);},
        lookupReceipt:function(requestId){return window.YODCaseTransport.lookupTeamReceipt({request_id:requestId});}
      },
      loadMount:function(){return import('../despacho3d/equipo.mjs?v=20261217-sala-enlinea1').then(function(module){return module.mountTeamDesk;});},
      onError:function(){var status=$('despachoEquipoEstado');if(status)status.textContent='No se pudo abrir Equipo. Puedes volver a validar tu acceso.';}
    });
  }
  window.revisarPuertaDespacho=function(){despachoSection.refresh();if(despachoTeam)void despachoTeam.refresh();};
  addEventListener('hashchange',function(){if(despachoTeam)void despachoTeam.refresh();});
  addEventListener('pagehide',function(){if(despachoTeam)despachoTeam.teardown();});
  window.cerrarDespachoPrivado=function(){despachoSection.teardown();};
  if(window.YodDespachoChinches)despachoPins=window.YodDespachoChinches.bindDespachoChinches({
    isAuthorized:function(){return despachoSection.isAuthorized();},
    getIframeWindow:function(){return despachoSection.getIframeWindow();},
    getSessionEpoch:function(){return state.sesionEpoch;}
  });

  /* ══ Máscara del Embudo comercial ═══════════════════════════════════════
     Alejandro pidió que picarle NO lo saque del OS: una máscara de pantalla
     (como la revisión de decisiones) con la Sala de Edición lista para decidir.
     La Sala vive en el MISMO origen, así que entra con su sesión ya puesta. */
  // Las dos casas a la vez, a proposito: durante la mudanza la liga vieja sigue
  // llegando por el cascaron de redireccion y debe seguir contando como del embudo.
  var EMBUDO_URLS=['yodesarrollomx.github.io/aurum-board','yodesarrollomx.github.io/sala-edicion',
                   'yodesarrollomx.github.io/plan-potencial',
                   'tableros.yodesarrollo.mx/aurum-board','tableros.yodesarrollo.mx/sala-edicion',
                   'tableros.yodesarrollo.mx/plan-potencial',
                   'alexpueblag.github.io/aurum-board','alexpueblag.github.io/sala-edicion',
                   'alexpueblag.github.io/plan-potencial'];
  (function(){
    var mask=document.getElementById('embudoMask');if(!mask)return;
    var frame=document.getElementById('embudoFrame'),load=document.getElementById('embudoLoad'),
        tabs=document.getElementById('embudoTabs'),tit=document.getElementById('embudoMaskT'),
        abrir=document.getElementById('embudoAbrir'),pie=document.getElementById('embudoPie'),
        x=document.getElementById('embudoX'),ultimo=null,tOut=null,soltarFoco=null,vistaActual=null,
        bloqueado=false,esperandoAcceso=false,mkPrev=null;
    var PIE={sala:'La Sala guarda en su Sheet — tus decisiones no se quedan aquí.',
             metricas:'Números del CRM y de Meta · el cuello del embudo se ve aquí.',
             ppp:'El imán de leads · así lo ve quien llega por tus publicaciones.'};
    var CARGANDO='<i class="ti ti-loader-2 spin" style="font-size:26px"></i><span>Abriendo…</span>';
    // Métricas del embudo es aurum-board (SYS-MARKETING): sin el código MK no se
    // carga el iframe. Fail-closed: mientras el canje no resuelve, tampoco abre.
    function mkOK(){return state.profileReady&&window.YodAccessPolicy.canOpen(state.boards,'SYS-MARKETING',state.role);}
    function ir(vista){
      var b=tabs.querySelector('[data-vista="'+vista+'"]');if(!b)return;
      tabs.querySelectorAll('.mask-tab').forEach(function(t){t.classList.toggle('on',t===b);});
      tit.textContent=b.dataset.t;pie.textContent=PIE[vista]||'';
      // «Abrir en pestaña aparte» debe abrir el tablero CON su marco: sin embed=1
      abrir.href=String(b.dataset.src||'').replace(/[?&]embed=1/,'').replace(/\?$/,'');
      clearTimeout(tOut);
      load.classList.remove('off');
      if(!state.profileReady){
        // llegando en frío (desde el menú de otro tablero) el acceso aún se valida:
        // no se dice «sin permiso» antes de tiempo; revisarPuertaEmbudo la reabre al validar
        bloqueado=true;esperandoAcceso=true;frame.src='about:blank';
        load.innerHTML='<i class="ti ti-loader-2 spin" style="font-size:26px"></i><span>Validando tu acceso…</span>';
        return;
      }
      esperandoAcceso=false;
      if(vista==='metricas'&&!mkOK()){
        bloqueado=true;frame.src='about:blank';   // se suelta el tablero anterior
        load.innerHTML='<i class="ti ti-shield-lock" style="font-size:26px"></i><span>Métricas del embudo no está incluida en los permisos de esta cuenta.</span>';
        return;
      }
      bloqueado=false;load.innerHTML=CARGANDO;
      // el iframe NO se refresca con Ctrl+Shift+R del OS: sin esto, Alejandro
      // veía versiones de la Sala de hace días aunque ya estuvieran corregidas
      // RELEVO DE LLAVE (3-sep): dentro de un marco, Safari puede darle al tablero
      // embebido un almacenamiento aparte; aunque él ya haya entrado, la Sala llega
      // sin llave. El OS (que sí la tiene, mismo origen) se la pasa por el #hash.
      var extra='';
      try{
        if(b.dataset.vista==='sala'){
          // UNA SOLA LLAVE: si la Sala no tiene la suya, va la credencial del OS.
          // El Sheet de la Sala la valida contra el Portero y decide el rol.
          var g=localStorage.getItem('sala_gas')||SALA_GAS;
          // 25-sep: la sesión de Google (la del Portero) va PRIMERO; la llave vieja de la Sala solo si no hay sesión
          var k=localStorage.getItem(TOKEN_KEY)||localStorage.getItem('sala_clave');
          var r=localStorage.getItem('sala_rol');
          if(g&&k) extra='#gas='+encodeURIComponent(g)+'&clave='+encodeURIComponent(k)+(r?'&rol='+encodeURIComponent(r):'');
        }
      }catch(_e){}
      frame.src=b.dataset.src+(b.dataset.src.indexOf('?')>-1?'&':'?')+'cb='+Date.now()+extra;
      // si el marco nunca dispara «load», el velo dejaba «Abriendo…» para siempre
      tOut=setTimeout(function(){load.textContent='No cargó · usa «abrir» aquí arriba';},12000);
    }
    // La Sala avisa cuando abre una capa (expediente, zoom): el marco vuelve arriba
    // para que la capa no quede fuera de vista si el OS estaba scrolleado (3-sep).
    // Sólo se escucha «sube el marco». La rama que sembraba la llave se retiró: aceptaba
    // el mensaje de cualquier origen y con eso se podía envenenar el GAS o robar la sesión.
    window.addEventListener('message',function(ev){
      if(ev.origin!==location.origin) return;
      try{ if(ev.data&&ev.data.tipo==='sala:arriba'){ mask.scrollTop=0; frame.scrollIntoView&&frame.scrollIntoView({block:'start'}); } }catch(_e){} });
    frame.addEventListener('load',function(){
      clearTimeout(tOut);
      if(bloqueado)return;               // el velo con el candado NO se destapa
      load.classList.add('off');
      // Esc sigue cerrando aunque el foco esté DENTRO del tablero embebido
      try{frame.contentDocument.addEventListener('keydown',function(e){if(e.key==='Escape'&&mask.classList.contains('open'))cerrar();});}catch(_e){}
    });
    var VISTAS={sala:1,metricas:1,ppp:1};
    function rutaCruda(){var m=/^#\/embudo\/([\w-]+)/.exec(location.hash||'');return m?m[1]:null;}
    function rutaDe(){var c=rutaCruda();return c&&VISTAS[c]?c:null;}
    // una subvista desconocida (#/embudo/loquesea) no deja la pantalla en blanco:
    // se corrige a #/embudo y se ve la sección de las tres puertas
    function normalizarHash(){var c=rutaCruda();if(c&&!VISTAS[c]){history.replaceState({},'','#/embudo');return true;}return false;}
    window.abrirEmbudo=function(vista,silencioso){
      vista=VISTAS[vista]?vista:'sala';
      var abierta=mask.classList.contains('open');
      if(abierta&&vistaActual===vista){if(window.pintarSeccionEmbudo)window.pintarSeccionEmbudo();return;}
      if(!abierta)ultimo=document.activeElement;
      mask.hidden=false;mask.classList.add('open');document.body.style.overflow='hidden';
      vistaActual=vista;
      ir(vista);if(!abierta)x.focus();
      if(!soltarFoco)soltarFoco=trapFocus(mask);
      // la mascara vive en la URL: el login de Google recarga la pagina y antes la mataba
      if(!silencioso&&rutaDe()!==vista) history.pushState({embudo:vista},'','#/embudo/'+vista);
      if(window.pintarSeccionEmbudo) window.pintarSeccionEmbudo();
    };
    function cerrar(silencioso){
      mask.classList.remove('open');mask.hidden=true;document.body.style.overflow='';
      clearTimeout(tOut);
      frame.src='about:blank';           // liberar el tablero al cerrar
      vistaActual=null;bloqueado=false;esperandoAcceso=false;
      if(soltarFoco){soltarFoco();soltarFoco=null;}
      if(ultimo&&ultimo.focus)ultimo.focus();
      // NO te regresa al Inicio: te deja parado EN Embudo comercial
      // replaceState (no push): con pushState, «Atrás» resucitaba la máscara recién cerrada
      if(!silencioso) history.replaceState({},'','#/embudo');
      pintarSeccionEmbudo();
    }
    function embudoAuth(){
      var sg=SALA_GAS,sk='';try{sg=localStorage.getItem('sala_gas')||SALA_GAS;sk=localStorage.getItem('sala_clave')||'';}catch(_e){}
      var tk=tokenActual();
      return {
        token:tk,
        altToken:(sk&&sk!==tk)?sk:'',
        role:state.role,
        profileReady:state.profileReady,
        canOpenMarketing:mkOK(),
        salaGas:sg,
        marketingSummary:state.marketingSummary,
        onListasUpdated:function(){pintarSalaListas();},
        onOpenClassic:function(v){if(window.abrirEmbudo)window.abrirEmbudo(v);}
      };
    }
    function syncEmbudoPila(){
      var ep=window.YodEmbudoPila,mountEl=document.getElementById('embudoPilaMount');
      if(!ep||!mountEl)return;
      var en=/^#\/embudo(\/|$)/.test(location.hash||'');
      if(en&&!rutaDe())ep.mount(mountEl,embudoAuth());
      else{ep.unmount();ep.updateAuth(embudoAuth());}
    }
    // el candado de Métricas se aplica también cuando la identidad llega tarde
    window.revisarPuertaEmbudo=function(){
      if(!state.profileReady&&mask.classList.contains('open')){cerrar(true);}
      var ok=mkOK(),mt=tabs.querySelector('[data-vista="metricas"]');
      if(mt)mt.hidden=state.profileReady&&!ok;
      // si la máscara abrió en frío (esperandoAcceso con «Validando tu acceso…»), al resolverse
      // la identidad reabre la vista activa sin recargar marcos que ya están cargados
      if(state.profileReady&&mask.classList.contains('open')&&esperandoAcceso&&vistaActual)ir(vistaActual);
      // solo se repinta cuando el permiso CAMBIÓ: si no, cada refresco recargaba el marco
      else if(ok!==mkPrev&&mask.classList.contains('open')&&vistaActual==='metricas')ir('metricas');
      // si se llegó por la ruta #/embudo/… y la máscara no quedó abierta, se abre ya
      var rv=rutaDe(); if(state.profileReady&&rv&&!mask.classList.contains('open'))window.abrirEmbudo(rv,true);
      mkPrev=ok;
      syncEmbudoPila();
    };
    // la sección del embudo: tablero integrado arriba + puertas clásicas debajo
    function pintarSeccionEmbudo(){
      var host=document.getElementById('seccionEmbudo'); if(!host) return;
      var enEmbudo=/^#\/embudo(\/|$)/.test(location.hash||'');
      host.hidden=!enEmbudo;
      document.querySelectorAll('.hero,.status-strip,#miInicio,#tablero,#pulso,#operacion,#modulos,#reconcile,#maquinas,#quick-section').forEach(function(sec){
        if(!sec)return;
        if(sec.id==='miInicio'){sec.hidden=enEmbudo||!sec.childElementCount;return;}
        sec.hidden=enEmbudo;
      });
      document.querySelectorAll('#nav-modules a').forEach(function(a){
        a.classList.toggle('activo', enEmbudo && /#\/embudo/.test(a.getAttribute('href')||''));
      });
      // Inicio deja de verse activo cuando estás en el Embudo
      var ini=document.querySelector('.nav-item[href="#inicio"],.nav-item[href="#"]');
      if(ini) ini.classList.toggle('nav-item-activo-off', enEmbudo);
      document.querySelectorAll('.sidebar .nav-item').forEach(function(a){
        if(/#inicio|^#$/.test(a.getAttribute('href')||'')) a.classList.toggle('activo-no', enEmbudo);
      });
      if(enEmbudo) window.scrollTo(0,0);
      pintarSalaListas();
      syncEmbudoPila();
      if(window.revisarPuertaDespacho)window.revisarPuertaDespacho();
    }
    window.pintarSeccionEmbudo=pintarSeccionEmbudo;
    addEventListener('hashchange',pintarSeccionEmbudo);
    normalizarHash();
    pintarSeccionEmbudo();
    x.addEventListener('click',function(){cerrar()});
    addEventListener('popstate',function(){normalizarHash();var v=rutaDe();if(v)window.abrirEmbudo(v,true);else if(mask.classList.contains('open'))cerrar(true)});
    addEventListener('hashchange',function(){normalizarHash();var v=rutaDe();if(v)window.abrirEmbudo(v,true);else if(mask.classList.contains('open'))cerrar(true)});
    if(rutaDe()) window.abrirEmbudo(rutaDe(),true);   // arranque en frio: aterriza EN la mascara
    mask.addEventListener('click',function(e){if(e.target.hasAttribute('data-cerrar'))cerrar();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&mask.classList.contains('open'))cerrar();});
    tabs.addEventListener('click',function(e){var b=e.target.closest('.mask-tab');
      if(b){ir(b.dataset.vista);history.replaceState({embudo:b.dataset.vista},'','#/embudo/'+b.dataset.vista)}});
  })();
  function esEmbudo(href){return EMBUDO_URLS.some(function(u){return String(href||'').indexOf(u)>-1;});}
  // cada puerta del embudo aterriza en LO SUYO (antes las tres caían en la Sala)
  function vistaDe(h){h=String(h||'');return /aurum-board/.test(h)?'metricas':/plan-potencial/.test(h)?'ppp':'sala';}
  (function(){var box=document.getElementById('nav-modules');if(!box)return;
    // el refresco en fondo puede REEMPLAZAR el <a> entre el pointerdown y el
    // pointerup: el click muere en el contenedor. Se captura el destino al
    // bajar el dedo y se navega al soltarlo — el DOM ya no importa.
    var pendiente=null;
    function baja(e){var a=e.target.closest('a[href]');if(a)pendiente=a.href;}
    function sube(e){if(!pendiente)return;var h=pendiente;pendiente=null;e.preventDefault();
      if(esEmbudo(h)){location.hash='#/embudo';return;}
      location.assign(h);}
    box.addEventListener('pointerdown',baja);box.addEventListener('mousedown',baja);box.addEventListener('touchstart',baja,{passive:true});
    box.addEventListener('pointerup',sube);box.addEventListener('mouseup',sube);
    box.addEventListener('click',function(e){var a=e.target.closest('a[href]');if(!a)return;e.preventDefault();
      if(esEmbudo(a.href)){location.hash='#/embudo';return;}
      if(!pendiente)location.assign(a.href);});
  })();
  function renderSidebarModules(){
    var box=$('nav-modules');if(!box)return;box.replaceChildren();
    if(!state.profileReady){var h=document.createElement('span');h.className='nav-loading';h.textContent=hayToken()?'Validando tu acceso…':'Inicia sesión para ver tus tableros';box.appendChild(h);if(window.pintarSeccionEmbudo)window.pintarSeccionEmbudo();return;}
    if(!state.modules.length){var e=document.createElement('span');e.className='nav-loading';e.textContent='Sin tableros disponibles';box.appendChild(e);if(window.pintarSeccionEmbudo)window.pintarSeccionEmbudo();return;}
    sidebarModules(state.modules,window.PortalCore.enabled).forEach(function(row){var n=sidebarNode(row);if(n)box.appendChild(n);});
    // el menú se repinta después del arranque en frío: sin esto, con #/embudo/sala
    // el lateral seguía marcando Inicio en vez de Embudo
    if(window.pintarSeccionEmbudo)window.pintarSeccionEmbudo();
  }

  /* Un tablero que ya vive en el código (destino, icono, códigos de acceso) pero
     al que NADIE dio de alta en la pestaña Portal del Control Maestro quedaba
     invisible: no salía en la rejilla ni en el buscador, aunque tu sesión tuviera
     su código. Eso obligaba a un paso manual en el Sheet por cada tablero nuevo.
     Aquí se le pone su fila de respaldo. OJO con la diferencia que importa: si el
     Sheet SÍ lo trae y dice visible='NO' o estado distinto de Activo, eso es una
     decisión de Dirección y se respeta tal cual — solo se rellena lo AUSENTE. */
  function conAltasNuevas(rows){
    var vistos={};(rows||[]).forEach(function(r){if(r&&r.system_id)vistos[r.system_id]=1;});
    (state.catalogIds||[]).forEach(function(id){if(id)vistos[id]=1;});
    var faltan=CAT_RESPALDO.filter(function(r){return !vistos[r.system_id];});
    return faltan.length?(rows||[]).concat(faltan):(rows||[]);
  }

  var _lastModulesFirma='';
  function renderModules(rows){
    var grid=$('module-grid');
    var firmaRows=conAltasNuevas(Array.isArray(rows)?rows:state.rawRows);
    // la firma lleva la fila COMPLETA: antes un cambio de estado/url/descripción en
    // el Sheet no repintaba (solo se firmaba id+título+url_override)
    var firma=state.profileReady+'|'+state.role+'|'+state.boards+'|'+JSON.stringify(firmaRows||[]);
    if(firma===_lastModulesFirma&&grid.children.length){state.rawRows=firmaRows;return;}
    _lastModulesFirma=firma;
    grid.replaceChildren();
    state.rawRows=firmaRows;
    if(!state.profileReady){state.modules=[];var waiting=document.createElement('div');waiting.className='empty-state';waiting.textContent=hayToken()?'Validando tu acceso…':'Inicia sesión para consultar tus módulos autorizados.';grid.appendChild(waiting);grid.setAttribute('aria-busy','false');$('module-count').textContent='—';renderSidebarModules();return;}
    state.modules=orderedModules(window.PortalCore.cleanRows(state.rawRows).filter(function(row){return Boolean(window.PortalCore.resolveUrl(row))&&window.YodAccessPolicy.canOpen(state.boards,row.system_id,state.role);}) );
    state.modules.forEach(function(row){var node=moduleNode(row);if(node)grid.appendChild(node);});
    if(!grid.children.length){var empty=document.createElement('div');empty.className='empty-state';empty.textContent='No hay módulos disponibles en Control Maestro.';grid.appendChild(empty);}
    // el contador dice DISPONIBLES: los que están en mantenimiento/revisión no cuentan
    grid.setAttribute('aria-busy','false');$('module-count').textContent=String(state.modules.filter(window.PortalCore.enabled).length);renderSidebarModules();buildSearch('');
  }

  function catalogoSinAcceso(){
    // El catálogo es una fuente independiente: su rechazo no revoca el canje
    // del Portero ni conserva filas antiguas. El respaldo sigue sus permisos.
    state.rawRows=[];state.catalogIds=null;state.catRetry=0;renderModules(CAT_RESPALDO);nombrarAccionesRapidas();
    setConnection('error','Catálogo sin acceso');$('updated-at').textContent='Lista de respaldo según tus permisos';
  }
  async function loadCatalog(){
    if(typeof cargadorActivo_==='function'&&cargadorActivo_())return loadCatalogConCargador_();
    if(!state.profileReady)return;
    var ep=state.sesionEpoch;var readRevision=state.loadPlan?state.loadPlan.revision():null;
    if(state.loading&&state.catalogEpoch===ep)return;state.catalogEpoch=ep;state.loading=true;$('refresh').disabled=true;var _mr=$('mobile-refresh');if(_mr)_mr.disabled=true;setConnection('','Actualizando');
    /* Arranque en frío de Apps Script: medido el 9-sep, la MISMA llamada tardó
       64.9 s la primera vez y 2 s las siguientes. Con 25 s fijos el primer
       intento se abortaba siempre y el OS abría en «Portero lento». El primer
       intento sigue corto (para que la pantalla no se sienta trabada) y el
       reintento espera lo que de verdad tarda un backend dormido. */
    var _limite=(state.catRetry||0)?LIMITE_FRIO_MS:LIMITE_MS;
    var controller=new AbortController();var timeout=setTimeout(function(){controller.abort();},_limite);
    try{
      var _tk='';try{_tk=localStorage.getItem(TOKEN_KEY)||'';}catch(_e){}
      var response=await fetch(CATALOG_ENDPOINT+(_tk?'&k='+encodeURIComponent(_tk):'')+'&cb='+Date.now(),{cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!mismaSesion(_tk,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
      if(!response.ok)throw new Error('HTTP '+response.status);var data=await response.json();
      if(!mismaSesion(_tk,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
      if(!data.ok||!Array.isArray(data.rows))throw new Error(data.error||'Respuesta incompleta');
      /* 9-sep-2026 · POR QUÉ CAMBIÓ ESTA GUARDA (el «Catálogo sin autenticar» eterno).
         Antes se daba por «no autenticado» cuando el catálogo llegaba con MENOS
         filas que la mejor lista conocida. Ese conteo mentía: la pestaña Portal
         del Sheet sirve 8 filas y el respaldo curado trae 10 (El Despacho y Real
         de Miramar viven en el código y nadie los dio de alta en el Sheet). Con
         la sesión perfectamente válida, 8 < 10 disparaba el aviso rojo y un
         reintento cada 15 s contra el backend, para siempre. Verificado el 9-sep
         contra el backend vivo: con la credencial contesta actor='SESSION' y 8
         filas; sin ella, actor='PUBLIC' y 2.
         Ahora se le pregunta al backend, que es quien sabe: él firma la respuesta
         con `actor`. Solo 'SESSION' confirma el canje de esta fuente; un actor
         ausente, desconocido o 'PUBLIC' exige usar el respaldo autorizado.
         Los tableros que el Sheet no trae los rellena conAltasNuevas(), no esta
         guarda: el largo de la lista dejó de ser un semáforo. */
      var _autenticado=data.actor==='SESSION';
      var _tokenVivo=!!_tk&&state.profileReady;
      if(_tokenVivo&&!_autenticado){
        catalogoSinAcceso();return;
      }
      state.catalogIds=Array.isArray(data.known_system_ids)?data.known_system_ids.filter(function(id){return typeof id==='string';}):null;
      state.catRetry=0;renderModules(data.rows);nombrarAccionesRapidas();$('updated-at').textContent=selloDato(data);setConnection('ok','En línea');
      // El catálogo solo se conserva en memoria de esta sesión.
    }catch(error){
      if(!mismaSesion(_tk,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
      if(rechazoAcceso(error)){catalogoSinAcceso();return;}
      state.catRetry=(state.catRetry||0)+1;
      if(state.catRetry<=REINTENTOS_MAX){setConnection('error','Portero lento · reintentando');$('updated-at').textContent='Reintentando en fondo';setTimeout(loadCatalog,REINTENTO_MS);}
      else{setConnection('error','Sin conexión');$('updated-at').textContent='No se pudo actualizar';}
      /* 9-sep-2026 · Antes, si Control Maestro no contestaba, la rejilla se quedaba
         VACÍA con un aviso: el OS entero se sentía caído aunque la sesión estuviera
         viva y los tableros siguieran ahí. Ahora, teniendo sesión, se pinta el mejor
         catálogo conocido (el último bueno de esta sesión, o el respaldo
         curado) y se dice de dónde salió. Los enlaces los sigue filtrando la lista de
         códigos de la sesión, y el muro real sigue siendo el backend de cada tablero:
         pintar la tarjeta no abre nada que no se pudiera abrir. */
      if(!state.modules.length){
        var _tk2='';try{_tk2=localStorage.getItem(TOKEN_KEY)||'';}catch(_e){}
        var _ant2=state.rawRows;
        if(!Array.isArray(_ant2))_ant2=[];
        var _mejor2=(_ant2.length>=CAT_RESPALDO.length)?_ant2:CAT_RESPALDO;
        if(_tk2&&state.profileReady){
          renderModules(_mejor2);nombrarAccionesRapidas();
          $('updated-at').textContent=(_mejor2===CAT_RESPALDO)?'Mostrando la lista de respaldo':'Mostrando el último catálogo bueno';
        }else{
          var grid=$('module-grid');grid.setAttribute('aria-busy','false');grid.innerHTML='<div class="empty-state">Control Maestro no respondió. Por seguridad no se habilitaron enlaces. Intenta actualizar de nuevo.</div>';
        }
      }
    }finally{clearTimeout(timeout);if(state.catalogEpoch===ep){state.loading=false;$('refresh').disabled=false;var _mr2=$('mobile-refresh');if(_mr2)_mr2.disabled=false;}}
  }

  /* ── El tablero cenital entra con los códigos de ESTA sesión ──
     Antes arrancaba solo (src fijo en el HTML) y enseñaba CRM, PPP, Miramar y
     Obra a quien no tiene esos códigos. Ahora el marco se monta hasta que el
     canje resuelve y le pasa boards/rol; el propio tablero apaga sus capas. */
  function montarTablero(){
    var f=$('board-frame'),aviso=$('board-locked');if(!f)return;
    var base=f.getAttribute('data-src')||'../tablero.html?embed=1';
    var url=base+(base.indexOf('?')>-1?'&':'?')+'boards='+encodeURIComponent(state.boards)+
            '&rol='+encodeURIComponent(state.role)+'&v='+TABLERO_V;
    if(f.getAttribute('src')!==url)f.setAttribute('src',url);
    f.hidden=false;if(aviso)aviso.classList.add('hidden');
  }
  function tableroSinSesion(){
    var f=$('board-frame'),aviso=$('board-locked'),t=$('board-locked-t');if(!f)return;
    f.removeAttribute('src');f.hidden=true;
    if(t)t.textContent='Inicia sesión para ver el tablero.';
    if(aviso)aviso.classList.remove('hidden');
  }
  function applyIdentity(data){
    state.role=String(data.rol||'vista').toLowerCase();state.boards=data.boards||'';state.profileReady=true;
    state.personName=String(data.nombre||'').trim();state.verifiedEmail=String(data.correo||'').trim().toLowerCase();
    var name=data.nombre||data.correo||'Equipo YOD';$('user-name').textContent=name;$('user-role').textContent=state.role;$('avatar').textContent=initials(name);$('first-name').textContent=name.split(/\s|@/)[0];$('access-status').textContent=state.role==='admin'?'Dirección':'Autorizado';
    var persona=state.role==='admin'?'direccion':'colaborador';
    document.documentElement.setAttribute('data-persona',persona);
    var chip=$('role-chip');chip.className='role-chip '+persona;chip.textContent=persona==='direccion'?'Dirección':'Colaborador';
    $('user-role').textContent=persona==='direccion'?'Dirección':'Colaborador';
    if(persona==='direccion'){$('hero-eyebrow').textContent='Centro de operación';$('hero-copy').textContent='Un solo acceso para entrar a la operación completa, sin mover ni duplicar la información de tus tableros.';}
    else{$('hero-eyebrow').textContent='Tu espacio de trabajo';$('hero-copy').textContent='Tus módulos y tus pendientes de la semana, en un solo lugar. Abre lo que necesites.';}
    document.querySelectorAll('.admin-only').forEach(function(el){el.classList.toggle('hidden',state.role!=='admin');});pintarMiInicio(data,persona);
    var visibleQuick=0;document.querySelectorAll('.quick-card[data-system-id]').forEach(function(el){var allowed=window.YodAccessPolicy.canOpen(state.boards,el.dataset.systemId,state.role);el.classList.toggle('hidden',!allowed);if(allowed)visibleQuick++;});$('quick-section').classList.toggle('hidden',visibleQuick===0);
    nombrarAccionesRapidas();
    // «Abrir tablero completo» de Operación semanal: sin el código TA, el encabezado
    // se queda (sostiene el mensaje de candado) pero la liga viva desaparece
    var opLink=document.querySelector('#operacion .section-link');
    if(opLink)opLink.classList.toggle('hidden',!window.YodAccessPolicy.canOpen(state.boards,'SYS-TAREAS',state.role));
    if(!enDespacho())montarTablero();
    if(window.revisarPuertaEmbudo)window.revisarPuertaEmbudo();
    if(window.revisarPuertaDespacho)window.revisarPuertaDespacho();
    if(state.rawRows.length)renderModules(state.rawRows);
  }
  // OTROS-6: las Acciones rápidas se llaman como el catálogo del Sheet (MOAC, PPP…);
  // si la fila aún no llegó, se conserva el texto que trae el HTML.
  function nombrarAccionesRapidas(){
    var filas=window.PortalCore.cleanRows(state.rawRows||[]);
    document.querySelectorAll('.quick-card[data-system-id]').forEach(function(el){
      var id=el.dataset.systemId,fila=null;
      filas.some(function(r){if(String(r.system_id||'')===id){fila=r;return true;}return false;});
      var t=fila&&String(fila.titulo_portal||'').trim();
      var strong=el.querySelector('strong');
      if(t&&strong)strong.textContent=t;
    });
  }
  function enDespacho(){return /^#\/despacho(?:[/?]|$)/.test(location.hash||'');}
  function iniciarInicioDiferido(){
    if(enDespacho()||!state.profileReady||state.sessionToken!==tokenActual())return;
    if(state.loadPlan)state.loadPlan.prioritizeHome();
    montarTablero();
    if(state.homeDataEpoch!==state.sesionEpoch)void startData(state.sessionToken);
  }
  function startData(token){
    if(enDespacho()&&!(window.YodLoadConfig&&window.YodLoadConfig.enabled))return Promise.resolve([]);
    var homeEpoch=state.sesionEpoch;state.homeDataEpoch=homeEpoch;
    var requests=[loadPulse(token)];
    if(window.YodAccessPolicy.hasCode(state.boards,'TA')||state.role==='admin')requests.push(coordinatedPortalLoad('operations',function(){return loadOperations(token);},enDespacho()?3:1,'operations'));else renderOperationsLocked();
    return Promise.allSettled(requests).then(function(results){
      if(state.sesionEpoch===homeEpoch&&results.some(function(r){return r.status==='rejected';}))state.homeDataEpoch=null;
      return results;
    });
  }
  function coordinatedPortalLoad(key,run,priority,origin){
    if(!(window.YodLoadConfig&&window.YodLoadConfig.enabled))return run();
    var token=state.sessionToken,ep=state.sesionEpoch;
    return window.YodLoadPlanReady.then(function(plan){
      if(!mismaSesion(token,ep))return;
      if(!plan)return run();state.loadPlan=plan;plan.setSession(ep);
      return plan.readPortal(key,run,function(){return mismaSesion(token,ep);},priority,origin);
    });
  }
  // El diagnóstico técnico del canje se traduce a una frase corta en español.
  var FRASE_CANJE={'canje:clave':'Acceso vencido · vuelve a entrar','canje:liga':'Acceso vencido · vuelve a entrar',
                   'canje:revocado':'Acceso retirado · pídelo de nuevo','canje:expirado':'Acceso vencido · vuelve a entrar',
                   'canje:sin-respuesta':'Google no contestó · toca ⟳','canje:timeout':'Google no contestó a tiempo · toca ⟳',
                   'canje:red':'No se pudo conectar con Google · reintentando',
                   'canje:http':'Google respondió con un error · reintentando',
                   'canje:formato':'Google devolvió una respuesta inesperada · reintentando'};
  function frasePendiente(d){return FRASE_CANJE[d]||'Sin validar · toca ⟳';}
  function loadIdentity(){
    var token=tokenActual(),old=state.identityFlight;
    if(old&&old.token===token&&old.epoch===state.sesionEpoch)return old.promise;
    var promise=loadIdentityOnce(),entry={token:token,epoch:state.sesionEpoch,promise:promise};
    state.identityFlight=entry;
    function done(){if(state.identityFlight===entry)state.identityFlight=null;}
    promise.then(done,done);return promise;
  }
  async function loadIdentityOnce(){
    if(typeof cargadorActivo_==='function'&&cargadorActivo_())return loadIdentityConCargador_();
    var token=tokenActual(),request=++state.identityRequest;
    // Si esta misma sesión ya fue validada en esta carga, revalidar en segundo
    // plano sin desmontar la identidad ni vaciar la pantalla. Un Portero lento
    // no equivale a cerrar sesión; una revocación real sí bloquea de inmediato.
    var yaValidada=Boolean(token)&&state.profileReady&&state.sessionToken===token;
    if(!yaValidada)bloquearSesion(Boolean(token));
    else setConnection('loading','Sesión activa · comprobando acceso');
    var ep=state.sesionEpoch;
    function vigente(){return request===state.identityRequest&&ep===state.sesionEpoch&&token===tokenActual();}
    if(!token){$('access-status').textContent='Requiere acceso';return;}
    $('access-status').textContent='Validando tu acceso…';
    try{
      var data=await canjearConRelevo_(token);
      if(!vigente())return;
      if(!data||data.ok!==true||data.token!==token||typeof data.rol!=='string'||!data.rol.trim()||typeof data.boards!=='string'){var diag='canje:'+((data&&data.error)||'sin-respuesta');var err=new Error(diag);err._diag=diag;throw err;}
      try{localStorage.removeItem('yod_canje_fail');}catch(_e){}
      state.canjeRetry=0;state.sessionToken=token;state.verifiedAt=Date.now();applyIdentity(data);
      var dataLoads=Promise.allSettled([coordinatedPortalLoad('catalog',loadCatalog,1,'catalog'),startData(token)]);
      // Identity must settle even when another tab owns background admission.
      if(!(window.YodLoadConfig&&window.YodLoadConfig.enabled))await dataLoads;
    }catch(err){
      if(!vigente())return;
      var d=(err&&err._diag)||'error';
      var LENTO={'canje:sin-respuesta':1,'canje:timeout':1,'canje:servidor':1,
                 'canje:token_red':1,'canje:red':1,'canje:http':1,'canje:formato':1,'error':1};
      var MUERTO={'canje:clave':1,'canje:liga':1,'canje:revocado':1,'canje:expirado':1};
      function reintentar(){
        state.canjeRetry=(state.canjeRetry||0)+1;
        // Mantener reintentos en segundo plano sin golpear al Portero sin límite
        // de frecuencia: 15, 30, 60, 120, 240 y máximo 300 segundos.
        var espera=Math.min(30000,REINTENTO_MS*Math.pow(2,Math.min(5,state.canjeRetry-1)));
        setTimeout(function(){if(request===state.identityRequest&&tokenActual()===token)loadIdentity();},espera);
      }

      // Una falla de red no revoca un token. Permitimos una gracia acotada para
      // datos YA validados en esta carga; después, ocultamos información privada
      // sin eliminar la credencial persistente ni pedir login nuevo.
      if(LENTO[d]&&yaValidada&&state.verifiedAt&&Date.now()-state.verifiedAt<5*60000){
        setConnection('error','Sesión activa · reconectando');
        $('access-status').textContent='Sesión activa · reintentando';
        reintentar();
        console.warn('[YOD OS] Portero temporalmente no disponible; se conserva la sesión validada:',d);
        return;
      }

      // Primera carga o gracia agotada: nada privado se muestra antes del canje.
      // La credencial sigue guardada para poder reconectar automáticamente.
      bloquearSesion();
      if(LENTO[d]){
        setConnection('error','Portero lento · reintentando');
        reintentar();
      }
      // Revocación/caducidad sí invalida el acceso. Se conserva el umbral de
      // tres respuestas definitivas para evitar borrar por una respuesta aislada.
      if(MUERTO[d]){
        var n=0;try{n=(parseInt(localStorage.getItem('yod_canje_fail')||'0',10)||0)+1;localStorage.setItem('yod_canje_fail',String(n));}catch(_e){}
        if(n>=3){try{localStorage.removeItem(TOKEN_KEY);localStorage.removeItem('yod_canje_fail');}catch(_e){}location.reload();return;}
      }
      $('user-role').textContent=LENTO[d]?'Reconectando…':'Sesión por validar';$('access-status').textContent=frasePendiente(d);
      console.warn('[YOD OS] identidad no validada:',d);
    }
  }

  function renderOperationsLocked(){var panel=$('operation-panel');panel.setAttribute('aria-busy','false');panel.innerHTML='<div class="operation-message"><i class="ti ti-shield-lock"></i><span>Operación semanal no está incluida en los permisos de esta cuenta.</span></div>';}
  function renderOperationsSinSesion(){var panel=$('operation-panel');if(!panel)return;panel.setAttribute('aria-busy','false');panel.innerHTML='<div class="operation-message"><i class="ti ti-lock"></i><span>Inicia sesión para ver tus tareas.</span></div>';}

  // Conciliación de identidad (solo Dirección): cruza los responsables del board
  // contra las personas de Accesos, para cazar los "cruces" — nombres del board
  // que no corresponden a ninguna cuenta, y personas sin tareas a su nombre.
  async function loadReconcile(token){
    var section=$('reconcile'),ep=state.sesionEpoch;if(!section||!mismaSesion(token,ep)||state.role!=='admin')return;
    try{
      var url=PORTERO_ORIGINAL+'?recurso=accesos-lista&k='+encodeURIComponent(token)+'&cb='+Date.now();
      var resp=await fetch(url,{cache:'no-store',credentials:'omit'});var data=await resp.json();
      if(!mismaSesion(token,ep)||state.role!=='admin'||!data||!data.ok||!Array.isArray(data.usuarios))return;
      var personas=data.usuarios.filter(function(u){return String(u.estado||'').toLowerCase()==='activo';});
      var tasks=state.allTasks||[];
      var responsables=[];var vistos={};
      tasks.forEach(function(t){var r=String(t&&t.responsable||'').trim();if(r&&!vistos[r.toLowerCase()]){vistos[r.toLowerCase()]=1;responsables.push(r);}});
      // Responsables del board sin cuenta en Accesos
      var huerfanos=responsables.filter(function(r){return !personas.some(function(p){return window.YodOperations.isMine(r,p.nombre||p.correo);});});
      // Personas de Accesos (con TA) sin ninguna tarea a su nombre
      var conTA=personas.filter(function(p){var b=String(p.boards||'');return b.trim()==='*'||b.toUpperCase().split(/[,;| ]+/).indexOf('TA')>-1||String(p.rol||'').toLowerCase()==='admin';});
      var sinTareas=conTA.filter(function(p){return !responsables.some(function(r){return window.YodOperations.isMine(r,p.nombre||p.correo);});});
      renderReconcile(huerfanos,sinTareas,responsables.length,personas.length);
    }catch(e){/* silencioso: es una ayuda, no debe romper la home */}
  }
  function renderReconcile(huerfanos,sinTareas,nResp,nPers){
    var section=$('reconcile'),panel=$('reconcile-panel');if(!section||!panel)return;
    if(!huerfanos.length&&!sinTareas.length){
      section.classList.remove('hidden');
      panel.innerHTML='<div class="reconcile-ok"><i class="ti ti-circle-check"></i><span>Todo cuadra: los '+nResp+' responsables del tablero corresponden a personas en Accesos.</span></div>';
      return;
    }
    section.classList.remove('hidden');panel.replaceChildren();
    if(huerfanos.length){
      var b1=document.createElement('div');b1.className='reconcile-block warn';
      b1.innerHTML='<h3><i class="ti ti-alert-triangle"></i> Nombres en el tablero sin cuenta en Accesos</h3><p>Estas personas aparecen como «responsable» en tareas, pero su nombre no coincide con nadie en Accesos. No verán sus tareas en su resumen hasta que el nombre coincida (o se den de alta).</p>';
      var ul=document.createElement('div');ul.className='reconcile-chips';
      huerfanos.forEach(function(n){var c=document.createElement('span');c.className='reconcile-chip';c.textContent=n;ul.appendChild(c);});
      b1.appendChild(ul);panel.appendChild(b1);
    }
    if(sinTareas.length){
      var b2=document.createElement('div');b2.className='reconcile-block';
      b2.innerHTML='<h3><i class="ti ti-user-off"></i> Personas con acceso a Operación sin tareas a su nombre</h3><p>Tienen el tablero, pero no hay tareas donde el «responsable» coincida con su nombre. Puede ser normal, o que el nombre esté escrito distinto en el tablero.</p>';
      var ul2=document.createElement('div');ul2.className='reconcile-chips';
      sinTareas.forEach(function(p){var c=document.createElement('span');c.className='reconcile-chip muted';c.textContent=p.nombre||p.correo;ul2.appendChild(c);});
      b2.appendChild(ul2);panel.appendChild(b2);
    }
  }

  function taskDueLabel(task){var days=window.YodOperations.daysUntil(task);if(days==null)return {text:'Sin fecha',overdue:false};if(days<0)return {text:Math.abs(days)+' d vencida',overdue:true};if(days===0)return {text:'Vence hoy',overdue:false};return {text:'En '+days+' d',overdue:false};}
  function renderOperations(result){
    var panel=$('operation-panel'),summary=result.summary;panel.replaceChildren();panel.setAttribute('aria-busy','false');
    // Toggle: el resumen es TUYO por defecto (para todos, incluida Dirección); «Equipo» muestra todo.
    var scope=result.scope||'mias';
    var toggle=document.createElement('div');toggle.className='ops-scope';
    toggle.innerHTML='<button type="button" data-scope="mias" class="'+(scope==='mias'?'on':'')+'">Mis tareas</button><button type="button" data-scope="equipo" class="'+(scope==='equipo'?'on':'')+'">Todo el equipo</button>';
    toggle.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){if(state.opsScope===b.dataset.scope)return;state.opsScope=b.dataset.scope;renderOpsScoped(state._opsSource,state._opsUpdatedAt);});});
    panel.appendChild(toggle);
    // "Soy: [nombre]" — elige tu nombre del tablero para que el resumen sea tuyo.
    // Útil cuando entras como propietario/clave maestra (aún sin nombre personal).
    if(scope==='mias'&&(result.responsables||[]).length){
      var cur=result.personName||'';
      var opts=result.responsables.map(function(r){var me=window.YodOperations.isMine(r,cur);return '<option'+(me?' selected':'')+'>'+String(r).replace(/[&<>"]/g,'')+'</option>';}).join('');
      var who=document.createElement('div');who.className='ops-whoami'+(result.personGeneric?' ask':'');
      who.innerHTML='<i class="ti ti-user-circle"></i><span>Soy</span><select class="ops-whoami-sel" aria-label="Tu nombre en el tablero"><option value="">— elige tu nombre —</option>'+opts+'</select>';
      var sel=who.querySelector('select');
      sel.addEventListener('change',function(){try{if(sel.value)localStorage.setItem('yod_ops_me',sel.value);else localStorage.removeItem('yod_ops_me');}catch(e){}renderOpsScoped(state._opsSource,state._opsUpdatedAt);});
      panel.appendChild(who);
    }
    if(result.source==='cache'){var note=document.createElement('div');note.className='operation-note';note.innerHTML='<i class="ti ti-history"></i><span>Mostrando el último resumen guardado en este dispositivo. La consulta en vivo no respondió; abre el tablero para reintentar.</span>';panel.appendChild(note);}
    var metrics=document.createElement('div');metrics.className='operation-metrics';[['Abiertas',summary.open],['Vencidas',summary.overdue],['Próximos 7 días',summary.dueSoon],['En revisión',summary.review]].forEach(function(item){var box=document.createElement('div');box.className='operation-metric';var label=document.createElement('span');label.textContent=item[0];var value=document.createElement('strong');value.textContent=String(item[1]);box.append(label,value);metrics.appendChild(box);});panel.appendChild(metrics);
    var list=document.createElement('div');list.className='task-list';summary.priority.forEach(function(task){var row=document.createElement('div');row.className='task-row';var title=document.createElement('div');title.className='task-title';var strong=document.createElement('strong');strong.textContent=task.actividad||task.entregable||'Tarea sin título';var project=document.createElement('small');project.textContent=task.proyecto||task.empresa||'Sin proyecto';title.append(strong,project);var person=document.createElement('span');person.className='task-person';person.textContent=task.responsable||'Sin responsable';var status=document.createElement('span');status.className='task-status';status.textContent=window.YodOperations.normalizeStatus(task.estado);var dueInfo=taskDueLabel(task);var due=document.createElement('span');due.className='task-due'+(dueInfo.overdue?' overdue':'');due.textContent=dueInfo.text;row.append(title,person,status,due);list.appendChild(row);});
    if(!summary.priority.length){
      var empty=document.createElement('div');empty.className='operation-message';
      if(result.mine&&summary.total===0){
        empty.innerHTML='<i class="ti ti-user-question"></i><span>No encontramos tareas a tu nombre'+(result.totalEquipo?(' (el equipo tiene '+result.totalEquipo+'). Si esperabas ver las tuyas, revisa que tu nombre en Accesos coincida con el de «responsable» en el tablero.'):'.')+'</span>';
      }else if(result.mine){
        empty.textContent='No tienes tareas abiertas. Todo al día.';
      }else{
        empty.textContent='No hay tareas abiertas que requieran atención.';
      }
      list.appendChild(empty);
    }panel.appendChild(list);
  }
  // Quién soy para el filtro: un nombre elegido a mano (guardado en el dispositivo)
  // gana sobre el del canje. Sirve cuando entras como propietario/clave maestra y
  // el Portero aún no devuelve tu nombre real.
  function myName(){ try{ var o=localStorage.getItem('yod_ops_me'); if(o) return o; }catch(e){} return state.personName||''; }
  function nameIsGeneric(n){ n=String(n||'').toLowerCase(); return !n||n==='propietario'||n==='clave maestra'; }
  function uniqueResponsables(tasks){ var out=[],seen={}; (tasks||[]).forEach(function(t){var r=String(t&&t.responsable||'').trim();if(r&&!seen[r.toLowerCase()]){seen[r.toLowerCase()]=1;out.push(r);}}); return out.sort(); }

  // Pinta el resumen según el alcance elegido (mías/equipo), sin volver a pedir datos.
  function renderOpsScoped(source,updatedAt){
    state._opsSource=source;state._opsUpdatedAt=updatedAt;
    var all=state.allTasks||[];var scope=state.opsScope||'mias';
    var titulo=$('operation-title'),eyebrow=titulo&&titulo.closest('.section-head')?titulo.closest('.section-head').querySelector('.eyebrow'):null;
    var tasks,mine=false;var who=myName();
    if(scope==='mias'){
      tasks=window.YodOperations.tasksForPerson(all,who);mine=true;
      if(titulo)titulo.textContent='Tus tareas de la semana';if(eyebrow)eyebrow.textContent='Lo tuyo, primero';
    }else{
      tasks=all;
      if(titulo)titulo.textContent='Operación semanal · equipo';if(eyebrow)eyebrow.textContent='Todo el equipo';
    }
    renderOperations({tasks:tasks,summary:window.YodOperations.summarize(tasks),updatedAt:updatedAt,source:source,mine:mine,personName:who,personGeneric:nameIsGeneric(who),responsables:uniqueResponsables(all),totalEquipo:all.length,scope:scope});
  }
  async function loadOperations(token){
    var ep=state.sesionEpoch;var readRevision=state.loadPlan?state.loadPlan.revision():null;if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
    var panel=$('operation-panel');panel.setAttribute('aria-busy','true');
    var cached=state.opsCache;
    if(cached&&cached.ep===ep){state.allTasks=cached.tasks;renderOpsScoped('cache',cached.updatedAt);}
    try{
      var result=await window.YodOperations.load(token);
      if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
      // Una versión vieja del adaptador puede devolver caché sin dueño: no se usa.
      if(result.source==='cache')throw new Error(result.diag||'cache_sin_identidad');
      state.allTasks=Array.isArray(result.tasks)?result.tasks:[];
      state.opsCache={tasks:state.allTasks,updatedAt:result.updatedAt,ep:ep};
      if(state.role==='admin')loadReconcile(token);
      if(state.role==='admin')renderDecisions(state.allTasks,result.source);
      if(state.role==='admin'&&window.YodAtorados)window.YodAtorados.personas(state.allTasks);
      renderOpsScoped(result.source,result.updatedAt);marcaNuevo('SYS-TAREAS',state.allTasks.map(function(t){return [t.id,t.estado,t.actualizado||''];}));
    }catch(error){
      if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
      var diag=(error&&(error._diag||error.message))||'error';
      if(!rechazoAcceso(diag)&&cached&&cached.ep===ep){
        state.allTasks=cached.tasks;renderOpsScoped('cache',cached.updatedAt);
        if(state.role==='admin')renderDecisions(cached.tasks,'cache');return;
      }
      state.allTasks=[];state.opsCache=null;panel.setAttribute('aria-busy','false');
      panel.innerHTML='<div class="operation-message"><i class="ti ti-shield-lock"></i><span>No se pudo consultar Operación semanal con esta sesión. Vuelve a validar tu acceso o reintenta.</span></div>';
      if(state.role==='admin')renderPulseError('decision-card','decision-panel','Decisiones (MOAC)');
    }
  }

  /* ── Decisiones pendientes (proyecto "Decisiones" de MOAC) ──
     Convención del Centro de Decisión: Pendiente = esperando la palabra de
     Dirección; En proceso = ya decidida, en ejecución; Terminado = cerrada.
     La edad sale de "DESDE: AAAA-MM-DD" en las observaciones si existe. */
  function decisionAgeDays(task){
    var m=String(task&&(task.observaciones||task.obs||'')||'').match(/DESDE:\s*(\d{4})-(\d{2})-(\d{2})/i);
    if(!m)return null;
    var d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
    return Math.max(0,Math.round((Date.now()-d.getTime())/86400000));
  }
  function renderDecisions(tasks,source){
    var card=$('decision-card'),panel=$('decision-panel');if(!card||!panel)return;
    card.setAttribute('aria-busy','false');panel.replaceChildren();
    var all=(Array.isArray(tasks)?tasks:[]).filter(function(t){
      if(!t||/decisi/i.test(String(t.proyecto||''))===false)return false;
      var arch=t.archivada===true||String(t.archivada).toLowerCase()==='true'||t.borrada===true||String(t.borrada).toLowerCase()==='true';
      return !arch;
    });
    var porDecidir=all.filter(function(t){return window.YodOperations.normalizeStatus(t.estado)==='Pendiente';});
    var enEjecucion=all.filter(function(t){return window.YodOperations.normalizeStatus(t.estado)==='En proceso';});
    var ages=porDecidir.map(decisionAgeDays).filter(function(v){return v!=null;});
    var oldest=ages.length?Math.max.apply(null,ages):null;
    var grid=document.createElement('div');grid.className='pulse-metrics';
    grid.append(
      pulseMetric('Por decidir',String(porDecidir.length),porDecidir.length?'Te esperan en MOAC':'Nada pendiente',porDecidir.length?'alert':'positive'),
      pulseMetric('En ejecución',String(enEjecucion.length),'Decididas, en curso'),
      pulseMetric('La más vieja',oldest!=null?oldest+' d':'—',oldest!=null?'esperando desde entonces':'sin fecha registrada')
    );
    panel.appendChild(grid);
    if(porDecidir.length){
      var list=document.createElement('div');list.className='task-list';
      porDecidir.slice(0,3).forEach(function(t){
        var row=document.createElement('div');row.className='task-row';
        var title=document.createElement('div');title.className='task-title';
        var strong=document.createElement('strong');strong.textContent=t.actividad||t.entregable||'Decisión sin título';
        var age=decisionAgeDays(t);var small=document.createElement('small');small.textContent=age!=null?('esperando '+age+' días'):'sin fecha';
        title.append(strong,small);row.appendChild(title);list.appendChild(row);
      });
      panel.appendChild(list);
    }
    // el número de decisiones no puede parecer de hoy si salió del caché del equipo
    if(source==='cache'){
      var n=document.createElement('div');n.className='operation-note';
      n.innerHTML='<i class="ti ti-history"></i><span>Último resumen guardado en este dispositivo. La consulta en vivo no respondió.</span>';
      panel.appendChild(n);
    }
  }

  function pulseMetric(label,value,note,kind){var box=document.createElement('div');box.className='pulse-metric'+(kind?' '+kind:'');var name=document.createElement('span');name.textContent=label;var strong=document.createElement('strong');strong.textContent=value;box.append(name,strong);if(note){var small=document.createElement('small');small.textContent=note;box.appendChild(small);}return box;}
  function renderPulseError(cardId,panelId,label){var card=$(cardId),panel=$(panelId);card.setAttribute('aria-busy','false');panel.innerHTML='<div class="pulse-message"><i class="ti ti-cloud-off"></i><span>No se pudo consultar '+label+' en línea. Usa Actualizar para reintentar.</span></div>';}
  // Si el GAS contestó pero SIN saldo, se dice «—»: un $0 se lee como cifra real.
  function sinSaldo(result){return !!(result&&result.data)&&!(result.data.saldo&&result.data.saldo.monto!=null&&result.data.saldo.monto!=='');}
  function renderFinance(result){var card=$('finance-card'),panel=$('finance-panel'),s=result.summary,vacio=sinSaldo(result);card.setAttribute('aria-busy','false');panel.replaceChildren();var grid=document.createElement('div');grid.className='pulse-metrics';grid.append(pulseMetric('Saldo actual',vacio?'—':money(s.balance),vacio?'sin saldo registrado':(s.updatedAt||'Fuente: Flujo YOD')),pulseMetric('Pagos pendientes',money(s.payments),s.paymentsCount+' registrados'),pulseMetric('Ingresos esperados',money(s.income),s.incomeCount+' registrados'),pulseMetric('Saldo proyectado',vacio?'—':money(s.projected),vacio?'falta el saldo para calcularlo':'Saldo + ingresos − pagos',vacio?'':(s.projected<0?'negative':'positive')));panel.appendChild(grid);}
  function sinKpis(result){return !!(result&&result.data)&&!(result.data.kpis&&Object.keys(result.data.kpis).length);}
  function cifraMarketing(n){return Number.isFinite(n)?String(n):'—';}
  function tasaMarketing(n){return Number.isFinite(n)?percent(n)+' de leads':'Sin base para calcular';}
  function renderMarketing(result){var card=$('marketing-card'),panel=$('marketing-panel'),s=result.summary,vacio=sinKpis(result);state.marketingSummary=vacio?null:s;if(window.YodEmbudoPila&&window.YodEmbudoPila.setMarketing)window.YodEmbudoPila.setMarketing(state.marketingSummary);card.setAttribute('aria-busy','false');panel.replaceChildren();if(vacio){panel.innerHTML='<div class="pulse-message"><i class="ti ti-help-circle"></i><span>El CRM contestó sin cifras del periodo. No hay números que mostrar todavía.</span></div>';return;}var grid=document.createElement('div');grid.className='pulse-metrics';grid.append(pulseMetric('Leads',cifraMarketing(s.leads),s.period||'Periodo activo'),pulseMetric('Citas',cifraMarketing(s.appointments),tasaMarketing(s.appointmentRate)),pulseMetric('Clientes',cifraMarketing(s.clients),tasaMarketing(s.clientRate)),pulseMetric('Sin tocar 24 h',cifraMarketing(s.untouched24h),'Requieren seguimiento',s.untouched24h>0?'alert':''));panel.appendChild(grid);}
  async function loadFinance(token){
    var ep=state.sesionEpoch;var readRevision=state.loadPlan?state.loadPlan.revision():null;if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
    var c=pulseCacheRead('finance',token);
    if(c){renderFinance({summary:c.summary});marcarCache('finance-panel',c.ts);}
    try{var r=await window.YodFinance.load(token);if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;renderFinance(r);marcaNuevo('SYS-FLUJO',r.summary);if(!sinSaldo(r))pulseCacheWrite('finance',r.summary,token);}
    catch(error){if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;if(rechazoAcceso(error)){delete state.pulseCache.finance;c=null;}if(!c)renderPulseError('finance-card','finance-panel','Flujo');else marcarCacheFallo('finance-panel');}
  }
  async function loadMarketing(token){
    var ep=state.sesionEpoch;var readRevision=state.loadPlan?state.loadPlan.revision():null;if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;
    var c=pulseCacheRead('marketing',token);
    if(c){renderMarketing({summary:c.summary});marcarCache('marketing-panel',c.ts);}
    try{var r=await window.YodMarketing.load(token);if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;renderMarketing(r);marcaNuevo('SYS-MARKETING',r.summary);if(!sinKpis(r))pulseCacheWrite('marketing',r.summary,token);}
    catch(error){if(!mismaSesion(token,ep)||(state.loadPlan&&state.loadPlan.revision()!==readRevision))return;if(rechazoAcceso(error)){delete state.pulseCache.marketing;c=null;}if(!c)renderPulseError('marketing-card','marketing-panel','Embudo comercial');else marcarCacheFallo('marketing-panel');}
  }
  async function loadPulse(token){
    var ep=state.sesionEpoch;if(!mismaSesion(token,ep))return;
    var financeAllowed=state.role==='admin';var marketingAllowed=state.role==='admin'||window.YodAccessPolicy.hasCode(state.boards,'MK');
    var decisionsAllowed=state.role==='admin';
    // La matriz y El Despacho tienen codigo propio (MZ / DP): no cuelgan de admin,
    // asi una segunda cuenta puede verlos SIN abrirle Tesoreria ni MOAC.
    var despachoAllowed=window.YodAccessPolicy.canOpen(state.boards,'SYS-DESPACHO',state.role);
    $('finance-card').classList.toggle('hidden',!financeAllowed);$('marketing-card').classList.toggle('hidden',!marketingAllowed);$('decision-card').classList.toggle('hidden',!decisionsAllowed);$('despacho-card').classList.toggle('hidden',!despachoAllowed);$('pulso').classList.toggle('hidden',!financeAllowed&&!marketingAllowed&&!decisionsAllowed&&!despachoAllowed);
    if(window.revisarPuertaEmbudo)window.revisarPuertaEmbudo();   // misma regla MK para la pestaña Métricas
    // PLAN-04 · Tu palabra: las preguntas del Buzón (pestaña Decisiones), contestadas desde aquí por el Portero (os/tu-palabra.js)
    if(decisionsAllowed&&window.YodTuPalabra)window.YodTuPalabra.montar({token:token,portero:PORTERO_ORIGINAL,vigente:function(){return mismaSesion(token,ep);}});
    // PLAN-04 · Atorados: lo que lleva días sin moverse, de asistentes (Buzón, por el Portero) y personas (MOAC vencidas), en una lista (os/atorados.js)
    if(decisionsAllowed&&window.YodAtorados)window.YodAtorados.montar({token:token,portero:PORTERO_ORIGINAL,vigente:function(){return mismaSesion(token,ep);}});
    var requests=[];if(financeAllowed)requests.push(coordinatedPortalLoad('finance',function(){return loadFinance(token);},enDespacho()?3:1,'finance'));if(marketingAllowed)requests.push(coordinatedPortalLoad('marketing',function(){return loadMarketing(token);},enDespacho()?3:1,'marketing'));var results=await Promise.allSettled(requests);if(mismaSesion(token,ep)&&results.some(function(r){return r.status==='rejected';}))state.homeDataEpoch=null;
  }

  (function(){
    var t=document.getElementById('funnelToggle'),m=document.getElementById('funnelMenu');
    if(!t||!m)return;
    function cerrar(){m.hidden=true;t.setAttribute('aria-expanded','false');}
    t.addEventListener('click',function(e){e.stopPropagation();var abre=m.hidden;m.hidden=!abre;t.setAttribute('aria-expanded',String(abre));});
    document.addEventListener('click',function(e){if(!m.hidden&&!m.contains(e.target)&&e.target!==t)cerrar();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')cerrar();});
  })();

  function searchText(value){return safeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();}
  function buildSearch(query){
    var box=$('search-results');box.replaceChildren();var term=searchText(query);
    var matches=state.modules.filter(function(row){return !term||searchText([moduleTitle(row),row.titulo_portal,row.descripcion_portal,row.audiencia,(window.YodAccessPolicy.systemCodes[row.system_id]||[]).join(' ')].join(' ')).includes(term);});
    // el buscador respeta a Control Maestro igual que las tarjetas: lo que está en
    // Mantenimiento/Revisión aparece, dice por qué, y NO es enlace
    matches.forEach(function(row){
      var on=window.PortalCore.enabled(row),b=window.PortalCore.badge(row);
      var a=document.createElement(on?'a':'div');a.className='search-result';
      if(on){a.href=hrefDe(window.PortalCore.resolveUrl(row));a.rel='noopener';a.addEventListener('click',function(){try{$('search-dialog').close();}catch(_e){}});}
      else{a.setAttribute('aria-disabled','true');}
      a.innerHTML='<i class="ti ti-'+(ICONS[row.system_id]||'layout-dashboard')+'"></i>';
      var text=document.createElement('span');var strong=document.createElement('strong');strong.textContent=moduleTitle(row);
      var small=document.createElement('small');small.textContent=on?(safeText(row.audiencia)||'Equipo autorizado'):b.text;
      text.append(strong,small);a.appendChild(text);box.appendChild(a);
    });
    if(!matches.length){var empty=document.createElement('div');empty.className='empty-state';empty.textContent='No encontramos un módulo con ese nombre.';box.appendChild(empty);}
    var cuenta=$('search-count');
    if(cuenta)cuenta.textContent=matches.length===1?'1 resultado':(matches.length+' resultados');
  }

  function openSearch(){var dialog=$('search-dialog');if(!dialog.open)dialog.showModal();$('search-input').value='';buildSearch('');setTimeout(function(){$('search-input').focus();},0);}
  $('search-dialog').querySelector('form').addEventListener('submit',function(e){
    e.preventDefault();var first=$('search-results').querySelector('a[href]');if(first)first.click();
  });
  $('search-close').addEventListener('click',function(){$('search-dialog').close();});
  $('welcome-title').firstChild.textContent=greeting()+', ';
  // ⟳ también revalida la identidad: tras un fallo pasajero del canje el OS se
  // quedaba en «Sesión por validar» hasta recargar a mano.
  function refreshAll(){return loadIdentity();}
  $('refresh').addEventListener('click',refreshAll);var _mrb=$('mobile-refresh');if(_mrb)_mrb.addEventListener('click',refreshAll);$('search-trigger').addEventListener('click',openSearch);$('search-input').addEventListener('input',function(e){buildSearch(e.target.value);});var _lo=$('logout');if(_lo)_lo.addEventListener('click',cerrarSesion);
  document.addEventListener('keydown',function(e){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();}});
  // Cajón lateral en móvil (☰) — misma navegación que escritorio
  (function(){
    var shell=document.querySelector('.app-shell');var burger=$('menu-toggle');var scrim=$('nav-scrim');if(!shell)return;
    var lateral=document.querySelector('.sidebar'),soltar=null,disparador=null;
    // el cajón anuncia su estado y atrapa el foco: con Tab ya no te salías al
    // contenido que queda tapado detrás del velo
    function sync(){
      var a=shell.classList.contains('nav-open');
      if(lateral)lateral.inert=window.matchMedia('(max-width:900px)').matches&&!a;
      if(burger){burger.setAttribute('aria-expanded',String(a));burger.setAttribute('aria-label',a?'Cerrar menú':'Abrir menú');}
      if(a&&!soltar)soltar=trapFocus(lateral);
      if(!a&&soltar){soltar();soltar=null;if(disparador&&disparador.focus)disparador.focus();disparador=null;}
    }
    if(location.hash!=='#/despacho'&&window.matchMedia&&window.matchMedia('(max-width:900px)').matches){var seen=false;try{seen=sessionStorage.getItem('yod_drawer_seen')==='1';}catch(e){}if(!seen){shell.classList.add('nav-open');try{sessionStorage.setItem('yod_drawer_seen','1');}catch(e){}}}
    sync();
    function closeNav(){shell.classList.remove('nav-open');sync();}
    if(burger)burger.addEventListener('click',function(){disparador=burger;shell.classList.toggle('nav-open');sync();});
    if(scrim)scrim.addEventListener('click',closeNav);
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!document.querySelector('dialog[open]'))closeNav();});
    var nav=$('nav-modules');if(nav)nav.addEventListener('click',function(e){if(e.target.closest('.nav-item'))closeNav();});
    if(window.matchMedia){var mq=window.matchMedia('(min-width:901px)');mq.addEventListener('change',function(){closeNav();});}
  })();
  addEventListener('hashchange',iniciarInicioDiferido);
  addEventListener('popstate',iniciarInicioDiferido);
  // Al recargar se valida antes de consultar y mostrar datos.
  suscribirCargador_();
  loadIdentity();
  /* ── Entrar la clave DENTRO del tablero despierta al resto del OS ──
     Antes había que recargar a mano: el iframe guardaba la llave y el padre
     seguía en «Verificando acceso…». Dos avisos, ambos del mismo origen. */
  addEventListener('message',function(e){
    if(e.origin!==location.origin)return;
    if(!e.data||e.data.yodTablero!=='sesion')return;
    loadIdentity();
  });
  addEventListener('storage',function(e){
    if(e.key===TOKEN_KEY||e.key===null)loadIdentity();
  });
  addEventListener('focus',function(){if(state.sessionToken!==tokenActual())loadIdentity();});
  document.addEventListener('click',function(e){
    var a=e.target.closest('a[href]');if(!a)return;
    if(a.closest('#despacho-card')&&window.PortalCore.safeUrl(a.href,'SYS-DESPACHO')){e.preventDefault();location.hash='#/despacho';return;}
    if(a.closest('#embudoMask')||a.target==='_blank')return;
    if(esEmbudo(a.href)){e.preventDefault();if(a.closest('#funnelMenu')&&window.abrirEmbudo)window.abrirEmbudo(vistaDe(a.href));else location.hash='#/embudo';}
  },true);
})();

/* ── El tablero embebido dice cuánto mide; el marco se ajusta solo. ── */
addEventListener('message', function (ev) {
  if (ev.origin !== location.origin) return;                 // solo nuestro propio iframe
  var d = ev.data;
  if (!d || d.yodTablero !== 'alto') return;
  var f = document.getElementById('board-frame');
  var h = Number(d.alto);
  if (f && h > 200 && h < 4000) f.style.height = h + 'px';
});
