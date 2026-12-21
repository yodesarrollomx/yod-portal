import {FastLaneError, validateFastSession} from './fast-lane.mjs?v=m1705';

const errors = new Set(['unauthorized','invalid_request','busy','unavailable','rate_limited',
  'insufficient_credits','private_data','unconfirmed','daily_limit','not_found','expired']);
const statuses = new Set(['running','waiting','stopped','error','deleted','uncertain']);
const taskId = id => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id);
const count = n => Number.isSafeInteger(n) && n >= 0;
const time = n => count(n) && n <= 8640000000000000;
const fail = code => { throw new FastLaneError(code); };

function payload(input) {
  const {action,task_id,request_id,prompt} = input || {};
  if (action === 'status' && task_id === undefined) return {action};
  if ((action === 'status' || action === 'stop') && taskId(task_id)) return {action,task_id};
  if (action === 'start' && typeof request_id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request_id) &&
      typeof prompt === 'string' && prompt.trim().length >= 10 && prompt.length <= 1500) {
    return {action,request_id,prompt:prompt.trim()};
  }
  fail('invalid_request');
}

function summary(row) {
  const {id,title,status,credits,started_at} = row || {};
  if (!statuses.has(status) || typeof title !== 'string' || !time(started_at) ||
      (status === 'uncertain' ? id !== null || credits !== null : !taskId(id)) ||
      !(credits === null || count(credits))) fail('unavailable');
  return {id,title,status,credits,started_at};
}

function checked(data, caseId, body) {
  if (data?.ok !== true || data.case_id !== caseId || !Array.isArray(data.tasks)) fail('unavailable');
  const tasks = data.tasks.map(summary);
  const result = {ok:true,case_id:caseId,tasks,task:null};
  if (data.task === null && !tasks.length && body.action === 'status' && !body.task_id) return result;
  const task = summary(data.task);
  const {url,activity,answer,stopped_by_user} = data.task;
  if ((body.task_id && body.task_id !== task.id) ||
      (url !== null && (!taskId(task.id) || url !== 'https://manus.im/app/' + task.id)) ||
      !Array.isArray(activity) || typeof answer !== 'string' ||
      (stopped_by_user !== undefined && typeof stopped_by_user !== 'boolean')) fail('unavailable');
  task.activity = activity.map(item => {
    if (!time(item?.at) || typeof item.text !== 'string') fail('unavailable');
    return {at:item.at,text:item.text};
  });
  result.task = {...task,url,answer,stopped_by_user:stopped_by_user === true};
  return result;
}

// One short-lived case lease per panel. Neither a token nor a task is saved in the browser.
export function createManusClient({mint, fetchImpl = (...args) => globalThis.fetch(...args), now = Date.now} = {}) {
  if (typeof mint !== 'function') throw new TypeError('mint is required');
  let lease;
  function forget() {
    const previous = lease;
    lease = null;
    previous?.controller.abort();
  }
  async function request(caseId, input, signal) {
    const body = payload(input);
    if (typeof caseId !== 'string' || !caseId.trim()) fail('invalid_request');
    if (signal?.aborted) fail('cancelled');
    if (lease?.caseId !== caseId || lease.session?.expires_at <= now()) {
      forget();
      lease = {caseId,controller:new AbortController()};
    }
    const current = lease;
    const revoked = () => signal?.aborted || current !== lease;
    if (!current.session) {
      current.minting ??= Promise.resolve().then(() => mint({case_id:caseId,channel:'human_ui'})).then(raw => {
        if (raw?.ok === false && ['unauthorized','session_changed','expired'].includes(raw.error)) fail('unauthorized');
        const session = validateFastSession(raw,caseId,now(),'human_ui');
        if (session.endpoint !== 'https://yod-cloud-room.onrender.com') fail('unauthorized');
        current.session = session;
      }).finally(() => { current.minting = null; });
      try { await current.minting; }
      catch (error) {
        if (revoked()) fail('cancelled');
        fail(error?.code === 'unauthorized' ? 'unauthorized' : 'unavailable');
      }
    }
    if (revoked()) fail('cancelled');
    const {endpoint,token,expires_at} = current.session;
    const remaining = expires_at - now();
    if (remaining <= 0) fail('expired');
    const deadline = AbortSignal.timeout(Math.min(body.action === 'start' ? 65000 : 30000,remaining));
    const combined = AbortSignal.any([current.controller.signal,deadline,...(signal ? [signal] : [])]);
    const uncertain = body.action === 'status' ? 'unavailable' : 'unconfirmed';
    let response, data;
    // Never replay a potentially billable request, even after credential rotation.
    try {
      response = await fetchImpl(endpoint + '/fast/manus', {
        method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:combined,
        headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json'},body:JSON.stringify(body)
      });
      data = await response.json().catch(() => null);
    } catch {
      fail(revoked() && body.action === 'status' ? 'cancelled' : uncertain);
    }
    if (revoked()) fail(body.action === 'status' ? 'cancelled' : uncertain);
    if (expires_at <= now()) fail(body.action === 'status' ? 'expired' : uncertain);
    if (combined.aborted) fail(uncertain);
    if (response.status === 401 || response.status === 403 || ['unauthorized','expired'].includes(data?.error)) {
      forget();
      fail(data?.error === 'expired' ? 'expired' : 'unauthorized');
    }
    if (!response.ok || data?.ok !== true) {
      if (data?.ok === false && errors.has(data.error) && data.error !== 'unavailable') fail(data.error);
      fail(uncertain);
    }
    try { return checked(data,caseId,body); } catch { fail(uncertain); }
  }
  return {request,forget};
}
