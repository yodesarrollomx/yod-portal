// M18-01 · Selector ligero de motores, presets, esfuerzo, voz Live y medidor de presupuesto real.
// Consume exclusivamente credenciales 'human_ui' vía fast-lane.mjs (jamás 'voice').
// Todo texto dinámico se escribe con textContent (cero innerHTML con datos privados).

export const PRESET_META = Object.freeze([
  {id: 'ahorro', label: 'Ahorro', short: 'Ahorro'},
  {id: 'equilibrado', label: 'Equilibrado', short: 'Equilibrado'},
  {id: 'maxima_potencia', label: 'Máxima potencia', short: 'Potencia'},
  {id: 'multi_proveedor', label: 'Multi-proveedor', short: 'Multi'},
  {id: 'personalizado', label: 'Personalizado', short: 'Custom'}
]);

// AGENTS.md: esfuerzo nunca incluye 'max' (solo low / medium / high).
export const EFFORT_OPTIONS = Object.freeze([
  {id: 'low', label: 'Bajo'},
  {id: 'medium', label: 'Medio'},
  {id: 'high', label: 'Alto'}
]);

export const SPEECH_EAGERNESS_OPTIONS = Object.freeze([
  {id: 'low', label: 'Pausado'},
  {id: 'medium', label: 'Equilibrado'},
  {id: 'high', label: 'Ágil'}
]);

export const PROVIDER_LABELS = Object.freeze({
  openai: 'OpenAI',
  google: 'Gemini',
  anthropic: 'Claude',
  groq: 'Groq',
  xai: 'xAI',
  openrouter: 'OpenRouter',
  local: 'Local'
});

export function formatMicroUsd(microUsd) {
  const safe = Number.isSafeInteger(microUsd) && microUsd >= 0 ? microUsd : 0;
  const centsTotal = Math.round(safe / 10_000);
  const dollars = Math.floor(centsTotal / 100);
  const cents = String(centsTotal % 100).padStart(2, '0');
  return `$${dollars}.${cents}`;
}

export function formatTariffHint(tariff) {
  if (!tariff || typeof tariff !== 'object') return '';
  if (Number.isSafeInteger(tariff.per_minute_audio_micro_usd)) {
    const audio = formatMicroUsd(tariff.per_minute_audio_micro_usd);
    if (Number.isSafeInteger(tariff.per_minute_video_micro_usd) && tariff.per_minute_video_micro_usd !== tariff.per_minute_audio_micro_usd) {
      return `${audio}–${formatMicroUsd(tariff.per_minute_video_micro_usd)}/min`;
    }
    return `${audio}/min`;
  }
  if (Number.isSafeInteger(tariff.input_per_1k_micro_usd) && Number.isSafeInteger(tariff.output_per_1k_micro_usd)) {
    // 1M tokens = 1000 * 1k tokens -> micro_usd/1k / 1000 = USD/1M
    const fmtPer1M = v => {
      const hundredths = Math.round(v / 10);
      const d = Math.floor(hundredths / 100);
      const c = String(hundredths % 100).padStart(2, '0');
      return `$${d}.${c}`;
    };
    return `${fmtPer1M(tariff.input_per_1k_micro_usd)} / ${fmtPer1M(tariff.output_per_1k_micro_usd)} por 1M`;
  }
  return '';
}

export function formatResponseBadge(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const model = typeof meta.model === 'string' && meta.model ? meta.model : '';
  const providerKey = typeof meta.provider === 'string' && meta.provider
    ? meta.provider
    : (typeof meta.canonical_id === 'string' && meta.canonical_id.includes(':') ? meta.canonical_id.split(':')[0] : '');
  if (!model && !providerKey) return null;
  const providerLabel = PROVIDER_LABELS[providerKey] || (providerKey ? providerKey : 'IA');
  const main = model ? `${providerLabel} · ${model}` : providerLabel;
  const fallbackFrom = typeof meta.fallback_from === 'string' && meta.fallback_from ? meta.fallback_from : null;
  const fallbackText = fallbackFrom ? `respaldo desde ${fallbackFrom}` : '';
  return {
    text: fallbackText ? `${main} (${fallbackText})` : main,
    main,
    fallbackText,
    provider: providerKey || null,
    model: model || null,
    canonical_id: typeof meta.canonical_id === 'string' ? meta.canonical_id : null
  };
}

export function computeBudgetMeterModel(billing, canUseDirectorReserve = false) {
  if (!billing || !billing.policy || !billing.ordinary) return null;
  const ordinaryCap = billing.ordinary.cap_micro_usd || 0;
  const totalCap = billing.policy.total_cap_micro_usd || ordinaryCap;
  const ordinaryEff = billing.ordinary.effective_micro_usd || 0;
  const directorCap = billing.director_reserve?.cap_micro_usd || 0;
  const directorEff = billing.director_reserve?.effective_micro_usd || 0;
  const totalEff = billing.total_effective_micro_usd ?? (ordinaryEff + directorEff);
  const pct = ordinaryCap > 0 ? Math.min(100, Math.round((ordinaryEff * 100) / ordinaryCap)) : 100;
  const level = billing.ordinary.at_100 ? 'critical'
    : billing.ordinary.at_90 ? 'high'
    : billing.ordinary.at_70 ? 'warn'
    : 'ok';
  const showReserveButton = Boolean(
    canUseDirectorReserve === true
    && billing.ordinary.at_100 === true
    && directorCap > 0
    && billing.director_reserve?.exhausted !== true
  );
  return {
    label: `${formatMicroUsd(totalEff)} / ${formatMicroUsd(totalCap)}`,
    ordinaryLabel: `${formatMicroUsd(ordinaryEff)} / ${formatMicroUsd(ordinaryCap)}`,
    reserveLabel: formatMicroUsd(directorCap),
    reserveRemainingLabel: formatMicroUsd(billing.director_reserve?.remaining_micro_usd || 0),
    percent: pct,
    level,
    at70: billing.ordinary.at_70 === true,
    at90: billing.ordinary.at_90 === true,
    at100: billing.ordinary.at_100 === true,
    showReserveButton
  };
}

export function createModelSelector({
  doc = typeof document !== 'undefined' ? document : null,
  host = null,
  voiceOptionsHost = null,
  getCaseId = () => null,
  getClient = () => null,
  onChange = () => {}
} = {}) {
  let state = {
    caseId: null,
    loading: false,
    open: false,
    error: '',
    notice: '',
    preset: 'equilibrado',
    canModifyPolicy: false,
    canUseDirectorReserve: false,
    catalog: [],
    providers: {},
    policy: null,
    billing: null,
    // Next-turn / session overrides (effort NEVER 'max')
    turnModelId: '',
    turnEffort: '',
    turnPreset: '',
    useDirectorReserve: false,
    // Voice Live engine + delegated model selection (M18-01 / M18-02)
    voiceLiveModelId: 'openai:gpt-live-1.2',
    voiceDelegatedModelId: 'openai:gpt-6.1-terra',
    voiceSpeechEagerness: 'medium'
  };

  let disposed = false;
  let retryTimer = null;
  let retryAttempt = 0;
  const RETRY_DELAYS_MS = [1200, 2500];
  let rootEl = null;
  let pillBtn = null;
  let panelEl = null;
  let presetRow = null;
  let modelSelect = null;
  let effortRow = null;
  let budgetBox = null;
  let budgetText = null;
  let budgetFill = null;
  let reserveBtn = null;
  let statusEl = null;
  let retryBtn = null;
  let voiceBox = null;
  let voiceLiveSelect = null;
  let voiceDelSelect = null;
  let voiceEagernessRow = null;
  let voiceStatusEl = null;
  let voiceRetryBtn = null;

  function clearRetry() {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function presetLabel(id) {
    return PRESET_META.find(p => p.id === id)?.label || 'Equilibrado';
  }

  function activePillText() {
    if (state.turnModelId) {
      const entry = state.catalog.find(m => m.canonical_id === state.turnModelId);
      const short = entry ? `${PROVIDER_LABELS[entry.provider] || entry.provider} · ${entry.model}` : state.turnModelId;
      return `${short} ▾`;
    }
    const p = state.turnPreset || state.policy?.effective?.fast_chat?.preset || state.preset || 'equilibrado';
    return `${presetLabel(p)} ▾`;
  }

  function renderCatalogOptions(selectEl, lane, selectedValue, includeAutoLabel) {
    if (!selectEl || !doc) return;
    selectEl.replaceChildren();
    if (includeAutoLabel) {
      const optAuto = doc.createElement('option');
      optAuto.value = '';
      optAuto.textContent = includeAutoLabel;
      selectEl.append(optAuto);
    }
    const grouped = new Map();
    for (const entry of state.catalog) {
      if (!Array.isArray(entry.lanes) || !entry.lanes.includes(lane)) continue;
      if (!grouped.has(entry.provider)) grouped.set(entry.provider, []);
      grouped.get(entry.provider).push(entry);
    }
    for (const [provider, items] of grouped.entries()) {
      const group = doc.createElement('optgroup');
      group.label = PROVIDER_LABELS[provider] || provider;
      for (const item of items) {
        const opt = doc.createElement('option');
        opt.value = item.canonical_id;
        const cost = formatTariffHint(item.tariff);
        const unavailable = !item.configured ? 'sin clave'
          : (item.eligible_for_private_case === false ? 'bloqueado privacidad' : '');
        const extra = [cost, item.language_note || '', unavailable].filter(Boolean).join(' · ');
        opt.textContent = extra ? `${item.model} (${extra})` : item.model;
        if (!item.configured || item.eligible_for_private_case === false) {
          opt.disabled = true;
        }
        group.append(opt);
      }
      selectEl.append(group);
    }
    if (grouped.size === 0 && !includeAutoLabel && selectedValue) {
      const fallbackOpt = doc.createElement('option');
      fallbackOpt.value = selectedValue;
      const [prov, ...rest] = String(selectedValue).split(':');
      const modelLabel = rest.length ? `${PROVIDER_LABELS[prov] || prov} · ${rest.join(':')}` : String(selectedValue);
      fallbackOpt.textContent = state.loading ? `${modelLabel} (cargando catálogo…)` : modelLabel;
      selectEl.append(fallbackOpt);
    }
    selectEl.value = selectedValue || '';
  }

  function render() {
    if (disposed || !rootEl) return;
    pillBtn.textContent = activePillText();
    pillBtn.setAttribute('aria-expanded', String(state.open));
    panelEl.hidden = !state.open;

    const effectivePreset = state.turnPreset || state.policy?.effective?.fast_chat?.preset || state.preset || 'equilibrado';
    for (const btn of presetRow.children) {
      const isActive = btn.dataset.preset === effectivePreset;
      btn.setAttribute('aria-pressed', String(isActive));
      btn.classList.toggle('is-active', isActive);
    }

    renderCatalogOptions(modelSelect, 'fast_chat', state.turnModelId, 'Automático según preset');

    for (const btn of effortRow.children) {
      const isActive = btn.dataset.effort === state.turnEffort;
      btn.setAttribute('aria-pressed', String(isActive));
      btn.classList.toggle('is-active', isActive);
    }

    const meter = computeBudgetMeterModel(state.billing, state.canUseDirectorReserve);
    if (meter) {
      budgetBox.hidden = false;
      budgetText.textContent = `Mes: ${meter.label} (${meter.percent}%)`;
      budgetFill.style.width = `${meter.percent}%`;
      budgetFill.dataset.level = meter.level;
      reserveBtn.hidden = !meter.showReserveButton;
      if (meter.showReserveButton) {
        reserveBtn.textContent = state.useDirectorReserve
          ? `Reserva de Dirección activa (${meter.reserveRemainingLabel} disp.)`
          : `Activar Reserva de Dirección (${meter.reserveLabel})`;
        reserveBtn.setAttribute('aria-pressed', String(state.useDirectorReserve));
        reserveBtn.classList.toggle('is-active', state.useDirectorReserve);
      }
    } else {
      budgetBox.hidden = true;
      reserveBtn.hidden = true;
    }

    const msg = state.error || state.notice || (state.loading && !state.catalog.length ? 'Cargando catálogo de modelos…' : '');
    statusEl.textContent = msg;
    statusEl.hidden = !msg;
    if (retryBtn) retryBtn.hidden = !(state.error && !state.catalog.length && !state.loading);

    if (voiceLiveSelect && voiceDelSelect) {
      renderCatalogOptions(voiceLiveSelect, 'voice_live', state.voiceLiveModelId, null);
      renderCatalogOptions(voiceDelSelect, 'fast_chat', state.voiceDelegatedModelId, null);
    }
    if (voiceStatusEl) {
      const voiceMsg = !state.catalog.length && (state.error || (state.loading ? 'Cargando catálogo de modelos…' : ''))
        ? (state.error || 'Cargando catálogo de modelos…')
        : '';
      voiceStatusEl.textContent = voiceMsg;
      voiceStatusEl.hidden = !voiceMsg;
    }
    if (voiceRetryBtn) {
      voiceRetryBtn.hidden = !(state.error && !state.catalog.length && !state.loading);
    }
    if (voiceEagernessRow) {
      for (const btn of voiceEagernessRow.children) {
        const isActive = btn.dataset.eagerness === state.voiceSpeechEagerness;
        btn.setAttribute('aria-pressed', String(isActive));
        btn.classList.toggle('is-active', isActive);
      }
    }
  }

  async function applyPreset(presetId) {
    if (!PRESET_META.some(p => p.id === presetId)) return;
    state.error = '';
    state.turnModelId = '';
    const caseId = state.caseId || getCaseId();
    const client = getClient();
    if (state.canModifyPolicy && caseId && client && typeof client.saveModelPolicy === 'function') {
      state.notice = 'Guardando preset…';
      render();
      try {
        const res = await client.saveModelPolicy(caseId, {scope: 'case', case_override: {preset: presetId}});
        state.policy = res.policy || state.policy;
        state.preset = presetId;
        state.turnPreset = '';
        if (res.billing) state.billing = res.billing;
        syncVoiceFromPolicy();
        state.notice = `Preset «${presetLabel(presetId)}» activo para este autón.`;
      } catch (err) {
        state.error = err?.code === 'voice_credential_cannot_modify_policy'
          ? 'La voz no puede cambiar políticas de modelos.'
          : 'No se pudo guardar el preset en el servidor.';
        state.notice = '';
      }
    } else {
      state.turnPreset = presetId;
      state.preset = presetId;
      state.notice = `Usando «${presetLabel(presetId)}» para tus siguientes turnos.`;
    }
    render();
    onChange(getState());
  }

  async function saveVoicePreference() {
    const caseId = state.caseId || getCaseId();
    const client = getClient();
    if (state.canModifyPolicy && caseId && client && typeof client.saveModelPolicy === 'function') {
      try {
        const patch = {
          scope: 'case',
          case_override: {
            lanes: {
              voice_live: {
                ...(state.voiceLiveModelId ? {primary: state.voiceLiveModelId} : {}),
                ...(state.voiceDelegatedModelId ? {delegated: state.voiceDelegatedModelId} : {})
              }
            }
          }
        };
        const res = await client.saveModelPolicy(caseId, patch);
        state.policy = res.policy || state.policy;
        state.notice = 'Motor de voz guardado.';
        state.error = '';
      } catch {
        state.error = 'No se pudo guardar el motor de voz.';
      }
      render();
    }
    onChange(getState());
  }

  function syncVoiceFromPolicy() {
    const effVoice = state.policy?.effective?.voice_live;
    if (effVoice?.primary) state.voiceLiveModelId = effVoice.primary;
    if (effVoice?.delegated) state.voiceDelegatedModelId = effVoice.delegated;
  }

  if (doc && host) {
    if (doc.head && typeof doc.querySelector === 'function' && !doc.querySelector('style[data-yod-model-selector-puesto-css]')) {
      const style = doc.createElement('style');
      style.setAttribute('data-yod-model-selector-puesto-css', 'm1803');
      style.textContent =
        '.realtime-dialog.has-workspace.puesto2 .m18-chat-selector-host{flex:none;padding:6px 28px 0;background:#f3f2ec}' +
        '.realtime-dialog.has-workspace.puesto2 .m18-chat-selector-host .m18-model-bar{margin:0}' +
        '.realtime-dialog.has-workspace.puesto2 .m18-chat-selector-host .m18-model-panel{max-height:42vh;overflow:auto}' +
        '.realtime-dialog.has-workspace.puesto2[data-puesto-screen]:not([data-puesto-screen="conversation"]) .m18-chat-selector-host{padding:4px 12px 0}' +
        '@media(max-width:760px){.realtime-dialog.has-workspace.puesto2 .m18-chat-selector-host{padding:4px 14px 0}.realtime-dialog.has-workspace.puesto2[data-puesto-screen]:not([data-puesto-screen="conversation"]) .m18-chat-selector-host{padding:3px 10px 0}}';
      doc.head.append(style);
    }
    rootEl = doc.createElement('div');
    rootEl.className = 'm18-model-bar';

    const topRow = doc.createElement('div');
    topRow.className = 'm18-model-bar-top';

    pillBtn = doc.createElement('button');
    pillBtn.type = 'button';
    pillBtn.className = 'm18-model-pill';
    pillBtn.setAttribute('aria-haspopup', 'true');
    pillBtn.setAttribute('aria-expanded', 'false');
    pillBtn.addEventListener('click', () => {
      state.open = !state.open;
      render();
      if (state.open && !state.catalog.length) void refresh();
    });

    budgetBox = doc.createElement('div');
    budgetBox.className = 'm18-budget-meter';
    budgetBox.hidden = true;
    budgetText = doc.createElement('small');
    budgetText.className = 'm18-budget-text';
    const track = doc.createElement('div');
    track.className = 'm18-budget-track';
    budgetFill = doc.createElement('div');
    budgetFill.className = 'm18-budget-fill';
    track.append(budgetFill);
    budgetBox.append(budgetText, track);

    topRow.append(pillBtn, budgetBox);

    reserveBtn = doc.createElement('button');
    reserveBtn.type = 'button';
    reserveBtn.className = 'm18-reserve-btn';
    reserveBtn.hidden = true;
    reserveBtn.addEventListener('click', () => {
      state.useDirectorReserve = !state.useDirectorReserve;
      state.notice = state.useDirectorReserve
        ? 'Reserva de Dirección activada para continuar este mes.'
        : 'Reserva de Dirección desactivada.';
      render();
      onChange(getState());
    });

    panelEl = doc.createElement('div');
    panelEl.className = 'm18-model-panel';
    panelEl.hidden = true;

    const presetTitle = doc.createElement('small');
    presetTitle.className = 'm18-label';
    presetTitle.textContent = 'Perfil de motores';
    presetRow = doc.createElement('div');
    presetRow.className = 'm18-preset-row';
    for (const p of PRESET_META) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'm18-chip';
      btn.dataset.preset = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => void applyPreset(p.id));
      presetRow.append(btn);
    }

    const modelLabel = doc.createElement('label');
    modelLabel.className = 'm18-label';
    modelLabel.textContent = 'Modelo para el siguiente turno';
    modelSelect = doc.createElement('select');
    modelSelect.className = 'm18-select';
    modelSelect.setAttribute('aria-label', 'Modelo para el siguiente turno');
    modelSelect.addEventListener('change', () => {
      state.turnModelId = modelSelect.value || '';
      state.notice = state.turnModelId ? 'Modelo puntual elegido para el próximo turno.' : '';
      render();
      onChange(getState());
    });

    const effortLabel = doc.createElement('small');
    effortLabel.className = 'm18-label';
    effortLabel.textContent = 'Esfuerzo de razonamiento';
    effortRow = doc.createElement('div');
    effortRow.className = 'm18-effort-row';
    for (const ef of EFFORT_OPTIONS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'm18-chip';
      btn.dataset.effort = ef.id;
      btn.textContent = ef.label;
      btn.addEventListener('click', () => {
        state.turnEffort = state.turnEffort === ef.id ? '' : ef.id;
        render();
        onChange(getState());
      });
      effortRow.append(btn);
    }

    statusEl = doc.createElement('p');
    statusEl.className = 'm18-status';
    statusEl.setAttribute('role', 'status');
    statusEl.hidden = true;

    retryBtn = doc.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'm18-chip m18-retry-btn';
    retryBtn.textContent = 'Reintentar modelos';
    retryBtn.hidden = true;
    retryBtn.addEventListener('click', () => {
      retryAttempt = 0;
      void refresh();
    });

    panelEl.append(presetTitle, presetRow, modelLabel, modelSelect, effortLabel, effortRow, statusEl, retryBtn);
    rootEl.append(topRow, reserveBtn, panelEl);
    host.append(rootEl);
  }

  if (doc && voiceOptionsHost) {
    voiceBox = doc.createElement('div');
    voiceBox.className = 'm18-voice-engines';

    const vlLabel = doc.createElement('label');
    vlLabel.className = 'm18-label';
    vlLabel.textContent = 'Motor de voz Live';
    voiceLiveSelect = doc.createElement('select');
    voiceLiveSelect.className = 'm18-select';
    voiceLiveSelect.setAttribute('aria-label', 'Motor de voz Live');
    voiceLiveSelect.addEventListener('change', () => {
      state.voiceLiveModelId = voiceLiveSelect.value;
      void saveVoicePreference();
    });

    const vdLabel = doc.createElement('label');
    vdLabel.className = 'm18-label';
    vdLabel.textContent = 'Modelo delegado en voz';
    voiceDelSelect = doc.createElement('select');
    voiceDelSelect.className = 'm18-select';
    voiceDelSelect.setAttribute('aria-label', 'Modelo delegado en voz');
    voiceDelSelect.addEventListener('change', () => {
      state.voiceDelegatedModelId = voiceDelSelect.value;
      void saveVoicePreference();
    });

    const veLabel = doc.createElement('small');
    veLabel.className = 'm18-label';
    veLabel.textContent = 'Ritmo de respuesta en voz';
    voiceEagernessRow = doc.createElement('div');
    voiceEagernessRow.className = 'm18-eagerness-row';
    for (const opt of SPEECH_EAGERNESS_OPTIONS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'm18-chip';
      btn.dataset.eagerness = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        state.voiceSpeechEagerness = opt.id;
        render();
        onChange(getState());
      });
      voiceEagernessRow.append(btn);
    }

    voiceStatusEl = doc.createElement('p');
    voiceStatusEl.className = 'm18-status';
    voiceStatusEl.setAttribute('role', 'status');
    voiceStatusEl.hidden = true;

    voiceRetryBtn = doc.createElement('button');
    voiceRetryBtn.type = 'button';
    voiceRetryBtn.className = 'm18-chip m18-retry-btn';
    voiceRetryBtn.textContent = 'Reintentar modelos';
    voiceRetryBtn.hidden = true;
    voiceRetryBtn.addEventListener('click', () => {
      retryAttempt = 0;
      void refresh();
    });

    voiceBox.append(vlLabel, voiceLiveSelect, vdLabel, voiceDelSelect, veLabel, voiceEagernessRow, voiceStatusEl, voiceRetryBtn);
    voiceOptionsHost.append(voiceBox);
  }

  async function refresh(explicitCaseId = null, {fromRetry = false} = {}) {
    if (disposed) return false;
    const caseId = explicitCaseId || getCaseId();
    const client = getClient();
    if (!caseId || !client) return false;
    if (!fromRetry) {
      clearRetry();
      retryAttempt = 0;
    }
    state.caseId = caseId;
    state.loading = true;
    if (!state.catalog.length) render();
    try {
      if (typeof client.models === 'function') {
        const data = await client.models(caseId);
        if (disposed || state.caseId !== caseId) return false;
        clearRetry();
        retryAttempt = 0;
        state.catalog = Array.isArray(data.catalog) ? data.catalog : [];
        state.providers = data.providers || {};
        state.policy = data.policy || null;
        state.preset = data.policy?.effective?.fast_chat?.preset || data.policy?.global?.preset || 'equilibrado';
        state.canModifyPolicy = data.can_modify_policy === true;
        state.canUseDirectorReserve = data.can_use_director_reserve === true;
        state.billing = data.billing || state.billing;
        syncVoiceFromPolicy();
        state.error = '';
      } else if (typeof client.billingStatus === 'function') {
        const bill = await client.billingStatus(caseId);
        if (disposed || state.caseId !== caseId) return false;
        state.billing = bill;
      }
      state.loading = false;
      render();
      onChange(getState());
      return true;
    } catch {
      state.loading = false;
      if (!disposed && state.caseId === caseId) {
        if (!state.catalog.length && retryAttempt < RETRY_DELAYS_MS.length) {
          state.error = 'No se pudieron cargar los modelos. Reintentando…';
          const delay = RETRY_DELAYS_MS[retryAttempt++];
          clearRetry();
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (!disposed && state.caseId === caseId) void refresh(caseId, {fromRetry: true});
          }, delay);
          retryTimer?.unref?.();
        } else if (!state.catalog.length) {
          state.error = 'No se pudieron cargar los modelos. Pulsa Reintentar.';
        }
        render();
      }
      return false;
    }
  }

  function getTurnOptions() {
    const model_override = {};
    if (state.turnModelId) model_override.model_id = state.turnModelId;
    else if (state.turnPreset) model_override.preset = state.turnPreset;
    if (state.turnEffort && ['low', 'medium', 'high'].includes(state.turnEffort)) {
      model_override.effort = state.turnEffort;
    }
    const out = {};
    if (Object.keys(model_override).length > 0) out.model_override = model_override;
    if (state.useDirectorReserve === true && state.canUseDirectorReserve === true) {
      out.use_director_reserve = true;
    }
    return out;
  }

  function consumeTurnOverride() {
    if (state.turnModelId) {
      state.turnModelId = '';
      render();
    }
  }

  function getVoiceSelection() {
    const entry = state.catalog.find(m => m.canonical_id === state.voiceLiveModelId) || null;
    const screenFramesSupported = entry && entry.capabilities && Object.hasOwn(entry.capabilities, 'screen_frames')
      ? entry.capabilities.screen_frames === true
      : state.voiceLiveModelId !== 'openai:gpt-realtime-2.1';
    const isExperimental = entry
      ? entry.experimental === true
      : state.voiceLiveModelId === 'google:gemini-live-duplex-1';
    const rawNote = entry?.language_note
      || (state.voiceLiveModelId === 'google:gemini-live-duplex-1' ? 'Optimizado principalmente en inglés' : '');
    const languageNote = isExperimental
      ? (rawNote && !/^experimental/i.test(rawNote) ? `Experimental · ${rawNote.charAt(0).toLowerCase()}${rawNote.slice(1)}` : (rawNote || 'Experimental · optimizado principalmente en inglés'))
      : rawNote;
    return {
      voice_live: state.voiceLiveModelId,
      delegated: state.voiceDelegatedModelId,
      speech_eagerness: state.voiceSpeechEagerness || 'medium',
      screen_frames_supported: screenFramesSupported,
      experimental: isExperimental,
      language_note: languageNote,
      policy_loaded: state.catalog.length > 0 && !state.error,
      case_id: state.caseId || null,
      explicit_override: Boolean(state.turnModelId)
    };
  }

  function getState() {
    return {
      caseId: state.caseId,
      preset: state.preset,
      canModifyPolicy: state.canModifyPolicy,
      canUseDirectorReserve: state.canUseDirectorReserve,
      turnOptions: getTurnOptions(),
      voiceSelection: getVoiceSelection(),
      billing: state.billing ? structuredClone(state.billing) : null
    };
  }

  function reset() {
    clearRetry();
    retryAttempt = 0;
    state.caseId = null;
    state.loading = false;
    state.open = false;
    state.error = '';
    state.notice = '';
    state.catalog = [];
    state.providers = {};
    state.policy = null;
    state.turnModelId = '';
    state.turnEffort = '';
    state.turnPreset = '';
    state.useDirectorReserve = false;
    state.billing = null;
    render();
  }

  function dispose() {
    disposed = true;
    clearRetry();
    rootEl?.remove?.();
    voiceBox?.remove?.();
  }

  render();
  return {refresh, getTurnOptions, consumeTurnOverride, getVoiceSelection, getState, reset, dispose, applyPreset};
}
