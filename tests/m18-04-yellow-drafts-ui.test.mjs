import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  GMAIL_NO_AUTO_SEND_LABEL,
  WHATSAPP_NO_AUTO_SEND_LABEL,
  GMAIL_OPEN_CTA_LABEL,
  WHATSAPP_OPEN_CTA_LABEL,
  isSafeGmailDraftUrl,
  isSafeWhatsAppUrl,
  buildYellowDraftElements,
  mountYellowDraftsView
} from '../despacho3d/yellow-drafts-view.mjs';
import {mountTuPalabra} from '../despacho3d/tu-palabra.mjs';
import {createFastLaneClient, FastLaneError} from '../despacho3d/fast-lane.mjs';
import {PANEL_REGISTRY} from '../despacho3d/panel-loader.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.className = '';
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.type = '';
      this.href = '';
      this.target = '';
      this.rel = '';
      this.parentNode = null;
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map(c => c.textContent).join(' ');
    }
    set textContent(v) {
      this._text = String(v ?? '');
      if (this.children.length) this.children = [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    append(...nodes) {
      for (const n of nodes) {
        if (n && typeof n === 'object') {
          n.parentNode = this;
          this.children.push(n);
        }
      }
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      this.append(...nodes);
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter(x => x !== this);
        this.parentNode = null;
      }
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    click() {
      if (this.disabled) return;
      for (const fn of this.listeners.get('click') || []) fn({preventDefault() {}, target: this});
    }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) c.findAll(pred, out);
      return out;
    }
    querySelectorAll(sel) {
      const mAttr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (mAttr) return this.findAll(el => mAttr[2] !== undefined ? el.getAttribute(mAttr[1]) === mAttr[2] : el.getAttribute(mAttr[1]) !== null);
      const mTagAttr = /^([a-z0-9]+)\[([^=\]]+)(?:="([^"]*)")?\]$/i.exec(sel);
      if (mTagAttr) return this.findAll(el => el.tagName === mTagAttr[1].toUpperCase() && (mTagAttr[3] !== undefined ? el.getAttribute(mTagAttr[2]) === mTagAttr[3] : el.getAttribute(mTagAttr[2]) !== null));
      if (sel.startsWith('.')) return this.findAll(el => el.className.split(/\s+/).includes(sel.slice(1)));
      return this.findAll(el => el.tagName === sel.toUpperCase());
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }
  const head = new El('head');
  const body = new El('body');
  return {
    doc: {
      head,
      body,
      createElement: tag => new El(tag),
      querySelector: sel => head.querySelector(sel) || body.querySelector(sel),
      querySelectorAll: sel => [...head.querySelectorAll(sel), ...body.querySelectorAll(sel)]
    }
  };
}

function makeFakeToken(claims) {
  const body = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return `${body}.${'a'.repeat(64)}`;
}

// ============================================================================
// 1. Validadores de URL segura + render de Gmail (Draft ID) y WhatsApp (wa.me)
// ============================================================================
test('1. Validadores URL mail.google.com/wa.me y render seguro en yellow-drafts-view.mjs (Draft ID visible, sin envío automático, fallback honesto)', async () => {
  assert.equal(isSafeGmailDraftUrl('https://mail.google.com/mail/u/0/#drafts?compose=msg-123'), true);
  assert.equal(isSafeGmailDraftUrl('javascript:alert(1)'), false);
  assert.equal(isSafeGmailDraftUrl('https://evil.example/#drafts?compose=1'), false);
  assert.equal(isSafeGmailDraftUrl('http://mail.google.com/mail/u/0/#drafts'), false);

  assert.equal(isSafeWhatsAppUrl('https://wa.me/526621234567?text=Hola'), true);
  assert.equal(isSafeWhatsAppUrl('javascript:alert(1)'), false);
  assert.equal(isSafeWhatsAppUrl('https://evil.example/526621234567'), false);
  assert.equal(isSafeWhatsAppUrl('https://wa.me/not-a-number'), false);

  const {doc} = makeDom();
  const host = doc.createElement('div');
  doc.body.append(host);

  const sampleDrafts = [
    {
      id: 'gmail-1',
      channel: 'gmail',
      status: 'gmail_draft_created',
      to: 'socio@ejemplo.mx',
      cc: 'contabilidad@aurumarquitectos.com',
      subject: 'Seguimiento financiero HMO Sur',
      body: 'Estimado socio, adjunto borrador para su visto bueno.',
      draft_id: 'r-gmail-991',
      message_id: 'msg-991',
      draft_url: 'https://mail.google.com/mail/u/0/#drafts?compose=msg-991',
      auto_sent: false
    },
    {
      id: 'gmail-pending',
      channel: 'gmail',
      status: 'draft_local_pending_consent',
      code: 'gmail_compose_consent_required',
      to: 'notaria@ejemplo.mx',
      subject: 'Documentación pendiente',
      body: 'Borrador guardado en local esperando autorización gmail.compose.',
      draft_id: null,
      draft_url: null,
      auto_sent: false
    },
    {
      id: 'wa-1',
      channel: 'whatsapp',
      status: 'prefilled_ready',
      phone: '526622109876',
      contact_name: 'Ing. Roberto Salazar',
      message: 'Hola Roberto, ¿confirmamos entrega mañana 10:00?',
      whatsapp_url: 'https://wa.me/526622109876?text=Hola%20Roberto%2C%20%C2%BFconfirmamos%20entrega%20ma%C3%B1ana%2010%3A00%3F',
      auto_sent: false
    }
  ];

  const view = mountYellowDraftsView({
    container: host,
    doc,
    getCase: () => 'caso-hmo',
    request: async path => {
      assert.equal(path, '/drafts/list');
      return {ok: true, case_id: 'caso-hmo', count: sampleDrafts.length, drafts: sampleDrafts};
    }
  });

  await view.open('caso-hmo');
  assert.equal(host.querySelectorAll('.yd-card').length, 3);

  // Gmail card con Draft ID visible y enlace seguro a mail.google.com
  const gmailIdEl = host.querySelector('[data-draft-id="r-gmail-991"]');
  assert.ok(gmailIdEl, 'Debe mostrar Draft ID visible');
  assert.match(gmailIdEl.textContent, /r-gmail-991/);
  assert.match(host.textContent, new RegExp(GMAIL_NO_AUTO_SEND_LABEL));
  assert.match(host.textContent, /socio@ejemplo\.mx/);
  assert.match(host.textContent, /Seguimiento financiero HMO Sur/);

  const gmailLink = host.querySelector('a[data-open-gmail-draft="r-gmail-991"]');
  assert.ok(gmailLink, 'Debe mostrar enlace seguro Abrir en Borradores de Gmail');
  assert.equal(gmailLink.textContent, GMAIL_OPEN_CTA_LABEL);
  assert.equal(gmailLink.getAttribute('href'), 'https://mail.google.com/mail/u/0/#drafts?compose=msg-991');
  assert.equal(gmailLink.getAttribute('target'), '_blank');
  assert.equal(gmailLink.getAttribute('rel'), 'noopener noreferrer');

  // Gmail pendiente de consentimiento: aviso honesto y 0 enlaces rotos
  const pendingBadge = host.querySelector('[data-draft-consent-pending="true"]');
  assert.ok(pendingBadge, 'Debe avisar honestamente cuando falta permiso gmail.compose');
  assert.match(pendingBadge.textContent, /gmail\.compose/);

  // WhatsApp card con enlace wa.me y etiqueta sin envío automático
  assert.match(host.textContent, new RegExp(WHATSAPP_NO_AUTO_SEND_LABEL));
  assert.match(host.textContent, /Ing\. Roberto Salazar/);
  const waLink = host.querySelector('a[data-open-whatsapp-draft="526622109876"]');
  assert.ok(waLink, 'Debe mostrar enlace seguro Abrir WhatsApp prellenado');
  assert.equal(waLink.textContent, WHATSAPP_OPEN_CTA_LABEL);
  assert.match(waLink.getAttribute('href'), /^https:\/\/wa\.me\/526622109876\?text=/);
  assert.equal(waLink.getAttribute('target'), '_blank');
  assert.equal(waLink.getAttribute('rel'), 'noopener noreferrer');

  // Enlaces inseguros (XSS javascript:) jamás se renderizan
  const unsafeGmail = buildYellowDraftElements({
    channel: 'gmail',
    to: 'a@b.com',
    subject: 'Test',
    preview: 'Body',
    draft_id: null,
    draft_url: 'javascript:alert(1)'
  }, {doc});
  assert.equal(unsafeGmail.actionLink, null);

  const unsafeWa = buildYellowDraftElements({
    channel: 'whatsapp',
    phone: '526621234567',
    preview: 'Hola',
    whatsapp_url: 'javascript:alert(1)'
  }, {doc});
  assert.equal(unsafeWa.actionLink, null);

  view.dispose();
});

// ============================================================================
// 2. Integración en Bandeja «Tu Palabra» (tu-palabra.mjs) con enlaces seguros
// ============================================================================
test('2. Bandeja Tu Palabra renderiza Borradores Gmail (Draft ID + mail.google.com) y WhatsApp (wa.me) con target=_blank rel=noopener noreferrer', async () => {
  const {doc} = makeDom();
  const host = doc.createElement('div');
  doc.body.append(host);

  const inbox = {
    ok: true,
    counts: {total: 2, pending: 2, by_kind: {ppp: 0, draft: 2, council: 0}},
    items: [
      {
        item_id: 'draft:gmail:gmail-1',
        kind: 'draft',
        case_id: 'caso-hmo',
        case_label: 'HMO Sur',
        title: 'Borrador Gmail: Cotización actualizada',
        summary: 'Lista para revisión de Dirección.',
        severity: 'routine',
        status: 'pending',
        draft: {
          channel: 'gmail',
          to: 'cliente@ejemplo.mx',
          subject: 'Cotización actualizada',
          preview: 'Comparto actualización de alcances.',
          draft_id: 'r-tp-777',
          gmail_draft_id: 'r-tp-777',
          draft_url: 'https://mail.google.com/mail/u/0/#drafts?compose=r-tp-777',
          auto_sent: false
        },
        receipt: {receipt_id: 'tp-rcpt-1', external_notified: false, external_reason: 'in_app_only_routine'}
      },
      {
        item_id: 'draft:whatsapp:wa-1',
        kind: 'draft',
        case_id: 'caso-hmo',
        case_label: 'HMO Sur',
        title: 'Borrador WhatsApp: Arq. Elena',
        summary: 'Confirmar planos.',
        severity: 'routine',
        status: 'pending',
        draft: {
          channel: 'whatsapp',
          phone: '526625551234',
          contact_name: 'Arq. Elena',
          preview: 'Hola Elena, ¿me confirmas los planos?',
          whatsapp_url: 'https://wa.me/526625551234?text=Hola%20Elena',
          auto_sent: false
        },
        receipt: {receipt_id: 'tp-rcpt-2', external_notified: false, external_reason: 'in_app_only_routine'}
      }
    ]
  };

  const tray = mountTuPalabra({
    container: host,
    doc,
    getCase: () => 'caso-hmo',
    request: async () => inbox
  });

  await tray.open('caso-hmo');
  assert.ok(host.querySelector('[data-draft-id="r-tp-777"]'));
  assert.match(host.textContent, new RegExp(GMAIL_NO_AUTO_SEND_LABEL));
  assert.match(host.textContent, new RegExp(WHATSAPP_NO_AUTO_SEND_LABEL));

  const gLink = host.querySelector('a[data-open-gmail-draft="r-tp-777"]');
  assert.equal(gLink.getAttribute('href'), 'https://mail.google.com/mail/u/0/#drafts?compose=r-tp-777');
  assert.equal(gLink.getAttribute('target'), '_blank');
  assert.equal(gLink.getAttribute('rel'), 'noopener noreferrer');

  const wLink = host.querySelector('a[data-open-whatsapp-draft="526625551234"]');
  assert.equal(wLink.getAttribute('href'), 'https://wa.me/526625551234?text=Hola%20Elena');
  assert.equal(wLink.getAttribute('target'), '_blank');
  assert.equal(wLink.getAttribute('rel'), 'noopener noreferrer');

  tray.dispose();
});

// ============================================================================
// 3. Cliente fast-lane.mjs (listDrafts/createGmailDraft/createWhatsAppDraft),
//    carga diferida, 0/16 (+0/22) archivos PR #398 y agents.js = 470 B
// ============================================================================
test('3. fast-lane.mjs client, registro lazy, 0 archivos PR #398 tocados y despacho3d/agents.js intacto en 470 B', async () => {
  const now = Date.now();
  const token = makeFakeToken({v: 1, case_id: 'caso-hmo', sub: 'direccion@aurum.test', channel: 'human_ui', iat: now, exp: now + 300_000});
  const seen = [];
  let rejectAutoSend = false;

  const client = createFastLaneClient({
    channel: 'human_ui',
    mint: async () => ({ok: true, case_id: 'caso-hmo', token, endpoint: 'https://yod-cloud.onrender.com', expires_at: now + 300_000, channel: 'human_ui'}),
    fetchImpl: async (url, init) => {
      seen.push({url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : null});
      if (rejectAutoSend) {
        return new Response(JSON.stringify({ok: false, error: 'auto_send_forbidden'}), {status: 403, headers: {'Content-Type': 'application/json'}});
      }
      if (url.endsWith('/drafts/list')) {
        return new Response(JSON.stringify({ok: true, case_id: 'caso-hmo', count: 0, drafts: []}), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
      if (url.endsWith('/drafts/gmail')) {
        return new Response(JSON.stringify({ok: true, draft_id: 'r-fl-1', draft_url: 'https://mail.google.com/mail/u/0/#drafts?compose=r-fl-1', auto_sent: false}), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
      if (url.endsWith('/drafts/whatsapp')) {
        return new Response(JSON.stringify({ok: true, whatsapp_url: 'https://wa.me/526621234567?text=Hola', auto_sent: false}), {status: 200, headers: {'Content-Type': 'application/json'}});
      }
      return new Response('{}', {status: 404});
    }
  });

  const listed = await client.listDrafts('caso-hmo');
  assert.equal(listed.ok, true);
  assert.match(seen.at(-1).url, /\/drafts\/list$/);
  assert.equal(seen.at(-1).method, 'GET');

  const gmail = await client.createGmailDraft('caso-hmo', {
    request_id: 'req-ui-g1',
    to: 'socio@ejemplo.mx',
    subject: 'Prueba',
    body: 'Solo borrador'
  });
  assert.equal(gmail.ok, true);
  assert.equal(gmail.draft_id, 'r-fl-1');
  assert.equal(gmail.auto_sent, false);
  assert.match(seen.at(-1).url, /\/drafts\/gmail$/);

  const wa = await client.createWhatsAppDraft('caso-hmo', {
    request_id: 'req-ui-w1',
    phone: '+52 662 123 4567',
    message: 'Hola'
  });
  assert.equal(wa.ok, true);
  assert.match(wa.whatsapp_url, /^https:\/\/wa\.me\/526621234567\?text=/);
  assert.equal(wa.auto_sent, false);
  assert.match(seen.at(-1).url, /\/drafts\/whatsapp$/);

  rejectAutoSend = true;
  await assert.rejects(
    client.createGmailDraft('caso-hmo', {to: 'a@b.com', subject: 'X', body: 'Y', auto_send: true}),
    err => err instanceof FastLaneError && err.code === 'auto_send_forbidden' && err.status === 403
  );

  // Registro lazy en panel-loader.mjs y carga diferida en agent-workspace-core.mjs
  assert.equal(PANEL_REGISTRY['yellow-drafts']?.module, './yellow-drafts-view.mjs?v=m1804');
  const shellSrc = readFileSync(join(ROOT, 'despacho3d', 'office-shell.mjs'), 'utf8');
  assert.equal(/^\s*import\s+.*yellow-drafts-view\.mjs/m.test(shellSrc), false, 'office-shell.mjs NO debe importar estáticamente yellow-drafts-view.mjs');
  const wsSrc = readFileSync(join(ROOT, 'despacho3d', 'agent-workspace-core.mjs'), 'utf8');
  assert.match(wsSrc, /createLazyPanel\('\.\/yellow-drafts-view\.mjs\?v=m1804'/);

  // Invariante: despacho3d/agents.js intacto en 470 B exactos
  assert.equal(statSync(join(ROOT, 'despacho3d', 'agents.js')).size, 470, 'despacho3d/agents.js debe permanecer intacto en 470 B');

  // Invariante: 0 archivos de Sala de Edición (PR #398) tocados
  const pr398Files = new Set([
    'architecture-impact.json',
    'docs/Guia_Sala_YOD_OS.md',
    'mercado/hermosillo-2020-2030/index.html',
    'obra-app/index.html',
    'obra.html',
    'os/adapters/marketing.js',
    'os/app.js',
    'os/despacho-section.js',
    'os/embudo-estado.js',
    'os/embudo-pila.css',
    'os/embudo-pila.js',
    'os/index.html',
    'os/shell.js',
    'os/ui-chrome.js',
    'os/versiones.json',
    'os/yod-cargador.js',
    'tablero.html',
    'tests/embudo-estado.test.cjs',
    'tests/embudo-sala.test.cjs',
    'track-alysa.html',
    'track-codesarrollos.html',
    'track-maria.html'
  ]);
  const changed = execFileSync('git', ['diff', '--name-only', 'origin/main'], {cwd: ROOT, encoding: 'utf8'})
    .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const overlap = changed.filter(f => pr398Files.has(f));
  assert.deepEqual(overlap, [], `Ningún archivo de PR #398 debe tocarse: ${overlap.join(', ')}`);
});
