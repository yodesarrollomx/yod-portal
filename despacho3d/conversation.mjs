import {validateSelection,safeDocumentUrl} from './selection-contract.mjs?v=m1705';
export {validateSelection,safeDocumentUrl};
import {createFastLaneClient} from './fast-lane.mjs?v=m1705';
export {createFrameTransport,readPorteroSessionToken} from './frame-transport.mjs?v=m1705';

export const MAX_PAGE_MODEL_BYTES=1048576;
export const MAX_ASSEMBLED_HISTORY_ITEMS=50000;
export const DEFAULT_HISTORY_PAGE_LIMIT=50;
const PENDING_RECOVERY_PREFIX='yod:despacho:pending:v1:';
const PENDING_RECOVERY_TTL_MS=24*60*60*1000;
const SHA256_K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function sha256Hex(input){
 const bytes=new TextEncoder().encode(String(input)),bitLen=bytes.length*8;
 const padded=new Uint8Array(((bytes.length+9+63)&~63));padded.set(bytes);padded[bytes.length]=0x80;
 const view=new DataView(padded.buffer);view.setUint32(padded.length-8,Math.floor(bitLen/0x100000000),false);view.setUint32(padded.length-4,bitLen>>>0,false);
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
 const w=new Uint32Array(64);
 for(let o=0;o<padded.length;o+=64){
  for(let i=0;i<16;i++)w[i]=view.getUint32(o+i*4,false);
  for(let i=16;i<64;i++){const s0=((w[i-15]>>>7)|(w[i-15]<<25))^((w[i-15]>>>18)|(w[i-15]<<14))^(w[i-15]>>>3);const s1=((w[i-2]>>>17)|(w[i-2]<<15))^((w[i-2]>>>19)|(w[i-2]<<13))^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;}
  let a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],k=h[7];
  for(let i=0;i<64;i++){const S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7));const ch=(e&f)^((~e)&g);const t1=(k+S1+ch+SHA256_K[i]+w[i])>>>0;const S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10));const maj=(a&b)^(a&c)^(b&c);const t2=(S0+maj)>>>0;k=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
  h[0]=(h[0]+a)>>>0;h[1]=(h[1]+b)>>>0;h[2]=(h[2]+c)>>>0;h[3]=(h[3]+d)>>>0;h[4]=(h[4]+e)>>>0;h[5]=(h[5]+f)>>>0;h[6]=(h[6]+g)>>>0;h[7]=(h[7]+k)>>>0;
 }
 return Array.from(h,v=>v.toString(16).padStart(8,'0')).join('');
}
function pendingPayloadHash(caseId,message){return sha256Hex(JSON.stringify({case_id:String(caseId),message:String(message||'').trim()}));}
function actorKeyHash(actorId){return sha256Hex('actor:'+String(actorId).trim().toLowerCase());}
function extractActorFromRecord(v){
 if(!v||typeof v!=='object')return null;
 for(const k of ['actor_id','actor','user_id','user_email','sub']){
  if(typeof v[k]==='string'&&v[k].trim().length>0&&v[k].trim().length<=256)return v[k].trim().toLowerCase();
 }
 if(v.session&&typeof v.session==='object'){
  for(const k of ['actor_id','actor','user_id','user_email','sub']){
   if(typeof v.session[k]==='string'&&v.session[k].trim().length>0&&v.session[k].trim().length<=256)return v.session[k].trim().toLowerCase();
  }
 }
 return null;
}
function resolveRecoveryStore(injected){
 if(injected===false)return null;
 if(injected&&typeof injected.getItem==='function'&&typeof injected.setItem==='function'&&typeof injected.removeItem==='function')return injected;
 try{const s=globalThis.sessionStorage;if(s&&typeof s.getItem==='function'&&typeof s.setItem==='function'&&typeof s.removeItem==='function')return s;}catch{/* storage unavailable */}
 return null;
}
function assertCompleteTotals(model){
 const p=model?.pagination;
 if(!p||p.has_more!==false)return;
 if(Number.isSafeInteger(p.total_count)&&model.messages.length!==p.total_count)throw Error('incomplete_history');
 if(Number.isSafeInteger(p.total_jobs)&&model.jobs.length!==p.total_jobs)throw Error('incomplete_history');
 if(Number.isSafeInteger(p.total_events)&&model.events.length!==p.total_events)throw Error('incomplete_history');
}
const text=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
// The canonical backend returns this exact empty state before the first turn.
// A missing history timestamp is not a missing or unauthorized source index.
const initialState=(v,id)=>v.state?.case_id===id&&v.state.revision===''&&v.state.active_job_id===''&&v.state.updated_at===''&&['conversation','jobs','events'].every(k=>Array.isArray(v[k])&&v[k].length===0);
const active=new Set(['queued','running','claimed']);
const FAST_FALLBACK=new Set(['unavailable','unauthorized','fast_lane_unavailable','model_unavailable','context_unavailable']);
const FAST_NOTICES={busy:'El autón sigue respondiendo el mensaje anterior. Espera un momento y vuelve a enviar.',rate_limited:'Demasiados mensajes seguidos. Espera unos minutos.',model_failed:'La respuesta no se completó. Tu mensaje no se guardó; puedes volver a enviarlo.',storage_unavailable:'No se pudo guardar temporalmente la respuesta. Puedes reintentar con la misma solicitud sin repetirla.',auth_unavailable:'El servicio del modelo rechazó la conexión. Tu mensaje no se guardó.',provider_busy:'El modelo está saturado. Tu mensaje no se guardó; vuelve a intentarlo.',cancelled:'',request_cancelled:'La acción fue cancelada y no se aplicó.',cancel_uncertain:'No se pudo confirmar la cancelación. Actualiza el expediente para verificar el estado real de tu solicitud.',request_id_payload_mismatch:'El identificador de solicitud ya corresponde a otro mensaje distinto.',request_id_reused:'Ese identificador de solicitud ya fue utilizado.',invalid_request:'No se pudo enviar ese mensaje.',quota_exceeded:'Se alcanzó el tope mensual ordinario. Dirección puede activar la Reserva de Dirección para continuar.',director_reserve_exhausted:'La Reserva de Dirección del mes se agotó.',director_reserve_forbidden:'Solo Dirección puede usar la Reserva de Dirección.',privacy_tier_blocked:'Ese motor no cumple privacidad cero-retención para expedientes privados.'};
const diagnosticCodes=new Set(['unauthorized','session_changed','timeout','unavailable','despacho_not_ready','invalid_selection','invalid_snapshot','invalid_message','invalid_job','invalid_event','seleccion_invalida','enlace_invalido','outside_os','case_changed','stale_revision','session_pending','transport_busy','lock_busy','response_limit','invalid_response','request_id_payload_mismatch','request_id_reused','request_cancelled','invalid_cursor','incomplete_history']);
const transientCodes=new Set(['timeout','unavailable','transport_busy','lock_busy','session_pending']);
const diagnosticCode=e=>diagnosticCodes.has(e?.message)?e.message:'unavailable';
function checked(v){if(v?.ok===false)throw Error(diagnosticCodes.has(v.error)?v.error:'unavailable');return v;}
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
function mergeJobPages(existing=[],incoming=[]){
 const incomingIds=new Set();
 for(const item of Array.isArray(incoming)?incoming:[]){if(item&&text(item.id))incomingIds.add(item.id);}
 const seen=new Set(),merged=[];
 for(const item of Array.isArray(existing)?existing:[]){
  if(!item||!text(item.id)||seen.has(item.id)||incomingIds.has(item.id))continue;
  seen.add(item.id);merged.push(item);
 }
 for(const item of Array.isArray(incoming)?incoming:[]){
  if(!item||!text(item.id)||seen.has(item.id))continue;
  seen.add(item.id);merged.push(item);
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
 if(p.total_jobs!==undefined&&(!Number.isSafeInteger(p.total_jobs)||p.total_jobs<0))throw Error('invalid_snapshot');
 if(p.total_events!==undefined&&(!Number.isSafeInteger(p.total_events)||p.total_events<0))throw Error('invalid_snapshot');
 if(p.active_jobs_count!==undefined&&(!Number.isSafeInteger(p.active_jobs_count)||p.active_jobs_count<0))throw Error('invalid_snapshot');
 if(p.processing!==undefined&&typeof p.processing!=='boolean')throw Error('invalid_snapshot');
 return {cursor:p.cursor??null,next_cursor:p.next_cursor??null,has_more:p.has_more,page_size:p.page_size??count,...(p.total_count!==undefined?{total_count:p.total_count}:{}),...(p.page_bytes!==undefined?{page_bytes:p.page_bytes}:{}),...(p.total_jobs!==undefined?{total_jobs:p.total_jobs}:{}),...(p.total_events!==undefined?{total_events:p.total_events}:{}),...(p.active_jobs_count!==undefined?{active_jobs_count:p.active_jobs_count}:{}),...(p.processing!==undefined?{processing:p.processing}:{})};
}
export function validateConversation(v,id){
 if(!v||v.ok!==true||v.case_id!==id||!text(v.source_revision)||!v.context||v.context.identity?.case_id!==id||!text(v.context.identity.name,200)||(!date(v.state?.updated_at)&&!initialState(v,id))||!Array.isArray(v.conversation)||!Array.isArray(v.jobs)||!Array.isArray(v.events))throw Error('invalid_snapshot');
 if(v.conversation.length>1000||v.jobs.length>1000||v.events.length>1000||JSON.stringify(v).length>2097152){const err=Error('invalid_snapshot');err.oversized=true;throw err;}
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
 const model={case_id:id,revision:v.source_revision,updated_at:v.state.updated_at||null,messages,jobs,events,memory,documents,decisions:[],processing:jobs.some(j=>active.has(j.status))||pagination.processing===true,pagination};
 // Preserve every validated row and never truncate; a single unpaginated page stays
 // bounded by MAX_PAGE_MODEL_BYTES while full multi-MB histories stream via pagination.
 if(JSON.stringify(model).length>MAX_PAGE_MODEL_BYTES){const err=Error('invalid_snapshot');err.oversized=true;throw err;}
 return model;
}
export class Conversation {
 constructor({transport,notify=()=>{},uuid=()=>crypto.randomUUID(),timeout=55000,fast=null,sessions=null,now=()=>Date.now(),recoveryStore=undefined,actorId=null,getActor=null}){Object.assign(this,{transport,notify,uuid,timeout,now,fastOverride:fast,sessions,recoveryStoreOption:recoveryStore,actorIdOption:actorId,getActorOption:getActor,currentActor:null,lastSnapshotActor:null,sessionPinRelease:null,fastClientRef:null,fastTurns:[],fastNotice:'',fastNoticeRequestId:null,fastNoticesByRequest:new Map(),cancelStates:new Map(),cancelRequestsInFlight:new Map(),lastCancelOutcome:null,slowTouchedRequests:new Set(),diagnosticRequestId:null,fastDownUntil:0,fastAbort:null,selection:null,model:null,pending:null,pendingFast:null,pendingPayloadHash:null,accepted:null,status:'disconnected',busy:false,epoch:0,profile:null,stale:false,profileListeners:new Set(),attemptSeq:0,lastAttemptId:null,attemptHistory:new Map(),cancelledRequests:new Set(),activeRequestId:null,fallbackRequestId:null,recoverySnapshot:null,paginatedMode:false,pageLimit:null});}
 isSlowTouched(reqId){
  return text(reqId)&&(this.slowTouchedRequests.has(reqId)
   ||this.pending?.request_id===reqId
   ||this.accepted?.request_id===reqId
   ||this.model?.jobs?.some(j=>j.request_id===reqId)===true);
 }
 recoveryStore(){return resolveRecoveryStore(this.recoveryStoreOption);}
 // R4-03: Resolve authenticated actor identity; fail closed (null) if unverified so receipts NEVER cross actors.
 resolveActorIdentity(){
  if(typeof this.getActorOption==='function'){
   try{const a=this.getActorOption();if(text(a,256))return a.trim().toLowerCase();}catch{/* ignore */}
  }
  if(text(this.actorIdOption,256))return this.actorIdOption.trim().toLowerCase();
  const fromSelection=extractActorFromRecord(this.selection);
  if(fromSelection)return fromSelection;
  if(text(this.currentActor,256))return this.currentActor;
  const fromModel=extractActorFromRecord(this.model);
  if(fromModel)return fromModel;
  if(text(this.lastSnapshotActor,256))return this.lastSnapshotActor;
  const tr=typeof this.transport==='function'?this.transport():this.transport;
  if(tr){
   try{
    const ta=typeof tr.getActor==='function'?tr.getActor():extractActorFromRecord(tr);
    if(text(ta,256))return ta.trim().toLowerCase();
   }catch{/* ignore */}
  }
  return null;
 }
 resolveActorKey(){
  const actor=this.resolveActorIdentity();
  return actor?actorKeyHash(actor):null;
 }
 // R4-03: Persist ONLY an opaque, actor-bound v2 receipt (ZERO plaintext message in sessionStorage).
 savePendingReceipt(pending,attemptCount){
  const store=this.recoveryStore();
  const actorKey=this.resolveActorKey();
  if(!store||!actorKey||!pending||!text(pending.case_id)||!text(pending.request_id)||!text(pending.expected_revision)||typeof pending.message!=='string'||!pending.message.trim())return;
  const trimmed=pending.message.trim();
  const receipt={version:2,case_id:pending.case_id,operation:'enqueue',actor_key:actorKey,request_id:pending.request_id,payload_hash:pendingPayloadHash(pending.case_id,trimmed),expected_revision:pending.expected_revision,attempt_count:Number.isSafeInteger(attemptCount)&&attemptCount>=1?attemptCount:1,created_at:new Date(this.now()).toISOString()};
  try{store.setItem(PENDING_RECOVERY_PREFIX+pending.case_id,JSON.stringify(receipt));}catch{/* storage best-effort */}
 }
 loadPendingReceipt(caseId){
  const store=this.recoveryStore();
  if(!store||!text(caseId))return null;
  let raw=null;try{raw=store.getItem(PENDING_RECOVERY_PREFIX+caseId);}catch{return null;}
  if(typeof raw!=='string'||!raw)return null;
  const actorKey=this.resolveActorKey();
  // Fail closed if actor identity is unverified: clear foreign/unattributed receipt and never restore.
  if(!actorKey){this.clearPendingReceipt(caseId);return null;}
  let rec=null;try{rec=JSON.parse(raw);}catch{this.clearPendingReceipt(caseId);return null;}
  if(!rec||rec.version!==2||rec.case_id!==caseId||rec.operation!=='enqueue'||!text(rec.actor_key,128)||!text(rec.request_id)||!text(rec.expected_revision)||!text(rec.payload_hash,128)||!Number.isSafeInteger(rec.attempt_count)||rec.attempt_count<1||!date(rec.created_at)||Object.prototype.hasOwnProperty.call(rec,'message')){this.clearPendingReceipt(caseId);return null;}
  if(rec.actor_key!==actorKey){this.clearPendingReceipt(caseId);return null;}
  if(Math.abs(this.now()-Date.parse(rec.created_at))>PENDING_RECOVERY_TTL_MS){this.clearPendingReceipt(caseId);return null;}
  return rec;
 }
 clearPendingReceipt(caseId,expectedRequestId=null){
  const store=this.recoveryStore();
  if(!store||!text(caseId))return;
  const key=PENDING_RECOVERY_PREFIX+caseId;
  try{
   if(expectedRequestId){
    const raw=store.getItem(key);
    if(typeof raw==='string'&&raw){
     const rec=JSON.parse(raw);
     if(rec&&rec.request_id&&rec.request_id!==expectedRequestId)return;
    }
   }
   store.removeItem(key);
  }catch{/* storage best-effort */}
 }
 reconcileStoredPending(caseId){
  const receipt=this.loadPendingReceipt(caseId);
  if(!receipt)return;
  const reqId=receipt.request_id;
  const alreadyVisible=this.cancelledRequests.has(reqId)
   ||this.model?.jobs.some(j=>j.request_id===reqId)
   ||this.model?.messages.some(m=>m.request_id===reqId)
   ||this.fastTurns.some(t=>t.request_id===reqId);
  if(alreadyVisible){this.clearPendingReceipt(caseId,reqId);return;}
  if(!this.pending){
   this.slowTouchedRequests.add(reqId);
   this.pending={case_id:receipt.case_id,expected_revision:receipt.expected_revision,request_id:reqId,message:null};
   this.pendingPayloadHash=receipt.payload_hash;
   if(receipt.attempt_count>this.attemptSeq)this.attemptSeq=receipt.attempt_count;
   this.status='unconfirmed';
  }
 }
 // R4-03: If the draft is already in memory (pre-reload), retry directly; after reload with an opaque
 // receipt (no plaintext in sessionStorage), the caller MUST supply the matching draft text.
 async retryPending(draftMessage=null){
  if(!this.pending||this.status!=='unconfirmed')return false;
  if(text(this.pending.message,8000))return this.send(this.pending.message);
  if(typeof draftMessage!=='string'||!draftMessage.trim()||draftMessage.length>8000)return false;
  if(this.pendingPayloadHash&&pendingPayloadHash(this.pending.case_id,draftMessage.trim())!==this.pendingPayloadHash)return false;
  return this.send(draftMessage);
 }
 nextAttemptId(requestId){
  const attemptId=requestId+':att-'+(++this.attemptSeq);
  this.lastAttemptId=attemptId;
  const list=this.attemptHistory.get(requestId)||[];list.push(attemptId);this.attemptHistory.set(requestId,list);
  return attemptId;
 }
 // R2-05: Bind error/uncertainty notices to their exact request_id so reconciling one operation
 // clears ONLY its own notice without erasing notices belonging to other request_ids.
 setFastNotice(notice,requestId=null){
  const msg=typeof notice==='string'?notice:'';
  if(requestId&&text(requestId)){
   if(msg){this.fastNoticesByRequest.set(requestId,msg);this.fastNoticeRequestId=requestId;}
   else this.fastNoticesByRequest.delete(requestId);
  }else if(!msg){
   this.fastNoticeRequestId=null;
  }
  this.fastNotice=msg;
 }
 clearNoticeForRequest(requestId){
  if(!text(requestId))return;
  const had=this.fastNoticesByRequest.delete(requestId);
  if(this.diagnosticRequestId===requestId){this.diagnostic=null;this.diagnosticRequestId=null;}
  if(this.fastNoticeRequestId===requestId||had){
   const remaining=[...this.fastNoticesByRequest.entries()];
   if(remaining.length){
    const [lastId,lastMsg]=remaining[remaining.length-1];
    this.fastNoticeRequestId=lastId;this.fastNotice=lastMsg;
   }else{
    this.fastNoticeRequestId=null;this.fastNotice='';
   }
  }
 }
 releaseSessionPin(){this.sessionPinRelease?.();this.sessionPinRelease=null;}
 pinSession(caseId){this.releaseSessionPin();if(this.sessions?.pin&&text(caseId))this.sessionPinRelease=this.sessions.pin(caseId);}
 getProfile(){return this.profile?structuredClone(this.profile):null;}
 subscribeProfile(fn){if(typeof fn!=='function')throw TypeError('A listener is required');this.profileListeners.add(fn);fn(this.getProfile());return()=>this.profileListeners.delete(fn);}
 setProfile(profile){if(JSON.stringify(this.profile)===JSON.stringify(profile))return;this.profile=profile?structuredClone(profile):null;for(const fn of this.profileListeners){try{fn(this.getProfile());}catch{/* A renderer failure must not alter server authorization. */}}}
 forgetProfile(){this.setProfile(null);}
 get pendingNeedsDraft(){return Boolean(this.pending&&!text(this.pending.message,8000));}
 discardPendingAfterVerification(requestId=null){
  if(!this.pending)return false;
  if(requestId&&this.pending.request_id!==requestId)return false;
  const reqId=this.pending.request_id,caseId=this.pending.case_id;
  this.clearPendingReceipt(caseId,reqId);
  this.clearNoticeForRequest(reqId);
  this.pending=null;this.pendingPayloadHash=null;
  this.status=this.selection?this.idleStatus:'disconnected';
  this.emit();
  return true;
 }
 get cancelableRequestId(){
  return this.activeRequestId||this.pendingFast?.request_id||this.pending?.request_id||this.accepted?.request_id||this.fastTurns.find(t=>t.phase!=='done')?.request_id||null;
 }
 fastClient(){
  if(this.fastOverride)return this.fastOverride;
  const transport=typeof this.transport==='function'?this.transport():this.transport;
  if(!transport||typeof transport.mintFastSession!=='function')return null;
  if(!this.fastClientRef||this.fastClientRef.transport!==transport){
   const mint=this.sessions?.ensure
    ? p=>this.sessions.ensure(p.case_id,q=>transport.mintFastSession(q),{priority:true,channel:'human_ui'})
    : p=>transport.mintFastSession({...p,channel:'human_ui'});
   const forgetSession=this.sessions?.forget
    ? id=>this.sessions.forget(id,'human_ui')
    : undefined;
   this.fastClientRef={transport,client:createFastLaneClient({mint,channel:'human_ui',...(forgetSession?{forgetSession}:{})})};
  }
  return this.fastClientRef.client;
 }
 get fastPending(){return this.fastTurns.some(t=>t.phase==='done'||t.phase==='thinking'||t.phase==='streaming');}
 get hasMoreHistory(){return this.model?.pagination?.has_more===true&&text(this.model?.pagination?.next_cursor,256);}
 get canSend(){
  if(this.busy||this.stale||!this.selection?.can_enqueue||!this.selection?.agent_ready||!this.model)return false;
  if(this.pending)return this.status==='unconfirmed';
  if(this.fastTurns.some(t=>t.phase==='thinking'||t.phase==='streaming'))return false;
  if(!['ready','processing'].includes(this.status))return false;
  return !(this.accepted||this.model.processing)||this.now()>=this.fastDownUntil&&!!this.fastClient();
 }
 get idleStatus(){return this.accepted||this.model?.processing?'processing':'ready';}
 // V07 + R2-05: Reconcile exclusively by request_id. Text equality (m.body === t.message) is forbidden.
 // Clears ONLY notices bound to request_ids that received a valid non-cancelled confirmation.
 reconcileFast(){
  const messages=this.model?.messages||[],jobs=this.model?.jobs||[],cutoff=this.now()-10*60000;
  const persistedRequests=new Set();
  const livePorteroRequests=new Set();
  for(const m of messages){
   if(m.request_id)livePorteroRequests.add(m.request_id);
   if(m.request_id&&m.role==='assistant')persistedRequests.add(m.request_id);
  }
  const completedJobs=new Set();
  for(const j of jobs){
   if(!j.request_id)continue;
   if(j.status==='cancelled'){
    this.cancelledRequests.add(j.request_id);
    if(this.cancelStates.get(j.request_id)==='uncertain'){
     this.cancelStates.set(j.request_id,'confirmed');
     this.setFastNotice(FAST_NOTICES.request_cancelled,j.request_id);
    }
    continue;
   }
   livePorteroRequests.add(j.request_id);
   if(j.status==='completed')completedJobs.add(j.request_id);
  }
  // R5-02: Any live/completed job or message in Portero refutes an uncertain cancel and clears stale cancel notices.
  for(const reqId of livePorteroRequests){
   if(this.cancelStates.get(reqId)==='uncertain'){
    this.cancelStates.set(reqId,'rejected');
    this.cancelledRequests.delete(reqId);
    this.clearNoticeForRequest(reqId);
   }
  }
  const confirmedIds=new Set([...persistedRequests,...completedJobs]);
  for(const reqId of confirmedIds){
   if(!this.cancelledRequests.has(reqId)){
    this.clearNoticeForRequest(reqId);
    if(this.cancelStates.get(reqId)==='uncertain')this.cancelStates.set(reqId,'rejected');
   }
  }
  this.fastTurns=this.fastTurns.filter(t=>{
   if(this.cancelledRequests.has(t.request_id))return false;
   if(confirmedIds.has(t.request_id)){this.clearNoticeForRequest(t.request_id);return false;}
   if(t.phase!=='done')return true;
   return !(t.saved&&t.finished<cutoff);
  });
 }
 // V08 + R2-05 + Negative #5: Reconcile a valid late response strictly by request_id; never resurrect cancelled actions.
 reconcileLateResponse({request_id,message='',reply='',saved=true,meta=null}={}){
  if(!text(request_id)||!this.model||!this.selection)return false;
  if(this.cancelledRequests.has(request_id))return false;
  const persisted=this.model.messages.some(m=>m.role==='assistant'&&m.request_id===request_id);
  const existingTurn=this.fastTurns.find(t=>t.request_id===request_id);
  const matchesPending=this.pending?.request_id===request_id;
  const matchesAccepted=this.accepted?.request_id===request_id;
  const matchesJob=this.model.jobs.some(j=>j.request_id===request_id);
  const matchesNotice=this.fastNoticesByRequest.has(request_id);
  if(!persisted&&!existingTurn&&!matchesPending&&!matchesAccepted&&!matchesJob&&!matchesNotice)return false;
  this.clearNoticeForRequest(request_id);
  if(this.diagnostic&&!this.diagnosticRequestId)this.diagnostic=null;
  if(this.fastNotice&&!this.fastNoticeRequestId)this.fastNotice='';
  if(matchesPending){this.clearPendingReceipt(this.selection.case_id,request_id);this.pending=null;this.pendingPayloadHash=null;}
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
 // R2-03: Query server durable operations ledger on open/refresh so a real browser reload
 // recovers pending/in-progress/completed/cancelled operations automatically with 0 manual state handoff.
 async syncServerOperations(caseId,epoch){
  const client=this.fastClient();
  if(!client||typeof client.operations!=='function')return;
  let res=null;
  try{res=await client.operations({case_id:caseId});}catch{return;}
  if(epoch!==this.epoch||!res||res.ok!==true||res.case_id!==caseId||!Array.isArray(res.operations))return;
  const persistedAssistants=new Set((this.model?.messages||[]).filter(m=>m.role==='assistant'&&m.request_id).map(m=>m.request_id));
  const porteroLiveReqs=new Set([
   ...(this.model?.jobs||[]).filter(j=>j.request_id&&j.status!=='cancelled').map(j=>j.request_id),
   ...(this.model?.messages||[]).filter(m=>m.request_id).map(m=>m.request_id)
  ]);
  const storedPendingReq=this.loadPendingReceipt(caseId)?.request_id||null;
  const remoteIds=new Set();
  for(const op of res.operations){
   if(!op||!text(op.request_id))continue;
   remoteIds.add(op.request_id);
   if(op.state==='cancelled'){
    this.fastTurns=this.fastTurns.filter(t=>t.request_id!==op.request_id);
    if(this.pendingFast?.request_id===op.request_id)this.pendingFast=null;
    // R5-02: A Cloud fast-lane-only tombstone NEVER proves cancellation of a slow/fallback job in Portero.
    const touchesPortero=porteroLiveReqs.has(op.request_id)
     ||this.isSlowTouched(op.request_id)
     ||storedPendingReq===op.request_id
     ||(op.portero_confirmed!==true&&op.known_in_fast_lane===false);
    if(touchesPortero){
     if(porteroLiveReqs.has(op.request_id)){
      this.cancelledRequests.delete(op.request_id);
      this.clearNoticeForRequest(op.request_id);
      if(this.cancelStates.get(op.request_id)==='uncertain')this.cancelStates.set(op.request_id,'rejected');
     }
     continue;
    }
    this.cancelledRequests.add(op.request_id);
    if(this.cancelStates.get(op.request_id)==='uncertain'){
     this.cancelStates.set(op.request_id,'confirmed');
     this.setFastNotice(FAST_NOTICES.request_cancelled,op.request_id);
    }
    if(this.pending?.request_id===op.request_id){this.pending=null;this.pendingPayloadHash=null;}
    this.clearPendingReceipt(caseId,op.request_id);
    continue;
   }
   if(this.cancelledRequests.has(op.request_id))continue;
   if(persistedAssistants.has(op.request_id)){
    this.clearNoticeForRequest(op.request_id);
    if(this.cancelStates.get(op.request_id)==='uncertain')this.cancelStates.set(op.request_id,'rejected');
    if(this.pendingFast?.request_id===op.request_id)this.pendingFast=null;
    this.clearPendingReceipt(caseId,op.request_id);
    this.fastTurns=this.fastTurns.filter(t=>t.request_id!==op.request_id);
    continue;
   }
   const existing=this.fastTurns.find(t=>t.request_id===op.request_id);
   if(['outbox_enqueued','confirmed','completed'].includes(op.state)&&typeof op.result?.reply==='string'&&op.result.reply){
    this.clearNoticeForRequest(op.request_id);
    if(this.cancelStates.get(op.request_id)==='uncertain')this.cancelStates.set(op.request_id,'rejected');
    if(this.pending?.request_id===op.request_id){this.pending=null;this.pendingPayloadHash=null;}
    if(this.pendingFast?.request_id===op.request_id)this.pendingFast=null;
    this.clearPendingReceipt(caseId,op.request_id);
    if(existing){
     existing.reply=op.result.reply;existing.phase='done';existing.saved=op.state==='confirmed';existing.finished=this.now();
    }else{
     this.fastTurns.push({id:op.request_id,request_id:op.request_id,message:op.message||'',reply:op.result.reply,phase:'done',saved:op.state==='confirmed',meta:op.result,created_at:op.created_at||new Date(this.now()).toISOString(),finished:this.now()});
    }
   }else if(op.state==='in_progress'||op.state==='generated_pending_persist'||op.state==='committing'){
    if(!existing){
     this.fastTurns.push({id:op.request_id,request_id:op.request_id,message:op.message||'',reply:op.result?.reply||'',phase:'thinking',saved:false,meta:op.result||null,created_at:op.created_at||new Date(this.now()).toISOString(),finished:0,from_server:true});
    }
   }
  }
  this.fastTurns=this.fastTurns.filter(t=>{
   if(t.from_server&&t.phase==='thinking'&&t.request_id!==this.activeRequestId&&!remoteIds.has(t.request_id))return false;
   return true;
  });
  this.reconcileFast();
 }
 // R4-02 + R5-02 + R6-01: Explicit 4-state cancel protocol (requested -> confirmed | rejected | uncertain).
 // - NEVER auto-confirms cancellation locally without authoritative server confirmation for the lane where the job lives.
 // - Tracks cancelRequestsInFlight per request_id so fast->slow fallback waits and cannot cross a requested cancel.
 // - Re-checks isSlowTouched(target) AFTER await client.cancel() so a concurrent slow enqueue (confirmed or lost-ACK)
 //   NEVER gets confirmed by a Cloud fast_lane_only / portero_confirmed=false 200.
 async cancel(requestId=null){
  const target=text(requestId)?requestId:this.cancelableRequestId;
  if(!text(target)||!this.selection?.case_id)return false;
  if(this.cancelRequestsInFlight.has(target))return this.cancelRequestsInFlight.get(target);
  const epoch=this.epoch,caseId=this.selection.case_id;
  const finalizeConfirmedCancel=()=>{
   this.cancelStates.set(target,'confirmed');
   this.lastCancelOutcome={request_id:target,state:'confirmed'};
   this.cancelledRequests.add(target);
   if(this.activeRequestId===target){this.fastAbort?.abort();this.fastAbort=null;this.activeRequestId=null;}
   this.fastTurns=this.fastTurns.filter(t=>t.request_id!==target);
   if(this.pending?.request_id===target){this.pending=null;this.pendingPayloadHash=null;}
   if(this.pendingFast?.request_id===target)this.pendingFast=null;
   this.clearPendingReceipt(caseId,target);
   if(this.accepted?.request_id===target)this.accepted=null;
   if(this.fallbackRequestId===target)this.fallbackRequestId=null;
   this.setFastNotice(FAST_NOTICES.request_cancelled,target);
   this.status=this.selection?this.idleStatus:'disconnected';
   this.emit();
   return true;
  };
  const markRejected=(errCode,syncCloud=false)=>async()=>{
   this.cancelStates.set(target,'rejected');
   this.lastCancelOutcome={request_id:target,state:'rejected',error:errCode};
   this.cancelledRequests.delete(target);
   this.clearNoticeForRequest(target);
   if(syncCloud)await this.syncServerOperations(caseId,epoch);
   if(epoch!==this.epoch)return false;
   this.emit();
   return false;
  };
  const markUncertain=errCode=>{
   this.cancelStates.set(target,'uncertain');
   this.lastCancelOutcome={request_id:target,state:'uncertain',error:errCode};
   this.cancelledRequests.delete(target);
   this.setFastNotice(FAST_NOTICES.cancel_uncertain,target);
   this.emit();
   return false;
  };

  const slowTouched=this.isSlowTouched(target);
  const inFastLane=this.fastTurns.some(t=>t.request_id===target)||(this.activeRequestId===target&&!slowTouched);
  const client=this.fastClient();
  const hasFastCancel=!!(client&&typeof client.cancel==='function');
  const tr=typeof this.transport==='function'?this.transport():this.transport;
  const porteroCancelMethod=typeof tr?.cancelTurn==='function'?'cancelTurn':(typeof tr?.cancelRequest==='function'?'cancelRequest':(typeof tr?.cancel==='function'?'cancel':null));

  this.cancelStates.set(target,'requested');
  this.lastCancelOutcome={request_id:target,state:'requested'};
  this.emit();

  const run=(async()=>{
   // Case B: Purely fast-lane request (NEVER touched slow enqueue before await).
   if(!slowTouched&&hasFastCancel){
    let serverRes=null,serverErr=null;
    try{serverRes=await client.cancel({case_id:caseId,request_id:target});}
    catch(error){serverErr=error;}
    if(epoch!==this.epoch)return false;
    // R6-01: Revalidate isSlowTouched(target) AFTER await client.cancel() in case slow enqueue touched Portero!
    const slowTouchedAfter=this.isSlowTouched(target);
    if(!serverErr&&serverRes?.ok===true&&serverRes?.state==='cancelled'){
     if(serverRes.portero_confirmed===true){
      return finalizeConfirmedCancel();
     }
     if(!slowTouchedAfter&&(inFastLane||serverRes.known_in_fast_lane!==false)){
      return finalizeConfirmedCancel();
     }
     // Slow lane touched Portero during await OR Cloud only returned an unknown fast_lane_only tombstone ->
     // stop any residual fast-lane stream ONLY and require authoritative Portero check below!
     if(this.activeRequestId===target&&!this.pending){this.fastAbort?.abort();this.fastAbort=null;}
     this.fastTurns=this.fastTurns.filter(t=>t.request_id!==target);
    }else{
     const errCode=serverErr?.code||serverErr?.message||serverRes?.error||'unavailable';
     if(errCode==='already_committed'||errCode==='already_completed'){
      return markRejected(errCode,true)();
     }
     return markUncertain(errCode);
    }
   }

   // Case A: Request touched the slow lane (slow-only OR fast->slow fallback) or lacked fast-lane authority.
   if(slowTouched&&hasFastCancel){
    let fastRes=null,fastErr=null;
    try{fastRes=await client.cancel({case_id:caseId,request_id:target});}
    catch(error){fastErr=error;}
    if(epoch!==this.epoch)return false;
    const fastErrCode=fastErr?.code||fastErr?.message||fastRes?.error||null;
    if(fastErrCode==='already_committed'||fastErrCode==='already_completed'){
     return markRejected(fastErrCode,true)();
    }
    if(!fastErr&&fastRes?.ok===true&&fastRes?.state==='cancelled'){
     if(fastRes.portero_confirmed===true)return finalizeConfirmedCancel();
     // Cloud fast_lane_only cancellation only stops residual fast work; Portero remains authoritative for the slow job.
     if(this.activeRequestId===target&&!this.pending){this.fastAbort?.abort();this.fastAbort=null;}
     this.fastTurns=this.fastTurns.filter(t=>t.request_id!==target);
    }
   }

   // Require authoritative Portero confirmation before confirming cancellation of any slow/fallback job.
   if(porteroCancelMethod){
    let pRes=null,pErr=null;
    try{pRes=await this.call(porteroCancelMethod,{case_id:caseId,request_id:target});}
    catch(error){pErr=error;}
    if(epoch!==this.epoch)return false;
    if(!pErr&&pRes?.ok===true&&pRes?.state==='cancelled'){
     return finalizeConfirmedCancel();
    }
    const pErrCode=pErr?.code||pErr?.message||pRes?.error||'unavailable';
    if(['already_completed','already_committed','job_already_queued','job_already_running','job_already_closed','case_busy'].includes(pErrCode)){
     return markRejected(pErrCode,false)();
    }
    return markUncertain(pErrCode);
   }

   // No Portero cancel authority available: NEVER confirm locally!
   const knownAliveInPortero=this.accepted?.request_id===target
    ||this.model?.jobs?.some(j=>j.request_id===target&&j.status!=='cancelled')===true;
   if(knownAliveInPortero){
    return markRejected('cancel_authority_unavailable',false)();
   }
   return markUncertain('cancel_authority_unavailable');
  })().finally(()=>{
   if(this.cancelRequestsInFlight.get(target)===run)this.cancelRequestsInFlight.delete(target);
  });
  this.cancelRequestsInFlight.set(target,run);
  return run;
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
    this.slowTouchedRequests.add(snapshot.pending.request_id);
    this.pending=structuredClone(snapshot.pending);
    this.status='unconfirmed';
   }
  }
  if(snapshot.accepted&&text(snapshot.accepted.job_id)&&!this.cancelledRequests.has(snapshot.accepted.request_id||'')){
   if(!this.model?.messages.some(m=>m.job_id===snapshot.accepted.job_id||(snapshot.accepted.request_id&&m.request_id===snapshot.accepted.request_id&&m.role==='assistant'))){
    if(text(snapshot.accepted.request_id))this.slowTouchedRequests.add(snapshot.accepted.request_id);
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
 close(){this.epoch++;this.releaseSessionPin();this.fastAbort?.abort();this.fastAbort=null;this.activeRequestId=null;this.fallbackRequestId=null;this.fastTurns=[];this.fastNotice='';this.fastNoticeRequestId=null;this.fastNoticesByRequest.clear();this.cancelStates.clear();this.cancelRequestsInFlight.clear();this.lastCancelOutcome=null;this.slowTouchedRequests.clear();this.diagnosticRequestId=null;this.fastClientRef=null;this.requestedCaseId=null;this.selection=null;this.currentActor=null;this.lastSnapshotActor=null;this.model=null;this.pending=null;this.pendingFast=null;this.pendingPayloadHash=null;this.accepted=null;this.diagnostic=null;this.stale=false;this.paginatedMode=false;this.pageLimit=null;this.status='disconnected';this.busy=false;this.emit();}
 async readHistoryPage(caseId,{cursor=null,limit=null}={}){
  const payload={case_id:caseId,...(cursor!==null?{cursor}:{}),...(limit!==null?{limit}:{})};
  const raw=checked(await this.call('read',payload));
  const snapActor=extractActorFromRecord(raw);
  if(snapActor)this.lastSnapshotActor=snapActor;
  return validateConversation(raw,caseId);
 }
 async readWithPaginationFallback(caseId,{initialLimit=null}={}){
  const limit=Number.isSafeInteger(initialLimit)?initialLimit:(this.paginatedMode?(this.pageLimit||DEFAULT_HISTORY_PAGE_LIMIT):null);
  try{
   const model=await this.readHistoryPage(caseId,{limit});
   assertCompleteTotals(model);
   if(limit!==null||model.pagination?.has_more){this.paginatedMode=true;this.pageLimit=limit||this.pageLimit||DEFAULT_HISTORY_PAGE_LIMIT;}
   return model;
  }catch(err){
   if((diagnosticCode(err)==='response_limit'||err?.oversized===true)&&limit===null){
    const fallbackLimit=this.pageLimit||DEFAULT_HISTORY_PAGE_LIMIT;
    const model=await this.readHistoryPage(caseId,{limit:fallbackLimit});
    assertCompleteTotals(model);
    this.paginatedMode=true;this.pageLimit=fallbackLimit;
    return model;
   }
   throw err;
  }
 }
 async open(caseId=null,options={}){
  if(caseId!==null&&!text(caseId))return false;
  const savedRecovery=this.recoverySnapshot;
  this.close();this.recoverySnapshot=null;this.requestedCaseId=caseId;this.forgetProfile();const epoch=this.epoch;this.busy=true;this.status='loading';this.emit();
  const retryableOpen=new Set(['transport_busy','lock_busy','session_pending']);
  const runOnce=async(stepRef)=>{
   stepRef.step='expediente';
   const rawSel=checked(await this.call('resolveCurrent',this.requestedCaseId?{case_id:this.requestedCaseId}:{}));
   const selection=validateSelection(rawSel);
   if(epoch!==this.epoch)return null;
   if(this.requestedCaseId&&selection.case_id!==this.requestedCaseId)throw Error('case_changed');
   this.currentActor=extractActorFromRecord(rawSel);
   stepRef.step='historial';
   const initialLimit=Number.isSafeInteger(options?.pageLimit)?options.pageLimit:null;
   const model=await this.readWithPaginationFallback(selection.case_id,{initialLimit});
   if(epoch!==this.epoch)return null;
   return {selection,model};
  };
  const stepRef={step:'expediente'};
  try{
   let loaded=null;
   for(let attempt=0;attempt<2;attempt++){
    try{loaded=await runOnce(stepRef);break;}
    catch(err){
     if(epoch!==this.epoch)return false;
     if(attempt===0&&retryableOpen.has(diagnosticCode(err))){
      await new Promise(resolve=>setTimeout(resolve,600));
      if(epoch!==this.epoch)return false;
      continue;
     }
     throw err;
    }
   }
   if(!loaded||epoch!==this.epoch)return false;
   const {selection,model}=loaded;
   this.selection=selection;this.model=model;this.stale=false;this.setProfile(selection.avatar);this.pinSession(selection.case_id);this.status=model.processing?'processing':'ready';this.reconcileFast();
   if(savedRecovery)this.applyRecoveryState(savedRecovery);
   await this.syncServerOperations(selection.case_id,epoch);
   if(epoch!==this.epoch)return false;
   this.reconcileStoredPending(selection.case_id);
   if(selection.can_enqueue&&selection.agent_ready)void this.fastClient()?.warm(selection.case_id);return true;
  }catch(error){if(epoch===this.epoch){const code=diagnosticCode(error);if(['unauthorized','session_changed','case_changed'].includes(code)){if(this.requestedCaseId)this.clearPendingReceipt(this.requestedCaseId);if(this.selection?.case_id)this.clearPendingReceipt(this.selection.case_id);}this.releaseSessionPin();this.selection=null;this.currentActor=null;this.lastSnapshotActor=null;this.model=null;if(!transientCodes.has(code))this.forgetProfile();this.diagnostic={step:stepRef.step,code};this.status='unavailable';}return false;}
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
   const messages=mergeConversationPages(this.model.messages,nextModel.messages);
   const jobs=mergeJobPages(this.model.jobs,nextModel.jobs);
   const events=mergeConversationPages(this.model.events,nextModel.events);
   if(messages.length>MAX_ASSEMBLED_HISTORY_ITEMS||jobs.length>MAX_ASSEMBLED_HISTORY_ITEMS||events.length>MAX_ASSEMBLED_HISTORY_ITEMS)throw Error('response_limit');
   const assembled={
    ...this.model,
    revision:nextModel.revision,
    updated_at:nextModel.updated_at||this.model.updated_at,
    messages,
    jobs,
    events,
    processing:jobs.some(j=>active.has(j.status))||nextModel.pagination?.processing===true,
    pagination:nextModel.pagination
   };
   assertCompleteTotals(assembled);
   this.model=assembled;
   if(this.pending&&(jobs.some(j=>j.request_id===this.pending.request_id)||messages.some(m=>m.request_id===this.pending.request_id))){this.clearPendingReceipt(this.selection.case_id,this.pending.request_id);this.clearNoticeForRequest(this.pending.request_id);this.pending=null;this.pendingPayloadHash=null;this.status=this.idleStatus;}
   if(this.accepted&&(jobs.some(j=>j.request_id===this.accepted.request_id||j.id===this.accepted.job_id)||messages.some(m=>m.job_id===this.accepted.job_id||(this.accepted.request_id&&m.request_id===this.accepted.request_id&&m.role==='assistant')))){if(this.accepted.request_id)this.clearNoticeForRequest(this.accepted.request_id);this.accepted=null;if(!this.pending)this.status=this.idleStatus;}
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
  if(this.hasMoreHistory)return false;
  try{assertCompleteTotals(this.model);}
  catch(error){this.diagnostic={step:'paginación',code:diagnosticCode(error)};return false;}
  return true;
 }
 async refresh(){
  if(this.busy||!this.selection)return false;
  const epoch=this.epoch;this.busy=true;this.emit();
  try{
   const rawSel=checked(await this.call('resolveCurrent',this.requestedCaseId?{case_id:this.requestedCaseId}:{}));
   const selection=validateSelection(rawSel);
   if(epoch!==this.epoch)return false;
   if(selection.case_id!==this.selection.case_id)throw Error('case_changed');
   const nextActor=extractActorFromRecord(rawSel);
   if(this.currentActor&&nextActor&&this.currentActor!==nextActor)throw Error('session_changed');
   if(nextActor)this.currentActor=nextActor;
   // R2-06A: Automatic paginated fallback on response_limit in refresh() as well as open().
   const model=await this.readWithPaginationFallback(this.selection.case_id);
   if(epoch!==this.epoch)return false;
   this.selection=selection;this.setProfile(selection.avatar);this.diagnostic=null;this.diagnosticRequestId=null;this.stale=false;
   this.model=model;this.reconcileFast();
   if(this.pending&&(model.jobs.some(j=>j.request_id===this.pending.request_id)||model.messages.some(m=>m.request_id===this.pending.request_id))){this.clearPendingReceipt(this.selection.case_id,this.pending.request_id);this.clearNoticeForRequest(this.pending.request_id);this.pending=null;this.pendingPayloadHash=null;}
   if(this.accepted&&(model.messages.some(m=>m.job_id===this.accepted.job_id||(this.accepted.request_id&&m.request_id===this.accepted.request_id&&m.role==='assistant')))){if(this.accepted.request_id)this.clearNoticeForRequest(this.accepted.request_id);this.accepted=null;}
   await this.syncServerOperations(this.selection.case_id,epoch);
   if(epoch!==this.epoch)return false;
   this.reconcileStoredPending(this.selection.case_id);
   this.status=this.pending?'unconfirmed':this.accepted||model.processing?'processing':'ready';return true;
  }catch(error){if(epoch===this.epoch){
   const code=diagnosticCode(error);
   if(transientCodes.has(code)){
    // This is the last authorized view, not permission to send while offline.
    this.stale=true;this.status='reconnecting';
   }else{
    if(this.selection?.case_id)this.clearPendingReceipt(this.selection.case_id);
    this.releaseSessionPin();this.model=null;this.forgetProfile();this.selection=null;this.currentActor=null;this.lastSnapshotActor=null;this.pending=null;this.pendingPayloadHash=null;this.accepted=null;this.stale=false;this.status='unavailable';
   }
   this.diagnostic={step:'actualización',code};
  }return false;}
  finally{if(epoch===this.epoch){this.busy=false;this.emit();}}
 }
 async sendFast(message,logicalRequestId=null,turnOptions=null){
  const client=this.fastClient(),msgText=message.trim(),epoch=this.epoch,caseId=this.selection.case_id;
  const requestId=text(logicalRequestId)?logicalRequestId:this.uuid();
  if(this.cancelledRequests.has(requestId))return false;
  const attemptId=this.nextAttemptId(requestId);
  const turn={id:requestId,request_id:requestId,attempt_id:attemptId,message:msgText,reply:'',phase:'thinking',saved:false,meta:null,created_at:new Date(this.now()).toISOString(),finished:0};
  const controller=new AbortController();this.fastAbort=controller;this.activeRequestId=requestId;
  this.fastTurns.push(turn);this.clearNoticeForRequest(requestId);this.busy=true;this.status='streaming';this.emit();
  const extraOpts={};
  if(turnOptions&&typeof turnOptions==='object'){
   if(turnOptions.model_override&&typeof turnOptions.model_override==='object'&&Object.keys(turnOptions.model_override).length>0){
    extraOpts.model_override=turnOptions.model_override;
   }
   if(turnOptions.use_director_reserve===true){
    extraOpts.use_director_reserve=true;
   }
  }
  let finalSeen=null;
  try{
   const result=await client.turn({case_id:caseId,message:msgText,request_id:requestId,attempt_id:attemptId,...extraOpts,signal:controller.signal,onEvent:(name,data)=>{
    if(epoch!==this.epoch||this.cancelledRequests.has(requestId))return;
    if(name==='route')turn.meta={provider:data.provider||null,canonical_id:data.canonical_id||null,model:data.model,tier:data.tier,effort:data.effort,router:data.router,preset:data.preset||null,fallback_from:data.fallback_from||null,estimated_cost_micro_usd:Number.isSafeInteger(data.estimated_cost_micro_usd)?data.estimated_cost_micro_usd:null};
    else if(name==='delta'&&typeof data?.text==='string'){turn.reply+=data.text;turn.phase='streaming';}
    else if(name==='final'&&data&&typeof data==='object'){finalSeen=data;turn.reply=typeof data.reply==='string'?data.reply:turn.reply;turn.phase='done';turn.finished=this.now();turn.saved=data.saved===true;turn.meta={...turn.meta,provider:data.provider||turn.meta?.provider||null,canonical_id:data.canonical_id||turn.meta?.canonical_id||null,model:data.model||turn.meta?.model,tier:data.tier||turn.meta?.tier,preset:data.preset||turn.meta?.preset||null,fallback_from:data.fallback_from||turn.meta?.fallback_from||null,ttft_ms:data.ttft_ms,total_ms:data.total_ms};}
    else return;
    this.emit();
   }});
   if(epoch!==this.epoch||this.cancelledRequests.has(requestId)){this.fastTurns=this.fastTurns.filter(t=>t.request_id!==requestId);return false;}
   const fin=result?.final||finalSeen||{};
   turn.reply=typeof fin.reply==='string'?fin.reply:turn.reply;turn.phase='done';turn.finished=this.now();turn.saved=(result?.saved===true)||(fin.saved===true);
   turn.meta={...turn.meta,provider:fin.provider||turn.meta?.provider||null,canonical_id:fin.canonical_id||turn.meta?.canonical_id||null,model:fin.model||turn.meta?.model,tier:fin.tier||turn.meta?.tier,preset:fin.preset||turn.meta?.preset||null,fallback_from:fin.fallback_from||turn.meta?.fallback_from||null,ttft_ms:fin.ttft_ms,total_ms:fin.total_ms};
   if(this.pendingFast?.request_id===requestId)this.pendingFast=null;
   this.clearNoticeForRequest(requestId);
   if(this.cancelStates.get(requestId)==='uncertain')this.cancelStates.set(requestId,'rejected');
   this.status=this.idleStatus;return true;
  }catch(error){
   if(epoch!==this.epoch)return false;
   if(finalSeen&&!this.cancelledRequests.has(requestId)){
    turn.phase='done';if(!turn.finished)turn.finished=this.now();
    if(error?.saveRejected===true)turn.saved=false;
    if(this.pendingFast?.request_id===requestId)this.pendingFast=null;
    this.clearNoticeForRequest(requestId);
    this.status=this.idleStatus;
    return true;
   }
   this.fastTurns=this.fastTurns.filter(t=>t!==turn);this.status=this.idleStatus;
   if(this.cancelledRequests.has(requestId))return false;
   if(FAST_FALLBACK.has(error?.code)&&!error.started){this.fastDownUntil=this.now()+60000;this.fallbackRequestId=requestId;return 'fallback';}
   if(error?.started===true||error?.code==='storage_unavailable'||error?.saveRejected===true){
    this.pendingFast={case_id:caseId,request_id:requestId,message:msgText,code:error?.code||'unavailable'};
    const msg=FAST_NOTICES[error?.code]||'No se pudo confirmar si la solicitud se procesó. Reintentar verificará la misma solicitud sin duplicarla.';
    this.setFastNotice(msg,requestId);
    return false;
   }
   // R2-05: Bind uncertainty/error notice to this exact request_id so later reconciliation clears it cleanly.
   this.setFastNotice(FAST_NOTICES[error?.code]??'No se pudo completar la respuesta. Revisa el expediente antes de repetir.',requestId);
   return false;
  }finally{
   if(this.fastAbort===controller){this.fastAbort=null;if(this.activeRequestId===requestId)this.activeRequestId=null;}
   if(epoch===this.epoch){this.busy=false;this.emit();if(turn.phase==='done'&&turn.saved&&!this.cancelledRequests.has(requestId))setTimeout(()=>{if(epoch===this.epoch)void this.refresh();},0);}
  }
 }
 async send(message,turnOptions=null){
  const sendEpoch=this.epoch;
  let logicalRequestId=null;
  if(!this.pending&&this.canSend&&typeof message==='string'&&message.trim()&&message.length<=8000&&this.now()>=this.fastDownUntil&&this.fastClient()){
   if(this.pendingFast&&this.pendingFast.case_id===this.selection?.case_id){
    const trackedReqId=this.pendingFast.request_id;
    await this.syncServerOperations(this.selection.case_id,this.epoch);
    if(sendEpoch!==this.epoch)return false;
    if(this.pendingFast&&this.pendingFast.message===message.trim()){
     logicalRequestId=this.pendingFast.request_id;
    }else if(!this.pendingFast){
     if(this.fastTurns.some(t=>t.request_id===trackedReqId&&(t.phase==='done'||t.phase==='thinking'||t.phase==='streaming'))){
      return true;
     }
    }
   }
   if(!text(logicalRequestId))logicalRequestId=this.uuid();
   const outcome=await this.sendFast(message,logicalRequestId,turnOptions);
   if(outcome!=='fallback')return outcome;
   const carriedId=this.fallbackRequestId||logicalRequestId;this.fallbackRequestId=null;
   // R6-01: Prevent fast->slow fallback from crossing a requested/in-flight/resolved cancel.
   const pendingCancel=this.cancelRequestsInFlight.get(carriedId);
   if(pendingCancel){
    await pendingCancel.catch(()=>{});
    if(sendEpoch!==this.epoch)return false;
   }
   if(this.cancelledRequests.has(carriedId))return false;
   const cancelState=this.cancelStates.get(carriedId);
   if(cancelState==='confirmed'||cancelState==='requested')return false;
   if(cancelState==='rejected'||cancelState==='uncertain'){
    if(this.selection?.case_id)await this.syncServerOperations(this.selection.case_id,this.epoch);
    return false;
   }
   logicalRequestId=carriedId;
   if(this.accepted||this.model?.processing){
    this.setFastNotice('La conversación no está disponible por el momento. Tu borrador se conserva y el trabajo anterior continúa; no se creó otro encargo.',carriedId);this.emit();return false;
   }
  }
  if(this.busy||this.stale||!['ready','unconfirmed'].includes(this.status)||!this.selection?.can_enqueue||!this.selection?.agent_ready)return false;
  if(!this.pending){
   if(this.status!=='ready'||!this.model||this.model.processing||typeof message!=='string'||!message.trim()||message.length>8000)return false;
   const requestId=text(logicalRequestId)?logicalRequestId:this.uuid();
   if(this.cancelledRequests.has(requestId))return false;
   this.pending={case_id:this.selection.case_id,expected_revision:this.model.revision,request_id:requestId,message:message.trim()};
   this.pendingPayloadHash=pendingPayloadHash(this.selection.case_id,this.pending.message);
  }else if(!this.pending.message){
   if(typeof message!=='string'||!message.trim()||message.length>8000)return false;
   if(this.pendingPayloadHash&&pendingPayloadHash(this.selection.case_id,message.trim())!==this.pendingPayloadHash)return false;
   this.pending.message=message.trim();
  }
  if(this.cancelRequestsInFlight.has(this.pending.request_id)||this.cancelStates.get(this.pending.request_id)==='requested')return false;
  if(this.cancelledRequests.has(this.pending.request_id)||this.cancelStates.get(this.pending.request_id)==='confirmed'){this.clearPendingReceipt(this.selection.case_id,this.pending.request_id);this.pending=null;this.pendingPayloadHash=null;this.status=this.idleStatus;this.emit();return false;}
  // R2-03 + R3-03 + R5-02 + R6-01: Mark request as slow-touched and persist minimal unconfirmed recovery receipt
  // BEFORE slow enqueue so cancel() requires Portero authority and reload reuses the exact same request_id.
  this.slowTouchedRequests.add(this.pending.request_id);
  const attemptId=this.nextAttemptId(this.pending.request_id);
  this.savePendingReceipt(this.pending,this.attemptSeq);
  const enqueuePayload={...this.pending,attempt_id:attemptId};
  const epoch=this.epoch,currentReqId=this.pending.request_id,currentCaseId=this.pending.case_id;this.activeRequestId=currentReqId;this.busy=true;this.status='sending';this.emit();
  let confirmed=false;
  try{
   const ack=await this.call('enqueue',enqueuePayload);
   if(ack?.ok===false&&['unauthorized','session_changed'].includes(ack.error))throw Error(ack.error);
   if(epoch!==this.epoch||this.cancelledRequests.has(currentReqId))return false;
   if(ack?.ok===false&&['stale_revision','case_busy','request_id_reused','request_id_payload_mismatch','request_cancelled'].includes(ack.error)){this.clearPendingReceipt(currentCaseId,currentReqId);this.pending=null;this.pendingPayloadHash=null;this.status='conflict';this.diagnostic={step:'envío',code:ack.error};this.diagnosticRequestId=currentReqId;return false;}
   // R2-03: Shared authority may report that fast lane already completed this exact request_id -> 0 duplicate job!
   if(ack?.ok===true&&ack.case_id===this.pending.case_id&&ack.request_id===this.pending.request_id&&ack.state==='completed'&&ack.deduplicated===true){
    const msgText=this.pending.message;
    this.clearPendingReceipt(currentCaseId,currentReqId);this.pending=null;this.pendingPayloadHash=null;this.clearNoticeForRequest(currentReqId);
    if(this.cancelStates.get(currentReqId)==='uncertain')this.cancelStates.set(currentReqId,'rejected');
    if(typeof ack.reply==='string'&&ack.reply.trim()&&!this.model?.messages.some(m=>m.role==='assistant'&&m.request_id===currentReqId)){
     this.fastTurns.push({id:currentReqId,request_id:currentReqId,attempt_id:attemptId,message:msgText,reply:ack.reply,phase:'done',saved:true,meta:{source:'deduplicated'},created_at:new Date(this.now()).toISOString(),finished:this.now()});
    }
    this.status=this.idleStatus;confirmed=true;
   }else{
    if(ack?.ok!==true||ack.case_id!==this.pending.case_id||ack.request_id!==this.pending.request_id||ack.source_revision!==this.pending.expected_revision||!text(ack.job_id)||ack.state!=='queued')throw Error('unconfirmed');
    this.accepted={job_id:ack.job_id,request_id:this.pending.request_id,message:this.pending.message};this.clearPendingReceipt(currentCaseId,currentReqId);this.pending=null;this.pendingPayloadHash=null;this.clearNoticeForRequest(currentReqId);if(this.cancelStates.get(currentReqId)==='uncertain')this.cancelStates.set(currentReqId,'rejected');this.status='processing';confirmed=true;
   }
  }catch(error){if(epoch===this.epoch&&!this.cancelledRequests.has(currentReqId)){
   if(['unauthorized','session_changed'].includes(error?.message)){this.clearPendingReceipt(currentCaseId);this.releaseSessionPin();this.forgetProfile();this.selection=null;this.currentActor=null;this.lastSnapshotActor=null;this.model=null;this.pending=null;this.pendingPayloadHash=null;this.accepted=null;this.diagnostic={step:'envío',code:error.message};this.status='unavailable';}
   else this.status='unconfirmed';
  }}
  finally{if(this.activeRequestId===currentReqId)this.activeRequestId=null;if(epoch===this.epoch){this.busy=false;this.emit();}}
  if(confirmed)await this.refresh();return confirmed&&epoch===this.epoch;
 }
}
