// M18-04 · Permisos Amarillo (D-04): Borradores reales Gmail con Draft ID + WhatsApp prellenado.
// PROHIBICIÓN ABSOLUTA DE ENVÍO AUTOMÁTICO:
//   - Solo muestra vistas previas, Draft ID real y enlaces seguros (mail.google.com / wa.me)
//     con target="_blank" rel="noopener noreferrer" para que Alejandro dé el clic final.
//   - Lazy-loaded: nunca se importa estáticamente desde office-shell.mjs ni despacho3d/agents.js.

export const GMAIL_NO_AUTO_SEND_LABEL = 'Solo borrador · Sin envío automático';
export const WHATSAPP_NO_AUTO_SEND_LABEL = 'Prellenado · Tú das el clic final';
export const GMAIL_OPEN_CTA_LABEL = 'Abrir en Borradores de Gmail ↗';
export const WHATSAPP_OPEN_CTA_LABEL = 'Abrir WhatsApp prellenado ↗';

export function isSafeGmailDraftUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 1500) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:'
      && parsed.hostname === 'mail.google.com'
      && !parsed.username
      && !parsed.password
      && parsed.hash.startsWith('#drafts');
  } catch {
    return false;
  }
}

export function isSafeWhatsAppUrl(url) {
  if (typeof url !== 'string' || !url || url.length > 12288) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:'
      && parsed.hostname === 'wa.me'
      && !parsed.username
      && !parsed.password
      && /^\/[1-9]\d{9,14}$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function normalizeYellowDraft(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const channel = raw.channel === 'whatsapp' ? 'whatsapp' : 'gmail';
  const draftId = typeof (raw.draft_id || raw.gmail_draft_id) === 'string'
    ? String(raw.draft_id || raw.gmail_draft_id).trim()
    : '';
  const messageId = typeof raw.message_id === 'string' ? raw.message_id.trim() : '';
  const rawGmailUrl = typeof raw.draft_url === 'string' && raw.draft_url.trim()
    ? raw.draft_url.trim()
    : (draftId ? 'https://mail.google.com/mail/u/0/#drafts?compose=' + encodeURIComponent(messageId || draftId) : '');
  const gmailUrl = isSafeGmailDraftUrl(rawGmailUrl) ? rawGmailUrl : null;
  const rawWaUrl = typeof (raw.whatsapp_url || raw.whatsapp_prefilled_url) === 'string'
    ? String(raw.whatsapp_url || raw.whatsapp_prefilled_url).trim()
    : '';
  const whatsappUrl = isSafeWhatsAppUrl(rawWaUrl) ? rawWaUrl : null;
  const preview = String(raw.preview || raw.body || raw.message || '').trim().slice(0, 600);
  async function completeGmail(raw) {
    if (disposed || busy || !canWrite() || !raw) return false;
    const own = ++epoch;
    busy = true;
    notice = 'Completando borrador en Gmail con el mismo folio…';
    paint();
    try {
      const out = await request('/drafts/gmail/complete', {
        method: 'POST',
        body: {
          ...(raw.id ? {draft_record_id: raw.id} : {}),
          ...(raw.request_id ? {request_id: raw.request_id} : {})
        }
      });
      if (disposed || own !== epoch) return false;
      if (out?.ok !== true) throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      busy = false;
      try { if (typeof onDraftUpdated === 'function') onDraftUpdated(out); } catch {}
      await load();
      return true;
    } catch (err) {
      if (disposed || own !== epoch) return false;
      if (isForbiddenError(err)) {
        hideForbidden();
        return false;
      }
      notice = (err?.code || err?.message) === 'gmail_compose_consent_required'
        ? 'Aún falta otorgar el permiso único gmail.compose en Apps Script.'
        : 'No se pudo completar el borrador en Gmail ahora. Intenta de nuevo.';
      return false;
    } finally {
      if (!disposed && own === epoch) {
        busy = false;
        if (!container.hidden) paint();
      }
    }
  }

  return {
    id: String(raw.id || raw.request_id || draftId || ''),
    channel,
    status: String(raw.status || (channel === 'whatsapp' ? 'prefilled_ready' : (draftId ? 'gmail_draft_created' : 'draft_local_pending_consent'))),
    code: typeof raw.code === 'string' ? raw.code : null,
    to: String(raw.to || raw.recipient_label || '').trim(),
    cc: String(raw.cc || '').trim(),
    subject: String(raw.subject || '').trim(),
    phone: String(raw.phone || '').trim(),
    contact_name: String(raw.contact_name || '').trim(),
    recipient_label: String(raw.recipient_label || raw.to || raw.contact_name || raw.phone || '').trim(),
    preview,
    reason: String(raw.reason || '').trim(),
    draft_id: draftId || null,
    draft_url: gmailUrl,
    whatsapp_url: whatsappUrl,
    auto_sent: false
  };
}

/**
 * Construye los nodos DOM seguros (solo textContent + URL allowlist) para mostrar
 * un borrador Amarillo (Gmail o WhatsApp) dentro de «Tu Palabra» o del puesto del autón.
 */
export function buildYellowDraftElements(rawDraft, {doc, interactive = true} = {}) {
  const draft = normalizeYellowDraft(rawDraft);
  if (!draft || !doc) return null;
  const isDiscarded = !interactive || draft.status === 'rejected' || draft.status === 'discarded' || draft.status === 'archived';

  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  const box = el('div', undefined, 'yd-box');
  box.setAttribute('data-yellow-draft', draft.channel);
  box.setAttribute('data-auto-sent', 'false');

  const badgeRow = el('div', undefined, 'yd-badges');
  const safetyLabel = draft.channel === 'gmail' ? GMAIL_NO_AUTO_SEND_LABEL : WHATSAPP_NO_AUTO_SEND_LABEL;
  const safetyPill = el('span', safetyLabel, 'yd-pill yd-pill-safe');
  safetyPill.setAttribute('data-no-auto-send', 'true');
  badgeRow.append(safetyPill);

  if (isDiscarded) {
    const discPill = el('span', 'Descartado · historial', 'yd-pill yd-pill-warn');
    discPill.setAttribute('data-draft-discarded', 'true');
    badgeRow.append(discPill);
  } else if (draft.channel === 'gmail') {
    if (draft.draft_id) {
      const idPill = el('span', `Borrador Gmail · ID ${draft.draft_id}`, 'yd-pill yd-pill-id');
      idPill.setAttribute('data-draft-id', draft.draft_id);
      badgeRow.append(idPill);
    } else {
      const pendingPill = el('span', 'Guardado local · Falta permiso único gmail.compose', 'yd-pill yd-pill-warn');
      pendingPill.setAttribute('data-draft-consent-pending', 'true');
      badgeRow.append(pendingPill);
    }
  }
  box.append(badgeRow);

  const metaLines = el('div', undefined, 'yd-meta');
  if (draft.channel === 'gmail') {
    if (draft.to) metaLines.append(el('div', `Para: ${draft.to}`, 'yd-line'));
    if (draft.cc) metaLines.append(el('div', `CC: ${draft.cc}`, 'yd-line'));
    if (draft.subject) metaLines.append(el('div', `Asunto: ${draft.subject}`, 'yd-line'));
  } else {
    const target = draft.contact_name
      ? (draft.phone ? `${draft.contact_name} (+${draft.phone.replace(/^\+/, '')})` : draft.contact_name)
      : (draft.phone ? `+${draft.phone.replace(/^\+/, '')}` : draft.recipient_label);
    if (target) metaLines.append(el('div', `Destinatario: ${target}`, 'yd-line'));
  }
  if (metaLines.children.length) box.append(metaLines);

  if (draft.preview) {
    const previewEl = el('p', draft.preview, 'yd-preview');
    previewEl.setAttribute('data-draft-preview', 'true');
    box.append(previewEl);
  }

  let actionLink = null;
  if (!isDiscarded) {
    if (draft.channel === 'gmail' && draft.draft_url) {
      const a = el('a', GMAIL_OPEN_CTA_LABEL, 'yd-link yd-link-gmail');
      a.setAttribute('href', draft.draft_url);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.setAttribute('data-open-gmail-draft', draft.draft_id || 'true');
      a.href = draft.draft_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      actionLink = a;
    } else if (draft.channel === 'whatsapp' && draft.whatsapp_url) {
      const a = el('a', WHATSAPP_OPEN_CTA_LABEL, 'yd-link yd-link-wa');
      a.setAttribute('href', draft.whatsapp_url);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.setAttribute('data-open-whatsapp-draft', draft.phone || 'true');
      a.href = draft.whatsapp_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      actionLink = a;
    } else if (draft.channel === 'whatsapp' && draft.preview) {
      const note = el('span', 'Texto largo para enlace wa.me: copia la vista previa para pegarla manualmente en WhatsApp.', 'yd-pill yd-pill-warn');
      note.setAttribute('data-whatsapp-copy-fallback', 'true');
      box.append(note);
    }
  }

  async function completeGmail(raw) {
    if (disposed || busy || !canWrite() || !raw) return false;
    const own = ++epoch;
    busy = true;
    notice = 'Completando borrador en Gmail con el mismo folio…';
    paint();
    try {
      const out = await request('/drafts/gmail/complete', {
        method: 'POST',
        body: {
          ...(raw.id ? {draft_record_id: raw.id} : {}),
          ...(raw.request_id ? {request_id: raw.request_id} : {})
        }
      });
      if (disposed || own !== epoch) return false;
      if (out?.ok !== true) throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      busy = false;
      try { if (typeof onDraftUpdated === 'function') onDraftUpdated(out); } catch {}
      await load();
      return true;
    } catch (err) {
      if (disposed || own !== epoch) return false;
      if (isForbiddenError(err)) {
        hideForbidden();
        return false;
      }
      notice = (err?.code || err?.message) === 'gmail_compose_consent_required'
        ? 'Aún falta otorgar el permiso único gmail.compose en Apps Script.'
        : 'No se pudo completar el borrador en Gmail ahora. Intenta de nuevo.';
      return false;
    } finally {
      if (!disposed && own === epoch) {
        busy = false;
        if (!container.hidden) paint();
      }
    }
  }

  return {draft, box, actionLink};
}

const YELLOW_DRAFTS_CSS = `
.yd-panel{box-sizing:border-box;width:100%;max-width:100%;margin:0 0 18px;padding:14px;border:1px solid #d6d8cb;border-radius:14px;background:#fcfbf6;color:#193c3d;font:14px/1.45 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere}
.yd-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.yd-header h3{margin:0;font-size:16px}
.yd-list{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.yd-card{padding:12px;border:1px solid #dedfd4;border-radius:12px;background:#fff;display:flex;flex-direction:column;gap:8px}
.yd-box{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:10px;background:#f7f8f3;border:1px solid #e1e4d9}
.yd-badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.yd-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600}
.yd-pill-safe{background:#fbf2d8;color:#7a5800}
.yd-pill-id{background:#e7f3ec;color:#1b5e3c;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.yd-pill-warn{background:#fdeee8;color:#8a3b2a}
.yd-meta{display:flex;flex-direction:column;gap:2px;font-size:12px;color:#35565a}
.yd-preview{margin:0;font-size:13px;color:#223837;white-space:pre-wrap}
.yd-actions{display:flex;flex-wrap:wrap;gap:8px}
.yd-link{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:6px 12px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:600;background:#234f4a;color:#fff}
.yd-link-wa{background:#1d6b43;color:#fff}
.yd-status{margin:0 0 8px;font-size:12px;color:#4a605e}
.yd-btn{min-height:34px;padding:5px 10px;border-radius:8px;border:1px solid #bfc6bc;background:#f7f6f0;color:#193c3d;font:inherit;font-size:12px;cursor:pointer}
`;

export function ensureYellowDraftsStyles(doc) {
  if (!doc?.head || typeof doc.querySelector !== 'function') return;
  if (doc.querySelector('style[data-yod-yellow-drafts-css]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-yod-yellow-drafts-css', 'm1804');
  style.textContent = YELLOW_DRAFTS_CSS;
  doc.head.append(style);
}

/**
 * Vista lazy-loaded de Borradores Amarillo en el puesto del autón.
 * Lee GET /drafts/list y permite revisar Draft ID, vista previa y abrir Gmail/WhatsApp
 * de forma 100% manual (0 envío automático).
 */
export function mountYellowDraftsView({
  container,
  request,
  getCase = () => null,
  canWrite = () => true,
  onDraftUpdated = null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  if (!container || !doc || typeof request !== 'function') {
    throw new TypeError('invalid_yellow_drafts_view_configuration');
  }
  ensureYellowDraftsStyles(doc);

  let epoch = 0;
  let disposed = false;
  let busy = false;
  let drafts = [];
  let notice = '';

  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  function paint() {
    if (disposed) return;
    container.replaceChildren();
    const panel = el('section', undefined, 'yd-panel');
    panel.setAttribute('aria-label', 'Borradores Amarillo');
    panel.setAttribute('data-yellow-drafts-panel', 'true');

    const header = el('header', undefined, 'yd-header');
    header.append(el('h3', `Borradores Amarillo (${drafts.length})`));
    const refreshBtn = el('button', busy ? 'Actualizando…' : 'Actualizar', 'yd-btn');
    refreshBtn.type = 'button';
    refreshBtn.setAttribute('data-yd-refresh', 'true');
    refreshBtn.disabled = busy;
    refreshBtn.addEventListener('click', () => { void load(); });
    header.append(refreshBtn);
    panel.append(header);

    const subtitle = el('p', notice || 'Todos los borradores se guardan sin envío automático; tú siempre das el clic final.', 'yd-status');
    subtitle.setAttribute('role', 'status');
    panel.append(subtitle);

    const list = el('div', undefined, 'yd-list');
    if (!drafts.length) {
      list.append(el('p', 'Todavía no hay borradores Amarillo en este expediente.', 'yd-status'));
    } else {
      for (const raw of drafts) {
        const built = buildYellowDraftElements(raw, {doc});
        if (!built) continue;
        const card = el('article', undefined, 'yd-card');
        card.setAttribute('data-yd-card', built.draft.id || built.draft.channel);
        card.setAttribute('data-yd-channel', built.draft.channel);
        card.append(built.box);
        const canCompleteGmail = built.draft.channel === 'gmail'
          && !built.draft.draft_id
          && (built.draft.status === 'draft_local_pending_consent' || built.draft.status === 'uncertain')
          && canWrite();
        if (built.actionLink || canCompleteGmail) {
          const actions = el('div', undefined, 'yd-actions');
          if (built.actionLink) actions.append(built.actionLink);
          if (canCompleteGmail) {
            const completeBtn = el('button', 'Completar en Gmail', 'yd-btn');
            completeBtn.type = 'button';
            completeBtn.disabled = busy;
            completeBtn.setAttribute('data-yd-complete-gmail', built.draft.id || raw.request_id || '');
            completeBtn.addEventListener('click', () => {
              void completeGmail(raw);
            });
            actions.append(completeBtn);
          }
          card.append(actions);
        }
        list.append(card);
      }
    }

    panel.append(list);
    container.append(panel);
  }

  const isForbiddenError = err => Boolean(
    err && (err.status === 403
      || err.code === 'director_only_forbidden'
      || err.code === 'forbidden'
      || err.message === 'director_only_forbidden'
      || err.message === 'forbidden')
  );

  function hideForbidden() {
    drafts = [];
    notice = '';
    container.replaceChildren();
    container.hidden = true;
  }

  async function load() {
    if (disposed) return false;
    const own = ++epoch;
    busy = true;
    notice = 'Consultando borradores del expediente…';
    paint();
    try {
      const out = await request('/drafts/list', {method: 'GET'});
      if (disposed || own !== epoch) return false;
      if (!out || out.ok !== true || !Array.isArray(out.drafts)) {
        throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
      }
      drafts = out.drafts;
      notice = '';
      return true;
    } catch (err) {
      if (disposed || own !== epoch) return false;
      if (isForbiddenError(err)) {
        hideForbidden();
        return false;
      }
      notice = (err?.code || err?.message) === 'human_ui_required'
        ? 'Los borradores Amarillo se revisan desde el puesto en pantalla.'
        : 'No se pudieron consultar los borradores ahora.';
      return false;
    } finally {
      if (!disposed && own === epoch) {
        busy = false;
        if (!container.hidden) paint();
      }
    }
  }

  async function completeGmail(raw) {
    if (disposed || busy || !canWrite() || !raw) return false;
    const own = ++epoch;
    busy = true;
    notice = 'Completando borrador en Gmail con el mismo folio…';
    paint();
    try {
      const out = await request('/drafts/gmail/complete', {
        method: 'POST',
        body: {
          ...(raw.id ? {draft_record_id: raw.id} : {}),
          ...(raw.request_id ? {request_id: raw.request_id} : {})
        }
      });
      if (disposed || own !== epoch) return false;
      if (out?.ok !== true) throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      busy = false;
      try { if (typeof onDraftUpdated === 'function') onDraftUpdated(out); } catch {}
      await load();
      return true;
    } catch (err) {
      if (disposed || own !== epoch) return false;
      if (isForbiddenError(err)) {
        hideForbidden();
        return false;
      }
      notice = (err?.code || err?.message) === 'gmail_compose_consent_required'
        ? 'Aún falta otorgar el permiso único gmail.compose en Apps Script.'
        : 'No se pudo completar el borrador en Gmail ahora. Intenta de nuevo.';
      return false;
    } finally {
      if (!disposed && own === epoch) {
        busy = false;
        if (!container.hidden) paint();
      }
    }
  }

  return {
    open(caseId = null) {
      if (caseId && getCase() && caseId !== getCase()) return false;
      container.hidden = false;
      return load();
    },
    refresh: load,
    setDrafts(list) {
      drafts = Array.isArray(list) ? list : [];
      container.hidden = false;
      paint();
    },
    getDrafts: () => drafts.map(d => ({...d})),
    canWrite,
    clear() {
      epoch++;
      busy = false;
      drafts = [];
      notice = '';
      container.replaceChildren();
      container.hidden = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch++;
      busy = false;
      drafts = [];
      container.replaceChildren();
      container.hidden = true;
    }
  };
}
