import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = rel => readFileSync(join(ROOT, rel), 'utf8');

test('Ola J [ORD-07]: load-plan select() ignora null epoch o mismo caseId', async () => {
  const {createPortalLoadPlan} = await import('../os/load-plan.mjs');
  let fetched = 0;
  const plan = createPortalLoadPlan({
    transport: {list: async () => ({ok: true, cases: []}), select: async () => { fetched += 1; return {ok: true}; }},
    onUpdate: () => {},
  });
  await plan.select('case-a');
  assert.equal(fetched, 0, 'Con epoch=null no debe disparar select innecesario');
});

test('Ola J [NAV-05]: tab-continuity changed() solo emite dirty sin auto-despertarse', async () => {
  const {createTabContinuity} = await import('../os/tab-continuity.mjs');
  const sent = [];
  let wakes = 0;
  const timers = new Map();
  let seq = 0;
  const tc = createTabContinuity({
    id: 'tab-1',
    channel: {onmessage: null, postMessage: m => sent.push(m), close() {}},
    schedule: (f, ms) => { const id = ++seq; timers.set(id, {f, ms}); return id; },
    cancel: id => timers.delete(id),
    onWake: () => { wakes += 1; },
  });
  sent.length = 0;
  tc.changed();
  assert.deepEqual(sent.map(m => m.type), ['dirty']);
  assert.equal(timers.size, 1, 'Solo debe existir el timer de heartbeat, no uno de wake propio');
  assert.equal(wakes, 0);
  tc.close();
});

test('Ola J [CW-18 + CW-16]: copy de reconexión en voz y metadatos en model-selector sin romper defaults', async () => {
  const {voiceView} = await import('../despacho3d/voice-view.mjs');
  const vv = voiceView({phase: 'reconnecting', mode: 'project', context_phase: 'ready', tools_enabled: true});
  assert.match(vv.context, /Reconectando voz y expediente/);
  assert.match(vv.context, /se reanudarán al reconectar/);

  const msSrc = read('despacho3d/model-selector.mjs');
  assert.match(msSrc, /policy_loaded/);
  assert.match(msSrc, /explicit_override/);
  assert.match(msSrc, /openai:gpt-live-1\.2/);
  assert.match(msSrc, /openai:gpt-6\.1-terra/);
});

test('Ola J [ORD-10 + NAV-09 + CW-27 + CW-28 + CW-09]: invariantes en goals, agent-workspace-core, office-shell y agents-modal', async () => {
  const {shouldPollGoals} = await import('../despacho3d/goals.mjs');
  for (const st of ['stopped', 'ready_for_review', 'awaiting_data', 'completed']) {
    assert.equal(shouldPollGoals({pending: null, model: {goals: [{status: st}]}}), false);
  }
  assert.equal(shouldPollGoals({pending: null, model: {goals: []}}), false);

  const goalsSrc = read('despacho3d/goals.mjs');
  assert.match(goalsSrc, /observed\.sequence>goal\.sequence/);

  const wsSrc = read('despacho3d/agent-workspace-core.mjs');
  assert.match(wsSrc, /goalDraftsByCase/);
  assert.match(wsSrc, /wakeGoals/);
  assert.match(wsSrc, /Date\.now\(\)-lastTaskRead>=60000/);
  assert.doesNotMatch(wsSrc, /\b(localStorage|sessionStorage|innerHTML|getUserMedia)\b/);

  const shellSrc = read('despacho3d/office-shell.mjs');
  assert.match(shellSrc, /onCaseChange/);
  assert.doesNotMatch(shellSrc, /\.catch\(\(\)\s*=>\s*(null|\{\s*\})\)/);

  const modalSrc = read('despacho3d/panels/agents-modal.mjs');
  assert.match(modalSrc, /pendingNeedsDraft/);
  assert.match(read('despacho3d/council-view.mjs'), /pendingMilestone/);
  assert.match(read('despacho3d/council-view.mjs'), /pendingArchive/);
  assert.match(read('despacho3d/live-voice.mjs'), /probeReady/);
});
