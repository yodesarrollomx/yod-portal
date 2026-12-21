import {COUNCIL_ROLES,AUTON_STAGES,STAGE_LABELS,COUNCIL_STATES,councilRoleName,validateCouncil} from './council-model.mjs?v=m1705';
const isForbiddenError=e=>e?.status===403||['director_only_forbidden','forbidden'].includes(e?.code||e?.message);
export function mountCouncil({container,request,getCase,canWrite=()=>false,onState=()=>{},doc=document,uuid=()=>crypto.randomUUID()}){
 let epoch=0,caseId=null,model=null,selected=null,pending=null,pendingMilestone=null,pendingArchive=null,busy=false,reading=false,mustRefresh=false,archiveRequired=false,hiddenForActor=false,notice='',draft='';
 const el=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=fn;return b;};
 const current=()=>caseId&&caseId===getCase();
 function hideForbidden(){hiddenForActor=true;model=null;pending=null;pendingMilestone=null;pendingArchive=null;archiveRequired=false;notice='';container.replaceChildren();container.hidden=true;onState(null);}
 function paint(){
  container.replaceChildren();if(!current()||hiddenForActor)return;
  container.hidden=false;
  const title=el('header');title.append(el('small','SALA DE JUNTAS · SOLO DIRECCIÓN'),el('h2','Consejo del autón'),el('p','El mismo proyecto, su historia y el siguiente entregable.'));
  const roster=el('div',undefined,'council-roster');
  for(const role of COUNCIL_ROLES){const card=el('div',undefined,'council-member');card.style.setProperty('--council-color',role.color);card.append(el('span','◉','council-portrait'),el('strong',role.name),el('small',role.question));roster.append(card);}
  container.append(title,roster);
  const status=el('p',notice,'council-notice');status.setAttribute('role','status');container.append(status);
  const refresh=button(busy?'Consultando…':'Actualizar consejo',()=>void read());refresh.disabled=busy;container.append(refresh);
  const sessions=model?(model.sessions||[]):[];
  const archivableCount=sessions.filter(x=>['accepted','interrupted'].includes(x.state)).length;
  const inactiveCount=sessions.filter(x=>!['queued','reviewing','correcting'].includes(x.state)).length;
  const allowInactiveArchive=archivableCount===0&&(archiveRequired||sessions.length>=15);
  const inactiveTargetCount=inactiveCount>0?inactiveCount:(allowInactiveArchive?sessions.length:0);
  if(model&&(archivableCount>0||archiveRequired||sessions.length>=10)){
   const label=archivableCount>0
    ?'Archivar cerradas ('+archivableCount+')'
    :(allowInactiveArchive&&inactiveTargetCount>0?'Archivar inactivas ('+inactiveTargetCount+')':'Archivar sesiones cerradas');
   const archBtn=button(label,()=>void archiveClosed({includeInactive:allowInactiveArchive}));
   archBtn.className='council-archive-btn';
   archBtn.setAttribute('data-council-archive','true');
   archBtn.setAttribute('data-council-archive-mode',allowInactiveArchive?'inactive':'closed');
   archBtn.disabled=busy||mustRefresh||!!pending||!canWrite()||(allowInactiveArchive?inactiveTargetCount===0:archivableCount===0);
   container.append(archBtn);
  }
  if(!model)return;
  const life=model.lifecycle;
  const timeline=el('section',undefined,'council-lifecycle');timeline.setAttribute('aria-label','Historia del autón');
  timeline.append(el('h3','Un autón · una historia'),el('small','Expediente: '+model.case_id),el('p','Etapa registrada en el consejo: '+STAGE_LABELS[life?.stage||'unconfirmed']));
  const stages=el('ol',undefined,'council-stages');stages.setAttribute('aria-label','Etapa actual registrada del autón');
  for(const stage of AUTON_STAGES){const n=el('li',STAGE_LABELS[stage]);if(life?.stage===stage)n.setAttribute('aria-current','step');stages.append(n);}timeline.append(stages);
  timeline.append(el('p','La etapa comercial del PPP todavía no está vinculada a este registro.','council-note'));
  if(life?.events.length){
   const details=el('details'),summary=el('summary','Historial de etapas · '+life.events.length);details.append(summary);
   const history=el('ol',undefined,'council-history');
   for(const event of [...life.events].reverse()){
    const item=el('li');item.append(el('strong',event.kind==='initial_registration'?'Registro inicial: '+STAGE_LABELS[event.to]:STAGE_LABELS[event.from]+' → '+STAGE_LABELS[event.to]));
    const date=el('time',new Intl.DateTimeFormat('es-MX',{timeZone:'America/Hermosillo',dateStyle:'medium',timeStyle:'short'}).format(new Date(event.at))+' · Hermosillo');date.setAttribute('datetime',event.at);
    item.append(date,el('small','Registró: '+event.actor),el('p',event.reason),el('small','Referencia declarada: '+event.source_ref));history.append(item);
   }
   details.append(history);timeline.append(details);
  }else timeline.append(el('p','Aún no hay cambios de etapa registrados.'));
  container.append(timeline);
  const s=model.sessions.find(x=>x.id===selected)||model.sessions.at(-1);if(!s){container.append(el('p','Todavía no hay una entrega recibida por el consejo. Las nuevas entregas aparecerán cuando el motor esté conectado.'));return;}
  selected=s.id;
  const selector=el('select');selector.setAttribute('aria-label','Reunión del consejo');for(const x of [...model.sessions].reverse()){const o=el('option',x.title+' · '+COUNCIL_STATES[x.state]);o.value=x.id;o.selected=x.id===s.id;selector.append(o);}selector.disabled=(busy&&!reading)||!!pending;selector.onchange=()=>{if((busy&&!reading)||pending)return;selected=selector.value;draft='';paint();};container.append(selector);
  const modeMeta=s.mode==='milestone'?' · Modo Hito (3 modelos en paralelo)':s.mode==='routine'?' · Modo Rutina (1 revisión rápida)':'';
  container.append(el('small','Etapa al presentar: '+STAGE_LABELS[s.stage]+' · Revisión '+s.revision+modeMeta),el('h3',s.title),el('strong',COUNCIL_STATES[s.state]),el('p',s.summary||'Esperando revisión con evidencia.'));
  if(s.deterministic_check){
   const detText=s.deterministic_check.ok?'Chequeo determinístico (0 tokens): completo y consistente.':'Chequeo determinístico (0 tokens): '+((s.deterministic_check.issues||[]).map(i=>i.message).join(' · ')||'requiere revisión.');
   container.append(el('small',detText,'council-note'));
  }
  const reviews=el('div',undefined,'council-reviews');
  for(const r of s.reviews){
   const c=el('article');
   c.append(el('strong',councilRoleName(r.role)+' · ronda '+r.round),el('small',{pass:'Conforme',revise:'Solicita corrección',needs_input:'Falta información'}[r.verdict]),el('p',r.comment));
   if(r.model_used)c.append(el('small','Modelo: '+r.model_used,'council-model-tag'));
   c.append(el('small',r.evidence_ids.length?'Evidencia: '+r.evidence_ids.join(', '):'Sin evidencia citada'));
   reviews.append(c);
  }
  container.append(reviews);
  if(s.tasks.length){container.append(el('h3','Tareas devueltas al autón'));const list=el('ul');for(const t of s.tasks){const id=t.id?'ID: '+t.id+' · ':'';list.append(el('li',id+t.title+' — '+t.criterion+' · '+({pending:'pendiente',resolved:'resuelta',needs_input:'necesita información'}[t.state])));}container.append(list);}
  for(const f of s.feedback)container.append(el('blockquote',f.text));
  const mailLabels={not_configured:'conexión pendiente',pending:'por enviar',sent:'envío confirmado',uncertain:'envío sin confirmar',suppressed:'no solicitado',in_app_only:'Solo en oficina'};
  container.append(el('small','Correo: '+(mailLabels[s.notification.state]||'Solo en oficina')));
  if(s.blocked_reason==='task_limit'){
   const blocked=el('section',undefined,'council-notice');blocked.setAttribute('role','status');blocked.append(el('strong','Hace falta una nueva entrega'),el('p',s.blocked_message),el('p','La sesión y su historial se conservan. Actualizar esta vista no reinicia la revisión.'));container.append(blocked);return;
  }
  const milestoneBtn=button('Pedir Consejo completo (3 modelos en paralelo)',()=>void runMilestone());
  milestoneBtn.className='council-milestone-btn';
  milestoneBtn.setAttribute('data-council-milestone','true');
  milestoneBtn.disabled=busy||mustRefresh||!!pending||!canWrite();
  container.append(milestoneBtn);
  const canResume=s.state==='interrupted'&&s.resume_available===true;
  if(canResume||pending?.action==='resume'){
   container.append(el('p','Continúa las perspectivas que faltan en esta ronda. Conserva las revisiones ya guardadas.','council-note'));
   const resume=button(pending?.action==='resume'?'Comprobar la misma reanudación':'Reanudar revisión',()=>void mutate('resume',''));
   resume.disabled=busy||mustRefresh||!canWrite()||!!pending&&pending.action!=='resume';container.append(resume);
  }
  const form=el('form'),label=el('label','Tus observaciones'),input=el('textarea');input.maxLength=4000;input.required=true;input.value=draft;input.setAttribute('aria-label','Tus observaciones al consejo');input.oninput=()=>{draft=input.value;};label.append(input);
  const send=el('button',pending?.action==='feedback'?'Comprobar el mismo envío':'Devolver al consejo');send.type='submit';send.disabled=busy||mustRefresh||!canWrite()||canResume||!!pending&&pending.action!=='feedback';input.disabled=!!pending||busy||mustRefresh||canResume;
  form.append(label,send);form.onsubmit=e=>{e.preventDefault();void mutate('feedback',draft);};container.append(form);
  const accept=button(pending?.action==='accept'?'Comprobar la misma aceptación':'Aceptar esta entrega',()=>void mutate('accept',''));accept.disabled=busy||mustRefresh||Boolean(pending&&pending.action!=='accept')||!canWrite()||(pending?.action!=='accept'&&s.state!=='ready');container.append(accept);
  container.append(el('p','Aceptar esta entrega conserva el expediente y no cambia su etapa comercial.','council-note'));
 }
 async function read(){
  if(busy||!current())return false;const own=epoch;busy=true;reading=true;notice='Consultando el registro del consejo…';paint();
  try{const v=validateCouncil(await request('/council/read',{}),caseId);if(own!==epoch||!current())return false;hiddenForActor=false;model=v;if(pending&&!v.sessions?.some(x=>x.id===pending.session_id))pending=null;if((v.sessions||[]).length<15)archiveRequired=false;mustRefresh=false;notice=pending?'Hay un envío sin confirmar. Comprueba la misma solicitud.':'';onState(model.sessions.at(-1)||null);return true;}
  catch(e){
   if(own===epoch){
    if(isForbiddenError(e)){hideForbidden();return false;}
    model=null;notice='El consejo todavía no responde. La entrega y el trabajo del autón se conservan.';onState(null);
   }
   return false;
  }
  finally{if(own===epoch){busy=false;reading=false;if(!hiddenForActor)paint();}}
 }
 async function runMilestone(){
  if(busy||mustRefresh||!!pending||!current()||!canWrite())return false;
  const s=model?.sessions.find(x=>x.id===selected);if(!s||s.blocked_reason==='task_limit')return false;
  const own=epoch;busy=true;notice='Ejecutando Consejo completo (3 modelos en paralelo)…';paint();
  const attempt=pendingMilestone&&pendingMilestone.session_id===s.id?pendingMilestone:{request_id:uuid(),session_id:s.id};
  pendingMilestone=attempt;
  try{
   const out=await request('/council/run-milestone',attempt);
   if(own!==epoch||!current())return false;
   pendingMilestone=null;
   model=validateCouncil(out,caseId);
   archiveRequired=false;
   notice='Consejo completo (3 modelos en paralelo) listo.';
   onState(model.sessions.at(-1)||null);
   return true;
  }catch(e){
   if(own===epoch){
    if(isForbiddenError(e)){pendingMilestone=null;hideForbidden();return false;}
    const code=e?.code||e?.message;
    if(['not_found','stale_revision','invalid_state','invalid_request','forbidden','archive_required','privacy_tier_blocked','new_delivery_required','request_id_reused'].includes(code)){
     pendingMilestone=null;
    }
    if(code==='archive_required'){
     archiveRequired=true;
     const closed=(model?.sessions||[]).filter(x=>['accepted','interrupted'].includes(x.state)).length;
     notice=closed>0
      ?'Se alcanzó el límite de 15 sesiones activas del Consejo. Pulsa «Archivar cerradas» para liberar espacio.'
      :'Se alcanzó el límite de 15 sesiones activas del Consejo. Pulsa «Archivar inactivas» para liberar espacio.';
    }else{
     notice=code==='privacy_tier_blocked'?'Un modelo elegido para el Consejo no cumple privacidad para expediente privado. Revisa Motores y Presupuesto.':'No se pudo completar el Consejo en paralelo. Tus revisiones anteriores se conservan.';
    }
   }
   return false;
  }finally{if(own===epoch){busy=false;if(!hiddenForActor)paint();}}
 }
 async function archiveClosed({includeInactive=false}={}){
  if(busy||mustRefresh||!!pending||!current()||!canWrite())return false;
  const own=epoch;busy=true;notice=includeInactive?'Archivando sesiones inactivas del consejo…':'Archivando sesiones cerradas del consejo…';paint();
  const inc=Boolean(includeInactive);
  const attempt=pendingArchive&&pendingArchive.include_inactive===inc?pendingArchive:{request_id:uuid(),include_inactive:inc};
  pendingArchive=attempt;
  try{
   const out=await request('/council/archive',{request_id:attempt.request_id,...(attempt.include_inactive?{include_inactive:true}:{})});
   if(own!==epoch||!current())return false;
   pendingArchive=null;
   model=validateCouncil(out,caseId);
   archiveRequired=false;
   const n=Number.isInteger(out.archived_count)?out.archived_count:0;
   notice=n>0
    ?(includeInactive?`Se archivaron ${n} sesión(es) inactiva(s) conservando su historial.`:`Se archivaron ${n} sesión(es) cerrada(s) conservando su historial.`)
    :(includeInactive?'No había sesiones inactivas pendientes de archivar.':'No había sesiones cerradas pendientes de archivar.');
   onState(model.sessions.at(-1)||null);
   return true;
  }catch(e){
   if(own===epoch){
    if(isForbiddenError(e)){pendingArchive=null;hideForbidden();return false;}
    if(['not_found','stale_revision','invalid_state','invalid_request','forbidden','request_id_reused'].includes(e?.code||e?.message))pendingArchive=null;
    notice='No se pudieron archivar las sesiones ahora. Tu historial se conserva.';
   }
   return false;
  }finally{if(own===epoch){busy=false;if(!hiddenForActor)paint();}}
 }
 async function mutate(action,text){
  if(busy||mustRefresh||!current()||!canWrite())return false;const s=model?.sessions.find(x=>x.id===selected);if(!s||s.blocked_reason==='task_limit')return false;
  if(pending&&pending.action!==action)return false;
  if(!pending&&action==='resume'&&(s.state!=='interrupted'||s.resume_available!==true))return false;
  if(!pending&&action==='feedback'&&s.state==='interrupted'&&s.resume_available===true)return false;
  if(!pending&&action==='feedback'&&!text.trim())return false;
  const own=epoch;pending??={request_id:uuid(),session_id:s.id,expected_revision:s.revision,action,text:text.trim()};busy=true;notice='Guardando la misma solicitud…';paint();
  try{const out=await request('/council/respond',pending);if(own!==epoch||!current())return false;if(out.request_id!==pending.request_id)throw Error('uncertain');model=validateCouncil(out,caseId);pending=null;draft='';notice=action==='resume'?'Reanudación guardada. El consejo continúa la misma ronda.':action==='accept'?'Aceptación guardada.':'Observaciones guardadas.';onState(model.sessions.at(-1)||null);return true;}
  catch(e){if(own===epoch){if(isForbiddenError(e)){hideForbidden();return false;}if(['not_found','stale_revision','invalid_state','invalid_request','forbidden','new_delivery_required','request_id_reused'].includes(e.message)){pending=null;mustRefresh=true;notice=e.message==='new_delivery_required'?'Hace falta una nueva entrega para continuar. Actualiza el registro del consejo.':e.message==='not_found'?'La sesión ya no existe o fue archivada. Actualiza el registro del consejo.':'La reunión cambió o no admite esta acción. Actualiza antes de responder.';}else notice='Guardado sin confirmar. Comprobar conserva el mismo envío.';}return false;}
  finally{if(own===epoch){busy=false;if(!hiddenForActor)paint();}}
 }
 async function refresh(){
  if(hiddenForActor)return false;
  const s=model?.sessions.find(x=>x.id===selected);
  // Background polling must leave an explicit recovery action available.
  // Manual refresh and reopening still revalidate; writes keep server CAS/auth.
  if(container.contains(doc.activeElement)||pending||s?.state==='interrupted'&&s.resume_available===true)return false;
  // Terminal sessions do not advance automatically; manual refresh still reads.
  if(model&&!model.sessions.some(x=>['queued','reviewing','correcting'].includes(x.state)))return false;
  return read();
 }
 return {open(id){if(id!==getCase())return false;if(caseId!==id){this.clear();caseId=id;}hiddenForActor=false;paint();void read();return true;},refresh,runMilestone,isHidden:()=>hiddenForActor,clear(){epoch++;caseId=null;model=null;selected=null;pending=null;pendingMilestone=null;pendingArchive=null;busy=false;reading=false;mustRefresh=false;archiveRequired=false;hiddenForActor=false;draft='';container.replaceChildren();onState(null);}};
}

