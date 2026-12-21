// M17-05 · Modal nativo ESM de Agentes (reemplaza el monolito 640 KB React+xterm agents.js).
// Interfaz derivada de Cubefarm, MIT © 2026 Leon van Zyl. Licencia: third-party/cubefarm/LICENSE.txt
// Conserva borradores en office-state.mjs al cambiar pestañas (O07) y carga Tareas/Diagnóstico
// diferidamente vía panel-loader.mjs (O05, O08).
import { AUTONES_MULTIPLES } from '../office-config.mjs?v=m1705';
import { Conversation } from '../conversation.mjs?v=m1705';
import { createProfileSession } from '../profile-session.mjs?v=m1705';
import { createConversationVoice, appendDictation } from '../conversation-voice.mjs?v=m1705';
import { watchConversation } from '../conversation-watch.mjs?v=m1705';

const STATUS_LABELS = Object.freeze({
  disconnected: 'Conexión pendiente',
  loading: 'Cargando expediente…',
  ready: 'Conversación respaldada en Sheets',
  reconnecting: 'Reconectando · conservamos el historial visible',
  processing: 'Mensaje guardado · esperando respuesta',
  sending: 'Guardando mensaje…',
  unconfirmed: 'Guardado sin confirmar',
  conflict: 'El expediente cambió · vuelve a leerlo',
  unavailable: 'No se pudo conectar con el expediente',
  streaming: 'Respondiendo en vivo…'
});

const TABS = Object.freeze([
  ['chat', '◉', 'Conversación'],
  ['dossier', '▤', 'Expediente'],
  ['plan', '▦', 'Tareas'],
  ['activity', '⌨', 'Actividad']
]);

function connectionNotice(d) {
  if (!d) return '';
  if (d.code === 'unauthorized') return 'Tu sesión no autoriza este expediente. Revisa la cuenta con la que entraste a YOD OS.';
  if (d.code === 'outside_os') return 'Abre la oficina dentro de YOD OS para usar su sesión.';
  if (d.code === 'session_changed') return 'La sesión cambió. Vuelve a entrar a la oficina desde YOD OS.';
  if (d.code === 'timeout') return 'La conexión tardó demasiado. Pulsa Reintentar conexión.';
  if (d.code === 'despacho_not_ready') return 'El servidor aún no puede cargar el expediente. Falta revisar su preparación.';
  if (['invalid_selection', 'invalid_snapshot', 'invalid_message', 'invalid_job', 'invalid_event', 'seleccion_invalida', 'enlace_invalido'].includes(d.code)) {
    return 'El servidor respondió, pero el expediente o historial no tiene el formato esperado.';
  }
  return 'La conexión con YOD OS no respondió. Pulsa Reintentar conexión.';
}

function fastCaption(t) {
  if (t.phase === 'thinking') return 'Pensando…';
  if (t.phase === 'streaming') return 'Escribiendo…';
  const seconds = typeof t.meta?.total_ms === 'number' ? ` · ${(t.meta.total_ms / 1000).toFixed(1)} s` : '';
  return `${t.meta?.model || 'Respuesta'}${seconds} · ${t.saved ? 'guardado en Sheets' : 'guardando respaldo en Sheets…'}`;
}

export function createAgentsModal({
  win = window,
  doc = document,
  container,
  state,
  panelLoader,
  onVisibility = () => {},
  onProfile = () => {}
}) {
  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let opened = false;
  let tab = state?.getActiveSubTab?.() || 'chat';
  let waitingLong = false;
  let focusReturn = null;
  let stopWatch = null;
  let disposed = false;
  let submittedDraft = null;
  let voiceState = { phase: 'idle', notice: '', supportedDictation: false, supportedPlayback: false };
  let lastVoiceContextKey = null;
  let lastVoiceEnabled = null;

  const abortController = new AbortController();

  const conversation = new Conversation({
    transport: () => state.getSharedTransport?.() || state.getTransport(),
    notify: c => {
      if (['unauthorized', 'session_changed', 'case_changed'].includes(c.diagnostic?.code)) {
        state.clearDraft(c.selection?.case_id, 'chat');
        submittedDraft = null;
      }
      if (c.selection?.case_id) {
        state.updateConversation(c.selection.case_id, {
          revision: c.model?.revision || null,
          messages: c.model?.messages || [],
          fastTurns: c.fastTurns || []
        });
      }
      if (c.pending?.request_id) {
        state.trackPendingOp({ request_id: c.pending.request_id, case_id: c.pending.case_id, kind: 'chat_send', message: c.pending.message });
      }
      if (submittedDraft && c.model?.jobs?.some(j => j.request_id === submittedDraft.request_id)) {
        const cur = state.getDraft(c.selection?.case_id, 'chat');
        if (cur === submittedDraft.message) state.clearDraft(c.selection?.case_id, 'chat');
        state.resolvePendingOp(submittedDraft.request_id);
        submittedDraft = null;
      }
      if (!c.model?.processing) waitingLong = false;
      render();
    }
  });

  const voiceDictation = createConversationVoice({
    onTranscript: text => {
      const caseId = currentCaseId();
      const prev = state.getDraft(caseId, 'chat');
      const next = appendDictation(prev, text);
      state.setDraft(caseId, 'chat', next);
      if (chatTextarea) chatTextarea.value = next;
      updateSendButton();
    },
    onChange: next => { voiceState = next; renderVoiceControls(); }
  });
  voiceState = voiceDictation.snapshot();

  const currentCaseId = () =>
    conversation.selection?.case_id || state?.getActiveCaseId?.() || win.YodResidentAgents?.getSelection?.()?.case_id || null;

  function inertWorld(value) {
    const header = doc.querySelector('header'), world = doc.getElementById('workspace');
    if (header) header.inert = value;
    if (world) world.inert = value;
  }

  // DOM skeleton built once; tabs toggle visibility without destroying draft/state (O07).
  const overlay = el('div', null, 'overlay dossier-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Agentes del Despacho');
  overlay.hidden = true;

  const panel = el('div', null, 'panel dossier-panel');
  const head = el('div', null, 'panel-head');
  const titleWrap = el('div', null, 'panel-title');
  const eyebrow = el('span', 'YoDesarrollo · Despacho', 'muted small');
  const titleName = el('strong', 'Expediente del caso');
  titleWrap.append(eyebrow, titleName);
  const closeBtn = el('button', '×', 'panel-x');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Cerrar agentes');
  head.append(titleWrap, closeBtn);

  const nav = el('nav', null, 'phone-tabs');
  nav.setAttribute('aria-label', 'Paneles del caso');
  const tabBtns = new Map();
  for (const [key, icon, label] of TABS) {
    const b = el('button', null, 'phone-tab');
    b.type = 'button';
    b.dataset.tab = key;
    b.setAttribute('aria-pressed', 'false');
    const ic = el('span', icon, 'phone-tab-icon');
    ic.setAttribute('aria-hidden', 'true');
    b.append(ic, el('span', label));
    b.addEventListener('click', () => { void setTab(key); }, { signal: abortController.signal });
    nav.append(b);
    tabBtns.set(key, b);
  }

  const statusBar = el('div', STATUS_LABELS.disconnected, 'conversation-status');
  statusBar.setAttribute('role', 'status');
  const noticeBox = el('div', null, 'conversation-notices');

  const body = el('div', null, 'panel-body dossier-body');

  // Chat host (persistent textarea synced to office-state.mjs draftsByKey -> 0 draft loss on 100 tab switches)
  const chatHost = el('div', null, 'phone-chat');
  const chatLog = el('div', null, 'chat-log');
  chatLog.setAttribute('role', 'log');
  chatLog.setAttribute('aria-label', 'Conversación del expediente');
  const chatAlerts = el('div', null, 'chat-alerts');
  const chatForm = el('form', null, 'chat-input');
  const chatTextarea = el('textarea', null, 'chat-textarea');
  chatTextarea.maxLength = 8000;
  chatTextarea.rows = 2;
  chatTextarea.setAttribute('aria-label', 'Mensaje directo al agente');
  chatTextarea.placeholder = 'Escribe un mensaje';
  const sendBtn = el('button', 'Enviar', 'btn btn-small');
  sendBtn.type = 'submit';
  const cancelBtn = el('button', 'Cancelar solicitud', 'btn btn-small');
  cancelBtn.type = 'button';
  cancelBtn.dataset.action = 'cancel-request';
  cancelBtn.hidden = true;
  cancelBtn.addEventListener('click', () => {
    const reqId = conversation.cancelableRequestId;
    if (reqId) void conversation.cancel(reqId);
  }, { signal: abortController.signal });
  chatForm.append(chatTextarea, sendBtn, cancelBtn);
  const voiceBar = el('div', null, 'conversation-voice');
  voiceBar.setAttribute('aria-label', 'Voz de la conversación');
  chatHost.append(chatLog, chatAlerts, chatForm, voiceBar);

  const dossierHost = el('div', null, 'dossier-tab-host');
  dossierHost.hidden = true;
  const activityHost = el('div', null, 'activity-tab-host');
  activityHost.hidden = true;
  const planHost = el('div', null, 'plan-tab-host');
  planHost.setAttribute('data-panel-host', 'goals');
  planHost.hidden = true;
  const terminalHost = el('div', null, 'terminal-tab-host');
  terminalHost.setAttribute('data-panel-host', 'terminal');
  terminalHost.hidden = true;

  body.append(chatHost, dossierHost, activityHost, planHost, terminalHost);

  const toolsBar = el('div', null, 'conversation-tools');
  const refreshBtn = el('button', 'Reintentar conexión', 'btn');
  refreshBtn.type = 'button';
  const sheetLink = el('a', 'Ver en Sheets', 'btn');
  sheetLink.target = '_blank';
  sheetLink.rel = 'noopener noreferrer';
  sheetLink.hidden = true;
  toolsBar.append(refreshBtn, sheetLink);

  const foot = el('div', null, 'phone-hint');
  const diagBtn = el('button', 'Diagnóstico', 'attribution-close');
  diagBtn.type = 'button';
  const licenseLink = el('a', 'Interfaz basada en Cubefarm');
  licenseLink.href = 'third-party/cubefarm/LICENSE.txt';
  licenseLink.target = '_blank';
  licenseLink.rel = 'noopener noreferrer';
  const backBtn = el('button', 'Volver al Despacho', 'attribution-close');
  backBtn.type = 'button';
  foot.append(diagBtn, el('span', ' · '), licenseLink, el('span', ' · '), backBtn);

  panel.append(head, nav, statusBar, noticeBox, body, toolsBar, foot);
  overlay.append(panel);
  container.append(overlay);

  function updateSendButton() {
    const val = chatTextarea.value;
    sendBtn.disabled = !conversation.canSend || (!conversation.pending && !val.trim());
    sendBtn.textContent = conversation.status === 'unconfirmed' ? 'Reintentar mismo mensaje' : 'Enviar';
    const cancelId = conversation.cancelableRequestId;
    cancelBtn.hidden = !cancelId;
    cancelBtn.disabled = !cancelId || conversation.cancelStates?.get(cancelId) === 'requested';
  }

  chatTextarea.addEventListener('input', () => {
    state.setDraft(currentCaseId(), 'chat', chatTextarea.value);
    updateSendButton();
  }, { signal: abortController.signal });

  chatForm.addEventListener('submit', async e => {
    e.preventDefault();
    const submitted = conversation.pending?.message || chatTextarea.value;
    const req = conversation.send(submitted);
    if (conversation.pending) {
      submittedDraft = { message: submitted, request_id: conversation.pending.request_id };
      state.trackPendingOp({ request_id: conversation.pending.request_id, case_id: conversation.pending.case_id, kind: 'chat_send', message: submitted });
    }
    if (await req) {
      if (chatTextarea.value === submitted) {
        chatTextarea.value = '';
        state.clearDraft(currentCaseId(), 'chat');
      }
      if (submittedDraft) state.resolvePendingOp(submittedDraft.request_id);
      submittedDraft = null;
      updateSendButton();
    }
  }, { signal: abortController.signal });

  const session = createProfileSession(conversation, {
    getCaseId: () => AUTONES_MULTIPLES ? (win.YodResidentAgents?.getSelection?.()?.case_id || state?.getActiveCaseId?.() || null) : null,
    show: next => {
      if (!opened) focusReturn = doc.activeElement;
      opened = true;
      inertWorld(true);
      overlay.hidden = false;
      const targetTab = (TABS.some(([k]) => k === next) || next === 'terminal') ? next : (state?.getActiveSubTab?.() || 'chat');
      void setTab(targetTab);
      onVisibility(true);
      closeBtn.focus();
      syncWatcher();
    },
    hide: () => {
      const wasOpen = opened;
      opened = false;
      inertWorld(false);
      overlay.hidden = true;
      stopWatch?.(); stopWatch = null;
      voiceDictation.stop();
      onVisibility(false);
      if (wasOpen) {
        (focusReturn?.isConnected && focusReturn.getClientRects?.().length ? focusReturn : doc.getElementById('agents-open'))?.focus?.();
      }
    }
  });

  const stopProfile = session.subscribeProfile(profile => {
    onProfile(profile);
  });

  closeBtn.addEventListener('click', () => session.close(), { signal: abortController.signal });
  backBtn.addEventListener('click', () => session.close(), { signal: abortController.signal });
  refreshBtn.addEventListener('click', () => { void session.read(); }, { signal: abortController.signal });
  diagBtn.addEventListener('click', () => { void setTab(tab === 'terminal' ? 'chat' : 'terminal'); }, { signal: abortController.signal });
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) session.close(); }, { signal: abortController.signal });

  win.addEventListener('keydown', e => {
    if (!opened) return;
    if (tab === 'terminal' && e.ctrlKey && e.shiftKey && e.code === 'KeyX') { e.preventDefault(); session.close(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); session.close(); return; }
    const k = e.key.toLowerCase().startsWith('arrow') ? e.key : e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.stopImmediatePropagation();
  }, { capture: true, signal: abortController.signal });

  const recoverOnWake = () => {
    if (opened && doc.visibilityState !== 'hidden' && (conversation.recoverable || conversation.model?.processing)) {
      void session.read();
    }
  };
  win.addEventListener('online', recoverOnWake, { signal: abortController.signal });
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') voiceDictation.stop();
    else recoverOnWake();
  }, { signal: abortController.signal });

  function syncWatcher() {
    stopWatch?.(); stopWatch = null;
    if (!opened) return;
    stopWatch = watchConversation(conversation, {
      visible: () => doc.visibilityState !== 'hidden',
      onLimit: () => { waitingLong = true; render(); }
    });
  }

  async function setTab(nextTab) {
    tab = nextTab;
    state?.setActiveSubTab?.(nextTab);
    panel.classList.toggle('terminal-wide', tab === 'terminal');
    body.classList.toggle('dossier-chat', tab === 'chat');
    for (const [k, b] of tabBtns.entries()) {
      const on = k === tab;
      b.classList.toggle('phone-tab-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    chatHost.hidden = tab !== 'chat';
    dossierHost.hidden = tab !== 'dossier';
    activityHost.hidden = tab !== 'activity';
    planHost.hidden = tab !== 'plan';
    terminalHost.hidden = tab !== 'terminal';
    diagBtn.textContent = tab === 'terminal' ? 'Volver a la conversación' : 'Diagnóstico';

    // Restore draft from office-state on returning to chat (O07).
    if (tab === 'chat') {
      const savedDraft = state.getDraft(currentCaseId(), 'chat');
      if (chatTextarea.value !== savedDraft) chatTextarea.value = savedDraft;
    }

    // O05 + O08: Deferred loading for heavy sub-panels (goals & terminal).
    if (tab === 'plan' && panelLoader) {
      await panelLoader.mountPanel('goals', planHost, {
        state,
        conversation,
        selection: conversation.selection || state.getSelection(),
        active: opened && tab === 'plan'
      });
    } else if (tab === 'terminal' && panelLoader) {
      await panelLoader.mountPanel('terminal', terminalHost, {
        state,
        conversation,
        authorized: Boolean(conversation.getProfile() && (conversation.selection || state.getSelection()) && !conversation.busy)
      });
    }
    render();
  }

  function syncVoiceContext() {
    const enabled = Boolean(conversation.selection && !conversation.stale && conversation.status !== 'unavailable' && opened && tab === 'chat');
    const ctxKey = `${conversation.epoch}:${conversation.selection?.case_id || ''}`;
    if (ctxKey !== lastVoiceContextKey || enabled !== lastVoiceEnabled) {
      lastVoiceContextKey = ctxKey;
      lastVoiceEnabled = enabled;
      voiceDictation.setContext(ctxKey, enabled);
    }
  }

  function renderVoiceControls() {
    const blocked = !conversation.selection || conversation.stale || conversation.status === 'unavailable' || !opened || tab !== 'chat';
    const speaking = voiceState.phase === 'speaking';
    const listening = voiceState.phase === 'starting' || voiceState.phase === 'listening';
    const lastReply = conversation.model?.messages?.filter(r => r.role === 'assistant').at(-1) || null;
    voiceBar.replaceChildren();
    const btns = el('div', null, 'conversation-voice-buttons');
    const dictBtn = el('button', listening ? 'Detener dictado' : 'Dictar', 'btn');
    dictBtn.type = 'button';
    dictBtn.disabled = blocked || !voiceState.supportedDictation;
    dictBtn.setAttribute('aria-pressed', String(listening));
    dictBtn.addEventListener('click', () => listening ? voiceDictation.stop('Dictado detenido.') : voiceDictation.dictate());
    const speakBtn = el('button', speaking ? 'Detener lectura' : 'Escuchar respuesta', 'btn');
    speakBtn.type = 'button';
    speakBtn.disabled = blocked || !voiceState.supportedPlayback || (!speaking && !lastReply);
    speakBtn.setAttribute('aria-pressed', String(speaking));
    speakBtn.addEventListener('click', () => speaking ? voiceDictation.stop('Lectura detenida.') : voiceDictation.speak(lastReply));
    btns.append(dictBtn, speakBtn);
    voiceBar.append(btns);
    if (voiceState.notice) {
      const p = el('p', voiceState.notice, 'muted small');
      p.setAttribute('role', 'status');
      voiceBar.append(p);
    }
  }

  function render() {
    if (disposed || !opened) return;
    const sel = conversation.selection || state.getSelection();
    const model = conversation.model;
    const name = sel?.name || conversation.getProfile()?.name || 'Expediente del caso';
    titleName.textContent = name;

    const unsavedFast = conversation.fastTurns.some(t => !t.saved);
    statusBar.textContent = conversation.status === 'ready' && unsavedFast
      ? 'Respaldando la conversación en Sheets…'
      : (STATUS_LABELS[conversation.status] || conversation.status);

    noticeBox.replaceChildren();
    if (conversation.status === 'reconnecting') {
      const p = el('p', 'La actualización se interrumpió. Estamos recuperando la conexión automáticamente; no necesitas volver a enviar el mensaje.', 'conversation-notice');
      p.setAttribute('role', 'status');
      noticeBox.append(p);
    }
    if (conversation.status === 'unavailable') {
      const p = el('p', `${connectionNotice(conversation.diagnostic)} Paso: ${conversation.diagnostic?.step || 'conexión'}.`, 'conversation-notice');
      p.setAttribute('role', 'alert');
      noticeBox.append(p);
    }

    refreshBtn.disabled = conversation.busy;
    refreshBtn.textContent = model ? 'Actualizar' : 'Reintentar conexión';
    if (sel?.url) { sheetLink.href = sel.url; sheetLink.hidden = false; } else { sheetLink.hidden = true; }

    if (tab === 'chat') {
      chatLog.replaceChildren();
      for (const row of model?.messages || []) {
        const art = el('article', null, `case-message case-message-${row.role}`);
        art.append(el('b', row.role === 'user' ? 'Tú' : name), el('p', row.body));
        const tm = el('time', new Date(row.created_at).toLocaleString('es-MX'));
        tm.dateTime = row.created_at;
        art.append(tm);
        chatLog.append(art);
      }
      for (const t of conversation.fastTurns) {
        const wrap = el('div');
        const u = el('article', null, 'case-message case-message-user');
        u.append(el('b', 'Tú'), el('p', t.message));
        const a = el('article', null, 'case-message case-message-assistant');
        a.setAttribute('aria-live', 'polite');
        a.append(el('b', name), el('p', t.reply || '…'), el('span', fastCaption(t), 'muted small'));
        wrap.append(u, a);
        chatLog.append(wrap);
      }
      const pending = conversation.pending || conversation.accepted;
      if (pending) {
        const art = el('article', null, 'case-message case-message-user');
        art.append(
          el('b', 'Tú'),
          el('p', pending.message),
          el('span', conversation.accepted ? 'Guardado en Sheets' : conversation.status === 'sending' ? 'Guardando…' : 'Guardado por confirmar', 'muted small')
        );
        chatLog.append(art);
      }
      if (model && !model.messages.length && !conversation.fastTurns.length) {
        chatLog.append(el('p', 'Todavía no hay mensajes guardados en este expediente.', 'phone-empty'));
      } else if (!model) {
        const empty = el('div', null, 'phone-empty');
        empty.append(
          el('p', conversation.busy ? 'Estoy cargando el expediente privado y su conversación.' : 'La conexión privada del expediente todavía no está disponible.'),
          el('p', 'Al conectarse, la conversación se recuperará aquí desde Sheets.', 'muted')
        );
        chatLog.append(empty);
      }

      chatAlerts.replaceChildren();
      if (conversation.status === 'ready' && conversation.stoppedMessage) {
        const box = el('div', null, 'conversation-notice');
        box.setAttribute('role', 'alert');
        box.append(el('p', 'Tu último mensaje se detuvo y quedó sin respuesta.'));
        const retryBtn = el('button', 'Volver a enviar', 'btn');
        retryBtn.type = 'button';
        retryBtn.disabled = conversation.busy || !sel?.agent_ready || !sel?.can_enqueue;
        retryBtn.addEventListener('click', () => { void conversation.retryStopped(); });
        box.append(retryBtn);
        chatAlerts.append(box);
      }
      if (waitingLong && conversation.status === 'processing') {
        const p = el('p', 'La respuesta tarda más de lo esperado. Tu mensaje está guardado y seguimos consultando su estado automáticamente.', 'conversation-notice');
        p.setAttribute('role', 'alert');
        chatAlerts.append(p);
      }
      if (conversation.fastNotice) {
        const p = el('p', conversation.fastNotice, 'conversation-notice');
        p.setAttribute('role', 'alert');
        chatAlerts.append(p);
      }
      if (conversation.status === 'unconfirmed') {
        const p = el('p', conversation.pendingNeedsDraft
          ? 'No se ha confirmado el guardado tras recargar la página. Escribe el mismo mensaje para verificarlo o reintentar con el mismo identificador.'
          : 'No se ha confirmado el guardado. Reintentar conserva el mismo mensaje y su identificador.', 'conversation-notice');
        p.setAttribute('role', 'alert');
        chatAlerts.append(p);
      }
      chatTextarea.disabled = !sel || ['loading', 'unavailable', 'disconnected'].includes(conversation.status);
      chatTextarea.placeholder = conversation.status === 'processing' && conversation.canSend
        ? 'Puedes conversar mientras continúa el trabajo…'
        : 'Escribe un mensaje';
      updateSendButton();
      syncVoiceContext();
      renderVoiceControls();
    } else if (tab === 'dossier') {
      dossierHost.replaceChildren();
      dossierHost.append(el('p', 'Lectura del expediente privado en Sheets. Los recuerdos y documentos conservan la evidencia registrada por el equipo.', 'muted small'));
      const memSec = el('section', null, 'dossier-section');
      memSec.append(el('h2', 'Memoria'));
      if (!model) memSec.append(el('p', conversation.busy ? 'Cargando memoria…' : 'Conecta el expediente para consultar su memoria.'));
      else if (!model.memory.length) memSec.append(el('p', 'No hay recuerdos en la lectura recibida.', 'muted'));
      else {
        for (const row of model.memory) {
          const card = el('article', null, 'dossier-record');
          card.append(el('h3', row.title || 'Recuerdo sin tema'), el('p', row.body || 'Sin contenido registrado.'));
          if (row.next) card.append(el('p', `Siguiente acción registrada: ${row.next}`, 'dossier-meta'));
          memSec.append(card);
        }
      }
      const docSec = el('section', null, 'dossier-section');
      docSec.append(el('h2', 'Documentos'));
      if (!model) docSec.append(el('p', conversation.busy ? 'Cargando documentos…' : 'Conecta el expediente para consultar sus documentos.'));
      else if (!model.documents.length) docSec.append(el('p', 'No hay documentos en la lectura recibida.', 'muted'));
      else {
        for (const row of model.documents) {
          const card = el('article', null, 'dossier-record');
          card.append(el('h3', row.title || 'Documento sin nombre'));
          if (row.role) card.append(el('p', row.role));
          if (row.url) {
            const a = el('a', 'Abrir documento', 'btn');
            a.href = row.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
            card.append(a);
          } else {
            card.append(el('p', `Fuente registrada: ${row.source || 'Sin enlace registrado.'}`, 'dossier-meta'));
          }
          docSec.append(card);
        }
      }
      dossierHost.append(memSec, docSec);
    } else if (tab === 'activity') {
      activityHost.replaceChildren();
      const term = el('div', null, 'term');
      term.setAttribute('role', 'log');
      term.setAttribute('aria-label', 'Actividad del expediente');
      if (!model) term.append(el('div', 'Conecta el expediente para consultar su actividad.', 'term-line term-system'));
      else if (!model.events.length) term.append(el('div', 'Sin eventos en la lectura recibida.', 'term-line'));
      else {
        for (const r of model.events) {
          const line = el('div', null, 'term-line');
          line.append(el('b', r.title), el('div', r.body));
          term.append(line);
        }
      }
      activityHost.append(term, el('p', 'Eventos registrados en Sheets. El diagnóstico técnico está separado de la conversación.', 'muted small'));
    }
  }

  return {
    open: nextTab => session.open(nextTab),
    close: () => session.close(),
    isOpen: () => session.isOpen(),
    getTab: () => tab,
    setTab,
    getProfile: () => session.getProfile(),
    subscribeProfile: fn => session.subscribeProfile(fn),
    read: () => session.read(),
    dispose() {
      if (disposed) return;
      disposed = true;
      abortController.abort();
      stopWatch?.(); stopWatch = null;
      stopProfile?.();
      voiceDictation.dispose();
      session.dispose();
      inertWorld(false);
      overlay.remove();
    }
  };
}
