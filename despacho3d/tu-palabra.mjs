// M18-03 + M18-04 · Bandeja «Tu Palabra» dentro de la Oficina 3D (lazy-loaded, SOLO Dirección).
// Agrega propuestas PPP (solo lectura; aplicar sigue exigiendo WebAuthn L2 en PPP),
// Borradores Amarillo (M18-04: Gmail Draft ID + WhatsApp prellenado, 0 envío automático) y Dictámenes de Consejo v2.
// Si el servidor responde 403 (director_only_forbidden), se oculta limpiamente sin residuos.

import {buildYellowDraftElements, ensureYellowDraftsStyles} from './yellow-drafts-view.mjs?v=m1804';

export const TU_PALABRA_FILTERS = Object.freeze([
  Object.freeze({id: 'all', label: 'Todo'}),
  Object.freeze({id: 'ppp', label: 'PPP'}),
  Object.freeze({id: 'draft', label: 'Borradores'}),
  Object.freeze({id: 'council', label: 'Consejo v2'})
]);

export const KIND_LABELS = Object.freeze({
  ppp: 'PPP',
  draft: 'Borrador',
  council: 'Consejo v2'
});

export const STATUS_LABELS = Object.freeze({
  pending: 'Pendiente',
  approved: 'Aprobado',
  rejected: 'Ajuste solicitado',
  resolved: 'Resuelto'
});

export function isForbiddenError(err) {
  if (!err) return false;
  return err.status === 403
    || err.code === 'director_only_forbidden'
    || err.code === 'forbidden'
    || err.message === 'director_only_forbidden'
    || err.message === 'forbidden';
}

export function formatReceiptStatus(item) {
  const receipt = item?.receipt || item || {};
  const reason = receipt.external_reason || '';
  if (receipt.external_notified === true || reason === 'sent_milestone') {
    return 'Aviso de hito enviado';
  }
  if (reason === 'deduplicated_already_sent') {
    return 'Aviso de hito enviado';
  }
  if (reason === 'budget_paused') {
    return 'Solo en oficina · presupuesto en pausa';
  }
  if (reason === 'channel_unconfigured' && (receipt.severity === 'milestone' || item?.severity === 'milestone')) {
    return 'Solo en oficina · canal externo pendiente';
  }
  return 'Solo en oficina';
}

export function formatModelsLine(item) {
  const list = Array.isArray(item?.models_used) && item.models_used.length
    ? item.models_used
    : (Array.isArray(item?.receipt?.models_used) ? item.receipt.models_used : []);
  if (list.length) {
    const names = [...new Set(list.map(m => m?.canonical_id || m?.model_used).filter(Boolean))];
    if (names.length) return names.join(' · ');
  }
  const single = item?.model_used || item?.receipt?.model_used || '';
  return typeof single === 'string' && single.trim() ? single.trim() : '';
}

const TU_PALABRA_CSS = `
.tp-tray{box-sizing:border-box;width:100%;max-width:100%;margin:0 0 20px;padding:16px;border:1px solid #d6d8cb;border-radius:16px;background:#fbfaf5;color:#193c3d;font:14px/1.45 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere;overflow-x:hidden}
.tp-tray *,.tp-drawer *{box-sizing:border-box;max-width:100%}
.tp-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.tp-title-wrap{display:flex;align-items:center;gap:8px;min-width:0}
.tp-title-wrap h3{margin:0;font-size:18px;line-height:1.2}
.tp-badge{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 8px;border-radius:999px;background:#234f4a;color:#fff;font-size:12px;font-weight:700}
.tp-badge[data-empty="true"]{background:#d9ddd7;color:#415654}
.tp-header-actions{display:flex;flex-wrap:wrap;gap:6px}
.tp-filters{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.tp-filter-btn{min-height:36px;padding:6px 12px;border:1px solid #c8cdc2;border-radius:999px;background:#fff;color:#193c3d;font:inherit;font-size:13px;cursor:pointer}
.tp-filter-btn[aria-pressed="true"]{background:#234f4a;color:#fff;border-color:#234f4a;font-weight:600}
.tp-status{margin:0 0 10px;font-size:13px;color:#4a605e;min-height:1.2em}
.tp-list{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.tp-group-title{margin:4px 0 0;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#526764}
.tp-card{padding:14px;border:1px solid #dedfd4;border-radius:12px;background:#fff;display:flex;flex-direction:column;gap:8px;min-width:0}
.tp-card[data-status="approved"],.tp-card[data-status="resolved"]{border-left:4px solid #2e7d5b;background:#f7fbf8}
.tp-card[data-status="rejected"]{border-left:4px solid #b36b61;background:#fdf8f7}
.tp-card-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;color:#526764}
.tp-pill{display:inline-block;padding:2px 8px;border-radius:999px;background:#ecebe3;color:#193c3d;font-weight:600;font-size:11px}
.tp-pill-milestone{background:#e7f3ec;color:#1b5e3c}
.tp-pill-council{background:#eef1f7;color:#284673}
.tp-pill-ppp{background:#f7efe1;color:#7d5318}
.tp-pill-draft{background:#fbf2d8;color:#7a5800}
.tp-card h4{margin:0;font-size:15px;line-height:1.35}
.tp-card p{margin:0;font-size:13px;line-height:1.45;color:#2c4342}
.tp-models{font-size:12px;color:#35565a;background:#f2f6f5;padding:6px 10px;border-radius:8px}
.tp-receipt{font-size:12px;color:#526764;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tp-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.tp-btn{min-height:38px;padding:7px 12px;border-radius:10px;border:1px solid #bfc6bc;background:#f7f6f0;color:#193c3d;font:inherit;font-size:13px;cursor:pointer}
.tp-btn-primary{background:#234f4a;color:#fff;border-color:#234f4a;font-weight:600}
.tp-btn-milestone{background:#fff8eb;border-color:#b78a53;color:#6e4b16;font-weight:600}
.tp-btn[disabled]{opacity:.55;cursor:not-allowed}
.tp-fab{position:fixed;right:24px;top:148px;bottom:auto;z-index:8;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 14px;border:1px solid #234f4a;border-radius:999px;background:#234f4a;color:#fff;font:600 13px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.22);cursor:pointer;max-width:calc(100vw - 32px)}
.tp-drawer{position:fixed;right:24px;top:200px;bottom:auto;z-index:8;width:min(480px,calc(100vw - 24px));max-height:min(62dvh,calc(100dvh - 332px));overflow-y:auto;overflow-x:hidden;background:#fbfaf5;border:1px solid #c6cbc0;border-radius:18px;box-shadow:0 16px 40px rgba(0,0,0,.28);padding:12px}
@media(max-width:700px){
  .tp-fab{right:10px;top:216px;bottom:auto;padding:8px 12px}
  .tp-drawer{right:8px;left:8px;top:264px;bottom:auto;width:auto;max-height:calc(100dvh - 340px);padding:10px}
}
@media(max-width:480px){
  .tp-tray{padding:12px;border-radius:12px}
  .tp-actions .tp-btn{flex:1 1 auto}
}
`;

function ensureStyles(doc) {
  ensureYellowDraftsStyles(doc);
  if (!doc?.head || typeof doc.querySelector !== 'function') return;
  if (doc.querySelector('style[data-yod-tu-palabra-css]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-yod-tu-palabra-css', 'm1803');
  style.textContent = TU_PALABRA_CSS;
  doc.head.append(style);
}

export function formatCaseLabel(item, getCaseLabel = null) {
  const id = typeof item?.case_id === 'string' ? item.case_id.trim() : '';
  const explicit = typeof item?.case_label === 'string' ? item.case_label.trim() : '';
  if (explicit && explicit !== id) return explicit;
  if (id && typeof getCaseLabel === 'function') {
    try {
      const mapped = getCaseLabel(id);
      if (typeof mapped === 'string' && mapped.trim()) return mapped.trim();
    } catch {}
  }
  if (explicit) return explicit;
  if (!id) return '';
  return id.replace(/[-_]+/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
}

export function mountTuPalabra({
  container,
  request,
  getCase = () => null,
  getCaseLabel = null,
  canWrite = () => true,
  onOpenPpp = null,
  onOpenCouncil = null,
  onDecisionSynced = null,
  onCountChange = () => {},
  scope: initialScope = 'case',
  doc = typeof document !== 'undefined' ? document : null,
  uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : ('tp-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2)))
} = {}) {
  if (!container || !doc || typeof request !== 'function') {
    throw new TypeError('invalid_tu_palabra_configuration');
  }
  ensureStyles(doc);

  let loadEpoch = 0;
  let mutationEpoch = 0;
  let disposed = false;
  let loading = false;
  let mutating = false;
  let forbidden = false;
  let filter = 'all';
  let scope = initialScope === 'global' ? 'global' : 'case';
  let activeCaseId = getCase() || null;
  let data = null;
  let notice = '';
  const pendingDecisions = new Map();
  const pendingMilestones = new Map();
  const isBusy = () => loading || mutating;
  const canUseCaseScope = () => Boolean(getCase());

  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  function hideForbidden() {
    forbidden = true;
    data = null;
    notice = '';
    container.replaceChildren();
    container.hidden = true;
    if (container.dataset) container.dataset.tuPalabraHidden = 'forbidden';
    try { onCountChange(0, {forbidden: true, counts: null}); } catch {}
  }

  function filteredItems() {
    const all = Array.isArray(data?.items) ? data.items : [];
    if (filter === 'all') return all;
    return all.filter(item => item.kind === filter);
  }

  function paint() {
    if (disposed) return;
    if (forbidden) {
      container.replaceChildren();
      container.hidden = true;
      return;
    }
    container.hidden = false;
    if (container.dataset) delete container.dataset.tuPalabraHidden;
    container.replaceChildren();

    const tray = el('section', undefined, 'tp-tray');
    tray.setAttribute('aria-label', 'Bandeja Tu Palabra');
    tray.setAttribute('data-tu-palabra-tray', 'true');

    const pendingCount = Number.isInteger(data?.counts?.pending) ? data.counts.pending : 0;

    // Header + count badge + refresh/scope controls
    const header = el('header', undefined, 'tp-header');
    const titleWrap = el('div', undefined, 'tp-title-wrap');
    titleWrap.append(el('h3', 'Tu Palabra'));
    const badge = el('span', String(pendingCount), 'tp-badge');
    badge.setAttribute('data-tp-count', String(pendingCount));
    badge.setAttribute('data-empty', String(pendingCount === 0));
    badge.setAttribute('aria-label', `${pendingCount} pendiente(s) para Dirección`);
    titleWrap.append(badge);

    const headerActions = el('div', undefined, 'tp-header-actions');
    const scopeBtn = el('button', scope === 'global' ? 'Ver este expediente' : 'Ver toda la oficina', 'tp-btn');
    scopeBtn.type = 'button';
    scopeBtn.setAttribute('data-tp-scope', scope);
    scopeBtn.disabled = isBusy() || (scope === 'global' && !canUseCaseScope());
    scopeBtn.addEventListener('click', () => {
      if (scope === 'global' && !canUseCaseScope()) return;
      scope = scope === 'global' ? 'case' : 'global';
      void load();
    });
    const refreshBtn = el('button', isBusy() ? 'Actualizando…' : 'Actualizar', 'tp-btn');
    refreshBtn.type = 'button';
    refreshBtn.setAttribute('data-tp-refresh', 'true');
    refreshBtn.disabled = isBusy();
    refreshBtn.addEventListener('click', () => { void load(); });
    headerActions.append(scopeBtn, refreshBtn);
    header.append(titleWrap, headerActions);
    tray.append(header);

    // Filters: Todo, PPP, Borradores, Consejo v2 — counts always match the exact rendered cards per filter
    const filtersBar = el('div', undefined, 'tp-filters');
    filtersBar.setAttribute('role', 'group');
    filtersBar.setAttribute('aria-label', 'Filtrar pendientes');
    const allItems = Array.isArray(data?.items) ? data.items : [];
    for (const f of TU_PALABRA_FILTERS) {
      const kCount = f.id === 'all' ? allItems.length : allItems.filter(item => item.kind === f.id).length;
      const btn = el('button', `${f.label} (${kCount})`, 'tp-filter-btn');
      btn.type = 'button';
      btn.setAttribute('data-tp-filter', f.id);
      btn.setAttribute('aria-pressed', String(filter === f.id));
      btn.addEventListener('click', () => {
        filter = f.id;
        paint();
      });
      filtersBar.append(btn);
    }
    tray.append(filtersBar);

    const statusLine = el('p', notice, 'tp-status');
    statusLine.setAttribute('role', 'status');
    tray.append(statusLine);

    const items = filteredItems();
    const list = el('div', undefined, 'tp-list');
    const renderCard = item => {
      const card = el('article', undefined, 'tp-card');
      card.setAttribute('data-tp-item', item.item_id);
      card.setAttribute('data-kind', item.kind);
      card.setAttribute('data-status', item.status || 'pending');

      const meta = el('div', undefined, 'tp-card-meta');
      const kindPill = el('span', KIND_LABELS[item.kind] || item.kind, `tp-pill tp-pill-${item.kind}`);
      const casePill = el('span', formatCaseLabel(item, getCaseLabel));
      const statePill = el('span', STATUS_LABELS[item.status] || item.status || 'Pendiente', 'tp-pill');
      meta.append(kindPill, casePill, statePill);
      if (item.kind === 'council' && item.council_mode) {
        meta.append(el('span', item.council_mode === 'milestone' ? 'Hito · 3 modelos' : 'Rutina · 1 revisión', 'tp-pill'));
      }
      card.append(meta);

      card.append(el('h4', item.title || 'Pendiente de Dirección'));
      if (item.summary) card.append(el('p', item.summary));

      let draftLink = null;
      if (item.kind === 'draft' && item.draft) {
        const builtDraft = buildYellowDraftElements(item.draft, {doc, interactive: item.status !== 'rejected'});
        if (builtDraft) {
          card.append(builtDraft.box);
          draftLink = builtDraft.actionLink;
        }
      }

      const modelsLine = formatModelsLine(item);
      if (modelsLine) {
        card.append(el('div', 'Modelos del dictamen: ' + modelsLine, 'tp-models'));
      }

      const receiptLabel = formatReceiptStatus(item);
      const receiptRow = el('div', undefined, 'tp-receipt');
      const receiptPill = el('span', receiptLabel, receiptLabel === 'Aviso de hito enviado' ? 'tp-pill tp-pill-milestone' : 'tp-pill');
      receiptPill.setAttribute('data-tp-receipt-status', receiptLabel);
      receiptRow.append(receiptPill);
      if (item.receipt?.receipt_id) {
        receiptRow.append(el('small', 'Recibo: ' + item.receipt.receipt_id));
      }
      if (item.receipt?.decision_note) {
        receiptRow.append(el('small', 'Nota: ' + item.receipt.decision_note));
      }
      card.append(receiptRow);

      const actions = el('div', undefined, 'tp-actions');
      if (item.kind === 'ppp') {
        const openPppBtn = el('button', 'Ir al PPP (confirmar con llave)', 'tp-btn tp-btn-primary');
        openPppBtn.type = 'button';
        openPppBtn.setAttribute('data-tp-open-ppp', item.proposal_id || item.item_id);
        openPppBtn.addEventListener('click', () => { onOpenPpp?.(item); });
        actions.append(openPppBtn);
      } else {
        if (draftLink) {
          actions.append(draftLink);
        }
        if (item.kind === 'council') {
          const msBtn = el('button', 'Pedir Consejo completo (3 modelos en paralelo)', 'tp-btn tp-btn-milestone');
          msBtn.type = 'button';
          msBtn.setAttribute('data-tp-milestone', item.session_id || item.item_id);
          msBtn.disabled = isBusy() || !canWrite();
          msBtn.addEventListener('click', () => { void runMilestone(item); });
          actions.append(msBtn);
          if (typeof onOpenCouncil === 'function') {
            const viewCouncilBtn = el('button', 'Ver detalle en Consejo', 'tp-btn');
            viewCouncilBtn.type = 'button';
            viewCouncilBtn.addEventListener('click', () => { onOpenCouncil(item); });
            actions.append(viewCouncilBtn);
          }
        }
        if (item.status === 'pending') {
          const approveBtn = el('button', item.kind === 'draft' ? 'Aprobar borrador' : 'Aprobar', 'tp-btn tp-btn-primary');
          approveBtn.type = 'button';
          approveBtn.setAttribute('data-tp-decide', 'approved');
          approveBtn.disabled = isBusy() || !canWrite();
          approveBtn.addEventListener('click', () => { void decide(item, 'approved'); });

          const rejectBtn = el('button', item.kind === 'draft' ? 'Descartar' : 'Pedir ajuste', 'tp-btn');
          rejectBtn.type = 'button';
          rejectBtn.setAttribute('data-tp-decide', 'rejected');
          rejectBtn.disabled = isBusy() || !canWrite();
          rejectBtn.addEventListener('click', () => { void decide(item, 'rejected'); });

          const resolveBtn = el('button', 'Marcar resuelto', 'tp-btn');
          resolveBtn.type = 'button';
          resolveBtn.setAttribute('data-tp-decide', 'resolved');
          resolveBtn.disabled = isBusy() || !canWrite();
          resolveBtn.addEventListener('click', () => { void decide(item, 'resolved'); });

          actions.append(approveBtn, rejectBtn, resolveBtn);
        }
      }
      if (actions.children.length) card.append(actions);
      return card;
    };

    if (!items.length) {
      list.append(el('p', data ? 'No hay elementos en esta vista.' : 'Consultando tus pendientes…', 'tp-status'));
    } else {
      const pendingItems = items.filter(i => (i.status || 'pending') === 'pending');
      const resolvedItems = items.filter(i => (i.status || 'pending') !== 'pending');
      if (resolvedItems.length > 0) {
        if (pendingItems.length > 0) {
          const pHead = el('h4', `Pendientes (${pendingItems.length})`, 'tp-group-title');
          pHead.setAttribute('data-tp-group', 'pending');
          list.append(pHead);
          for (const item of pendingItems) list.append(renderCard(item));
        }
        const rHead = el('h4', `Resueltos / con ajuste (${resolvedItems.length})`, 'tp-group-title');
        rHead.setAttribute('data-tp-group', 'resolved');
        list.append(rHead);
        for (const item of resolvedItems) list.append(renderCard(item));
      } else {
        for (const item of pendingItems) list.append(renderCard(item));
      }
    }

    tray.append(list);
    container.append(tray);
  }

  async function load() {
    if (disposed) return false;
    const own = ++loadEpoch;
    loading = true;
    if (!forbidden) {
      notice = 'Consultando «Tu Palabra»…';
      paint();
    }
    try {
      const qs = scope === 'global' ? '?scope=global' : '';
      const reqOpts = scope === 'case' && getCase() ? {method: 'GET', caseId: getCase()} : {method: 'GET'};
      const out = await request('/tu-palabra' + qs, reqOpts);
      if (disposed || own !== loadEpoch) return false;
      if (!out || out.ok !== true || !Array.isArray(out.items)) {
        throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
      }
      forbidden = false;
      activeCaseId = getCase() || activeCaseId;
      data = out;
      notice = '';
      try { onCountChange(out.counts?.pending || 0, {forbidden: false, counts: out.counts}); } catch {}
      return true;
    } catch (err) {
      if (disposed || own !== loadEpoch) return false;
      if (isForbiddenError(err)) {
        hideForbidden();
        return false;
      }
      notice = 'No se pudo consultar «Tu Palabra» ahora. Tus recibos guardados se conservan.';
      return false;
    } finally {
      if (!disposed && own === loadEpoch) {
        loading = false;
        if (!forbidden) paint();
      }
    }
  }

  async function decide(item, decision, note = '') {
    if (disposed || mutating || forbidden || !canWrite() || !item?.item_id) return false;
    const own = ++mutationEpoch;
    const prev = pendingDecisions.get(item.item_id);
    const sameAttempt = prev && prev.decision === decision && (prev.note || '') === (note || '');
    const attempt = sameAttempt ? prev : {
      request_id: uuid(),
      decision,
      note: note || '',
      expected_revision: item.revision,
      expected_updated_at: item.updated_at || item.receipt?.updated_at || null
    };
    pendingDecisions.set(item.item_id, attempt);
    mutating = true;
    notice = 'Guardando tu decisión…';
    paint();
    try {
      const out = await request('/tu-palabra/decide', {
        method: 'POST',
        body: {
          request_id: attempt.request_id,
          ...(item.case_id ? {case_id: item.case_id} : {}),
          item_id: item.item_id,
          decision,
          ...(attempt.note ? {note: attempt.note} : {}),
          ...(attempt.expected_revision !== undefined ? {expected_revision: attempt.expected_revision} : {}),
          ...(attempt.expected_updated_at ? {expected_updated_at: attempt.expected_updated_at} : {})
        }
      });
      if (disposed || own !== mutationEpoch) return false;
      if (out?.ok !== true) throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      pendingDecisions.delete(item.item_id);
      notice = 'Decisión guardada con recibo durable.';
      mutating = false;
      try { if (typeof onDecisionSynced === 'function') onDecisionSynced(item, decision, out); } catch {}
      await load();
      return true;
    } catch (err) {
      if (disposed || own !== mutationEpoch) return false;
      const code = err?.code || err?.message || '';
      if (isForbiddenError(err)) {
        pendingDecisions.delete(item.item_id);
        hideForbidden();
        return false;
      }
      if (code === 'already_decided' || code === 'stale_revision' || code === 'conflict' || err?.status === 409) {
        pendingDecisions.delete(item.item_id);
        notice = 'Este pendiente cambió o ya fue decidido. Actualizamos la vista para mostrar el estado real.';
        mutating = false;
        await load();
        return false;
      }
      if (code === 'webauthn_ppp_required') {
        pendingDecisions.delete(item.item_id);
        notice = 'Las propuestas PPP requieren verificación criptográfica WebAuthn en el tablero PPP.';
        return false;
      }
      notice = 'No se pudo confirmar la decisión. Reintentar conservará el mismo identificador sin duplicar.';
      return false;
    } finally {
      if (!disposed && own === mutationEpoch) {
        mutating = false;
        if (!forbidden) paint();
      }
    }
  }

  async function runMilestone(item) {
    if (disposed || mutating || forbidden || !canWrite()) return false;
    const own = ++mutationEpoch;
    const msKey = item?.session_id || item?.item_id || '__default__';
    const prev = pendingMilestones.get(msKey);
    const attempt = prev || {
      request_id: uuid(),
      session_id: item?.session_id || null,
      expected_revision: item?.revision
    };
    pendingMilestones.set(msKey, attempt);
    mutating = true;
    notice = 'Consultando Consejo completo (3 modelos en paralelo)…';
    paint();
    try {
      const payload = {
        request_id: attempt.request_id,
        ...(attempt.session_id ? {session_id: attempt.session_id} : {}),
        ...(attempt.expected_revision !== undefined ? {expected_revision: attempt.expected_revision} : {})
      };
      const out = await request('/council/run-milestone', {
        method: 'POST',
        ...(item?.case_id ? {caseId: item.case_id} : {}),
        body: payload
      });
      if (disposed || own !== mutationEpoch) return false;
      if (out?.ok !== true) throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      pendingMilestones.delete(msKey);
      notice = 'Consejo completo (3 modelos en paralelo) listo.';
      mutating = false;
      await load();
      return true;
    } catch (err) {
      if (disposed || own !== mutationEpoch) return false;
      const code = err?.code || err?.message || '';
      if (isForbiddenError(err)) {
        pendingMilestones.delete(msKey);
        hideForbidden();
        return false;
      }
      if (code === 'stale_revision' || code === 'conflict' || err?.status === 409) {
        pendingMilestones.delete(msKey);
        notice = 'El dictamen cambió mientras se solicitaba. Actualizamos la vista.';
        mutating = false;
        await load();
        return false;
      }
      if (code === 'privacy_tier_blocked') {
        pendingMilestones.delete(msKey);
        notice = 'Un modelo configurado para el Consejo no cumple privacidad para este expediente.';
        return false;
      }
      notice = 'No se pudo confirmar la ejecución del Consejo. Reintentar conservará el mismo identificador.';
      return false;
    } finally {
      if (!disposed && own === mutationEpoch) {
        mutating = false;
        if (!forbidden) paint();
      }
    }
  }

  return {
    open(caseId = null) {
      if (caseId && getCase() && caseId !== getCase()) return false;
      if (caseId && activeCaseId && caseId !== activeCaseId) {
        pendingDecisions.clear();
        pendingMilestones.clear();
      }
      activeCaseId = caseId || getCase() || activeCaseId;
      forbidden = false;
      return load();
    },
    refresh: load,
    decide,
    runMilestone,
    setFilter(next) {
      if (TU_PALABRA_FILTERS.some(f => f.id === next)) {
        filter = next;
        paint();
      }
    },
    getFilter: () => filter,
    isForbidden: () => forbidden,
    getSnapshot: () => (data ? structuredClone(data) : null),
    clear() {
      loadEpoch++;
      mutationEpoch++;
      loading = false;
      mutating = false;
      data = null;
      notice = '';
      activeCaseId = getCase() || null;
      pendingDecisions.clear();
      pendingMilestones.clear();
      forbidden = false;
      container.replaceChildren();
      container.hidden = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      loadEpoch++;
      mutationEpoch++;
      loading = false;
      mutating = false;
      data = null;
      pendingDecisions.clear();
      pendingMilestones.clear();
      container.replaceChildren();
      container.hidden = true;
    }
  };
}

/**
 * Floating Director-only drawer + badge launcher mounted lazily in the 3D office shell
 * after first paint. Completely hidden with zero residue if server returns 403.
 */
export function mountTuPalabraLauncher({
  host = null,
  request,
  getCase = () => null,
  getCaseLabel = null,
  canWrite = () => true,
  onOpenPpp = null,
  onOpenCouncil = null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  if (!doc || typeof request !== 'function') return null;
  const parent = host || doc.body;
  if (!parent) return null;
  ensureStyles(doc);

  let disposed = false;
  let openState = false;
  let launcherHidden = false;
  let ready = false;

  const fab = doc.createElement('button');
  fab.type = 'button';
  fab.className = 'tp-fab';
  fab.hidden = true;
  fab.setAttribute('data-tu-palabra-launcher', 'true');
  fab.setAttribute('aria-expanded', 'false');

  const fabLabel = doc.createElement('span');
  fabLabel.textContent = 'Tu Palabra';
  const fabBadge = doc.createElement('span');
  fabBadge.className = 'tp-badge';
  fabBadge.textContent = '0';
  fab.append(fabLabel, fabBadge);

  const drawer = doc.createElement('aside');
  drawer.className = 'tp-drawer';
  drawer.hidden = true;
  drawer.setAttribute('role', 'region');
  drawer.setAttribute('aria-label', 'Bandeja Tu Palabra');

  const trayHost = doc.createElement('div');
  drawer.append(trayHost);
  parent.append(fab, drawer);

  const tray = mountTuPalabra({
    container: trayHost,
    request,
    getCase,
    getCaseLabel,
    canWrite,
    onOpenPpp,
    onOpenCouncil,
    doc,
    onCountChange: (count, info) => {
      if (disposed) return;
      if (info?.forbidden) {
        ready = false;
        fab.hidden = true;
        drawer.hidden = true;
        openState = false;
        return;
      }
      ready = true;
      fab.hidden = launcherHidden;
      fabBadge.textContent = String(count);
      fabBadge.setAttribute('data-empty', String(count === 0));
    }
  });

  const toggle = () => {
    if (disposed || tray.isForbidden()) return;
    openState = !openState;
    drawer.hidden = !openState;
    fab.setAttribute('aria-expanded', String(openState));
    if (openState) void tray.refresh();
  };
  fab.addEventListener('click', toggle);

  return {
    open() {
      if (disposed || tray.isForbidden()) return false;
      openState = true;
      drawer.hidden = false;
      fab.setAttribute('aria-expanded', 'true');
      return tray.refresh();
    },
    close() {
      openState = false;
      drawer.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
    },
    setLauncherHidden(hidden) {
      launcherHidden = Boolean(hidden);
      if (launcherHidden) {
        openState = false;
        drawer.hidden = true;
        fab.setAttribute('aria-expanded', 'false');
        fab.hidden = true;
      } else if (!disposed && ready && !tray.isForbidden()) {
        fab.hidden = false;
      }
    },
    refresh: () => tray.refresh(),
    clear: () => {
      openState = false;
      drawer.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
      tray.clear();
    },
    onCaseChange(caseId = null) {
      tray.clear();
      if (disposed) return false;
      return tray.open(caseId);
    },
    isForbidden: () => tray.isForbidden(),
    tray,
    dispose() {
      if (disposed) return;
      disposed = true;
      tray.dispose();
      fab.remove();
      drawer.remove();
    }
  };
}
