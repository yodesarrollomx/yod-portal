(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.PortalCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* Cada destino acepta DOS bases: la casa nueva y la vieja. No es redundancia —
     este mapa se usa como allowlist de prefijo (ver safeByManifest), y el Sheet
     Control Maestro se actualiza en otro momento que el codigo. Con una sola base,
     el que quede desfasado deja TODAS las tarjetas en "URL invalida" y el portal
     amanece vacio. La primera de cada par es la canonica: la que se usa cuando el
     Sheet no trae url. Mismo patron que SITE_BASES en el GAS de potenciales. */
  var DESTINATIONS=Object.freeze({
    /* El Despacho: la pantalla de trabajo de Direccion. Tablero normal de la casa
       (repo + Pages + Portero + el Apps Script del board), no un artifact. */
    'SYS-DESPACHO':[
      'https://yodesarrollomx.github.io/yod-portal/os/#/despacho',
      'https://yod-portal.pages.dev/os/#/despacho',
      'https://yodesarrollomx.github.io/yod-despacho/',
      'https://tableros.yodesarrollo.mx/yod-despacho/'
    ],
    'SYS-CONTROL':['https://docs.google.com/spreadsheets/d/1E_89GQBnOmwv5Nej2B-QEkAdVnFYQbBVQUffHWwI7Vk/'],
    'SYS-POTENCIALES':[
      'https://yodesarrollomx.github.io/potenciales-yod/',
      'https://tableros.yodesarrollo.mx/potenciales-yod/',
      'https://alexpueblag.github.io/potenciales-yod/'
    ],
    'SYS-MERCADO':[
      'https://yodesarrollomx.github.io/yod-portal/mercado/hermosillo-2020-2030/',
      'https://tableros.yodesarrollo.mx/yod-portal/mercado/hermosillo-2020-2030/',
      'https://alexpueblag.github.io/yod-portal/mercado/hermosillo-2020-2030/'
    ],
    /* PPP 2 (CHG-PPP2-20261112): página aparte dentro de potenciales-yod. */
    'SYS-PPP2':[
      'https://yodesarrollomx.github.io/potenciales-yod/ppp2.html',
      'https://tableros.yodesarrollo.mx/potenciales-yod/ppp2.html',
      'https://alexpueblag.github.io/potenciales-yod/ppp2.html'
    ],
    'SYS-TRACK':[
      'https://yodesarrollomx.github.io/yod-portal/track-codesarrollos.html',
      'https://tableros.yodesarrollo.mx/yod-portal/track-codesarrollos.html',
      'https://alexpueblag.github.io/yod-portal/track-codesarrollos.html'
    ],
    'SYS-MIRAMAR':[
      'https://yodesarrollomx.github.io/real-miramar-board/',
      'https://tableros.yodesarrollo.mx/real-miramar-board/',
      'https://alexpueblag.github.io/real-miramar-board/'
    ],
    'SYS-TAREAS':[
      'https://yodesarrollomx.github.io/board-aurum/',
      'https://tableros.yodesarrollo.mx/board-aurum/',
      'https://alexpueblag.github.io/board-aurum/'
    ],
    'SYS-FLUJO':[
      'https://yodesarrollomx.github.io/board-flujo-yod/',
      'https://tableros.yodesarrollo.mx/board-flujo-yod/',
      'https://alexpueblag.github.io/board-flujo-yod/'
    ],
    'SYS-INTERIORES':[
      'https://yodesarrollomx.github.io/interiores-aurum/',
      'https://tableros.yodesarrollo.mx/interiores-aurum/',
      'https://alexpueblag.github.io/interiores-aurum/'
    ],
    'SYS-INVERSION':[
      'https://yodesarrollomx.github.io/yodesarrollo-board/brokers.html',
      'https://yodesarrollomx.github.io/yodesarrollo-board/',
      'https://tableros.yodesarrollo.mx/yodesarrollo-board/',
      'https://alexpueblag.github.io/yodesarrollo-board/'
    ],
    'SYS-MARKETING':[
      'https://yodesarrollomx.github.io/aurum-board/',
      'https://tableros.yodesarrollo.mx/aurum-board/',
      'https://alexpueblag.github.io/aurum-board/'
    ],
    /* Obra vive en obra.html de este mismo repo (motor multi-obra: Casa Alysa y las
       que sigan). El destino anterior era el repo yod-obra, que se retiro el 2026-07-30
       por traer su secreto de escritura en el bundle y la nomina en un data.json publico. */
    'SYS-OBRA':[
      'https://yodesarrollomx.github.io/yod-portal/obra.html',
      'https://tableros.yodesarrollo.mx/yod-portal/obra.html',
      'https://alexpueblag.github.io/yod-portal/obra.html'
    ]
  });
  var TRACK_DESTINATIONS=Object.freeze({
    'PRJ-RM':[
      'https://yodesarrollomx.github.io/real-miramar-board/',
      'https://tableros.yodesarrollo.mx/real-miramar-board/',
      'https://alexpueblag.github.io/real-miramar-board/'
    ],
    'PRJ-ALYSA':[
      'https://yodesarrollomx.github.io/yod-portal/track-alysa.html',
      'https://tableros.yodesarrollo.mx/yod-portal/track-alysa.html',
      'https://alexpueblag.github.io/yod-portal/track-alysa.html'
    ],
    'PRJ-MARIA':[
      'https://yodesarrollomx.github.io/yod-portal/track-maria.html',
      'https://tableros.yodesarrollo.mx/yod-portal/track-maria.html',
      'https://alexpueblag.github.io/yod-portal/track-maria.html'
    ]
  });
  function esc(value){return String(value==null?'':value).replace(/[&<>'"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c];});}
  function state(value){return String(value||'').trim().toLowerCase();}
  function safeByManifest(value,id,manifest){var bases=manifest[String(id||'')];if(!value||!bases||!bases.length)return '';try{var u=new URL(String(value)),href=u.href;if(u.protocol!=='https:')return '';for(var i=0;i<bases.length;i++){if(href.indexOf(bases[i])===0)return href;}return '';}catch(_error){return '';}}
  function safeUrl(value,systemId){return safeByManifest(value,systemId,DESTINATIONS);}
  function safeTrackUrl(value,projectId){return safeByManifest(value,projectId,TRACK_DESTINATIONS);}
  // Resuelve el destino: la URL del Sheet debe coincidir con el allowlist. Si viene vacía,
  // cae al manifiesto fijo; una URL explícita inválida nunca se sustituye silenciosamente.
  function resolveUrl(row){var value=row&&row.url;return value?safeUrl(value,row&&row.system_id):((DESTINATIONS[String(row&&row.system_id||'')]||[])[0]||'');}
  function resolveTrackUrl(row){return safeTrackUrl(row&&row.url,row&&row.project_id)||(TRACK_DESTINATIONS[String(row&&row.project_id||'')]||[])[0]||'';}
  // Control Maestro gobierna también la disponibilidad: solo Activo abre. Los estados
  // Mantenimiento/Revisión se muestran, pero no se convierten en enlaces.
  function safeThumb(value){var v=String(value||'');return /^thumbs\/[a-z0-9._-]+$/i.test(v)?v:'thumbs/track.svg';}
  function safeIcon(value){var v=String(value||'').toLowerCase();return /^[a-z0-9-]+$/.test(v)?v:'layout-dashboard';}
  function enabled(row){return state(row&&row.estado)==='activo'&&Boolean(resolveUrl(row));}
  function badge(row){
    if(enabled(row))return {cls:'active',icon:'arrow-up-right',text:'Abrir'};
    var s=state(row.estado);
    if(s==='activo'&&!safeUrl(row&&row.url,row&&row.system_id)&&row&&row.url)return {cls:'maintenance',icon:'alert-triangle',text:'URL inválida'};
    if(s==='mantenimiento')return {cls:'maintenance',icon:'shield-lock',text:'Mantenimiento'};
    if(s==='revisión'||s==='revision')return {cls:'review',icon:'clipboard-check',text:'En revisión'};
    return {cls:'soon',icon:'clock',text:'Próximamente'};
  }
  function card(row){
    var on=enabled(row),b=badge(row),id='portal-'+String(row.system_id||'modulo').replace(/[^a-z0-9_-]/gi,'-');
    var open=on?'<a class="card link active" href="'+esc(resolveUrl(row))+'" target="_blank" rel="noopener" data-system-id="'+esc(row.system_id)+'" aria-labelledby="'+id+'">':'<article class="card disabled state-'+esc(b.cls)+'" data-system-id="'+esc(row.system_id)+'" aria-labelledby="'+id+'">';
    var close=on?'</a>':'</article>';
    return open+'<div class="thumb '+(on?'':'soon')+'"><img src="'+esc(safeThumb(row.miniatura))+'" alt="" aria-hidden="true"></div><div class="body"><div class="row"><span class="ic" aria-hidden="true"><i class="ti ti-'+esc(safeIcon(row.icono))+'"></i></span><span class="badge '+esc(b.cls)+'"><i class="ti ti-'+esc(b.icon)+'" aria-hidden="true"></i>'+esc(b.text)+'</span></div><h2 class="ttl" id="'+id+'">'+esc(row.titulo_portal)+'</h2><p class="desc">'+esc(row.descripcion_portal)+'</p><p class="who"><b>Para:</b> '+esc(row.audiencia)+'</p></div>'+close;
  }
  function cleanRows(rows){return (Array.isArray(rows)?rows:[]).filter(function(r){return r&&state(r.visible)==='si'&&r.system_id;}).sort(function(a,b){return Number(a.orden)-Number(b.orden);});}
  return Object.freeze({destinations:DESTINATIONS,trackDestinations:TRACK_DESTINATIONS,state:state,safeUrl:safeUrl,safeTrackUrl:safeTrackUrl,resolveUrl:resolveUrl,resolveTrackUrl:resolveTrackUrl,safeIcon:safeIcon,safeThumb:safeThumb,enabled:enabled,badge:badge,card:card,cleanRows:cleanRows,escapeHtml:esc});
});
