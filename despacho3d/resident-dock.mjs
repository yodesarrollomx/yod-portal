import {avatarPresence} from './avatar-presence.mjs?v=m1705';

// Compact selection uses the same authorized catalog and opening path as avatar clicks.
export function mountResidentDock({win=window,doc=document}={}){
 const api=win.YodResidentAgents;if(!api||typeof api.getAuthorizedProfiles!=='function'||typeof api.subscribeAuthorizedProfiles!=='function'||doc.getElementById('resident-dock'))return null;
 const root=doc.createElement('nav');root.id='resident-dock';root.setAttribute('aria-label','Elegir autón del despacho');
 const cards=doc.createElement('div');cards.className='resident-dock-cards';
 const notice=doc.createElement('p');notice.className='resident-dock-notice';notice.setAttribute('role','status');
 root.append(cards,notice);doc.getElementById('workspace')?.append(root);
 let room=null,offRoom=null;
 let disposed=false,busy=null,epoch=0,voicePhase='idle',key='',overlay=false,catalogIds='';
 const profiles=()=>api.getAuthorizedProfiles().filter(p=>p&&p.entity_kind==='case'&&p.id===p.case_id);
 let catalogCases=[];
 const caseMetaFor=id=>{
  const sel=api.getSelection?.();
  if(sel?.case_id===id)return sel;
  const fromCatalog=catalogCases.find(c=>c?.case_id===id);
  if(fromCatalog)return fromCatalog;
  if(typeof api.getAuthorizedCases==='function'){const live=api.getAuthorizedCases().find(c=>c?.case_id===id);if(live)return live;}
  return null;
 };
 function talkCapability(profile,observation,presence){
  const meta=caseMetaFor(profile.case_id);
  const admission=presence?.admission||observation?.auton_status?.admission||profile?.auton_status?.admission||null;
  if(profile?.record_only===true||meta?.record_only===true)return {canTalk:false,reason:'Expediente de consulta sin motor de voz'};
  if(presence?.library_only===true||admission==='baja')return {canTalk:false,reason:'Autón en baja · solo biblioteca'};
  if(admission==='standby')return {canTalk:false,reason:'Autón en stand-by · voz no activa'};
  if(meta&&(meta.can_enqueue===false||meta.agent_ready===false))return {canTalk:false,reason:'Este puesto no tiene motor de voz habilitado'};
  if(profile?.can_enqueue===false||profile?.agent_ready===false)return {canTalk:false,reason:'Este puesto no tiene motor de voz habilitado'};
  return {canTalk:true,reason:''};
 }
 function paint(){
  if(disposed)return;
  const catalog=profiles(),selection=api.getSelection(),state=api.snapshot(),focused=doc.activeElement?.dataset?.dockCase;
  const observations=room?.snapshot?.()||[];
  const rows=catalog.map(p=>{
   const o=observations.find(x=>x.case_id===p.case_id)||null;
   const presence=avatarPresence({profile:p,observation:o});
   const talk=talkCapability(p,o,presence);
   const selected=p.case_id===selection?.case_id;
   const label=busy===p.case_id?'Abriendo…':presence?(presence.progress?presence.progress.ready+'/'+presence.progress.total+' para revisar':presence.label):selected?(voicePhase==='listening'?'Conversando':state.phase==='standby'?'Voz preparada':state.phase==='observe'?'Consulta':'Puesto seleccionado'):'Abrir puesto';
   const progressKey=presence?.progress?presence.progress.ready+'/'+presence.progress.total:null;
   return {p,o,presence,talk,selected,label,progressKey};
  });
  // G1: Signature MUST contain only visual/functional fields — NEVER checked_at, observed_at or raw timestamps.
  const signature=JSON.stringify([
   rows.map(({p,o,presence,talk,selected,label,progressKey})=>[
    p.case_id,p.name,selected,label,presence?.activity||null,progressKey,
    (o&&o.auton_status?.admission)||null,(o&&o.auton_status?.activity)||null,
    talk.canTalk,talk.reason
   ]),
   busy,voicePhase
  ]);
  root.hidden=overlay||!catalog.length;
  if(signature===key)return;key=signature;cards.replaceChildren();
  for(const {p,presence,talk,selected,label} of rows){const card=doc.createElement('div');card.className='resident-dock-card';const b=doc.createElement('button');b.type='button';b.dataset.dockCase=p.case_id;b.setAttribute('aria-pressed',String(selected));
   const symbol=doc.createElement('span');symbol.className='resident-dock-symbol';symbol.setAttribute('aria-hidden','true');symbol.textContent=p.name.slice(0,1).toUpperCase();
   const info=doc.createElement('span'),name=doc.createElement('b'),status=doc.createElement('small');name.textContent=p.name;
   status.textContent=label;
   if(presence){card.dataset.activity=presence.activity;status.title=presence.label+(presence.observed_at?' · Consultado '+new Date(presence.observed_at).toLocaleTimeString('es-MX'): '');}
   info.append(name,status);b.append(symbol,info);b.disabled=!!busy;
   b.addEventListener('click',()=>void pick(p.case_id));card.append(b);
   const speak=doc.createElement('button');speak.type='button';speak.className='resident-dock-talk';speak.textContent='Hablar';
   speak.disabled=!talk.canTalk||!!busy||!['idle','error'].includes(voicePhase);
   if(!talk.canTalk){speak.dataset.talkDisabled='true';speak.title=talk.reason;speak.setAttribute('aria-label','Hablar no disponible con '+p.name+': '+talk.reason);}
   else{speak.title='Hablar con '+p.name;speak.setAttribute('aria-label','Hablar con '+p.name);}
   speak.addEventListener('click',()=>void pick(p.case_id,true));card.append(speak);cards.append(card);
  }
  if(focused)cards.querySelectorAll('button').forEach(b=>{if(b.dataset.dockCase===focused)b.focus({preventScroll:true});});
 }
 async function pick(id,startVoice=false){
  const profile=profiles().find(p=>p.case_id===id);
  if(disposed||busy||!profile)return false;
  if(!['idle','error'].includes(voicePhase)&&api.getSelection()?.case_id!==id){notice.textContent='Finaliza la conversación actual antes de cambiar de proyecto.';return false;}
  if(startVoice){
   const o=(room?.snapshot?.()||[]).find(x=>x.case_id===id)||null;
   const talk=talkCapability(profile,o,avatarPresence({profile,observation:o}));
   if(!talk.canTalk){notice.textContent=talk.reason;return false;}
  }
  const own=++epoch;busy=id;notice.textContent='';paint();
  try{const ok=await api.openForCase(id);if(disposed||own!==epoch||!profiles().some(p=>p.case_id===id))return false;if(ok&&startVoice){const fresh=api.getSelection();if(fresh?.case_id===id&&fresh.can_enqueue&&fresh.agent_ready!==false&&fresh.record_only!==true&&['idle','error'].includes(voicePhase))return await win.YodAgentMenu?.openForCase(id,'conversaciones',{explicitVoice:true})||false;notice.textContent='Este puesto permite consulta; la voz no está autorizada.';return false;}if(!ok)notice.textContent='El puesto no se abrió. Reintenta desde su nombre; tu conversación se conserva.';return ok;}
  finally{if(own===epoch){busy=null;paint();}}
 }
 const offCatalogCases=api.subscribeCatalog?.(st=>{catalogCases=Array.isArray(st?.cases)?st.cases:[];paint();})||null;
 const offCatalog=api.subscribeAuthorizedProfiles(()=>{const ids=JSON.stringify(profiles().map(p=>p.case_id));if(ids!==catalogIds){catalogIds=ids;epoch++;busy=null;}paint();}),offState=api.subscribe(paint);
 const visibility=e=>{overlay=e.detail===true;root.hidden=overlay||!profiles().length;};
 const voice=e=>{voicePhase=e.detail?.phase||'idle';paint();};
 const bindRoom=()=>{if(room===win.YodRoomWork)return;offRoom?.();room=win.YodRoomWork;offRoom=room?.subscribe?.(paint);paint();};win.addEventListener('yod-room-work-ready',bindRoom);bindRoom();
 win.addEventListener('yod-agents-visibility',visibility);win.addEventListener('yod-voice-state',voice);paint();
 function dispose(){if(disposed)return;disposed=true;epoch++;offRoom?.();win.removeEventListener('yod-room-work-ready',bindRoom);offCatalogCases?.();offCatalog?.();offState?.();win.removeEventListener('yod-agents-visibility',visibility);win.removeEventListener('yod-voice-state',voice);win.removeEventListener('pagehide',dispose);root.remove();}
 win.addEventListener('pagehide',dispose,{once:true});return {root,pick,dispose};
}
