import {validateFastSession} from './fast-lane.mjs?v=m1705';
export const DEFAULT_FAST_POOL_MAX_CASES=32;
// Temporary credentials only, scoped to this document's current authorized catalog.
// V10 + R2-06B: Default capacity accommodates 32 concurrent cases; active reservations (pins)
// live in an independent per-case token Set that survives credential renewals intact.
// When capacity is reached, evicts ONLY expired or LRU inactive entries and NEVER an active session.
export function createFastSessionPool({now=Date.now,margin=120000,maxCases=DEFAULT_FAST_POOL_MAX_CASES}={}){
 const capacity=Number.isSafeInteger(maxCases)&&maxCases>=1?maxCases:DEFAULT_FAST_POOL_MAX_CASES;
 const entries=new Map(),pins=new Map(),queue=[];let running=false,scheduled=false,evictions=0;
 const changed=()=>Error('session_changed');
 const normalizeChannel=channel=>{
  if(channel===undefined)return undefined;
  if(channel==='voice'||channel==='human_ui')return channel;
  throw Error('invalid_channel');
 };
 const keyFor=(id,channel)=>channel?channel+'\u0000'+id:id;
 const pinCount=id=>pins.get(id)?.size||0;
 function caseCount(){
  const ids=new Set();
  for(const entry of entries.values())ids.add(entry.caseId);
  return ids.size;
 }
 function hasCase(caseId){
  for(const entry of entries.values())if(entry.caseId===caseId)return true;
  return false;
 }
 function touchCase(caseId,currentNow){
  for(const entry of entries.values())if(entry.caseId===caseId)entry.lastUsed=currentNow;
 }
 function addPin(id){
  let set=pins.get(id);
  if(!set){set=new Set();pins.set(id,set);}
  const token=Symbol(String(id));
  set.add(token);
  touchCase(id,now());
  let released=false;
  const releaseFn=()=>{
   if(released)return false;
   released=true;
   const current=pins.get(id);
   if(!current||!current.delete(token))return false;
   if(current.size===0)pins.delete(id);
   touchCase(id,now());
   return true;
  };
  return {token,release:releaseFn};
 }
 function pin(id){return addPin(id).release;}
 function promote(entry){
  const index=queue.indexOf(entry);if(index>0){queue.splice(index,1);queue.unshift(entry);}
 }
 // Drops only the credential entry. Active reservations are released exclusively by their own token
 // (R2-06B), by forget() of the whole pool or by retain() when the catalog no longer authorizes the case.
 function dropKey(key){
  const entry=entries.get(key);if(!entry)return;
  entries.delete(key);
  const index=queue.indexOf(entry);
  if(index>=0){queue.splice(index,1);entry.reject(changed());}
 }
 function evictOneInactive(currentNow){
  const byCase=new Map();
  for(const entry of entries.values()){
   let group=byCase.get(entry.caseId);
   if(!group){group={caseId:entry.caseId,entries:[],hasFlight:false,allExpired:true,lastUsed:-Infinity};byCase.set(entry.caseId,group);}
   group.entries.push(entry);
   if(entry.flight)group.hasFlight=true;
   if(!entry.value||entry.value.expires_at-currentNow>margin)group.allExpired=false;
   if(entry.lastUsed>group.lastUsed)group.lastUsed=entry.lastUsed;
  }
  // 1. Prefer inactive cases whose entries are all expired (never any pinned or in-flight session!).
  for(const group of byCase.values()){
   if(pinCount(group.caseId)===0&&!group.hasFlight&&group.allExpired){
    for(const entry of group.entries)entries.delete(entry.key);
    evictions++;return true;
   }
  }
  // 2. Otherwise evict the least-recently-used inactive case (never an active/pinned or in-flight one).
  let victim=null,oldestUse=Infinity;
  for(const group of byCase.values()){
   if(pinCount(group.caseId)>0||group.hasFlight)continue;
   if(group.lastUsed<oldestUse){oldestUse=group.lastUsed;victim=group;}
  }
  if(victim!==null){
   for(const entry of victim.entries)entries.delete(entry.key);
   evictions++;return true;
  }
  return false;
 }
 function forget(id,channel){
  if(id===undefined){
   for(const key of [...entries.keys()])dropKey(key);
   pins.clear();
   return;
  }
  const chan=normalizeChannel(channel);
  if(chan!==undefined){
   dropKey(keyFor(id,chan));
   return;
  }
  for(const [key,entry] of [...entries.entries()])if(entry.caseId===id)dropKey(key);
 }

 function requestPump(){
  if(running||scheduled||!queue.length)return;scheduled=true;
  void Promise.resolve().then(()=>{scheduled=false;void pump();});
 }
 async function pump(){
  if(running)return;
  const entry=queue.shift();if(!entry)return;
  running=true;
  try{
   if(entries.get(entry.key)!==entry)throw changed();
   const payload=entry.channel?{case_id:entry.caseId,channel:entry.channel}:{case_id:entry.caseId};
   const raw=await entry.mint(payload);
   if(raw?.ok===false)throw Error(raw.error||'unavailable');
   const value={ok:true,...validateFastSession(raw,entry.caseId,now(),entry.channel)};
   if(entries.get(entry.key)!==entry)throw changed();
   entry.value=value;entry.lastUsed=now();entry.resolve(value);
  }catch(error){
   if(entries.get(entry.key)===entry)entries.delete(entry.key);
   entry.reject(error);
  }finally{entry.flight=null;running=false;requestPump();}
 }
 async function ensure(id,mint,{priority=false,channel}={}){
  const chan=normalizeChannel(channel);
  const key=keyFor(id,chan);
  const currentNow=now();
  const old=entries.get(key);
  if(old?.value&&old.value.expires_at-currentNow>margin){
   old.lastUsed=currentNow;
   return old.value;
  }
  if(old?.flight){
   old.lastUsed=currentNow;
   if(priority)promote(old);
   return old.flight;
  }
  if(!old&&!hasCase(id)&&caseCount()>=capacity){
   if(!evictOneInactive(currentNow))throw Error('session_pool_saturated');
  }
  // R2-06B: Renewal replaces only the credential entry; independent pin tokens in `pins` stay 100% intact!
  const entry={key,id:key,caseId:id,channel:chan,mint,value:null,flight:null,lastUsed:currentNow};
  entry.flight=new Promise((resolve,reject)=>{entry.resolve=resolve;entry.reject=reject;});
  entries.set(key,entry);queue.push(entry);if(priority)promote(entry);requestPump();
  return entry.flight;
 }
 async function acquire(id,mint,{priority=false,channel}={}){
  const chan=normalizeChannel(channel);
  const reservation=addPin(id);
  try{
   const session=await ensure(id,mint,{priority,channel:chan});
   return {session,token:reservation.token,release:reservation.release};
  }catch(error){
   reservation.release();
   throw error;
  }
 }
 function markActive(id){return addPin(id).token;}
 function release(id,token=null){
  const set=pins.get(id);
  if(!set||set.size===0)return false;
  if(token!==null){
   if(!set.delete(token))return false;
  }else{
   const oldest=set.values().next().value;
   if(oldest===undefined)return false;
   set.delete(oldest);
  }
  if(set.size===0)pins.delete(id);
  touchCase(id,now());
  return true;
 }
 function has(id,channel){
  const chan=normalizeChannel(channel);
  if(chan!==undefined)return entries.has(keyFor(id,chan));
  return hasCase(id);
 }
 function stats(){
  let active=0,inactive=0,totalPins=0;
  for(const set of pins.values())totalPins+=set.size;
  const byCase=new Map();
  for(const entry of entries.values()){
   byCase.set(entry.caseId,(byCase.get(entry.caseId)||false)||Boolean(entry.flight));
  }
  for(const [caseId,hasFlight] of byCase){if(pinCount(caseId)>0||hasFlight)active++;else inactive++;}
  return {size:byCase.size,entries:entries.size,active,inactive,pins:totalPins,maxCases:capacity,evictions};
 }
 function retain(ids,channel){
  const allowed=new Set(ids);
  const chan=normalizeChannel(channel);
  for(const [key,entry] of [...entries.entries()]){
   if(chan!==undefined&&entry.channel!==chan)continue;
   if(!allowed.has(entry.caseId))dropKey(key);
  }
  if(chan===undefined){
   for(const id of [...pins.keys()])if(!allowed.has(id))pins.delete(id);
  }
 }
 return {ensure,acquire,pin,markActive,release,has,stats,forget,retain};
}
export const officeFastSessions=createFastSessionPool();

export function createOfficePreparation({sessions=officeFastSessions,mint,fetchImpl=(...args)=>fetch(...args),now=Date.now,
 visible=()=>true,selectedOnly=false,getSelectedCase=()=>null,onResult=()=>{}}={}){
 let generation=0,authorizedCases=[],items=[],flight=null,closed=false;
 const checked=new Map(),attempted=new Map();
 function clear(){generation++;authorizedCases=[];items=[];checked.clear();attempted.clear();sessions.forget();}
 function update(next){
  if(closed)return Promise.resolve(false);
  const allAuthorized=(next||[]).filter(c=>c&&typeof c.case_id==='string');
  authorizedCases=allAuthorized;
  items=allAuthorized.filter(c=>c.can_enqueue);
  // Keep human_ui sessions for all authorized cases (including read-only) while retaining voice only for enqueueable cases.
  sessions.retain(allAuthorized.map(c=>c.case_id));
  sessions.retain(items.map(c=>c.case_id),'voice');
  for(const id of checked.keys())if(!items.some(c=>c.case_id===id))checked.delete(id);
  if(flight||!visible())return flight||Promise.resolve(false);
  const own=generation,selectedAtStart=getSelectedCase();
  const run=(async()=>{
   for(const c of [...items]){
    if(closed||own!==generation||!visible())return false;
    if(!items.some(item=>item.case_id===c.case_id))continue;
    if(selectedOnly&&c.case_id!==getSelectedCase())continue;
    if(now()-(checked.get(c.case_id)??-Infinity)<60000||now()-(attempted.get(c.case_id)??-Infinity)<10000)continue;
    attempted.set(c.case_id,now());
    let ok=false;
    try{
     const auth=await sessions.ensure(c.case_id,mint,{priority:selectedOnly,channel:'voice'});
     if(closed||own!==generation||!items.some(item=>item.case_id===c.case_id))continue;
     const response=await fetchImpl(auth.endpoint+'/voice/ready',{headers:{Authorization:'Bearer '+auth.token},
      cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
     if(response.status===401||response.status===403)sessions.forget(c.case_id,'voice');
     const data=response.ok?await response.json():null;ok=data?.ok===true&&data.available===true;
    }catch{}
    if(closed||own!==generation)return false;
    if(ok)checked.set(c.case_id,now());
    if(items.some(item=>item.case_id===c.case_id))onResult(c.case_id,ok);
   }
   return true;
  })();flight=run;
  void run.finally(()=>{if(flight===run){flight=null;if(selectedOnly&&getSelectedCase()!==selectedAtStart)void update(authorizedCases);}});return run;
 }
 return {update,clear,close(){closed=true;clear();}};
}
