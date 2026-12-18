// A private task belongs to one authorized station. No project text is prefilled.
import {createManusClient} from './manus-client.mjs?v=1';
import {AUTHORITY_LEASE_MS,authorityIsCurrent} from './authority-lease.mjs?v=unified283';

export function enabledCase(selection,current){
 const eligible=s=>s?.can_enqueue===true&&s.record_only!==true&&s.case_id&&
   /^gast[oó]n$/iu.test(String(s.avatar?.name||s.name||'').trim().normalize('NFC'));
 return eligible(selection)&&eligible(current)&&selection.case_id===current.case_id ? current.case_id : null;
}
const states={running:'En curso',waiting:'Necesita atención',stopped:'Finalizada',error:'Con error',deleted:'Eliminada',uncertain:'Por confirmar'};
const messages={
 unauthorized:'Sin acceso a este panel. Vuelve a validar el puesto.',
 expired:'La sesión venció. Vuelve a abrir este panel.',
 busy:'Hay otra solicitud en curso. Actualiza el estado antes de continuar.',
 rate_limited:'Demasiadas consultas. Espera un momento y actualiza.',
 insufficient_credits:'No se confirmó saldo suficiente. Revisa tu cuenta en Manus.',
 private_data:'Retira información privada. Solo se admite investigación pública.',
 daily_limit:'Se alcanzó el límite de tres encargos en 24 horas.',
 invalid_request:'Revisa el texto y usa solo información pública.',
 not_found:'La tarea ya no está disponible. Actualiza la lista.',
 unconfirmed:'Envío sin confirmar. Revisa el estado antes de continuar. No repitas el encargo.',
 unavailable:'No se pudo consultar Manus. Actualiza para comprobar el estado.'
};
const pending=t=>['running','waiting'].includes(t?.status);
const usd=c=>(c*.005).toFixed(c%2?3:2);
const when=ms=>new Date(ms).toLocaleString('es-MX',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

// The OS tears down this frame on session change. A return ticket lives only
// in that frame, carries no task content, and never replaces authorization.
function viewerReturn({doc,resident,reopen,show,now}){
 let click=null,trip=null;
 function cancel(){
  click=null;
  const old=trip;trip=null;
  old?.offCatalog?.();old?.offResident?.();
 }
 function check(t){
  if(t!==trip)return;
  const time=now(),s=t.api.snapshot();
  if(resident()!==t.api||['unauthorized','loading','selection_required'].includes(s.phase)||
     (s.selection&&enabledCase(s.selection,s.selection)!==t.id))return cancel();
  if(s.phase==='reconnecting'&&Number.isFinite(s.checked_at)&&time-s.checked_at>=AUTHORITY_LEASE_MS)t.expired=true;
  if(doc.hidden||!t.awake||t.opening)return;
  if(time-t.awake>65000)return cancel();
  if(!t.expired){
   // A short visit needs only the regular foreground refresh.
   if(authorityIsCurrent(s.checked_at,time))cancel();
   return;
  }
  if(!authorityIsCurrent(t.catalog,time)||!authorityIsCurrent(s.checked_at,time)||
     t.catalog<t.left||s.checked_at<t.left||enabledCase(s.selection,t.api.getSelection())!==t.id)return;
  t.opening=true;
  // This may reopen the station, but never sends a prompt or starts audio.
  Promise.resolve(reopen(t.id)).then(ok=>{
   if(ok&&t===trip&&!doc.hidden&&resident()===t.api&&authorityIsCurrent(t.catalog,now())&&
      enabledCase(t.api.snapshot().selection,t.api.getSelection())===t.id)show(t.id);
  }).catch(()=>{}).finally(()=>{if(trip===t)cancel();});
 }
 function change(id){
  if(!doc.hidden){
   click=null;
   if(trip){trip.awake=now();check(trip);}
   return;
  }
  const start=click,time=now();cancel();
  if(!id||start?.id!==id||time<start.at||time-start.at>5000)return;
  const api=resident?.();
  if(!api?.subscribeCatalog||!api.subscribe||!reopen)return;
  const t=trip={api,id,left:time,catalog:null};
  t.offCatalog=api.subscribeCatalog(c=>{
   if(trip!==t)return;
   const row=c.cases?.find(v=>v.case_id===id);
   if(c.phase==='unauthorized'||c.phase==='current'&&enabledCase(row,row)!==id)return cancel();
   t.catalog=c.phase==='current'?c.checked_at:null;
   check(t);
  });
  // Both subscriptions synchronously deliver their initial snapshot.
  if(trip!==t){t.offCatalog();return;}
  t.offResident=api.subscribe(()=>check(t));
  if(trip!==t)t.offResident();
 }
 return {arm(id){cancel();click={id,at:now()};},change,cancel};
}

export function mountManus({sidebar,anchor,selection,current,mint,resident,reopen,now=Date.now,doc=document,client=createManusClient({mint}),delay=setTimeout,cancel=clearTimeout}){
 let owner=null,epoch=0,timer=null,flight=null,data=null,confirming=null,stale=true,selected=null;
 const create=(parent,tag,cls='',label='')=>{
  const el=doc.createElement(tag);if(cls)el.className=cls;
  if(label)el.textContent=label;if(tag==='button')el.type='button';
  parent?.append(el);return el;
 };
 const panel=create(null,'details','manus-panel');
 panel.hidden=true;sidebar.insertBefore(panel,anchor);
 create(panel,'summary','','Manus · computadora');
 const body=create(panel,'section','manus-body');body.setAttribute('aria-label','Computadora de Manus');
 const list=create(body,'select');list.setAttribute('aria-label','Historial de tareas de Manus');
 const card=create(body,'div','manus-card');
 const state=create(card,'strong','manus-state');
 const amount=create(card,'span','manus-credits');
 const rate=create(card,'small');
 const viewer=create(card,'a','manus-link','Ver computadora en Manus ↗');
 viewer.target='_blank';viewer.rel='noopener noreferrer';viewer.referrerPolicy='no-referrer';
 const timeline=create(card,'ol','manus-feed');timeline.setAttribute('aria-label','Actividad reciente');
 const outcome=create(card,'p','manus-answer');
 const note=create(body,'p','manus-note');note.setAttribute('role','status');
 const controls=create(body,'div','manus-controls');
 const refresh=create(controls,'button','','Actualizar');
 const stop=create(controls,'button','manus-stop','Detener');
 const compose=create(body,'div','manus-compose');
 const label=create(compose,'label','','Nuevo encargo público');
 const draft=create(label,'textarea');draft.rows=3;draft.maxLength=1500;draft.minLength=10;
 draft.autocomplete='off';draft.placeholder='Investiga una página pública…';
 create(compose,'small','','Solo el texto que escribas irá a Manus. Sin datos privados, cuentas ni adjuntos.');
 const review=create(compose,'button','manus-primary','Revisar encargo');
 const question=create(body,'div','manus-confirm');
 const exact=create(question,'p','manus-exact');
 const warning=create(question,'p');
 const submit=create(question,'button','manus-primary');
 const back=create(question,'button','','Volver');
 const allowed=()=>enabledCase(selection(),current());
 const live=()=>!!owner&&panel.open&&!panel.hidden&&owner===allowed();
 const returning=viewerReturn({doc,resident,reopen,now,show:id=>{
  sync();
  if(owner===id&&!panel.hidden&&!panel.open)panel.open=true;
 }});
 viewer.onclick=()=>{if(live()&&!viewer.hidden&&viewer.href)returning.arm(owner);};
 function pause(){if(timer!==null)cancel(timer);timer=null;}
 function dismiss(){
  confirming=null;exact.textContent='';warning.textContent='';question.hidden=true;
  draft.readOnly=false;
 }
 function clear(){
  epoch++;pause();flight?.abort();flight=null;client.forget();dismiss();
  data=null;stale=true;selected=null;draft.value='';list.replaceChildren();
  state.textContent=amount.textContent=rate.textContent=outcome.textContent=note.textContent='';
  timeline.replaceChildren();viewer.removeAttribute('href');viewer.hidden=true;
  list.hidden=card.hidden=compose.hidden=stop.hidden=true;refresh.disabled=false;
 }
 function sync(visible=true){
  if(!visible)returning.cancel();
  const id=allowed();
  if(owner===id)return;
  panel.open=false;clear();owner=id;panel.hidden=!id;
  sidebar.classList.toggle('with-manus',!!id);
 }
 function renderControls(){
  const busy=!!flight,task=data?.task;
  const blocked=!data||stale||data.tasks.some(t=>pending(t)||t.status==='uncertain')||pending(task)||task?.status==='uncertain';
  list.disabled=busy||!!confirming;refresh.disabled=busy||!!confirming;
  stop.hidden=!pending(task)||!task.id||!!confirming;stop.disabled=busy||stale;
  compose.hidden=blocked||!!confirming;review.disabled=busy||draft.value.trim().length<10;
  question.hidden=!confirming;submit.disabled=back.disabled=busy;
 }
 function render(result){
  data=result;stale=false;
  const t=data.task;
  selected=t?.id||null;
  list.replaceChildren();list.hidden=!data.tasks.length;
  for(const item of data.tasks){
   const option=create(list,'option','',when(item.started_at)+' · '+item.title);
   option.value=item.id||'';option.selected=(item.id||null)===selected;
  }
  card.hidden=!t;
  if(t){
   state.textContent=t.stopped_by_user?'Detenida':states[t.status];
   state.dataset.status=t.status;
   amount.textContent=t.credits===null?'Consumo pendiente':t.credits+' créditos';
   rate.textContent=t.credits===null?'':'≈ US$'+usd(t.credits)+' al precio de lista Pro';
   viewer.hidden=!t.url;if(t.url)viewer.href=t.url;else viewer.removeAttribute('href');
   timeline.replaceChildren();
   for(const item of [...t.activity].sort((a,b)=>b.at-a.at).slice(0,4)){
    const line=create(timeline,'li');create(line,'time','',when(item.at));create(line,'span','',item.text);
   }
   timeline.hidden=!timeline.childElementCount;
   outcome.textContent=t.answer;outcome.hidden=!t.answer;
  }
  note.textContent=!t?'Todavía no hay tareas.':t.status==='uncertain'?messages.unconfirmed:
   t.status==='waiting'?'Abre la computadora para revisar la solicitud.':
   t.status==='running'?'Actividad cada 15 s. La pantalla se abre en Manus.':
   'Consulta actualizada · '+new Date().toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'});
 }
 function plan(){
  pause();
  if(!live()||doc.hidden||flight||confirming||!pending(data?.task))return;
  timer=delay(()=>{timer=null;if(!doc.hidden)void query('status',selected,true);},15000);
 }
 async function query(action='status',id=null,quiet=false){
  if(!live()||flight)return;
  const token=epoch,controller=new AbortController(),caseId=owner;
  const write=action!=='status';
  const payload=action==='start'?{action,prompt:confirming.prompt,request_id:crypto.randomUUID()}:
    {action,...(id?{task_id:id}:{})};
  pause();flight=controller;
  if(!quiet)note.textContent=write?'Esperando confirmación…':'Consultando Manus…';
  renderControls();
  try{
   const result=await client.request(caseId,payload,controller.signal);
   if(token!==epoch||!live())return;
   if(action==='start')draft.value='';
   dismiss();render(result);
  }catch(error){
   if(token!==epoch||!live())return;
   const code=error?.code||'unavailable';
   if(['unauthorized','expired'].includes(code))clear();
   else{
    dismiss();stale=true;
    if(write){selected=null;draft.value='';}
    if(!write&&data)list.value=selected||'';
   }
   note.textContent=messages[code]||messages.unavailable;
  }finally{
   if(token===epoch){flight=null;sync();renderControls();plan();}
  }
 }
 function confirm(action){
  if(!live()||flight||stale||confirming)return;
  const prompt=draft.value.trim(),task=data?.task;
  if(action==='start'&&(compose.hidden||prompt.length<10||prompt.length>1500))return;
  if(action==='stop'&&(!pending(task)||!task.id))return;
  pause();confirming={action,id:task?.id,prompt};draft.readOnly=true;
  exact.textContent=action==='start'?prompt:task.title;
  warning.textContent=action==='start'?'Manus Lite investigará en la nube. El gasto de créditos varía y no hay un tope exacto por tarea. Máximo tres encargos cada 24 horas. Confirma que el texto es público.':'Se pedirá detener esta tarea. Los créditos ya usados se conservan en el total.';
  submit.textContent=action==='start'?'Confirmar y enviar':'Confirmar detención';
  renderControls();back.focus();
 }
 panel.addEventListener('toggle',()=>{
  if(!live()){if(owner&&owner===allowed())returning.cancel();clear();sync();return;}
  void query();
 });
 list.onchange=()=>{if(!confirming)void query('status',list.value||null);};
 draft.oninput=renderControls;review.onclick=()=>confirm('start');stop.onclick=()=>confirm('stop');
 refresh.onclick=()=>{if(!confirming)void query('status',stale?null:selected);};
 submit.onclick=()=>{if(confirming&&!flight)void query(confirming.action,confirming.id);};
 back.onclick=()=>{if(flight)return;const start=confirming?.action==='start';dismiss();renderControls();plan();(start?draft:stop).focus();};
 function visibility(){
  pause();returning.change(live()?owner:null);sync();
  if(live()&&!doc.hidden&&!confirming&&!flight&&pending(data?.task))void query('status',selected,true);
 }
 doc.addEventListener('visibilitychange',visibility);
 clear();sync();
 return {sync,cancelReturn:returning.cancel,dispose(){doc.removeEventListener('visibilitychange',visibility);returning.cancel();clear();owner=null;panel.remove();sidebar.classList.remove('with-manus');}};
}
