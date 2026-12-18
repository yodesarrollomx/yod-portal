const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const id = 'x'.repeat(22);
const base = {id,title:'Ejemplo',status:'running',credits:0,started_at:100};
const task = {...base,url:'https://manus.im/app/' + id,activity:[{at:101,text:'Consulta pública'}],answer:''};
const view = {ok:true,case_id:'a',tasks:[base],task};
const status = {action:'status'};
const start = {action:'start',request_id:randomUUID(),prompt:'Consultar una página pública'};
const stop = {action:'stop',task_id:id};
const endpoint = 'https://yod-cloud-room.onrender.com';
const grant = {ok:true,case_id:'a',endpoint,token:'s'.repeat(32)+'.'+'a'.repeat(64),expires_at:65000};
async function fixture(overrides = {}) {
  const {createManusClient} = await import('../despacho3d/manus-client.mjs');
  const calls=[], mints=[];
  const client = createManusClient({
    now:()=>100,
    mint:async ({case_id})=>{mints.push(case_id);return {...grant,case_id};},
    fetchImpl:async (url,options)=>{calls.push({url,...options});return Response.json(view);},
    ...overrides
  });
  return {...client,calls,mints};
}

test('only the selected command is posted, with a scoped credential and no cookies',async()=>{
  const {request,forget,calls,mints}=await fixture();
  const result=await request('a',{...status,hidden:'omitted'});
  assert.equal(result.task.url,task.url);
  assert.equal(result.task.credits,0);
  await request('a',{...start,context:'omitted'});
  await request('a',stop);
  assert.deepEqual(calls.map(x=>JSON.parse(x.body)),[status,start,stop]);
  for(const call of calls){
    assert.equal(call.url,endpoint+'/fast/manus');
    assert.equal(call.method,'POST');
    assert.equal(call.credentials,'omit');
    assert.equal(call.redirect,'error');
    assert.equal(call.cache,'no-store');
    assert.equal(call.headers.Authorization,'Bearer '+grant.token);
  }
  assert.deepEqual(mints,['a']);
  forget();await request('a',status);
  assert.deepEqual(mints,['a','a']);
});

test('malformed commands and unauthorized targets never reach the network',async()=>{
  const {request,mints}=await fixture();
  for(const body of [{action:'send'},{...stop,task_id:'other'},{...start,prompt:'short'},
    {...start,prompt:'x'.repeat(1501)},{...start,request_id:'same'}]){
    await assert.rejects(request('a',body),{code:'invalid_request'});
  }
  assert.equal(mints.length,0);
  for(const change of [{endpoint:'https://other.onrender.com'},{case_id:'b'},{expires_at:10},{token:'invalid'}]){
    const client=await fixture({mint:async()=>({...grant,...change})});
    await assert.rejects(client.request('a',start));
    assert.equal(client.calls.length,0);
  }
});

test('private URLs, task identity, payment and activity data must match the response contract',async()=>{
  for(const change of [{case_id:'b'},{task:{...task,url:task.url+'?x=1'}},{task:{...task,url:'https://other.test'}},
    {task:{...task,id:'y'.repeat(22),url:null}},{task:{...task,credits:-1}},{task:{...task,activity:[{text:123}]}}]){
    const {request}=await fixture({fetchImpl:async()=>Response.json({...view,...change})});
    await assert.rejects(request('a',{...status,task_id:id}),{code:'unavailable'});
  }
  const row={...base,status:'uncertain',credits:null,id:null};
  const {request}=await fixture({fetchImpl:async()=>Response.json({...view,tasks:[row],task:{...task,...row,url:null}})});
  assert.equal((await request('a',status)).task.credits,null);
});

test('credentials and replies cannot cross cases, panel closure, cancellation or expiry',async()=>{
  let release;
  const pending=new Promise(done=>{ release=done; });
  const a=await fixture({mint:()=>pending});
  const first=a.request('a',start);
  a.forget(); release(grant);
  await assert.rejects(first,{code:'cancelled'});
  assert.equal(a.calls.length,0);
  const controller=new AbortController();
  const b=await fixture({fetchImpl:async()=>{controller.abort();return Response.json(view);}});
  await assert.rejects(b.request('a',status,controller.signal),{code:'cancelled'});
  let time=101;
  const c=await fixture({now:()=>time,fetchImpl:async()=>{time=grant.expires_at;return Response.json(view);}});
  await assert.rejects(c.request('a',status),{code:'expired'});
  const d=await fixture();
  await d.request('a',status);
  await assert.rejects(d.request('b',status),{code:'unavailable'});
  assert.deepEqual(d.mints,['a','b']);
});

test('ambiguous writes and known rejections are never retried and errors omit provider content',async()=>{
  for(const [respond,code] of [
    [()=>{throw Error('hidden detail');},'unconfirmed'],
    [()=>new Response('hidden detail',{status:502}),'unconfirmed'],
    [()=>Response.json({...view,case_id:'other'}),'unconfirmed'],
    [()=>Response.json({ok:false,error:'daily_limit'},{status:429}),'daily_limit'],
    [()=>Response.json({ok:false,error:'unknown'},{status:401}),'unauthorized']
  ]){
    let calls=0;
    const {request}=await fixture({fetchImpl:async()=>{calls++;return respond();}});
    await assert.rejects(request('a',start),{code,message:code});
    assert.equal(calls,1);
  }
});

test('request timeout is bounded by the credential and applies to REST only',async t=>{
  const timeouts=[];
  t.mock.method(AbortSignal,'timeout',ms=>{timeouts.push(ms);return new AbortController().signal;});
  const {request}=await fixture({mint:async()=>({...grant,expires_at:100000})});
  await request('a',start);await request('a',status);await request('a',stop);
  const short=await fixture({mint:async()=>({...grant,expires_at:2500})});
  await short.request('a',start);
  assert.deepEqual(timeouts,[65000,30000,30000,2400]);
});
