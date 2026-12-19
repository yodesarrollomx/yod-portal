// M18-01 · Panel "Motores y Presupuesto" para Dirección (.admin-only, carga diferida).
// Opera exclusivamente con credenciales 'human_ui' y nunca expone llaves de API.
import {createFastLaneClient} from '../despacho3d/fast-lane.mjs?v=m1705';
import {
  PRESET_META,
  PROVIDER_LABELS,
  formatMicroUsd,
  formatTariffHint,
  computeBudgetMeterModel
} from '../despacho3d/model-selector.mjs?v=m1801';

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
  clientFactory = null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  if (!container || !doc) throw new Error('container_required');
  let disposed = false;
  const state = {
    cases: [],
    selectedCaseId: null,
    data: null,
    caseBilling: new Map(),
    status: 'Listo para consultar.',
    saving: false
  };

  const clientCache = new Map();
  function clientForCase(caseId) {
    if (clientCache.has(caseId)) return clientCache.get(caseId);
    const client = typeof clientFactory === 'function'
      ? clientFactory(caseId)
      : createFastLaneClient({
          channel: 'human_ui',
          mint: p => transport.mintFastSession({case_id: p.case_id, channel: 'human_ui'})
        });
    clientCache.set(caseId, client);
    return client;
  }

  const root = doc.createElement('div');
  root.className = 'motores-panel';

  const statusLine = doc.createElement('p');
  statusLine.className = 'motores-status';
  statusLine.setAttribute('role', 'status');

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

  root.append(statusLine, providersBox, presetsBox, lanesBox, caseBox, budgetBox);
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
      const flags = [!entry.configured ? 'sin clave' : '', entry.eligible_for_private_case === false ? 'privacidad bloqueada' : ''].filter(Boolean).join(', ');
      opt.textContent = `${PROVIDER_LABELS[entry.provider] || entry.provider} · ${entry.model}${hint ? ' (' + hint + ')' : ''}${flags ? ' [' + flags + ']' : ''}`;
      if (!entry.configured || entry.eligible_for_private_case === false) opt.disabled = true;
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
    for (const preset of PRESET_META) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'motores-btn' + (currentGlobalPreset === preset.id ? ' is-active' : '');
      btn.dataset.preset = preset.id;
      btn.textContent = preset.label;
      btn.disabled = !canModify || state.saving;
      btn.addEventListener('click', () => void savePatch({scope: 'global', preset: preset.id}));
      prRow.append(btn);
    }
    presetsBox.append(prHead, prRow);

    // 3. 6-lane assignment + Voice delegated + Council roles
    lanesBox.replaceChildren();
    const lnHead = doc.createElement('h3');
    lnHead.textContent = 'Asignación por carril y roles del Consejo';
    const lnGrid = doc.createElement('div');
    lnGrid.className = 'motores-lanes-grid';
    const laneSelects = new Map();
    const roleSelects = new Map();
    let voiceDelegatedSelect = null;

    for (const lane of LANE_LABELS) {
      const wrap = doc.createElement('label');
      wrap.className = 'motores-field';
      const lbl = doc.createElement('span');
      lbl.textContent = lane.label;
      const sel = doc.createElement('select');
      sel.dataset.lane = lane.id;
      sel.disabled = !canModify || state.saving;
      populateSelect(sel, catalog, lane.id, data.policy?.effective?.[lane.id]?.primary || '');
      laneSelects.set(lane.id, sel);
      wrap.append(lbl, sel);
      lnGrid.append(wrap);

      if (lane.id === 'voice_live') {
        const delWrap = doc.createElement('label');
        delWrap.className = 'motores-field';
        const delLbl = doc.createElement('span');
        delLbl.textContent = 'Voz Live · Modelo delegado';
        voiceDelegatedSelect = doc.createElement('select');
        voiceDelegatedSelect.dataset.lane = 'voice_live_delegated';
        voiceDelegatedSelect.disabled = !canModify || state.saving;
        populateSelect(voiceDelegatedSelect, catalog, 'fast_chat', data.policy?.effective?.voice_live?.delegated || '');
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
      sel.disabled = !canModify || state.saving;
      populateSelect(sel, catalog, 'council', data.policy?.effective?.council?.roles?.[role.id] || '');
      roleSelects.set(role.id, sel);
      wrap.append(lbl, sel);
      lnGrid.append(wrap);
    }

    const saveLanesBtn = doc.createElement('button');
    saveLanesBtn.type = 'button';
    saveLanesBtn.className = 'motores-btn motores-btn-primary';
    saveLanesBtn.textContent = 'Guardar asignación por carriles';
    saveLanesBtn.disabled = !canModify || state.saving;
    saveLanesBtn.addEventListener('click', () => {
      const lanes = {};
      for (const [laneId, sel] of laneSelects.entries()) {
        if (sel.value) lanes[laneId] = {primary: sel.value};
      }
      if (voiceDelegatedSelect?.value) {
        lanes.voice_live = {...(lanes.voice_live || {}), delegated: voiceDelegatedSelect.value};
      }
      const roles = {};
      for (const [roleId, sel] of roleSelects.entries()) {
        if (sel.value) roles[roleId] = sel.value;
      }
      if (Object.keys(roles).length) {
        lanes.council = {...(lanes.council || {}), roles};
      }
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
      opt.textContent = c.name || c.case_id;
      caseSel.append(opt);
    }
    caseSel.value = state.selectedCaseId || '';
    caseSel.addEventListener('change', () => {
      state.selectedCaseId = caseSel.value;
      void loadCase(state.selectedCaseId);
    });

    const overridePresetSel = doc.createElement('select');
    overridePresetSel.setAttribute('aria-label', 'Override de preset para este autón');
    overridePresetSel.disabled = !canModify || state.saving;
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
    applyCaseBtn.disabled = !canModify || state.saving;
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
      ? `Consumo del mes (${state.selectedCaseId}): ${meter.label} · Ordinario ${meter.ordinaryLabel} (${meter.percent}%) · Reserva Dirección ${meter.reserveRemainingLabel} disp.`
      : 'Sin datos de consumo disponibles para este autón.';

    caseBox.append(csHead, csRow, caseSpendSummary);

    // 5. Monthly budget & Director reserve controls
    budgetBox.replaceChildren();
    const bgHead = doc.createElement('h3');
    bgHead.textContent = 'Presupuesto mensual y Reserva de Dirección';
    const bounds = data.budget_bounds || {min_monthly_usd: 5, max_monthly_usd: 250, default_monthly_usd: 40, default_director_reserve_usd: 8};
    const currentMonthly = data.billing?.policy?.total_cap_micro_usd
      ? Math.round(data.billing.policy.total_cap_micro_usd / 1_000_000)
      : bounds.default_monthly_usd;
    const currentReserve = data.billing?.policy?.director_reserve_micro_usd
      ? Math.round(data.billing.policy.director_reserve_micro_usd / 1_000_000)
      : bounds.default_director_reserve_usd;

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
    mInput.step = '1';
    mInput.value = String(currentMonthly);
    mInput.disabled = !canModify || state.saving;
    mLabel.append(mSpan, mInput);

    const rLabel = doc.createElement('label');
    rLabel.className = 'motores-field';
    const rSpan = doc.createElement('span');
    rSpan.textContent = 'Reserva de Dirección USD (incluida en tope)';
    const rInput = doc.createElement('input');
    rInput.type = 'number';
    rInput.min = '0';
    rInput.max = String(bounds.max_monthly_usd);
    rInput.step = '1';
    rInput.value = String(currentReserve);
    rInput.disabled = !canModify || state.saving;
    rLabel.append(rSpan, rInput);

    const saveBudgetBtn = doc.createElement('button');
    saveBudgetBtn.type = 'button';
    saveBudgetBtn.className = 'motores-btn';
    saveBudgetBtn.textContent = 'Guardar presupuesto';
    saveBudgetBtn.disabled = !canModify || state.saving;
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
  }

  async function savePatch(patch) {
    if (disposed || !state.selectedCaseId) return false;
    state.saving = true;
    setStatus('Guardando política de motores…');
    renderAll();
    try {
      const client = clientForCase(state.selectedCaseId);
      const res = await client.saveModelPolicy(state.selectedCaseId, patch);
      if (disposed) return false;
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

  async function loadCase(caseId) {
    if (disposed || !caseId) return false;
    setStatus('Consultando catálogo de motores y consumo…');
    try {
      const client = clientForCase(caseId);
      const res = await client.models(caseId);
      if (disposed) return false;
      state.data = res;
      if (res.billing) state.caseBilling.set(caseId, res.billing);
      setStatus(res.can_modify_policy ? 'Política activa lista para editar (Dirección).' : 'Vista de solo lectura.');
      renderAll();
      return true;
    } catch (err) {
      setStatus('No se pudo consultar el motor en la nube (' + (err?.code || 'unavailable') + ').');
      return false;
    }
  }

  async function refresh() {
    if (disposed) return false;
    if (!state.cases.length && transport) {
      try {
        if (typeof transport.listAuthorized === 'function') {
          const listed = await transport.listAuthorized({});
          if (listed?.ok && Array.isArray(listed.cases)) {
            state.cases = listed.cases.filter(c => c && typeof c.case_id === 'string');
          }
        }
        if (!state.cases.length && typeof transport.resolveCurrent === 'function') {
          const cur = await transport.resolveCurrent({});
          if (cur?.ok && typeof cur.case_id === 'string') {
            state.cases = [{case_id: cur.case_id, name: cur.name || cur.case_id}];
          }
        }
      } catch { /* fall back gracefully */ }
    }
    if (!state.selectedCaseId && state.cases.length) {
      state.selectedCaseId = state.cases[0].case_id;
    }
    if (!state.selectedCaseId) {
      setStatus('No hay expedientes autorizados en esta sesión.');
      return false;
    }
    return loadCase(state.selectedCaseId);
  }

  function dispose() {
    disposed = true;
    clientCache.clear();
    root.remove();
  }

  return {refresh, dispose, getState: () => structuredClone({cases: state.cases, selectedCaseId: state.selectedCaseId, status: state.status})};
}
