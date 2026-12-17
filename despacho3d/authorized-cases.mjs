import {validateSelection} from './conversation.mjs?v=records2';
import {AUTHORITY_LEASE_MS,authorityIsCurrent,isTransientAuthorityError} from './authority-lease.mjs?v=unified283';
export const DEFAULT_MAX_AUTHORIZED_CASES=64;
export const HARD_MAX_AUTHORIZED_CASES=256;
// Private catalog in memory. Selection may reuse a recently validated entry;
// every business operation still validates its own exact case and authority.
// V09: Remove silent/lethal 16-case cap; allow explicit configurable ceiling without truncation.
export function createAuthorizedCases({transport,onChange=()=>{},beforeSelect=()=>true,now=Date.now,schedule=setTimeout,cancel=clearTimeout,reuseCatalog=false,maxCases=DEFAULT_MAX_AUTHORIZED_CASES}){
 const caseLimit=Number.isSafeInteger(maxCases)&&maxCases>=1?Math.min(maxCases,HARD_MAX_AUTHORIZED_CASES):DEFAULT_MAX_AUTHORIZED_CASES;
 let rawItems=new Map();
 let items=[],selected=null,epoch=0,selectionEpoch=0,disposed=false,checkedAt=null,phase='loading',error=null,flight=null,leaseTimer=null,retryTimer=null,retryAttempt=0;
 const valid=()=>checkedAt!==null&&authorityIsCurrent(checkedAt,now());
 const snapshot=()=>({cases:structuredClone(valid()?items:[]),selected:structuredClone(valid()?selected:null),checked_at:checkedAt,phase:checkedAt===null?phase:valid()?phase:phase==='unauthorized'?'unauthorized':'reconnecting',error});
 const emit=()=>onChange(snapshot());
 function stopRetry(){if(retryTimer!==null)cancel(retryTimer);retryTimer=null;}
 function retry(){stopRetry();if(disposed)return;retryTimer=schedule(()=>{retryTimer=null;void refresh();},Math.min(15000,2000*2**Math.min(retryAttempt++,3)));}
 function stopLease(){if(leaseTimer!==null)cancel(leaseTimer);leaseTimer=null;}
 function expire(){if(disposed||checkedAt===null)return;if(valid()){armLease();return;}items=[];rawItems.clear();selected=null;selectionEpoch++;phase='reconnecting';error='lease_expired';stopLease();emit();}
 function armLease(){stopLease();if(checkedAt!==null)leaseTimer=schedule(expire,Math.max(0,AUTHORITY_LEASE_MS-(now()-checkedAt)));}
 function clear(reason='unauthorized'){epoch++;selectionEpoch++;flight=null;stopLease();stopRetry();retryAttempt=0;items=[];rawItems.clear();selected=null;checkedAt=null;phase='unauthorized';error=reason;emit();}
 async function refresh(){
  if(disposed)return false;if(flight)return flight;stopRetry();
  if(checkedAt!==null&&!valid())expire();
  const own=epoch;
  flight=(async()=>{
   try{
    const r=await transport.listAuthorized({});if(disposed||own!==epoch)return false;
    if(r?.ok===false)throw Error(r.error||'unavailable');
    if(r?.ok!==true||r.schema!==1||!Array.isArray(r.cases))throw Error('invalid_catalog');
    if(r.cases.length>caseLimit)throw Error('catalog_limit_exceeded');
    const next=r.cases.map(validateSelection);if(new Set(next.map(x=>x.case_id)).size!==next.length)throw Error('invalid_catalog');
    rawItems=new Map(r.cases.map(c=>[c.case_id,structuredClone(c)]));items=next;if(selected&&!next.some(x=>x.case_id===selected.case_id)){selected=null;selectionEpoch++;}
    checkedAt=now();phase='current';error=null;retryAttempt=0;armLease();emit();return true;
   }catch(e){
    if(disposed||own!==epoch)return false;
    if(isTransientAuthorityError(e)){phase='reconnecting';error=e.message;if(!valid()){items=[];rawItems.clear();selected=null;selectionEpoch++;}emit();retry();}
    else clear(e.message||'invalid_catalog');
    return false;
   }
  })();const active=flight;void active.then(()=>{if(flight===active)flight=null;},()=>{if(flight===active)flight=null;});return active;
 }
 async function select(caseId,{onResolved=()=>{}}={}){
  // A failed network read is not a revoked catalog. Revalidate the requested case
  // immediately while the existing catalog lease is still current.
  const selectable=()=>!disposed&&['current','reconnecting'].includes(phase)&&valid()&&items.some(x=>x.case_id===caseId);
  if(!selectable()||!await beforeSelect(caseId))return null;
  if(!selectable())return null;
  const own=epoch,selectionOwn=++selectionEpoch;selected=null;emit();
  try{
   // Brief catalogs can omit capabilities. Hydrate only the selected case;
   // absence is not an explicit denial, and enqueue access never implies goals.
   const complete=items.find(x=>x.case_id===caseId)?.goals!=null;
   const r=reuseCatalog&&complete&&phase==='current'&&now()>=checkedAt&&now()-checkedAt<55000&&rawItems.has(caseId)
    ? structuredClone(rawItems.get(caseId)) : await transport.resolveCurrent({case_id:caseId});
   if(disposed||own!==epoch||selectionOwn!==selectionEpoch)return null;
   if(r?.ok===false)throw Error(r.error||'unavailable');
   const fresh=validateSelection(r);
   if(fresh.case_id!==caseId)throw Error('case_changed');
   if(!selectable())return null;
   selected=fresh;emit();
   if(own!==epoch||selectionOwn!==selectionEpoch||!selectable())return null;
   onResolved(structuredClone(r));return structuredClone(fresh);
  }catch(e){
   if(own===epoch&&selectionOwn===selectionEpoch){
    if(isTransientAuthorityError(e)){phase='reconnecting';error=e.message;emit();retry();}
    else clear(e.message||'invalid_selection');
   }return null;
  }
 }
 return {refresh,select,snapshot,clear,dispose(){if(disposed)return;disposed=true;clear('closed');}};
}
