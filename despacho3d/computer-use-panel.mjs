// M18-06 Nivel 1 + Nivel 2 · Panel lazy-loaded de Navegador Inteligente en el Puesto.
//
// Invariantes:
//   - Bloque Nivel 1 (Nube · Solo web pública · Sin sesiones ni contraseñas):
//     consume GET /computer/capabilities y POST /computer/research con citas HTTPS
//     verificadas (`target="_blank" rel="noopener noreferrer"`), costo entero en USD
//     y alerta visible ante intentos de prompt injection.
//   - Bloque Nivel 2 (Copiloto Chrome Real 1T · Semáforo):
//     colapsado por defecto (`<details>`), 0 polling automático, 0 túneles desde Render;
//     solo consulta `http://127.0.0.1:8799/health` bajo clic explícito del usuario y
//     falla silenciosamente en celular o sin puente local (0 errores en consola).
//   - Carga diferida: jamás se importa estáticamente desde office-shell.mjs ni agents.js.

export const PUBLIC_READONLY_BADGE_LABEL = 'Solo web pública · Sin sesiones ni contraseñas';
export const RESEARCH_SUBMIT_LABEL = 'Investigar en navegador público';
export const LOCAL_BRIDGE_HEALTH_URL = 'http://127.0.0.1:8799/health';
export const LOCAL_BRIDGE_UNAVAILABLE_TEXT = 'Disponible solo desde tu Chromebook con YOD Chrome Bridge activo';

export const SEMAPHORE_EXPLANATION = Object.freeze({
  green: 'Verde: leer/scroll automático',
  yellow: 'Amarillo: tu clic obligatorio',
  red: 'Rojo: bancos/SAT/claves/PPP bloqueados por código'
});

const LOCAL_HOST_RE = /(^|\.)(localhost|local|internal|onion|test|invalid|home|lan|corp|localdomain)$/i;
const PRIVATE_IPV4_RE = /^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const SENSITIVE_CITATION_HOSTS = Object.freeze([
  /(^|\.)bbva(\.[a-z]{2,})+$/i,
  /(^|\.)(citi)?banamex\.com(\.mx)?$/i,
  /(^|\.)santander(\.[a-z]{2,})+$/i,
  /(^|\.)banorte(\.[a-z]{2,})+$/i,
  /(^|\.)sat\.gob\.mx$/i,
  /(^|\.)imss\.gob\.mx$/i,
  /(^|\.)infonavit\.org\.mx$/i,
  /(^|\.)dashboard\.render\.com$/i,
  /^myaccount\.google\.com$/i,
  /^accounts\.google\.com$/i,
  /^mail\.google\.com$/i,
  /^drive\.google\.com$/i,
  /^docs\.google\.com$/i
]);
const PPP_RE = /(^|[./-])potenciales-yod([./-]|$)/i;

export function isSafePublicCitationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || !host.includes('.') || LOCAL_HOST_RE.test(host) || PRIVATE_IPV4_RE.test(host) || host.includes(':')) {
    return false;
  }
  if (PPP_RE.test(`${host}${parsed.pathname}${parsed.search}${parsed.hash}`)) return false;
  if (SENSITIVE_CITATION_HOSTS.some(re => re.test(host))) return false;
  return true;
}

/**
 * Formatea enteros `micro_usd` (10^-6 USD) a cadena exacta en USD sin errores de punto flotante.
 */
export function formatMicroUsd(microUsd) {
  const n = typeof microUsd === 'number' && Number.isSafeInteger(microUsd) && microUsd >= 0 ? microUsd : 0;
  const whole = Math.floor(n / 1_000_000);
  const frac = String(n % 1_000_000).padStart(6, '0');
  const trimmedFrac = frac.replace(/0+$/, '');
  const displayFrac = trimmedFrac.length >= 4 ? trimmedFrac : frac.slice(0, 4);
  return `$${whole}.${displayFrac} USD`;
}

function errorMessageForCode(code) {
  switch (code) {
    case 'computer_use_url_blocked':
      return 'URL bloqueada por seguridad: solo se permiten sitios públicos HTTPS (sin IPs privadas, bancos, SAT, consolas de secretos, Google Workspace privado ni PPP).';
    case 'human_ui_required':
      return 'La investigación web pública requiere abrirse desde el puesto en pantalla (no desde voz).';
    case 'privacy_tier_blocked':
      return 'El modelo elegido es de nivel gratuito y está bloqueado en expedientes privados.';
    case 'computer_use_model_ineligible':
      return 'El modelo seleccionado no está habilitado para navegación web (Computer Use).';
    case 'browser_busy':
      return 'El navegador público en la nube está ocupado con otra consulta. Intenta de nuevo en unos segundos.';
    case 'quota_exceeded':
    case 'director_reserve_exhausted':
      return 'Presupuesto mensual alcanzado para este expediente.';
    case 'browser_unavailable':
    case 'provider_not_configured':
      return 'El navegador público en la nube no está disponible en este momento.';
    default:
      return 'No se pudo completar la investigación pública ahora. Puedes volver a intentarlo.';
  }
}

const COMPUTER_USE_CSS = `
.cu-panel{box-sizing:border-box;width:100%;max-width:100%;margin:0 0 18px;padding:14px;border:1px solid #d4dcd4;border-radius:14px;background:#fbfcf8;color:#193c3d;font:14px/1.45 system-ui,-apple-system,sans-serif;overflow-wrap:anywhere}
.cu-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.cu-header h3{margin:0;font-size:16px}
.cu-badges{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.cu-pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:600}
.cu-pill-public{background:#e6f2ec;color:#1b593c}
.cu-pill-model{background:#edf1f6;color:#23435a}
.cu-pill-limit{background:#f3f2ea;color:#4a5850}
.cu-form{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid #e0e5dc;border-radius:10px;background:#fff}
.cu-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#35565a}
.cu-input,.cu-textarea,.cu-select{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #c5cec4;border-radius:8px;font:inherit;color:#193c3d;background:#fff}
.cu-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}
.cu-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cu-btn{min-height:36px;padding:6px 14px;border-radius:9px;border:1px solid #234f4a;background:#234f4a;color:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.cu-btn[disabled]{opacity:.55;cursor:not-allowed}
.cu-btn-secondary{background:#f4f6f1;color:#193c3d;border-color:#bcc7bd;font-weight:500}
.cu-status{margin:8px 0 0;font-size:12px;color:#455d5b}
.cu-results{margin-top:12px;padding:12px;border:1px solid #dbe2d8;border-radius:10px;background:#fff;display:flex;flex-direction:column;gap:10px}
.cu-alert-injection{padding:9px 11px;border-radius:9px;border:1px solid #d4943a;background:#fff7e8;color:#7a4400;font-size:12px;font-weight:600}
.cu-meta-bar{display:flex;flex-wrap:wrap;gap:8px;font-size:12px;color:#35565a}
.cu-summary{margin:0;font-size:13px;color:#1d3434;white-space:pre-wrap}
.cu-steps{margin:0;padding-left:18px;font-size:12px;color:#324a4a;display:flex;flex-direction:column;gap:4px}
.cu-citations{margin:0;padding-left:18px;font-size:12px;display:flex;flex-direction:column;gap:4px}
.cu-citation-link{color:#1b593c;font-weight:600;text-decoration:underline}
.cu-level2{margin-top:14px;padding-top:10px;border-top:1px solid #dce3da}
.cu-level2>summary{cursor:pointer;font-size:13px;font-weight:600;color:#244845;padding:4px 0}
.cu-semaphore{list-style:none;margin:8px 0;padding:0;display:flex;flex-direction:column;gap:5px;font-size:12px}
.cu-sem-item{padding:5px 8px;border-radius:7px}
.cu-sem-green{background:#eaf6ee;color:#195434}
.cu-sem-yellow{background:#fef5de;color:#745100}
.cu-sem-red{background:#fdeceb;color:#8a2c24}
.cu-bridge-box{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}
.cu-bridge-status{margin:0;font-size:12px;color:#3c5452}
`;

export function ensureComputerUseStyles(doc) {
  if (!doc?.head || typeof doc.querySelector !== 'function') return;
  if (doc.querySelector('style[data-yod-computer-use-css]')) return;
  const style = doc.createElement('style');
  style.setAttribute('data-yod-computer-use-css', 'm1806');
  style.textContent = COMPUTER_USE_CSS;
  doc.head.append(style);
}

/**
 * Monta el panel de Navegador Inteligente (Nivel 1 Nube + Nivel 2 Copiloto Chrome Real 1T).
 * Sin polling automático ni conexiones locales sin clic manual del usuario.
 */
export function mountComputerUsePanel({
  container,
  request,
  getCase = () => null,
  canWrite = () => true,
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null,
  localFetch = null
} = {}) {
  if (!container || !doc || typeof request !== 'function') {
    throw new TypeError('invalid_computer_use_panel_configuration');
  }
  ensureComputerUseStyles(doc);

  let epoch = 0;
  let disposed = false;
  let loadingCaps = false;
  let researching = false;
  let activeResearchToken = null;
  let checkingBridge = false;
  let openedCaseId = null;
  let pendingResearch = null;

  let capabilities = null;
  let statusText = '';
  let lastResult = null;
  let bridgeStatusText = '';
  let level2Open = false;

  // Draft form state preserved across re-renders
  let urlValue = '';
  let goalValue = '';
  let selectedModelId = '';
  let selectedDetail = 'low';

  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  function resolveLocalFetch() {
    if (typeof localFetch === 'function') return localFetch;
    if (typeof win?.fetch === 'function') return win.fetch.bind(win);
    if (typeof globalThis.fetch === 'function') return globalThis.fetch.bind(globalThis);
    return null;
  }

  async function loadCapabilities() {
    if (disposed) return false;
    const own = ++epoch;
    loadingCaps = true;
    researching = false;
    activeResearchToken = null;
    checkingBridge = false;
    paint();
    try {
      const out = await request('/computer/capabilities', {method: 'GET'});
      if (disposed || own !== epoch) return false;
      if (!out || out.ok !== true) throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
      capabilities = out;
      statusText = '';
      return true;
    } catch (err) {
      if (disposed || own !== epoch) return false;
      statusText = errorMessageForCode(err?.code || err?.message);
      return false;
    } finally {
      if (!disposed && own === epoch) {
        loadingCaps = false;
        paint();
      }
    }
  }

  async function submitResearch() {
    if (disposed || researching) return null;
    const cleanUrl = urlValue.trim();
    const cleanGoal = goalValue.trim();
    if (!cleanUrl || !cleanGoal) {
      statusText = 'Escribe una dirección https:// pública y qué deseas investigar.';
      paint();
      return null;
    }
    const own = epoch;
    const researchToken = {};
    activeResearchToken = researchToken;
    const reqId = pendingResearch && pendingResearch.url === cleanUrl && pendingResearch.goal === cleanGoal && pendingResearch.detail === selectedDetail && pendingResearch.model_id === (selectedModelId || '')
      ? pendingResearch.request_id
      : ('cu-' + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : (Date.now().toString(36) + '-' + Math.random().toString(16).slice(2))));
    pendingResearch = {request_id: reqId, url: cleanUrl, goal: cleanGoal, detail: selectedDetail, model_id: selectedModelId || ''};
    researching = true;
    statusText = 'Investigando en navegador público (solo lectura)…';
    paint();
    try {
      const payload = {
        request_id: reqId,
        url: cleanUrl,
        goal: cleanGoal,
        detail: selectedDetail,
        ...(selectedModelId ? {model_id: selectedModelId} : {})
      };
      const out = await request('/computer/research', {method: 'POST', body: payload});
      if (disposed || own !== epoch) return null;
      if (!out || out.ok !== true) {
        throw Object.assign(new Error(out?.error || 'unavailable'), {code: out?.error || 'unavailable'});
      }
      pendingResearch = null;
      lastResult = out;
      statusText = `Investigación completada (${out.steps?.length || 0} paso(s)).`;
      return out;
    } catch (err) {
      if (disposed || own !== epoch) return null;
      const code = err?.code || err?.message || '';
      if (['computer_use_url_blocked', 'human_ui_required', 'privacy_tier_blocked', 'computer_use_model_ineligible', 'quota_exceeded', 'director_reserve_exhausted', 'invalid_request'].includes(code)) {
        pendingResearch = null;
      }
      statusText = errorMessageForCode(code);
      return null;
    } finally {
      if (activeResearchToken === researchToken) {
        activeResearchToken = null;
        researching = false;
      }
      if (!disposed) {
        paint();
      }
    }
  }

  /**
   * Consulta MANUAL y opcional del puente local YOD Chrome Bridge (127.0.0.1:8799/health).
   * Jamás se invoca automáticamente ni en intervalos; captura cualquier error sin ruido en consola.
   */
  async function checkLocalBridgeOnce() {
    if (disposed || checkingBridge) return {available: false};
    const fetchFn = resolveLocalFetch();
    if (!fetchFn) {
      bridgeStatusText = LOCAL_BRIDGE_UNAVAILABLE_TEXT;
      paint();
      return {available: false};
    }
    const own = epoch;
    checkingBridge = true;
    bridgeStatusText = 'Comprobando puente local en tu Chromebook…';
    paint();
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
      let resp;
      try {
        resp = await fetchFn(LOCAL_BRIDGE_HEALTH_URL, {
          method: 'GET',
          cache: 'no-store',
          credentials: 'omit',
          ...(controller ? {signal: controller.signal} : {})
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (disposed || own !== epoch) return {available: false};
      if (!resp || !resp.ok) {
        bridgeStatusText = LOCAL_BRIDGE_UNAVAILABLE_TEXT;
        return {available: false};
      }
      let data = null;
      try { data = await resp.json(); } catch { data = null; }
      if (disposed || own !== epoch) return {available: false};
      if (data?.ok === true && data?.service === 'yod-chrome-bridge') {
        const stateLabel = data.connected
          ? 'conectado a tu pestaña fijada 1T'
          : (data.paired ? 'emparejado (abre tu pestaña 1T en Chrome)' : 'activo · pendiente de emparejar');
        bridgeStatusText = `YOD Chrome Bridge activo en esta Chromebook (${stateLabel}).`;
        return {available: true, data};
      }
      bridgeStatusText = LOCAL_BRIDGE_UNAVAILABLE_TEXT;
      return {available: false};
    } catch {
      if (disposed || own !== epoch) return {available: false};
      bridgeStatusText = LOCAL_BRIDGE_UNAVAILABLE_TEXT;
      return {available: false};
    } finally {
      checkingBridge = false;
      if (!disposed && own === epoch) {
        paint();
      }
    }
  }

  function paint() {
    if (disposed) return;
    container.replaceChildren();

    const panel = el('section', undefined, 'cu-panel');
    panel.setAttribute('aria-label', 'Navegador inteligente');
    panel.setAttribute('data-computer-use-panel', 'true');

    // ---- Bloque Nivel 1: Investigación Web Pública (Nube) ----
    const header = el('header', undefined, 'cu-header');
    header.append(el('h3', 'Investigación Web Pública (Nube)'));
    const refreshBtn = el('button', loadingCaps ? 'Actualizando…' : 'Actualizar capacidades', 'cu-btn cu-btn-secondary');
    refreshBtn.type = 'button';
    refreshBtn.disabled = loadingCaps || researching;
    refreshBtn.setAttribute('data-cu-refresh', 'true');
    refreshBtn.addEventListener('click', () => { void loadCapabilities(); });
    header.append(refreshBtn);
    panel.append(header);

    const badges = el('div', undefined, 'cu-badges');
    const readonlyPill = el('span', PUBLIC_READONLY_BADGE_LABEL, 'cu-pill cu-pill-public');
    readonlyPill.setAttribute('data-cu-readonly-badge', 'true');
    badges.append(readonlyPill);

    const activeLabel = capabilities?.active_model?.label
      || capabilities?.active_model?.canonical_id
      || (loadingCaps ? 'Consultando modelo…' : 'Modelo Computer Use pendiente');
    const modelPill = el('span', `Modelo activo: ${activeLabel}`, 'cu-pill cu-pill-model');
    modelPill.setAttribute('data-cu-active-model', capabilities?.active_model?.canonical_id || '');
    badges.append(modelPill);

    const maxSteps = capabilities?.limits?.max_steps || 6;
    const limitPill = el('span', `Máx. ${maxSteps} pasos · 0 capturas en disco`, 'cu-pill cu-pill-limit');
    badges.append(limitPill);
    panel.append(badges);

    // Formulario Nivel 1
    const form = el('form', undefined, 'cu-form');
    form.setAttribute('data-cu-research-form', 'true');

    const urlField = el('label', 'URL pública (https://)', 'cu-field');
    const urlInput = el('input', undefined, 'cu-input');
    urlInput.type = 'url';
    urlInput.required = true;
    urlInput.placeholder = 'https://www.ejemplo.org/datos-publicos';
    urlInput.value = urlValue;
    urlInput.setAttribute('data-cu-url-input', 'true');
    urlInput.addEventListener('input', e => { urlValue = e?.target?.value ?? urlInput.value ?? ''; });
    urlField.append(urlInput);

    const goalField = el('label', 'Qué quieres investigar', 'cu-field');
    const goalInput = el('textarea', undefined, 'cu-textarea');
    goalInput.required = true;
    goalInput.rows = 2;
    goalInput.placeholder = 'Ej. Extrae indicadores públicos de precios y cita la fuente oficial.';
    goalInput.value = goalValue;
    goalInput.setAttribute('data-cu-goal-input', 'true');
    goalInput.addEventListener('input', e => { goalValue = e?.target?.value ?? goalInput.value ?? ''; });
    goalField.append(goalInput);

    const optsRow = el('div', undefined, 'cu-row');

    const modelField = el('label', 'Modelo puntual (opcional)', 'cu-field');
    const modelSelect = el('select', undefined, 'cu-select');
    modelSelect.setAttribute('data-cu-model-select', 'true');
    const autoOpt = el('option', capabilities?.active_model ? `Automático (${capabilities.active_model.label || capabilities.active_model.canonical_id})` : 'Automático del expediente');
    autoOpt.value = '';
    modelSelect.append(autoOpt);
    const eligible = Array.isArray(capabilities?.eligible_models) ? capabilities.eligible_models : [];
    for (const m of eligible) {
      const opt = el('option', `${m.label || m.canonical_id}${m.configured === false ? ' (sin clave)' : ''}`);
      opt.value = m.canonical_id;
      if (m.configured === false) opt.disabled = true;
      modelSelect.append(opt);
    }
    modelSelect.value = selectedModelId;
    modelSelect.addEventListener('change', e => { selectedModelId = e?.target?.value ?? modelSelect.value ?? ''; });
    modelField.append(modelSelect);

    const detailField = el('label', 'Detalle de lectura visual', 'cu-field');
    const detailSelect = el('select', undefined, 'cu-select');
    detailSelect.setAttribute('data-cu-detail-select', 'true');
    const lowOpt = el('option', 'Estándar económico (low)');
    lowOpt.value = 'low';
    const highOpt = el('option', 'Alta nitidez (high)');
    highOpt.value = 'high';
    detailSelect.append(lowOpt, highOpt);
    detailSelect.value = selectedDetail;
    detailSelect.addEventListener('change', e => {
      const val = e?.target?.value ?? detailSelect.value;
      selectedDetail = val === 'high' ? 'high' : 'low';
    });
    detailField.append(detailSelect);

    optsRow.append(modelField, detailField);

    const actions = el('div', undefined, 'cu-actions');
    const submitBtn = el('button', researching ? 'Investigando…' : RESEARCH_SUBMIT_LABEL, 'cu-btn');
    submitBtn.type = 'submit';
    submitBtn.disabled = researching || !canWrite();
    submitBtn.setAttribute('data-cu-submit', 'true');
    actions.append(submitBtn);

    form.append(urlField, goalField, optsRow, actions);
    form.addEventListener('submit', e => {
      e?.preventDefault?.();
      urlValue = urlInput.value ?? urlValue;
      goalValue = goalInput.value ?? goalValue;
      void submitResearch();
    });
    panel.append(form);

    const statusEl = el('p', statusText || 'Listo para investigar páginas públicas HTTPS en modo solo lectura.', 'cu-status');
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('data-cu-status', 'true');
    panel.append(statusEl);

    // Resultados de la última corrida Nivel 1
    if (lastResult && lastResult.ok === true) {
      const resBox = el('div', undefined, 'cu-results');
      resBox.setAttribute('data-cu-results', 'true');

      if (Number.isInteger(lastResult.suspected_injections) && lastResult.suspected_injections > 0) {
        const alertEl = el(
          'div',
          `Alerta de seguridad: se detectaron y neutralizaron ${lastResult.suspected_injections} intento(s) de prompt injection incrustado(s) en la página pública. El contenido se trató solo como evidencia no confiable.`,
          'cu-alert-injection'
        );
        alertEl.setAttribute('role', 'alert');
        alertEl.setAttribute('data-cu-injection-alert', String(lastResult.suspected_injections));
        resBox.append(alertEl);
      }

      const metaBar = el('div', undefined, 'cu-meta-bar');
      const usedLabel = lastResult.model_label || lastResult.model_used || 'Computer Use';
      const usedSpan = el('span', `Modelo usado: ${usedLabel}`);
      usedSpan.setAttribute('data-cu-result-model', lastResult.model_used || '');
      const costStr = formatMicroUsd(lastResult.total_cost_micro_usd);
      const costSpan = el('span', `Costo exacto: ${costStr}`);
      costSpan.setAttribute('data-cu-cost-usd', costStr);
      costSpan.setAttribute('data-cu-cost-micro-usd', String(lastResult.total_cost_micro_usd ?? 0));
      metaBar.append(usedSpan, costSpan);
      resBox.append(metaBar);

      const summaryEl = el('p', lastResult.summary || '', 'cu-summary');
      summaryEl.setAttribute('data-cu-summary', 'true');
      resBox.append(summaryEl);

      // Pasos ejecutados
      const stepsArr = Array.isArray(lastResult.steps) ? lastResult.steps : [];
      if (stepsArr.length) {
        resBox.append(el('strong', `Pasos ejecutados (${stepsArr.length})`));
        const stepsList = el('ol', undefined, 'cu-steps');
        stepsList.setAttribute('data-cu-steps', 'true');
        for (const st of stepsArr) {
          const stepCost = formatMicroUsd(st.cost_micro_usd);
          const statusLabel = st.blocked ? `bloqueado (${st.error || 'url_bloqueada'})` : (st.status || 'completado');
          const target = st.target_url || st.url || '';
          const li = el('li', `Paso ${st.step}: ${st.action} · ${statusLabel}${target ? ` · ${target}` : ''} · ${stepCost}`);
          li.setAttribute('data-cu-step', String(st.step));
          stepsList.append(li);
        }
        resBox.append(stepsList);
      }

      // Citas clicables seguras (solo https:// público + target="_blank" rel="noopener noreferrer")
      const rawCitations = Array.isArray(lastResult.citations) ? lastResult.citations : [];
      const safeCitations = rawCitations.filter(c => c && isSafePublicCitationUrl(c.url));
      if (safeCitations.length) {
        resBox.append(el('strong', `Fuentes públicas verificadas (${safeCitations.length})`));
        const citList = el('ul', undefined, 'cu-citations');
        citList.setAttribute('data-cu-citations', 'true');
        for (const c of safeCitations) {
          const li = el('li');
          const a = el('a', c.title || c.url, 'cu-citation-link');
          a.setAttribute('href', c.url);
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
          a.setAttribute('data-cu-citation-link', 'true');
          a.href = c.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          li.append(a);
          citList.append(li);
        }
        resBox.append(citList);
      }

      panel.append(resBox);
    }

    // ---- Bloque Nivel 2: Copiloto Chrome Real (1T · Semáforo, colapsado por defecto) ----
    const level2 = el('details', undefined, 'cu-level2');
    level2.setAttribute('data-cu-level2-details', 'true');
    level2.open = level2Open;
    level2.addEventListener('toggle', () => { level2Open = Boolean(level2.open); });

    const summaryTitle = el('summary', 'Copiloto Chrome Real (1T · Semáforo)');
    level2.append(summaryTitle);

    const semList = el('ul', undefined, 'cu-semaphore');
    semList.setAttribute('data-cu-semaphore-legend', 'true');
    semList.append(
      el('li', SEMAPHORE_EXPLANATION.green, 'cu-sem-item cu-sem-green'),
      el('li', SEMAPHORE_EXPLANATION.yellow, 'cu-sem-item cu-sem-yellow'),
      el('li', SEMAPHORE_EXPLANATION.red, 'cu-sem-item cu-sem-red')
    );
    level2.append(semList);

    const bridgeBox = el('div', undefined, 'cu-bridge-box');
    const checkBtn = el('button', checkingBridge ? 'Comprobando…' : 'Comprobar YOD Chrome Bridge local', 'cu-btn cu-btn-secondary');
    checkBtn.type = 'button';
    checkBtn.disabled = checkingBridge;
    checkBtn.setAttribute('data-cu-check-bridge', 'true');
    checkBtn.addEventListener('click', () => { void checkLocalBridgeOnce(); });

    const bridgeStatus = el(
      'p',
      bridgeStatusText || 'Consulta manual únicamente bajo tu clic (sin sondeo automático ni túneles desde la nube).',
      'cu-bridge-status'
    );
    bridgeStatus.setAttribute('role', 'status');
    bridgeStatus.setAttribute('data-cu-bridge-status', 'true');
    bridgeBox.append(checkBtn, bridgeStatus);
    level2.append(bridgeBox);

    panel.append(level2);
    container.append(panel);
  }

  paint();

  return {
    open(caseId = null) {
      if (caseId && getCase() && caseId !== getCase()) return false;
      const target = caseId || getCase() || null;
      container.hidden = false;
      if (target && openedCaseId === target && (researching || loadingCaps)) {
        paint();
        return Promise.resolve(true);
      }
      if (target && openedCaseId && openedCaseId !== target) {
        epoch++;
        researching = false;
        activeResearchToken = null;
        loadingCaps = false;
        pendingResearch = null;
        lastResult = null;
        capabilities = null;
      }
      openedCaseId = target;
      return loadCapabilities();
    },
    refresh: loadCapabilities,
    submitResearch,
    checkLocalBridgeOnce,
    setFormValues({url, goal, model_id, detail} = {}) {
      if (typeof url === 'string') urlValue = url;
      if (typeof goal === 'string') goalValue = goal;
      if (typeof model_id === 'string') selectedModelId = model_id;
      if (detail === 'low' || detail === 'high') selectedDetail = detail;
      paint();
    },
    setResult(result) {
      lastResult = result;
      paint();
    },
    getState: () => ({
      capabilities,
      lastResult,
      statusText,
      bridgeStatusText,
      level2Open
    }),
    clear() {
      epoch++;
      openedCaseId = null;
      pendingResearch = null;
      loadingCaps = false;
      researching = false;
      activeResearchToken = null;
      checkingBridge = false;
      capabilities = null;
      lastResult = null;
      statusText = '';
      bridgeStatusText = '';
      urlValue = '';
      goalValue = '';
      selectedModelId = '';
      selectedDetail = 'low';
      level2Open = false;
      container.replaceChildren();
      container.hidden = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch++;
      openedCaseId = null;
      pendingResearch = null;
      loadingCaps = false;
      researching = false;
      activeResearchToken = null;
      checkingBridge = false;
      capabilities = null;
      lastResult = null;
      container.replaceChildren();
      container.hidden = true;
    }
  };
}

// Alias estándar compatible con createPanelLoader().mountPanel('computer-use', host, ctx)
export function mount(host, ctx = {}) {
  return mountComputerUsePanel({...ctx, container: host});
}
