const test=require('node:test');
const assert=require('node:assert/strict');

class Node {
 constructor(tag){this.tag=tag;this.children=[];this.value='';this.textContent='';this.dataset={};this.listeners={};this.classList={toggle(){},remove(){}};}
 setAttribute(k,v){this[k]=v;}
 removeAttribute(k){delete this[k];}
 append(n){this.children.push(n);}
 insertBefore(n){this.children.unshift(n);}
 replaceChildren(){this.children=[];}
 get childElementCount(){return this.children.length;}
 addEventListener(k,v){this.listeners[k]=v;}
 removeEventListener(k){delete this.listeners[k];}
 focus(){}
 remove(){}
}
const next=()=>new Promise(ok=>setImmediate(ok));
const id='A'.repeat(22);
const state=(status='stopped')=>{
 const task={id,title:'Página pública',started_at:100,status,credits:4,answer:'resultado <script>',url:'https://manus.im/app/'+id,activity:[{at:102,text:'Lectura'}]};
 return {ok:true,case_id:'demo',task,tasks:[task]};
};
async function mount(read,options={}){
 const {mountManus}=await import('../despacho3d/manus-panel.mjs');
 const doc=new Node(),sidebar=new Node('aside'),elements=[],calls=[],jobs=new Map();let idx=0,lease;
 doc.createElement=t=>{const n=new Node(t);elements.push(n);return n;};
 const selected={case_id:'demo',avatar:{name:'Gastón'},can_enqueue:true};
 lease=selected;
 const ui=mountManus({doc,sidebar,anchor:null,selection:()=>selected,current:()=>lease,...options,
  client:{request:(caseId,body,signal)=>{calls.push({caseId,body,signal});return read(body);},forget(){}},
  delay:(fn,ms)=>{assert.equal(ms,15000);jobs.set(++idx,fn);return idx;},cancel:id=>jobs.delete(id)});
 const one=value=>elements.find(n=>[n.className,n.textContent,n.tag].includes(value));
 const details=one('details');
 return {one,calls,ui,doc,details,jobs,setCurrent:v=>{lease=v;ui.sync();},toggle:async open=>{details.open=open;details.listeners.toggle();await next();}};
}
test('only the active authorized classic case, explicit opening and no project text',async()=>{
 const {enabledCase}=await import('../despacho3d/manus-panel.mjs');
 const a={case_id:'a',avatar:{name:'Gastón'},can_enqueue:true};
 for(const bad of [null,{...a,can_enqueue:false},{...a,case_id:'b'},{...a,record_only:true},{...a,avatar:{name:'Otro'}}]){
  assert.equal(enabledCase(a,bad),null);assert.equal(enabledCase(bad,a),null);
 }
 const f=await mount(()=>state());assert.equal(f.calls.length,0);
 await f.toggle(true);assert.deepEqual(f.calls[0].body,{action:'status'});
 assert.equal(f.one('manus-answer').textContent,'resultado <script>');
 assert.equal(f.one('manus-credits').textContent,'4 créditos');
 assert.equal(f.one('textarea').value,'');
 assert.equal(f.one('a').rel,'noopener noreferrer');
 assert.equal(f.jobs.size,0);
 f.setCurrent(null);assert.equal(f.details.hidden,true);
 assert.equal(f.one('manus-answer').textContent,'');assert.equal(f.one('a').href,undefined);
});
test('the monitor keeps the four latest actions ordered by time',async()=>{
 const result=state('running');
 result.task.activity=[1,2,4,3,6,5].map(at=>({at,text:'Paso '+at}));
 const f=await mount(()=>result);
 await f.toggle(true);
 assert.deepEqual(f.one('manus-feed').children.map(row=>row.children[1].textContent),['Paso 6','Paso 5','Paso 4','Paso 3']);
});
test('confirm exactly one start, schedule reads, confirm stop separately',async()=>{
 const f=await mount(b=>state(b.action==='start'?'running':'stopped'));
 await f.toggle(true);const draft=f.one('textarea');draft.value='Lee el encabezado público';draft.oninput();
 f.one('Revisar encargo').onclick();assert.equal(f.calls.length,1);
 const send=f.one('Confirmar y enviar');send.onclick();send.onclick();await next();
 assert.equal(f.calls.length,2);assert.equal(f.calls[1].body.prompt,'Lee el encabezado público');assert.match(f.calls[1].body.request_id,/^[0-9a-f-]{36}$/);
 assert.equal(f.jobs.size,1);assert.equal(f.one('manus-compose').hidden,true);
 f.doc.hidden=true;f.doc.listeners.visibilitychange();assert.equal(f.jobs.size,0);
 f.doc.hidden=false;f.one('Detener').onclick();assert.equal(f.calls.length,2);
 const end=f.one('Confirmar detención');end.onclick();end.onclick();await next();
 assert.equal(f.calls.length,3);assert.deepEqual(f.calls[2].body,{action:'stop',task_id:id});assert.equal(f.jobs.size,0);
});
test('closing discards drafts and ignores a delayed private response',async()=>{
 let resolve;const f=await mount(()=>new Promise(ok=>{resolve=ok}));
 await f.toggle(true);await f.toggle(false);assert.equal(f.calls[0].signal.aborted,true);
 resolve(state('running'));await next();assert.equal(f.one('manus-answer').textContent,'');assert.equal(f.jobs.size,0);
});
test('an ambiguous start must be reconciled without re-sending',async()=>{
 const f=await mount(b=>{if(b.action==='start')throw Object.assign(Error(),{code:'unconfirmed'});return state();});
 await f.toggle(true);const draft=f.one('textarea');draft.value='Visita una portada pública';draft.oninput();
 f.one('Revisar encargo').onclick();f.one('Confirmar y enviar').onclick();await next();
 assert.equal(f.one('manus-compose').hidden,true);assert.equal(f.one('textarea').value,'');assert.match(f.one('manus-note').textContent,/No repitas/);
 f.one('Actualizar').onclick();await next();assert.deepEqual(f.calls.map(c=>c.body.action),['status','start','status']);
});

async function viewerFixture(){
 const user={case_id:'demo',avatar:{name:'Gastón'},can_enqueue:true};
 let time=1000,station=user,owner=user,latest={phase:'standby',selection:user,checked_at:time};
 const catalog=new Set(),residents=new Set(),opens=[];
 const subscribe=(set,first)=>fn=>{set.add(fn);fn(first);return ()=>set.delete(fn);};
 const api={snapshot:()=>latest,getSelection:()=>owner,
  subscribe:subscribe(residents,latest),subscribeCatalog:subscribe(catalog,{phase:'current',checked_at:time,cases:[user]})};
 const f=await mount(()=>state(),{resident:()=>api,selection:()=>station,current:api.getSelection,now:()=>time,
  reopen:id=>{opens.push(id);station=owner;return true;}});
 const visible=value=>{f.doc.hidden=!value;f.doc.listeners.visibilitychange();};
 function notify(phase,person,checked_at){
  latest={phase,selection:person,checked_at};owner=person;if(!person)station=null;
  f.ui.sync();for(const fn of residents)fn(latest);
 }
 await f.toggle(true);
 const draft=f.one('textarea');draft.value='Revisa el sitio público';draft.oninput();
 f.one('Revisar encargo').onclick();
 return {...f,opens,user,visible,click:()=>f.one('a').onclick(),advance:n=>{time+=n;},
  expire(){time+=120001;notify('reconnecting',null,1000);},
  resident:(person=user,phase='standby')=>notify(phase,person,time),
  catalog:(rows=[user],phase='current')=>{for(const fn of catalog)fn({phase,cases:rows,checked_at:time});},
  observerCount:()=>catalog.size+residents.size};
}
for(const first of ['resident','catalog']){
 test('return from the private viewer needs fresh access in either order, first '+first,async()=>{
  const f=await viewerFixture();
  f.click();f.visible(false);f.expire();assert.equal(f.details.hidden,true);
  assert.equal(f.one('textarea').value,'');assert.equal(f.one('manus-exact').textContent,'');
  assert.equal(f.one('manus-answer').textContent,'');assert.equal(f.one('a').href,undefined);
  f.visible(true);f[first]();await next();assert.deepEqual(f.opens,[]);
  f[first==='resident'?'catalog':'resident']();f.resident();await next();
  assert.deepEqual(f.opens,['demo']);assert.equal(f.observerCount(),0);
  assert.equal(f.details.open,true);assert.equal(f.details.hidden,false);
  // Native details dispatches toggle after a programmatic open.
  f.details.listeners.toggle();await next();
  assert.deepEqual(f.calls.map(c=>c.body),[{action:'status'},{action:'status'}]);
  assert.equal(f.one('manus-confirm').hidden,true);
 });
}
test('ordinary tab changes, revoked access, close and stale callbacks cannot reopen the panel',async()=>{
 for(const reason of ['no click','short visit','late hide','close','dispose','manual','denied','other','read-only','missing','timeout']){
  const f=await viewerFixture();
  if(reason!=='no click')f.click();
  if(reason==='late hide')f.advance(6000);
  f.visible(false);
  if(reason==='short visit'){f.visible(true);f.visible(false);}
  f.expire();
  if(reason==='close')f.ui.sync(false);
  if(reason==='manual')f.ui.cancelReturn();
  if(reason==='dispose'){f.ui.dispose();assert.equal(f.observerCount(),0);continue;}
  if(reason==='denied')f.resident(null,'unauthorized');
  if(reason==='other')f.resident({...f.user,case_id:'other'});
  if(reason==='read-only')f.resident({...f.user,can_enqueue:false});
  if(reason==='missing')f.catalog([]);
  f.visible(true);if(reason==='timeout')f.advance(66000);
  f.resident();f.catalog();await next();
  assert.deepEqual(f.opens,[],reason);assert.equal(f.calls.length,1,reason);assert.equal(f.observerCount(),0,reason);
 }
});
