const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const imp = rel => import('file://' + path.join(ROOT, rel));

test('Bug #32a: PANEL_REGISTRY registra room-work diferido y office-shell lo activa sin romper O05 ni R2-03', async () => {
  const { PANEL_REGISTRY } = await imp('despacho3d/panel-loader.mjs');
  assert.equal(PANEL_REGISTRY['room-work']?.module, './panels/room-work-runtime.mjs?v=m1705');
  assert.deepEqual(PANEL_REGISTRY['room-work']?.styles, []);

  const shellSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/office-shell.mjs'), 'utf8');
  assert.match(shellSrc, /panelLoader\.load\('room-work'\)/, 'office-shell debe cargar room-work vía panelLoader diferido');
  assert.doesNotMatch(shellSrc, /from\s+['"]\.\/room-work/, 'room-work no debe importarse estáticamente en arranque O05');

  const rtSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/panels/room-work-runtime.mjs'), 'utf8');
  assert.doesNotMatch(rtSrc, /createFrameTransport/, 'room-work-runtime debe reutilizar el único transport (R2-03)');
  assert.match(rtSrc, /channel:\s*'human_ui'/, 'room-work-runtime debe usar exclusivamente canal human_ui (H-01)');
  assert.doesNotMatch(rtSrc, /channel:\s*'voice'/, 'room-work-runtime jamás debe usar canal voice');
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470, 'agents.js = 470 B intacto');
});

test('Bug #32b: validateAutonStatus tolera desfase de reloj <=5s normalizando observed_at para autonResidence', async () => {
  const { validateAutonStatus } = await imp('despacho3d/auton-status.mjs');
  const { autonResidence } = await imp('despacho3d/resident-motion.mjs');
  const now = Date.parse('2026-12-20T20:23:27.000Z');
  const rawAhead930ms = {
    ok: true,
    schema: 1,
    case_id: 'torre-ruisenor',
    admission: 'alta',
    activity: 'waiting',
    reason: 'recorded_wait_not_live',
    source_ref: 'Proyectos!13',
    source_revision: 'rev-1',
    observed_at: new Date(now + 930).toISOString(),
    library_only: false
  };
  const validated = validateAutonStatus(rawAhead930ms, 'torre-ruisenor', now);
  assert.equal(Date.parse(validated.observed_at), now);
  const res = autonResidence(validated, 'torre-ruisenor', now);
  assert.equal(res.admission, 'alta');
  assert.equal(res.activity, 'waiting');
  assert.equal(res.destination, 'waiting');

  // >5s ahead still rejected fail-closed
  assert.throws(
    () => validateAutonStatus({ ...rawAhead930ms, observed_at: new Date(now + 5001).toISOString() }, 'torre-ruisenor', now),
    /invalid_auton_status/
  );
  // >90s old still rejected fail-closed
  assert.throws(
    () => validateAutonStatus({ ...rawAhead930ms, observed_at: new Date(now - 90001).toISOString() }, 'torre-ruisenor', now),
    /invalid_auton_status/
  );
});

test('Bug #32c: mountRoomWorkRuntime publica window.YodRoomWork, proyecta catálogo real y aplica backoff en casos sin motor', async () => {
  const { mountRoomWorkRuntime } = await imp('despacho3d/panels/room-work-runtime.mjs');
  const { avatarPresence } = await imp('despacho3d/avatar-presence.mjs');

  let clock = Date.parse('2026-12-20T20:30:00.000Z');
  const mkStatus = (id, admission, activity, reason) => ({
    ok: true,
    schema: 1,
    case_id: id,
    admission,
    activity,
    reason,
    source_ref: 'Proyectos!10',
    source_revision: 'rev-' + id,
    observed_at: new Date(clock + 800).toISOString(), // +800ms server clock skew
    library_only: admission === 'baja'
  });

  const profiles = [
    { id: 'torre-ruisenor', case_id: 'torre-ruisenor', entity_kind: 'case', name: 'Ruiseñor', auton_status: mkStatus('torre-ruisenor', 'alta', 'waiting', 'recorded_wait_not_live') },
    { id: 'casa-alysa', case_id: 'casa-alysa', entity_kind: 'case', name: 'Casa Alysa', record_only: true, auton_status: mkStatus('casa-alysa', 'standby', null, 'recorded_standby') },
    { id: 'la-cercada', case_id: 'la-cercada', entity_kind: 'case', name: 'La Cercada', auton_status: mkStatus('la-cercada', 'baja', null, 'recorded_baja') }
  ];

  let mintCalls = 0;
  const listeners = new Map();
  const winEvents = [];
  const win = {
    YodResidentAgents: {
      subscribeAuthorizedProfiles(fn) { fn(profiles); return () => {}; }
    },
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    dispatchEvent(ev) { winEvents.push(ev.type); }
  };
  const doc = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {}
  };
  const transport = {
    async mintFastSession({ case_id, channel }) {
      assert.equal(channel, 'human_ui');
      mintCalls++;
      if (case_id === 'torre-ruisenor') {
        return {
          ok: true,
          case_id,
          channel: 'human_ui',
          token: 't'.repeat(32),
          endpoint: 'https://yod-cloud-room.onrender.com',
          expires_at: clock + 300000
        };
      }
      return { ok: false, error: 'agent_unavailable' };
    }
  };
  const fetchImpl = async url => {
    if (url.endsWith('/computer/work')) {
      return { ok: true, status: 200, async json() { return { ok: true, available: false, case_id: 'torre-ruisenor', work: null, screen: null }; } };
    }
    if (url.endsWith('/fast/auton-status')) {
      return { ok: true, status: 200, async json() { return mkStatus('torre-ruisenor', 'alta', 'waiting', 'observed_wait'); } };
    }
    return { ok: false, status: 404, async json() { return { ok: false }; } };
  };

  const rt = mountRoomWorkRuntime({ win, doc, transport, intervalMs: 60000, now: () => clock, fetchImpl, observeAutonStatus: true });
  await new Promise(r => setTimeout(r, 40));

  assert.ok(win.YodRoomWork, 'window.YodRoomWork debe quedar montado');
  assert.ok(winEvents.includes('yod-room-work-ready'), 'debe emitir yod-room-work-ready');

  const snap = win.YodRoomWork.snapshot();
  const byId = new Map(snap.map(s => [s.case_id, s]));
  assert.equal(avatarPresence({ profile: profiles[0], observation: byId.get('torre-ruisenor'), now: clock }).label, 'Alta · en espera');
  assert.equal(avatarPresence({ profile: profiles[1], observation: byId.get('casa-alysa'), now: clock }).label, 'Stand-by');
  assert.equal(avatarPresence({ profile: profiles[2], observation: byId.get('la-cercada'), now: clock }).label, 'Baja · biblioteca');

  // Second refresh within 60s backoff must NOT re-call mintFastSession for la-cercada (unavailable)
  const callsAfterFirst = mintCalls;
  await rt.room.refresh();
  assert.equal(mintCalls, callsAfterFirst, 'backoff debe evitar martillar mintFastSession para casos sin motor');

  rt.dispose();
  assert.equal(win.YodRoomWork, undefined, 'dispose limpia window.YodRoomWork');
});

test('Bug #32d: resident-dock incluye auton_status en su firma de repintado', () => {
  const dockSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/resident-dock.mjs'), 'utf8');
  assert.match(dockSrc, /o\.auton_status\?\.admission/, 'resident-dock debe repintar cuando cambia auton_status.admission');
  assert.match(dockSrc, /o\.auton_status\?\.activity/, 'resident-dock debe repintar cuando cambia auton_status.activity');
});
