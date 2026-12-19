// A station belongs to the currently authorized case. A title is never a board identifier.
const id = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(value);
const pages = new Set(['patrimonial.html','vertical.html','mixto.html','macrolotes.html','unifamiliar.html','residencial.html']);
// URL registration supplies a bridge, never write authority. Native volume
// editing is negotiated from the current VERTICAL board's schema2 capability.
const nativePages = new Set(['patrimonial.html']);
const observationPages = new Set(['mixto.html','macrolotes.html']);
export function stationIdentity(selection) {
 return {case_id:selection.case_id,name:selection.avatar?.name||selection.name,project:selection.name};
}
export function registeredBoard(source,caseId,boardCaseId=caseId) {
 if(!id(caseId)||!id(boardCaseId)||typeof source!=='string')return null;
 try {
  const u=new URL(source);
  if(u.protocol!=='https:'||u.username||u.password)return null;
  if(u.hostname==='yodesarrollomx.github.io'&&u.pathname.startsWith('/potenciales-yod/')&&pages.has(u.pathname.slice('/potenciales-yod/'.length))){
   // Only exact case bindings support editable snapshots and proposals.
   if(u.searchParams.getAll('open').length!==1||u.searchParams.get('open')!==boardCaseId)return null;
   const page=u.pathname.slice('/potenciales-yod/'.length)==='vertical.html'?'mixto.html':u.pathname.slice('/potenciales-yod/'.length);
   const clean=new URL(u.origin+'/potenciales-yod/'+page);clean.searchParams.set('open',boardCaseId);
   const external=clean.href,bridge=nativePages.has(page)||observationPages.has(page);clean.searchParams.set('embed','1');
   if(bridge){clean.searchParams.set('agent','1');clean.searchParams.set('view',nativePages.has(page)?'cards':'board');}
   return {url:clean.href,external,origin:clean.origin,bridge,readOnly:observationPages.has(page),board_case_id:boardCaseId,surface:'ppp'};
  }
  if(u.hostname==='docs.google.com'&&/^\/spreadsheets\/d\/[A-Za-z0-9_-]+\/(edit|preview)$/.test(u.pathname)){
   const clean=new URL(u.origin+u.pathname);const gid=u.searchParams.get('gid');
   if(gid&&/^\d+$/.test(gid))clean.searchParams.set('gid',gid);
   if(/^#gid=\d+$/.test(u.hash))clean.hash=u.hash;
   return {url:clean.href,external:clean.href,origin:clean.origin,bridge:false,surface:'sheet'};
  }
 }catch{}
 return null;
}
export function resolveBoard(selection,documents=[]) {
 // A descriptor, if supplied, must come from resolveCurrent and match this case.
 const direct=selection.ppp?.case_id===selection.case_id?registeredBoard(selection.ppp.url,selection.case_id,selection.ppp.board_case_id||selection.case_id):null;
 if(direct)return direct;
 const candidates=documents.filter(d=>/\bppp\b|plan de potencial|patrimonial/i.test(d.title+' '+d.role))
  .map(d=>registeredBoard(d.source||d.url,selection.case_id)).filter(Boolean);
 const unique=[...new Map(candidates.map(d=>[d.url,d])).values()];
 const ppp=unique.filter(d=>d.surface==='ppp');
 return ppp.length===1?ppp[0]:ppp.length===0&&unique.length===1?unique[0]:null;
}

const SAFE_SCENARIO_TOKEN = /^[A-Za-z0-9_.:-]{1,40}$/;
export function normalizeScenarioEntry(entry, activeId = null){
 if(!entry||typeof entry!=='object'||Array.isArray(entry)||!id(entry.id))return null;
 const name=typeof entry.name==='string'&&entry.name.trim()?entry.name.slice(0,160):(typeof entry.nombre==='string'&&entry.nombre.trim()?entry.nombre.slice(0,160):entry.id);
 const parentCandidate=entry.parent_scenario_id||entry.parentScenarioId;
 const parent_scenario_id=id(parentCandidate)&&parentCandidate!==entry.id?parentCandidate:undefined;
 const kindRaw=typeof entry.variant_kind==='string'?entry.variant_kind:(typeof entry.variantKind==='string'?entry.variantKind:undefined);
 const variant_kind=kindRaw&&SAFE_SCENARIO_TOKEN.test(kindRaw.trim())?kindRaw.trim():undefined;
 const statusRaw=typeof entry.status==='string'&&SAFE_SCENARIO_TOKEN.test(entry.status.trim())?entry.status.trim():undefined;
 return{
  id:entry.id,
  name,
  ...(typeof entry.base==='boolean'?{base:entry.base}:{}),
  ...(typeof entry.active==='boolean'?{active:entry.active}:(activeId?{active:entry.id===activeId}:{})),
  ...(typeof entry.frozen==='boolean'?{frozen:entry.frozen}:{}),
  ...(typeof entry.read_only==='boolean'?{read_only:entry.read_only}:{}),
  ...(typeof entry.archived==='boolean'?{archived:entry.archived}:{}),
  ...(typeof entry.simulated==='boolean'?{simulated:entry.simulated}:{}),
  ...(parent_scenario_id?{parent_scenario_id}:{}),
  ...(variant_kind?{variant_kind}:{}),
  ...(statusRaw?{status:statusRaw}:{})
 };
}

export function nativeBoardState(value,selection,link){
 if(!selection||!link?.bridge||!value)return null;
 // Map only identities from the exact registered descriptor, after the frame/nonce checks.
 if(value.case_id!==selection.case_id&&value.case_id!==link.board_case_id)return null;
 if(value.version_context&&value.version_context.board_case_id!==link.board_case_id)return null;
 const activeId=value.version_context?.viewed_scenario_id||value.scenario_id||null;
 const normalizedVersions=Array.isArray(value.version_context?.versions)
  ? value.version_context.versions.map(v=>normalizeScenarioEntry(v,activeId)).filter(Boolean)
  : null;
 const normalizedScenarios=Array.isArray(value.scenarios)
  ? value.scenarios.map(v=>normalizeScenarioEntry(v,activeId)).filter(Boolean)
  : null;
 const activeEntry=(normalizedVersions||normalizedScenarios||[]).find(v=>v.id===value.scenario_id)||null;
 const parentId=id(value.parent_scenario_id)&&value.parent_scenario_id!==value.scenario_id
  ? value.parent_scenario_id
  : (activeEntry?.parent_scenario_id||undefined);
 if(selection.ppp?.scenario_id&&value.scenario_id!==selection.ppp.scenario_id&&parentId!==selection.ppp.scenario_id)return null;
 const out={
  ...value,
  case_id:selection.case_id,
  board_case_id:link.board_case_id,
  ...(value.version_context?{version_context:{...value.version_context,...(normalizedVersions?{versions:normalizedVersions}:{})}}:{}),
  ...(normalizedScenarios?{scenarios:normalizedScenarios}:{})
 };
 for(const flag of ['frozen','read_only','archived','base','active','simulated']){
  if(typeof value[flag]==='boolean')out[flag]=value[flag];
  else if(activeEntry&&typeof activeEntry[flag]==='boolean')out[flag]=activeEntry[flag];
 }
 if(parentId)out.parent_scenario_id=parentId;
 const variantKind=typeof value.variant_kind==='string'&&SAFE_SCENARIO_TOKEN.test(value.variant_kind.trim())
  ? value.variant_kind.trim()
  : activeEntry?.variant_kind;
 if(variantKind)out.variant_kind=variantKind;
 return out;
}

const volumeIds=['name','footprint_m2','open_courtyard_m2','residential_levels','units_per_level','units','private_area_per_unit_m2','private_residential_area_m2','built_residential_area_m2','commercial_ground_m2','ground_services_m2','covered_ground_m2','gross_area_m2','basement_area_m2','direct_cost','construction_start_month','construction_duration_months','construction_end_month','sales_start_month','presale_months','delivery_months'];
const volumeDerived=new Set(['units','private_residential_area_m2','built_residential_area_m2','covered_ground_m2','gross_area_m2','direct_cost','construction_end_month']);
const volumeIntegers=new Set(['residential_levels','units','construction_start_month','construction_duration_months','construction_end_month','sales_start_month','presale_months','delivery_months']);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const revision=value=>typeof value==='string'&&value.length>0&&value.length<=256&&!/[\x00-\x1f\x7f]/.test(value);
const text=value=>typeof value==='string'&&value===value.trim()&&value.length>0&&value.length<=80&&!/[\x00-\x1f]/.test(value)&&!/^[-=+@]/.test(value);
export function nativeVolumeCapability(value){
 if(!object(value)||value.schema!==2||value.read!==true||typeof value.write!=='boolean'||!Number.isInteger(value.max_volumes)||value.max_volumes<1||value.max_volumes>16||!Array.isArray(value.fields)||value.fields.length!==21)return null;
 if(!Array.isArray(value.allocation_modes)||value.allocation_modes.length!==2||value.allocation_modes[0]!=='preserve'||value.allocation_modes[1]!=='built_area'||!Array.isArray(value.shared_resources)||value.shared_resources.length>128)return null;
 const resources=[],resourceIds=new Set();
 for(const resource of value.shared_resources){if(!object(resource)||Object.keys(resource).length!==2||!id(resource.id)||resourceIds.has(resource.id)||typeof resource.label!=='string'||resource.label!==resource.label.trim()||!resource.label||resource.label.length>160||/[\x00-\x1f\x7f]/.test(resource.label))return null;resourceIds.add(resource.id);resources.push({id:resource.id,label:resource.label});}
 const byId=new Map();
 for(const f of value.fields){
  if(!object(f)||!volumeIds.includes(f.id)||byId.has(f.id)||f.derived!==volumeDerived.has(f.id)||f.writable===f.derived||typeof f.writable!=='boolean'||f.nullable!==(f.id!=='name')||typeof f.label!=='string'||!f.label.trim()||f.label.length>160)return null;
  const type=f.id==='name'?'text':volumeIntegers.has(f.id)?'integer':'number';
  if(f.type!==type||f.id==='units_per_level'&&f.label!=='Viviendas por planta · promedio')return null;
  const step=f.id==='units_per_level'?0.000001:type==='integer'?1:0.01;
  if(type!=='text'&&(f.step!==step||f.min!==undefined&&!Number.isFinite(f.min)||f.max!==undefined&&!Number.isFinite(f.max)||f.min!==undefined&&f.max!==undefined&&f.min>f.max))return null;
  if(f.writable&&type!=='text'&&(!Number.isFinite(f.min)||!Number.isFinite(f.max)))return null;
  byId.set(f.id,{id:f.id,label:f.label,type,nullable:f.nullable,writable:f.writable,derived:f.derived,...(type!=='text'?{step,...(f.min!==undefined?{min:f.min}:{}),...(f.max!==undefined?{max:f.max}:{})}:{})});
 }
 return{schema:2,read:true,write:value.write,max_volumes:value.max_volumes,allocation_modes:['preserve','built_area'],shared_resources:resources,fields:volumeIds.map(key=>byId.get(key))};
}
export function nativeVolumeCollection(value,capability,{write=false}={}){
 const cap=nativeVolumeCapability(capability);
 if(!cap||!object(value)||Object.keys(value).length!==4||Object.keys(value).some(k=>!['schema','count','shared_allocation_mode','volumes'].includes(k))||value.schema!==2||!cap.allocation_modes.includes(value.shared_allocation_mode)||!Number.isInteger(value.count)||value.count<1||value.count>cap.max_volumes||!Array.isArray(value.volumes)||value.volumes.length<value.count||value.volumes.length>cap.max_volumes)throw Error('invalid_volumes');
 const fields=cap.fields.filter(f=>!write||f.writable),seen=new Set();
 return{schema:2,count:value.count,shared_allocation_mode:value.shared_allocation_mode,volumes:value.volumes.map(row=>{
  if(!object(row)||Object.keys(row).length!==2||!id(row.id)||seen.has(row.id)||!object(row.values)||Object.keys(row.values).length!==fields.length||Object.keys(row.values).some(k=>!fields.some(f=>f.id===k)))throw Error('invalid_volumes');
  seen.add(row.id);const values={};
  for(const f of fields){const v=row.values[f.id];if(f.type==='text'?!text(v):v!==null&&(typeof v!=='number'||!Number.isFinite(v)||f.type==='integer'&&!Number.isInteger(v)||f.writable&&(v<f.min||v>f.max)))throw Error('invalid_volumes');values[f.id]=v;}
  return{id:row.id,values};
 })};
}
const sameCollection=(a,b,cap,write=false)=>{try{return JSON.stringify(nativeVolumeCollection(a,cap,{write}))===JSON.stringify(nativeVolumeCollection(b,cap,{write}));}catch{return false;}};
const drivers=(full,cap)=>{const c=nativeVolumeCollection(full,cap),keys=new Set(cap.fields.filter(f=>f.writable).map(f=>f.id));return{schema:2,count:c.count,shared_allocation_mode:c.shared_allocation_mode,volumes:c.volumes.map(row=>({id:row.id,values:Object.fromEntries(Object.entries(row.values).filter(([key])=>keys.has(key)))}))};};
const plainObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
export function hasLoneSurrogate(str){
 if(typeof str!=='string')return false;
 for(let i=0;i<str.length;i++){
  const code=str.charCodeAt(i);
  if(code>=0xD800&&code<=0xDBFF){
   if(i+1>=str.length)return true;
   const next=str.charCodeAt(i+1);
   if(next<0xDC00||next>0xDFFF)return true;
   i++;
  }else if(code>=0xDC00&&code<=0xDFFF){
   return true;
  }
 }
 return false;
}
const JSON_NUMBER_RE=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
export function parseCanonicalJsonStrict(rawText,{maxDepth=64}={}){
 if(typeof rawText!=='string')throw Error('invalid_json');
 if(hasLoneSurrogate(rawText))throw Error('invalid_json_unicode');
 const len=rawText.length;let i=0;
 const ws=()=>{while(i<len){const c=rawText.charCodeAt(i);if(c===0x20||c===0x09||c===0x0A||c===0x0D)i++;else break;}};
 const parseString=()=>{
  if(rawText.charCodeAt(i)!==0x22)throw Error('invalid_json');
  i++;let out='';
  while(i<len){
   const c=rawText.charCodeAt(i);
   if(c===0x22){i++;if(hasLoneSurrogate(out))throw Error('invalid_json_unicode');return out;}
   if(c<0x20)throw Error('invalid_json');
   if(c===0x5C){
    i++;if(i>=len)throw Error('invalid_json');
    const esc=rawText[i++];
    if(esc==='"'||esc==='\\'||esc==='/')out+=esc;
    else if(esc==='b')out+='\b';
    else if(esc==='f')out+='\f';
    else if(esc==='n')out+='\n';
    else if(esc==='r')out+='\r';
    else if(esc==='t')out+='\t';
    else if(esc==='u'){
     const hex=rawText.slice(i,i+4);if(!/^[0-9a-fA-F]{4}$/.test(hex))throw Error('invalid_json');
     out+=String.fromCharCode(parseInt(hex,16));i+=4;
    }else throw Error('invalid_json');
   }else out+=rawText[i++];
  }
  throw Error('invalid_json');
 };
 const parseNumber=()=>{
  const m=JSON_NUMBER_RE.exec(rawText.slice(i));if(!m)throw Error('invalid_json_number');
  i+=m[0].length;const n=Number(m[0]);if(!Number.isFinite(n))throw Error('invalid_json_number');
  return Object.is(n,-0)?0:n;
 };
 const parseValue=depth=>{
  if(depth>maxDepth)throw Error('invalid_json');
  ws();if(i>=len)throw Error('invalid_json');
  const c=rawText[i];
  if(c==='"')return parseString();
  if(c==='{'){
   i++;ws();const obj={},seen=new Set();
   if(rawText[i]==='}'){i++;return obj;}
   while(true){
    ws();const key=parseString();
    if(seen.has(key))throw Error('duplicate_json_key');
    seen.add(key);ws();if(rawText[i]!==':')throw Error('invalid_json');i++;
    const val=parseValue(depth+1);
    Object.defineProperty(obj,key,{value:val,enumerable:true,writable:true,configurable:true});
    ws();if(rawText[i]==='}'){i++;return obj;}
    if(rawText[i]!==',')throw Error('invalid_json');i++;
   }
  }
  if(c==='['){
   i++;ws();const arr=[];
   if(rawText[i]===']'){i++;return arr;}
   while(true){
    arr.push(parseValue(depth+1));ws();
    if(rawText[i]===']'){i++;return arr;}
    if(rawText[i]!==',')throw Error('invalid_json');i++;
   }
  }
  if(c==='t'&&rawText.startsWith('true',i)){i+=4;return true;}
  if(c==='f'&&rawText.startsWith('false',i)){i+=5;return false;}
  if(c==='n'&&rawText.startsWith('null',i)){i+=4;return null;}
  if(c==='-'||(c>='0'&&c<='9'))return parseNumber();
  throw Error('invalid_json');
 };
 const result=parseValue(0);ws();if(i!==len)throw Error('invalid_json');return result;
}
const utf16Order=(a,b)=>(a<b?-1:a>b?1:0);
export function canonicalJson(value){
 if(value===null)return 'null';
 const t=typeof value;
 if(t==='boolean')return value?'true':'false';
 if(t==='number'){if(!Number.isFinite(value))throw Error('invalid_json_number');return Object.is(value,-0)?'0':JSON.stringify(value);}
 if(t==='string'){if(hasLoneSurrogate(value))throw Error('invalid_json_unicode');return JSON.stringify(value);}
 if(Array.isArray(value))return '['+value.map(item=>item===undefined?'null':canonicalJson(item)).join(',')+']';
 if(plainObject(value)){
  const keys=Object.keys(value).filter(key=>value[key]!==undefined).sort(utf16Order);
  for(const key of keys)if(hasLoneSurrogate(key))throw Error('invalid_json_unicode');
  return '{'+keys.map(key=>JSON.stringify(key)+':'+canonicalJson(value[key])).join(',')+'}';
 }
 throw Error('invalid_json_value');
}
const proposalLogicalCaseId=p=>p?.agent_case_id||p?.case_id||'';
const proposalBoardCaseId=p=>p?.board_case_id||p?.case_id||'';
const proposalAction=p=>p?.kind==='native_volumes'?'ppp_apply_native_volumes':'ppp_apply_adjustment';
const proposalBaseVersion=p=>p?.base_version||p?.base_revision||p?.revision||'';
export function proposalCanonicalPayload(p){
 if(!p||typeof p!=='object')throw Error('invalid_proposal');
 if(p.kind==='native_volumes'){
  return{
   action:'ppp_apply_native_volumes',
   base_version:proposalBaseVersion(p),
   board_case_id:p.board_case_id,
   case_id:proposalLogicalCaseId(p),
   kind:'native_volumes',
   motivo:p.motivo??'',
   scenario_id:p.scenario_id,
   before_volumes:p.before_volumes,
   volumes:p.volumes
  };
 }
 return{
  action:'ppp_apply_adjustment',
  base_version:proposalBaseVersion(p),
  board_case_id:proposalBoardCaseId(p),
  case_id:proposalLogicalCaseId(p),
  kind:'board_adjustment',
  motivo:p.motivo??'',
  scenario_id:p.scenario_id,
  cambios:(Array.isArray(p.cambios)?p.cambios:[]).map(c=>({campo:c.campo,antes:c.antes,valor:c.valor}))
 };
}
export async function computeProposalPayloadHash(proposal){
 const encoded=new TextEncoder().encode(canonicalJson(proposalCanonicalPayload(proposal)));
 const digest=await globalThis.crypto.subtle.digest('SHA-256',encoded);
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
const HUMAN_RECEIPT_VERSION=2;
const HUMAN_CHANNEL='webauthn_l2';
const HUMAN_APPROVAL_KEYS=['version','receipt_id','case_id','board_case_id','scenario_id','proposal_id','action','base_version','payload_hash','channel','credential_id','challenge_id','sign_count','issued_at','expires_at','consumed_at','nonce','signature'];
const HUMAN_RECEIPT_KEYS=['version','receipt_id','case_id','board_case_id','scenario_id','actor','proposal_id','action','base_version','payload_hash','channel','credential_id','challenge_id','sign_count','issued_at','expires_at','nonce','signature'];
const exactKeys=(value,keys)=>plainObject(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const hex=(value,len)=>typeof value==='string'&&value.length===len&&/^[a-f0-9]+$/.test(value);
const b64url=value=>typeof value==='string'&&value.length>0&&value.length<=512&&/^[A-Za-z0-9_-]+$/.test(value);
const isoTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
export function isValidHumanReceipt(receipt,proposal,expectedHash,{now=Date.now()}={}){
 if(!exactKeys(receipt,HUMAN_RECEIPT_KEYS)||receipt.version!==HUMAN_RECEIPT_VERSION||receipt.channel!==HUMAN_CHANNEL)return false;
 if(!/^hclick-[a-f0-9-]{36}$/.test(receipt.receipt_id)||receipt.case_id!==proposalLogicalCaseId(proposal)||receipt.board_case_id!==proposalBoardCaseId(proposal)||receipt.scenario_id!==proposal?.scenario_id||typeof receipt.actor!=='string'||!receipt.actor||receipt.proposal_id!==proposal?.request_id)return false;
 if(receipt.action!==proposalAction(proposal)||receipt.base_version!==proposalBaseVersion(proposal))return false;
 if(!b64url(receipt.credential_id)||!/^hchal-[a-f0-9-]{36}$/.test(receipt.challenge_id)||!Number.isInteger(receipt.sign_count)||receipt.sign_count<1)return false;
 if(!hex(receipt.payload_hash,64)||(expectedHash&&receipt.payload_hash!==expectedHash)||!hex(receipt.nonce,32)||!hex(receipt.signature,64))return false;
 if(!isoTime(receipt.issued_at)||!isoTime(receipt.expires_at))return false;
 const issued=Date.parse(receipt.issued_at),expires=Date.parse(receipt.expires_at);
 return expires-issued===120000&&issued<=now+5000&&expires>now;
}
export function isValidHumanApproval(approval,proposal,expectedHash=proposal?.payload_hash,{now=Date.now(),checkExpiry=false}={}){
 if(!exactKeys(approval,HUMAN_APPROVAL_KEYS)||approval.version!==HUMAN_RECEIPT_VERSION||approval.channel!==HUMAN_CHANNEL)return false;
 if(!/^hclick-[a-f0-9-]{36}$/.test(approval.receipt_id)||approval.case_id!==proposalLogicalCaseId(proposal)||approval.board_case_id!==proposalBoardCaseId(proposal)||approval.scenario_id!==proposal?.scenario_id||approval.proposal_id!==proposal?.request_id)return false;
 if(approval.action!==proposalAction(proposal)||approval.base_version!==proposalBaseVersion(proposal))return false;
 if(!b64url(approval.credential_id)||!/^hchal-[a-f0-9-]{36}$/.test(approval.challenge_id)||!Number.isInteger(approval.sign_count)||approval.sign_count<1)return false;
 if(!hex(approval.payload_hash,64)||(expectedHash&&approval.payload_hash!==expectedHash)||!hex(approval.nonce,32)||!hex(approval.signature,64))return false;
 if(!isoTime(approval.issued_at)||!isoTime(approval.expires_at)||!isoTime(approval.consumed_at))return false;
 const issued=Date.parse(approval.issued_at),expires=Date.parse(approval.expires_at),consumed=Date.parse(approval.consumed_at);
 if(expires-issued!==120000||consumed<issued-5000||consumed>=expires)return false;
 if(checkExpiry&&now>=expires)return false;
 return true;
}
export function nativeVolumeProposal(board,proposal,link,{now=Date.now(),confirm=true}={}){
 if(!board?.confirmed||board.pending)throw Error('board_pending');
 const cap=nativeVolumeCapability(board.capabilities?.volumes);
 if(!cap?.write||board.metadata?.model_type!=='vertical')throw Error('unsupported');
 if(proposal?.kind!=='native_volumes'||!id(proposal.request_id)||proposal.case_id!==board.case_id||proposal.board_case_id!==link?.board_case_id||proposal.scenario_id!==board.scenario_id||proposal.revision!==board.revision||proposal.base_revision&&proposal.base_revision!==proposal.revision)throw Error('stale');
 const before=nativeVolumeCollection(proposal.before_volumes,cap),volumes=nativeVolumeCollection(proposal.volumes,cap,{write:true});
 if(!sameCollection(before,board.volumes,cap))throw Error('stale');
 if(confirm){
  const requested=Date.parse(proposal.apply_requested_at),expires=Date.parse(proposal.apply_expires_at);
  if(proposal.user_confirmed!==true||!Number.isFinite(requested)||!Number.isFinite(expires))throw Error('confirmation_required');
  if(!isValidHumanApproval(proposal.human_approval,proposal,proposal.payload_hash))throw Error('human_click_required');
  if(requested>now+5000||expires<=now||expires<=requested||expires-requested>120000)throw Error('confirmation_expired');
 }
 return{...proposal,before_volumes:before,volumes};
}
// Receipt lookup is a separate read-only route. It never reuses write eligibility.
export function nativeVolumeReconciliation(board,proposal,link){
 const cap=nativeVolumeCapability(board?.capabilities?.volumes);
 if(!cap?.read||board.metadata?.model_type!=='vertical')throw Error('unsupported');
 if(proposal?.kind!=='native_volumes'||!id(proposal.request_id)||proposal.case_id!==board.case_id||proposal.board_case_id!==link?.board_case_id||proposal.scenario_id!==board.scenario_id||board.version_context?.viewed_scenario_id&&board.version_context.viewed_scenario_id!==proposal.scenario_id||!revision(proposal.revision)||proposal.base_revision&&proposal.base_revision!==proposal.revision)throw Error('stale');
 if(proposal.user_confirmed!==true||!Number.isFinite(Date.parse(proposal.apply_requested_at)))throw Error('confirmation_required');
 if(!isValidHumanApproval(proposal.human_approval,proposal,proposal.payload_hash))throw Error('human_click_required');
 return{...proposal,before_volumes:nativeVolumeCollection(proposal.before_volumes,cap),volumes:nativeVolumeCollection(proposal.volumes,cap,{write:true}),reconcile_only:true};
}
export function proposalDiscardPayload(proposal){
 if(!id(proposal?.request_id))throw Error('invalid_proposal');
 if(proposal.kind!=='native_volumes')return{request_id:proposal.request_id,status:'discarded'};
 if(proposal.apply_requested_at)throw Error('confirmation_pending');
 if(!id(proposal.case_id)||!id(proposal.scenario_id)||!revision(proposal.revision)||proposal.base_revision&&proposal.base_revision!==proposal.revision)throw Error('invalid_proposal');
 return{request_id:proposal.request_id,status:'discarded',case_id:proposal.case_id,scenario_id:proposal.scenario_id,base_revision:proposal.revision};
}
const prewriteErrors=new Set(['revision_conflict','active_driver_missing','protected_native_driver','native_formula_missing','native_formula_manifest_changed','native_geometry_conflict','native_horizon_conflict','shared_allocation_requires_reconciliation','volume_identity_conflict']);
export function nativeVolumeRejection(value,proposal,caseId,link){
 const proof=value?.prewrite_rejection,keys=['request_id','caso_id','escenario_id','base_revision','actor','payload_hash','stage','write_attempted','error','rejected_at'];
 if(value?.ok!==false||value.status!=='rejected'||proposal?.kind!=='native_volumes'||!id(proposal.request_id)||proposal.case_id!==caseId||proposal.board_case_id!==link?.board_case_id||value.request_id!==proposal.request_id||value.case_id!==caseId||value.board_case_id!==proposal.board_case_id||value.scenario_id!==proposal.scenario_id||value.base_revision!==proposal.revision||!object(proof)||Object.keys(proof).length!==keys.length||Object.keys(proof).some(k=>!keys.includes(k))||proof.request_id!==proposal.request_id||proof.caso_id!==proposal.board_case_id||proof.escenario_id!==proposal.scenario_id||proof.base_revision!==proposal.revision||typeof proof.actor!=='string'||!proof.actor.trim()||proof.actor.length>320||/[\x00-\x1f\x7f]/.test(proof.actor)||!/^[a-f0-9]{64}$/.test(proof.payload_hash)||proof.stage!=='prewrite'||proof.write_attempted!==false||!prewriteErrors.has(proof.error)||!Number.isFinite(Date.parse(proof.rejected_at)))throw Error('rejection_response_mismatch');
 return{kind:'native_volumes',status:'rejected',request_id:value.request_id,case_id:caseId,board_case_id:proposal.board_case_id,scenario_id:proposal.scenario_id,base_revision:proposal.revision,revision:null,prewrite_rejection:Object.fromEntries(keys.map(key=>[key,proof[key]]))};
}
export function nativeVolumeReceipt(value,proposal,board,link){
 const cap=nativeVolumeCapability(board?.capabilities?.volumes),superseded=value?.status==='confirmed_superseded';
 if(!cap||proposal?.kind!=='native_volumes'||!id(value?.request_id)||value.ok!==true||value.status!==undefined&&!['confirmed','applied','confirmed_superseded'].includes(value.status)||value.request_id!==proposal.request_id||value.case_id!==proposal.case_id||value.scenario_id!==proposal.scenario_id||value.board_case_id!==undefined&&value.board_case_id!==proposal.board_case_id||value.base_revision!==proposal.revision||!revision(value.revision)||typeof value.calculated!=='boolean'||proposal.board_case_id!==link?.board_case_id||board.case_id!==proposal.case_id||board.scenario_id!==proposal.scenario_id||board.confirmed!==true||board.pending)throw Error('receipt_response_mismatch');
 const collection=nativeVolumeCollection(value.native_collection,cap);
 if(!sameCollection(drivers(collection,cap),proposal.volumes,cap,true))throw Error('receipt_response_mismatch');
 let current;
 if(superseded){
  if(!revision(value.current_revision)||value.current_revision!==board.revision||value.current_revision===value.revision)throw Error('receipt_response_mismatch');
  current=nativeVolumeCollection(value.current_collection,cap);
  if(!sameCollection(current,board.volumes,cap))throw Error('receipt_response_mismatch');
 }else if(board.revision!==value.revision||!sameCollection(collection,board.volumes,cap))throw Error('receipt_response_mismatch');
 return{kind:'native_volumes',request_id:value.request_id,case_id:value.case_id,board_case_id:proposal.board_case_id,scenario_id:value.scenario_id,base_revision:value.base_revision,revision:value.revision,native_collection:collection,calculated:value.calculated,...(superseded?{status:'confirmed_superseded',current_revision:value.current_revision,current_collection:current}:{})};
}
