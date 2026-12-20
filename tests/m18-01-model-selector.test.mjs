import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

import {createFastLaneClient, FastLaneError} from '../despacho3d/fast-lane.mjs';
import {
  PRESET_META,
  EFFORT_OPTIONS,
  formatMicroUsd,
  formatTariffHint,
  formatResponseBadge,
  computeBudgetMeterModel,
  createModelSelector
} from '../despacho3d/model-selector.mjs';
import {
  LANE_LABELS,
  COUNCIL_ROLE_LABELS,
  summarizeProviderHealth,
  mountMotoresPresupuesto
} from '../os/motores-presupuesto.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function makeFakeToken(claims) {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${'a'.repeat(64)}`;
}

function makeFakeDoc() {
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.dataset = {};
      this.attrs = new Map();
      this.listeners = new Map();
      this.style = {};
      this.className = '';
      this.textContent = '';
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.label = '';
      this.parentNode = null;
      this.classList = {
        set: new Set(),
        add: (...cs) => cs.forEach(c => this.classList.set.add(c)),
        remove: (...cs) => cs.forEach(c => this.classList.set.delete(c)),
        toggle: (c, on) => {
          if (on === undefined) {
            if (this.classList.set.has(c)) this.classList.set.delete(c);
            else this.classList.set.add(c);
          } else if (on) this.classList.set.add(c);
          else this.classList.set.delete(c);
        },
        contains: c => this.classList.set.has(c)
      };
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
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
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
    dispatch(type) {
      for (const fn of this.listeners.get(type) || []) fn({preventDefault() {}, target: this});
    }
    click() { this.dispatch('click'); }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) c.findAll(pred, out);
      return out;
    }
  }
  return {
    createElement: tag => new El(tag),
    El
  };
}

function sampleModelsPayload({canModify = true, canUseReserve = true, at100 = false, reserveExhausted = false} = {}) {
  return {
    ok: true,
    schema: 2,
    case_id: 'caso-demo',
    can_modify_policy: canModify,
    can_use_director_reserve: canUseReserve,
    providers: {
      openai: {provider: 'openai', configured: true, privacy_tier: 'enterprise_zero_retention'},
      google: {provider: 'google', configured: true, privacy_tier: 'enterprise_zero_retention'},
      anthropic: {provider: 'anthropic', configured: false, privacy_tier: 'enterprise_zero_retention'},
      groq: {provider: 'groq', configured: true, privacy_tier: 'public_free_tier'}
    },
    catalog: [
      {
        canonical_id: 'openai:gpt-6-luna', provider: 'openai', model: 'gpt-6-luna',
        lanes: ['fast_chat', 'deep_goals', 'council', 'presentations', 'pdf_ocr'],
        configured: true, eligible_for_private_case: true,
        tariff: {input_per_1k_micro_usd: 100, output_per_1k_micro_usd: 500}
      },
      {
        canonical_id: 'openai:gpt-6.2-sol', provider: 'openai', model: 'gpt-6.2-sol',
        lanes: ['fast_chat', 'deep_goals', 'council', 'presentations', 'pdf_ocr'],
        configured: true, eligible_for_private_case: true,
        tariff: {input_per_1k_micro_usd: 2000, output_per_1k_micro_usd: 10000}
      },
      {
        canonical_id: 'google:gemini-3.8-flash', provider: 'google', model: 'gemini-3.8-flash',
        lanes: ['fast_chat', 'deep_goals', 'council', 'computer_use', 'presentations', 'pdf_ocr'],
        configured: true, eligible_for_private_case: true,
        tariff: {input_per_1k_micro_usd: 750, output_per_1k_micro_usd: 3750}
      },
      {
        canonical_id: 'anthropic:claude-sonnet-5.5', provider: 'anthropic', model: 'claude-sonnet-5.5',
        lanes: ['fast_chat', 'council', 'computer_use'],
        configured: false, eligible_for_private_case: false, ineligible_reason: 'provider_not_configured',
        tariff: {input_per_1k_micro_usd: 2000, output_per_1k_micro_usd: 10000}
      },
      {
        canonical_id: 'groq:openai/gpt-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b',
        lanes: ['fast_chat'],
        configured: true, eligible_for_private_case: false, ineligible_reason: 'privacy_tier_blocked',
        tariff: {input_per_1k_micro_usd: 1000, output_per_1k_micro_usd: 2000}
      },
      {
        canonical_id: 'openai:gpt-live-1.2', provider: 'openai', model: 'gpt-live-1.2',
        lanes: ['voice_live'], configured: true, eligible_for_private_case: true,
        tariff: {per_minute_audio_micro_usd: 50000, per_minute_video_micro_usd: 70000}
      },
      {
        canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1',
        lanes: ['voice_live'], configured: true, eligible_for_private_case: true,
        tariff: {per_minute_audio_micro_usd: 45000, per_minute_video_micro_usd: 65000}
      }
    ],
    policy: {
      global: {preset: 'equilibrado', lanes: {}},
      case_override: null,
      effective: {
        fast_chat: {preset: 'equilibrado', primary: 'openai:gpt-6.2-sol', effort: 'low'},
        deep_goals: {preset: 'equilibrado', primary: 'openai:gpt-6.2-sol', effort: 'medium'},
        voice_live: {preset: 'equilibrado', primary: 'openai:gpt-live-1.2', delegated: 'openai:gpt-6-luna'},
        council: {preset: 'equilibrado', primary: 'openai:gpt-6.2-sol', roles: {critic: 'google:gemini-3.8-flash'}},
        computer_use: {preset: 'equilibrado', primary: 'google:gemini-3.8-flash'},
        presentations: {preset: 'equilibrado', primary: 'google:gemini-3.8-flash'},
        pdf_ocr: {preset: 'equilibrado', primary: 'google:gemini-3.8-flash'}
      }
    },
    budget_bounds: {min_monthly_usd: 5, max_monthly_usd: 250, default_monthly_usd: 40, default_director_reserve_usd: 8},
    billing: {
      policy: {total_cap_micro_usd: 40_000_000, ordinary_cap_micro_usd: 32_000_000, director_reserve_micro_usd: 8_000_000},
      ordinary: {
        cap_micro_usd: 32_000_000,
        effective_micro_usd: at100 ? 32_000_000 : 12_000_000,
        at_70: at100,
        at_90: at100,
        at_100: at100
      },
      director_reserve: {
        cap_micro_usd: 8_000_000,
        effective_micro_usd: reserveExhausted ? 8_000_000 : 0,
        remaining_micro_usd: reserveExhausted ? 0 : 8_000_000,
        exhausted: reserveExhausted
      },
      total_effective_micro_usd: at100 ? (reserveExhausted ? 40_000_000 : 32_000_000) : 12_000_000
    }
  };
}

test('1. fast-lane.mjs expone models(), saveModelPolicy(), y reenvía model_override + use_director_reserve en turn()', async () => {
  const now = 1_700_000_000_000;
  const humanToken = makeFakeToken({v: 1, case_id: 'caso-demo', sub: 'dir', channel: 'human_ui', human_approve: true, director_reserve: true});
  const calls = [];
  const client = createFastLaneClient({
    channel: 'human_ui',
    now: () => now,
    mint: async ({case_id}) => ({
      ok: true, case_id, channel: 'human_ui', token: humanToken,
      endpoint: 'https://yod-cloud-room.onrender.com', expires_at: now + 600_000
    }),
    fetchImpl: async (url, init) => {
      calls.push({url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null});
      if (url.endsWith('/fast/models')) {
        return new Response(JSON.stringify(sampleModelsPayload()), {status: 200});
      }
      if (url.endsWith('/fast/model-policy')) {
        if (JSON.parse(init.body).preset === 'forbidden') {
          return new Response(JSON.stringify({ok: false, error: 'voice_credential_cannot_modify_policy'}), {status: 403});
        }
        return new Response(JSON.stringify({ok: true, policy: {global: {preset: 'ahorro'}}}), {status: 200});
      }
      if (url.endsWith('/fast/turn')) {
        const sse = [
          'event: ack\ndata: {"request_id":"req-1"}\n\n',
          'event: route\ndata: {"provider":"google","model":"gemini-3.8-flash","canonical_id":"google:gemini-3.8-flash","effort":"medium","preset":"equilibrado","fallback_from":null}\n\n',
          'event: delta\ndata: {"text":"Hola"}\n\n',
          'event: final\ndata: {"request_id":"req-1","reply":"Hola","provider":"google","model":"gemini-3.8-flash","canonical_id":"google:gemini-3.8-flash","effort":"medium","tier":"standard"}\n\n',
          'event: saved\ndata: {"saved":true,"request_id":"req-1"}\n\n'
        ].join('');
        return new Response(new ReadableStream({
          start(c) { c.enqueue(new TextEncoder().encode(sse)); c.close(); }
        }), {status: 200, headers: {'Content-Type': 'text/event-stream'}});
      }
      return new Response('{}', {status: 404});
    }
  });

  const models = await client.models('caso-demo');
  assert.equal(models.ok, true);
  assert.equal(models.schema, 2);

  const saved = await client.saveModelPolicy('caso-demo', {scope: 'global', preset: 'ahorro'});
  assert.equal(saved.ok, true);

  await assert.rejects(() => client.saveModelPolicy('caso-demo', {preset: 'forbidden'}), err => {
    assert.ok(err instanceof FastLaneError);
    assert.equal(err.code, 'voice_credential_cannot_modify_policy');
    return true;
  });

  const turnRes = await client.turn({
    case_id: 'caso-demo',
    message: 'Hola',
    request_id: 'req-1',
    model_override: {model_id: 'google:gemini-3.8-flash', effort: 'medium'},
    use_director_reserve: true
  });
  assert.equal(turnRes.final.provider, 'google');
  const turnCall = calls.find(c => c.url.endsWith('/fast/turn'));
  assert.deepEqual(turnCall.body.model_override, {model_id: 'google:gemini-3.8-flash', effort: 'medium'});
  assert.equal(turnCall.body.use_director_reserve, true);
});

test('2. model-selector.mjs: píldora compacta, presets, esfuerzo sin max, badge transparencia, medidor presupuesto + Reserva Dirección y voz Live', async () => {
  // Formatting & effort invariants
  assert.equal(PRESET_META.length, 5);
  assert.deepEqual(EFFORT_OPTIONS.map(e => e.id), ['low', 'medium', 'high']);
  assert.equal(EFFORT_OPTIONS.some(e => e.id === 'max'), false, 'Nunca esfuerzo max');
  assert.equal(formatMicroUsd(40_000_000), '$40.00');
  assert.equal(formatMicroUsd(8_000_000), '$8.00');
  assert.equal(formatTariffHint({input_per_1k_micro_usd: 100, output_per_1k_micro_usd: 500}), '$0.10 / $0.50 por 1M');
  assert.equal(formatTariffHint({per_minute_audio_micro_usd: 50000, per_minute_video_micro_usd: 70000}), '$0.05–$0.07/min');

  const directBadge = formatResponseBadge({provider: 'google', model: 'gemini-3.8-flash'});
  assert.equal(directBadge.text, 'Gemini · gemini-3.8-flash');
  const fbBadge = formatResponseBadge({provider: 'google', model: 'gemini-3.8-flash', fallback_from: 'openai:gpt-6.2-sol'});
  assert.match(fbBadge.text, /Gemini · gemini-3\.8-flash \(respaldo desde openai:gpt-6\.2-sol\)/);

  // Reserve button visibility strictly gated by Director permission + ordinary at 100% + reserve not exhausted
  const meterNormal = computeBudgetMeterModel(sampleModelsPayload({at100: false}).billing, true);
  assert.equal(meterNormal.showReserveButton, false);
  const meterAt100NonDir = computeBudgetMeterModel(sampleModelsPayload({at100: true}).billing, false);
  assert.equal(meterAt100NonDir.showReserveButton, false);
  const meterAt100Dir = computeBudgetMeterModel(sampleModelsPayload({at100: true}).billing, true);
  assert.equal(meterAt100Dir.showReserveButton, true);
  assert.equal(meterAt100Dir.level, 'critical');
  assert.equal(meterAt100Dir.reserveLabel, '$8.00');
  const meterExhausted = computeBudgetMeterModel(sampleModelsPayload({at100: true, reserveExhausted: true}).billing, true);
  assert.equal(meterExhausted.showReserveButton, false);

  // Interactive DOM mounting with fake doc
  const doc = makeFakeDoc();
  const host = doc.createElement('div');
  const voiceHost = doc.createElement('div');
  const savedPatches = [];
  const fakeClient = {
    models: async () => sampleModelsPayload({canModify: true, canUseReserve: true, at100: true}),
    saveModelPolicy: async (_caseId, patch) => {
      savedPatches.push(patch);
      return {ok: true, policy: {global: {preset: 'equilibrado'}, case_override: {preset: patch.case_override?.preset || null}, effective: sampleModelsPayload().policy.effective}};
    }
  };

  const selector = createModelSelector({
    doc,
    host,
    voiceOptionsHost: voiceHost,
    getCaseId: () => 'caso-demo',
    getClient: () => fakeClient
  });
  await selector.refresh('caso-demo');

  // Verify disabled options for unconfigured / privacy-blocked models
  const allOptions = host.findAll(el => el.tagName === 'OPTION');
  const claudeOpt = allOptions.find(o => o.value === 'anthropic:claude-sonnet-5.5');
  const groqOpt = allOptions.find(o => o.value === 'groq:openai/gpt-oss-120b');
  const geminiOpt = allOptions.find(o => o.value === 'google:gemini-3.8-flash');
  assert.equal(claudeOpt.disabled, true);
  assert.equal(groqOpt.disabled, true);
  assert.equal(geminiOpt.disabled, false);

  // Director activates Director Reserve button -> turnOptions carries use_director_reserve: true
  const reserveBtn = host.findAll(el => el.className === 'm18-reserve-btn')[0];
  assert.equal(reserveBtn.hidden, false);
  assert.match(reserveBtn.textContent, /Activar Reserva de Dirección \(\$8\.00\)/);
  reserveBtn.click();
  assert.equal(selector.getTurnOptions().use_director_reserve, true);

  // Select model + effort for next turn
  const selectEl = host.findAll(el => el.tagName === 'SELECT')[0];
  selectEl.value = 'google:gemini-3.8-flash';
  selectEl.dispatch('change');
  const highBtn = host.findAll(el => el.dataset.effort === 'high')[0];
  highBtn.click();
  assert.deepEqual(selector.getTurnOptions(), {
    model_override: {model_id: 'google:gemini-3.8-flash', effort: 'high'},
    use_director_reserve: true
  });

  // Voice Live + delegated selector ready for M18-02
  const voiceSelects = voiceHost.findAll(el => el.tagName === 'SELECT');
  assert.equal(voiceSelects.length, 2);
  voiceSelects[0].value = 'google:gemini-live-1';
  voiceSelects[0].dispatch('change');
  assert.equal(selector.getVoiceSelection().voice_live, 'google:gemini-live-1');
  assert.ok(savedPatches.some(p => p.case_override?.lanes?.voice_live?.primary === 'google:gemini-live-1'));

  selector.dispose();
});

test('3. os/motores-presupuesto.mjs: salud de proveedores, presets globales, 6 carriles + roles Consejo y presupuesto', async () => {
  assert.ok(LANE_LABELS.length >= 6);
  assert.equal(COUNCIL_ROLE_LABELS.length, 5);
  const provSummary = summarizeProviderHealth(sampleModelsPayload().providers);
  assert.equal(provSummary.find(p => p.provider === 'openai').configured, true);
  assert.equal(provSummary.find(p => p.provider === 'anthropic').configured, false);

  const doc = makeFakeDoc();
  const container = doc.createElement('div');
  const saved = [];
  const mintedChannels = [];
  const panel = mountMotoresPresupuesto({
    container,
    doc,
    transport: {
      listAuthorized: async () => ({ok: true, cases: [{case_id: 'caso-demo', name: 'Amalaya'}]}),
      mintFastSession: async payload => {
        mintedChannels.push(payload.channel);
        return {ok: true};
      }
    },
    clientFactory: () => ({
      models: async () => sampleModelsPayload(),
      saveModelPolicy: async (_id, patch) => {
        saved.push(patch);
        return {ok: true, policy: sampleModelsPayload().policy, billing: sampleModelsPayload().billing};
      }
    })
  });
  await panel.refresh();

  // Click global preset "Multi-proveedor"
  const multiBtn = container.findAll(el => el.dataset.preset === 'multi_proveedor')[0];
  assert.ok(multiBtn);
  multiBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(saved[0], {scope: 'global', preset: 'multi_proveedor'});

  // Verify budget save button sends monthly_usd + director_reserve_usd
  const budgetBtn = container.findAll(el => el.tagName === 'BUTTON' && el.textContent === 'Guardar presupuesto')[0];
  assert.ok(budgetBtn);
  budgetBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(saved[1], {scope: 'global', budget: {monthly_usd: 40, director_reserve_usd: 8}});

  panel.dispose();
  assert.equal(mintedChannels.length, 0); // clientFactory used in unit test
});

test('4. Cero regresiones Portal: agents.js intacto (<500 B)', () => {
  const size = statSync(join(ROOT, 'despacho3d', 'agents.js')).size;
  assert.equal(size, 470, `agents.js debe permanecer intacto en 470 B, obtenido ${size}`);
});

test('5. Resiliencia carga de modelos: getTransport dinámico, priorización de autones conectados, fallback voice selects y reintento explícito', async () => {
  // 5a. Motores y Presupuesto: getTransport arrives late + skips record_only/unconnected autons + falls back to next ready case
  const doc1 = makeFakeDoc();
  const container1 = doc1.createElement('div');
  let liveTransport = null;
  const queriedCases = [];
  const panel = mountMotoresPresupuesto({
    container: container1,
    doc: doc1,
    getTransport: () => liveTransport,
    clientFactory: cid => ({
      models: async id => {
        queriedCases.push(id);
        if (id === 'broken-ready') throw Object.assign(new Error('unavailable'), {code: 'unavailable'});
        return {...sampleModelsPayload(), case_id: id};
      }
    })
  });
  const firstTry = await panel.refresh();
  assert.equal(firstTry, false);
  const retryBtn1 = container1.findAll(el => el.className.includes('motores-retry-btn'))[0];
  assert.ok(retryBtn1 && retryBtn1.hidden === false, 'Debe mostrar botón Reintentar si no hay transporte aún');

  liveTransport = {
    listAuthorized: async () => ({
      ok: true,
      cases: [
        {case_id: 'solo-registro', name: 'Solo Registro', record_only: true, can_enqueue: false, agent_ready: false},
        {case_id: 'broken-ready', name: 'Caído', can_enqueue: true, agent_ready: true},
        {case_id: 'torre-ruisenor', name: 'Torre Ruiseñor', can_enqueue: true, agent_ready: true}
      ]
    })
  };
  const secondTry = await panel.refresh();
  assert.equal(secondTry, true);
  assert.deepEqual(queriedCases, ['broken-ready', 'torre-ruisenor']);
  assert.equal(panel.getState().selectedCaseId, 'torre-ruisenor');
  const caseSelect = container1.findAll(el => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Seleccionar autón')[0];
  assert.ok(caseSelect);
  const disabledOpt = caseSelect.children.find(o => o.value === 'solo-registro');
  assert.equal(disabledOpt.disabled, true);
  assert.match(disabledOpt.textContent, /sin motor conectado/);
  panel.dispose();

  // 5b. model-selector: voice selects never blank before load, shows error + retry button on failure, recovers cleanly
  const doc2 = makeFakeDoc();
  const host2 = doc2.createElement('div');
  const voiceHost2 = doc2.createElement('div');
  let failModels = true;
  const sel = createModelSelector({
    doc: doc2,
    host: host2,
    voiceOptionsHost: voiceHost2,
    getCaseId: () => 'caso-demo',
    getClient: () => ({
      models: async () => {
        if (failModels) throw new Error('unavailable');
        return sampleModelsPayload();
      }
    })
  });
  const vSelectsBefore = voiceHost2.findAll(el => el.tagName === 'SELECT');
  assert.equal(vSelectsBefore.length, 2);
  assert.ok(vSelectsBefore[0].children.length >= 1, 'Motor de voz Live nunca debe quedar vacío');
  assert.ok(vSelectsBefore[1].children.length >= 1, 'Modelo delegado nunca debe quedar vacío');

  const ok1 = await sel.refresh('caso-demo');
  assert.equal(ok1, false);
  failModels = false;
  const ok2 = await sel.refresh('caso-demo');
  assert.equal(ok2, true);
  assert.equal(sel.getState().preset, 'equilibrado');
  sel.dispose();

  // 5c. fast-lane ensure(caseId): isolates concurrent mints by caseId and retries once on transport_busy
  const now = Date.now();
  let busyOnce = true;
  const mints = [];
  const client = createFastLaneClient({
    channel: 'human_ui',
    now: () => now,
    mint: async ({case_id}) => {
      mints.push(case_id);
      if (case_id === 'caso-a' && busyOnce) {
        busyOnce = false;
        throw new Error('transport_busy');
      }
      return {
        ok: true,
        case_id,
        channel: 'human_ui',
        endpoint: 'https://yod-cloud-room.onrender.com',
        expires_at: now + 300_000,
        token: makeFakeToken({v: 1, case_id, sub: 'dir@aurum.test', channel: 'human_ui', iat: now, exp: now + 300_000})
      };
    },
    fetchImpl: async (_url, opts) => ({
      ok: true,
      status: 200,
      headers: {get: () => null},
      json: async () => ({ok: true, auth: opts.headers.Authorization})
    })
  });
  const [resA, resB] = await Promise.all([client.models('caso-a'), client.models('caso-b')]);
  assert.equal(resA.ok, true);
  assert.equal(resB.ok, true);
  assert.ok(mints.filter(x => x === 'caso-a').length >= 2, 'Debe reintentar transport_busy una vez');
  assert.ok(mints.includes('caso-b'), 'Debe emitir token separado para caso-b');
});

test('6. Ola A Portal: Puesto 2 conserva selector de modelos, #/embudo oculta #motores, polling ocioso 60s, allow display-capture/WebAuthn, referrerPolicy PPP y archivo de Consejo', () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const maquinasSrc = readFileSync(join(repoRoot, 'os/maquinas.js'), 'utf8');
  assert.match(maquinasSrc, /sec\.hidden\s*=\s*oculto/, 'maquinas.js debe aplicar el atributo hidden para resistir el barrido .admin-only de app.js en #/embudo');
  assert.match(maquinasSrc, /display-capture;\s*publickey-credentials-get/, 'maquinas.js debe asegurar display-capture y publickey-credentials-get en #despachoFrame');

  const puestoSrc = readFileSync(join(repoRoot, 'despacho3d/puesto-agente.mjs'), 'utf8');
  assert.match(puestoSrc, /querySelector\('\.m18-chat-selector-host'\)/, 'puesto-agente.mjs debe mover .m18-chat-selector-host a .puesto-chat-content');

  const liveCoreSrc = readFileSync(join(repoRoot, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.match(liveCoreSrc, /_lastIdlePollAt.*60000/, 'chatTimer ocioso debe esperar 60s para no bloquear #station-send');

  const wsSrc = readFileSync(join(repoRoot, 'despacho3d/agent-workspace-core.mjs'), 'utf8');
  assert.match(wsSrc, /referrerPolicy=boardLink\.bridge\?'strict-origin-when-cross-origin':'no-referrer'/, 'PPP iframe debe enviar strict-origin-when-cross-origin para Cloudflare Pages');

  const tpSrc = readFileSync(join(repoRoot, 'despacho3d/tu-palabra.mjs'), 'utf8');
  assert.match(tpSrc, /case_id:\s*item\.case_id/, 'Tu Palabra debe enviar case_id en /tu-palabra/decide');

  const cvSrc = readFileSync(join(repoRoot, 'despacho3d/council-view.mjs'), 'utf8');
  assert.match(cvSrc, /\/council\/archive/, 'council-view.mjs debe exponer el botón de archivo de sesiones cerradas');
});
