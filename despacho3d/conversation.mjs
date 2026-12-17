import {validateAutonStatus} from './auton-status.mjs?v=1';
import {registeredBoard} from './project-station.mjs';
// Local transport contract. The authenticated server chooses the private case.
// No endpoint, credential, business record or browser persistence lives here.
import {validateDriveSelection} from './drive-selection.mjs';
import {validateAvatarProfile} from './avatar-profile.mjs?v=126';
import {createFastLaneClient} from './fast-lane.mjs';

export const MAX_PAGE_MODEL_BYTES=1048576;
export const DEFAULT_HISTORY_PAGE_LIMIT=50;
const text=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
// The canonical backend returns this exact empty state before the first turn.
// A missing history timestamp is not a missing or unauthorized source index.
const initialState=(v,id)=>v.state?.case_id===id&&v.state.revision===''&&v.state.active_job_id===''&&v.state.updated_at===''&&['conversation','jobs','events'].every(k=>Array.isArray(v[k])&&v[k].length===0);
const active=new Set(['queued','running','claimed']);
const FAST_FALLBACK=new Set(['unavailable','unauthorized','fast_lane_unavailable','model_unavailable','context_unavailable']);
const FAST_NOTICES={busy:'El autón sigue respondiendo el mensaje anterior. Espera un momento y vuelve a enviar.',rate_limited:'Demasiados mensajes seguidos. Espera unos minutos.',model_failed:'La respuesta no se completó. Tu mensaje no se guardó; puedes volver a enviarlo.',auth_unavailable:'El servicio del modelo rechazó la conexión. Tu mensaje no se guardó.',provider_busy:'El modelo está saturado. Tu mensaje no se guardó; vuelve a intentarlo.',cancelled:'',request_cancelled:'La acción fue cancelada y no se aplicó.',request_id_payload_mismatch:'El identificador de solicitud ya corresponde a otro mensaje distinto.',request_id_reused:'Ese identificador de solicitud ya fue utilizado.',invalid_request:'No se pudo enviar ese mensaje.'};
const diagnosticCodes=new Set(['unauthorized','session_changed','timeout','unavailable','despacho_not_ready','invalid_selection','invalid_snapshot','invalid_message','invalid_job','invalid_event','seleccion_invalida','enlace_invalido','outside_os','case_changed','session_pending','transport_busy','lock_busy','response_limit','invalid_response','request_id_payload_mismatch','request_id_reused','request_cancelled','invalid_cursor']);
const transientCodes=new Set(['timeout','unavailable','transport_busy','lock_busy','session_pending']);
const diagnosticCode=e=>diagnosticCodes.has(e?.message)?e.message:'unavailable';
function checked(v){if(v?.ok===false)throw Error(diagnosticCodes.has(v.error)?v.error:'unavailable');return v;}
export function validateSelection(v){
 if(!v||v.ok!==true||!text(v.case_id)||!text(v.name,120)||typeof v.can_enqueue!=='boolean'||typeof v.agent_ready!=='boolean')throw Error('invalid_selection');
 const selection={...validateDriveSelection(v),case_id:v.case_id,can_enqueue:v.can_enqueue,agent_ready:v.agent_ready};
 const goals=v.goals?.schema===1&&typeof v.goals.ready==='boolean'&&typeof v.goals.worker_ready==='boolean'?{schema:1,ready:v.goals.ready,worker_ready:v.goals.worker_ready}:null;
 const ppp=v.ppp?.case_id===v.case_id&&registeredBoard(v.ppp.url,v.case_id,v.ppp.board_case_id||v.case_id)?{case_id:v.case_id,url:v.ppp.url,board_case_id:v.ppp.board_case_id||v.case_id,...(text(v.ppp.scenario_id)?{scenario_id:v.ppp.scenario_id}:{})}:null;
 const avatar=validateAvatarProfile(v.avatar,selection);
 if(v.record_only===true){
  if(v.can_enqueue||v.agent_ready||!avatar||goals?.ready||goals?.worker_ready)throw Error('invalid_selection');
  const status=validateAutonStatus(v.auton_status,v.case_id);
  if(['working','presenting'].includes(status.activity))throw Error('invalid_selection');
  avatar.record_only=true;avatar.auton_status={ok:true,...status};
 }else if(v.auton_status!==undefined&&avatar){
  const status=validateAutonStatus(v.auton_status,v.case_id);
  if(['working','presenting'].includes(status.activity))throw Error('invalid_selection');
  avatar.auton_status={ok:true,...status};
 }
 return {...selection,avatar,goals,ppp,...(v.record_only===true?{record_only:true}:{})};
}
export function safeDocumentUrl(value){
 try{return validateDriveSelection({name:'Documento',url:value}).url;}catch{return null;}
}
function sourceRows(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>100)throw Error('invalid_snapshot');
 return value.map(row=>{
  if(!Array.isArray(row)||row.length!==4||row.some(cell=>typeof cell!=='string'||cell.length>8000))throw Error('invalid_snapshot');
  return row.map(cell=>cell.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,''));
 }).filter(row=>row.some(cell=>cell.trim()));
}
// The PPP/document surface depends on authorized source metadata, not on the
// validity of unrelated conversation history or old jobs. No data is cached here.
export function validateWorkspaceSources(v,id){
 if(v?.ok===false&&text(v.error))checked(v);
 const invalid=field=>{const error=Error('invalid_snapshot');error.sourceMetadata=field;throw error;};
 if(!v||v.ok!==true||v.case_id!==id||!v.context||v.context.identity?.case_id!==id)invalid('identity');
 if(!text(v.context.identity.name,200))invalid('name');
 if(!text(v.source_revision))invalid('revision');
 if(!date(v.state?.updated_at)&&!initialState(v,id))invalid('date');
 let rows;try{rows=sourceRows(v.context.documents);}catch{invalid('documents');}
 const documents=rows.map(([source_id,title,source,role],index)=>({id:'document-'+index,source_id,title,source,role,url:safeDocumentUrl(source)}));
 const projection={case_id:id,revision:v.source_revision,updated_at:v.state.updated_at||null,documents};
 // Old messages and jobs cannot invalidate a small, authorized PPP source tray.
 // Its own metadata remains bounded; this does not change the chat validator.
 if(JSON.stringify(projection).length>524288)throw Error('response_limit');
 return projection;
}
export function workspaceSourceNotice(error){
 const fields={identity:'El servidor no confirmó la identidad de este expediente.',name:'El servidor no entregó un nombre válido para este expediente.',revision:'El servidor no entregó la revisión del expediente.',date:'El servidor no entregó una fecha válida de actualización del expediente.',documents:'El índice de documentos llegó con un formato que no se puede leer con seguridad.'};
 if(fields[error?.sourceMetadata])return fields[error.sourceMetadata]+' Puedes volver a consultar; no se cambió ningún documento.';
 const code=diagnosticCode(error);
 return ({
  lock_busy:'El expediente está atendiendo otra consulta. Recupera su lectura en unos segundos; tu PPP y tu conversación se conservan.',
  response_limit:'La lectura del expediente supera el límite admitido. El vínculo del PPP todavía no se ha recuperado.',
  invalid_response:'El servidor devolvió una lectura ilegible del expediente. Recupera su conexión sin cerrar el puesto.',
  invalid_snapshot:'La lectura del expediente no contiene metadatos válidos para este proyecto. El PPP no se abrirá con datos de otro caso.',
  unauthorized:'Tu acceso a este expediente no se validó. Vuelve a validar tu acceso para recuperar su PPP.',
  session_changed:'La sesión cambió mientras se leía el expediente. Abre de nuevo el proyecto con tu sesión actual.',
  session_pending:'Se está validando tu acceso al expediente. Su PPP se recuperará cuando termine.',
  timeout:'El expediente tardó demasiado en responder. Puedes recuperar su PPP sin cerrar el puesto.',
  despacho_not_ready:'El expediente no está disponible en el servidor. Su PPP todavía no se ha recuperado.'
 })[code]||'No se pudo conectar con el expediente para recuperar su PPP. Puedes recuperar su conexión sin cerrar el puesto.';
}
function parseHistoryCursor(cursor){
 if(cursor===null||cursor===undefined||cursor==='')return 0;
 if(typeof cursor!=='string'||!/^idx:(\d+)$/.test(cursor))throw Error('invalid_cursor');
 const idx=Number(cursor.slice(4));
 if(!Number.isSafeInteger(idx)||idx<0)throw Error('invalid_cursor');
 return idx;
}
export function paginateHistory(messages,{cursor=null,limit=DEFAULT_HISTORY_PAGE_LIMIT,maxBytes=262144}={}){
 const list=Array.isArray(messages)?messages:[];
 const safeLimit=Number.isSafeInteger(limit)&&limit>=1?Math.min(limit,1000):DEFAULT_HISTORY_PAGE_LIMIT;
 const safeMaxBytes=Number.isSafeInteger(maxBytes)&&maxBytes>=1024?Math.min(maxBytes,MAX_PAGE_MODEL_BYTES):262144;
 const start=parseHistoryCursor(cursor);
 if(start>list.length)throw Error('invalid_cursor');
 const items=[];let bytes=2,index=start;
 while(index<list.length&&items.length<safeLimit){
  const item=list[index],itemBytes=JSON.stringify(item).length+1;
  if(items.length>0&&bytes+itemBytes>safeMaxBytes)break;
  items.push(item);bytes+=itemBytes;index++;
 }
 const hasMore=index<list.length;
 return {items,pagination:{cursor:cursor||null,next_cursor:hasMore?'idx:'+index:null,has_more:hasMore,page_size:items.length,page_bytes:bytes,total_count:list.length}};
}
export function mergeConversationPages(existing=[],incoming=[]){
 const seen=new Set(),merged=[];
 for(const list of [existing,incoming]){
  if(!Array.isArray(list))continue;
  for(const item of list){
   if(!item||!text(item.id)||seen.has(item.id))continue;
   seen.add(item.id);merged.push(item);
  }
 }
 return merged;
}
function validatePagination(p,count){
 if(p===undefined)return {cursor:null,next_cursor:null,has_more:false,page_size:count,total_count:count};
 if(!p||typeof p!=='object'||Array.isArray(p))throw Error('invalid_snapshot');
 if(p.cursor!==null&&p.cursor!==undefined&&!text(p.cursor,256))throw Error('invalid_snapshot');
 if(p.next_cursor!==null&&p.next_cursor!==undefined&&!text(p.next_cursor,256))throw Error('invalid_snapshot');
 if(typeof p.has_more!=='boolean')throw Error('invalid_snapshot');
 if(p.has_more&&!text(p.next_cursor,256))throw Error('invalid_snapshot');
 if(p.page_size!==undefined&&(!Number.isSafeInteger(p.page_size)||p.page_size<0))throw Error('invalid_snapshot');
 if(p.total_count!==undefined&&(!Number.isSafeInteger(p.total_count)||p.total_count<0))throw Error('invalid_snapshot');
 if(p.page_bytes!==undefined&&(!Number.isSafeInteger(p.page_bytes)||p.page_bytes<0))throw Error('invalid_snapshot');
 return {cursor:p.cursor??null,next_cursor:p.next_cursor??null,has_more:p.has_more,page_size:p.page_size??count,...(p.total_count!==undefined?{total_count:p.total_count}:{}),...(p.page_bytes!==undefined?{page_bytes:p.page_bytes}:{})};
}
export function validateConversation(v,id){
 if(!v||v.ok!==true||v.case_id!==id||!text(v.source_revision)||!v.context||v.context.identity?.case_id!==id||!text(v.context.identity.name,200)||(!date(v.state?.updated_at)&&!initialState(v,id))||!Array.isArray(v.conversation)||v.conversation.length>1000||!Array.isArray(v.jobs)||v.jobs.length>1000||!Array.isArray(v.events)||v.events.length>1000||JSON.stringify(v).length>2097152)throw Error('invalid_snapshot');
 const jobs=v.jobs.map(j=>{
  if(j.case_id!==id||!text(j.job_id)||!text(j.enqueue_request_id)||!text(j.status))throw Error('invalid_job');
  return {id:j.job_id,request_id:j.enqueue_request_id,status:j.status};
 });
 const jobsById=new Map(jobs.map(j=>[j.id,j]));
 const ids=new Set();
 const messages=v.conversation.map(row=>{
  if(row.case_id!==id||!text(row.message_id)||ids.has(row.message_id)||!['user','assistant'].includes(row.role)||!text(row.body_json,16000)||!date(row.created_at))throw Error('invalid_message');
  ids.add(row.message_id);const body=JSON.parse(row.body_json),content=row.role==='user'?body.message:body.reply;
  if(!text(content,12000))throw Error('invalid_message');
  const jobId=text(row.job_id)?row.job_id:undefined;
  const reqId=text(row.request_id)?row.request_id:text(body.request_id)?body.request_id:(jobId&&jobsById.get(jobId)?.request_id)||undefined;
  return {id:row.message_id,job_id:jobId,...(reqId?{request_id:reqId}:{}),role:row.role,body:content,created_at:row.created_at};
 });
 const events=v.events.map(e=>{
  if(e.case_id!==id||!text(e.event_id)||!text(e.kind)||!date(e.created_at))throw Error('invalid_event');
  return {id:e.event_id,title:e.kind,body:e.created_at};
 });
 const memory=sourceRows(v.context.memory).map(([title,body,evidence,next],index)=>({id:'memory-'+index,title,body,evidence,next,url:safeDocumentUrl(evidence)}));
 const documents=sourceRows(v.context.documents).map(([source_id,title,source,role],index)=>({id:'document-'+index,source_id,title,source,role,url:safeDocumentUrl(source)}));
 const pagination=validatePagination(v.pagination,messages.length);
 const model={case_id:id,revision:v.source_revision,updated_at:v.state.updated_at||null,messages,jobs,events,memory,documents,decisions:[],processing:jobs.some(j=>active.has(j.status)),pagination};
 // Preserve every validated row and never truncate; a single unpaginated page stays
 // bounded by MAX_PAGE_MODEL_BYTES while full multi-MB histories stream via pagination.
 if(JSON.stringify(model).length>MAX_PAGE_MODEL_BYTES)throw Error('invalid_snapshot');
 return model;
}
export class Conversation {
 constructor({transport,notify=()=>{},uuid=()=>crypto.randomUUID(),timeout=55000,fast=null,now=()=>Date.now()}){Object.assign(this,{transport,notify,uuid,timeout,now,fastOverride:fast,fastClientRef:null,fastTurns:[],fastNotice:'',fastDownUntil:0,fastAbort:null,selection:null,model:null,pending:null,accepted:null,status:'disconnected',busy:false,epoch:0,profile:null,stale:false,profileListeners:new Set(),attemptSeq:0,lastAttemptId:null,attemptHistory:new Map(),cancelledRequests:new Set(),activeRequestId:null,fallbackRequestId:null,recoverySnapshot:null});}
 nextAttemptId(requestId){
  const attemptId=requestId+':att-'+(++this.attemptSeq);
  this.lastAttemptId=attemptId;
  const list=this.attemptHistory.get(requestId)||[];list.push(attemptId);this.attemptHistory.set(requestId,list);
  return attemptId;
 }
 getProfile(){return this.profile?structuredClone(this.profile):null;}
 subscribeProfile(fn){if(typeof fn!=='function')throw TypeError('A listener is required');this.profileListeners.add(fn);fn(this.getProfile());return()=>this.profileListeners.delete(fn);}
 setProfile(profile){if(JSON.stringify(this.profile)===JSON.stringify(profile))return;this.profile=profile?structuredClone(profile):null;for(const fn of this.profileListeners){try{fn(this.getProfile());}catch{/* A renderer failure must not alter server authorization. */}}}
 forgetProfile(){this.setProfile(null);}
 fastClient(){
  if(this.fastOverride)return this.fastOverride;
  const transport=typeof this.transport==='function'?this.transport():this.transport;
  if(!transport||typeof transport.mintFastSession!=='function')return null;
  if(!this.fastClientRef||this.fastClientRef.transport!==transport)this.fastClientRef={transport,client:createFastLaneClient({mint:p=>transport.mintFastSession(p)})};
  return this.fastClientRef.client;
 }
 get fastPending(){return this.fastTurns.some(t=>t.phase==='done');}
 get hasMoreHistory(){return this.model?.pagination?.has_more===true&&text(this.model?.pagination?.next_cursor,256);}
 get canSend(){
  if(this.busy||this.stale||!this.selection?.can_enqueue||!this.selection?.agent_ready||!this.model)return false;
  if(this.pending)return this.status==='unconfirmed';
  if(!['ready','processing'].includes(this.status))return false;
  return !(this.accepted||this.model.processing)||this.now()>=this.fastDownUntil&&!!this.fastClient();
 }
 get idleStatus(){return this.accepted||this.model?.processing?'processing':'ready';}
 // V07: Reconcile exclusively by request_id. Text equality (m.body === t.message) is forbidden.
 reconcileFast(){
  const messages=this.model?.messages||[],jobs=this.model?.jobs||[],cutoff=this.now()-10*60000;
  const persistedRequests=new Set();
  for(const m of messages){if(m.request_id&&m.role==='assistant')persistedRequests.add(m.request_id);}
  const completedJobs=new Set(jobs.filter(j=>j.status==='completed').map(j=>j.request_id));
  const before=this.fastTurns.length;
  let reconciled=false;
  this.fastTurns=this.fastTurns.filter(t=>{
   if(this.cancelledRequests.has(t.request_id))return false;
   if(t.phase!=='done')return true;
   const matched=persistedRequests.has(t.request_id)||completedJobs.has(t.request_id);
   if(matched)reconciled=true;
   return !matched&&!(t.saved&&t.finished<cutoff);
  });
  if(reconciled||(before>this.fastTurns.length&&this.fastTurns.length===0)){this.fastNotice='';this.diagnostic=null;}
 }
 // V08 + Negative #5: Reconcile a valid late response strictly by request_id; never resurrect cancelled actions.
 reconcileLateResponse({request_id,message='',reply='',saved=true,meta=null}={}){
  if(!text(request_id)||!this.model||!this.selection)return false;
  if(this.cancelledRequests.has(request_id))return false;
  const persisted=this.model.messages.some(m=>m.role==='assistant'&&m.request_id===request_id);
  const existingTurn=this.fastTurns.find(t=>t.request_id===request_id);
  const matchesPending=this.pending?.request_id===request_id;
  const matchesAccepted=this.accepted?.request_id===request_id;
  const matchesJob=this.model.jobs.some(j=>j.request_id===request_id);
  if(!persisted&&!existingTurn&&!matchesPending&&!matchesAccepted&&!matchesJob)return false;
  this.diagnostic=null;this.fastNotice='';
  if(matchesPending)this.pending=null;
  if(matchesAccepted)this.accepted=null;
  if(persisted){
   this.fastTurns=this.fastTurns.filter(t=>t.request_id!==request_id);
   this.status=this.pending?'unconfirmed':this.idleStatus;this.emit();return true;
  }
  if(existingTurn){
   existingTurn.reply=typeof reply==='string'?reply:existingTurn.reply;
   existingTurn.phase='done';existingTurn.saved=saved===true;existingTurn.finished=this.now();
   if(meta)existingTurn.meta={...existingTurn.meta,...meta};
  }else if(typeof reply==='string'&&reply.trim()){
   this.fastTurns.push({id:request_id,request_id,message:typeof message==='string'&&message?message:(this.pending?.message||''),reply,phase:'done',saved:saved===true,meta,created_at:new Date(this.now()).toISOString(),finished:this.now()});
  }
  this.status=this.pending?'unconfirmed':this.idleStatus;this.emit();return true;
 }
 async cancel(requestId=null){
  const target=text(requestId)?requestId:(this.activeRequestId||this.pending?.request_id||this.fastTurns.find(t=>t.phase!=='done')?.request_id||null);
  if(!text(target))return false;
  this.cancelledRequests.add(target);
  if(this.activeRequestId===target){this.fastAbort?.abort();this.fastAbort=null;this.activeRequestId=null;}
  this.fastTurns=this.fastTurns.filter(t=>t.request_id!==target);
  if(this.pending?.request_id===target)this.pending=null;
  if(this.accepted?.request_id===target)this.accepted=null;
  if(this.fallbackRequestId===target)this.fallbackRequestId=null;
  this.fastNotice=FAST_NOTICES.request_cancelled;
  this.status=this.selection?this.idleStatus:'disconnected';
  this.emit();
  const client=this.fastClient();
  if(client&&typeof client.cancel==='function'&&this.selection?.case_id){
   try{await client.cancel({case_id:this.selection.case_id,request_id:target});}catch{/* server cancel is best-effort alongside local tombstone */}
  }
  return true;
 }
 // Serializable pure in-memory recovery snapshot (zero browser storage) for client reload during fallback.
 exportRecoveryState(){
  return structuredClone({
   case_id:this.selection?.case_id||this.requestedCaseId||null,
   pending:this.pending,
   accepted:this.accepted,
   fastTurns:this.fastTurns.map(t=>({...t})),
   cancelledRequests:[...this.cancelledRequests],
   attemptSeq:this.attemptSeq
  });
 }
 applyRecoveryState(snapshot){
  if(!snapshot||typeof snapshot!=='object')return false;
  if(this.selection&&snapshot.case_id&&snapshot.case_id!==this.selection.case_id)return false;
  if(Number.isSafeInteger(snapshot.attemptSeq)&&snapshot.attemptSeq>this.attemptSeq)this.attemptSeq=snapshot.attemptSeq;
  for(const id of Array.isArray(snapshot.cancelledRequests)?snapshot.cancelledRequests:[]){
   if(text(id))this.cancelledRequests.add(id);
  }
  const jobReqs=new Set((this.model?.jobs||[]).map(j=>j.request_id));
  const msgReqs=new Set((this.model?.messages||[]).map(m=>m.request_id).filter(Boolean));
  if(snapshot.pending&&text(snapshot.pending.request_id)&&snapshot.pending.case_id===this.selection?.case_id&&!this.cancelledRequests.has(snapshot.pending.request_id)){
   if(!jobReqs.has(snapshot.pending.request_id)&&!msgReqs.has(snapshot.pending.request_id)){
    this.pending=structuredClone(snapshot.pending);
    this.status='unconfirmed';
   }
  }
  if(snapshot.accepted&&text(snapshot.accepted.job_id)&&!this.cancelledRequests.has(snapshot.accepted.request_id||'')){
   if(!this.model?.messages.some(m=>m.job_id===snapshot.accepted.job_id||(snapshot.accepted.request_id&&m.request_id===snapshot.accepted.request_id&&m.role==='assistant'))){
    this.accepted=structuredClone(snapshot.accepted);
   }
  }
  if(Array.isArray(snapshot.fastTurns)){
   for(const t of snapshot.fastTurns){
    if(!t||!text(t.request_id)||this.cancelledRequests.has(t.request_id))continue;
    if(this.fastTurns.some(existing=>existing.request_id===t.request_id))continue;
    this.fastTurns.push({...t});
   }
  }
  this.reconcileFast();
  if(!this.pending&&this.selection)this.status=this.idleStatus;
  this.emit();
  return true;
 }
 restoreRecoveryState(snapshot){
  if(!snapshot||typeof snapshot!=='object')return false;
  if(this.selection&&this.model)return this.applyRecoveryState(snapshot);
  this.recoverySnapshot=structuredClone(snapshot);
  return true;
 }
 get recoverable(){return this.status==='reconnecting'||(this.status==='unavailable'&&transientCodes.has(this.diagnostic?.code));}
 get stoppedMessage(){
  const job=this.model?.jobs.at(-1);
  return job?.status==='stopped'?this.model.messages.filter(m=>m.role==='user'&&m.job_id===job.id).at(-1)?.body||null:null;
 }
 async retryStopped(){const message=this.stoppedMessage;return message?this.send(message):false;}
 emit(){this.notify(this);}
 async call(method,payload){
  const transport=typeof this.transport==='function'?this.transport():this.transport;
  if(!transport||typeof transport[method]!=='function')throw Error('unavailable');
  let timer;try{return await Promise.race([transport[method](structuredClone(payload)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),this.timeout);})]);}finally{clearTimeout(timer);}
 }
 close(){this.epoch++;this.fastAbort?.abort();this.fastAbort=null;this.activeRequestId=null;this.fallbackRequestId=null;this.fastTurns=[];this.fastNotice='';this.fastClientRef=null;this.requestedCaseId=null;this.selection=null;this.model=null;this.pending=null;this.accepted=null;this.diagnostic=null;this.stale=false;this.status='disconnected';this.busy=false;this.emit();}
 async readHistoryPage(caseId,{cursor=null,limit=null}={}){
  const payload={case_id:caseId,...(cursor!==null?{cursor}:{}),...(limit!==null?{limit}:{})};
  return validateConversation(checked(await this.call('read',payload)),caseId);
 }
 async open(caseId=null,options={}){
  if(caseId!==null&&!text(caseId))return false;
  const savedRecovery=this.recoverySnapshot;
  this.close();this.recoverySnapshot=null;this.requestedCaseId=caseId;this.forgetProfile();const epoch=this.epoch;this.busy=true;this.status='loading';this.emit();
  let step='expediente';
  try{
   const selection=validateSelection(checked(await this.call('resolveCurrent',this.requestedCaseId?{case_id:this.requestedCaseId}:{})));
   if(epoch!==this.epoch)return false;
   if(this.requestedCaseId&&selection.case_id!==this.requestedCaseId)throw Error('case_changed');
   step='historial';
   const initialLimit=Number.isSafeInteger(options?.pageLimit)?options.pageLimit:null;
   let model;
   try{
    model=await this.readHistoryPage(selection.case_id,{limit:initialLimit});
   }catch(err){
    if(diagnosticCode(err)==='response_limit'&&initialLimit===null){
     model=await this.readHistoryPage(selection.case_id,{limit:DEFAULT_HISTORY_PAGE_LIMIT});
    }else throw err;
   }
   if(epoch!==this.epoch)return false;
   this.selection=selection;this.model=model;this.stale=false;this.setProfile(selection.avatar);this.status=model.processing?'processing':'ready';this.reconcileFast();
   if(savedRecovery)this.applyRecoveryState(savedRecovery);
   if(selection.can_enqueue&&selection.agent_ready)void this.fastClient()?.warm(selection.case_id);return true;
  }catch(error){if(epoch===this.epoch){this.selection=null;this.model=null;if(!transientCodes.has(diagnosticCode(error)))this.forgetProfile();this.diagnostic={step,code:diagnosticCode(error)};this.status='unavailable';}return false;}
  finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
 }
 async loadMore({limit=DEFAULT_HISTORY_PAGE_LIMIT}={}){
  if(this.busy||!this.selection||!this.hasMoreHistory)return false;
  const epoch=this.epoch,cursor=this.model.pagination.next_cursor;
  this.busy=true;this.emit();
  try{
   const nextModel=await this.readHistoryPage(this.selection.case_id,{cursor,limit});
   if(epoch!==this.epoch)return false;
   if(nextModel.pagination.has_more&&nextModel.pagination.next_cursor===cursor)throw Error('invalid_cursor');
   this.model={
    ...this.model,
    revision:nextModel.revision,
    updated_at:nextModel.updated_at||this.model.updated_at,
    messages:mergeConversationPages(this.model.messages,nextModel.messages),
    jobs:mergeConversationPages(this.model.jobs,nextModel.jobs),
    events:mergeConversationPages(this.model.events,nextModel.events),
    processing:this.model.processing||nextModel.processing,
    pagination:nextModel.pagination
   };
   this.reconcileFast();
   return true;
  }catch(error){
   if(epoch===this.epoch)this.diagnostic={step:'paginación',code:diagnosticCode(error)};
   return false;
  }finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
 }
 async loadAllPages({limit=DEFAULT_HISTORY_PAGE_LIMIT,maxPages=500}={}){
  if(!this.selection||!this.model)return false;
  let pages=0;
  while(this.hasMoreHistory&&pages<maxPages){
   const ok=await this.loadMore({limit});
   if(!ok)return false;
   pages++;
  }
  return !this.hasMoreHistory;
 }
 async refresh(){
  if(this.busy||!this.selection)return false;
  const epoch=this.epoch;this.busy=true;this.emit();
  try{
   const selection=validateSelection(checked(await this.call('resolveCurrent',this.requestedCaseId?{case_id:this.requestedCaseId}:{})));
   if(epoch!==this.epoch)return false;
   if(selection.case_id!==this.selection.case_id)throw Error('case_changed');
   const model=await this.readHistoryPage(this.selection.case_id);
   if(epoch!==this.epoch)return false;
   this.selection=selection;this.setProfile(selection.avatar);this.diagnostic=null;this.stale=false;
   this.model=model;this.reconcileFast();
   if(this.pending&&(model.jobs.some(j=>j.request_id===this.pending.request_id)||model.messages.some(m=>m.request_id===this.pending.request_id))){this.pending=null;this.fastNotice='';}
   if(this.accepted&&(model.messages.some(m=>m.job_id===this.accepted.job_id||(this.accepted.request_id&&m.request_id===this.accepted.request_id&&m.role==='assistant')))){this.accepted=null;this.fastNotice='';}
   this.status=this.pending?'unconfirmed':this.accepted||model.processing?'processing':'ready';return true;
  }catch(error){if(epoch===this.epoch){
   const code=diagnosticCode(error);
   if(transientCodes.has(code)){
    // This is the last authorized view, not permission to send while offline.
    this.stale=true;this.status='reconnecting';
   }else{
    this.model=null;this.forgetProfile();this.selection=null;this.pending=null;this.accepted=null;this.stale=false;this.status='unavailable';
   }
   this.diagnostic={step:'actualización',code};
  }return false;}
  finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
 }
 async sendFast(message,logicalRequestId=null){
  const client=this.fastClient(),msgText=message.trim(),epoch=this.epoch,caseId=this.selection.case_id;
  const requestId=text(logicalRequestId)?logicalRequestId:this.uuid();
  if(this.cancelledRequests.has(requestId))return false;
  const attemptId=this.nextAttemptId(requestId);
  const turn={id:requestId,request_id:requestId,attempt_id:attemptId,message:msgText,reply:'',phase:'thinking',saved:false,meta:null,created_at:new Date(this.now()).toISOString(),finished:0};
  const controller=new AbortController();this.fastAbort=controller;this.activeRequestId=requestId;
  this.fastTurns.push(turn);this.fastNotice='';this.busy=true;this.status='streaming';this.emit();
  try{
   const result=await client.turn({case_id:caseId,message:msgText,request_id:requestId,attempt_id:attemptId,signal:controller.signal,onEvent:(name,data)=>{
    if(epoch!==this.epoch||this.cancelledRequests.has(requestId))return;
    if(name==='route')turn.meta={model:data.model,tier:data.tier,effort:data.effort,router:data.router};
    else if(name==='delta'&&typeof data?.text==='string'){turn.reply+=data.text;turn.phase='streaming';}
    else return;
    this.emit();
   }});
   if(epoch!==this.epoch||this.cancelledRequests.has(requestId)){this.fastTurns=this.fastTurns.filter(t=>t.request_id!==requestId);return false;}
   turn.reply=result.final.reply;turn.phase='done';turn.finished=this.now();turn.saved=result.saved===true;
   turn.meta={...turn.meta,model:result.final.model,tier:result.final.tier,ttft_ms:result.final.ttft_ms,total_ms:result.final.total_ms};
   this.diagnostic=null;this.fastNotice='';
   this.status=this.idleStatus;return true;
  }catch(error){
   if(epoch!==this.epoch)return false;
   this.fastTurns=this.fastTurns.filter(t=>t!==turn);this.status=this.idleStatus;
   if(this.cancelledRequests.has(requestId))return false;
   if(FAST_FALLBACK.has(error?.code)&&!error.started){this.fastDownUntil=this.now()+60000;this.fallbackRequestId=requestId;return 'fallback';}
   this.fastNotice=FAST_NOTICES[error?.code]??'No se pudo completar la respuesta. Tu mensaje no se guardó.';return false;
  }finally{
   if(this.fastAbort===controller){this.fastAbort=null;if(this.activeRequestId===requestId)this.activeRequestId=null;}
   if(epoch===this.epoch){this.busy=false;this.emit();if(turn.phase==='done'&&turn.saved&&!this.cancelledRequests.has(requestId))setTimeout(()=>{if(epoch===this.epoch)void this.refresh();},0);}
  }
 }
 async send(message){
  let logicalRequestId=null;
  if(!this.pending&&this.canSend&&typeof message==='string'&&message.trim()&&message.length<=8000&&this.now()>=this.fastDownUntil&&this.fastClient()){
   logicalRequestId=this.uuid();
   const outcome=await this.sendFast(message,logicalRequestId);
   if(outcome!=='fallback')return outcome;
   const carriedId=this.fallbackRequestId||logicalRequestId;this.fallbackRequestId=null;
   if(this.cancelledRequests.has(carriedId))return false;
   logicalRequestId=carriedId;
   if(this.accepted||this.model?.processing){
    this.fastNotice='La conversación no está disponible por el momento. Tu borrador se conserva y el trabajo anterior continúa; no se creó otro encargo.';this.emit();return false;
   }
  }
  if(this.busy||this.stale||!['ready','unconfirmed'].includes(this.status)||!this.selection?.can_enqueue||!this.selection?.agent_ready)return false;
  if(!this.pending){
   if(this.status!=='ready'||!this.model||this.model.processing||typeof message!=='string'||!message.trim()||message.length>8000)return false;
   const requestId=text(logicalRequestId)?logicalRequestId:this.uuid();
   if(this.cancelledRequests.has(requestId))return false;
   this.pending={case_id:this.selection.case_id,expected_revision:this.model.revision,request_id:requestId,message:message.trim()};
  }
  if(this.cancelledRequests.has(this.pending.request_id)){this.pending=null;this.status=this.idleStatus;this.emit();return false;}
  this.nextAttemptId(this.pending.request_id);
  const epoch=this.epoch,currentReqId=this.pending.request_id;this.activeRequestId=currentReqId;this.busy=true;this.status='sending';this.emit();
  let confirmed=false;
  try{
   const ack=await this.call('enqueue',this.pending);
   if(ack?.ok===false&&['unauthorized','session_changed'].includes(ack.error))throw Error(ack.error);
   if(epoch!==this.epoch||this.cancelledRequests.has(currentReqId))return false;
   if(ack?.ok===false&&['stale_revision','case_busy','request_id_reused','request_id_payload_mismatch','request_cancelled'].includes(ack.error)){this.pending=null;this.status='conflict';this.diagnostic={step:'envío',code:ack.error};return false;}
   if(ack?.ok!==true||ack.case_id!==this.pending.case_id||ack.request_id!==this.pending.request_id||ack.source_revision!==this.pending.expected_revision||!text(ack.job_id)||ack.state!=='queued')throw Error('unconfirmed');
   this.accepted={job_id:ack.job_id,request_id:this.pending.request_id,message:this.pending.message};this.pending=null;this.diagnostic=null;this.fastNotice='';this.status='processing';confirmed=true;
  }catch(error){if(epoch===this.epoch&&!this.cancelledRequests.has(currentReqId)){
   if(['unauthorized','session_changed'].includes(error?.message)){this.forgetProfile();this.selection=null;this.model=null;this.pending=null;this.accepted=null;this.diagnostic={step:'envío',code:error.message};this.status='unavailable';}
   else this.status='unconfirmed';
  }}
  finally{if(this.activeRequestId===currentReqId)this.activeRequestId=null;if(epoch===this.epoch){this.busy=false;this.emit();}}
  if(confirmed)await this.refresh();return confirmed&&epoch===this.epoch;
 }
}

export function createFrameTransport(win,timeout=55000){
 let alive=true;const waiting=new Map();
 const receive=e=>{
  if(e.origin!==win.location.origin||e.source!==win.parent||e.data?.type!=='yod:case:result'||e.data.version!==1)return;
  const item=waiting.get(e.data.id);if(!item)return;waiting.delete(e.data.id);clearTimeout(item.timer);
  if(e.data.error)item.reject(Error(diagnosticCodes.has(e.data.error)?e.data.error:'unavailable'));else item.resolve(e.data.result);
 };
 win.addEventListener('message',receive);
 const request=(method,payload)=>new Promise((resolve,reject)=>{
  if(!alive||win.parent===win){reject(Error('outside_os'));return;}
  const id=win.crypto.randomUUID();const timer=setTimeout(()=>{waiting.delete(id);reject(Error('timeout'));},timeout);
  waiting.set(id,{resolve,reject,timer});win.parent.postMessage({type:'yod:case:request',version:1,id,method,payload},win.location.origin);
 });
 return {listAuthorized:p=>request('listAuthorized',p),readOfficePermissions:p=>request('readOfficePermissions',p),readOfficePending:p=>request('readOfficePending',p),readVisits:p=>request('readVisits',p),recordVisit:p=>request('recordVisit',p),mintFastSession:p=>request('mintFastSession',p),resolveCurrent:p=>request('resolveCurrent',p),read:p=>request('read',p),enqueue:p=>request('enqueue',p),readGoals:p=>request('readGoals',p),createGoal:p=>request('createGoal',p),reviewGoal:p=>request('reviewGoal',p),dispose(){alive=false;win.removeEventListener('message',receive);for(const item of waiting.values()){clearTimeout(item.timer);item.reject(Error('closed'));}waiting.clear();}};
}
