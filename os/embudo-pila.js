/* ==========================================================================
   YOD OS · Embudo comercial (Concepto 1: Pila Diaria · 1 Gesto)
   Conectado a SALA_GAS, YodMarketing (CRM) y datos públicos de embudo/manifiesto.
   Cero captura manual de citas/cierres · Enfocado 100% en Embudo comercial.
   ========================================================================== */
(function (root) {
  'use strict';

  var SALA_ORIGIN = 'https://yodesarrollomx.github.io/sala-edicion/';
  var MANIFIESTO_URL = SALA_ORIGIN + 'datos/manifiesto.json';
  var EMBUDO_JSON_URL = SALA_ORIGIN + 'datos/embudo.json';
  var CACHE_KEY = 'yod_embudo_pila_cache_v1';
  var THEME_KEY = 'yod_embudo_theme_v1';
  var PUBLICADAS_LS = 'sala_publicadas_v1';
  var DRIVE_URL_RE = /^https:\/\/drive\.google\.com\//;
  var HTTP_URL_RE = /^https?:\/\/[^\s"<>]{4,300}$/;

  var CHISPA_EJEMPLOS = [
    'Un dueño preguntó si le conviene vender hoy o aportar su terreno',
    'Muchos propietarios no saben cuánto espacio quita el estacionamiento',
    'Dos hermanos llevan años sin acuerdo sobre un lote heredado'
  ];

  // ── Helpers puros (también expuestos para pruebas unitarias en Node) ────
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function resolveAssetUrl(src) {
    var s = String(src || '').trim();
    if (!s) return '';
    if (/^(data:|https?:\/\/)/i.test(s)) return s;
    return SALA_ORIGIN + s.replace(/^\.?\//, '');
  }

  function cleanSpark(raw) {
    return String(raw || '').trim().replace(/^¿?\s*y\s+si\b[\s,]*/i, '') || 'decidir qué hacer con un terreno urbano';
  }

  function shortTopic(raw) {
    return cleanSpark(raw).replace(/[¿?¡!.,;:]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 7).join(' ');
  }

  function buildAnglesFromSpark(raw) {
    var topic = shortTopic(raw);
    return [
      {
        etiqueta: 'Dato duro · Carrusel 5',
        categoria: 'ganador',
        badge: '70% Ganador',
        formato: 'Carrusel · 5 láminas',
        tipo: 'carrusel',
        angulo: 'Dato duro · ' + topic,
        titulo: '3 cifras clave sobre: ' + topic,
        gancho: 'Compara costo oculto, COS/CUS y retorno antes de decidir.',
        motif: 'bars',
        video: false
      },
      {
        etiqueta: 'Historia real · Carrusel 5',
        categoria: 'ganador',
        badge: '70% Ganador',
        formato: 'Carrusel · 5 láminas',
        tipo: 'carrusel',
        angulo: 'Historia real · ' + topic,
        titulo: 'Lo que pasa al no poner números en: ' + topic,
        gancho: 'Escena cotidiana de propietarios que destraban acuerdos en una junta.',
        motif: 'horizon',
        video: false
      },
      {
        etiqueta: 'Experimento · Video 15 s',
        categoria: 'experimento',
        badge: '30% Experimento',
        formato: 'Video hablado · 15 s',
        tipo: 'video',
        angulo: 'Video 15 s · ' + topic,
        titulo: 'En 15 segundos: cómo resolver ' + topic,
        gancho: 'Guion directo a cámara cerrando al Plan de Potencial Personalizado.',
        motif: 'blueprint',
        video: true
      }
    ];
  }

  function buildUtm(slug, canal, fecha) {
    var src = canal === 'fb' ? 'facebook' : 'instagram';
    var camp = (canal || 'ig') + '-' + (fecha || todayIso());
    return 'https://yodesarrollomx.github.io/plan-potencial/?utm_source=' + src + '&utm_medium=social&utm_campaign=' + camp + '&utm_content=' + encodeURIComponent(slug || 'yod');
  }

  function svgLamina(cfg) {
    var c = cfg || {};
    var bg1 = c.bg1 || '#1c1812';
    var bg2 = c.bg2 || '#2f271b';
    var accent = c.accent || '#D4B475';
    var n = c.n ? ('0' + c.n).slice(-2) : '01';
    var total = c.total ? ('0' + c.total).slice(-2) : '01';
    var l1 = esc((c.l1 || '').slice(0, 24));
    var l2 = esc((c.l2 || '').slice(0, 24));
    var motif = c.motif === 'bars'
      ? '<g><rect x="92" y="290" width="88" height="110" rx="6" fill="rgba(255,255,255,0.09)"/><rect x="204" y="220" width="88" height="180" rx="6" fill="rgba(212,180,117,0.28)" stroke="#D4B475" stroke-width="1.2"/><rect x="316" y="150" width="88" height="250" rx="6" fill="rgba(212,180,117,0.52)"/><rect x="428" y="190" width="88" height="210" rx="6" fill="rgba(255,255,255,0.13)"/></g>'
      : c.motif === 'blueprint'
      ? '<g fill="none" stroke="rgba(212,180,117,0.28)" stroke-width="1.4"><rect x="76" y="135" width="448" height="260" rx="4"/><path d="M76 265 H360 V135 M220 265 V395 M360 220 H524"/><circle cx="360" cy="265" r="46" stroke="#D4B475" stroke-dasharray="5 5"/><rect x="235" y="152" width="108" height="94" fill="rgba(212,180,117,0.14)"/></g>'
      : '<g fill="none" stroke="rgba(212,180,117,0.25)" stroke-width="1.4"><path d="M50 380 L190 175 L340 285 L465 140 L560 245 L560 395 L50 395 Z" fill="rgba(212,180,117,0.10)"/><circle cx="465" cy="140" r="10" fill="#D4B475"/></g>';

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + bg1 + '"/><stop offset="100%" stop-color="' + bg2 + '"/></linearGradient></defs>' +
      '<rect width="600" height="750" fill="url(#g)"/>' +
      motif +
      '<text x="568" y="714" text-anchor="end" fill="rgba(246,242,234,0.60)" font-family="monospace" font-size="13">' + n + ' / ' + total + '</text>' +
      '<text x="34" y="575" fill="#ffffff" font-family="Georgia,serif" font-size="32">' + l1 + '</text>' +
      '<text x="34" y="618" fill="' + accent + '" font-family="Georgia,serif" font-size="30" font-style="italic">' + l2 + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function isProposalDone(p, decEntry) {
    if (!decEntry || typeof decEntry !== 'object') return false;
    var marks = Array.isArray(decEntry.laminas) ? decEntry.laminas : [];
    var isEje = p.tipo === 'eje' || (!(p.laminas && p.laminas.length) && Array.isArray(p.opciones) && p.opciones.length > 0);
    if (isEje) {
      var optCount = (p.opciones || []).length;
      if (!optCount) return false;
      var slice = marks.slice(0, optCount);
      return slice.some(function (x) { return x === 'si'; }) || slice.filter(function (x) { return x === 'no'; }).length >= optCount;
    }
    var count = (p.laminas || []).length;
    if (!count) return false;
    var decided = 0;
    for (var i = 0; i < count; i++) {
      if (marks[i] === 'si' || marks[i] === 'no') decided++;
    }
    return decided >= count;
  }

  function extractPendingProposals(diaPayload) {
    var data = diaPayload && typeof diaPayload === 'object' ? diaPayload : {};
    var propuestas = Array.isArray(data.propuestas) ? data.propuestas : [];
    var decMap = (data.decisiones && data.decisiones.propuestas && typeof data.decisiones.propuestas === 'object') ? data.decisiones.propuestas : {};
    return propuestas.filter(function (p) {
      return p && p.id && !isProposalDone(p, decMap[p.id]);
    }).map(function (p) {
      var isEje = p.tipo === 'eje' || (!(p.laminas && p.laminas.length) && Array.isArray(p.opciones) && p.opciones.length > 0);
      var rawLaminas = isEje ? (p.opciones || []) : (p.laminas || []);
      var total = rawLaminas.length || 1;
      var laminas = rawLaminas.map(function (item, idx) {
        if (typeof item === 'string') {
          return {
            n: idx + 1,
            visual: resolveAssetUrl(item),
            titular: idx === 0 ? p.titulo : ('Lámina ' + (idx + 1)),
            subtexto: p.origen || ''
          };
        }
        var o = item && typeof item === 'object' ? item : {};
        var src = o.src || o.img || o.visual || '';
        return {
          n: idx + 1,
          visual: src ? resolveAssetUrl(src) : svgLamina({
            motif: isEje ? 'horizon' : 'blueprint',
            l1: o.titulo || p.titulo,
            l2: (o.texto || '').slice(0, 24),
            n: idx + 1,
            total: total
          }),
          titular: o.titulo || ('Opción ' + (idx + 1)),
          subtexto: o.texto || o.subtexto || o.dice || ''
        };
      });
      if (!laminas.length) {
        laminas.push({
          n: 1,
          visual: svgLamina({ motif: 'bars', l1: p.titulo, l2: 'Plan de Potencial', n: 1, total: 1 }),
          titular: p.titulo,
          subtexto: ''
        });
      }
      var notaSayri = '';
      if (Array.isArray(p.notas_consejo) && p.notas_consejo.length) notaSayri = String(p.notas_consejo[0] || '');
      else if (p.nota_sayri) notaSayri = String(p.nota_sayri);

      return {
        id: String(p.id),
        titulo: String(p.titulo || 'Propuesta sin título'),
        tipo: p.tipo || (isEje ? 'eje' : 'laminas'),
        isEje: isEje,
        formato: isEje ? 'Eje · ' + total + ' opciones' : (p.video ? 'Video' : (total > 1 ? 'Carrusel · ' + total + ' láminas' : 'Lámina · 1 imagen')),
        angulo: p.origen ? ('Propuesta · ' + String(p.origen).slice(0, 28)) : (isEje ? 'Elegir ángulo semanal' : 'Yo Desarrollo · Sala'),
        categoria_creativa: p.categoria_creativa || 'ganador',
        nota_sayri: notaSayri,
        laminas: laminas
      };
    });
  }

  function extractReadyQueue(expPayload, publishedMap) {
    var data = expPayload && typeof expPayload === 'object' ? expPayload : {};
    var exps = data.expedientes && typeof data.expedientes === 'object' && !Array.isArray(data.expedientes)
      ? data.expedientes
      : {};
    var pubLocal = publishedMap && typeof publishedMap === 'object' ? publishedMap : {};
    var serverPubs = {};
    if (Array.isArray(data.publicadas)) {
      data.publicadas.forEach(function (n) { if (n) serverPubs[String(n)] = true; });
    }
    var list = [];
    Object.keys(exps).forEach(function (nombre) {
      var e = exps[nombre];
      if (!e || typeof e !== 'object') return;
      var paq = e.paquete;
      if (!paq || !Array.isArray(paq.imagenes) || !paq.imagenes.length) return;
      if (pubLocal[nombre] || serverPubs[nombre]) return;
      var copyObj = e.copy && typeof e.copy === 'object' ? e.copy : {};
      var textoBase = String(copyObj.texto || '');
      var laminas = paq.imagenes.map(function (im, idx) {
        var o = im && typeof im === 'object' ? im : { src: im };
        return { n: Number(o.n) || idx + 1, visual: resolveAssetUrl(o.src || ''), dice: o.dice || '' };
      });
      list.push({
        id: nombre,
        nombre: nombre,
        slug: String(paq.slug || nombre),
        titulo: nombre,
        formato: String(paq.formato || 'Carrusel') + ' · ' + laminas.length + (laminas.length === 1 ? ' imagen' : ' imágenes'),
        orden: Number(paq.orden) || 999,
        drive_url: DRIVE_URL_RE.test(String(paq.url || '')) ? String(paq.url) : '',
        copy_texto: textoBase,
        copy_ig: String(copyObj.instagram || textoBase),
        copy_fb: String(copyObj.facebook || textoBase),
        copy_comentario: String(copyObj.comentario || buildUtm(paq.slug || nombre, 'ig', todayIso())),
        visual: (laminas[0] && laminas[0].visual) || svgLamina({ motif: 'blueprint', l1: nombre, l2: 'Lista para salir' }),
        laminas: laminas
      });
    });
    list.sort(function (a, b) {
      return a.orden - b.orden || a.nombre.localeCompare(b.nombre);
    });
    return list;
  }

  function readTopWinners(embudoJson) {
    var list = Array.isArray(embudoJson && embudoJson.aprendizaje) ? embudoJson.aprendizaje : [];
    var yodOnly = list.filter(function (item) {
      return !item.cuenta || /yo\s*desarrollo/i.test(String(item.cuenta));
    });
    return (yodOnly.length ? yodOnly : list).slice(0, 4).map(function (item) {
      return {
        titulo: String(item.titulo || 'Publicación'),
        formato: String(item.formato || 'Post'),
        alcance: item.alcance != null ? Number(item.alcance) : null,
        er: item.er != null ? Number(item.er) : null,
        fecha: String(item.fecha || ''),
        permalink: HTTP_URL_RE.test(String(item.permalink || '')) ? String(item.permalink) : ''
      };
    });
  }

  function buildDecisionPayload(cfg) {
    var o = cfg || {};
    var count = Math.max(1, Number(o.laminaCount) || 1);
    var marks = [];
    for (var i = 0; i < count; i++) {
      marks.push(o.mark || 'pendiente');
    }
    if (o.isEje && o.mark === 'si') {
      marks = marks.map(function (_, idx) { return idx === (Number(o.selectedIdx) || 0) ? 'si' : ''; });
    }
    var prop = {};
    prop[String(o.pieceId)] = {
      nota: String(o.note || ''),
      laminas: marks,
      notas: marks.map(function (_, idx) { return idx === 0 && o.note ? String(o.note) : ''; }),
      mejoras: marks.map(function () { return []; })
    };
    return {
      accion: 'decidir',
      clave: String(o.token || ''),
      fecha: String(o.fecha || todayIso()),
      envio_id: 'ep-' + Date.now().toString(36),
      ts: Date.now(),
      quien: String(o.role || 'editor'),
      nota_general: '',
      nota_estrategia: '',
      propuestas: prop
    };
  }

  function buildPublishPayload(cfg) {
    var o = cfg || {};
    var det = { texto: 'Publicada desde Embudo comercial (YOD OS)' };
    if (o.finalCopy && o.finalCopy !== o.originalCopy) {
      det.texto_final = String(o.finalCopy).slice(0, 2200);
    }
    return {
      accion: 'produccion',
      clave: String(o.token || ''),
      fecha: String(o.fecha || todayIso()),
      pieza: String(o.pieza || ''),
      estado: 'publicada',
      detalle: JSON.stringify(det),
      enlace: String(o.postUrl || ''),
      quien: String(o.role || 'editor')
    };
  }

  function buildIdeaPayload(cfg) {
    var o = cfg || {};
    return {
      accion: 'ideas',
      clave: String(o.token || ''),
      forzar: 1,
      filas: [{
        id: String(o.id || ('idea-' + Date.now().toString(36))),
        premisa: 'chispa-direccion',
        titulo: String(o.titulo || ''),
        formato: String(o.formato || ''),
        angulo: String(o.angulo || ''),
        estado: 'aprobada',
        origen: 'yod-os-pila',
        fecha: String(o.fecha || todayIso())
      }]
    };
  }

  function computeScore(cfg) {
    var o = cfg || {};
    if (o.leads == null && o.appointments == null && o.clients == null && o.postsWeek == null) {
      return o.doneCount > 0 ? Math.min(100, 40 + o.doneCount * 15) : null;
    }
    var postsPts = Math.min(25, Math.round(((Number(o.postsWeek) || 0) / 4) * 25));
    var citasPts = Math.min(35, Math.round(((Number(o.appointments) || 0) / 8) * 35));
    var cierresPts = Math.min(20, Math.round(((Number(o.clients) || 0) / 3) * 20));
    var hoyPts = o.pppClosedToday ? 20 : (o.doneCount > 0 ? 10 : 0);
    return Math.min(100, postsPts + citasPts + cierresPts + hoyPts);
  }

  var _internals = {
    cleanSpark: cleanSpark,
    shortTopic: shortTopic,
    buildAnglesFromSpark: buildAnglesFromSpark,
    buildUtm: buildUtm,
    extractPendingProposals: extractPendingProposals,
    extractReadyQueue: extractReadyQueue,
    buildDecisionPayload: buildDecisionPayload,
    buildPublishPayload: buildPublishPayload,
    buildIdeaPayload: buildIdeaPayload,
    computeScore: computeScore,
    resolveAssetUrl: resolveAssetUrl,
    svgLamina: svgLamina,
    readTopWinners: readTopWinners
  };

  if (typeof module !== 'undefined' && module.exports && typeof document === 'undefined') {
    module.exports = { _internals: _internals };
    return;
  }

  // ── Estado en vivo (sólo navegador) ─────────────────────────────────────
  var hostEl = null;
  var authState = {
    token: '',
    role: 'vista',
    profileReady: false,
    canOpenMarketing: false,
    salaGas: '',
    onOpenClassic: null
  };

  var state = {
    mounted: false,
    loading: false,
    usingBackup: false,
    fechaSala: todayIso(),
    porAprobar: [],
    colaListas: [],
    marketingSummary: null,
    embudoJson: null,
    activePieceId: null,
    slideIdx: 0,
    gridMode: false,
    publishedToday: false,
    pppClosedToday: false,
    approvedTodayCount: 0,
    dismissedStepsCount: 0,
    sparkText: CHISPA_EJEMPLOS[0],
    generatedAngles: buildAnglesFromSpark(CHISPA_EJEMPLOS[0]),
    sheetMode: null,
    sheetPayload: null,
    historyStack: [],
    pendingFlushTimers: [],
    theme: 'dark',
    fetchEpoch: 0
  };

  try {
    var savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') state.theme = savedTheme;
  } catch (_e) {}

  function tokenFingerprint(t) {
    return String(t || '').slice(-10);
  }

  function readPublicadasLS() {
    try {
      var raw = JSON.parse(localStorage.getItem(PUBLICADAS_LS) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (_e) { return {}; }
  }

  function writePublicadaLS(nombre, postUrl) {
    try {
      var cur = readPublicadasLS();
      cur[nombre] = { fecha: todayIso(), liga: postUrl || '', sello: '' };
      localStorage.setItem(PUBLICADAS_LS, JSON.stringify(cur));
    } catch (_e) {}
  }

  function readSessionCache(token) {
    if (!token) return null;
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!c || c.fp !== tokenFingerprint(token)) return null;
      if (Date.now() - (c.ts || 0) > 6 * 3600 * 1000) return null;
      return c;
    } catch (_e) { return null; }
  }

  function writeSessionCache(token) {
    if (!token) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        fp: tokenFingerprint(token),
        ts: Date.now(),
        fechaSala: state.fechaSala,
        porAprobar: state.porAprobar,
        colaListas: state.colaListas,
        embudoJson: state.embudoJson
      }));
    } catch (_e) {}
  }

  function clearPendingTimers() {
    state.pendingFlushTimers.forEach(function (id) { clearTimeout(id); });
    state.pendingFlushTimers = [];
  }

  function purge() {
    state.fetchEpoch++;
    clearPendingTimers();
    state.loading = false;
    state.usingBackup = false;
    state.porAprobar = [];
    state.colaListas = [];
    state.marketingSummary = null;
    state.embudoJson = null;
    state.activePieceId = null;
    state.slideIdx = 0;
    state.historyStack = [];
    state.sheetMode = null;
    try { localStorage.removeItem(CACHE_KEY); } catch (_e) {}
    if (state.mounted) render();
  }

  // ── Network Helpers ────────────────────────────────────────────────────
  function fetchJsonTimeout(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 10000) : null;
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .finally(function () { if (t) clearTimeout(t); });
  }

  function postSalaGas(payload) {
    if (!authState.salaGas || !authState.token) return Promise.resolve({ skipped: true });
    return fetch(authState.salaGas, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.text().then(function (txt) {
        try { return JSON.parse(txt); } catch (_e) { return { ok: r.ok }; }
      });
    });
  }

  function loadLiveData(force) {
    if (!authState.profileReady || !authState.canOpenMarketing || !authState.token) return Promise.resolve();
    var myEpoch = state.fetchEpoch;
    var token = authState.token;
    var gas = authState.salaGas;

    if (!force) {
      var cached = readSessionCache(token);
      if (cached) {
        state.fechaSala = cached.fechaSala || state.fechaSala;
        if (Array.isArray(cached.porAprobar)) state.porAprobar = cached.porAprobar;
        if (Array.isArray(cached.colaListas)) state.colaListas = cached.colaListas;
        if (cached.embudoJson) state.embudoJson = cached.embudoJson;
        if (state.porAprobar.length && !state.activePieceId) state.activePieceId = state.porAprobar[0].id;
      }
    }

    state.loading = true;
    render();

    var diaPromise = gas
      ? fetchJsonTimeout(gas + '?recurso=dia&clave=' + encodeURIComponent(token) + '&cb=' + Date.now(), 10000)
          .then(function (j) {
            if (!j || j.error || !Array.isArray(j.propuestas)) throw new Error((j && j.error) || 'dia_invalido');
            return { data: j, backup: false };
          })
          .catch(function () {
            return fetchJsonTimeout(MANIFIESTO_URL + '?v=' + Date.now(), 8000)
              .then(function (m) { return { data: m, backup: true }; });
          })
      : fetchJsonTimeout(MANIFIESTO_URL + '?v=' + Date.now(), 8000)
          .then(function (m) { return { data: m, backup: true }; });

    var expPromise = gas
      ? fetchJsonTimeout(gas + '?recurso=expedientes&clave=' + encodeURIComponent(token) + '&cb=' + Date.now(), 10000)
          .catch(function () { return null; })
      : Promise.resolve(null);

    var embPromise = fetchJsonTimeout(EMBUDO_JSON_URL + '?v=' + Date.now(), 8000)
      .catch(function () { return null; });

    var mktPromise = !state.marketingSummary && root.YodMarketing && typeof root.YodMarketing.load === 'function'
      ? root.YodMarketing.load(token).then(function (r) { return r && r.summary ? r.summary : null; }).catch(function () { return null; })
      : Promise.resolve(state.marketingSummary);

    return Promise.all([diaPromise, expPromise, embPromise, mktPromise]).then(function (res) {
      if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
      var diaRes = res[0];
      var expRes = res[1];
      var embRes = res[2];
      var mktRes = res[3];

      state.loading = false;
      if (diaRes && diaRes.data) {
        state.usingBackup = !!diaRes.backup;
        state.fechaSala = diaRes.data.fecha || todayIso();
        state.porAprobar = extractPendingProposals(diaRes.data);
        state.activePieceId = state.porAprobar[0] ? state.porAprobar[0].id : null;
        state.slideIdx = 0;
      }
      if (expRes) {
        state.colaListas = extractReadyQueue(expRes, readPublicadasLS());
      }
      if (embRes) state.embudoJson = embRes;
      if (mktRes) state.marketingSummary = mktRes;
      writeSessionCache(token);
      if (state.mounted) render();
    }).catch(function () {
      if (myEpoch !== state.fetchEpoch) return;
      state.loading = false;
      if (state.mounted) render();
    });
  }

  // ── Pila Diaria Dinámica ────────────────────────────────────────────────
  function buildStack() {
    var items = [];
    state.porAprobar.forEach(function (p) { items.push({ kind: 'approve', piece: p }); });
    if (!state.publishedToday && state.colaListas.length) {
      items.push({ kind: 'publish', piece: state.colaListas[0] });
    }
    if (!state.pppClosedToday) {
      items.push({ kind: 'ppp' });
    }
    return items;
  }

  function getActivePiece() {
    if (!state.porAprobar.length) return null;
    var p = state.porAprobar.find(function (x) { return x.id === state.activePieceId; });
    if (!p) {
      p = state.porAprobar[0];
      state.activePieceId = p.id;
      state.slideIdx = 0;
    }
    return p;
  }

  // ── Undo & Toast ───────────────────────────────────────────────────────
  var toastTimer = null;
  function q(id) { return hostEl ? hostEl.querySelector('#' + id) : null; }

  function showToast(msg, canUndo) {
    var t = q('epToast');
    if (!t) return;
    q('epToastMsg').textContent = msg;
    q('epToastUndo').hidden = !canUndo;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (t) t.hidden = true; }, 4000);
  }

  function saveUndo(pendingTimerId) {
    state.historyStack.push({
      timerId: pendingTimerId || null,
      porAprobar: state.porAprobar.slice(),
      colaListas: state.colaListas.slice(),
      activePieceId: state.activePieceId,
      slideIdx: state.slideIdx,
      gridMode: state.gridMode,
      publishedToday: state.publishedToday,
      pppClosedToday: state.pppClosedToday,
      approvedTodayCount: state.approvedTodayCount,
      dismissedStepsCount: state.dismissedStepsCount
    });
    if (state.historyStack.length > 14) state.historyStack.shift();
  }

  function undoLast() {
    var prev = state.historyStack.pop();
    if (!prev) return;
    if (prev.timerId) clearTimeout(prev.timerId);
    state.porAprobar = prev.porAprobar;
    state.colaListas = prev.colaListas;
    state.activePieceId = prev.activePieceId;
    state.slideIdx = prev.slideIdx;
    state.gridMode = prev.gridMode;
    state.publishedToday = prev.publishedToday;
    state.pppClosedToday = prev.pppClosedToday;
    state.approvedTodayCount = prev.approvedTodayCount;
    state.dismissedStepsCount = prev.dismissedStepsCount;
    var t = q('epToast');
    if (t) t.hidden = true;
    render();
    showToast('Deshecho', false);
  }

  function scheduleDecisionFlush(p, mark, note) {
    var epochAtCall = state.fetchEpoch;
    var tid = setTimeout(function () {
      if (epochAtCall !== state.fetchEpoch || !authState.token) return;
      var payload = buildDecisionPayload({
        token: authState.token,
        fecha: state.fechaSala,
        role: authState.role,
        pieceId: p.id,
        laminaCount: p.laminas.length,
        isEje: p.isEje,
        selectedIdx: state.slideIdx,
        mark: mark,
        note: note || ''
      });
      postSalaGas(payload).then(function (res) {
        if (res && /solo lee/i.test(String(res.error || ''))) {
          showToast('Acceso de solo lectura en Sala', false);
        } else if (res && res.error) {
          showToast('Aviso Sala: ' + String(res.error).slice(0, 42), false);
        } else if (res && res.ok) {
          writeSessionCache(authState.token);
        }
      }).catch(function () {
        showToast('Sin red al guardar en Sala', false);
      });
    }, 1500);
    state.pendingFlushTimers.push(tid);
    return tid;
  }

  function approvePiece(id) {
    var idx = state.porAprobar.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    var p = state.porAprobar[idx];
    var tid = scheduleDecisionFlush(p, 'si', '');
    saveUndo(tid);
    state.porAprobar.splice(idx, 1);
    state.approvedTodayCount += 1;
    state.dismissedStepsCount += 1;
    state.activePieceId = state.porAprobar[0] ? state.porAprobar[0].id : null;
    state.slideIdx = 0;
    if (!state.porAprobar.length) state.gridMode = false;
    writeSessionCache(authState.token);
    render();
    showToast('Aprobada · se guarda en Sala', true);
  }

  function discardPiece(id) {
    var idx = state.porAprobar.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    var p = state.porAprobar[idx];
    var tid = scheduleDecisionFlush(p, 'no', '');
    saveUndo(tid);
    state.porAprobar.splice(idx, 1);
    state.dismissedStepsCount += 1;
    state.activePieceId = state.porAprobar[0] ? state.porAprobar[0].id : null;
    state.slideIdx = 0;
    if (!state.porAprobar.length) state.gridMode = false;
    writeSessionCache(authState.token);
    render();
    showToast('Marcada como No va', true);
  }

  function sendChangeNote(id, note) {
    var idx = state.porAprobar.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    var p = state.porAprobar[idx];
    var tid = scheduleDecisionFlush(p, 'pendiente', note || 'Ajustar detalle');
    saveUndo(tid);
    state.porAprobar.splice(idx, 1);
    state.dismissedStepsCount += 1;
    state.activePieceId = state.porAprobar[0] ? state.porAprobar[0].id : null;
    state.slideIdx = 0;
    if (!state.porAprobar.length) state.gridMode = false;
    closeSheet();
    writeSessionCache(authState.token);
    render();
    showToast('Nota enviada a taller', true);
  }

  function publishQueuePiece(nombre, finalCopy, postUrl) {
    var idx = state.colaListas.findIndex(function (x) { return x.nombre === nombre; });
    if (idx < 0) return;
    var item = state.colaListas[idx];
    saveUndo(null);
    state.colaListas.splice(idx, 1);
    state.publishedToday = true;
    state.dismissedStepsCount += 1;
    writePublicadaLS(item.nombre, postUrl);
    writeSessionCache(authState.token);
    closeSheet();
    render();

    var payload = buildPublishPayload({
      token: authState.token,
      fecha: todayIso(),
      pieza: item.nombre,
      finalCopy: finalCopy,
      originalCopy: item.copy_texto,
      postUrl: postUrl,
      role: authState.role
    });
    postSalaGas(payload).then(function (res) {
      if (res && res.error) showToast('Guardada local · ' + String(res.error).slice(0, 38), false);
      else showToast('¡Publicada y anotada en Sala!', false);
    }).catch(function () {
      showToast('Anotada en este dispositivo', false);
    });
  }

  function pickIdeaAngle(idx) {
    var ang = state.generatedAngles[idx];
    if (!ang) return;
    var newId = 'idea-' + Date.now().toString(36);
    var newPiece = {
      id: newId,
      titulo: ang.titulo,
      tipo: ang.tipo,
      isEje: false,
      formato: ang.formato,
      angulo: ang.etiqueta,
      categoria_creativa: ang.categoria,
      nota_sayri: '',
      laminas: [{
        n: 1,
        titular: ang.titulo,
        subtexto: ang.gancho,
        visual: svgLamina({
          motif: ang.motif,
          l1: ang.titulo.slice(0, 22),
          l2: ang.titulo.slice(22, 44) || 'Plan de Potencial',
          n: 1,
          total: 1
        })
      }]
    };
    saveUndo(null);
    state.porAprobar.unshift(newPiece);
    state.activePieceId = newId;
    state.slideIdx = 0;
    state.gridMode = false;
    closeSheet();
    writeSessionCache(authState.token);
    render();

    postSalaGas(buildIdeaPayload({
      token: authState.token,
      id: newId,
      titulo: ang.titulo,
      formato: ang.formato,
      angulo: ang.etiqueta,
      fecha: todayIso()
    })).then(function () {
      showToast('Idea guardada y puesta al frente', false);
    }).catch(function () {
      showToast('Idea puesta al frente de tu pila', true);
    });
  }

  function copyClip(text, btn, okLabel) {
    function done(ok) {
      if (btn) {
        var prev = btn.innerHTML;
        btn.innerHTML = ok ? ('<i class="ti ti-check"></i> ' + (okLabel || 'Copiado')) : 'Manual';
        setTimeout(function () { btn.innerHTML = prev; }, 1500);
      }
      showToast(ok ? 'Copiado al portapapeles' : 'Copia el texto manualmente', false);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } else {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        done(ok);
      } catch (_e) { done(false); }
    }
  }

  // ── Renders ────────────────────────────────────────────────────────────
  function renderApproveStage(p) {
    if (state.gridMode) {
      return '<div class="ep-grid-scroll"><div class="ep-grid">' +
        state.porAprobar.map(function (item) {
          var cov = item.laminas[0] ? item.laminas[0].visual : '';
          return '<article class="ep-tile">' +
            '<div class="ep-tile-img" data-ep-focus="' + esc(item.id) + '"><img src="' + esc(cov) + '" alt="' + esc(item.titulo) + '" data-ep-fallback="1"></div>' +
            '<div class="ep-tile-foot">' +
              '<strong>' + esc(item.titulo) + '</strong>' +
              '<button class="ep-btn ep-btn-success ep-btn-sm ep-btn-full" type="button" data-ep-approve="' + esc(item.id) + '"><i class="ti ti-check"></i> Aprobar</button>' +
            '</div>' +
          '</article>';
        }).join('') +
      '</div></div>';
    }

    var slides = p.laminas || [];
    if (state.slideIdx >= slides.length) state.slideIdx = 0;
    var sl = slides[state.slideIdx] || slides[0];
    var isCover = state.slideIdx === 0;

    return '<div class="ep-card-wrap">' +
        '<div class="ep-stack-back" aria-hidden="true"></div>' +
        '<article class="ep-story-card" id="epSwipeCard" data-piece-id="' + esc(p.id) + '">' +
          '<div class="ep-story-art ' + (isCover ? '' : 'slide-detail') + '" data-ep-zoom="' + esc(sl.visual) + '">' +
            '<img src="' + esc(sl.visual) + '" alt="' + esc(sl.titular) + '" data-ep-fallback="1">' +
            '<div class="ep-story-scrim"></div>' +
          '</div>' +
          '<div class="ep-top-badges">' +
            '<span class="ep-story-pill gold">' + (p.categoria_creativa === 'experimento' ? '30% Experimento' : '70% Ganador') + (slides.length > 1 ? ' · L' + (state.slideIdx + 1) + '/' + slides.length : '') + (state.usingBackup ? ' · Respaldo' : '') + '</span>' +
            (p.nota_sayri ? '<button type="button" class="ep-story-pill note" data-ep-sayri="' + esc(p.id) + '"><i class="ti ti-message"></i> Consejo</button>' : '') +
          '</div>' +
          '<div class="ep-stamp ok" id="epStampOk"><i class="ti ti-check"></i> Aprobar</div>' +
          '<div class="ep-stamp no" id="epStampNo"><i class="ti ti-x"></i> No va</div>' +
          (slides.length > 1
            ? '<button class="ep-slide-arrow prev" type="button" data-ep-delta="-1" ' + (state.slideIdx === 0 ? 'disabled' : '') + ' aria-label="Anterior"><i class="ti ti-chevron-left"></i></button>' +
              '<button class="ep-slide-arrow next" type="button" data-ep-delta="1" ' + (state.slideIdx === slides.length - 1 ? 'disabled' : '') + ' aria-label="Siguiente"><i class="ti ti-chevron-right"></i></button>'
            : '') +
          '<div class="ep-caption">' +
            (slides.length > 1
              ? '<div class="ep-dots">' + slides.map(function (_, i) {
                  return '<button type="button" class="ep-dot ' + (i === state.slideIdx ? 'active' : '') + '" data-ep-slide="' + i + '" aria-label="Lámina ' + (i + 1) + '"></button>';
                }).join('') + '</div>'
              : '') +
            (isCover
              ? '<span class="ep-eyebrow">' + esc(p.angulo) + '</span>' +
                '<h3 class="ep-story-title">' + esc(p.titulo) + '</h3>' +
                '<p class="ep-story-sub">' + esc(p.formato) + '</p>'
              : '<span class="ep-eyebrow">' + esc(sl.titular) + '</span>' +
                '<p class="ep-story-sub">' + esc(sl.subtexto || '') + '</p>') +
          '</div>' +
        '</article>' +
      '</div>' +
      '<div class="ep-dock">' +
        '<button class="ep-circle-red" type="button" data-ep-discard="' + esc(p.id) + '" aria-label="No va" title="No va"><i class="ti ti-x"></i></button>' +
        '<button class="ep-circle-edit" type="button" data-ep-cambio="' + esc(p.id) + '" aria-label="Pedir cambio" title="Pedir cambio"><i class="ti ti-pencil"></i></button>' +
        '<button class="ep-approve-pill" type="button" data-ep-approve="' + esc(p.id) + '"><i class="ti ti-check"></i> Aprobar</button>' +
      '</div>';
  }

  function renderPublishStage(m) {
    return '<div class="ep-card-wrap">' +
        '<div class="ep-stack-back" aria-hidden="true"></div>' +
        '<article class="ep-story-card">' +
          '<div class="ep-story-art" data-ep-zoom="' + esc(m.visual) + '">' +
            '<img src="' + esc(m.visual) + '" alt="' + esc(m.titulo) + '" data-ep-fallback="1">' +
            '<div class="ep-story-scrim"></div>' +
          '</div>' +
          '<div class="ep-top-badges">' +
            '<span class="ep-story-pill gold">Lista para hoy · #' + state.colaListas.length + ' en cola</span>' +
            '<button type="button" class="ep-story-pill" id="epOpenColaBadge">Ver cola (' + state.colaListas.length + ')</button>' +
          '</div>' +
          '<div class="ep-caption">' +
            '<span class="ep-eyebrow">Toca publicar hoy</span>' +
            '<h3 class="ep-story-title">' + esc(m.titulo) + '</h3>' +
            '<p class="ep-story-sub">' + esc(m.formato) + ' · texto, imágenes en Drive y liga UTM listos</p>' +
          '</div>' +
        '</article>' +
      '</div>' +
      '<div class="ep-dock">' +
        '<button class="ep-circle-queue" type="button" id="epOpenColaBtn" aria-label="Ver toda la cola" title="Ver cola"><i class="ti ti-stack-2"></i></button>' +
        '<button class="ep-publish-pill" type="button" data-ep-launch="' + esc(m.nombre) + '"><i class="ti ti-send"></i> Copiar y publicar →</button>' +
      '</div>';
  }

  function renderPppStage() {
    var m = state.marketingSummary;
    var emb = state.embudoJson;
    var postsWeek = emb && emb.corpus && emb.corpus.semana && emb.corpus.semana.actual ? emb.corpus.semana.actual.posts : null;
    var leadsTxt = m && m.leads != null ? String(m.leads) : '—';
    var citasTxt = m && m.appointments != null ? String(m.appointments) : '—';
    var cierresTxt = m && m.clients != null ? String(m.clients) : '—';
    var citasPct = m && m.appointments != null ? Math.min(100, Math.round((m.appointments / 8) * 100)) : 0;
    var cierresPct = m && m.clients != null ? Math.min(100, Math.round((m.clients / 3) * 100)) : 0;
    var winners = readTopWinners(emb);
    var topPub = winners[0] || null;

    return '<section class="ep-ppp-card">' +
        '<div class="ep-ppp-hero">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            '<span class="ep-eyebrow">Último paso del día · Pulso PPP</span>' +
            '<span class="ep-pill ok"><i class="ti ti-sparkles"></i> Auto · sin captura manual</span>' +
          '</div>' +
          '<div class="ep-ppp-amount ep-tnum">' + esc(leadsTxt === '—' ? '—' : (leadsTxt + ' leads')) + '</div>' +
          '<p class="ep-ppp-sub">' + (postsWeek != null ? (postsWeek + ' publicaciones recientes · ') : '') + esc(m && m.period ? m.period : 'CRM + Meta en vivo') + '</p>' +
        '</div>' +

        '<div class="ep-ppp-stats">' +
          '<div class="ep-stat-box">' +
            '<div class="ep-stat-top"><span>Citas PPP</span><b class="ep-tnum">' + esc(citasTxt) + '</b></div>' +
            '<div class="ep-mini-bar"><i style="width:' + citasPct + '%"></i></div>' +
            '<p class="ep-auto-note">Auto · Google Calendar, reuniones y resúmenes de grabación</p>' +
          '</div>' +
          '<div class="ep-stat-box">' +
            '<div class="ep-stat-top"><span>Cierres PPP</span><b class="ep-tnum">' + esc(cierresTxt) + '</b></div>' +
            '<div class="ep-mini-bar"><i style="width:' + cierresPct + '%;background:var(--ep-gold);"></i></div>' +
            '<p class="ep-auto-note">Auto · Facturas, pagos, cobros y correos conciliados</p>' +
          '</div>' +
        '</div>' +

        '<button class="ep-event-row" type="button" id="epOpenAutoDetail">' +
          '<span class="ep-event-ico"><i class="ti ti-calendar-check"></i></span>' +
          '<div style="flex:1;min-width:0;">' +
            '<strong style="display:block;font-size:13px;">Medición automática en segundo plano</strong>' +
            '<small style="display:block;color:var(--ep-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Calendar + grabaciones (citas) · facturas/pagos/correos (cierres)</small>' +
          '</div>' +
          '<i class="ti ti-chevron-right" style="color:var(--ep-muted);flex:none;"></i>' +
        '</button>' +

        (topPub
          ? '<div class="ep-winner-card">' +
              '<div style="flex:1;min-width:0;">' +
                '<span class="ep-pill ok" style="margin-bottom:3px;">Top · ' + esc(topPub.formato) + (topPub.er != null ? (' · ' + topPub.er + '% ER') : '') + '</span>' +
                '<div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(topPub.titulo) + '</div>' +
              '</div>' +
              '<button class="ep-btn ep-btn-sm" style="flex:none;" type="button" data-ep-repeat="' + esc(topPub.titulo) + '">Repetir ↻</button>' +
            '</div>'
          : '') +
      '</section>' +
      '<div class="ep-dock">' +
        '<button class="ep-circle-queue" type="button" data-ep-idea="1" aria-label="Grabar idea" title="Grabar idea"><i class="ti ti-microphone"></i></button>' +
        '<button class="ep-approve-pill" type="button" id="epCloseDayBtn"><i class="ti ti-check"></i> Todo visto · Cerrar día</button>' +
      '</div>';
  }

  function renderVictoryStage() {
    var m = state.marketingSummary;
    var emb = state.embudoJson;
    var postsWeek = emb && emb.corpus && emb.corpus.semana && emb.corpus.semana.actual ? emb.corpus.semana.actual.posts : null;
    var score = computeScore({
      leads: m ? m.leads : null,
      appointments: m ? m.appointments : null,
      clients: m ? m.clients : null,
      postsWeek: postsWeek,
      pppClosedToday: state.pppClosedToday,
      doneCount: state.dismissedStepsCount
    });

    var pubLabel = state.publishedToday ? 'Publicada hoy ✓' : 'Cola lista (' + state.colaListas.length + ')';
    var aprLabel = state.approvedTodayCount > 0 ? ('Aprobadas (+' + state.approvedTodayCount + ' hoy)') : 'Sala revisada hoy';
    var autoTxt = m && m.appointments != null ? (m.appointments + ' citas · ' + (m.clients != null ? m.clients + ' cierres' : 'en línea')) : 'Auto · en línea';

    return '<section class="ep-victory">' +
        '<div class="ep-victory-top">' +
          '<h3 class="ep-victory-title">¡Día ganado!</h3>' +
          '<p class="ep-victory-score ep-tnum">' + esc(score != null ? String(score) : '✓') + '</p>' +
          '<p class="ep-victory-sub">Tracción Yo Desarrollo</p>' +
        '</div>' +

        '<div class="ep-checks">' +
          '<button class="ep-check-row" type="button" id="epVicCola">' +
            '<span class="ep-check-left"><i class="ti ti-check ep-tick"></i><span>' + esc(pubLabel) + '</span></span>' +
            '<small>Cola (' + state.colaListas.length + ')</small>' +
          '</button>' +
          '<button class="ep-check-row" type="button" id="epVicRefresh">' +
            '<span class="ep-check-left"><i class="ti ti-check ep-tick"></i><span>' + esc(aprLabel) + '</span></span>' +
            '<small>' + (state.porAprobar.length ? (state.porAprobar.length + ' pend.') : 'Al día') + '</small>' +
          '</button>' +
          '<button class="ep-check-row" type="button" id="epVicAuto">' +
            '<span class="ep-check-left"><i class="ti ti-check ep-tick"></i><span>Citas y cierres al día (Auto)</span></span>' +
            '<small>' + esc(autoTxt) + '</small>' +
          '</button>' +
        '</div>' +

        '<div class="ep-victory-actions">' +
          '<button class="ep-btn-idea" type="button" data-ep-idea="1"><i class="ti ti-plus"></i> Grabar idea</button>' +
          '<div class="ep-victory-links">' +
            '<button type="button" id="epVicRepeat"><i class="ti ti-refresh"></i> Repetir ganadora</button>' +
            '<button type="button" id="epVicClassic"><i class="ti ti-chart-funnel"></i> Abrir métricas</button>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  // ── Render Global en el contenedor ─────────────────────────────────────
  function render() {
    if (!hostEl) return;

    if (!authState.profileReady) {
      hostEl.innerHTML = '<div class="ep-studio" data-ep-theme="' + esc(state.theme) + '"><div class="ep-phone"><div class="ep-state-box"><i class="ti ti-loader-2 spin"></i><h3>Validando tu acceso…</h3><p>Confirmando sesión con Portero antes de abrir Embudo comercial.</p></div></div></div>';
      return;
    }

    if (!authState.canOpenMarketing) {
      hostEl.innerHTML = '<div class="ep-studio" data-ep-theme="' + esc(state.theme) + '"><div class="ep-phone"><div class="ep-state-box"><i class="ti ti-shield-lock"></i><h3>Sin permiso</h3><p>Embudo comercial no está incluida en los permisos de esta cuenta.</p></div></div></div>';
      return;
    }

    var stack = buildStack();
    var totalSegs = stack.length ? (state.dismissedStepsCount + stack.length) : 3;
    var activeIdx = stack.length ? Math.min(totalSegs - 1, state.dismissedStepsCount) : totalSegs;
    var segsHtml = '';
    for (var i = 0; i < totalSegs; i++) {
      var cls = 'ep-seg';
      if (!stack.length || i < activeIdx) cls += ' done';
      else if (i === activeIdx) cls += ' active';
      segsHtml += '<div class="' + cls + '"></div>';
    }

    var stepLabel = !stack.length
      ? ('Día completo · ' + state.colaListas.length + ' en cola')
      : (Math.min(totalSegs, state.dismissedStepsCount + 1) + ' de ' + totalSegs + ' hoy');
    var showGridToggle = stack.length && stack[0].kind === 'approve' && state.porAprobar.length > 0;

    var mainHtml = '';
    if (state.loading && !state.porAprobar.length && !state.colaListas.length && !state.marketingSummary) {
      mainHtml = '<div class="ep-state-box"><i class="ti ti-loader-2 spin"></i><h3>Cargando tu pila…</h3><p>Consultando Sala de Edición, cola lista y métricas en línea.</p></div>';
    } else if (!stack.length) {
      mainHtml = renderVictoryStage();
    } else if (stack[0].kind === 'approve') {
      mainHtml = renderApproveStage(getActivePiece());
    } else if (stack[0].kind === 'publish') {
      mainHtml = renderPublishStage(stack[0].piece);
    } else {
      mainHtml = renderPppStage();
    }

    var prevSheetHidden = !state.sheetMode;
    hostEl.innerHTML =
      '<div class="ep-studio" data-ep-theme="' + esc(state.theme) + '">' +
        '<div class="ep-phone" id="epPhone">' +
          '<div class="ep-header" role="banner">' +
            '<div class="ep-stories-bar">' + segsHtml + '</div>' +
            '<div class="ep-top-meta">' +
              '<div class="ep-top-left">' +
                '<span class="ep-step-label ep-tnum">' + esc(stepLabel) + '</span>' +
                (showGridToggle
                  ? '<button class="ep-icon-mini ' + (state.gridMode ? 'active' : '') + '" id="epGridBtn" type="button" aria-label="Alternar cuadrícula" title="Alternar 1 a la vez / cuadrícula"><i class="ti ti-' + (state.gridMode ? 'square' : 'layout-grid') + '"></i></button>'
                  : '') +
              '</div>' +
              '<div class="ep-top-right">' +
                '<button class="ep-streak-pill ep-tnum" id="epRachaBtn" type="button" title="Metas y detección automática PPP"><i class="ti ti-flame"></i><span>' + esc(state.colaListas.length + ' listas') + '</span></button>' +
                '<button class="ep-icon-mini" id="epSettingsBtn" type="button" aria-label="Ajustes y vistas clásicas" title="Ajustes y vistas clásicas"><i class="ti ti-settings"></i></button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="ep-stage-main">' + mainHtml + '</div>' +

          '<div class="ep-toast" id="epToast" hidden role="status" aria-live="polite">' +
            '<span id="epToastMsg">Listo</span>' +
            '<button class="ep-toast-undo" id="epToastUndo" type="button" hidden>Deshacer</button>' +
          '</div>' +

          '<div class="ep-sheet-backdrop" id="epSheetBackdrop" ' + (prevSheetHidden ? 'hidden' : '') + '>' +
            '<section class="ep-sheet-panel" id="epSheetPanel" role="dialog" aria-modal="true" aria-labelledby="epSheetTitle">' +
              '<div class="ep-sheet-handle" aria-hidden="true"></div>' +
              '<div class="ep-sheet-head">' +
                '<div><p class="ep-eyebrow" id="epSheetSub" style="margin:0;"></p><h3 class="ep-serif ep-sheet-title" id="epSheetTitle"></h3></div>' +
                '<button class="ep-icon-mini" id="epSheetClose" type="button" aria-label="Cerrar"><i class="ti ti-x"></i></button>' +
              '</div>' +
              '<div class="ep-sheet-body" id="epSheetBody"></div>' +
            '</section>' +
          '</div>' +

          '<div class="ep-zoom" id="epZoomOverlay" hidden>' +
            '<div class="ep-zoom-box">' +
              '<button class="ep-zoom-close" id="epZoomClose" type="button" aria-label="Cerrar zoom"><i class="ti ti-x"></i></button>' +
              '<img id="epZoomImg" src="" alt="Lámina ampliada">' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    wireEvents();
    if (!prevSheetHidden && state.sheetMode) {
      openSheet(state.sheetMode, state.sheetPayload);
    }
  }

  function wireEvents() {
    if (!hostEl) return;
    hostEl.querySelectorAll('img[data-ep-fallback]').forEach(function (img) {
      img.addEventListener('error', function () {
        img.src = svgLamina({ motif: 'horizon', l1: img.alt || 'Yo Desarrollo', l2: 'Sala de Edición' });
      }, { once: true });
    });

    if (q('epToastUndo')) q('epToastUndo').onclick = undoLast;
    if (q('epGridBtn')) q('epGridBtn').onclick = function () { state.gridMode = !state.gridMode; render(); };
    if (q('epRachaBtn')) q('epRachaBtn').onclick = function () { openSheet('racha'); };
    if (q('epSettingsBtn')) q('epSettingsBtn').onclick = function () { openSheet('ajustes'); };
    if (q('epOpenColaBtn')) q('epOpenColaBtn').onclick = function () { openSheet('cola'); };
    if (q('epOpenColaBadge')) q('epOpenColaBadge').onclick = function () { openSheet('cola'); };
    if (q('epOpenAutoDetail')) q('epOpenAutoDetail').onclick = function () { openSheet('racha'); };
    if (q('epCloseDayBtn')) q('epCloseDayBtn').onclick = function () {
      saveUndo(null);
      state.pppClosedToday = true;
      state.dismissedStepsCount += 1;
      render();
      showToast('¡Día ganado!', true);
    };
    if (q('epVicCola')) q('epVicCola').onclick = function () { openSheet('cola'); };
    if (q('epVicRefresh')) q('epVicRefresh').onclick = function () { loadLiveData(true); };
    if (q('epVicAuto')) q('epVicAuto').onclick = function () { openSheet('racha'); };
    if (q('epVicRepeat')) q('epVicRepeat').onclick = function () {
      var w = readTopWinners(state.embudoJson)[0];
      openSheet('idea', w ? w.titulo : state.sparkText);
    };
    if (q('epVicClassic')) q('epVicClassic').onclick = function () {
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic('metricas');
    };
    if (q('epSheetClose')) q('epSheetClose').onclick = closeSheet;
    if (q('epSheetBackdrop')) q('epSheetBackdrop').onclick = function (e) { if (e.target === q('epSheetBackdrop')) closeSheet(); };
    if (q('epZoomClose')) q('epZoomClose').onclick = function () { q('epZoomOverlay').hidden = true; };
    if (q('epZoomOverlay')) q('epZoomOverlay').onclick = function (e) { if (e.target === q('epZoomOverlay')) q('epZoomOverlay').hidden = true; };

    attachSwipe();
  }

  function attachSwipe() {
    var card = q('epSwipeCard');
    if (!card) return;
    var pid = card.getAttribute('data-piece-id');
    var stampOk = q('epStampOk');
    var stampNo = q('epStampNo');
    var startX = 0, startY = 0, curX = 0, tracking = false, horizontal = false, moved = false;

    card.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      startX = e.clientX;
      startY = e.clientY;
      curX = 0;
      tracking = true;
      horizontal = false;
      moved = false;
    });

    function onMove(e) {
      if (!tracking || !q('epSwipeCard')) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
          horizontal = true;
          card.classList.add('dragging');
        } else if (Math.abs(dy) > 16) {
          tracking = false;
          return;
        }
      }
      if (!horizontal) return;
      moved = true;
      curX = dx;
      card.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx * 0.038).toFixed(2) + 'deg)';
      if (stampOk) stampOk.style.opacity = dx > 18 ? String(Math.min(1, dx / 90)) : '0';
      if (stampNo) stampNo.style.opacity = dx < -18 ? String(Math.min(1, -dx / 90)) : '0';
    }

    function onEnd() {
      if (!tracking) return;
      tracking = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (!card.parentNode) return;
      card.classList.remove('dragging');
      if (horizontal && Math.abs(curX) > 88) {
        var dir = curX > 0 ? 1 : -1;
        card.style.transform = 'translateX(' + (dir * 420) + 'px) rotate(' + (dir * 16) + 'deg)';
        card.style.opacity = '0';
        setTimeout(function () {
          if (dir > 0) approvePiece(pid);
          else discardPiece(pid);
        }, 160);
      } else {
        card.style.transform = '';
        if (stampOk) stampOk.style.opacity = '0';
        if (stampNo) stampNo.style.opacity = '0';
        if (moved) {
          card.dataset.justDragged = '1';
          setTimeout(function () { delete card.dataset.justDragged; }, 80);
        }
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  // ── Bottom Sheets dentro de .ep-phone ──────────────────────────────────
  function openSheet(mode, payload) {
    state.sheetMode = mode;
    state.sheetPayload = payload;
    var sub = '', title = '', html = '';

    if (mode === 'launch') {
      var m = state.colaListas.find(function (x) { return x.nombre === payload; }) || state.colaListas[0];
      if (!m) return;
      sub = 'Publicar hoy · ' + state.colaListas.length + ' en cola';
      title = m.titulo;
      html =
        '<div>' +
          '<label style="display:block;font-size:12px;color:var(--ep-muted);margin-bottom:5px;">1. Texto de la publicación (editable)</label>' +
          '<textarea id="epShCopy" class="ep-textarea" rows="4">' + esc(m.copy_texto) + '</textarea>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">' +
            '<button class="ep-btn ep-btn-sm" type="button" id="epCopyIg"><i class="ti ti-brand-instagram"></i> Copiar IG</button>' +
            '<button class="ep-btn ep-btn-sm" type="button" id="epCopyFb"><i class="ti ti-brand-facebook"></i> Copiar FB</button>' +
          '</div>' +
          '<button class="ep-btn ep-btn-soft ep-btn-sm ep-btn-full" style="margin-top:6px;" type="button" id="epCopyUtm"><i class="ti ti-link"></i> Copiar liga primer comentario</button>' +
        '</div>' +
        (m.drive_url ? '<a class="ep-btn ep-btn-full" href="' + esc(m.drive_url) + '" target="_blank" rel="noopener"><i class="ti ti-brand-google-drive"></i> 2. Abrir imágenes en Drive ↗</a>' : '') +
        '<div><label style="display:block;font-size:11.5px;color:var(--ep-muted);margin-bottom:4px;">Liga del post publicado (opcional)</label><input id="epShPostUrl" class="ep-input" type="url" placeholder="https://www.instagram.com/p/..."></div>' +
        '<button class="ep-btn ep-btn-success ep-btn-full" type="button" id="epShPublish"><i class="ti ti-check"></i> 3. Ya la publiqué</button>';
      setTimeout(function () {
        if (!q('epShCopy')) return;
        q('epCopyIg').onclick = function (ev) {
          var tail = m.copy_ig.indexOf(m.copy_texto) === 0 ? m.copy_ig.slice(m.copy_texto.length) : '';
          copyClip(q('epShCopy').value.trim() + tail, ev.currentTarget, 'Copiado IG');
        };
        q('epCopyFb').onclick = function (ev) {
          var tail = m.copy_fb.indexOf(m.copy_texto) === 0 ? m.copy_fb.slice(m.copy_texto.length) : '';
          copyClip(q('epShCopy').value.trim() + tail, ev.currentTarget, 'Copiado FB');
        };
        q('epCopyUtm').onclick = function (ev) { copyClip(m.copy_comentario, ev.currentTarget, 'Liga copiada'); };
        q('epShPublish').onclick = function () {
          var postUrl = String((q('epShPostUrl') && q('epShPostUrl').value) || '').trim();
          if (postUrl && !HTTP_URL_RE.test(postUrl)) {
            showToast('La liga debe empezar con https://', false);
            return;
          }
          publishQueuePiece(m.nombre, q('epShCopy').value, postUrl);
        };
      }, 0);
    } else if (mode === 'idea') {
      if (payload && typeof payload === 'string') {
        state.sparkText = payload;
        state.generatedAngles = buildAnglesFromSpark(state.sparkText);
      }
      sub = 'Grabar idea · 70% Ganador / 30% Experimento';
      title = 'Nueva idea en 3 ángulos';
      html =
        '<div style="display:flex;gap:8px;min-width:0;align-items:center;">' +
          '<button class="ep-mic-btn" type="button" id="epMicBtn" aria-label="Dictar por voz" title="Dictar por voz"><i class="ti ti-microphone"></i></button>' +
          '<input id="epSparkIn" class="ep-input" style="flex:1;min-width:0;" type="text" value="' + esc(state.sparkText) + '" placeholder="Dicta o escribe una duda...">' +
          '<button class="ep-btn ep-btn-gold" style="flex:none;" type="button" id="epSparkGo">Ver 3</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;min-width:0;">' +
          CHISPA_EJEMPLOS.slice(0, 2).map(function (c) {
            return '<button type="button" class="ep-pill" style="border:1px solid var(--ep-line);cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" data-ep-chip="' + esc(c) + '">' + esc(c.slice(0, 34)) + '…</button>';
          }).join('') +
        '</div>' +
        '<div id="epAnglesWrap" style="display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;">' + renderAnglesHtml() + '</div>';
      setTimeout(function () {
        if (!q('epSparkGo')) return;
        q('epSparkGo').onclick = function () {
          state.sparkText = q('epSparkIn').value.trim() || state.sparkText;
          state.generatedAngles = buildAnglesFromSpark(state.sparkText);
          q('epAnglesWrap').innerHTML = renderAnglesHtml();
        };
        q('epMicBtn').onclick = triggerVoice;
      }, 0);
    } else if (mode === 'cola') {
      sub = 'Listas en Sala de Edición · ' + state.colaListas.length + ' piezas';
      title = 'Tu Cola programada';
      html = state.colaListas.length
        ? state.colaListas.map(function (m, idx) {
            return '<button class="ep-cola-row" type="button" data-ep-launch="' + esc(m.nombre) + '">' +
              '<div class="ep-cola-thumb"><img src="' + esc(m.visual) + '" alt=""></div>' +
              '<div style="flex:1;min-width:0;overflow:hidden;">' +
                '<strong style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">#' + (idx + 1) + ' · ' + esc(m.titulo) + '</strong>' +
                '<small style="display:block;color:var(--ep-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(m.formato) + '</small>' +
              '</div>' +
              '<i class="ti ti-chevron-right" style="color:var(--ep-muted);flex:none;"></i>' +
            '</button>';
          }).join('')
        : '<div class="ep-card-box">No hay piezas pendientes en tu cola ahora.</div>';
    } else if (mode === 'racha') {
      var mkt = state.marketingSummary;
      var emb = state.embudoJson;
      var winners = readTopWinners(emb);
      sub = 'Auto · ' + (mkt && mkt.period ? mkt.period : 'Datos reales en línea');
      title = 'Metas y Detección Automática PPP';
      html =
        '<div class="ep-card-box">' +
          '<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--ep-muted);"><span>Leads detectados</span><b class="ep-tnum" style="color:var(--ep-ink);">' + esc(mkt && mkt.leads != null ? String(mkt.leads) : '—') + '</b></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--ep-muted);"><span>Citas PPP</span><b class="ep-tnum" style="color:var(--ep-ink);">' + esc(mkt && mkt.appointments != null ? String(mkt.appointments) : '—') + '</b></div>' +
          '<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--ep-muted);"><span>Cierres PPP</span><b class="ep-tnum" style="color:var(--ep-ink);">' + esc(mkt && mkt.clients != null ? String(mkt.clients) : '—') + '</b></div>' +
        '</div>' +
        '<div class="ep-card-box">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><span class="ep-eyebrow">Medición automática (0 captura manual)</span><span class="ep-pill ok">En línea</span></div>' +
          '<div style="font-size:13px;line-height:1.45;"><b>Citas PPP:</b> se alimentan de Google Calendar, reuniones tenidas y resúmenes de grabación.</div>' +
          '<div style="font-size:13px;line-height:1.45;padding-top:8px;border-top:1px solid var(--ep-line);"><b>Cierres PPP:</b> se concilian en segundo plano con facturas, pagos, flujo de cobros y correos.</div>' +
        '</div>' +
        '<div class="ep-card-box">' +
          '<span class="ep-eyebrow">Lo que sí funcionó · Repite</span>' +
          (winners.length
            ? winners.map(function (w) {
                return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid var(--ep-line);min-width:0;">' +
                  '<div style="min-width:0;flex:1;"><strong style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(w.titulo) + '</strong><small style="color:var(--ep-muted);">' + esc(w.formato) + (w.er != null ? (' · ' + w.er + '% ER') : '') + (w.alcance != null ? (' · ' + w.alcance + ' alc.') : '') + '</small></div>' +
                  '<button class="ep-btn ep-btn-sm" style="flex:none;" type="button" data-ep-repeat="' + esc(w.titulo) + '">Repetir ↻</button>' +
                '</div>';
              }).join('')
            : '<small style="color:var(--ep-muted);">Cargando historial de publicaciones ganadoras…</small>') +
        '</div>';
    } else if (mode === 'cambio') {
      var pc = state.porAprobar.find(function (x) { return x.id === payload; });
      if (!pc) return;
      sub = 'Mandar ajuste a taller';
      title = pc.titulo;
      html =
        '<textarea id="epShCambioNote" class="ep-textarea" rows="3" placeholder="Una línea basta: ej. Cambia la L2 por un ejemplo numérico…"></textarea>' +
        '<button class="ep-btn ep-btn-gold ep-btn-full" type="button" id="epShCambioSend">Enviar cambio a Sala</button>';
      setTimeout(function () {
        if (!q('epShCambioSend')) return;
        q('epShCambioSend').onclick = function () { sendChangeNote(pc.id, q('epShCambioNote').value.trim()); };
        q('epShCambioNote').focus();
      }, 0);
    } else if (mode === 'sayri') {
      var ps = state.porAprobar.find(function (x) { return x.id === payload; });
      if (!ps) return;
      sub = 'Consejo · Sala de Edición';
      title = 'Nota editorial';
      html = '<div class="ep-card-box" style="border-color:var(--ep-gold);">' + esc(ps.nota_sayri) + '</div>';
    } else if (mode === 'ajustes') {
      sub = 'Pila Diaria y vistas clásicas';
      title = 'Ajustes del Embudo';
      html =
        '<div class="ep-card-box">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><span>Tema editorial oscuro</span><button class="ep-switch" type="button" role="switch" aria-checked="' + (state.theme === 'dark') + '" id="epDarkToggle"></button></div>' +
          '<button class="ep-btn ep-btn-sm ep-btn-full" type="button" id="epForceRefresh"><i class="ti ti-refresh"></i> Actualizar datos en vivo ahora</button>' +
        '</div>' +
        '<div class="ep-card-box">' +
          '<span class="ep-eyebrow">Vistas clásicas completas</span>' +
          '<button class="ep-btn ep-btn-sm ep-btn-full" type="button" data-ep-classic="sala"><i class="ti ti-photo-edit"></i> Abrir Sala clásica</button>' +
          '<button class="ep-btn ep-btn-sm ep-btn-full" type="button" data-ep-classic="metricas"><i class="ti ti-chart-funnel"></i> Abrir Métricas completas</button>' +
          '<button class="ep-btn ep-btn-sm ep-btn-full" type="button" data-ep-classic="ppp"><i class="ti ti-map-2"></i> Ver Plan de Potencial</button>' +
        '</div>';
      setTimeout(function () {
        if (q('epDarkToggle')) q('epDarkToggle').onclick = function () {
          state.theme = state.theme === 'dark' ? 'light' : 'dark';
          try { localStorage.setItem(THEME_KEY, state.theme); } catch (_e) {}
          render();
        };
        if (q('epForceRefresh')) q('epForceRefresh').onclick = function () {
          closeSheet();
          loadLiveData(true);
        };
      }, 0);
    }

    q('epSheetSub').textContent = sub;
    q('epSheetTitle').textContent = title;
    q('epSheetBody').innerHTML = html;
    q('epSheetPanel').scrollTop = 0;
    q('epSheetBackdrop').hidden = false;
  }

  function renderAnglesHtml() {
    return state.generatedAngles.map(function (ang, i) {
      return '<div class="ep-card-box" style="padding:11px 12px;gap:6px;">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;">' +
          '<span class="ep-pill ' + (ang.categoria === 'experimento' ? 'warn' : 'gold') + '">' + esc(ang.badge) + '</span>' +
          '<span style="color:var(--ep-muted);">' + esc(ang.formato) + '</span>' +
        '</div>' +
        '<strong style="font-size:13.5px;">' + esc(ang.titulo) + '</strong>' +
        '<button class="ep-btn ep-btn-gold ep-btn-sm ep-btn-full" type="button" data-ep-pick="' + i + '">Elegir esta →</button>' +
      '</div>';
    }).join('');
  }

  function triggerVoice() {
    var btn = q('epMicBtn'), inp = q('epSparkIn');
    if (!btn || !inp) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      inp.focus();
      showToast('Escribe tu idea en el campo de texto', false);
      return;
    }
    try {
      var rec = new SR();
      rec.lang = 'es-MX';
      rec.interimResults = false;
      btn.classList.add('recording');
      rec.onresult = function (ev) {
        var txt = (ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || '';
        if (txt) {
          inp.value = txt;
          state.sparkText = txt;
          state.generatedAngles = buildAnglesFromSpark(txt);
          q('epAnglesWrap').innerHTML = renderAnglesHtml();
        }
      };
      rec.onerror = rec.onend = function () { btn.classList.remove('recording'); };
      rec.start();
    } catch (_e) {
      inp.focus();
    }
  }

  function closeSheet() {
    state.sheetMode = null;
    if (q('epSheetBackdrop')) q('epSheetBackdrop').hidden = true;
  }

  // Delegación global de clics dentro de #seccionEmbudo
  document.addEventListener('click', function (e) {
    if (!hostEl || !hostEl.contains(e.target)) return;
    var t;
    if ((t = e.target.closest('[data-ep-focus]'))) {
      state.activePieceId = t.getAttribute('data-ep-focus');
      state.slideIdx = 0;
      state.gridMode = false;
      render();
      return;
    }
    if ((t = e.target.closest('[data-ep-delta]'))) {
      var p = getActivePiece();
      if (!p) return;
      state.slideIdx = Math.max(0, Math.min(p.laminas.length - 1, state.slideIdx + Number(t.getAttribute('data-ep-delta'))));
      render();
      return;
    }
    if ((t = e.target.closest('[data-ep-slide]'))) {
      state.slideIdx = Number(t.getAttribute('data-ep-slide')) || 0;
      render();
      return;
    }
    if ((t = e.target.closest('[data-ep-zoom]'))) {
      var card = q('epSwipeCard');
      if (card && card.dataset.justDragged) return;
      q('epZoomImg').src = t.getAttribute('data-ep-zoom');
      q('epZoomOverlay').hidden = false;
      return;
    }
    if ((t = e.target.closest('[data-ep-approve]'))) { approvePiece(t.getAttribute('data-ep-approve')); return; }
    if ((t = e.target.closest('[data-ep-discard]'))) { discardPiece(t.getAttribute('data-ep-discard')); return; }
    if ((t = e.target.closest('[data-ep-cambio]'))) { openSheet('cambio', t.getAttribute('data-ep-cambio')); return; }
    if ((t = e.target.closest('[data-ep-sayri]'))) { openSheet('sayri', t.getAttribute('data-ep-sayri')); return; }
    if ((t = e.target.closest('[data-ep-launch]'))) { openSheet('launch', t.getAttribute('data-ep-launch')); return; }
    if ((t = e.target.closest('[data-ep-idea]'))) { openSheet('idea'); return; }
    if ((t = e.target.closest('[data-ep-repeat]'))) { openSheet('idea', t.getAttribute('data-ep-repeat')); return; }
    if ((t = e.target.closest('[data-ep-chip]'))) {
      var v = t.getAttribute('data-ep-chip');
      state.sparkText = v;
      if (q('epSparkIn')) q('epSparkIn').value = v;
      state.generatedAngles = buildAnglesFromSpark(v);
      if (q('epAnglesWrap')) q('epAnglesWrap').innerHTML = renderAnglesHtml();
      return;
    }
    if ((t = e.target.closest('[data-ep-pick]'))) { pickIdeaAngle(Number(t.getAttribute('data-ep-pick'))); return; }
    if ((t = e.target.closest('[data-ep-classic]'))) {
      var view = t.getAttribute('data-ep-classic');
      closeSheet();
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic(view);
      return;
    }
  });

  // ── API Pública para YOD OS (os/app.js) ────────────────────────────────
  function applyAuth(nextAuth) {
    if (!nextAuth || typeof nextAuth !== 'object') return;
    var prevReady = authState.profileReady && authState.canOpenMarketing;
    var prevToken = authState.token;
    authState.token = String(nextAuth.token || '');
    authState.role = String(nextAuth.role || 'vista');
    authState.profileReady = !!nextAuth.profileReady;
    authState.canOpenMarketing = !!nextAuth.canOpenMarketing;
    authState.salaGas = String(nextAuth.salaGas || authState.salaGas || '');
    if (typeof nextAuth.onOpenClassic === 'function') authState.onOpenClassic = nextAuth.onOpenClassic;
    if (nextAuth.marketingSummary) state.marketingSummary = nextAuth.marketingSummary;

    if (!authState.profileReady || !authState.canOpenMarketing || !authState.token) {
      if (prevReady) purge();
      else if (state.mounted) render();
      return;
    }

    if (prevToken !== authState.token || !prevReady) {
      if (state.mounted) loadLiveData(false);
    } else if (state.mounted) {
      render();
    }
  }

  function mount(el, initialAuth) {
    hostEl = el || hostEl;
    state.mounted = true;
    applyAuth(initialAuth || authState);
    if (authState.profileReady && authState.canOpenMarketing && authState.token && !state.loading && !state.porAprobar.length && !state.colaListas.length) {
      loadLiveData(false);
    } else {
      render();
    }
  }

  function unmount() {
    state.mounted = false;
    state.sheetMode = null;
  }

  function updateAuth(nextAuth) {
    applyAuth(nextAuth);
  }

  function setMarketing(summary) {
    if (!summary || typeof summary !== 'object') return;
    state.marketingSummary = summary;
    if (state.mounted) render();
  }

  root.YodEmbudoPila = Object.freeze({
    mount: mount,
    unmount: unmount,
    updateAuth: updateAuth,
    setMarketing: setMarketing,
    purge: purge,
    _internals: _internals
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
