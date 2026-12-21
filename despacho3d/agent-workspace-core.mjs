import {createWorkspaceNavigation} from './workspace-navigation.mjs?v=m1705';
import {isPuesto2,presentationLocation} from './puesto-agente.mjs?v=m1705';
import {officeFastSessions} from './office-preparation.mjs?v=m1705';
import {PROFILE_WORK_LANES,profileWorkView,nextRecordedTask} from './profile-work.mjs?v=m1705';
import {registeredBoard,resolveBoard,stationIdentity,nativeBoardState,nativeVolumeCapability,nativeVolumeProposal,nativeVolumeReceipt,nativeVolumeReconciliation,proposalDiscardPayload,nativeVolumeRejection,proposalCanonicalPayload,computeProposalPayloadHash,isValidHumanApproval,isValidHumanReceipt} from './project-station.mjs?v=m1705';
import {createFrameTransport,readPorteroSessionToken,validateWorkspaceSources,workspaceSourceNotice} from './conversation.mjs?v=m1705';
import {validateFastSession} from './fast-lane.mjs?v=m1705';
import {DurableGoals,goalDisplay,taskDisplay,goalReviewActions,goalRoadmap,orderedGoals,goalReadView,shouldPollGoals} from './goals.mjs?v=m1705';
export {taskDisplay} from './goals.mjs?v=m1705';
export const WORKSPACE_TABS=[['ppp','Plan de potencial'],['activity','Trabajo'],['tasks','Encargos'],['moac','MOAC'],['sources','Expediente'],['browser','Navegador'],['knowledge','Notas y versiones'],['meeting','Consejo y entregas'],['avatar','Conocer al autón']];
export const WORKSPACE_GROUPS={ppp:['ppp'],activity:['activity','tasks','moac','browser','meeting'],sources:['sources','knowledge','avatar']};
export const workspaceGroup=id=>Object.keys(WORKSPACE_GROUPS).find(key=>WORKSPACE_GROUPS[key].includes(id))||'ppp';
// A review belongs to the exact delivery shown. An uncertain receipt retries its original request.
export async function reviewPresentedGoal(controller,value,isCurrent=()=>true){
 if(!isCurrent())return null;
 if(controller.pending){
  const p=controller.pending;
  if(p.method!=='reviewGoal'||p.payload.case_id!==value.case_id||p.payload.goal_id!==value.goal_id||p.payload.action!=='approve')return null;
  if(!await controller.retry()||!isCurrent())return null;
 }else{
  if(!await controller.read()||!isCurrent())return null;
  const goal=controller.model?.goals.find(g=>g.goal_id===value.goal_id);
  if(goal?.case_id!==value.case_id||goal.revision!==value.revision||goal.status!=='ready_for_review')throw Error('stale_revision');
  if(!await controller.review(value.goal_id,'approve')||!isCurrent())return null;
 }
 const goal=controller.model?.goals.find(g=>g.goal_id===value.goal_id);
 return goal?.case_id===value.case_id&&goal.status==='completed'?goal:null;
}
export function proposalState(board,proposal,application=null,link=null,now=Date.now()){
 if(application)return application.request_id===proposal.request_id?application.status:'board_pending';
 if(proposal.kind==='native_volumes'){try{nativeVolumeProposal(board,proposal,link,{now,confirm:Boolean(proposal.apply_requested_at)});return 'ready';}catch(error){return error.message;}}
 if(!board?.confirmed||board.pending)return 'board_pending';
 if(board.case_id!==proposal.case_id||board.scenario_id!==proposal.scenario_id||board.revision!==proposal.revision)return 'stale';
 return 'ready';
}
// E-011 / R2-01: cryptographic WebAuthn Level 2 human-presence proof bound to server-minted
// single-use challenge, exact board identity, and RFC 8785 SHA-256 payload_hash before yod:ppp:apply.
export function bytesToBase64Url(input){
 const bytes=input instanceof Uint8Array?input:ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
 let bin='';for(let i=0;i<bytes.length;i++)bin+=String.fromCharCode(bytes[i]);
 return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function base64UrlToBytes(str){
 if(typeof str!=='string'||!/^[A-Za-z0-9_-]+$/.test(str))throw Error('invalid_human_challenge');
 const pad=str.length%4===0?'':'='.repeat(4-(str.length%4));
 const bin=atob(str.replace(/-/g,'+').replace(/_/g,'/')+pad);
 const out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
 return out;
}
export async function authorizeHumanProposalApply({board,proposal,link,clickEvent,request,getCredential=null,now=Date.now,computeHash=computeProposalPayloadHash}){
 if(!clickEvent||clickEvent.isTrusted!==true||(clickEvent.type!==undefined&&clickEvent.type!=='click'))throw Error('human_click_required');
 if(!proposal||typeof proposal.request_id!=='string'||!proposal.request_id||proposal.apply_requested_at)throw Error('apply_already_requested');
 const state=proposalState(board,proposal,null,link,now());
 if(state!=='ready')throw Error(state);
 const boundProposal={...proposal,board_case_id:proposal.board_case_id||link?.board_case_id||board?.board_case_id||proposal.case_id};
 const payload_hash=await computeHash(boundProposal);
 if(proposal.payload_hash&&proposal.payload_hash!==payload_hash)throw Error('payload_hash_mismatch');
 const credGet=typeof getCredential==='function'?getCredential:(globalThis.navigator?.credentials?.get?opts=>globalThis.navigator.credentials.get(opts):null);
 if(typeof credGet!=='function')throw Error('human_presence_proof_required');
 // 1. Request single-use server-minted challenge bound to proposal_id + payload_hash.
 const chal=await request('/board/human-approval/challenge',{proposal_id:proposal.request_id,payload_hash});
 if(chal?.ok!==true||typeof chal.challenge_id!=='string'||!/^hchal-[a-f0-9-]{36}$/.test(chal.challenge_id)||typeof chal.challenge!=='string'||typeof chal.rp_id!=='string'||chal.proposal_id!==proposal.request_id||chal.payload_hash!==payload_hash)throw Error('invalid_human_challenge');
 // 2. Obtain real WebAuthn Level 2 assertion with mandatory user verification (UP + UV).
 const publicKey={
  challenge:base64UrlToBytes(chal.challenge),
  rpId:chal.rp_id,
  userVerification:'required',
  timeout:60000,
  ...(Array.isArray(chal.allow_credentials)&&chal.allow_credentials.length?{allowCredentials:chal.allow_credentials.map(id=>({type:'public-key',id:base64UrlToBytes(id)}))}:{})
 };
 let assertion;
 try{assertion=await credGet({publicKey});}catch{throw Error('human_presence_proof_required');}
 const rawId=assertion?.rawId?bytesToBase64Url(assertion.rawId):typeof assertion?.id==='string'?assertion.id:'';
 const resp=assertion?.response;
 if(!rawId||!resp?.clientDataJSON||!resp?.authenticatorData||!resp?.signature)throw Error('webauthn_invalid_assertion');
 const webauthn={
  credential_id:rawId,
  clientDataJSON:typeof resp.clientDataJSON==='string'?resp.clientDataJSON:bytesToBase64Url(resp.clientDataJSON),
  authenticatorData:typeof resp.authenticatorData==='string'?resp.authenticatorData:bytesToBase64Url(resp.authenticatorData),
  signature:typeof resp.signature==='string'?resp.signature:bytesToBase64Url(resp.signature)
 };
 // 3. Exchange cryptographic WebAuthn assertion for single-use server-signed human_receipt.
 const approval=await request('/board/human-approval',{
  proposal_id:proposal.request_id,payload_hash,challenge_id:chal.challenge_id,webauthn
 });
 if(approval?.ok!==true||approval.proposal_id!==proposal.request_id||approval.payload_hash!==payload_hash||approval.human_receipt?.challenge_id!==chal.challenge_id||!isValidHumanReceipt(approval.human_receipt,boundProposal,payload_hash,{now:now()}))throw Error('invalid_human_receipt');
 // 4. Consume human_receipt via /board/apply with canonical payload verification.
 const applied=await request('/board/apply',{
  proposal_id:proposal.request_id,payload_hash,
  human_receipt:approval.human_receipt,
  payload:proposalCanonicalPayload(boundProposal)
 });
 if(applied?.ok!==true||applied.proposal_id!==proposal.request_id||applied.payload_hash!==payload_hash||!applied.proposal)throw Error('invalid_human_receipt');
 const returnedHash=await computeHash(applied.proposal);
 if(returnedHash!==payload_hash)throw Error('payload_hash_mismatch');
 if(!isValidHumanApproval(applied.proposal.human_approval,applied.proposal,payload_hash,{now:now(),checkExpiry:true}))throw Error('human_presence_proof_required');
 const verified=proposal.kind==='native_volumes'
  ?nativeVolumeProposal(board,applied.proposal,link,{now:now(),confirm:true})
  :applied.proposal;
 if(verified.user_confirmed!==true||verified.request_id!==proposal.request_id||verified.case_id!==board.case_id||verified.scenario_id!==board.scenario_id||verified.revision!==board.revision)throw Error('human_presence_proof_required');
 return{proposal:verified,payload_hash,human_approval:verified.human_approval};
}
export function boardURL(caseId,source){const board=registeredBoard(source,caseId);if(!board)throw Error('unregistered_board');return board.url;}

// A journal intent present at reload is uncertain. Only a draft-to-confirmed
// transition witnessed in this instance may send the first write.
export function createNativeVolumeRecovery(){
 const entries=new Map();let initialized=false,baseline=null;
 const fingerprint=p=>JSON.stringify([p.case_id,p.board_case_id,p.scenario_id,p.revision,p.before_volumes,p.volumes],(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 function observe(proposals,{serverAt}={}){
  const previouslyInitialized=initialized,stamp=Date.parse(serverAt);
  if(!initialized){initialized=true;if(Number.isFinite(stamp))baseline=stamp;}else if(baseline===null&&Number.isFinite(stamp))baseline=stamp;
  for(const p of proposals||[]){
   if(p?.kind!=='native_volumes'||typeof p.request_id!=='string')continue;
   const key=fingerprint(p),prior=entries.get(p.request_id);
   if(prior){if(prior.key!==key)prior.changed=true;continue;}
   if(entries.size<80)entries.set(p.request_id,{key,draft:!p.apply_requested_at||previouslyInitialized&&baseline!==null&&Number.isFinite(Date.parse(p.created_at))&&Date.parse(p.created_at)>baseline,written:false,read:false,automatic:false,resolved:false,changed:false});
  }
 }
 const entry=p=>{const e=entries.get(p?.request_id);return e&&e.key===fingerprint(p)&&!e.changed?e:null;};
 const writeAllowed=p=>{const e=entry(p);return !!e&&e.draft&&!e.written&&!e.read&&!e.resolved;};
 const lookupNeeded=p=>{const e=entry(p);return !!e&&!e.resolved&&!!p.apply_requested_at&&!writeAllowed(p);};
 return{observe,writeAllowed,lookupNeeded,
  takeWrite(p){if(!writeAllowed(p))return false;entry(p).written=true;return true;},
  takeLookup(p,{automatic=false}={}){const e=entry(p);if(!e||e.resolved||!p.apply_requested_at||automatic&&e.automatic)return false;e.read=true;e.automatic=true;return true;},
  resolve(requestId){const e=entries.get(requestId);if(e)e.resolved=true;},clear(){entries.clear();initialized=false;baseline=null;}};
}

export function createReceiptQueue({resolve,ack,eligible=()=>true,onAttempt=()=>{},onResult=()=>{}}){
 const pending=new Map();let epoch=0,running=null;
 const signature=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
 const collection=value=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===4&&Object.keys(value).every(key=>['schema','count','shared_allocation_mode','volumes'].includes(key))&&value.schema===2&&['preserve','built_area'].includes(value.shared_allocation_mode)&&Number.isInteger(value.count)&&value.count>=1&&value.count<=16&&Array.isArray(value.volumes)&&value.volumes.length>=value.count&&value.volumes.length<=16;
 function enqueue(value){
  const rejected=value?.kind==='native_volumes'&&value.status==='rejected';
  if(!value||typeof value.request_id!=='string'||!/^[A-Za-z0-9_.:-]{1,256}$/.test(value.request_id)||!rejected&&(typeof value.revision!=='string'||!value.revision||value.revision.length>256))return false;
  let receipt={request_id:value.request_id,revision:value.revision};
  if(rejected){
   try{receipt=nativeVolumeRejection({...value,ok:false},{...value,revision:value.base_revision},value.case_id,{board_case_id:value.board_case_id});}catch{return false;}
  }else if(value.kind==='native_volumes'){
   if(![value.case_id,value.board_case_id,value.scenario_id].every(x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,200}$/.test(x))||typeof value.base_revision!=='string'||!value.base_revision||typeof value.calculated!=='boolean'||!collection(value.native_collection))return false;
   receipt={kind:'native_volumes',...receipt,case_id:value.case_id,board_case_id:value.board_case_id,scenario_id:value.scenario_id,base_revision:value.base_revision,native_collection:structuredClone(value.native_collection),calculated:value.calculated,...(value.status==='confirmed_superseded'?{status:value.status,current_revision:value.current_revision,current_collection:structuredClone(value.current_collection)}:{})};
   if(receipt.status==='confirmed_superseded'&&(typeof receipt.current_revision!=='string'||!receipt.current_revision||receipt.current_revision===receipt.revision||!collection(receipt.current_collection)))return false;
  }
  const prior=pending.get(value.request_id);
  if(prior){
   if(signature(prior)===signature(receipt))return true;
   // CW-07: Allow upgrading a queued native_volumes receipt to confirmed_superseded when immutable fields match byte-for-byte.
   const canUpgrade=prior.kind==='native_volumes'&&prior.status!=='rejected'&&receipt.kind==='native_volumes'&&receipt.status==='confirmed_superseded'
    &&prior.case_id===receipt.case_id&&prior.board_case_id===receipt.board_case_id&&prior.scenario_id===receipt.scenario_id
    &&prior.base_revision===receipt.base_revision&&prior.revision===receipt.revision&&prior.calculated===receipt.calculated
    &&signature(prior.native_collection)===signature(receipt.native_collection);
   if(!canUpgrade)return false;
   pending.set(value.request_id,receipt);return true;
  }
  if(pending.size>=8)return false;
  pending.set(value.request_id,receipt);return true;
 }
 function get(id){return pending.has(id)?structuredClone(pending.get(id)):null;}
 function drain(){
  if(running)return running;
  const own=epoch,attempted=new Set();
  const work=(async()=>{
   while(own===epoch){
    const receipt=[...pending.values()].find(r=>!attempted.has(r.request_id)&&eligible(r));
    if(!receipt)break;
    attempted.add(receipt.request_id);onAttempt(receipt);
    try{
     const result=await resolve(receipt);
     if(own!==epoch)return false;
     if(!eligible(receipt))continue;
     if(result?.ok!==true||result.request_id!==receipt.request_id||result.status!==(receipt.status==='rejected'?'rejected':receipt.status==='confirmed_superseded'?'confirmed_superseded':'applied'))throw Error('receipt_response_mismatch');
     if(receipt.kind==='native_volumes'&&receipt.status==='rejected'){
      if(result.kind!==receipt.kind||result.revision!==null||['case_id','board_case_id','scenario_id','base_revision'].some(key=>result[key]!==receipt[key])||signature(result.prewrite_rejection)!==signature(receipt.prewrite_rejection))throw Error('rejection_response_mismatch');
     }else if(receipt.kind==='native_volumes'){
      const r=result.receipt;
      if(result.kind!==receipt.kind||['case_id','board_case_id','scenario_id','base_revision','revision'].some(key=>result[key]!==receipt[key])||!r||['request_id','case_id','board_case_id','scenario_id','base_revision','calculated'].some(key=>r[key]!==receipt[key])||r.result_revision!==receipt.revision||signature(r.native_collection)!==signature(receipt.native_collection))throw Error('receipt_response_mismatch');
      if(receipt.status==='confirmed_superseded'&&(result.receipt_status!=='superseded'||result.current_revision!==receipt.current_revision||signature(result.current_collection)!==signature(receipt.current_collection)))throw Error('receipt_response_mismatch');
     }
     ack(receipt);pending.delete(receipt.request_id);onResult(receipt,true);
    }catch(error){if(own!==epoch)return false;onResult(receipt,false);}
   }
   return own===epoch&&pending.size===0;
  })();
  const token=work.finally(()=>{if(running===token)running=null;});running=token;return token;
 }
 return{enqueue,drain,get size(){return pending.size;},get busy(){return !!running;},
  has:id=>pending.has(id),clear(){epoch++;pending.clear();running=null;}};
}

export function createWorkspace({mountAvatarCard,container,getSelection,transport:injectedTransport=null,ownsTransport,win=window,doc=document,onBoard=()=>{},onPresent=async()=>false,onDiscuss=()=>{},onPresentation=()=>{}}){
 const shouldDisposeTransport=ownsTransport!==undefined?Boolean(ownsTransport):!injectedTransport;
 const transport=injectedTransport||createFrameTransport(win);
 const el=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,click)=>{const b=el('button',label);b.type='button';b.addEventListener('click',click);return b;};
 const nativeRecovery=createNativeVolumeRecovery();
 let documentTray=null,documentTrayMod=null,documentTrayLoading=null,documentTrayRetry=0,moacMod=null,moacLoading=null,moacRetry=0,lastMoacRaw=null,moacModel={phase:'loading',notice:'Consultando el MOAC del proyecto…'};
 function clearLazyError(host,panelKey){
  host?.querySelector?.('[data-lazy-error="'+panelKey+'"]')?.remove?.();
 }
 function renderLazyError(host,label,panelKey,onRetry){
  if(!host||disposed)return;
  clearLazyError(host,panelKey);
  const box=el('div',undefined,'panel-error-boundary');
  box.setAttribute('role','alert');
  box.setAttribute('data-panel-error',panelKey);
  box.setAttribute('data-lazy-error',panelKey);
  const retryBtn=button('Reintentar',()=>{box.remove();onRetry();});
  retryBtn.className='panel-retry-button';
  retryBtn.setAttribute('data-panel-retry',panelKey);
  box.append(
   el('strong','No se pudo cargar '+label+'.'),
   el('p','Tu expediente, borrador, conversación y la escena 3D siguen operando normalmente. Revisa tu conexión e intenta de nuevo.'),
   retryBtn
  );
  host.prepend(box);
 }
 function paintMoac(){
  if(tab!=='moac'&&!moacMod)return;
  if(moacMod){
   clearLazyError(sections.moac,'moac');
   if(lastMoacRaw)moacModel=moacMod.nativeMoac(lastMoacRaw.raw,lastMoacRaw.id);
   moacMod.paintNativeMoac({container:sections.moac,model:moacModel,refresh:()=>void readSources(),doc});
   return;
  }
  if(!moacLoading){
   const own=generation;
   clearLazyError(sections.moac,'moac');
   const spec=moacRetry>0?'./native-moac.mjs?v=m1705&retry='+moacRetry:'./native-moac.mjs?v=m1705';
   moacLoading=import(spec).then(mod=>{
    moacMod=mod;
    if(!disposed&&own===generation&&tab==='moac')paintMoac();
   }).catch(()=>{
    moacRetry++;
    if(!disposed&&own===generation)renderLazyError(sections.moac,'MOAC del proyecto','moac',()=>{paintMoac();});
   }).finally(()=>{moacLoading=null;});
  }
 }
 async function mountSourcesTray(){
  if(disposed||!conversation||!selected)return;
  const own=generation,docs=conversation.documents,caseName=selected.name;
  if(!documentTrayMod){
   if(!documentTrayLoading){
    clearLazyError(sections.sources,'sources');
    const spec=documentTrayRetry>0?'./document-tray.mjs?v=m1705&retry='+documentTrayRetry:'./document-tray.mjs?v=m1705';
    documentTrayLoading=import(spec).then(mod=>{documentTrayMod=mod;return mod;}).catch(()=>{
     documentTrayRetry++;
     if(!disposed&&own===generation)renderLazyError(sections.sources,'Expediente y fuentes','sources',()=>{void mountSourcesTray();});
     return null;
    }).finally(()=>{documentTrayLoading=null;});
   }
   await documentTrayLoading;
  }
  if(disposed||own!==generation||!documentTrayMod||!conversation)return;
  clearLazyError(sections.sources,'sources');
  documentTray?.destroy();documentTray=documentTrayMod.mountDocumentTray({container:sections.sources,documents:docs,doc});
  const receipt=el('section');receipt.className='workspace-source-receipt';receipt.setAttribute('aria-label','Estado de las fuentes');
  receipt.append(el('h3','Expediente consultado'),el('p',docs.length+' fuente(s) registradas para '+caseName+'.'),el('p','Consulta: '+new Date().toLocaleString('es-MX',{timeZone:'America/Hermosillo'})+' · Hermosillo. Esta consulta confirma el índice, no la lectura de cada documento.'),button('Actualizar fuentes',()=>void readSources()));sections.sources.prepend(receipt);
 }
 let selected=null,credential=null,disposed=false,timer=null,busy=false,tab='ppp',frame=null,nonce=null,board=null,boardRevision=null,conversation=null,proposals=[],generation=0,fetching=false,active=true,lastTaskRead=0,application=null,approving=null,lastAppliedCalculated=null,lastAppliedSuperseded=false,lastAppliedRejection=false,applyTimer=null,boardHandshakeTimer=null,boardHandshakeTimedOut=false,boardReadingReceived=false,boardLink=null,readingSources=null,sourceAttempts=0,sourceRetryAt=0,goalDraft={title:'',instruction:'',criterion:''},goalDraftsByCase=new Map(),goalSnapshot=null,goalState={model:null,status:'disconnected',notice:'',pending:null},taskModelKey=null,focusedGoal=null;
 const navigation=createWorkspaceNavigation({win,onMessage:transport?.onMessage,getFrame:()=>frame,getBinding:()=>boardLink&&{...boardLink,nonce},onContext:()=>onPresentation(),getContext:()=>({
  authorized:!disposed&&active&&!!selected&&getSelection()?.case_id===selected.case_id,
  pilot:!!selected&&isPuesto2(selected,presentationLocation(win)),case_id:selected?.case_id,
  board_case_id:boardLink?.board_case_id,scenario_id:board?.scenario_id||selected?.ppp?.scenario_id,
  revision:board?.revision,confirmed:board?.confirmed===true,pending:board?.pending===true||!!application||receipts?.size>0,local_pending:!!application||receipts?.size>0
 })});
 const root=el('section',undefined,'agent-workspace');root.setAttribute('aria-label','Puesto del proyecto');
 const nav=el('nav'),notice=el('p','Preparando el puesto…','workspace-status'),body=el('div',undefined,'workspace-body');
 notice.setAttribute('role','status');const subnav=el('nav',undefined,'workspace-subnav');subnav.setAttribute('aria-label','Opciones de la sección');nav.className='workspace-primary';nav.setAttribute('aria-label','Tablero del proyecto');const brief=el('section',undefined,'workspace-brief');brief.setAttribute('aria-label','Meta y siguiente paso');root.append(nav,notice,brief,body);container.append(root);
 const inspector=el('aside',undefined,'workspace-inspector'),inspectorHeading=el('div',undefined,'workspace-inspector-heading'),inspectorTitle=el('h2','Trabajo'),inspectorBody=el('div',undefined,'workspace-inspector-body');
 inspector.setAttribute('aria-label','Detalle del proyecto');inspector.hidden=true;inspectorHeading.append(inspectorTitle,button('Volver al PPP',()=>setTab('ppp')));inspector.append(inspectorHeading,subnav,inspectorBody);
 const sections=Object.fromEntries(WORKSPACE_TABS.map(([id,label])=>{const b=button(label,()=>setTab(id));b.dataset.tab=id;(Object.hasOwn(WORKSPACE_GROUPS,id)?nav:subnav).append(b);const section=el('section');section.dataset.panel=id;(id==='ppp'?body:inspectorBody).append(section);return[id,section];}));body.append(inspector);


 function rememberReading(host){
  const opened=new Map([...host.querySelectorAll('details[data-disclosure]')].map(d=>[d.dataset.disclosure,d.open]));
  const focused=host.contains(doc.activeElement)?doc.activeElement.closest?.('[data-focus-key]')?.dataset.focusKey:null;
  return ()=>{for(const d of host.querySelectorAll('details[data-disclosure]'))if(opened.has(d.dataset.disclosure))d.open=opened.get(d.dataset.disclosure);
   if(focused)for(const n of host.querySelectorAll('[data-focus-key]'))if(n.dataset.focusKey===focused&&!n.disabled)n.focus?.({preventScroll:true});};
 }
 function disclosure(node,key){node.dataset.disclosure=key;const summary=node.querySelector('summary');if(summary)summary.dataset.focusKey=key;return node;}

 // Open the recorder separately so changing stations cannot destroy a capture.
 const openRecorder=()=>{const caseId=selected?.case_id;if(!caseId||getSelection()?.case_id!==caseId)return;const url=new URL('../reuniones/',win.location.href);url.searchParams.set('case_id',caseId);win.open(url.href,'_blank','noopener,noreferrer');};
 sections.ppp.append(button('Grabar reunión del proyecto',openRecorder));
 sections.meeting.append(button('Grabar reunión del proyecto',openRecorder),button('Ver entregas vinculadas en MOAC',()=>setTab('moac')));
 // R2-02 / R3-03 (O05, O08): Deferred heavy panels — 0 bytes at startup/prepareNearby,
 // isolated role="alert" + Reintentar + &retry=N recovery on HTTP 503/network failure.
 function createLazyPanel(modulePath,createInstance,{host,label,key,onError=null}){
  let inst=null,loading=null,retryCount=0,lastAction=null;
  function spec(){return retryCount>0?modulePath+'&retry='+retryCount:modulePath;}
  function ensure(retryAction){
   if(retryAction)lastAction=retryAction;
   if(disposed)return Promise.resolve(null);
   if(inst){clearLazyError(host,key);return Promise.resolve(inst);}
   if(!loading){
    clearLazyError(host,key);
    const currentSpec=spec();
    loading=import(currentSpec).then(mod=>{
     if(disposed)return null;
     clearLazyError(host,key);
     inst=createInstance(mod);
     return inst;
    }).catch(()=>{
     retryCount++;
     if(!disposed){
      onError?.();
      renderLazyError(host,label,key,()=>{
       const fn=lastAction;
       if(fn)void fn();
       else void ensure();
      });
     }
     return null;
    }).finally(()=>{loading=null;});
   }
   return loading;
  }
  return {ensure,get:()=>inst,clearError:()=>clearLazyError(host,key),dispose(){lastAction=null;clearLazyError(host,key);if(inst){try{inst.dispose?.();inst.clear?.();}catch{}inst=null;}}};
 }
 const archiveHost=el('div',undefined,'meeting-archive-host');sections.meeting.append(archiveHost);
 const archiveSlot=createLazyPanel('./meeting-archive.mjs?v=m1705',m=>m.mountMeetingArchive({container:archiveHost,request,getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,doc}),{host:archiveHost,label:'Archivo de reuniones',key:'meeting-archive'});
 const archive={open(id){const own=generation;return archiveSlot.ensure(()=>archive.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},clear(){archiveSlot.clearError();archiveSlot.get()?.clear?.();},dispose(){archiveSlot.dispose();}};
 const avatarCard=mountAvatarCard({container:sections.avatar,doc,win,onNavigate:setTab});
 const councilHost=el('section',undefined,'council-panel');sections.meeting.prepend(councilHost);
 const councilSlot=createLazyPanel('./council-view.mjs?v=m1705',m=>m.mountCouncil({container:councilHost,request,getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,canWrite:()=>!!selected?.can_enqueue&&getSelection()?.case_id===selected.case_id,doc,onState:state=>win.dispatchEvent(new CustomEvent('yod-council-state',{detail:state}))}),{host:councilHost,label:'Consejo y entregas',key:'council'});
 const council={open(id){const own=generation;return councilSlot.ensure(()=>council.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},refresh(){return councilSlot.get()?.refresh?.();},clear(){councilSlot.clearError();councilSlot.get()?.clear?.();},dispose(){councilSlot.dispose();}};
 const tuPalabraHost=el('section',undefined,'tu-palabra-host');tuPalabraHost.hidden=true;sections.meeting.prepend(tuPalabraHost);
 const caseLabelFor=id=>{if(!id)return '';if(selected?.case_id===id&&selected.name)return selected.name;const list=win?.YodResidentAgents?.getAuthorizedCases?.();const match=Array.isArray(list)?list.find(c=>c?.case_id===id):null;return match?.name||match?.avatar?.name||'';};
 const openTuPalabraTarget=async(item,targetTab)=>{const cid=item?.case_id;if(cid&&cid!==selected?.case_id&&typeof win?.YodResidentAgents?.openForCase==='function'){const ok=await win.YodResidentAgents.openForCase(cid);if(!ok||disposed)return;win?.YodVoiceWorkspace?.show?.(targetTab);return;}setTab(targetTab);win?.YodVoiceWorkspace?.show?.(targetTab);};
 const tuPalabraSlot=createLazyPanel('./tu-palabra.mjs?v=m1803',m=>m.mountTuPalabra({container:tuPalabraHost,request:(path,opts={})=>request(path,opts?.body,{method:opts?.method||'GET',caseId:opts?.caseId||(path==='/council/run-milestone'?opts?.body?.case_id:undefined),timeoutMs:path==='/council/run-milestone'?120000:30000}),getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,getCaseLabel:caseLabelFor,canWrite:()=>!!selected?.can_enqueue&&selected?.agent_ready!==false&&selected?.record_only!==true&&getSelection()?.case_id===selected.case_id,onOpenPpp:item=>{void openTuPalabraTarget(item,'ppp');},onOpenCouncil:item=>{void openTuPalabraTarget(item,'meeting');},onDecisionSynced:item=>{if(item?.kind==='council')void council.open(selected?.case_id);if(item?.kind==='draft')void yellowDrafts.refresh();},doc}),{host:tuPalabraHost,label:'Tu Palabra',key:'tu-palabra'});
 const tuPalabra={open(id){const own=generation;return tuPalabraSlot.ensure(()=>tuPalabra.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},refresh(){return tuPalabraSlot.get()?.refresh?.();},clear(){tuPalabraSlot.clearError();tuPalabraSlot.get()?.clear?.();tuPalabraHost.hidden=true;},dispose(){tuPalabraSlot.dispose();}};
 const yellowDraftsHost=el('section',undefined,'yellow-drafts-host');yellowDraftsHost.hidden=true;sections.meeting.prepend(yellowDraftsHost);
 const yellowDraftsSlot=createLazyPanel('./yellow-drafts-view.mjs?v=m1804',m=>m.mountYellowDraftsView({container:yellowDraftsHost,request:(path,opts={})=>request(path,opts?.body,{method:opts?.method||'GET'}),getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,canWrite:()=>!!selected?.can_enqueue&&getSelection()?.case_id===selected.case_id,onDraftUpdated:()=>{void tuPalabra.refresh();},doc}),{host:yellowDraftsHost,label:'Borradores Amarillo',key:'yellow-drafts'});
 const yellowDrafts={open(id){const own=generation;return yellowDraftsSlot.ensure(()=>yellowDrafts.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},refresh(){return yellowDraftsSlot.get()?.refresh?.();},clear(){yellowDraftsSlot.clearError();yellowDraftsSlot.get()?.clear?.();yellowDraftsHost.hidden=true;},dispose(){yellowDraftsSlot.dispose();}};
 const presentationHost=el('div');sections.meeting.append(presentationHost);
 const meetingSlot=createLazyPanel('./meeting-view.mjs?v=m1705',m=>m.mountMeeting({container:presentationHost,getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,doc,win,onPresent,
  onSlide:slide=>win.dispatchEvent(new CustomEvent('yod-meeting-slide',{detail:slide})),
  canReview:()=>!!selected?.can_enqueue&&getSelection()?.case_id===selected.case_id,
  onReview:async value=>{const own=generation;const goal=await reviewPresentedGoal(tasks,value,()=>own===generation&&selected?.case_id===value.case_id&&getSelection()?.case_id===value.case_id);if(goal)win.dispatchEvent(new CustomEvent('yod-goals-changed'));return goal;},
  onNext:value=>{if(selected?.case_id!==value.case_id)return;setTab('tasks');newGoal.open=true;goalInputs.title.focus();}}),{host:presentationHost,label:'Presentación de entregas',key:'meeting'});
 const meeting={open(g,id,name){const own=generation;return meetingSlot.ensure(()=>meeting.open(g,id,name)).then(i=>{if(!disposed&&own===generation)return i?.open?.(g,id,name);});},hide(){meetingSlot.get()?.hide?.();},clear(){meetingSlot.clearError();meetingSlot.get()?.clear?.();},snapshot:()=>meetingSlot.get()?.snapshot?.()||null,dispose(){meetingSlot.dispose();}};
 const knowledgeSlot=createLazyPanel('./knowledge-board.mjs?v=m1705',m=>m.mountKnowledgeBoard({container:sections.knowledge,request,getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,onUnauthorized:()=>clear(),doc,win}),{host:sections.knowledge,label:'Notas y versiones',key:'knowledge'});
 const knowledge={open(id){const own=generation;return knowledgeSlot.ensure(()=>knowledge.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},hide(){knowledgeSlot.get()?.hide?.();},reset(){knowledgeSlot.clearError();knowledgeSlot.get()?.reset?.();},dispose(){knowledgeSlot.dispose();}};
 const browser=sections.browser,form=el('form',undefined,'workspace-address'),address=el('input');address.type='url';address.placeholder='https://…';address.setAttribute('aria-label','Dirección del navegador');address.required=true;
 const computerUseHost=el('section',undefined,'computer-use-host');browser.prepend(computerUseHost);
 const computerUseSlot=createLazyPanel('./computer-use-panel.mjs?v=m1806',m=>m.mountComputerUsePanel({container:computerUseHost,request:(path,opts={})=>request(path,opts?.body,{method:opts?.method||'GET'}),getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,canWrite:()=>!!selected?.can_enqueue&&getSelection()?.case_id===selected.case_id,doc,win}),{host:computerUseHost,label:'Navegador inteligente',key:'computer-use'});
 const computerUse={open(id){const own=generation;return computerUseSlot.ensure(()=>computerUse.open(id)).then(i=>{if(!disposed&&own===generation)return i?.open?.(id);});},refresh(){return computerUseSlot.get()?.refresh?.();},clear(){computerUseSlot.clearError();computerUseSlot.get()?.clear?.();},dispose(){computerUseSlot.dispose();}};
 const go=el('button','Abrir');go.type='submit';form.append(address,go);
 const workBoard=el('section',undefined,'workspace-work-board');workBoard.setAttribute('aria-label','Bandeja de encargos');sections.activity.append(workBoard);
 const liveDetail=el('details',undefined,'workspace-live-detail'),liveHost=el('div');liveDetail.append(el('summary','Ver ejecución observada'),liveHost);sections.activity.append(liveDetail);
 const workViewSlot=createLazyPanel('./work-view.mjs?v=m1705',m=>m.mountWorkView({container:liveHost,getCase:()=>selected&&getSelection()?.case_id===selected.case_id?selected.case_id:null,win,doc,onTasks:()=>setTab('tasks')}),{host:liveHost,label:'Trabajo y actividad',key:'work',onError:()=>{liveDetail.open=true;}});
 const workView={refresh(){const own=generation;return workViewSlot.ensure(()=>workView.refresh()).then(i=>{if(!disposed&&own===generation)return i?.refresh?.();});},clear(){workViewSlot.clearError();workViewSlot.get()?.clear?.();},dispose(){workViewSlot.dispose();}};
 const location=el('p','Ninguna página abierta.','workspace-location'),image=el('img');image.alt='Última captura del navegador del autón';image.hidden=true;
 const caption=el('p','Pide al autón que abra una página o escribe su dirección.','workspace-caption'),controls=el('div',undefined,'workspace-controls');
 controls.append(button('Subir',()=>void command('navegador_desplazar',{direccion:'arriba'})),button('Bajar',()=>void command('navegador_desplazar',{direccion:'abajo'})),button('Actualizar vista',()=>void refresh()));
 const activity=el('ol',undefined,'workspace-activity'),links=el('div',undefined,'workspace-links');const manual=el('details',undefined,'workspace-manual');manual.append(el('summary','Navegación manual'),form,controls,links,activity);browser.append(location,image,caption,manual);
 form.addEventListener('submit',e=>{e.preventDefault();void command('navegador_abrir',{url:address.value});});
 const ppp=sections.ppp,pppNote=el('p','Conectando el mismo tablero de Plan de Potencial.','workspace-ppp-status'),pppHost=el('div',undefined,'workspace-board'),proposalHost=el('div',undefined,'workspace-proposals');
 const boardSummary=el('p','Todavía no hay una lectura compartida.','workspace-ppp-summary'),applyNotice=el('p','','workspace-apply-status');
 pppNote.setAttribute('role','status');applyNotice.setAttribute('role','status');
 const pppActions=el('details',undefined,'workspace-board-options');pppActions.append(el('summary','Conexión y variantes'));
 pppActions.append(button('Actualizar conexión',async()=>{await readSources();if(boardLink?.bridge&&!board){startBoardHandshake(true);postBoard('yod:ppp:hello');}void refresh();}),button('Conservar y comparar variantes',()=>setTab('knowledge')));
 const receipts=createReceiptQueue({
  resolve:r=>request('/board/resolve',{...r,status:r.status==='rejected'?'rejected':r.status==='confirmed_superseded'?'confirmed_superseded':'applied'}),
  ack:r=>postBoard('yod:ppp:receipt-ack',r),
  eligible:r=>!!selected&&getSelection()?.case_id===selected.case_id&&(active||application?.request_id===r.request_id),
  onAttempt:r=>{if(application?.request_id===r.request_id)application.status='confirming';paintProposals();},
  onResult:(r,ok)=>{if(ok&&r.kind==='native_volumes'){nativeRecovery.resolve(r.request_id);lastAppliedCalculated=typeof r.calculated==='boolean'?r.calculated:null;lastAppliedSuperseded=r.status==='confirmed_superseded';lastAppliedRejection=r.status==='rejected';}if(application?.request_id===r.request_id){if(ok)application=null;else application.status='unconfirmed';}}
 });
 const receiptRetry=button('Comprobar la misma solicitud',()=>void confirmReceipt());receiptRetry.hidden=true;
 const pppToolbar=el('div',undefined,'workspace-ppp-toolbar');const boardRetry=button('Recuperar PPP',async()=>{await readSources();if(boardLink?.bridge&&!board){startBoardHandshake(true);postBoard('yod:ppp:hello');}void refresh();});boardRetry.className='workspace-board-retry';boardRetry.hidden=true;pppToolbar.append(pppNote,boardRetry,pppActions);pppActions.append(boardSummary);ppp.append(pppToolbar,applyNotice,receiptRetry,proposalHost,pppHost);
 const tasks=new DurableGoals({transport,getContext:()=>selected&&getSelection()?.case_id===selected.case_id?{selection:getSelection(),busy:false}:null,onUnauthorized:()=>clear()});
 const taskList=el('div'),newGoal=el('details',undefined,'workspace-new-goal'),goalForm=el('form'),goalNotice=el('p');
 newGoal.append(el('summary','Nuevo objetivo'),goalForm);const goalInputs={};
 for(const [key,label,max]of [['title','Qué quieres resolver',160],['instruction','Instrucciones',4000],['criterion','Qué debe entregar',1000]]){const row=el('label',label),input=el(key==='title'?'input':'textarea');input.required=true;input.maxLength=max;input.name=key;input.addEventListener('input',()=>{goalDraft[key]=input.value;});row.append(input);goalForm.append(row);goalInputs[key]=input;}
 const submit=el('button','Encargar análisis');submit.type='submit';goalForm.append(submit);goalNotice.className='workspace-goal-notice';goalNotice.setAttribute('role','status');
 const retryGoal=button('Comprobar la misma solicitud',()=>void tasks.retry());retryGoal.hidden=true;
 const refreshGoals=button('Actualizar encargos',()=>void tasks.read());
 const routeDetail=el('section',undefined,'workspace-route-detail');sections.tasks.append(goalNotice,retryGoal,refreshGoals,routeDetail,taskList,newGoal);
 goalForm.addEventListener('submit',async event=>{event.preventDefault();const own=generation;const captured={title:goalDraft.title,instruction:goalDraft.instruction,criterion:goalDraft.criterion};if(await tasks.read()&&own===generation&&await tasks.create(captured)){for(const k of ['title','instruction','criterion']){if(goalInputs[k].value===captured[k]){goalDraft[k]='';goalInputs[k].value='';}}if(!goalDraft.title&&!goalDraft.instruction&&!goalDraft.criterion)newGoal.open=false;win.dispatchEvent(new CustomEvent('yod-goals-changed'));}});
 const actionLabels={approve:'Aceptar la entrega',resume:'Retomar',stop:'Detener'};
 tasks.subscribe(s=>{if(disposed)return;goalState=s;goalSnapshot=s.model;paintBrief();paintWorkBoard();onPresentation();goalNotice.textContent=s.notice||'';retryGoal.hidden=!s.pending;retryGoal.disabled=s.busy;refreshGoals.disabled=s.busy;submit.disabled=!selected?.can_enqueue||!selected?.goals?.ready||s.busy||!!s.pending||!s.model||s.model.goals.some(g=>!['stopped','completed'].includes(g.status));for(const b of taskList.querySelectorAll('[data-goal-action]'))b.disabled=!selected?.can_enqueue||s.busy||!!s.pending;
  const modelKey=JSON.stringify(s.model);if(modelKey===taskModelKey)return;taskModelKey=modelKey;const restore=rememberReading(taskList);taskList.replaceChildren();
  if(!s.model){const view=goalReadView(s,!!selected?.goals?.ready);taskList.append(el('p',view.why));return;}
  const history=el('details',undefined,'workspace-goal-history');history.append(el('summary','Historial de encargos detenidos y revisados'));disclosure(history,'goal-history');
  for(const g of orderedGoals(s.model.goals)){const display=goalDisplay(g),card=el('article',undefined,'workspace-card');card.dataset.goalId=g.goal_id;card.tabIndex=-1;card.classList.toggle('workspace-focused-goal',focusedGoal===g.goal_id);card.append(el('h3',g.title),el('p',display.label),el('p','Entregable: '+g.criterion),el('p',g.summary||'Sin avance registrado todavía.'),el('small','Último registro · '+new Date(g.updated_at).toLocaleString()));if(display.notice)card.append(el('p',display.notice));
   const instruction=el('details',undefined,'workspace-goal-instruction');instruction.append(el('summary','Propósito y método registrado'),el('p',g.instruction));disclosure(instruction,g.goal_id+':instruction');card.append(instruction);const steps=el('ol',undefined,'workspace-task-route');
   for(const t of [...g.tasks].sort((a,b)=>Number(a.id.slice(5))-Number(b.id.slice(5)))){const step=el('li');step.append(el('b',t.title),el('small',taskDisplay(t,g)));const detail=el('details');detail.append(el('summary','Criterio y avance'),el('p','Debe entregar: '+t.criterion),el('p',t.summary||'Sin resultado registrado todavía.'));disclosure(detail,g.goal_id+':task:'+t.id);for(const e of g.evidence.filter(e=>e.task_id===t.id&&t.evidence_ids.includes(e.id))){const evidence=el('details');evidence.append(el('summary',e.title),el('pre',e.text));disclosure(evidence,g.goal_id+':evidence:'+e.id);detail.append(evidence);}step.append(detail);steps.append(step);}card.append(steps);
   for(const e of g.evidence.filter(e=>!g.tasks.some(t=>t.id===e.task_id&&t.evidence_ids.includes(e.id)))){const d=el('details');d.append(el('summary',e.title),el('pre',e.text));disclosure(d,g.goal_id+':evidence:'+e.id);card.append(d);}
   if(['ready_for_review','completed','awaiting_data'].includes(g.status))card.append(button('Presentar avances',()=>{setTab('meeting');meeting.open(g,selected.case_id,selected.avatar?.name||selected.name);}));
   if(g.status==='ready_for_review')card.append(button('Discutir o pedir corrección',()=>{if(selected?.case_id!==g.case_id||getSelection()?.case_id!==g.case_id)return;onDiscuss({case_id:g.case_id,goal_id:g.goal_id,revision:g.revision,title:g.title});}));for(const action of goalReviewActions(g)){const label=actionLabels[action];
    const b=button(label,async()=>{const own=generation,current=()=>own===generation&&selected?.case_id===g.case_id&&getSelection()?.case_id===g.case_id;
    try{
     if(action==='approve'){const reviewed=await reviewPresentedGoal(tasks,{case_id:g.case_id,goal_id:g.goal_id,revision:g.revision},current);if(reviewed)win.dispatchEvent(new CustomEvent('yod-goals-changed'));}
     else if(await tasks.read()&&current()){const fresh=tasks.model?.goals.find(value=>value.goal_id===g.goal_id);if(fresh?.revision!==g.revision)throw Error('stale_revision');if(await tasks.review(g.goal_id,action))win.dispatchEvent(new CustomEvent('yod-goals-changed'));}
    }catch(error){if(current())goalNotice.textContent=error.message==='stale_revision'?'La entrega cambió. Revisa el registro actualizado antes de decidir.':'No se confirmó la decisión. Consulta su estado antes de repetir.';}});b.dataset.goalAction=action;b.dataset.focusKey=g.goal_id+':'+action;b.disabled=!selected?.can_enqueue||s.busy||!!s.pending;card.append(b);}
   if(['stopped','completed'].includes(g.status))history.append(card);else taskList.append(card);}
  if(history.childElementCount>1)taskList.append(history);
  if(!s.model.goals.length)taskList.append(el('p','No hay encargos registrados.'));restore();
 });

 function focusGoal(goalId){
  focusedGoal=goalId;setTab('tasks');
  for(const card of taskList.querySelectorAll('[data-goal-id]')){
   const selectedCard=card.dataset.goalId===goalId;card.classList.toggle('workspace-focused-goal',selectedCard);
   if(selectedCard){const history=card.closest?.('.workspace-goal-history');if(history)history.open=true;card.scrollIntoView?.({block:'start',behavior:'auto'});card.focus?.({preventScroll:true});}
  }
 }
 function paintWorkBoard(){
  const restore=rememberReading(workBoard),view=profileWorkView(goalState,selected?.case_id,!!selected?.goals?.ready);
  workBoard.replaceChildren();workBoard.dataset.readPhase=view.phase;
  const top=el('div',undefined,'workspace-work-intro');top.append(el('h2','Encargos del autón'),el('p','Qué está pendiente, qué necesita un dato y qué puedes revisar. Las metas y acciones de empresa se conservan en MOAC.'));
  top.append(button('Ver acciones del MOAC',()=>setTab('moac')));workBoard.append(top);
  if(view.notice)workBoard.append(el('p',view.notice,'workspace-work-notice'));
  if(!goalState.model||view.phase==='unavailable'&&!selected?.goals?.ready){workBoard.append(el('p','No hay una lectura disponible para ordenar los encargos.'));return;}
  const lanes=el('div',undefined,'workspace-work-lanes');
  for(const [key,label]of PROFILE_WORK_LANES){
   const lane=el('section',undefined,'workspace-work-lane');lane.dataset.workLane=key;
   const heading=el('h3',label);heading.append(el('span',String(view.groups[key].length),'workspace-lane-count'));lane.append(heading);
   for(const goal of view.groups[key]){
    const task=nextRecordedTask(goal),open=button('',()=>focusGoal(goal.goal_id));open.className='workspace-work-item';open.dataset.goalFocus=goal.goal_id;open.dataset.focusKey='work:'+goal.goal_id;
    open.append(el('strong',goal.title),el('span',goalDisplay(goal).label));
    if(key==='blocked')open.append(el('small',task?.summary||goal.summary||task?.criterion||goal.criterion));
    else if(key==='review')open.append(el('small',goal.criterion));
    else if(task)open.append(el('small','Siguiente paso registrado: '+task.title));
    else open.append(el('small','Preparar la ruta del encargo'));
    if(view.historical)open.append(el('small','Registro anterior · conexión pendiente'));
    lane.append(open);
   }
   if(!view.groups[key].length)lane.append(el('p',view.phase==='ready'?'Sin encargos en esta categoría.':'Sin registro recibido para esta categoría.','workspace-lane-empty'));
   lanes.append(lane);
  }
  workBoard.append(lanes);
  if(view.groups.history.length)workBoard.append(button('Ver historial de encargos ('+view.groups.history.length+')',()=>setTab('tasks')));
  if(view.confirmedEmpty)workBoard.append(button('Definir un encargo',()=>{setTab('tasks');newGoal.open=true;goalInputs.title.focus();}));
  restore();
 }
 function paintBrief(){
  const restoreBrief=rememberReading(brief),restoreRoute=rememberReading(routeDetail);brief.replaceChildren();routeDetail.replaceChildren();if(!selected)return;
  const view=goalReadView(goalState,!!selected.goals?.ready),profile=profileWorkView(goalState,selected.case_id,!!selected.goals?.ready),goal=profile.selected;
  const route=goal?goalRoadmap([goal]):null;
  brief.dataset.readPhase=view.phase;
  const meta=el('div',undefined,'workspace-brief-meta');meta.append(el('small','ENCARGO DEL AUTÓN · '+view.label),el('h2',goal?.title||(profile.confirmedEmpty?'Sin encargo activo':view.title)));
  const next=el('div',undefined,'workspace-brief-next');next.append(el('small','SIGUIENTE DECISIÓN'),el('h3',route?.next||(profile.confirmedEmpty?'Definir un encargo o consultar el historial':view.next)));
  const inspect=button(view.phase==='unavailable'?'Recuperar lectura':'Ver trabajo',()=>{if(view.phase==='unavailable')void tasks.read();else setTab('activity');});
  inspect.dataset.focusKey='route-inspect';inspect.disabled=!selected.goals?.ready||goalState.busy;
  brief.append(meta,next,inspect);
  if(route){const routeCard=el('article',undefined,'workspace-card workspace-route-card');routeCard.append(el('small',goalDisplay(goal).label),el('h2',route.next),el('p',route.why),el('small','Último registro: '+new Date(goal.updated_at).toLocaleString()));
   if(profile.historical)routeCard.append(el('p','Este registro puede haber cambiado; recupera la lectura antes de decidir.'));
   routeDetail.append(routeCard);
  }
  routeDetail.append(button('Consultar fuentes del expediente',()=>setTab('sources')));restoreBrief();restoreRoute();
 }
 async function session(targetCaseId=null){
  const current=getSelection(),own=generation;if(!current||!selected||current.case_id!==selected.case_id)throw Error('unauthorized');
  const id=typeof targetCaseId==='string'&&targetCaseId?targetCaseId:current.case_id;
  if(id===current.case_id&&credential?.case_id===current.case_id&&credential.expires_at-Date.now()>45000)return credential;
  const raw=await officeFastSessions.ensure(id,p=>transport.mintFastSession(p),{channel:'human_ui'});
  if(disposed||own!==generation||getSelection()?.case_id!==current.case_id)throw Error('session_changed');
  const validated=validateFastSession(raw,id,Date.now(),'human_ui');
  if(id===current.case_id)credential=validated;
  return validated;
 }
 async function request(path,data={},opts={}){
  const targetCaseId=typeof opts?.caseId==='string'&&opts.caseId?opts.caseId:selected?.case_id;
  const own=generation,c=await session(targetCaseId);
  if(disposed||own!==generation||getSelection()?.case_id!==selected?.case_id)throw Error('session_changed');
  const method=opts?.method==='GET'?'GET':'POST';
  const headers={Authorization:'Bearer '+c.token,...(method==='POST'?{'Content-Type':'application/json'}:{})};
  const doFetch=typeof win?.fetch==='function'?win.fetch.bind(win):fetch;
  const defaultTimeout = (path === '/council/run-milestone' || path === '/computer/research') ? 120000 : 55000;
  const timeoutMs = Number.isInteger(opts?.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : defaultTimeout;
  const r=await doFetch(c.endpoint+path,{method,headers,credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeoutMs),...(method==='POST'?{body:JSON.stringify(data??{})}:{})});
  if(own!==generation||disposed)throw Error('session_changed');
  if(r.status===401&&!opts?._retried){
   if(targetCaseId===selected?.case_id){officeFastSessions.forget(selected?.case_id,'human_ui');credential=null;}
   else officeFastSessions.forget(targetCaseId,'human_ui');
   return request(path,data,{...opts,_retried:true});
  }
  if(r.status===401){
   if(targetCaseId===selected?.case_id){officeFastSessions.forget(selected?.case_id,'human_ui');credential=null;clear();}
   else officeFastSessions.forget(targetCaseId,'human_ui');
   throw Error('unauthorized');
  }
  if(r.status===403){
   let body=null;try{body=await r.json();}catch{}
   if(own!==generation||disposed)throw Error('session_changed');
   const code=typeof body?.error==='string'&&body.error?body.error:'';
   if(code==='unauthorized'||code==='session_revoked'){
    if(targetCaseId===selected?.case_id){officeFastSessions.forget(selected?.case_id,'human_ui');credential=null;clear();}
    else officeFastSessions.forget(targetCaseId,'human_ui');
    const err=Error(code);err.status=403;err.code=code;throw err;
   }
   const isDomainForbidden=typeof path==='string'&&(path.startsWith('/council/')||path==='/tu-palabra'||path.startsWith('/tu-palabra/')||path.startsWith('/tu-palabra?')||path.startsWith('/drafts/')||path.startsWith('/computer/research')||path.startsWith('/computer/capabilities'));
   const errCode=code||(isDomainForbidden?'director_only_forbidden':'forbidden');
   const err=Error(errCode);err.status=403;err.code=errCode;throw err;
  }
  const out=await r.json();if(own!==generation||disposed)throw Error('session_changed');if(!r.ok||out.ok!==true){const err=Error(out.error||'unavailable');err.status=r.status;err.code=out.error||'unavailable';throw err;}return out;
 }
 async function command(name,args){
  if(busy||!selected)return;busy=true;go.disabled=true;notice.textContent='El autón está abriendo la página…';
  try{await request('/computer/action',{name,args});}
  catch(e){notice.textContent=e.message==='address_blocked'?'Esta dirección no está disponible en el navegador de lectura.':'No se pudo completar la navegación. Puedes volver a intentarlo.';}
  finally{busy=false;go.disabled=false;void refresh();}
 }
 function paintBrowser(s){
  location.textContent=s.url||'Ninguna página abierta.';
  const phases={preparing:'Preparando navegador…',disabled:'Navegador pendiente de conexión.',unavailable:'No se pudo preparar el navegador.',working:'El autón está consultando una página…',idle:'Puesto disponible',error:'La última navegación no se completó.'};
  notice.textContent=phases[s.phase]||'Consultando puesto…';
  if(typeof s.image==='string'&&s.image.startsWith('data:image/jpeg;base64,')&&s.image.length<=900100){if(image.src!==s.image)image.src=s.image;image.hidden=false;}else{image.removeAttribute('src');image.hidden=true;}
  caption.textContent=s.captured_at?'Última captura · '+new Date(s.captured_at).toLocaleString()+' · '+(s.title||'Página')+(s.phase==='error'?' · Conservada de la última lectura correcta.':''):'Todavía no hay una captura. Abre una página para comenzar.';
  links.replaceChildren(...(s.links||[]).slice(0,10).map(l=>button(l.title,()=>void command('navegador_abrir',{url:l.url}))));
  activity.replaceChildren(...(s.activity||[]).slice(0,8).map(a=>el('li',a.action+' · '+({working:'en curso',completed:'completado',failed:'sin completar'}[a.status]||a.status)+' · '+new Date(a.at).toLocaleTimeString())));
 }
 function fenceBoardClaims(extra={all:true}){
  if(!frame?.contentWindow||!boardLink?.origin)return false;
  try{
   frame.contentWindow.postMessage({type:'yod:ppp:fence-claim',version:1,...(extra&&typeof extra==='object'?extra:{all:true})},boardLink.origin);
   return true;
  }catch{return false;}
 }
 function postBoard(type,extra={}){
  if(type==='yod:ppp:apply'&&!isValidHumanApproval(extra?.human_approval||extra?.proposal?.human_approval,extra?.proposal,extra?.proposal?.payload_hash))return false;
  if(frame&&selected&&boardLink?.bridge){frame.contentWindow?.postMessage({type,version:1,nonce,case_id:boardLink.board_case_id,...{board_case_id:boardLink.board_case_id,...(selected.ppp?.scenario_id?{scenario_id:selected.ppp.scenario_id}:{})},...(type==='yod:ppp:hello'&&getSelection()?.case_id===selected.case_id?{agent_case_id:selected.case_id,presentation:{volume_draft:true}}:{}),...extra},boardLink.origin);return true;}
  return false;
 }
 async function applyProposal(p,clickEvent){
  if(!clickEvent||clickEvent.isTrusted!==true)return false;
  if(p.kind==='native_volumes'&&!nativeRecovery.writeAllowed(p))return reconcileNative(p);
  if(approving||application||receipts.size>=8||receipts.has(p.request_id)||!getSelection()?.can_enqueue||getSelection()?.case_id!==selected?.case_id||proposalState(board,p,application,boardLink)!=='ready')return false;
  const own=generation;approving=p.request_id;
  applyNotice.textContent='Validando tu clic de confirmación contra la propuesta exacta…';
  paintProposals();
  try{
   // H-03: Pre-warm credential so handleVerifyApprovalRpc does not stall waiting on mintFastSession.
   if(!credential||credential.expires_at-Date.now()<90000)await session();
   const authorized=await authorizeHumanProposalApply({board,proposal:p,link:boardLink,clickEvent,request});
   if(disposed||own!==generation||getSelection()?.case_id!==selected?.case_id||!getSelection()?.can_enqueue||application||receipts.has(p.request_id))return false;
   const outbound=p.kind==='native_volumes'?nativeVolumeProposal(board,authorized.proposal,boardLink):{...authorized.proposal,agent_case_id:authorized.proposal.case_id,board_case_id:authorized.proposal.board_case_id||boardLink.board_case_id,case_id:boardLink.board_case_id};
   if(p.kind==='native_volumes'&&!nativeRecovery.takeWrite(authorized.proposal))return false;
   application={request_id:p.request_id,status:'sending',proposal:outbound};lastAppliedCalculated=null;lastAppliedSuperseded=false;lastAppliedRejection=false;
   applyNotice.textContent='Clic confirmado y ajuste enviado. Esperando guardado y recálculo; no repitas la solicitud.';
   paintProposals();
   if(!postBoard('yod:ppp:apply',{proposal:outbound,human_approval:authorized.human_approval})){application=null;applyNotice.textContent='No se pudo enviar el ajuste al tablero. No se aplicaron cambios.';paintProposals();return false;}
   waitForReceipt(outbound);
   return true;
  }catch(error){
   if(own===generation&&!disposed){
    const code=error?.message;
    applyNotice.textContent=code==='payload_hash_mismatch'?'La propuesta cambió respecto al texto revisado. Actualiza y vuelve a revisar antes de confirmar.':code==='voice_credential_cannot_approve'?'La sesión de voz no puede autorizar cambios PPP. Confirma desde tu sesión de Dirección.':code==='human_webauthn_not_configured'||code==='human_approver_not_authorized'?'Tu llave de verificación humana de Dirección no está registrada o autorizada para este expediente.':code==='human_receipt_expired'||code==='human_challenge_expired'?'La confirmación venció. Revisa de nuevo la propuesta y pulsa Aplicar.':code==='human_receipt_revoked'?'La confirmación fue revocada. Revisa de nuevo la propuesta y pulsa Aplicar.':code==='human_receipt_reused'||code==='human_challenge_reused'?'Ese comprobante de confirmación ya fue utilizado.':code==='board_changed'?'El tablero cambió mientras confirmabas. Revisa la versión vigente antes de aplicar.':'Se requiere verificación criptográfica humana de Dirección (WebAuthn) sobre la propuesta vigente para aplicar cambios PPP.';
    void refresh();
   }
   return false;
  }finally{
   if(approving===p.request_id)approving=null;
   if(own===generation&&!disposed)paintProposals();
  }
 }
 function waitForReceipt(p){
  clearTimeout(applyTimer);const own=generation;
  applyTimer=setTimeout(()=>{if(own!==generation||application?.request_id!==p.request_id)return;
   application.status='unconfirmed';applyNotice.textContent='La solicitud sigue sin confirmar. Comprobarla conserva el mismo identificador y no vuelve a enviar cantidades.';receiptRetry.hidden=false;receiptRetry.disabled=false;paintProposals();dispatchRequested();},35000);
 }
 function reconcileNative(p,{automatic=false}={}){
  const queued=receipts.get?.(p.request_id)||null;
  const supersededRefreshNeeded=Boolean(queued&&queued.kind==='native_volumes'&&queued.status!=='rejected'&&board?.confirmed&&!board.pending&&board.revision!==(queued.current_revision||queued.revision));
  if(!selected||getSelection()?.case_id!==selected.case_id||!boardLink?.bridge||(receipts.has(p.request_id)&&!supersededRefreshNeeded)||application&&application.request_id!==p.request_id||application&&['sending','confirming','reconciling'].includes(application.status))return false;
  let proposal;try{proposal=nativeVolumeReconciliation(board,p,boardLink);}catch{return false;}
  if(!supersededRefreshNeeded&&!nativeRecovery.takeLookup(p,{automatic}))return false;
  application={request_id:p.request_id,status:'reconciling',proposal};
  applyNotice.textContent='Consultando el recibo original. No se vuelven a enviar cantidades.';receiptRetry.hidden=false;receiptRetry.disabled=true;
  paintProposals();postBoard('yod:ppp:volumes-receipt',{proposal});waitForReceipt(p);return true;
 }
 async function reconcileBoardClaim(p){
  if(!selected||getSelection()?.case_id!==selected.case_id||!p?.request_id)return false;
  const own=generation;
  applyNotice.textContent='Conciliando el reclamo pendiente contra el registro autoritativo…';
  try{
   const out=await request('/board/reconcile-claim',{proposal_id:p.request_id,mode:'reconcile'});
   if(own!==generation||disposed)return false;
   if(out?.claim?.state==='confirmed'||out?.state==='confirmed'||out?.status==='applied'){
    if(application?.request_id===p.request_id){clearTimeout(applyTimer);applyTimer=null;application=null;}
    applyNotice.textContent='Solicitud confirmada en el registro del servidor.';
    await refresh();return true;
   }
   if(out?.recovered===true||out?.claim?.state==='released_not_applied'||out?.state==='released_not_applied'){
    if(application?.request_id===p.request_id){clearTimeout(applyTimer);applyTimer=null;application=null;}
    applyNotice.textContent='El bloqueo vencido se liberó tras comprobar que no hubo escritura. Puedes revisar o retirar la propuesta.';
    await refresh();return true;
   }
   applyNotice.textContent='El reclamo sigue en curso o pendiente de vencer el margen de seguridad (30 s). Intenta conciliar en unos segundos.';
   return false;
  }catch{
   if(own===generation&&!disposed)applyNotice.textContent='No se pudo conciliar el reclamo todavía. Intenta de nuevo en unos segundos.';
   return false;
  }
 }
 async function confirmReceipt(){
  if(!selected)return false;
  if(!receipts.size){const p=application?.proposal||proposals.find(p=>nativeRecovery.lookupNeeded(p));return p?.kind==='native_volumes'?reconcileNative(p):false;}
  const own=generation;receiptRetry.disabled=true;
  const complete=await receipts.drain();
  if(own!==generation||disposed)return false;
  receiptRetry.hidden=!receipts.size;receiptRetry.disabled=receipts.busy;
  if(complete){
   applyNotice.textContent=application?'Confirmaciones registradas. El ajuste en curso todavía espera su recibo.':lastAppliedRejection?'La solicitud fue rechazada antes de escribir cantidades. Revisa la lectura actual antes de preparar otra propuesta.':lastAppliedSuperseded?'Solicitud original conciliada. El PPP conserva una revisión posterior.':lastAppliedCalculated===false?'Volúmenes guardados. Faltan datos para confirmar todos los resultados.':lastAppliedCalculated===true?'Volúmenes guardados y recálculo confirmado por Sheets.':'Ajuste guardado y confirmado. Los recibos se registraron sin reenviar cantidades.';
   pppNote.textContent=application?'El ajuste en curso conserva su estado pendiente.':'Seguimiento confirmado por el servidor del autón.';
   void refresh();
  }else{
   applyNotice.textContent=receipts.size+' confirmación(es) pendientes de registrar. Comprobar confirmación no vuelve a escribir cantidades.';
   pppNote.textContent='El tablero conserva los recibos hasta recibir un acuse exacto del servidor.';
  }
  paintProposals();return complete;
 }
 function dispatchRequested(){
  if(!active||tab!=='ppp'||receipts.size>=8)return;
  // E-011: never auto-dispatch yod:ppp:apply from polls, iframe messages or voice state.
  // Only read-only receipt reconciliation for an already-sent native write is permitted automatically.
  if(application){if(application.status==='unconfirmed'&&application.proposal?.kind==='native_volumes')reconcileNative(application.proposal,{automatic:true});return;}
  const lookup=proposals.find(p=>nativeRecovery.lookupNeeded(p)&&!receipts.has(p.request_id));
  if(lookup){reconcileNative(lookup,{automatic:true});return;}
 }
 function paintProposals(){
  const restore=rememberReading(proposalHost);proposalHost.replaceChildren();
  for(const p of proposals){
   const article=el('article',undefined,'workspace-card');article.append(el('h3','Ajuste propuesto por el autón'),el('p',p.motivo));
   if(p.kind==='native_volumes'){
    article.append(el('p',(p.before_volumes?.count??'—')+' → '+(p.volumes?.count??'—')+' volúmenes activos'));
    const nativeCap=nativeVolumeCapability(board?.capabilities?.volumes),mode=p.volumes?.shared_allocation_mode,beforeMode=p.before_volumes?.shared_allocation_mode;
    const allocationLabel=value=>value==='preserve'?'conservar la asignación actual':value==='built_area'?'repartir por área construida sobre rasante, sin sótanos':'asignación pendiente de confirmar';
    article.append(el('p','Costos compartidos: '+(beforeMode!==mode?allocationLabel(beforeMode)+' → ':'')+allocationLabel(mode)+'.'));
    const resources=nativeCap?.shared_resources||[];
    if(resources.length){const collapsed=resources.length>6,scope=el(collapsed?'details':'div');if(collapsed)scope.dataset.disclosure='shared-resources-'+p.request_id;scope.append(el(collapsed?'summary':'p',collapsed?'Ver los '+resources.length+' recursos compartidos incluidos':resources.length+(resources.length===1?' recurso compartido incluido':' recursos compartidos incluidos')));const list=el('ul');for(const resource of resources)list.append(el('li',resource.label));scope.append(list);article.append(scope);}else article.append(el('p',nativeCap?'Este modelo no tiene recursos compartidos.':'El alcance de recursos compartidos aún no está confirmado.'));
    const labels=new Map((nativeCap?.fields||[]).map(f=>[f.id,f.label]));
    for(const row of Array.isArray(p.volumes?.volumes)?p.volumes.volumes:[]){const before=Array.isArray(p.before_volumes?.volumes)?p.before_volumes.volumes.find(v=>v.id===row?.id):null;article.append(el('h4',row?.values?.name||row?.id||'Volumen'));for(const[key,value]of Object.entries(row?.values||{}))if(value!==before?.values?.[key])article.append(el('p',(labels.get(key)||key)+': '+(before?.values?.[key]??'pendiente')+' → '+(value??'pendiente')));}
   }else for(const c of p.cambios||[])article.append(el('p',c.label+': '+(c.antes??'pendiente')+' → '+(c.valor??'pendiente')));
   const eligibility=proposalState(board,p,application,boardLink);
   const lookup=p.kind==='native_volumes'&&nativeRecovery.lookupNeeded(p);
   let lookupReady=false;if(lookup)try{nativeVolumeReconciliation(board,p,boardLink);lookupReady=true;}catch{}
   const apply=button(approving===p.request_id?'Confirmando clic…':eligibility==='sending'?'Aplicando…':eligibility==='confirming'?'Confirmando…':eligibility==='reconciling'?'Comprobando…':lookup?'Comprobar solicitud original':eligibility==='unconfirmed'?'Confirmación pendiente':'Aplicar en el tablero',event=>lookup?reconcileNative(p):void applyProposal(p,event));
   apply.disabled=!!approving||(lookup?!lookupReady||!!application&&['sending','confirming','reconciling'].includes(application.status)||receipts.has(p.request_id):eligibility!=='ready'||receipts.size>=8||receipts.has(p.request_id)||!getSelection()?.can_enqueue);
   const discard=button('Retirar propuesta',async()=>{try{await request('/board/resolve',proposalDiscardPayload(p));if(application?.request_id===p.request_id){clearTimeout(applyTimer);applyTimer=null;application=null;}applyNotice.textContent='Propuesta retirada. Los cambios ya guardados, si los hay, se conservan.';await refresh();}catch(error){pppNote.textContent=error.code==='confirmation_pending'||error.message==='confirmation_pending'?'La solicitud ya tiene una confirmación registrada. Comprueba su recibo antes de retirarla.':'No se confirmó el descarte. La propuesta sigue pendiente.';}});
   discard.disabled=!!approving||eligibility==='sending'||eligibility==='confirming'||receipts.has(p.request_id)||!getSelection()?.can_enqueue||p.kind==='native_volumes'&&(!!p.apply_requested_at||application?.request_id===p.request_id);
   article.append(apply,discard);
   if(p.apply_requested_at&&(application?.status==='unconfirmed'||(Date.now()-Date.parse(p.apply_requested_at)>=30000))){
    const recBtn=button('Conciliar solicitud pendiente',()=>void reconcileBoardClaim(p));
    recBtn.disabled=!!approving||!getSelection()?.can_enqueue;
    article.append(recBtn);
   }
   article.append(el('small','La voz sólo propone: ningún cambio PPP se aplica sin tu clic explícito aquí. Retirar una propuesta no deshace cambios ya guardados.'));
   if(lookup)article.append(el('p','Se conserva la solicitud original. Comprobar consulta su recibo sin volver a escribir cantidades.'));
   if(eligibility==='stale'&&!lookup)article.append(el('p','Cambió el escenario o su revisión. Pide a el autón un ajuste sobre la lectura vigente.'));
   if(eligibility==='board_pending')article.append(el('p','Primero confirma o recupera los cambios pendientes del tablero.'));
   if(p.kind==='native_volumes'&&(eligibility==='confirmation_required'||eligibility==='human_click_required'))article.append(el('p','Revisa los cambios propuestos y pulsa «Aplicar en el tablero» para confirmar con tu clic.'));
   if(p.kind==='native_volumes'&&!lookup&&eligibility==='confirmation_expired')article.append(el('p','La confirmación venció. Revisa la versión actual y vuelve a confirmar con clic en el tablero.'));
   if(p.kind==='native_volumes'&&['unsupported','invalid_volumes'].includes(eligibility))article.append(el('p','La edición nativa no está disponible para esta lectura. Conserva la propuesta y recupera el PPP.'));
   proposalHost.append(article);
  }
  restore();
 }
 function clearBoardHandshake(){clearTimeout(boardHandshakeTimer);boardHandshakeTimer=null;}
 function startBoardHandshake(retry=false){
  if(!boardLink?.bridge||board)return;
  if(retry){clearBoardHandshake();boardHandshakeTimedOut=false;boardReadingReceived=false;pppNote.textContent='Comprobando de nuevo la lectura del PPP…';}
  if(boardHandshakeTimer||boardHandshakeTimedOut||boardReadingReceived)return;
  const own=generation;
  boardHandshakeTimer=setTimeout(()=>{
   boardHandshakeTimer=null;
   if(own!==generation||disposed||!active||board||!boardLink?.bridge)return;
   boardHandshakeTimedOut=true;
   pppNote.textContent='El PPP todavía no compartió su lectura. Recupera su conexión aquí; el tablero y la conversación se conservan.';boardRetry.hidden=false;
  },15000);
 }
 function mountBoard(){
  if(!selected)return;
  const nextLink=resolveBoard(selected,conversation?.documents||[]);
  if(frame){
   if(nextLink&&boardLink&&(nextLink.url!==boardLink.url||nextLink.origin!==boardLink.origin)){
    fenceBoardClaims({all:true});
    clearTimeout(applyTimer);applyTimer=null;application=null;approving=null;
    receipts.clear();receiptRetry.hidden=true;receiptRetry.disabled=false;applyNotice.textContent='';
    clearBoardHandshake();boardHandshakeTimedOut=false;boardReadingReceived=false;
    frame.remove();frame=null;board=null;boardRevision=null;
    pppActions.querySelector('.workspace-external-board')?.remove();
    boardLink=nextLink;
   }else{
    return;
   }
  }else{
   boardLink=nextLink;
  }
  if(!boardLink){pppNote.textContent=conversation?'No se encontró un vínculo único del PPP para este proyecto. Revisa sus fuentes registradas.':'Buscando el PPP registrado…';boardRetry.hidden=!conversation;return;}
  frame=el('iframe');frame.title='Plan de potencial · '+selected.name;frame.referrerPolicy=boardLink.bridge?'strict-origin-when-cross-origin':'no-referrer';frame.src=boardLink.url;frame.allow=boardLink.bridge?'publickey-credentials-get; identity-credentials-get':'';nonce=win.crypto.randomUUID();
  frame.addEventListener('load',()=>postBoard('yod:ppp:hello'));pppHost.append(frame);startBoardHandshake();
  pppNote.textContent=boardLink.bridge?'Abriendo el modelo registrado…':boardLink.surface==='ppp'?'PPP registrado abierto. Este modelo todavía no comparte su lectura ni admite ajustes del autón. Puedes consultar el tablero; no se enviarán cambios desde el puesto.':'Hoja registrada del PPP. Su sesión de Google puede ser necesaria. La edición compartida todavía no está conectada para esta fuente.';
  const a=el('a','Abrir el PPP en otra pestaña ↗');a.href=boardLink.external;a.target='_blank';a.rel='noopener noreferrer';a.className='workspace-external-board';pppActions.append(a);
  boardSummary.hidden=!boardLink.bridge;
 }

 // Closing a panel must not discard the receipt of a write already sent.
 // Selection and transport validation still apply; this never dispatches a new write.
 function acceptsBoardState(data){
  if(!selected||getSelection()?.case_id!==selected.case_id)return false;
  if(active)return true;
  const requestId=application?.request_id;
  return !!requestId&&(!data.receipt||data.receipt.request_id===requestId);
 }
 let boardQueue=Promise.resolve();
 function handleEmbeddedSessionRequest(e){
  if(disposed||!selected||getSelection()?.case_id!==selected.case_id||!boardLink?.bridge||!frame?.contentWindow||e.origin!==boardLink.origin||e.source!==frame.contentWindow)return false;
  const data=e.data;
  if(!data||typeof data!=='object'||data.type!=='yod:ppp:session-request'||data.version!==1)return false;
  if(typeof data.nonce!=='string'||!/^[A-Za-z0-9_.:-]{8,128}$/.test(data.nonce))return true;
  const rawToken=typeof readPorteroSessionToken==='function'?readPorteroSessionToken(win):null;
  const token=typeof rawToken==='string'&&rawToken.length>=16&&rawToken.length<=512&&!/[\s\u0000-\u001f]/.test(rawToken)?rawToken:null;
  try{frame.contentWindow.postMessage({type:'yod:ppp:session-grant',version:1,nonce:data.nonce,token},boardLink.origin);}catch{}
  return true;
 }
 function handleVerifyApprovalRpc(e){
  if(disposed||!boardLink?.bridge||!frame?.contentWindow||e.origin!==boardLink.origin||e.source!==frame.contentWindow)return false;
  const data=e.data;
  if(!data||typeof data!=='object'||data.type!=='yod:ppp:verify-approval'||data.version!==1)return false;
  if(typeof data.rpc_id!=='string'||!/^[A-Za-z0-9_.:-]{1,256}$/.test(data.rpc_id))return true;
  const rpcId=data.rpc_id,targetWin=frame.contentWindow,targetOrigin=boardLink.origin,own=generation,activeSel=selected,activeLink=boardLink;
  const replyVerify=result=>{
   try{targetWin.postMessage({type:'yod:ppp:verify-approval-result',version:1,rpc_id:rpcId,result},targetOrigin);}catch{}
  };
  const sendFence=()=>{
   try{targetWin.postMessage({type:'yod:ppp:fence-claim',version:1,all:true},targetOrigin);}catch{}
  };
  void (async()=>{
   try{
    if(!activeSel||activeSel.record_only===true||!activeLink?.bridge||getSelection()?.case_id!==activeSel.case_id){
     replyVerify({ok:false,authorized:false,error:'unauthorized'});return;
    }
    const reqPayload=data.request;
    if(!reqPayload||typeof reqPayload!=='object'||Array.isArray(reqPayload)){
     replyVerify({ok:false,authorized:false,error:'invalid_arguments'});return;
    }
    const expectedBoardId=activeLink.board_case_id;
    const expectedCaseId=activeSel.case_id;
    const msgCaseMatches=data.board_case_id===expectedBoardId&&(data.case_id===expectedBoardId||data.case_id===expectedCaseId);
    const reqCaseMatches=reqPayload.board_case_id===expectedBoardId&&reqPayload.case_id===expectedCaseId;
    if(!msgCaseMatches||!reqCaseMatches){
     replyVerify({ok:false,authorized:false,error:'case_mismatch'});return;
    }
    // H-01: enforce human_ui session strictly before forwarding to Cloud /board/verify-approval (never voice).
    const sess=await session();
    if(own!==generation||disposed||getSelection()?.case_id!==expectedCaseId){
     sendFence();replyVerify({ok:false,authorized:false,error:'write_claim_fenced'});return;
    }
    if(sess?.channel!=='human_ui'){
     replyVerify({ok:false,authorized:false,error:'voice_credential_cannot_approve'});return;
    }
    const result=await request('/board/verify-approval',reqPayload);
    if(own!==generation||disposed||getSelection()?.case_id!==expectedCaseId){
     sendFence();replyVerify({ok:false,authorized:false,error:'write_claim_fenced'});return;
    }
    replyVerify(result);
   }catch(err){
    const code=own!==generation||disposed?'write_claim_fenced':(typeof err?.code==='string'&&err.code?err.code:(typeof err?.message==='string'&&err.message?err.message:'human_approval_unverified'));
    replyVerify({ok:false,authorized:false,error:code});
   }
  })();
  return true;
 }
 function receive(e){
  if(handleEmbeddedSessionRequest(e))return;
  if(handleVerifyApprovalRpc(e))return;
  if(disposed||!acceptsBoardState(e.data||{})||!boardLink?.bridge||e.origin!==boardLink.origin||e.source!==frame?.contentWindow||e.data?.type!=='yod:ppp:state'||e.data?.version!==1||e.data.nonce!==nonce)return;
  const data=e.data,own=generation;
  boardQueue=boardQueue.catch(()=>{}).then(async()=>{
   if(own!==generation||disposed||!acceptsBoardState(data))return;
    const readOnlyStation=selected.record_only===true||selected.can_enqueue===false||selected.agent_ready===false;
    // A documentary or non-motor case has no worker session and cannot reconcile worker receipts.
    if(readOnlyStation&&!data.board)return;
   try{
    const shared=nativeBoardState(data.board,selected,boardLink);
    if(shared){
      // Documentary previews have no server validator: validate every displayed identity/state field here.
      if(readOnlyStation){
       const boundedText=value=>typeof value==='string'&&value.trim().length>0&&value.length<=256;
       if(!boundedText(shared.scenario_id)||!boundedText(shared.revision)||typeof shared.confirmed!=='boolean'||typeof shared.pending!=='boolean')return;
      }
      // The iframe has answered. Waiting for a worker acknowledgement is a separate phase.
      clearBoardHandshake();boardHandshakeTimedOut=false;boardReadingReceived=true;boardRetry.hidden=true;
      if(readOnlyStation){
       const name=typeof shared.scenario_name==='string'&&shared.scenario_name.trim()?shared.scenario_name.slice(0,160):shared.scenario_id;
       boardSummary.textContent='Lectura del PPP · Escenario: '+name+' · Revisión: '+shared.revision+(shared.pending?' · Cambios pendientes':shared.confirmed?'':' · Lectura por confirmar');
       pppNote.textContent='PPP disponible para consulta. Este expediente no tiene un motor conectado; la lectura no se comparte con un autón.';
       onPresentation();return;
      }
      if(!board)pppNote.textContent='Lectura recibida del PPP. Esperando confirmación de conexión con el autón…';
     const r=await request('/board/snapshot',shared);if(own!==generation||!selected)return;board=r.tablero;clearBoardHandshake();boardHandshakeTimedOut=false;boardRetry.hidden=true;
     boardSummary.textContent='Escenario: '+(board.scenario_name||board.scenario_id)+' · Revisión: '+board.revision+(board.confirmed&&!board.pending?' · Lectura confirmada':' · Cambios o lectura pendientes');
     pppNote.textContent=nativeVolumeCapability(board.capabilities?.volumes)?.write?'PPP conectado. Revisa los volúmenes propuestos y confírmalos con tu clic en el tablero.':board.version_context?.read_only?'Versiones compartidas en consulta. Los ajustes se hacen en el tablero original.':board.confirmed&&!board.pending?'PPP compartido con el autón · lectura confirmada del tablero.':'El tablero tiene una lectura o cambios por confirmar.';
     if(board.version_context)boardSummary.textContent='Defiende: '+(board.scenario_name||board.scenario_id)+' · Estás viendo: '+(board.version_context.viewed_scenario_name||board.version_context.viewed_scenario_id)+' · Revisión: '+board.revision+(board.pending?' · Cambios pendientes':'');
     const signature=JSON.stringify([board.revision,board.scenario_id,board.confirmed,board.pending]);
     if(signature!==boardRevision){boardRevision=signature;onBoard(board.revision);win.dispatchEvent(new CustomEvent('yod-shared-board',{detail:{revision:board.revision}}));}
     paintProposals();dispatchRequested();onPresentation();
    }
    if(readOnlyStation)return;
    if(data.receipt){
     const r=data.receipt;
     if(application?.request_id===r.request_id){clearTimeout(applyTimer);applyTimer=null;}
     if(r.ok===false&&r.status==='rejected'){
      const proposal=application?.request_id===r.request_id?application.proposal:proposals.find(p=>p.request_id===r.request_id);
      try{
       const receipt=nativeVolumeRejection(r,proposal,selected.case_id,boardLink);
       if(!receipts.enqueue(receipt))throw Error('rejection_response_mismatch');
       await confirmReceipt();
      }catch{if(application?.request_id===r.request_id)application.status='unconfirmed';applyNotice.textContent='El rechazo todavía no tiene una confirmación completa. Conserva la misma solicitud y comprueba su recibo.';receiptRetry.hidden=false;receiptRetry.disabled=false;paintProposals();dispatchRequested();}
     }else if(r.ok===true){
      let receipt=r;
      const proposal=application?.request_id===r.request_id?application.proposal:proposals.find(p=>p.request_id===r.request_id);
      if(proposal?.kind==='native_volumes'||r.native_collection){
       try{receipt=nativeVolumeReceipt(r,proposal,board,boardLink);}catch{if(application?.request_id===r.request_id)application.status='unconfirmed';applyNotice.textContent='El recibo no coincide con la versión nativa visible. Conserva la misma solicitud y recupera el PPP.';receiptRetry.hidden=false;receiptRetry.disabled=false;paintProposals();dispatchRequested();return;}
      }
      if(receipts.enqueue(receipt))await confirmReceipt();
      else{if(application?.request_id===r.request_id)application.status='unconfirmed';applyNotice.textContent='No se pudo incorporar esta confirmación. El tablero conserva su recibo; comprueba los pendientes antes de otro ajuste.';receiptRetry.hidden=!receipts.size;paintProposals();}
     }
     else{if(application?.request_id===r.request_id)application.status='unconfirmed';applyNotice.textContent='Ajuste sin confirmar. El resultado no se marca como aplicado.';pppNote.textContent=r.error==='receipt_not_found'?'Todavía no hay un recibo guardado para la solicitud original. No se volvió a enviar ningún cambio.':r.error==='operation_pending'?'La solicitud original continúa pendiente. Comprueba su recibo sin volver a enviarla.':r.error==='recibos_pendientes'?'Hay confirmaciones anteriores pendientes. Comprueba su registro antes de pedir otro ajuste; no se escribió de nuevo.':r.error==='conflicto_revision'?'El tablero cambió. La propuesta no se aplicó.':'El ajuste quedó sin confirmación. Conserva la misma solicitud y comprueba su recibo.';receiptRetry.hidden=!application&&!receipts.size;receiptRetry.disabled=false;paintProposals();dispatchRequested();}
    }
   }catch{if(own!==generation||disposed||!acceptsBoardState(data))return;pppNote.textContent='La lectura del PPP llegó, pero el motor no confirmó la conexión. Puedes recuperarla sin cerrar el tablero.';boardRetry.hidden=false;}
  });
 }
 async function readSources(){
  if(!selected)return;if(readingSources?.generation===generation)return readingSources.promise;
  const own=generation,id=selected.case_id;sourceAttempts++;sourceRetryAt=Date.now()+8000;
  const promise=(async()=>{try{const raw=await transport.read({case_id:id});if(own!==generation||disposed||getSelection()?.case_id!==id)return;lastMoacRaw={raw,id};if(tab==='moac'||moacMod)paintMoac();conversation=validateWorkspaceSources(raw,id);
   if(tab==='sources'||documentTrayMod)void mountSourcesTray();
   paintBrief();mountBoard();onPresentation();
  }catch(error){if(own!==generation||disposed||getSelection()?.case_id!==id)return;if(!error.sourceMetadata){lastMoacRaw=null;moacModel={phase:'unavailable',notice:'No se pudo consultar el MOAC ahora. El registro anterior puede haber cambiado; vuelve a consultar.'};if(tab==='moac'||moacMod)paintMoac();}documentTray?.destroy();documentTray=null;const message=workspaceSourceNotice(error);sections.sources.replaceChildren(el('p',message),button('Volver a cargar fuentes',()=>void readSources()));if(!frame){pppNote.textContent=message;boardRetry.hidden=false;}}})();
  readingSources={generation:own,promise};try{await promise;}finally{if(readingSources?.promise===promise)readingSources=null;onPresentation();}
 }
 async function refresh(){
  const fromTabChange=Boolean(refresh._fromTabChange);refresh._fromTabChange=false;
  if(disposed||!active||fetching||doc.hidden||!selected)return;const own=generation,token={generation:own};fetching=token;
  const hasMotor=selected.record_only!==true&&selected.can_enqueue!==false&&selected.agent_ready!==false;
  if(selected.goals?.ready&&!tasks.busy&&(shouldPollGoals(tasks.state())||Date.now()-lastTaskRead>=60000)&&Date.now()-lastTaskRead>=12000){
   lastTaskRead=Date.now();void tasks.read({background:true}).finally(()=>{if(own===generation)lastTaskRead=Date.now();});
  }
  try{
   if(getSelection()?.case_id!==selected.case_id){clear();return;}
   if(!frame&&!readingSources&&sourceAttempts<3&&Date.now()>=sourceRetryAt)void readSources();
   if(hasMotor&&tab==='meeting'&&!(council._lastOpenAt&&Date.now()-council._lastOpenAt<1000))void council.refresh();
   if(hasMotor&&tab==='browser')paintBrowser(await request('/computer/state'));
   const skipBoardForTab=fromTabChange&&tab!=='ppp'&&refresh._lastBoardRefreshAt>0&&Date.now()-refresh._lastBoardRefreshAt<4000;
   if(boardLink?.bridge&&!skipBoardForTab){refresh._lastBoardRefreshAt=Date.now();startBoardHandshake();postBoard(board?'yod:ppp:read':'yod:ppp:hello');if(hasMotor){const r=await request('/board/state');if(own===generation&&!disposed)refresh._lastBoardRefreshAt=Date.now();proposals=r.proposals||[];nativeRecovery.observe(proposals,{serverAt:r.server_at});paintProposals();dispatchRequested();}}
  }catch(e){if(own===generation&&hasMotor){notice.textContent=e?.status===403?'Esta función no está habilitada para este expediente.':'El puesto no respondió. Reintentando; la conversación puede continuar.';}}
  finally{if(fetching===token)fetching=null;}
 }
 function setTab(id,{silent=false}={}){if(!WORKSPACE_TABS.some(([k])=>k===id))return;if(tab==='meeting'&&id!=='meeting')meeting.hide();if(tab==='knowledge'&&id!=='knowledge')knowledge.hide();tab=id;root.dataset.workspaceGroup=workspaceGroup(id);root.dataset.workspaceView=id;inspector.hidden=id==='ppp';body.dataset.inspectorOpen=String(id!=='ppp');inspectorTitle.textContent=WORKSPACE_TABS.find(([key])=>key===id)?.[1]||'Detalle';subnav.hidden=id==='ppp';
  for(const [key,section]of Object.entries(sections)){section.hidden=key!=='ppp'&&key!==id;const b=root.querySelector('[data-tab="'+key+'"]');b.setAttribute('aria-pressed',String(Object.hasOwn(WORKSPACE_GROUPS,key)?workspaceGroup(id)===key:key===id));if(b.parentElement===subnav)b.hidden=workspaceGroup(key)!==workspaceGroup(id);}
  const hasMotor=Boolean(selected&&selected.record_only!==true&&selected.can_enqueue!==false&&selected.agent_ready!==false);
  if(id==='moac'&&selected){paintMoac();void readSources();}if(id==='sources'&&selected&&conversation&&!documentTray){void mountSourcesTray();}if(id==='avatar'&&selected)void avatarCard.open(selected);if(id==='meeting'&&!meeting.snapshot()){if(hasMotor){presentationHost.replaceChildren(el('p','Buscando la última entrega preparada…'));if(selected)lastTaskRead=Date.now();void openLatestMeeting();}else{presentationHost.replaceChildren(el('p','Este expediente es de solo consulta y no tiene motor conectado para Consejo ni entregas.'));}}
  if(id==='meeting'&&selected){if(hasMotor){archive.open(selected.case_id);council._lastOpenAt=Date.now();council.open(selected.case_id);tuPalabra.open(selected.case_id);yellowDrafts.open(selected.case_id);}else{archive.clear();council.clear();tuPalabra.clear();yellowDrafts.clear();notice.textContent='';}}
  mountBoard();if(id==='activity'){notice.textContent='';paintWorkBoard();workView.refresh();}if(id==='browser'){if(hasMotor){workView.refresh();if(selected)void computerUse.open(selected.case_id);}else{computerUse.clear();notice.textContent='Este expediente es de solo consulta y no tiene navegador conectado.';}}if(id==='ppp'){notice.textContent='';mountBoard();}if(id==='knowledge'&&selected){if(hasMotor){notice.textContent='';void knowledge.open(selected.case_id);}else{knowledge.reset();notice.textContent='Este expediente es de solo consulta y no tiene motor de conocimiento conectado.';}}
  if(selected&&!silent&&typeof win?.dispatchEvent==='function'&&typeof CustomEvent==='function')win.dispatchEvent(new CustomEvent('yod-workspace-view',{detail:{case_id:selected.case_id,tab:id}}));
  refresh._fromTabChange=true;void refresh();}
 async function openLatestMeeting(){
  const own=generation,id=selected?.case_id;if(!id)return;
  presentationHost.replaceChildren(el('p','Buscando la última entrega preparada…'));
  lastTaskRead=Date.now();
  const read=await tasks.read();if(own===generation)lastTaskRead=Date.now();if(own!==generation||getSelection()?.case_id!==id||tab!=='meeting')return;
  if(!read||!tasks.model){presentationHost.replaceChildren(el('p','No se pudo consultar la última entrega. Esto no significa que no exista. Tu trabajo guardado se conserva.'),button('Volver a consultar',()=>void openLatestMeeting()));return;}
  const goal=(tasks.model?.goals||[]).filter(g=>['ready_for_review','completed','awaiting_data'].includes(g.status)).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))[0];
  if(goal)meeting.open(goal,id,selected.avatar?.name||selected.name);
  else presentationHost.replaceChildren(el('p','Todavía no hay una entrega preparada para presentar.'),button('Ver pendientes',()=>setTab('tasks')));
 }
 function clear(){if(selected?.case_id&&(goalDraft.title||goalDraft.instruction||goalDraft.criterion))goalDraftsByCase.set(selected.case_id,{...goalDraft});else if(selected?.case_id)goalDraftsByCase.delete(selected.case_id);fenceBoardClaims({all:true});council.clear();tuPalabra.clear();yellowDrafts.clear();computerUse.clear();nativeRecovery.clear();navigation.reset();lastMoacRaw=null;moacModel={phase:'loading',notice:'Consultando el MOAC del proyecto…'};sections.moac.replaceChildren();archive.clear();documentTray?.destroy();documentTray=null;meeting.clear();avatarCard.clear();workView.clear();generation++;fetching=null;refresh._lastBoardRefreshAt=0;refresh._fromTabChange=false;clearBoardHandshake();boardHandshakeTimedOut=false;boardReadingReceived=false;clearTimeout(applyTimer);applyTimer=null;application=null;approving=null;lastAppliedCalculated=null;lastAppliedSuperseded=false;lastAppliedRejection=false;receipts.clear();receiptRetry.hidden=true;receiptRetry.disabled=false;applyNotice.textContent='';boardSummary.textContent='Todavía no hay una lectura compartida.';boardRetry.hidden=true;focusedGoal=null;workBoard.replaceChildren();knowledge.reset();lastTaskRead=0;goalSnapshot=null;taskModelKey=null;brief.replaceChildren();credential=null;selected=null;board=null;boardRevision=null;conversation=null;readingSources=null;sourceAttempts=0;sourceRetryAt=0;boardLink=null;proposals=[];goalDraft={title:'',instruction:'',criterion:''};for(const input of Object.values(goalInputs))input.value='';newGoal.open=false;frame?.remove();frame=null;image.removeAttribute('src');image.hidden=true;activity.replaceChildren();links.replaceChildren();taskList.replaceChildren();sections.sources.replaceChildren();proposalHost.replaceChildren();pppHost.replaceChildren();pppActions.querySelector('.workspace-external-board')?.remove();goalState={model:null,status:'disconnected',notice:'',pending:null};tasks.reset();notice.textContent='El acceso cambió. Vuelve a abrir tu despacho.';onPresentation();}
 function open(selection,target='ppp'){if(selected?.case_id===selection.case_id){selected=selection;active=true;setTab(target,{silent:target==='ppp'});void readSources();return;}clear();selected=selection;const savedDraft=goalDraftsByCase.get(selection.case_id);if(savedDraft){goalDraft={...savedDraft};for(const [k,input] of Object.entries(goalInputs))if(input)input.value=savedDraft[k]||'';}if(!selection.goals?.ready)taskList.append(el('p','El seguimiento de objetivos aún no está conectado para este proyecto.'));root.setAttribute('aria-label','Puesto de '+stationIdentity(selection).name);active=true;generation++;notice.textContent='Preparando el puesto de '+selection.name+'…';paintBrief();setTab(target,{silent:target==='ppp'});void readSources();if(!timer)timer=setInterval(()=>void refresh(),tab==='tasks'?12000:4000);}
 const wakeGoals=()=>{if(disposed||!active||doc.hidden||!selected?.goals?.ready||tasks.busy)return;lastTaskRead=Date.now();void tasks.read({background:true});};
 win.addEventListener?.('focus',wakeGoals);
 win.addEventListener?.('yod-data-invalidated',wakeGoals);
 doc.addEventListener?.('visibilitychange',wakeGoals);
 const offReceive=typeof transport?.onMessage==='function'?transport.onMessage(receive):(win.addEventListener('message',receive),()=>win.removeEventListener('message',receive));
 return{open,setTab,getTab:()=>tab,interactionContext:()=>navigation.context(),navigateInteraction:value=>navigation.navigate(value),navigateAssisted:value=>navigation.assisted(value),presentationSnapshot:()=>({case_id:selected?.case_id||null,board,goalState,boardLink,selected,active}),reset:clear,setActive(value){if(active===value)return;active=value;if(!value){meeting.hide();knowledge.hide();clearBoardHandshake();}if(value)void refresh();},dispose(){if(disposed)return;disposed=true;win.removeEventListener?.('focus',wakeGoals);win.removeEventListener?.('yod-data-invalidated',wakeGoals);doc.removeEventListener?.('visibilitychange',wakeGoals);clear();goalDraftsByCase.clear();navigation.dispose();council.dispose();tuPalabra.dispose();yellowDrafts.dispose();computerUse.dispose();meeting.dispose();archive.dispose();workView.dispose();knowledge.dispose();avatarCard?.dispose?.();clearInterval(timer);timer=null;offReceive?.();root.remove();if(shouldDisposeTransport)transport.dispose?.();},root};
}
