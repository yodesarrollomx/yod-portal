(function(root){
  'use strict';
  // Escena estática del mismo portal: no recibe sesión, rutas ni datos del OS.
  var FRAME_PATH='../despacho3d/index.html?v=20261217-sala-enlinea1';

  function stripOfficeParam(query){
    if(!query)return '';
    var parts=String(query).split('&'),kept=[];
    for(var i=0;i<parts.length;i++){
      var part=parts[i];
      if(!part)continue;
      var eq=part.indexOf('=');
      var key=(eq>=0?part.slice(0,eq):part).toLowerCase();
      if(key==='office')continue;
      kept.push(part);
    }
    return kept.join('&');
  }

  function normalizeOfficeLocation(win){
    if(!win||!win.location)return {changed:false,href:''};
    var loc=win.location;
    var rawPath=typeof loc.pathname==='string'?loc.pathname:'';
    var rawSearch=typeof loc.search==='string'?loc.search:'';
    var rawHash=typeof loc.hash==='string'?loc.hash:'';
    var isRetroPath=/\/despacho-retro(?:\/.*)?$/i.test(rawPath);
    var nextPath=isRetroPath?rawPath.replace(/\/despacho-retro(?:\/.*)?$/i,'/os/'):rawPath;
    var searchBody=rawSearch.charAt(0)==='?'?rawSearch.slice(1):rawSearch;
    var cleanSearchBody=stripOfficeParam(searchBody);
    var nextSearch=cleanSearchBody?'?'+cleanSearchBody:'';
    var nextHash=rawHash;
    var qIndex=rawHash.indexOf('?');
    if(qIndex>=0){
      var hashBase=rawHash.slice(0,qIndex);
      var hashQuery=rawHash.slice(qIndex+1);
      var cleanHashQuery=stripOfficeParam(hashQuery);
      nextHash=cleanHashQuery?hashBase+'?'+cleanHashQuery:hashBase;
    }
    if(isRetroPath&&!nextHash)nextHash='#/despacho';
    var changed=(nextPath!==rawPath)||(nextSearch!==rawSearch)||(nextHash!==rawHash);
    var nextRelative=nextPath+nextSearch+nextHash;
    var nextHref=(typeof loc.origin==='string'&&loc.origin&&loc.origin!=='null'?loc.origin:'')+nextRelative;
    if(changed){
      try{
        if(win.history&&typeof win.history.replaceState==='function'){
          win.history.replaceState(win.history.state||null,'',nextRelative||nextHref);
        }
      }catch(_e){}
    }
    return {changed:changed,pathname:nextPath,search:nextSearch,hash:nextHash,href:nextHref||nextRelative};
  }

  // O04 / R2-01: Limpieza defensiva estrictamente acotada al Despacho Retro y rutas de YOD OS/Despacho.
  // Nunca borra cachés ni rutas vecinas del mismo origen (p. ej. retroalimentacion-clientes-v1 u /otra-app/?office=retro).
  function parseUrlParts(raw){
    var s=String(raw||'');
    var schemeIdx=s.indexOf('://');
    if(schemeIdx>=0){
      var afterScheme=s.slice(schemeIdx+3);
      var slashIdx=afterScheme.indexOf('/');
      s=slashIdx>=0?afterScheme.slice(slashIdx):'/';
    }
    var hashIdx=s.indexOf('#');
    var hash=hashIdx>=0?s.slice(hashIdx):'';
    var beforeHash=hashIdx>=0?s.slice(0,hashIdx):s;
    var queryIdx=beforeHash.indexOf('?');
    var search=queryIdx>=0?beforeHash.slice(queryIdx):'';
    var pathname=queryIdx>=0?beforeHash.slice(0,queryIdx):beforeHash;
    return {pathname:pathname||'/',search:search,hash:hash};
  }
  function isDespachoOrOsPath(pathname){
    var p=String(pathname||'').toLowerCase();
    if(p==='/'||p==='/index.html'||p==='/os'||p==='/os/'||p==='/os/index.html')return true;
    if(p==='/yod-portal'||p==='/yod-portal/'||p==='/yod-portal/index.html'||p==='/yod-portal/os'||p==='/yod-portal/os/'||p==='/yod-portal/os/index.html')return true;
    if(/^\/(?:yod-portal\/)?despacho3d(?:\/|$)/.test(p))return true;
    return false;
  }
  function hasRetroOfficeParam(search,hash){
    var re=/(?:^|&)office=retro(?:&|$)/i;
    var sBody=search&&search.charAt(0)==='?'?search.slice(1):'';
    if(sBody&&re.test(sBody))return true;
    var h=String(hash||'');
    var qIdx=h.indexOf('?');
    if(qIdx>=0&&re.test(h.slice(qIdx+1)))return true;
    return false;
  }
  function isLegacyRetroCacheName(name){
    return /(?:^|[-_.:/])despacho-retro(?:$|[-_.:/])|^yod-despacho-retro/i.test(String(name||''));
  }
  function isLegacyRetroEntryUrl(rawUrl){
    var parts=parseUrlParts(rawUrl);
    if(/(?:^|\/)despacho-retro(?:\/|$)/i.test(parts.pathname))return true;
    return isDespachoOrOsPath(parts.pathname)&&hasRetroOfficeParam(parts.search,parts.hash);
  }
  function isLegacyRetroWorker(reg){
    if(!reg)return false;
    var urls=[
      reg.active&&reg.active.scriptURL,
      reg.installing&&reg.installing.scriptURL,
      reg.waiting&&reg.waiting.scriptURL,
      reg.scope
    ];
    for(var i=0;i<urls.length;i++){
      if(!urls[i])continue;
      if(/(?:^|\/)despacho-retro(?:\/|$)/i.test(parseUrlParts(urls[i]).pathname))return true;
    }
    return false;
  }
  function purgeLegacyRetroCaches(win){
    var tasks=[];
    var removedCaches=0,removedEntries=0,unregisteredWorkers=0;
    try{
      if(win&&win.caches&&typeof win.caches.keys==='function'){
        tasks.push(Promise.resolve(win.caches.keys()).then(function(names){
          return Promise.all((names||[]).map(function(name){
            if(isLegacyRetroCacheName(name)){
              return Promise.resolve(win.caches.delete(name)).then(function(ok){if(ok)removedCaches++;});
            }
            if(typeof win.caches.open!=='function')return null;
            return Promise.resolve(win.caches.open(name)).then(function(cache){
              if(!cache||typeof cache.keys!=='function')return null;
              return Promise.resolve(cache.keys()).then(function(reqs){
                return Promise.all((reqs||[]).map(function(req){
                  var u=String(req&&req.url?req.url:req||'');
                  if(isLegacyRetroEntryUrl(u)){
                    return Promise.resolve(cache.delete(req)).then(function(ok){if(ok)removedEntries++;});
                  }
                  return null;
                }));
              });
            });
          }));
        }).catch(function(){}));
      }
      if(win&&win.navigator&&win.navigator.serviceWorker&&typeof win.navigator.serviceWorker.getRegistrations==='function'){
        tasks.push(Promise.resolve(win.navigator.serviceWorker.getRegistrations()).then(function(regs){
          return Promise.all((regs||[]).map(function(reg){
            if(isLegacyRetroWorker(reg)&&typeof reg.unregister==='function'){
              return Promise.resolve(reg.unregister()).then(function(ok){if(ok)unregisteredWorkers++;});
            }
            return null;
          }));
        }).catch(function(){}));
      }
    }catch(_e){}
    return Promise.all(tasks).then(function(){
      return {removedCaches:removedCaches,removedEntries:removedEntries,unregisteredWorkers:unregisteredWorkers};
    });
  }

  function create(options){
    var win=options.window,doc=options.document,host=doc.getElementById('seccionDespacho'),
        canvas=doc.getElementById('despachoCanvas'),status=doc.getElementById('despachoEstado'),
        open=doc.getElementById('despachoAbrir'),
        frame=null,mountedEpoch=null,suspended=false,recoveringFromHistory=false;
    if(!host||!canvas||!status||!open)throw new Error('Sección Despacho incompleta');
    normalizeOfficeLocation(win);
    void purgeLegacyRetroCaches(win);
    function active(){return normalizeOfficeLocation(win).hash==='#/despacho';}
    function access(){return options.readAccess();}
    function authorized(){var a=access();return !suspended&&active()&&a.ready===true&&a.allowed===true;}
    function teardown(){
      var tools=doc.getElementById('despachoTools');if(tools)tools.removeAttribute('open');
      if(frame){frame.removeAttribute('src');frame.remove();frame=null;}
      mountedEpoch=null;
      if(options.onTeardown)options.onTeardown();
    }
    function paint(){
      normalizeOfficeLocation(win);
      var a=access(),on=active(),ok=authorized(),scene=options.renderScene?options.renderScene()!==false:true;
      canvas.hidden=!scene;
      host.hidden=!on;
      if(on)doc.body.setAttribute('data-workspace-route','despacho');else doc.body.removeAttribute('data-workspace-route');
      doc.querySelectorAll('#nav-modules a').forEach(function(link){if(link.getAttribute('href')==='#/despacho')link.classList.toggle('activo',on);});
      var home=doc.querySelector('.nav-item[href="#inicio"]');
      var internal=on||/^#\/embudo(\/|$)/.test(win.location.hash||'');
      if(home){home.classList.toggle('nav-item-activo-off',internal);home.classList.toggle('activo-no',internal);}
      open.hidden=!ok||!scene;
      if(!ok){
        teardown();open.removeAttribute('href');
        status.hidden=false;status.textContent=a.ready?'El Despacho no está incluido en los permisos de esta cuenta.':'Valida tu acceso a YOD OS para abrir El Despacho.';
        return;
      }
      if(!scene){
        if(frame)teardown();
        open.removeAttribute('href');status.hidden=true;return;
      }
      open.href=FRAME_PATH;
      if(frame&&mountedEpoch!==a.epoch)teardown();
      if(!frame){
        status.hidden=false;status.textContent='Abriendo la oficina…';
        frame=doc.createElement('iframe');
        frame.id='despachoFrame';frame.title='El Despacho · oficina 3D';
        frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('allow','fullscreen; microphone; autoplay');
        var current=frame;
        frame.addEventListener('load',function(){if(frame===current&&authorized())status.hidden=true;});
        frame.setAttribute('src',FRAME_PATH+(recoveringFromHistory?'&office_recovery=history':''));canvas.appendChild(frame);mountedEpoch=a.epoch;recoveringFromHistory=false;
      }
    }
    open.addEventListener('click',function(event){if(!authorized()){event.preventDefault();paint();}});
    win.addEventListener('hashchange',paint);win.addEventListener('popstate',paint);
    // Una página congelada no conserva un marco autorizado entre personas.
    win.addEventListener('pagehide',function(){suspended=true;teardown();});
    win.addEventListener('pageshow',function(e){if(e.persisted){suspended=false;recoveringFromHistory=true;if(options.revalidate)options.revalidate();else teardown();}});
    paint();
    return Object.freeze({refresh:paint,teardown:teardown,isAuthorized:authorized,getIframeWindow:function(){return frame&&authorized()&&mountedEpoch===access().epoch?frame.contentWindow:null;}});
  }
  root.YodDespachoSection=Object.freeze({create:create,normalizeOfficeLocation:normalizeOfficeLocation,purgeLegacyRetroCaches:purgeLegacyRetroCaches});
})(typeof globalThis!=='undefined'?globalThis:this);
