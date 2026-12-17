(function(root){
  'use strict';
  var ENDPOINT='https://script.google.com/macros/s/AKfycbztAKA7K5QwO6k45PqjixYLNppLypzCpoz2KvNIkML8kciBLZVKKoais8__0DnYuEQQOg/exec';

  function number(value){
    if(typeof value==='number')return Number.isFinite(value)?value:null;
    if(typeof value!=='string')return null;
    var raw=value.trim().replace(/^(?:MXN\s*)?\$?\s*/i,'');
    if(!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw))return null;
    var parsed=Number(raw.replace(/,/g,''));
    return Number.isFinite(parsed)?parsed:null;
  }
  function rate(n,d){return n!==null&&d>0?n/d:null;}
  function normalizeAutoPpp(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    return {
      activo:raw.activo===true,
      periodo:String(raw.periodo||''),
      citas_total:number(raw.citas_total),
      citas_calendar:number(raw.citas_calendar),
      citas_con_grabacion:number(raw.citas_con_grabacion),
      cierres_total:number(raw.cierres_total),
      cierres_flujo:number(raw.cierres_flujo),
      cierres_facturas:number(raw.cierres_facturas),
      ultima_sincronizacion:String(raw.ultima_sincronizacion||''),
      fuentes:Array.isArray(raw.fuentes)?raw.fuentes.map(function(x){return String(x||'');}).filter(Boolean):[]
    };
  }
  function summarize(data){
    data=data&&typeof data==='object'?data:{};var kpis=data.kpis||{},spend=data.gasto||{};
    var leads=number(kpis.leads),appointments=number(kpis.citas),clients=number(kpis.clientes),spendCurrent=number(spend.semana_actual);
    return {leads:leads,appointments:appointments,clients:clients,untouched24h:number(kpis.nuevos_sin_tocar_24h),spend:spendCurrent,costPerLead:rate(spendCurrent,leads),appointmentRate:rate(appointments,leads),clientRate:rate(clients,leads),period:data.meta&&data.meta.periodo||'',autoPpp:normalizeAutoPpp(data.auto_ppp)};
  }
  async function load(token){
    if(!token)throw new Error('sin_sesion');
    var url=ENDPOINT+'?recurso=board&k='+encodeURIComponent(token)+'&cb='+Date.now();
    // Sin límite de tiempo la tarjeta se quedaba en "Consultando…" para siempre.
    var controller=(typeof AbortController!=='undefined')?new AbortController():null;
    var timer=controller?setTimeout(function(){controller.abort();},12000):null;
    try{
      var response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller?controller.signal:undefined});
      if(!response.ok)throw new Error('HTTP '+response.status);
      var data=await response.json();if(!data||data.error)throw new Error(data&&data.error||'marketing');
      // Sin KPIs no hay dato: falla cerrado en vez de pintar ceros como reales.
      if(!data.kpis||typeof data.kpis!=='object')throw new Error('formato_inesperado');
      return {data:data,summary:summarize(data),updatedAt:new Date()};
    }finally{if(timer)clearTimeout(timer);}
  }
  root.YodMarketing=Object.freeze({load:load,summarize:summarize});
})(typeof globalThis!=='undefined'?globalThis:this);
