import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Conversation, validateConversation, paginateHistory} from '../despacho3d/conversation.mjs';
import {createResidentOpening} from '../despacho3d/resident-opening.mjs';

const CURRENT = {
  ok: true,
  case_id: 'CASE-OLA-B',
  name: 'Proyecto Ola B',
  url: 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit',
  can_enqueue: true,
  agent_ready: true
};

function makeSnap(caseId, extra = {}) {
  return {
    ok: true,
    case_id: caseId,
    source_revision: 'rev-1',
    state: {case_id: caseId, revision: 'rev-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'},
    context: {identity: {case_id: caseId, name: 'Proyecto Ola B'}, documents: [], memory: []},
    conversation: [],
    jobs: [],
    events: [],
    ...extra
  };
}

test('Ola B #4: validateConversation tags oversized >1000 events and Conversation.open auto-recovers into pagination without breaking fail-closed invalid_snapshot', async () => {
  const manyEvents = Array.from({length: 1005}, (_, i) => ({
    case_id: CURRENT.case_id,
    event_id: `ev-${i}`,
    kind: 'turn_saved',
    created_at: '2026-12-20T12:00:00.000Z'
  }));
  const msgs = Array.from({length: 120}, (_, i) => ({
    case_id: CURRENT.case_id,
    message_id: `m-${i}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    created_at: '2026-12-20T12:00:00.000Z',
    body_json: JSON.stringify(i % 2 === 0 ? {message: `Pregunta ${i}`} : {reply: `Respuesta ${i}`})
  }));

  // 1) Oversized unpaginated snapshot throws invalid_snapshot WITH oversized=true
  let thrown = null;
  try { validateConversation(makeSnap(CURRENT.case_id, {events: manyEvents}), CURRENT.case_id); }
  catch (e) { thrown = e; }
  assert.ok(thrown);
  assert.equal(thrown.message, 'invalid_snapshot');
  assert.equal(thrown.oversized, true);

  // 2) Wrong case_id MUST still fail closed with oversized !== true
  let corruptErr = null;
  try { validateConversation(makeSnap('OTHER-CASE'), CURRENT.case_id); }
  catch (e) { corruptErr = e; }
  assert.ok(corruptErr);
  assert.equal(corruptErr.message, 'invalid_snapshot');
  assert.notEqual(corruptErr.oversized, true);

  // 3) Conversation.open auto-recovers via pagination when unpaginated read has >1000 events
  let calls = 0;
  const transport = {
    resolveCurrent: async () => CURRENT,
    read: async p => {
      calls++;
      if (!p.limit && !p.cursor) {
        return makeSnap(CURRENT.case_id, {conversation: msgs, events: manyEvents});
      }
      const page = paginateHistory(msgs, {cursor: p.cursor || null, limit: p.limit || 50});
      return makeSnap(CURRENT.case_id, {
        conversation: page.items,
        events: manyEvents.slice(0, 10),
        pagination: page.pagination
      });
    }
  };
  const conv = new Conversation({transport});
  assert.equal(await conv.open(), true, 'must recover automatically via pagination');
  assert.equal(calls, 2);
  assert.equal(conv.paginatedMode, true);
  assert.equal(conv.hasMoreHistory, true);
  assert.equal(await conv.loadAllPages({limit: 100}), true);
  assert.equal(conv.model.messages.at(-1).body, 'Respuesta 119', 'latest message must be reachable');
  conv.close();
});

test('Bug #31: circuloFacade-style tracked pending tickets let createResidentOpening open non-default autons on first click', async () => {
  // Simulates office-shell.mjs circuloFacade while circulo-panel.mjs is lazy-loading
  let innerPending = null;
  let innerEpoch = 0;
  let circuloRuntime = null;
  let pendingTicketSeq = 0;
  let activePendingTicket = null;
  let openWanted = false;

  const menuFacade = {
    showPending(caseId) {
      openWanted = true;
      if (circuloRuntime) {
        activePendingTicket = null;
        return circuloRuntime.showPending(caseId);
      }
      const ticket = ++pendingTicketSeq;
      activePendingTicket = {id: ticket, caseId, innerTicket: null};
      queueMicrotask(() => {
        circuloRuntime = {
          showPending(cid) { innerPending = {cid, ticket: ++innerEpoch}; return innerEpoch; },
          isPending: (cid, t) => innerPending?.cid === cid && innerPending.ticket === t,
          close() { innerPending = null; }
        };
        const inner = circuloRuntime.showPending(caseId);
        if (activePendingTicket?.id === ticket) activePendingTicket.innerTicket = inner;
      });
      return ticket;
    },
    isPending(caseId, ticket) {
      if (activePendingTicket && activePendingTicket.id === ticket && activePendingTicket.caseId === caseId) {
        if (activePendingTicket.innerTicket !== null) return circuloRuntime.isPending(caseId, activePendingTicket.innerTicket);
        return openWanted;
      }
      return Boolean(circuloRuntime?.isPending?.(caseId, ticket));
    },
    close() { openWanted = false; activePendingTicket = null; circuloRuntime?.close?.(); }
  };

  let currentSel = {case_id: 'gaston'};
  const openedStations = [];
  const residents = {
    getSelection: () => currentSel,
    getAuthorizedProfiles: () => [{id: 'torre-ruisenor', case_id: 'torre-ruisenor', entity_kind: 'case', name: 'Ruiseñor'}],
    async selectCase(id, {isCurrent}) {
      await new Promise(r => setTimeout(r, 15));
      assert.equal(isCurrent(), true, 'pending ticket MUST remain valid after lazy circuloRuntime mounts');
      currentSel = {case_id: id};
      return true;
    }
  };

  const openForCase = createResidentOpening({
    getResidents: () => residents,
    getMenu: () => menuFacade,
    openStation: async id => { openedStations.push(id); return true; }
  });

  assert.equal(await openForCase('torre-ruisenor'), true);
  assert.deepEqual(openedStations, ['torre-ruisenor']);
});

test('Ola C #15, #16, #27, #28, #31: source contracts in office-shell, agent-workspace-core and office.js', async () => {
  const [shellSrc, wsSrc, officeSrc] = await Promise.all([
    readFile(new URL('../despacho3d/office-shell.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../despacho3d/agent-workspace-core.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../despacho3d/office.js', import.meta.url), 'utf8')
  ]);
  assert.match(shellSrc, /activePendingTicket/);
  assert.match(shellSrc, /maybeBootTuPalabra/);
  assert.match(wsSrc, /\/council\/run-milestone.*\/computer\/research.*120000/);
  assert.match(wsSrc, /refresh\(\{skipCouncil:id==='meeting'\}\)/);
  assert.match(officeSrc, /webglcontextrestored[\s\S]{0,220}fallback[\s\S]{0,120}view = '3d'/);
});
