// M18-01 · Panel "Motores y Presupuesto" para Dirección (.admin-only, carga diferida).
// Opera exclusivamente con credenciales 'human_ui' y nunca expone llaves de API.
import {createFastLaneClient} from '../despacho3d/fast-lane.mjs?v=m1705';
import {
  PRESET_META,
  PROVIDER_LABELS,
  formatMicroUsd,
  formatTariffHint,
  computeBudgetMeterModel
} from '../despacho3d/model-selector.mjs?v=m1802';

const MOTORES_FALLBACK_CSS = `
.motores-section{padding-bottom:96px}
.motores-panel{background:var(--card,#fff);border:1px solid var(--hairline,#e5e0d5);border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:16px;color:var(--ink,#17140f)}
.motores-status-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:space-between}
.motores-status{margin:0;font-size:13px;color:var(--muted,#6a6258)}
.motores-block h3,.motores-providers h3{margin:0 0 8px;font-size:14px;color:var(--ink,#17140f)}
.motores-provider-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}
.motores-provider-chip{border:1px solid var(--hairline,#e5e0d5);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:2px;background:var(--paper,#f6f3ed);color:var(--ink,#17140f)}
.motores-provider-chip.is-ok{border-color:#2e7d32}
.motores-provider-chip.is-off{opacity:.72}
.motores-provider-chip small{font-size:11px;color:var(--muted,#6a6258)}
.motores-preset-row,.motores-case-row,.motores-budget-row,.motores-passkey-row{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end}
.motores-lanes-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-bottom:10px}
.motores-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#6a6258)}
.motores-panel select,.motores-panel input,.motores-panel textarea{padding:8px 10px;border-radius:8px;border:1px solid var(--hairline,#d8d1c4);background:var(--card,#fff);color:var(--ink,#17140f);font:inherit;font-size:13px}
.motores-panel select:focus,.motores-panel input:focus,.motores-panel textarea:focus{outline:2px solid #2b6b58;outline-offset:1px}
.motores-btn{padding:8px 14px;border-radius:8px;border:1px solid var(--hairline,#d8d1c4);background:var(--paper,#f6f3ed);color:var(--ink,#17140f);cursor:pointer;font-size:13px;font-weight:500}
.motores-btn.is-active,.motores-btn-primary{background:#2b6b58;color:#fff;border-color:#2b6b58}
.motores-btn:disabled{opacity:.5;cursor:not-allowed}
.motores-spend-line{margin:8px 0 0;font-size:12px;color:var(--muted,#6a6258)}
`;

function ensureMotoresStyles(doc) {
  if (!doc?.head || typeof doc.querySelector !== 'function') return;
  if (doc.querySelector('style[data-yod-motores-css]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-yod-motores-css', 'm1802');
  style.textContent = MOTORES_FALLBACK_CSS;
  doc.head.append(style);
}

function isCaseReadyForModels(c) {
  return Boolean(c && typeof c.case_id === 'string' && c.record_only !== true && c.can_enqueue !== false && c.agent_ready !== false);
}

export const LANE_LABELS = Object.freeze([
  {id: 'fast_chat', label: 'Chat rápido'},
  {id: 'deep_goals', label: 'Objetivos profundos'},
  {id: 'voice_live', label: 'Voz Live (tiempo real)'},
  {id: 'council', label: 'Consejo (general)'},
  {id: 'computer_use', label: 'Uso de computadora'},
  {id: 'presentations', label: 'Presentaciones / Docs'},
  {id: 'pdf_ocr', label: 'Lectura PDF / OCR'}
]);

export const COUNCIL_ROLE_LABELS = Object.freeze([
  {id: 'development', label: 'Consejo · Desarrollo'},
  {id: 'market', label: 'Consejo · Mercado'},
  {id: 'capital', label: 'Consejo · Capital'},
  {id: 'operations', label: 'Consejo · Operación'},
  {id: 'critic', label: 'Consejo · Crítico'}
]);

export function bytesToBase64(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function bytesToBase64Url(input) {
  return bytesToBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str)) throw new Error('invalid_webauthn_options');
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function summarizeProviderHealth(providers = {}) {
  return Object.values(providers || {}).map(item => ({
    provider: item.provider,
    label: PROVIDER_LABELS[item.provider] || item.provider,
    configured: item.configured === true,
    privacyLabel: item.privacy_tier === 'enterprise_zero_retention' ? 'Cero retención' : 'Plan público (bloqueado en privados)'
  }));
}

export function mountMotoresPresupuesto({
  container,
  transport = null,
  getTransport = null,
  clientFactory = null,
  createCredential = null,
  clipboard = null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  if (!container || !doc) throw new Error('container_required');
  ensureMotoresStyles(doc);
  let disposed = false;
  let retryTimer = null;
  let retryAttempt = 0;
  let loadEpoch = 0;
  const RETRY_DELAYS_MS = [900, 1800, 3000];
  const resolveTransport = () => (typeof getTransport === 'function' ? getTransport() : null) || transport;
  const clearRetry = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };
  const state = {
    cases: [],
    selectedCaseId: null,
    loadedCaseId: null,
    pendingCaseId: null,
    loadError: false,
    data: null,
    caseBilling: new Map(),
    status: 'Listo para consultar.',
    saving: false,
    enrolling: false,
    deviceLabel: '',
    passkeyStatus: '',
    passkeyJson: ''
  };
  const isDataSynced = () => Boolean(
    state.data
    && state.selectedCaseId
    && state.loadedCaseId === state.selectedCaseId
    && !state.loadError
    && (!state.pendingCaseId || state.pendingCaseId === state.loadedCaseId)
  );

  const clientCache = new Map();
  function clientForCase(caseId) {
    if (clientCache.has(caseId)) return clientCache.get(caseId);
    const client = typeof clientFactory === 'function'
      ? clientFactory(caseId)
      : createFastLaneClient({
          channel: 'human_ui',
          mint: p => {
            const tr = resolveTransport();
            if (!tr || typeof tr.mintFastSession !== 'function') throw new Error('session_pending');
            return tr.mintFastSession({case_id: p.case_id, channel: 'human_ui'});
          }
        });
    clientCache.set(caseId, client);
    return client;
  }

  const root = doc.createElement('div');
  root.className = 'motores-panel';

  const statusRow = doc.createElement('div');
  statusRow.className = 'motores-status-row';
  const statusLine = doc.createElement('p');
  statusLine.className = 'motores-status';
  statusLine.setAttribute('role', 'status');
  const retryBtn = doc.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'motores-btn motores-retry-btn';
  retryBtn.textContent = 'Reintentar carga de modelos';
  retryBtn.hidden = true;
  retryBtn.addEventListener('click', () => {
    retryAttempt = 0;
    if (state.data && state.pendingCaseId) {
      void loadCase(state.pendingCaseId);
    } else {
      void refresh();
    }
  });
  statusRow.append(statusLine, retryBtn);

  const providersBox = doc.createElement('div');
  providersBox.className = 'motores-providers';

  const presetsBox = doc.createElement('div');
  presetsBox.className = 'motores-block';

  const lanesBox = doc.createElement('div');
  lanesBox.className = 'motores-block';

  const caseBox = doc.createElement('div');
  caseBox.className = 'motores-block';

  const budgetBox = doc.createElement('div');
  budgetBox.className = 'motores-block';

  const passkeyBox = doc.createElement('div');
  passkeyBox.className = 'motores-block motores-passkey';

  root.append(statusRow, providersBox, presetsBox, lanesBox, caseBox, budgetBox, passkeyBox);
  container.replaceChildren(root);

  function setStatus(text) {
    state.status = text;
    statusLine.textContent = text;
  }

  function populateSelect(selectEl, catalog, lane, currentValue) {
    selectEl.replaceChildren();
    for (const entry of catalog) {
      if (!Array.isArray(entry.lanes) || !entry.lanes.includes(lane)) continue;
      const opt = doc.createElement('option');
      opt.value = entry.canonical_id;
      const hint = formatTariffHint(entry.tariff);
      const privacyBlocked = entry.privacy_tier === 'public_free_tier'
        || (entry.configured && entry.eligible_for_private_case === false);
      const flags = [!entry.configured ? 'sin clave' : '', privacyBlocked ? 'privacidad bloqueada' : ''].filter(Boolean).join(', ');
      opt.textContent = `${PROVIDER_LABELS[entry.provider] || entry.provider} · ${entry.model}${hint ? ' (' + hint + ')' : ''}${flags ? ' [' + flags + ']' : ''}`;
      if (!entry.configured || privacyBlocked) opt.disabled = true;
      selectEl.append(opt);
    }
    if (currentValue) selectEl.value = currentValue;
  }

  function renderAll() {
    if (disposed) return;
    statusLine.textContent = state.status;
    const data = state.data;
    if (!data) return;

    const catalog = Array.isArray(data.catalog) ? data.catalog : [];
    const canModify = data.can_modify_policy === true;
    const canSave = canModify && !state.saving && isDataSynced();

    // 1. Provider health strip
    providersBox.replaceChildren();
    const provHead = doc.createElement('h3');
    provHead.textContent = 'Salud de proveedores';
    const provList = doc.createElement('div');
    provList.className = 'motores-provider-grid';
    for (const p of summarizeProviderHealth(data.providers)) {
      const chip = doc.createElement('div');
      chip.className = 'motores-provider-chip ' + (p.configured ? 'is-ok' : 'is-off');
      const name = doc.createElement('strong');
      name.textContent = p.label;
      const detail = doc.createElement('small');
      detail.textContent = `${p.configured ? 'Disponible' : 'Sin clave'} · ${p.privacyLabel}`;
      chip.append(name, detail);
      provList.append(chip);
    }
    providersBox.append(provHead, provList);

    // 2. Global presets
    presetsBox.replaceChildren();
    const prHead = doc.createElement('h3');
    prHead.textContent = 'Preset global';
    const prRow = doc.createElement('div');
    prRow.className = 'motores-preset-row';
    const currentGlobalPreset = data.policy?.global?.preset || 'equilibrado';
    const hasGlobalLanes = Boolean(data.policy?.global?.lanes && Object.keys(data.policy.global.lanes).length > 0);
    for (const preset of PRESET_META) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'motores-btn' + (currentGlobalPreset === preset.id ? ' is-active' : '');
      btn.dataset.preset = preset.id;
      btn.textContent = preset.label;
      btn.disabled = !canSave;
      btn.addEventListener('click', () => {
        const patch = {scope: 'global', preset: preset.id};
        if (preset.id !== 'personalizado' && hasGlobalLanes) patch.lanes = null;
        void savePatch(patch);
      });
      prRow.append(btn);
    }
    presetsBox.append(prHead, prRow);

    // 3. 6-lane assignment + Voice delegated + Council roles (uses global_effective so case_override never leaks global!)
    lanesBox.replaceChildren();
    const lnHead = doc.createElement('h3');
    lnHead.textContent = 'Asignación por carril y roles del Consejo';
    const lnGrid = doc.createElement('div');
    lnGrid.className = 'motores-lanes-grid';
    const globalSource = data.policy?.global_effective || (!data.policy?.case_override ? data.policy?.effective : null) || {};
    const laneSelects = new Map();
    const roleSelects = new Map();
    const initialLaneValues = new Map();
    const initialRoleValues = new Map();
    let initialVoiceDelegated = '';
    let voiceDelegatedSelect = null;

    if (data.policy?.case_override) {
      const overrideNote = doc.createElement('p');
      overrideNote.className = 'motores-override-note';
      overrideNote.textContent = 'Los selectores de arriba editan solo la política global; este autón tiene una excepción propia abajo.';
      lanesBox.append(overrideNote);
    }

    for (const lane of LANE_LABELS) {
      const wrap = doc.createElement('label');
      wrap.className = 'motores-field';
      const lbl = doc.createElement('span');
      lbl.textContent = lane.label;
      const sel = doc.createElement('select');
      sel.dataset.lane = lane.id;
      sel.disabled = !canSave;
      const initVal = data.policy?.global?.lanes?.[lane.id]?.primary || globalSource?.[lane.id]?.primary || '';
      populateSelect(sel, catalog, lane.id, initVal);
      laneSelects.set(lane.id, sel);
      initialLaneValues.set(lane.id, sel.value);
      wrap.append(lbl, sel);
      lnGrid.append(wrap);

      if (lane.id === 'voice_live') {
        const delWrap = doc.createElement('label');
        delWrap.className = 'motores-field';
        const delLbl = doc.createElement('span');
        delLbl.textContent = 'Voz Live · Modelo delegado';
        voiceDelegatedSelect = doc.createElement('select');
        voiceDelegatedSelect.dataset.lane = 'voice_live_delegated';
        voiceDelegatedSelect.disabled = !canSave;
        const initDel = data.policy?.global?.lanes?.voice_live?.delegated || globalSource?.voice_live?.delegated || '';
        populateSelect(voiceDelegatedSelect, catalog, 'fast_chat', initDel);
        initialVoiceDelegated = voiceDelegatedSelect.value;
        delWrap.append(delLbl, voiceDelegatedSelect);
        lnGrid.append(delWrap);
      }
    }

    for (const role of COUNCIL_ROLE_LABELS) {
      const wrap = doc.createElement('label');
      wrap.className = 'motores-field';
      const lbl = doc.createElement('span');
      lbl.textContent = role.label;
      const sel = doc.createElement('select');
      sel.dataset.councilRole = role.id;
      sel.disabled = !canSave;
      const initRoleVal = data.policy?.global?.lanes?.council?.roles?.[role.id] || globalSource?.council?.roles?.[role.id] || '';
      populateSelect(sel, catalog, 'council', initRoleVal);
      roleSelects.set(role.id, sel);
      initialRoleValues.set(role.id, sel.value);
      wrap.append(lbl, sel);
      lnGrid.append(wrap);
    }

    const saveLanesBtn = doc.createElement('button');
    saveLanesBtn.type = 'button';
    saveLanesBtn.className = 'motores-btn motores-btn-primary';
    saveLanesBtn.textContent = 'Guardar asignación por carriles';
    saveLanesBtn.disabled = !canSave;
    saveLanesBtn.addEventListener('click', () => {
      const lanes = {};
      for (const [laneId, sel] of laneSelects.entries()) {
        if (sel.value && sel.value !== initialLaneValues.get(laneId)) {
          lanes[laneId] = {primary: sel.value};
        }
      }
      if (voiceDelegatedSelect?.value && voiceDelegatedSelect.value !== initialVoiceDelegated) {
        lanes.voice_live = {...(lanes.voice_live || {}), delegated: voiceDelegatedSelect.value};
      }
      const roles = {};
      for (const [roleId, sel] of roleSelects.entries()) {
        if (sel.value && sel.value !== initialRoleValues.get(roleId)) {
          roles[roleId] = sel.value;
        }
      }
      if (Object.keys(roles).length) {
        lanes.council = {...(lanes.council || {}), roles};
      }
      if (Object.keys(lanes).length === 0) return;
      void savePatch({scope: 'global', preset: 'personalizado', lanes});
    });
    lanesBox.append(lnHead, lnGrid, saveLanesBtn);

    // 4. Per-autón override & case selector
    caseBox.replaceChildren();
    const csHead = doc.createElement('h3');
    csHead.textContent = 'Override y consumo por autón';
    const csRow = doc.createElement('div');
    csRow.className = 'motores-case-row';

    const caseSel = doc.createElement('select');
    caseSel.setAttribute('aria-label', 'Seleccionar autón');
    for (const c of state.cases) {
      const opt = doc.createElement('option');
      opt.value = c.case_id;
      const ready = isCaseReadyForModels(c);
      opt.textContent = ready ? (c.name || c.case_id) : `${c.name || c.case_id} (sin motor conectado)`;
      if (!ready) opt.disabled = true;
      caseSel.append(opt);
    }
    caseSel.value = state.pendingCaseId || state.selectedCaseId || '';
    caseSel.addEventListener('change', () => {
      const nextCaseId = caseSel.value;
      if (!nextCaseId) return;
      state.pendingCaseId = nextCaseId;
      state.loadError = false;
      renderAll();
      void loadCase(nextCaseId);
    });

    const overridePresetSel = doc.createElement('select');
    overridePresetSel.setAttribute('aria-label', 'Override de preset para este autón');
    overridePresetSel.disabled = !canSave;
    const inheritOpt = doc.createElement('option');
    inheritOpt.value = '';
    inheritOpt.textContent = 'Heredar política global';
    overridePresetSel.append(inheritOpt);
    for (const p of PRESET_META) {
      const opt = doc.createElement('option');
      opt.value = p.id;
      opt.textContent = `Override: ${p.label}`;
      overridePresetSel.append(opt);
    }
    overridePresetSel.value = data.policy?.case_override?.preset || '';

    const applyCaseBtn = doc.createElement('button');
    applyCaseBtn.type = 'button';
    applyCaseBtn.className = 'motores-btn';
    applyCaseBtn.textContent = 'Aplicar al autón';
    applyCaseBtn.disabled = !canSave;
    applyCaseBtn.addEventListener('click', () => {
      if (!overridePresetSel.value) {
        void savePatch({scope: 'case', clear: true});
      } else {
        void savePatch({scope: 'case', case_override: {preset: overridePresetSel.value}});
      }
    });

    csRow.append(caseSel, overridePresetSel, applyCaseBtn);

    const caseSpendSummary = doc.createElement('p');
    caseSpendSummary.className = 'motores-spend-line';
    const meter = computeBudgetMeterModel(data.billing, data.can_use_director_reserve);
    caseSpendSummary.textContent = meter
      ? `Consumo del mes (${state.loadedCaseId || state.selectedCaseId}): ${meter.label} · Ordinario ${meter.ordinaryLabel} (${meter.percent}%) · Reserva Dirección ${meter.reserveRemainingLabel} disp.`
      : 'Sin datos de consumo disponibles para este autón.';

    caseBox.append(csHead, csRow, caseSpendSummary);

    // 5. Monthly budget & Director reserve controls
    budgetBox.replaceChildren();
    const bgHead = doc.createElement('h3');
    bgHead.textContent = 'Presupuesto mensual y Reserva de Dirección';
    const bounds = data.budget_bounds || {min_monthly_usd: 5, max_monthly_usd: 250, default_monthly_usd: 40, default_director_reserve_usd: 8};
    const microToUsd = (raw, fallback) => (Number.isSafeInteger(raw) && raw >= 0 ? Math.round((raw / 1_000_000) * 100) / 100 : fallback);
    const currentMonthly = microToUsd(data.billing?.policy?.total_cap_micro_usd, bounds.default_monthly_usd);
    const currentReserve = microToUsd(data.billing?.policy?.director_reserve_micro_usd, bounds.default_director_reserve_usd);

    const bgRow = doc.createElement('div');
    bgRow.className = 'motores-budget-row';

    const mLabel = doc.createElement('label');
    mLabel.className = 'motores-field';
    const mSpan = doc.createElement('span');
    mSpan.textContent = `Tope mensual USD ($${bounds.min_monthly_usd}–$${bounds.max_monthly_usd})`;
    const mInput = doc.createElement('input');
    mInput.type = 'number';
    mInput.min = String(bounds.min_monthly_usd);
    mInput.max = String(bounds.max_monthly_usd);
    mInput.step = '0.01';
    mInput.value = String(currentMonthly);
    mInput.disabled = !canSave;
    mLabel.append(mSpan, mInput);

    const rLabel = doc.createElement('label');
    rLabel.className = 'motores-field';
    const rSpan = doc.createElement('span');
    rSpan.textContent = 'Reserva de Dirección USD (incluida en tope)';
    const rInput = doc.createElement('input');
    rInput.type = 'number';
    rInput.min = '0';
    rInput.max = String(bounds.max_monthly_usd);
    rInput.step = '0.01';
    rInput.value = String(currentReserve);
    rInput.disabled = !canSave;
    rLabel.append(rSpan, rInput);

    const saveBudgetBtn = doc.createElement('button');
    saveBudgetBtn.type = 'button';
    saveBudgetBtn.className = 'motores-btn';
    saveBudgetBtn.textContent = 'Guardar presupuesto';
    saveBudgetBtn.disabled = !canSave;
    saveBudgetBtn.addEventListener('click', () => {
      void savePatch({
        scope: 'global',
        budget: {
          monthly_usd: Number(mInput.value),
          director_reserve_usd: Number(rInput.value)
        }
      });
    });

    bgRow.append(mLabel, rLabel, saveBudgetBtn);
    budgetBox.append(bgHead, bgRow);

    // 6. M18-05: Passkey WebAuthn L2 enrollment helper (public key ONLY; 0 secrets in Cloud)
    passkeyBox.replaceChildren();
    const pkHead = doc.createElement('h3');
    pkHead.textContent = 'Llave de aprobación humana PPP (Passkey WebAuthn L2)';
    const pkNote = doc.createElement('p');
    pkNote.className = 'motores-passkey-note';
    pkNote.textContent = 'Solo clave pública; tu llave privada nunca sale de este dispositivo.';

    const pkRow = doc.createElement('div');
    pkRow.className = 'motores-passkey-row';

    const labelWrap = doc.createElement('label');
    labelWrap.className = 'motores-field';
    const labelSpan = doc.createElement('span');
    labelSpan.textContent = 'Etiqueta del dispositivo';
    const labelInput = doc.createElement('input');
    labelInput.type = 'text';
    labelInput.maxLength = 120;
    labelInput.placeholder = 'Ej. Chromebook Dirección o celular';
    labelInput.value = state.deviceLabel || '';
    labelInput.disabled = !canModify || state.enrolling;
    labelInput.addEventListener('input', () => { state.deviceLabel = labelInput.value; });
    labelWrap.append(labelSpan, labelInput);

    const enrollBtn = doc.createElement('button');
    enrollBtn.type = 'button';
    enrollBtn.className = 'motores-btn motores-btn-primary';
    enrollBtn.dataset.action = 'webauthn-enroll';
    enrollBtn.textContent = state.enrolling
      ? 'Registrando llave…'
      : 'Registrar este dispositivo (Chromebook / celular)';
    enrollBtn.disabled = !canSave || state.enrolling;
    enrollBtn.addEventListener('click', () => void enrollPasskey());

    pkRow.append(labelWrap, enrollBtn);
    passkeyBox.append(pkHead, pkNote, pkRow);

    if (state.passkeyStatus) {
      const pkStatus = doc.createElement('p');
      pkStatus.className = 'motores-passkey-status';
      pkStatus.dataset.passkeyStatus = '1';
      pkStatus.setAttribute('role', 'status');
      pkStatus.textContent = state.passkeyStatus;
      passkeyBox.append(pkStatus);
    }

    if (state.passkeyJson) {
      const outWrap = doc.createElement('div');
      outWrap.className = 'motores-passkey-output';
      const outLabel = doc.createElement('p');
      outLabel.textContent = 'Copia este JSON público en Render → YOD_HUMAN_WEBAUTHN_CREDENTIALS_JSON (incluye las llaves previas configuradas en el servidor; si usas otro dominio como github.io, enrola ahí también para sumar ambas llaves):';
      const outArea = doc.createElement('textarea');
      outArea.readOnly = true;
      outArea.rows = 8;
      outArea.dataset.passkeyJson = '1';
      outArea.value = state.passkeyJson;
      outArea.textContent = state.passkeyJson;
      const copyBtn = doc.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'motores-btn';
      copyBtn.dataset.action = 'webauthn-copy';
      copyBtn.textContent = 'Copiar JSON público';
      copyBtn.addEventListener('click', async () => {
        const clip = clipboard || globalThis.navigator?.clipboard;
        try {
          if (clip && typeof clip.writeText === 'function') {
            await clip.writeText(state.passkeyJson);
            state.passkeyStatus = 'JSON público copiado. Pégalo en YOD_HUMAN_WEBAUTHN_CREDENTIALS_JSON en Render.';
          } else {
            state.passkeyStatus = 'Selecciona y copia el JSON público del recuadro para pegarlo en Render.';
          }
        } catch {
          state.passkeyStatus = 'No se pudo copiar automáticamente. Selecciona y copia el JSON del recuadro.';
        }
        if (!disposed) renderAll();
      });
      outWrap.append(outLabel, outArea, copyBtn);
      passkeyBox.append(outWrap);
    }
  }

  async function enrollPasskey() {
    if (disposed || !state.selectedCaseId || state.enrolling) return false;
    const credCreate = typeof createCredential === 'function'
      ? createCredential
      : (globalThis.navigator?.credentials?.create ? opts => globalThis.navigator.credentials.create(opts) : null);
    if (typeof credCreate !== 'function') {
      state.passkeyStatus = 'Este navegador no soporta Passkeys WebAuthn (navigator.credentials.create).';
      renderAll();
      return false;
    }
    state.enrolling = true;
    state.passkeyJson = '';
    state.passkeyStatus = 'Solicitando opciones de registro WebAuthn L2…';
    renderAll();
    try {
      const client = clientForCase(state.selectedCaseId);
      const optRes = await client.webauthnEnrollOptions(state.selectedCaseId);
      if (disposed) return false;
      const pk = optRes?.publicKey || optRes;
      if (!pk?.challenge || !pk?.rp?.id || !pk?.user?.id) {
        throw new Error('invalid_webauthn_options');
      }
      const publicKey = {
        challenge: base64UrlToBytes(pk.challenge),
        rp: {id: pk.rp.id, name: pk.rp.name || 'El Despacho en Vivo · YOD'},
        user: {
          id: base64UrlToBytes(pk.user.id),
          name: pk.user.name,
          displayName: pk.user.displayName || pk.user.name
        },
        pubKeyCredParams: Array.isArray(pk.pubKeyCredParams) ? pk.pubKeyCredParams : [{type: 'public-key', alg: -7}],
        authenticatorSelection: pk.authenticatorSelection || {userVerification: 'required', residentKey: 'preferred'},
        timeout: Number.isInteger(pk.timeout) ? pk.timeout : 60000,
        attestation: pk.attestation || 'none',
        ...(Array.isArray(pk.excludeCredentials) && pk.excludeCredentials.length
          ? {excludeCredentials: pk.excludeCredentials.map(c => ({type: c.type || 'public-key', id: base64UrlToBytes(c.id)}))}
          : {})
      };
      state.passkeyStatus = 'Confirma con tu huella, PIN o pantalla en este dispositivo…';
      renderAll();
      const credential = await credCreate({publicKey});
      if (disposed) return false;
      const credentialId = credential?.rawId ? bytesToBase64Url(credential.rawId) : (typeof credential?.id === 'string' ? credential.id : '');
      const spkiBuffer = typeof credential?.response?.getPublicKey === 'function' ? credential.response.getPublicKey() : null;
      if (!credentialId || !spkiBuffer) {
        state.passkeyStatus = 'El dispositivo no devolvió clave pública SPKI (response.getPublicKey). Usa Chrome actualizado.';
        return false;
      }
      const publicKeySpkiB64 = bytesToBase64(spkiBuffer);
      const formatted = await client.webauthnFormatCredential(state.selectedCaseId, {
        credential_id: credentialId,
        public_key_spki_b64: publicKeySpkiB64,
        ...(state.deviceLabel.trim() ? {device_label: state.deviceLabel.trim()} : {}),
        rp_id: pk.rp.id,
        ...(Array.isArray(optRes?.allowed_origins) && optRes.allowed_origins.length ? {allowed_origins: optRes.allowed_origins} : {})
      });
      if (disposed) return false;
      state.passkeyJson = formatted?.env_json || formatted?.credentials_json || '';
      state.passkeyStatus = 'Clave pública ES256 lista. Solo clave pública; tu llave privada nunca sale de este dispositivo.';
      return true;
    } catch (err) {
      if (!disposed) {
        const code = err?.code || err?.message || 'error';
        state.passkeyStatus = (code === 'director_only_forbidden' || code === 'voice_credential_cannot_approve')
          ? 'Solo Dirección desde sesión humana puede registrar una Passkey WebAuthn L2.'
          : 'No se pudo completar el registro de la llave (' + code + ').';
      }
      return false;
    } finally {
      state.enrolling = false;
      if (!disposed) renderAll();
    }
  }

  async function savePatch(patch) {
    if (disposed || !state.selectedCaseId || !isDataSynced()) return false;
    state.saving = true;
    setStatus('Guardando política de motores…');
    renderAll();
    try {
      const targetCaseId = state.selectedCaseId;
      const client = clientForCase(targetCaseId);
      const res = await client.saveModelPolicy(targetCaseId, patch);
      if (disposed || state.loadedCaseId !== targetCaseId) return false;
      state.data = {
        ...state.data,
        catalog: res.catalog || state.data?.catalog,
        providers: res.providers || state.data?.providers,
        policy: res.policy || state.data?.policy,
        billing: res.billing || state.data?.billing
      };
      setStatus('Política guardada y aplicada.');
      return true;
    } catch (err) {
      setStatus(err?.code === 'director_required' || err?.code === 'voice_credential_cannot_modify_policy'
        ? 'Solo Dirección desde sesión humana puede modificar motores.'
        : 'No se pudo guardar el cambio (' + (err?.code || 'error') + ').');
      return false;
    } finally {
      state.saving = false;
      if (!disposed) renderAll();
    }
  }

  function scheduleRetry() {
    if (disposed || retryAttempt >= RETRY_DELAYS_MS.length) return;
    clearRetry();
    const delay = RETRY_DELAYS_MS[retryAttempt++];
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!disposed) void refresh({fromRetry: true});
    }, delay);
    retryTimer?.unref?.();
  }

  async function loadCase(caseId) {
    if (disposed || !caseId) return false;
    const ownEpoch = ++loadEpoch;
    state.pendingCaseId = caseId;
    state.loadError = false;
    setStatus('Consultando catálogo de motores y consumo…');
    retryBtn.hidden = true;
    if (state.data) renderAll();
    try {
      const client = clientForCase(caseId);
      const res = await client.models(caseId);
      if (disposed || ownEpoch !== loadEpoch) return false;
      clearRetry();
      retryAttempt = 0;
      state.selectedCaseId = caseId;
      state.loadedCaseId = caseId;
      state.pendingCaseId = null;
      state.loadError = false;
      state.data = res;
      if (res.billing) state.caseBilling.set(caseId, res.billing);
      setStatus(res.can_modify_policy ? 'Política activa lista para editar (Dirección).' : 'Vista de solo lectura.');
      retryBtn.hidden = true;
      renderAll();
      return true;
    } catch (err) {
      if (disposed || ownEpoch !== loadEpoch) return false;
      const code = err?.code || 'unavailable';
      state.loadError = true;
      setStatus('No se pudo consultar el motor en la nube (' + code + ').');
      retryBtn.hidden = false;
      if (state.data) renderAll();
      return false;
    }
  }

  async function refresh({fromRetry = false} = {}) {
    if (disposed) return false;
    if (!fromRetry) clearRetry();
    const tr = resolveTransport();
    if (!state.cases.length && tr) {
      try {
        if (typeof tr.listAuthorized === 'function') {
          const listed = await tr.listAuthorized({});
          if (listed?.ok && Array.isArray(listed.cases)) {
            const valid = listed.cases.filter(c => c && typeof c.case_id === 'string');
            const ready = valid.filter(isCaseReadyForModels);
            const rest = valid.filter(c => !isCaseReadyForModels(c));
            state.cases = [...ready, ...rest];
          }
        }
        if (!state.cases.length && typeof tr.resolveCurrent === 'function') {
          const cur = await tr.resolveCurrent({});
          if (cur?.ok && typeof cur.case_id === 'string') {
            state.cases = [{
              case_id: cur.case_id,
              name: cur.name || cur.case_id,
              ...(cur.can_enqueue !== undefined ? {can_enqueue: cur.can_enqueue} : {}),
              ...(cur.agent_ready !== undefined ? {agent_ready: cur.agent_ready} : {}),
              ...(cur.record_only !== undefined ? {record_only: cur.record_only} : {})
            }];
          }
        }
      } catch (err) {
        const msg = err?.message || '';
        if (['session_pending', 'transport_busy', 'timeout', 'unavailable'].includes(msg)) {
          setStatus('Esperando conexión de sesión para cargar los modelos…');
          retryBtn.hidden = false;
          scheduleRetry();
          return false;
        }
      }
    }
    const readyCases = state.cases.filter(isCaseReadyForModels);
    const preferredCaseId = (state.selectedCaseId && readyCases.some(c => c.case_id === state.selectedCaseId))
      ? state.selectedCaseId
      : (readyCases[0]?.case_id || state.cases[0]?.case_id || null);
    if (!preferredCaseId) {
      setStatus(tr ? 'No hay expedientes autorizados en esta sesión.' : 'Esperando inicio de sesión para consultar modelos…');
      retryBtn.hidden = false;
      if (!tr) scheduleRetry();
      return false;
    }
    const candidates = [preferredCaseId, ...readyCases.map(c => c.case_id).filter(id => id !== preferredCaseId)];
    for (const cid of candidates) {
      const beforeEpoch = loadEpoch;
      const ok = await loadCase(cid);
      if (ok) return true;
      if (disposed || loadEpoch !== beforeEpoch + 1) return false;
    }
    if (!state.data) state.pendingCaseId = null;
    retryBtn.hidden = false;
    if (!state.data) scheduleRetry();
    return false;
  }

  function dispose() {
    disposed = true;
    loadEpoch++;
    clearRetry();
    clientCache.clear();
    root.remove();
  }

  return {refresh, dispose, getState: () => structuredClone({cases: state.cases, selectedCaseId: state.selectedCaseId, loadedCaseId: state.loadedCaseId, pendingCaseId: state.pendingCaseId, loadError: state.loadError, status: state.status})};
}
