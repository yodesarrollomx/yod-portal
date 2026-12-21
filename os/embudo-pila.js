/* ==========================================================================
   YOD OS · Embudo comercial (integrado y responsive)
   Conectado en vivo a SALA_GAS, medios-publicos.json, embudo.json y YodMarketing.
   Cero captura manual de citas o cierres; cero datos financieros generales.
   ========================================================================== */
(function (root) {
  'use strict';

  var SALA_ORIGIN = 'https://yodesarrollomx.github.io/sala-edicion/';
  var MANIFIESTO_URL = SALA_ORIGIN + 'datos/manifiesto.json';
  var MEDIOS_URL = SALA_ORIGIN + 'datos/medios-publicos.json';
  var EMBUDO_JSON_URL = SALA_ORIGIN + 'datos/embudo.json';
  var RELEASE_PREFIX = 'https://github.com/yodesarrollomx/sala-edicion/releases/download/';
  var CACHE_KEY = 'yod_embudo_pila_cache_v1';
  var CACHE_SCHEMA = 2;
  var RESUMEN_LS = 'sala_resumen_v1';
  var SALA_TIMEOUT_MS = 30000;
  var STATIC_TIMEOUT_MS = 10000;
  var PLAN_LLAVE = 'salida:plan';

  var DRIVE_FOLDER_RE = /^https:\/\/drive\.google\.com\//;
  var DOC_URL_RE = /^https:\/\/docs\.google\.com\//;
  var HTTP_URL_RE = /^https?:\/\/[^\s"<>]{4,350}$/;
  var ID_TIRA_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/;
  var EDGE_URL_RE = /^https:\/\/(?:yod-embudo-edge\.[a-z0-9-]+\.workers\.dev|api\.yodesarrollo\.mx)(?:\/[a-z0-9/_-]*)?$/i;
  var DEFAULT_EDGE_URL = 'https://yod-embudo-edge.direccion-88c.workers.dev';
  var EDGE_TIMEOUT_MS = 9000;
  var EDGE_LS_KEY = 'yod_embudo_edge_url';

  // ── Helpers puros (también expuestos para pruebas unitarias en Node) ────
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function todayIso(instant) {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Hermosillo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(instant || new Date());
  }

  function parseMediaManifest(raw) {
    var out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (raw.schema !== 1 || raw.repo !== 'yodesarrollomx/sala-edicion') return out;
    var entries = raw.entries;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return out;
    Object.keys(entries).forEach(function (logicalPath) {
      var entry = entries[logicalPath];
      if (!entry || typeof entry !== 'object') return;
      var url = String(entry.url || '');
      if (url.indexOf(RELEASE_PREFIX) === 0 && HTTP_URL_RE.test(url)) {
        out[logicalPath] = url;
      }
    });
    return out;
  }

  function resolveAssetUrl(src, mediaMap) {
    var s = String(src || '').trim();
    if (!s) return '';
    if (/^(data:|https?:\/\/)/i.test(s)) return s;
    var clean = s.replace(/^\.?\//, '');
    if (mediaMap && typeof mediaMap === 'object') {
      var light = clean.replace(/\.png$/i, '.jpg');
      if (mediaMap[light]) return mediaMap[light];
      if (mediaMap[clean]) return mediaMap[clean];
    }
    return SALA_ORIGIN + clean;
  }

  function buildUtm(slug, canal, fecha) {
    var src = canal === 'fb' ? 'facebook' : 'instagram';
    var camp = (canal || 'ig') + '-' + (fecha || todayIso());
    return 'https://yodesarrollomx.github.io/plan-potencial/?utm_source=' + src + '&utm_medium=social&utm_campaign=' + camp + '&utm_content=' + encodeURIComponent(slug || 'yod');
  }

  function svgLamina(cfg) {
    var c = cfg || {};
    var n = c.n ? ('0' + c.n).slice(-2) : '01';
    var total = c.total ? ('0' + c.total).slice(-2) : '01';
    var l1 = esc((c.l1 || 'Yo Desarrollo').slice(0, 28));
    var l2 = esc((c.l2 || 'Sala de Edición').slice(0, 32));
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f6f3ed"/><stop offset="100%" stop-color="#e9dfcb"/></linearGradient></defs>' +
      '<rect width="600" height="750" fill="url(#g)"/>' +
      '<rect x="28" y="28" width="544" height="694" rx="18" fill="none" stroke="#9a7b3f" stroke-opacity="0.35" stroke-width="2"/>' +
      '<text x="544" y="64" text-anchor="end" fill="#705725" font-family="sans-serif" font-size="14" font-weight="600">' + n + ' / ' + total + '</text>' +
      '<text x="48" y="340" fill="#17140f" font-family="Georgia,serif" font-size="34">' + l1 + '</text>' +
      '<text x="48" y="388" fill="#705725" font-family="Georgia,serif" font-size="24" font-style="italic">' + l2 + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function proposalCandidates(p) {
    var o = (p && p.opciones) || [];
    if (Array.isArray(o)) return o;
    if (o && typeof o === 'object') return Array.isArray(o.candidatas) ? o.candidatas : (Array.isArray(o.opciones) ? o.opciones : []);
    return [];
  }

  function extractMarks(decEntry) {
    if (!decEntry || typeof decEntry !== 'object') return [];
    var raw = Array.isArray(decEntry.laminas) ? decEntry.laminas : [];
    var firmas = Array.isArray(decEntry.firmas) ? decEntry.firmas : null;
    if (!firmas) return raw;
    var len = Math.max(raw.length, firmas.length);
    var out = [];
    for (var i = 0; i < len; i++) {
      var mark = raw[i] || '';
      if (!mark && Array.isArray(firmas[i])) {
        for (var j = 0; j < firmas[i].length; j++) {
          var fm = firmas[i][j] && firmas[i][j].marca;
          if (fm === 'si' || fm === 'no') mark = fm;
        }
      }
      out.push(mark);
    }
    return out;
  }

  function isProposalDone(p, decEntry) {
    if (!decEntry || typeof decEntry !== 'object') return false;
    var marks = extractMarks(decEntry);
    var cand = proposalCandidates(p);
    var isEje = p.tipo === 'eje' || (!(p.laminas && p.laminas.length) && cand.length > 0);
    if (isEje) {
      var optCount = cand.length;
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

  function extractPendingProposals(diaPayload, mediaMap) {
    var data = diaPayload && typeof diaPayload === 'object' ? diaPayload : {};
    var propuestas = Array.isArray(data.propuestas) ? data.propuestas : [];
    var decMap = (data.decisiones && data.decisiones.propuestas && typeof data.decisiones.propuestas === 'object') ? data.decisiones.propuestas : {};
    return propuestas.filter(function (p) {
      return p && p.id && !isProposalDone(p, decMap[p.id]);
    }).map(function (p) {
      var cand = proposalCandidates(p);
      var isEje = p.tipo === 'eje' || (!(p.laminas && p.laminas.length) && cand.length > 0);
      var rawLaminas = isEje ? cand : (p.laminas || []);
      var total = rawLaminas.length || 1;
      var videoUrl = DRIVE_FOLDER_RE.test(String(p.video || '')) ? String(p.video) : '';
      var porque = (p.opciones && !Array.isArray(p.opciones) && typeof p.opciones === 'object' && p.opciones.porque) ? String(p.opciones.porque) : '';

      var laminas = rawLaminas.map(function (item, idx) {
        if (typeof item === 'string') {
          return {
            n: idx + 1,
            rawSrc: item,
            visual: resolveAssetUrl(item, mediaMap),
            titular: idx === 0 ? String(p.titulo || '') : ('Lámina ' + (idx + 1)),
            subtexto: p.origen ? String(p.origen) : ''
          };
        }
        var o = item && typeof item === 'object' ? item : {};
        var src = o.src || o.img || o.visual || '';
        return {
          n: idx + 1,
          rawSrc: src,
          visual: src ? resolveAssetUrl(src, mediaMap) : svgLamina({
            l1: o.titulo || p.titulo || 'Propuesta',
            l2: (o.texto || '').slice(0, 30),
            n: idx + 1,
            total: total
          }),
          titular: String(o.titulo || ('Opción ' + (idx + 1))),
          subtexto: String(o.texto || o.subtexto || o.dice || '')
        };
      });

      if (!laminas.length) {
        laminas.push({
          n: 1,
          rawSrc: '',
          visual: svgLamina({ l1: p.titulo || 'Propuesta', l2: 'Sala de Edición', n: 1, total: 1 }),
          titular: String(p.titulo || 'Propuesta'),
          subtexto: ''
        });
      }

      var notasConsejo = [];
      if (Array.isArray(p.notas_consejo)) {
        p.notas_consejo.forEach(function (t) { if (t && String(t).trim()) notasConsejo.push(String(t).trim()); });
      }
      if (!notasConsejo.length && p.nota_sayri) notasConsejo.push(String(p.nota_sayri));

      return {
        kind: 'approve',
        id: String(p.id),
        titulo: String(p.titulo || 'Propuesta sin título'),
        tipo: String(p.tipo || (isEje ? 'eje' : 'laminas')),
        isEje: isEje,
        formato: isEje ? (videoUrl ? 'Video para revisar' : ('Eje · ' + total + ' opciones')) : (videoUrl ? 'Video' : (total > 1 ? 'Carrusel · ' + total + ' láminas' : 'Lámina · 1 imagen')),
        angulo: p.origen ? String(p.origen) : (isEje ? 'Elegir dirección' : 'Sala de Edición'),
        porque: porque,
        videoUrl: videoUrl,
        notas: notasConsejo,
        laminas: laminas
      };
    });
  }

  function vistoLimpio(v) {
    var out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    Object.keys(v).slice(0, 500).forEach(function (n) {
      var k = String(n).trim().slice(0, 160);
      var x = v[n];
      if (!k || k === '__proto__' || !x || typeof x !== 'object') return;
      if (x.m !== 'va' && x.m !== 'no') return;
      out[k] = {
        m: x.m,
        sello: typeof x.sello === 'string' ? x.sello.slice(0, 80) : '',
        por: typeof x.por === 'string' ? x.por.slice(0, 40) : '',
        cuando: typeof x.cuando === 'string' ? x.cuando.slice(0, 40) : ''
      };
    });
    return out;
  }

  function planLimpio(p) {
    p = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    var seen = Object.create(null);
    var orden = [];
    if (Array.isArray(p.orden)) {
      p.orden.forEach(function (x) {
        if (typeof x !== 'string') return;
        var s = x.trim().slice(0, 160);
        if (s && !seen[s] && orden.length < 500) {
          seen[s] = true;
          orden.push(s);
        }
      });
    }
    var ps = Math.round(Number(p.por_semana));
    return {
      v: 1,
      orden: orden,
      por_semana: ps >= 1 && ps <= 7 ? ps : 3,
      arranque: /^\d{4}-\d{2}-\d{2}$/.test(String(p.arranque || '')) ? String(p.arranque) : '',
      cuando: typeof p.cuando === 'string' ? p.cuando.slice(0, 40) : '',
      por: typeof p.por === 'string' ? p.por.slice(0, 40) : '',
      visto: vistoLimpio(p.visto)
    };
  }

  function marcaLibro(plan, nombre, sello) {
    var v = plan && plan.visto;
    var x = v && Object.prototype.hasOwnProperty.call(v, nombre) ? v[nombre] : null;
    return x && x.sello === String(sello || '') ? x.m : '';
  }

  function cambioLimpio(c) {
    c = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
    var tira = typeof c.tira === 'string' && ID_TIRA_RE.test(c.tira) ? c.tira : '';
    var porN = Object.create(null);
    (Array.isArray(c.ordenes) ? c.ordenes.slice(0, 20) : []).forEach(function (o) {
      var n = o && o.n;
      var nota = o && typeof o.nota === 'string' ? o.nota.replace(/\s+/g, ' ').trim().slice(0, 600) : '';
      if (Number.isInteger(n) && n >= 1 && n <= 99 && nota) porN[n] = { n: n, nota: nota };
    });
    var ordenes = tira ? Object.keys(porN).map(function (k) { return porN[k]; }) : [];
    return {
      v: 1,
      pieza: typeof c.pieza === 'string' ? c.pieza.trim().slice(0, 160) : '',
      tira: tira,
      paquete: typeof c.paquete === 'string' && ID_TIRA_RE.test(c.paquete) ? c.paquete : '',
      ordenes: ordenes
    };
  }

  function hasActiveChange(cambiosMap, nombre, slug, empacada) {
    if (!cambiosMap || typeof cambiosMap !== 'object') return false;
    var emp = typeof empacada === 'string' && ID_TIRA_RE.test(empacada) ? empacada : '';
    var keys = Object.keys(cambiosMap);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var c = cambiosMap[k];
      if (k !== slug && c.pieza !== nombre) continue;
      if (!c.tira) continue;
      var vivo = c.ordenes.length > 0;
      if (emp && c.tira === emp && vivo) return true;
      if (emp && c.paquete === emp) return true;
      if (!emp && vivo) return true;
    }
    return false;
  }

  function extractReadyQueue(expPayload, publishedMap, mediaMap) {
    var data = expPayload && typeof expPayload === 'object' ? expPayload : {};
    var exps = data.expedientes && typeof data.expedientes === 'object' && !Array.isArray(data.expedientes)
      ? data.expedientes
      : {};
    // La copia local de producción no acredita que se hayan cubierto los destinos.
    var serverPubs = Object.create(null);
    if (Array.isArray(data.publicadas)) {
      data.publicadas.forEach(function (n) { if (typeof n === 'string' && n) serverPubs[n] = true; });
    }

    var plan = planLimpio(exps[PLAN_LLAVE]);
    var cambiosMap = Object.create(null);
    Object.keys(exps).forEach(function (k) {
      if (k.indexOf('cambio:') === 0) {
        cambiosMap[k.slice(7)] = cambioLimpio(exps[k]);
      }
    });

    var lugar = Object.create(null);
    plan.orden.forEach(function (n, i) { lugar[n] = i; });

    var items = [];
    var enCambioCount = 0;
    var vetadasCount = 0;

    Object.keys(exps).forEach(function (nombre) {
      if (nombre.indexOf('v4:') === 0 || nombre.indexOf('salida:') === 0 || nombre.indexOf('cambio:') === 0) return;
      var e = exps[nombre];
      if (!e || typeof e !== 'object') return;
      var paq = e.paquete;
      if (!paq || !Array.isArray(paq.imagenes) || !paq.imagenes.length) return;
      if (serverPubs[nombre]) return;

      var slug = String(paq.slug || nombre);
      if (hasActiveChange(cambiosMap, nombre, slug, String(paq.id || ''))) {
        enCambioCount += 1;
        return;
      }

      var sello = String(paq.sello || '');
      var marca = marcaLibro(plan, nombre, sello);
      if (marca === 'no') {
        vetadasCount += 1;
        return;
      }

      var copyObj = e.copy && typeof e.copy === 'object' ? e.copy : {};
      var textoBase = String(copyObj.texto || '');
      var revision = Array.isArray(copyObj.revision)
        ? copyObj.revision.filter(function (x) { return typeof x === 'string' && x.trim(); })
        : [];
      var laminas = paq.imagenes.map(function (im, idx) {
        var o = im && typeof im === 'object' ? im : { src: im };
        var rawSrc = String(o.src || '');
        var resolved = rawSrc ? resolveAssetUrl(rawSrc, mediaMap) : svgLamina({ l1: nombre, l2: o.dice || 'Lista para publicar', n: Number(o.n) || idx + 1, total: paq.imagenes.length });
        return {
          n: Number(o.n) || idx + 1,
          rawSrc: rawSrc,
          visual: resolved,
          titular: nombre + ' · Lámina ' + (Number(o.n) || idx + 1),
          subtexto: String(o.dice || ''),
          dice: String(o.dice || '')
        };
      });

      items.push({
        kind: 'queue',
        id: 'q:' + nombre,
        porConciliar: e.estado === 'publicada',
        nombre: nombre,
        slug: slug,
        titulo: nombre,
        formato: String(paq.formato || 'Publicación') + ' · ' + laminas.length + (laminas.length === 1 ? ' imagen' : ' imágenes'),
        nota_formato: String(paq.nota_formato || ''),
        orden: Number(paq.orden) || 999,
        sello: sello,
        tiraId: String(paq.id || ''),
        libroMarca: marca,
        drive_url: DRIVE_FOLDER_RE.test(String(paq.url || '')) ? String(paq.url) : '',
        doc_url: DOC_URL_RE.test(String(paq.doc_url || '')) ? String(paq.doc_url) : '',
        copy_texto: textoBase,
        copy_ig: String(copyObj.instagram || textoBase),
        copy_fb: String(copyObj.facebook || textoBase),
        copy_comentario: String(copyObj.comentario || buildUtm(slug, 'ig', todayIso())),
        copy_revision: revision,
        visual: (laminas[0] && laminas[0].visual) || svgLamina({ l1: nombre, l2: 'Lista para publicar' }),
        laminas: laminas
      });
    });

    items.sort(function (a, b) {
      var xa = Object.prototype.hasOwnProperty.call(lugar, a.nombre) ? lugar[a.nombre] : 1e9;
      var xb = Object.prototype.hasOwnProperty.call(lugar, b.nombre) ? lugar[b.nombre] : 1e9;
      return xa - xb || a.orden - b.orden || a.nombre.localeCompare(b.nombre);
    });

    return {
      items: items,
      plan: plan,
      enCambioCount: enCambioCount,
      vetadasCount: vetadasCount
    };
  }

  function readTopWinners(embudoJson) {
    if (!embudoJson || typeof embudoJson !== 'object') return [];
    function metric(n) {
      if (typeof n !== 'number' && (typeof n !== 'string' || !n.trim())) return null;
      return Number.isFinite(Number(n)) ? Number(n) : null;
    }
    var catalogo = Array.isArray(embudoJson.catalogo) ? embudoJson.catalogo : [];
    var coverByPermalink = Object.create(null);
    catalogo.forEach(function (c) {
      if (!c || !HTTP_URL_RE.test(String(c.cover || ''))) return;
      var ig = c.permalinks && c.permalinks.IG;
      var fb = c.permalinks && c.permalinks.FB;
      if (ig) coverByPermalink[String(ig)] = String(c.cover);
      if (fb) coverByPermalink[String(fb)] = String(c.cover);
    });

    var apr = Array.isArray(embudoJson.aprendizaje) ? embudoJson.aprendizaje : [];
    var yodOnly = apr.filter(function (item) {
      if (!item || typeof item !== 'object') return false;
      return !item.cuenta || /yo\s*desarrollo/i.test(String(item.cuenta));
    });
    var source = yodOnly.length ? yodOnly : apr;

    var seen = Object.create(null);
    var out = [];
    source.forEach(function (item) {
      if (!item || out.length >= 3) return;
      var perm = HTTP_URL_RE.test(String(item.permalink || '')) ? String(item.permalink) : '';
      var key = perm || String(item.titulo || '');
      if (seen[key]) return;
      seen[key] = true;
      out.push({
        titulo: String(item.titulo || 'Publicación'),
        formato: String(item.formato || 'Post'),
        alcance: metric(item.alcance),
        er: metric(item.er),
        fecha: String(item.fecha || ''),
        permalink: perm,
        cover: HTTP_URL_RE.test(String(item.cover || '')) ? String(item.cover) : (coverByPermalink[perm] || '')
      });
    });

    if (out.length < 3 && catalogo.length) {
      var sortedCat = catalogo.slice().sort(function (a, b) {
        var ra = metric(a && a.kpis && a.kpis.IG && a.kpis.IG.reach);
        var rb = metric(b && b.kpis && b.kpis.IG && b.kpis.IG.reach);
        return (rb == null ? -1 : rb) - (ra == null ? -1 : ra);
      });
      sortedCat.forEach(function (c) {
        if (!c || out.length >= 3) return;
        var perm = c.permalinks && HTTP_URL_RE.test(String(c.permalinks.IG || c.permalinks.FB || ''))
          ? String(c.permalinks.IG || c.permalinks.FB)
          : '';
        var key = perm || String(c.titulo || c.pieza || '');
        if (!key || seen[key]) return;
        seen[key] = true;
        var ig = (c.kpis && c.kpis.IG) || {};
        out.push({
          titulo: String(c.pieza || c.titulo || 'Publicación'),
          formato: String(c.formato || 'Post'),
          alcance: metric(ig.reach),
          er: metric(ig.er),
          fecha: String(c.fecha || ''),
          permalink: perm,
          cover: HTTP_URL_RE.test(String(c.cover || '')) ? String(c.cover) : ''
        });
      });
    }
    return out;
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
      envio_id: 'ep-' + (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)),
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

  function buildPlanPayload(cfg) {
    var o = cfg || {};
    var base = planLimpio(o.plan);
    var nextVisto = vistoLimpio(base.visto);
    if (o.pieza) {
      var key = String(o.pieza).trim().slice(0, 160);
      delete nextVisto[key];
      if (o.mark === 'va' || o.mark === 'no') {
        nextVisto[key] = {
          m: o.mark,
          sello: String(o.sello || '').slice(0, 80),
          por: String(o.role || 'editor').slice(0, 40),
          cuando: new Date().toISOString()
        };
      }
    }
    base.visto = nextVisto;
    base.cuando = new Date().toISOString();
    base.por = String(o.role || 'editor').slice(0, 40);
    return {
      accion: 'expediente',
      clave: String(o.token || ''),
      pieza: PLAN_LLAVE,
      expediente: base
    };
  }

  function resolveEdgeBaseUrl(win) {
    var raw = '';
    try {
      if (win && typeof win === 'object') {
        if (typeof win.YOD_EMBUDO_EDGE_URL === 'string') {
          raw = win.YOD_EMBUDO_EDGE_URL.trim();
        } else if (win === root && !('YOD_EMBUDO_EDGE_URL' in win)) {
          raw = DEFAULT_EDGE_URL;
        }
      }
    } catch (_e) { raw = ''; }
    if (!raw || !EDGE_URL_RE.test(raw)) return '';
    return raw.replace(/\/+$/, '');
  }

  function isReadOnlyError(msg) {
    return /solo lee|rol_solo_lectura/i.test(String(msg || ''));
  }

  function stripClaveForEdge(payload) {
    var out = Object.assign({}, payload || {});
    delete out.clave;
    return out;
  }

  function formatAutoPppKpi(m) {
    if (!m || typeof m !== 'object') {
      return { value: '—', sub: 'Consultando CRM y conectores…', autoActive: false };
    }
    var ap = m.autoPpp && typeof m.autoPpp === 'object' ? m.autoPpp : null;
    function dato(n) { return Number.isFinite(n) ? String(n) : '—'; }
    if (ap && ap.activo === true) {
      var sub = 'Auto · ' + dato(ap.citas_calendar) + ' Cal (' + dato(ap.citas_con_grabacion) + ' grab.) · ' + dato(ap.cierres_flujo) + ' Flujo / ' + dato(ap.cierres_facturas) + ' fact.';
      sub += ap.ultima_sincronizacion ? ' · Corte ' + ap.ultima_sincronizacion : ' · Sin fecha de origen';
      return { value: dato(ap.citas_total) + ' citas · ' + dato(ap.cierres_total) + ' cierres', sub: sub, autoActive: true };
    }
    var val = dato(m.appointments) + ' citas · ' + dato(m.clients) + ' cierres';
    return { value: val, sub: 'CRM · pendiente activar Calendar y pagos', autoActive: false };
  }

  function oldReading(info, now) {
    var t = Date.parse(info.updated_at);
    return !Number.isFinite(t) || now - t > 48*3600000 || t > now + 300000;
  }

  function staleSource(key) {
    var info = state.sources && state.sources[key];
    if(!info)return state.sourceMode==='edge' && (key==='dia'||key==='expedientes');
    return info.status !== 'ok' || oldReading(info, Date.now()) || Date.now()-Date.parse(info.updated_at)>15*60000;
  }

  function sourceWarnings(statuses, embudo, now) {
    var labels = { dia:'Mesa', expedientes:'Salida', medios:'Medios', marketing:'CRM', auto_ppp:'PPP', embudo:'Métricas' };
    var issues = [];
    Object.keys(labels).forEach(function (key) {
      var info = statuses && statuses[key];
      if (!info) return;
      if (info.status !== 'ok') issues.push(labels[key] + ' sin actualizar');
      else if (oldReading(info, now)) issues.push(labels[key] + ' con fecha antigua o sin verificar');
    });
    if (embudo) {
      var meta = embudo.meta || {};
      var origin = embudo.generado || embudo.generado_en || embudo.generated_at || meta.generado || meta.actualizado || embudo.actualizado;
      var t = Date.parse(typeof origin==='string' ? origin.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/, '$1T$2-07:00') : '');
      issues.push(Number.isFinite(t) ? 'Métricas al ' + horario(new Date(t).toISOString()) + ' HMO' +
        (now - t > 48*3600000 ? ' · dato antiguo' : '') : 'Métricas sin fecha de origen');
    }
    return issues.join(' · ');
  }

  // Sólo proyectamos campos necesarios de las fuentes autenticadas. Sin exportar el objeto de sesión.
  function textoSala(v,limite) {
    return (typeof v === 'string' || typeof v === 'number') ? String(v).trim().slice(0,limite || 180) : '';
  }
  function driveSala(v) {
    try {
      var u = new URL(v);
      if(u.origin !== 'https://drive.google.com' || u.username || u.password) return '';
      var m = /^\/file\/d\/([\w-]{10,})\/(?:view|preview)\/?$/.exec(u.pathname);
      return m ? 'https://drive.google.com/file/d/'+m[1]+'/view' : '';
    } catch (_) { return ''; }
  }
  function calendarioSala(exp, parrilla) {
    var fechas = Array.isArray(parrilla) ? parrilla : [];
    var result = [], incluidas = new Set();
    var incluir = function (nombre, e, datos, turno) {
      if(!nombre || !datos) return;
      var f=textoSala(datos.fecha,20);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(f) || !Number.isFinite(Date.parse(f)) || new Date(f).toISOString().slice(0,10)!==f) return;
      var key=f+'|'+nombre;
      if(incluidas.has(key)) return;
      incluidas.add(key);
      var pub=datos.publicacion || {};
      var vinculo=driveSala(datos.video_drive);
      var discrepancia=turno && turno.fecha && turno.fecha!==f;
      result.push({
        nombre:nombre, fecha:f, hora: textoSala(datos.hora,48).replace(/\s+America\/Hermosillo$/,''),
        version:textoSala(datos.version_viva,38), duracion:textoSala(datos.duracion,32),
        video:vinculo, portada:driveSala(datos.portada_drive),
        nota:textoSala(datos.defectos_conocidos,500), aprobacion:textoSala(datos.aprobacion,250),
        estado:textoSala(e.estado,45), gate:textoSala(turno && turno.gate,45),
        revision: discrepancia ? 'Cotejar fechas con Parrilla' : '',
        destinos:['instagram_reel','historia_enlace','primer_comentario','facebook'].map(function(k){
          var v=textoSala(pub[k],350);
          if(/^https:\/\/(?:www\.)?(?:instagram\.com|facebook\.com|fb\.watch)\//i.test(v)) return 'Enlace registrado';
          if(k==='historia_enlace' && pub.historia_hora) return 'Hora registrada';
          return v ? 'Por conciliar' : 'Sin comprobante';
        })
      });
    };
    Object.keys(exp||{}).forEach(function(k) {
      var e=exp[k]; if(!e || typeof e!=='object')return;
      var d=e.calendario_publicaciones || e.salida_relojito;
      if(!d)return;
      var n=textoSala(e.titulo_actual || e.pieza || k);
      var t=fechas.find(function(x){return x&&x.pieza===n && x.fecha===d.fecha;});
      incluir(n,e,d,t || fechas.find(function(x){return x&&x.pieza===n;}));
    });
    fechas.forEach(function(x){if(x)incluir(textoSala(x.pieza),{},x,x);});
    return result.sort(function(a,b){return a.fecha.localeCompare(b.fecha)||a.nombre.localeCompare(b.nombre);});
  }
  function normalizarCola(rows) {
    if(!Array.isArray(rows))throw Error('sin_cola');
    var insumos=new Set();
    rows.forEach(function(r){if(r && r.estado==='fallo' && r.etapa==='corte' && r.pieza)insumos.add(r.pieza);});
    return rows.filter(function(x){return x&&x.id;}).map(function(x) {
      var estado=textoSala(x.estado,30), etapa=textoSala(x.etapa,50);
      var nota=estado==='fallo' && insumos.has(x.pieza) ? (etapa==='corte' ? 'Revisar el corte primero' : 'Cotejar con el fallo de corte') :
        estado==='hecho' ? 'Marcado como hecho en la cola' : estado==='obsoleto' ? 'Versión anterior' : '';
      return {pieza:textoSala(x.pieza), etapa:etapa, estado:estado||'sin estado', nota:nota};
    });
  }

  var _internals = {
    calendarioSala:calendarioSala,normalizarCola:normalizarCola,driveSala:driveSala,
    todayIso: todayIso, sourceWarnings: sourceWarnings,
    parseMediaManifest: parseMediaManifest,
    resolveAssetUrl: resolveAssetUrl,
    extractPendingProposals: extractPendingProposals,
    extractReadyQueue: extractReadyQueue,
    readTopWinners: readTopWinners,
    buildDecisionPayload: buildDecisionPayload,
    buildPublishPayload: buildPublishPayload,
    buildPlanPayload: buildPlanPayload,
    buildUtm: buildUtm,
    planLimpio: planLimpio,
    cambioLimpio: cambioLimpio,
    resolveEdgeBaseUrl: resolveEdgeBaseUrl,
    isReadOnlyError: isReadOnlyError,
    stripClaveForEdge: stripClaveForEdge,
    formatAutoPppKpi: formatAutoPppKpi,
    svgLamina: svgLamina
  };

  if (typeof module !== 'undefined' && module.exports && typeof document === 'undefined') {
    module.exports = { _internals: _internals };
    return;
  }

  // ── Estado en vivo (sólo navegador) ─────────────────────────────────────
  var hostEl = null;
  var authState = {
    token: '',
    altToken: '',
    role: 'vista',
    profileReady: false,
    canOpenMarketing: false,
    salaGas: '',
    onOpenClassic: null,
    onListasUpdated: null
  };

  var state = {
    mounted: false,
    loadingDia: false,
    loadingExp: false,
    expStatus: 'idle', // 'idle' | 'ok' | 'error'
    sourceMode: 'direct', // 'direct' | 'edge'
    usingBackup: false,
    workingKey: '',
    fechaSala: todayIso(),
    mediaMap: Object.create(null),
    porAprobar: [],
    colaListas: [],
    salidaPlan: planLimpio({}),
    enCambioCount: 0,
    marketingSummary: null,
    embudoJson: null,
    resumenCount: null,
    activeKind: 'auto', // 'auto' | 'approve' | 'queue'
    activeId: null,
    slideIdx: 0,
    viewMode: 'focus', // 'focus' | 'grid'
    showAllQueueMobile: false,
    inlineCambioId: null,
    inlinePublishName: null,
    draftCopies: Object.create(null),
    deferredRender: false,
    pending: null,
    sources: null,
    fetchEpoch: 0
  };

  // Una sola sesión, un único guardado y las cinco vistas de la Sala.
  var SALA_VISTAS=['Te toca','Calendario','Embudo','Cómo va','Libro'];
  function salaInicial(){
    return {tab:0,dia:null,exp:null,cola:null,cargando:false,error:false,filtro:'',buscar:'',limite:20,
      confirmaciones:[],recibidos:new Set(),detalle:null,consulta:0,red:null};
  }
  var sala=salaInicial();
  function lecturaDia(d){
    var titulos=Object.create(null);
    d.propuestas.forEach(function(x){if(x && x.id)titulos[x.id]=textoSala(x.titulo || x.id);});
    sala.dia={fecha:d.fecha,parrilla:d.parrilla,decisiones:d.decisiones && d.decisiones.propuestas,
      titulos:titulos,revision:textoSala(d.ultima_revision,32)};
  }
  function estadoDeFuente(k,ok){
    var t=new Date().toISOString();
    state.sources=state.sources||{};
    state.sources[k]={status:ok?'ok':'error',updated_at:ok?t:null,checked_at:t};
  }
  function mostrarLuces(){
    if(!root.YodEmbudoEstado || !state.mounted || !authState.token || !authState.profileReady || !authState.canOpenMarketing)return;
    root.YodEmbudoEstado.montar({actualizar:refrescarSala});
    if(sala.red)root.YodEmbudoEstado.datos(sala.red);
  }
  function emitirEstado(){
    var f=state.sources||{};
    sala.red={modo:state.sourceMode,fuentes:f,fecha:sala.dia && sala.dia.fecha,generado:state.embudoJson && state.embudoJson.generado};
    mostrarLuces();
  }
  function refrescarSala(){
    if(!state.mounted)return Promise.resolve();
    if(state.pending || hasPendingEdit()) {
      showToast('Termina la edición o espera la confirmación antes de actualizar.',false);
      return Promise.resolve();
    }
    if(state.loadingDia || state.loadingExp)return Promise.resolve();
    var p=loadLiveData(true);
    return sala.tab===3?Promise.allSettled([p,colaSala()]):p;
  }
  function colaSala(){
    if(!state.mounted||!authState.token||!authState.profileReady||!authState.canOpenMarketing||sala.cargando)return;
    var actual=sala,id=++sala.consulta;
    sala.cargando=true;sala.error=false;safeReRender();
    return fetchSalaResource('cola').then(function(x){
      if(actual!==sala || id!==sala.consulta)return;
      if(x.ok!==true||!Array.isArray(x.cola)||x.cola.length!==Number(x.cuantos))throw Error('cola_incompleta');
      sala.cola=normalizarCola(x.cola);sala.hora=new Date().toISOString();
    }).catch(function(){if(actual===sala && id===sala.consulta)sala.error=true;})
      .finally(function(){if(actual===sala && id===sala.consulta){sala.cargando=false;safeReRender();}});
  }
  function horario(t,fecha){
    if(!t)return '';
    t=String(t).replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/, '$1T$2');
    var ts=Date.parse(t+(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(t)?'-07:00':''));
    return Number.isFinite(ts)?new Intl.DateTimeFormat('es-MX',{timeZone:'America/Hermosillo',day:'numeric',month:'short',hour:fecha?undefined:'2-digit',minute:fecha?undefined:'2-digit',year:fecha?'numeric':undefined}).format(ts):'';
  }
  function botonSala(accion,nombre){
    return '<button type="button" class="ep-btn ep-btn-outline" data-sala-ir="'+accion+'">'+esc(nombre)+'</button>';
  }
  function tabsSala(){
    return '<nav class="ep-sala-tabs" aria-label="Sala de Edición">'+SALA_VISTAS.map(function(t,i){
      return '<button type="button" data-sala-tab="'+i+'" '+(sala.tab===i?'aria-current="page"':'')+'>'+t+'</button>';
    }).join('')+'</nav>';
  }
  function calendarioVista(){
    var lista=calendarioSala(sala.exp,sala.dia&&sala.dia.parrilla);
    var mensaje=!sala.exp||!sala.dia||!Array.isArray(sala.dia.parrilla)?'Parrilla o expedientes sin confirmar. Vista parcial.':'Fechas de Parrilla y versiones de los expedientes. Horario de Hermosillo.';
    var html=lista.map(function(t,i){
      var pendiente=/pausa|espera|bloquea|deten/i.test(t.estado+' '+t.gate);
      var etiqueta=t.revision || (pendiente?'En pausa':t.fecha<todayIso()?'Revisar comprobantes':t.fecha===todayIso()?'Hoy':'En calendario');
      var links=[[t.video,'Ver video'],[t.portada,'Abrir portada']].map(function(x){
        return x[0]?'<a class="ep-btn ep-btn-outline" target="_blank" rel="noopener noreferrer" href="'+esc(x[0])+'">'+x[1]+' ↗</a>':'';
      }).join('');
      var d=t.destinos.map(function(x,j){return '<li><span>'+['Reel','Historia','Comentario','Facebook'][j]+'</span><span>'+x+'</span></li>';}).join('');
      var id=state.colaListas.findIndex(function(item){return item.nombre===t.nombre;});
      return '<article class="ep-sala-carta"><div class="ep-sala-sello">'+esc(horario(t.fecha+'T12:00:00-07:00',true))+' '+esc(t.hora)+' · '+esc(etiqueta)+'</div><h3>'+esc(t.nombre)+'</h3>'+
        '<p>'+esc([t.version,t.duracion,t.estado,t.gate].filter(Boolean).join(' · ')||'Por verificar')+'</p>'+
        (t.nota?'<p>'+esc(t.nota)+'</p>':'')+'<div class="ep-inline-actions">'+links+
        (id>=0?botonSala('pieza'+id,'Revisar paquete'):'')+'</div>'+
        '<details data-sala-ficha="'+i+'"><summary>Expediente y comprobantes</summary>'+
        (t.aprobacion?'<p>'+esc(t.aprobacion)+'</p>':'')+'<ul>'+d+'</ul><small>Verifica cada destino con su responsable antes de repetir una entrega.</small></details></article>';
    }).join('');
    return '<p class="ep-sala-nota">'+mensaje+'</p><div class="ep-agenda">'+(html||'<p>Sin próximas fechas comprobadas en esta lectura.</p>')+'</div>';
  }
  function informeSala(){
    var m=state.marketingSummary||{};
    return renderKpiStrip()+'<section class="ep-sala-carta"><h3>Del primer contacto a la cita</h3><p>El CRM confirma el folio. Las visitas y los clics se consultan por separado.</p>'+
      '<p>Seguimientos sin atender en 24 h · <b>'+esc(m.untouched24h==null?'Sin dato':m.untouched24h)+'</b></p>'+
      '<p>Corte de publicaciones · '+esc(horario(state.embudoJson&&state.embudoJson.generado)||'Sin fecha de origen')+'</p>'+
      '<div class="ep-inline-actions">'+botonSala('metricas','Métricas del embudo')+botonSala('ppp','Plan de Potencial')+'</div></section>';
  }
  function resultadosCola(){
    var n=sala.buscar.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/-/g,' ');
    var l=(sala.cola||[]).filter(function(r){return (!sala.filtro||r.estado===sala.filtro)&&
      (r.pieza+' '+r.etapa).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/-/g,' ').indexOf(n)>=0;});
    return '<p>'+l.length+' registros</p>'+l.slice(0,sala.limite).map(function(r){
      return '<div class="ep-sala-linea"><b>'+esc(r.pieza)+'</b><span>'+esc(r.etapa)+' · '+esc(r.estado)+'</span><small>'+esc(r.nota)+'</small></div>';
    }).join('')+(l.length>sala.limite?botonSala('mas','Ver más'):'');
  }
  function comoVa(){
    var l=sala.cola;
    var error=sala.error?'<p role="alert">No se pudo comprobar la cola con el acceso actual. '+(l?'Se conserva la lectura anterior.':'')+'</p>':'';
    if(!l)return '<section class="ep-sala-carta">'+error+(sala.cargando?'Consultando la cola de producción…':botonSala('cola','Consultar cola'))+'</section>';
    var totales=Object.create(null);
    l.forEach(function(r){totales[r.estado]=(totales[r.estado]||0)+1;});
    var fallos=new Set(l.filter(function(x){return x.estado==='fallo' && x.pieza;}).map(function(x){return x.pieza;}));
    return '<section class="ep-sala-carta">'+error+'<h3>Cola de producción</h3><p>'+l.length+' trabajos · '+fallos.size+' piezas con fallos · '+esc(horario(sala.hora))+' HMO</p>'+
      '<p>Un trabajo marcado como hecho todavía requiere comprobar el archivo y la versión.</p>'+
      '<div class="ep-sala-busca"><select aria-label="Estado del trabajo" id="epFiltro"><option value="">Todos los estados</option>'+
      Object.keys(totales).sort().map(function(k){return '<option value="'+esc(k)+'" '+(sala.filtro===k?'selected':'')+'>'+esc(k)+' · '+totales[k]+'</option>';}).join('')+
      '</select><input id="epBusca" type="search" placeholder="Pieza o etapa" aria-label="Buscar pieza o etapa" value="'+esc(sala.buscar)+'">'+botonSala('cola',sala.cargando?'Actualizando…':'Volver a leer')+'</div><div id="epFilas">'+resultadosCola()+'</div></section>';
  }
  function libroSala(){
    var vista=state.salidaPlan.visto||{};
    var d=sala.dia||{},dec=d.decisiones||{};
    var filas=sala.confirmaciones.map(function(r){return [r.pieza,r.marca,r.hora];});
    Object.keys(dec).forEach(function(k){
      var x=dec[k]; if(!x||sala.recibidos.has(k))return;
      var marcas=extractMarks(x).map(function(m){return ({si:'Sí',no:'No',pendiente:'Pendiente'})[m]||'Sin marca';});
      filas.push([d.titulos[k]||k,marcas.join(' · ')||'Revisada',x.heredada||d.fecha]);
    });
    Object.keys(vista).forEach(function(n){var v=vista[n];filas.push([n,(v.m==='va'?'Va':'No va')+(v.sello?' · '+v.sello:''),horario(v.cuando)]);});
    return filas;
  }
  function libroVista(){
    var r=libroSala();
    return '<section class="ep-sala-carta"><h3>Libro de decisiones</h3><p>Marcas del día y de los paquetes. '+(sala.dia&&sala.dia.revision?'Última revisión en Sala · '+esc(horario(sala.dia.revision))+' HMO.':'')+'</p>'+
      '<div class="ep-inline-actions">'+(r.length?botonSala('exportar','Exportar JSON'):'')+botonSala('sala','Abrir Sala completa')+'</div>'+
      (r.map(function(x){return '<div class="ep-sala-linea"><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span><small>'+esc(x[2])+'</small></div>';}).join('')||'<p>Sin marcas comprobadas en esta lectura.</p>')+'</section>';
  }
  function eventosSala(e){
    var b=e.target.closest('[data-sala-tab],[data-sala-ir]');
    if(!b)return false;
    if(!state.mounted||!authState.profileReady||!authState.token||!authState.canOpenMarketing)return true;
    var a=b.getAttribute('data-sala-ir');
    if(!a) {
      var num=Number(b.getAttribute('data-sala-tab'));
      if(state.pending || hasPendingEdit()) {showToast('Termina la edición o espera el acuse antes de cambiar de vista.',false);return true;}
      if(num>=0&&num<SALA_VISTAS.length){sala.tab=num;render();if(num===3 && !sala.cola)colaSala();}
    } else if(a==='cola')colaSala();
    else if(a==='mas'){sala.limite+=20;q('epFilas').innerHTML=resultadosCola();}
    else if(a==='exportar'){
      var url=URL.createObjectURL(new Blob([JSON.stringify({lectura:new Date().toISOString(),marcas:libroSala()},null,2)],{type:'application/json'}));
      var l=document.createElement('a');l.href=url;l.download='Libro_Sala_'+todayIso()+'.json';l.click();setTimeout(function(){URL.revokeObjectURL(url);},1500);
    } else if(/^pieza\d+$/.test(a)){
      var p=state.colaListas[Number(a.slice(5))];if(p){state.activeKind='queue';state.activeId=p.id;state.slideIdx=0;state.viewMode='focus';sala.tab=0;render();}
    } else if(['ppp','sala','metricas'].includes(a)&&authState.onOpenClassic)authState.onOpenClassic(a);
    return true;
  }

  function tokenFingerprint(t) {
    return String(t || '').slice(-10);
  }

  function getCandidateKeys() {
    var raw = [state.workingKey, authState.token, authState.altToken];
    var out = [];
    raw.forEach(function (k) {
      if (k && out.indexOf(k) < 0) out.push(k);
    });
    return out;
  }

  function readResumenCountLS() {
    try {
      var r = JSON.parse(localStorage.getItem(RESUMEN_LS) || 'null');
      if (r && typeof r === 'object' && typeof r.listas === 'number' && Number.isInteger(r.listas) && r.listas >= 0) {
        return r.listas;
      }
    } catch (_e) {}
    return null;
  }

  function syncResumenCountLS(n) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 999) return;
    state.resumenCount = n;
    try {
      localStorage.setItem(RESUMEN_LS, JSON.stringify({ listas: n, cuando: Date.now() }));
      if (typeof authState.onListasUpdated === 'function') authState.onListasUpdated();
    } catch (_e) {}
  }

  function readSessionCache(token) {
    if (!token) return null;
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!c || c.schema !== CACHE_SCHEMA || c.fp !== tokenFingerprint(token)) return null;
      if (Date.now() - (c.ts || 0) > 6 * 3600 * 1000) return null;
      return c;
    } catch (_e) { return null; }
  }

  function writeSessionCache(token) {
    if (!token) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        schema: CACHE_SCHEMA,
        fp: tokenFingerprint(token),
        ts: Date.now(),
        fechaSala: state.fechaSala,
        porAprobar: state.porAprobar,
        colaListas: state.colaListas,
        salidaPlan: state.salidaPlan,
        enCambioCount: state.enCambioCount,
        embudoJson: state.embudoJson
      }));
    } catch (_e) {}
  }

  function upgradeItemsMedia() {
    function patchItem(item) {
      if (!item) return;
      (item.laminas || []).forEach(function (l) {
        if (l && l.rawSrc) l.visual = resolveAssetUrl(l.rawSrc, state.mediaMap);
      });
      if (item.kind === 'queue' && item.laminas && item.laminas[0]) {
        item.visual = item.laminas[0].visual;
      }
    }
    state.porAprobar.forEach(patchItem);
    state.colaListas.forEach(patchItem);
  }

  function purge() {
    detenerLuces();
    sala=salaInicial();
    state.fetchEpoch++;
    if (state.pending) clearTimeout(state.pending.timer);
    state.pending = null;
    state.sources = null;
    state.loadingDia = false;
    state.loadingExp = false;
    state.expStatus = 'idle';
    state.usingBackup = false;
    state.workingKey = '';
    state.porAprobar = [];
    state.colaListas = [];
    state.salidaPlan = planLimpio({});
    state.enCambioCount = 0;
    state.marketingSummary = null;
    state.embudoJson = null;
    state.resumenCount = null;
    state.activeId = null;
    state.slideIdx = 0;
    state.inlineCambioId = null;
    state.inlinePublishName = null;
    state.draftCopies = Object.create(null);
    state.deferredRender = false;
    try { localStorage.removeItem(CACHE_KEY); } catch (_e) {}
    try { localStorage.removeItem(EDGE_LS_KEY); } catch (_e) {}
    if (hostEl)hostEl.innerHTML='';
  }

  // ── Network Helpers ────────────────────────────────────────────────────
  function fetchJsonTimeout(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || STATIC_TIMEOUT_MS) : null;
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!finalHttp(r)) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .finally(function () { if (t) clearTimeout(t); });
  }

  function isKeyRejection(msg) {
    return /clave|credencial|no reconoc|sin_sesion|no autorizado/i.test(String(msg || ''));
  }

  function fetchSalaResource(recurso, fresh) {
    var epoch = state.fetchEpoch;
    var gas = authState.salaGas;
    var keys = getCandidateKeys();
    if (!gas || !keys.length) return Promise.reject(new Error('sin_llave'));

    function tryIndex(i) {
      var k = keys[i];
      var url = gas + '?recurso=' + encodeURIComponent(recurso) + '&clave=' + encodeURIComponent(k) + '&cb=' + Date.now();
      if (fresh && recurso === 'dia') url += '&fresco=1';
      return fetchJsonTimeout(url, SALA_TIMEOUT_MS).then(function (j) {
        if (!j || j.error || j.ok === false || j.incierto) throw new Error((j && j.error) || 'respuesta_vacia');
        if (epoch !== state.fetchEpoch) throw new Error('sesion_cambiada');
        state.workingKey = k;
        return j;
      }).catch(function (err) {
        if (epoch === state.fetchEpoch && i + 1 < keys.length && isKeyRejection(err && err.message)) {
          return tryIndex(i + 1);
        }
        throw err;
      });
    }
    return tryIndex(0);
  }

  function finalHttp(r) {
    return r.ok && r.status !== 202 && r.status !== 206;
  }
  function validReceipt(res, payload) {
    if (!res || typeof res !== 'object' || Array.isArray(res) ||
        res.ok !== true || res.error || res.incierto ||
        ('accion' in res && res.accion !== payload.accion) ||
        ('envio_id' in res && (!payload.envio_id || res.envio_id !== payload.envio_id))) return false;
    return payload.accion !== 'decidir' ||
      (typeof res.guardado === 'string' && /\d\d:\d\d:\d\d/.test(res.guardado) && Number.isFinite(Date.parse(res.guardado)));
  }
  function previousDay(payload) {
    return payload.accion === 'decidir' && payload.fecha !== todayIso();
  }

  function postSalaGas(payload) {
    var gas = authState.salaGas;
    var keys = getCandidateKeys();
    var edgeBase = resolveEdgeBaseUrl(root);
    var edgeAllowed = payload && (payload.accion === 'decidir' || payload.accion === 'produccion' || payload.accion === 'expediente');

    var ownerToken = authState.token, ownerEpoch = state.fetchEpoch;
    function postDirect() {
      if (!gas || !keys.length) return Promise.resolve({ error: 'sin_llave' });
      function tryIndex(i) {
        if (previousDay(payload)) return Promise.resolve({error:'dia_cambiado'});
        var bodyPayload = Object.assign({}, payload, { clave: keys[i] });
        var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var t = ctl ? setTimeout(function () { ctl.abort(); }, SALA_TIMEOUT_MS) : null;
        return fetch(gas, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify(bodyPayload),
          signal: ctl ? ctl.signal : undefined
        }).then(function (r) {
          return r.text().then(function (txt) {
            if (!finalHttp(r)) throw new Error('http');
            return JSON.parse(txt);
          });
        }).finally(function () {
          if (t) clearTimeout(t);
        }).then(function (res) {
          if (ownerEpoch === state.fetchEpoch && ownerToken === authState.token && res && res.ok !== true && !res.incierto && res.error && isKeyRejection(res.error) && i + 1 < keys.length) {
            return tryIndex(i + 1);
          }
          if (validReceipt(res, payload) && ownerEpoch === state.fetchEpoch && authState.token === ownerToken) state.workingKey = keys[i];
          return res;
        });
      }
      return tryIndex(0);
    }

    if (edgeBase && edgeAllowed && authState.token) {
      if (previousDay(payload)) return Promise.resolve({error:'dia_cambiado'});
      var ctlE = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var tE = ctlE ? setTimeout(function () { ctlE.abort(); }, SALA_TIMEOUT_MS) : null;
      return fetch(edgeBase + '/accion', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + authState.token
        },
        body: JSON.stringify(stripClaveForEdge(payload)),
        signal: ctlE ? ctlE.signal : undefined
      }).then(function (r) {
        return r.json().then(function (j) {
          if (j && j.incierto) throw new Error('incierto');
          if (r.status === 401 || r.status === 403 || r.status === 400) return { error: j && j.error || 'rechazo' };
          if (!finalHttp(r) || !j || j.ok === false) throw new Error((j && j.error) || 'edge_fail');
          if (j.ok !== true || j.incierto || j.error || j.accion !== payload.accion || !j.upstream) throw new Error('acuse_incompleto');
          return j.upstream;
        });
      }).finally(function () {
        if (tE) clearTimeout(tE);
      }); // El POST pudo llegar. Nunca repetir por otra vía si se pierde el acuse.
    }

    return postDirect();
  }

  function selectDefaultItem() {
    var all = getAllItems();
    if (!all.length) {
      state.activeId = null;
      state.slideIdx = 0;
      return;
    }
    var cur = all.find(function (x) { return x.id === state.activeId; });
    if (cur && state.activeKind === 'auto' && state.porAprobar.length && state.colaListas.length) state.activeKind = cur.kind;
    if (!cur) {
      var preferred = getVisibleList()[0] || all[0];
      state.activeId = preferred.id;
      state.slideIdx = 0;
    }
  }

  function getAllItems() {
    return state.porAprobar.concat(state.colaListas);
  }

  function getVisibleList() {
    if (state.porAprobar.length && state.colaListas.length) {
      return state.activeKind === 'queue' ? state.colaListas : state.porAprobar;
    }
    return state.porAprobar.length ? state.porAprobar : state.colaListas;
  }

  function getActiveItem() {
    var all = getAllItems();
    if (!all.length) return null;
    var cur = all.find(function (x) { return x.id === state.activeId; });
    if (cur) return cur;
    var list = getVisibleList();
    var first = list[0] || all[0];
    state.activeId = first.id;
    state.slideIdx = 0;
    return first;
  }

  function hasPendingEdit() {
    if (state.inlineCambioId || state.inlinePublishName) return true;
    var activeCopy = q('epCopyText');
    if (activeCopy && typeof document !== 'undefined' && document.activeElement === activeCopy) return true;
    return false;
  }

  function safeReRender() {
    if (!state.mounted) return;
    if (hasPendingEdit() || (q('epBusca') && document.activeElement===q('epBusca')) || (hostEl.querySelector('details[open]') && !state.pending)) {
      state.deferredRender = true;
      return;
    }
    state.deferredRender = false;
    render();
  }

  function loadLiveData(force) {
    if (!authState.profileReady || !authState.canOpenMarketing || !authState.token) return Promise.resolve();
    if (state.pending) return Promise.resolve();
    var myEpoch = ++state.fetchEpoch;
    sala.consulta++;sala.cargando=false;
    function errorFuente(k){if(myEpoch===state.fetchEpoch)estadoDeFuente(k,false);}
    function terminar(){if(myEpoch===state.fetchEpoch && state.mounted)emitirEstado();}
    var token = authState.token;

    if (!force) {
      state.resumenCount = readResumenCountLS();
      var cached = readSessionCache(token);
      if (cached) {
        state.fechaSala = cached.fechaSala || state.fechaSala;
        if (Array.isArray(cached.porAprobar)) state.porAprobar = cached.porAprobar;
        if (Array.isArray(cached.colaListas)) state.colaListas = cached.colaListas;
        if (cached.salidaPlan) state.salidaPlan = planLimpio(cached.salidaPlan);
        if (typeof cached.enCambioCount === 'number') state.enCambioCount = cached.enCambioCount;
        if (cached.embudoJson) state.embudoJson = cached.embudoJson;
        if (state.colaListas.length && state.expStatus === 'idle') state.expStatus = 'ok';
        selectDefaultItem();
      }
    }

    state.loadingDia = true;
    state.loadingExp = true;
    state.sourceMode = 'direct';
    state.sources = {};
    state.usingBackup = true;
    render();

    var edgeBase = resolveEdgeBaseUrl(root);
    function runDirectLoads(only) {
      var wantMedios = !only || !!only.medios;
      var wantExp = !only || !!only.expedientes;
      var wantDia = !only || !!only.dia;
      var wantEmb = !only || !!only.embudo;
      var wantMkt = !only || !!only.marketing;
      var tasks = [];

      if (wantMedios) {
        tasks.push(fetchJsonTimeout(MEDIOS_URL + '?v=' + Date.now(), STATIC_TIMEOUT_MS)
          .then(function (raw) {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            if(!raw || raw.schema!==1 || raw.repo!=='yodesarrollomx/sala-edicion'||!raw.entries||Array.isArray(raw.entries)||typeof raw.entries!=='object')throw Error('medios');
            estadoDeFuente('medios',true);
            state.mediaMap = parseMediaManifest(raw);
            upgradeItemsMedia();
            safeReRender();
          })
          .catch(function () {errorFuente('medios');}));
      }

      if (wantExp) {
        tasks.push(fetchSalaResource('expedientes')
          .then(function (expJson) {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            if (!expJson.expedientes || typeof expJson.expedientes !== 'object' || Array.isArray(expJson.expedientes)) throw new Error('expedientes_invalidos');
            sala.exp=expJson.expedientes;
            estadoDeFuente('expedientes',true);
            state.loadingExp = false;
            state.expStatus = 'ok';
            var parsed = extractReadyQueue(expJson, {}, state.mediaMap);
            state.colaListas = parsed.items;
            state.salidaPlan = parsed.plan;
            state.enCambioCount = parsed.enCambioCount;
            syncResumenCountLS(parsed.items.length);
            selectDefaultItem();
            writeSessionCache(token);
            safeReRender();
          })
          .catch(function () {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            state.loadingExp = false;
            state.expStatus = 'error';errorFuente('expedientes');
            safeReRender();
          }));
      }

      if (wantDia) {
        tasks.push(fetchSalaResource('dia')
          .then(function (j) {
            if (!Array.isArray(j.propuestas)) throw new Error('dia_invalido');
            return { data: j, backup: false };
          })
          .catch(function () {
            return fetchJsonTimeout(MANIFIESTO_URL + '?v=' + Date.now(), STATIC_TIMEOUT_MS)
              .then(function (m) { return { data: m, backup: true }; })
              .catch(function () { return null; });
          })
          .then(function (diaRes) {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            state.loadingDia = false;
            if (!diaRes||!diaRes.data||diaRes.backup||!Array.isArray(diaRes.data.propuestas))errorFuente('dia');
            if (diaRes && diaRes.data && Array.isArray(diaRes.data.propuestas)) {
              state.usingBackup = !!diaRes.backup;
              if (!diaRes.backup) {
                lecturaDia(diaRes.data);estadoDeFuente('dia',true);
                if(diaRes.data.fecha!==todayIso())state.sources.dia.status='stale';
              }
              state.fechaSala = diaRes.data.fecha || todayIso();
              state.porAprobar = extractPendingProposals(diaRes.data, state.mediaMap);
              selectDefaultItem();
              writeSessionCache(token);
            }
            safeReRender();
          }));
      }

      if (wantEmb) {
        tasks.push(fetchJsonTimeout(EMBUDO_JSON_URL + '?v=' + Date.now(), STATIC_TIMEOUT_MS)
          .then(function (emb) {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            if(!emb || (!Array.isArray(emb.catalogo)&&!Array.isArray(emb.aprendizaje)&&!Number.isFinite(emb.piezas_publicadas)))throw Error('embudo');
            estadoDeFuente('embudo',true);
            state.embudoJson = emb;
            writeSessionCache(token);
            safeReRender();
          })
          .catch(function () {errorFuente('embudo');}));
      }

      if (wantMkt && (force || !state.marketingSummary) && root.YodMarketing && typeof root.YodMarketing.load === 'function') {
        tasks.push(root.YodMarketing.load(token).then(function (r) {
          if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
          estadoDeFuente('marketing',!!(r && r.summary));
          if (r && r.summary) {
            state.marketingSummary = r.summary;
            safeReRender();
          }
        }).catch(function () {errorFuente('marketing');}));
      }

      return Promise.allSettled(tasks);
    }

    if (edgeBase) {
      var ctlSnap = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var tSnap = ctlSnap ? setTimeout(function () { ctlSnap.abort(); }, EDGE_TIMEOUT_MS) : null;
      return fetch(edgeBase + '/snapshot', {
        cache: 'no-store',
        headers: { 'Authorization': 'Bearer ' + token },
        signal: ctlSnap ? ctlSnap.signal : undefined
      }).then(function (r) {
        if (!finalHttp(r)) throw new Error('edge_http_' + r.status);
        return r.json();
      }).finally(function () {
        if (tSnap) clearTimeout(tSnap);
      }).then(function (snap) {
        if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
        if (!snap || typeof snap !== 'object' || (!snap.expedientes && !snap.dia)) {
          throw new Error('edge_empty');
        }
        state.sourceMode = 'edge';
        state.sources = Object.assign({},snap.source_status||{});
        var hasMedios = !!(snap.medios && typeof snap.medios === 'object');
        var hasExp = !!(snap.expedientes && snap.expedientes.expedientes && typeof snap.expedientes.expedientes === 'object' && !Array.isArray(snap.expedientes.expedientes));
        var hasDia = !!(snap.dia && Array.isArray(snap.dia.propuestas));
        var hasEmb = !!(snap.embudo && typeof snap.embudo === 'object');
        var hasMkt = !!(snap.marketing && typeof snap.marketing === 'object' && root.YodMarketing && typeof root.YodMarketing.summarize === 'function');

        if (hasMedios) {
          state.mediaMap = parseMediaManifest(snap.medios);
          if (snap.medios.schema!==1 || !snap.medios.entries || snap.medios.repo!=='yodesarrollomx/sala-edicion')estadoDeFuente('medios',false);
        }
        if(hasMkt && (!snap.marketing.kpis || typeof snap.marketing.kpis!=='object' || Array.isArray(snap.marketing.kpis)))estadoDeFuente('marketing',false);
        if(hasEmb && !Array.isArray(snap.embudo.catalogo) && !Array.isArray(snap.embudo.aprendizaje) && !Number.isFinite(snap.embudo.piezas_publicadas))estadoDeFuente('embudo',false);
        if (hasExp) {
          sala.exp=snap.expedientes.expedientes;
          state.loadingExp = false;
          state.expStatus = 'ok';
          var parsedE = extractReadyQueue(snap.expedientes, {}, state.mediaMap);
          state.colaListas = parsedE.items;
          state.salidaPlan = parsedE.plan;
          state.enCambioCount = parsedE.enCambioCount;
          if (!staleSource('expedientes')) syncResumenCountLS(parsedE.items.length);
        }
        if (hasDia) {
          lecturaDia(snap.dia);
          if(snap.dia.fecha!==todayIso())state.sources.dia=Object.assign({},state.sources.dia,{status:'stale'});
          state.loadingDia = false;
          state.usingBackup = false;
          state.fechaSala = snap.dia.fecha || todayIso();
          state.porAprobar = extractPendingProposals(snap.dia, state.mediaMap);
        }
        if (hasEmb) state.embudoJson = snap.embudo;
        if (hasMkt) {
          var mergedMkt = snap.auto_ppp ? Object.assign({}, snap.marketing, { auto_ppp: snap.auto_ppp }) : snap.marketing;
          state.marketingSummary = root.YodMarketing.summarize(mergedMkt);
        }
        selectDefaultItem();
        writeSessionCache(token);
        safeReRender();

        if (!hasMedios || !hasExp || !hasDia || !hasEmb || !hasMkt) {
          return runDirectLoads({
            medios: !hasMedios,
            expedientes: !hasExp,
            dia: !hasDia,
            embudo: !hasEmb,
            marketing: !hasMkt
          });
        }
      }).catch(function () {
        if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
        state.sourceMode='direct';
        return runDirectLoads();
      }).finally(terminar);
    }

    return runDirectLoads().finally(terminar);
  }

  // ── Toast & Undo ───────────────────────────────────────────────────────
  var toastTimer = null;
  function q(id) { return hostEl ? hostEl.querySelector('#' + id) : null; }

  function showToast(msg, canUndo) {
    var t = q('epToast');
    if (!t) return;
    q('epToastMsg').textContent = msg;
    q('epToastUndo').hidden = !canUndo;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (t) t.hidden = true; }, 4500);
  }

  // Sólo se guarda la acción y la fecha de la marca en espera, sin texto, clave ni URL.
  // Una recarga en la misma pestaña no autoriza repetir un POST de resultado incierto.
  var PENDING_KEY = 'ep-por-conciliar-v1';
  function blocked(key) {
    try { return sessionStorage.getItem(PENDING_KEY + ':' + key); }
    catch (_e) { return 'desconocido'; }
  }
  function hold(key, enabled) {
    try {
      if (enabled) sessionStorage.setItem(PENDING_KEY + ':' + key, enabled);
      else sessionStorage.removeItem(PENDING_KEY + ':' + key);
      return true;
    } catch (_e) { return false; }
  }
  function awaitingLink(item) {
    return item.kind === 'queue' && (item.porConciliar || blocked(item.id) === 'produccion');
  }
  function publicationConfirmed(read, item) {
    var packet = read.expedientes && read.expedientes[item.nombre];
    var sello = packet && packet.paquete && packet.paquete.sello;
    return !!packet && (!item.sello || sello === item.sello) && Array.isArray(read.publicadas) &&
      read.publicadas.indexOf(item.nombre) !== -1;
  }
  // Una respuesta tardía no autoriza un segundo POST. Sólo conservamos
  // fecha y marcas, nunca las notas ni la llave. Las reservas anteriores
  // a esta versión se comprueban por estado, sin atribuirles una intención.
  function decisionHold(payload, key) {
    var marks = payload.propuestas[key].laminas;
    if (marks.indexOf('pendiente') !== -1) return 'decidir';
    return 'decidir|' + payload.fecha + '|' + marks.join(',');
  }
  function checkDecision(read, item, action) {
    if (!Array.isArray(read.propuestas) || read.fecha !== todayIso() || read.fecha !== state.fechaSala) return false;
    var map = read.decisiones && read.decisiones.propuestas;
    var entry = map && map[item.id];
    if (!entry || entry.heredada) return false;
    var piece = read.propuestas.find(function (p) { return p && p.id === item.id; });
    // armarDia_ quita del relevo las piezas cerradas de días previos.
    // En ese caso cotejar el Libro con la tarjeta que se decidió.
    if (!piece) {
      if (!Array.isArray(entry.laminas) || entry.laminas.length !== item.laminas.length) return false;
      piece = item.isEje ? {tipo:'eje', opciones:item.laminas} : {laminas:item.laminas};
    }
    var count = item.isEje ? proposalCandidates(piece).length : (piece.laminas || []).length;
    var marks = extractMarks(entry);
    if (count !== item.laminas.length || marks.length !== count || !isProposalDone(piece, entry)) return false;
    return action === 'decidir' || action === 'decidir|' + read.fecha + '|' + marks.join(',');
  }
  function reconcileItem(item) {
    if (!item || state.pending || !authState.token || !authState.profileReady || !authState.canOpenMarketing) return;
    var key = item.id, action = blocked(key), link = awaitingLink(item);
    var job = state.pending = { key:key, sent:true, checking:item.kind === 'approve' };
    var epoch = state.fetchEpoch;
    function current() { return job === state.pending && epoch === state.fetchEpoch; }
    safeReRender();
    showToast('Comprobando en Sala sin repetir el envío…', false);
    return fetchSalaResource(item.kind === 'approve' ? 'dia' : 'expedientes', true).then(function (read) {
      if (!current()) return;
      if (item.kind === 'approve') {
        if (!checkDecision(read, item, action)) throw new Error('sin_decision');
        var pending = extractPendingProposals(read, state.mediaMap);
        lecturaDia(read);
        if (!sala.dia.titulos[key]) sala.dia.titulos[key] = textoSala(item.titulo || key);
        estadoDeFuente('dia', true);
        state.usingBackup = false;
        state.porAprobar = pending;
      } else {
        if (link) {
          if (!publicationConfirmed(read, item)) throw new Error('sin_recibo');
        } else {
          var plan = read.expedientes && read.expedientes[PLAN_LLAVE];
          if (!plan || !plan.cuando || action !== 'expediente|' + plan.cuando) throw new Error('sin_plan');
        }
        var parsed = extractReadyQueue(read, {}, state.mediaMap);
        state.salidaPlan = parsed.plan;
        state.colaListas = parsed.items;
        state.enCambioCount = parsed.enCambioCount;
        syncResumenCountLS(parsed.items.length);
      }
      hold(key, false);
      state.pending = null;
      selectDefaultItem();
      writeSessionCache(authState.token);
      safeReRender();
      showToast(link ? 'En PUBLICADAS · destinos por verificar' : 'Resultado comprobado en Sala', false);
    }).catch(function () {
      if (!current()) return;
      state.pending = null;
      safeReRender();
      showToast(link ? 'Enlace por conciliar. Falta el recibo de PUBLICADAS.' : 'Falta confirmar. El envío sigue reservado.', false);
    });
  }
  function undoLast() {
    var job = state.pending;
    if (!job || job.sent) return;
    clearTimeout(job.timer);
    state.pending = null;
    render();
    showToast('Cancelado antes de enviar', false);
  }
  function commit(key, payload, apply, message, immediate) {
    if (state.pending) return showToast('Espera el acuse de Sala', !state.pending.sent);
    var source = payload.accion === 'decidir' ? 'dia' : 'expedientes';
    var planBefore = payload.accion === 'expediente' ? JSON.stringify(planLimpio(state.salidaPlan)) : null;
    if (!/^(admin|editor|editor2)$/i.test(authState.role))return showToast('Tu cuenta es de solo lectura en Sala',false);
    if (root.navigator && root.navigator.onLine===false)return showToast('Sin conexión. Conserva tu cambio y actualiza al volver.',false);
    if (!authState.token || !authState.profileReady || !authState.canOpenMarketing ||
        (source === 'dia' ? state.loadingDia || state.usingBackup : state.loadingExp || state.expStatus !== 'ok') ||
        staleSource(source)) {
      return showToast('Actualiza la fuente en Sala antes de guardar', false);
    }
    var active = getActiveItem();
    if (active && key === active.id && awaitingLink(active)) return showToast('Enlace por conciliar. Falta el recibo de PUBLICADAS.', false);
    if (blocked(key)) return showToast('Falta confirmar. Comprueba el libro en Sala antes de continuar.', false);
    var job = state.pending = { key:key, sent:false };
    var epoch = state.fetchEpoch;
    function current() { return job === state.pending && epoch === state.fetchEpoch; }
    function checkPlanAndSend() {
      if (!current()) return;
      if (!planBefore) return send();
      job.sent = true;
      showToast('Comprobando el libro en Sala…', false);
      fetchSalaResource('expedientes').then(function (read) {
        if (!current()) return;
        if (!read.expedientes || planBefore !== JSON.stringify(planLimpio(read.expedientes[PLAN_LLAVE]))) {
          throw new Error('plan_cambio');
        }
        send();
      }).catch(function () {
        if (!current()) return;
        state.pending = null;
        showToast('No se pudo verificar la misma versión del libro. Actualiza Sala. No se envió.', false);
      });
    }
    function send() {
      if (!current()) return;
      job.sent = true;
      if (previousDay(payload)) {
        state.pending = null;
        return showToast('Cambió el día en Hermosillo. Actualiza la Mesa. No se envió.', false);
      }
      var action = planBefore ? 'expediente|' + payload.expediente.cuando : payload.accion;
      if (payload.accion === 'decidir') action = decisionHold(payload, key);
      if (!hold(key, action)) {
        state.pending = null;
        return showToast('No se pudo reservar la acción. No se envió.', false);
      }
      showToast('Guardando en Sala…', false);
      postSalaGas(payload).then(function (res) {
        if (res && res.error === 'dia_cambiado' && !res.ok) {
          if (!current()) return;
          state.pending = null;
          hold(key, false);
          return showToast('Cambió el día en Hermosillo. Actualiza la Mesa. No se envió.', false);
        }
        if (res && res.ok !== true && !res.incierto && res.error && (isReadOnlyError(res.error) || isKeyRejection(res.error) || res.error === 'rechazo')) {
          hold(key, false);
          if (!current()) return;
          state.pending = null;
          return showToast(isReadOnlyError(res.error) ? 'Tu cuenta es de solo lectura en Sala' : 'Sala rechazó la solicitud', false);
        }
        if (!validReceipt(res, payload)) {
          throw new Error('sin_acuse');
        }
        if (!current()) return;
        if (payload.accion === 'produccion') {
          var queued = state.colaListas.find(function (item) { return item.id === key; });
          return fetchSalaResource('expedientes').then(function (read) {
            if (!queued || !publicationConfirmed(read, queued)) throw new Error('sin_recibo');
          });
        }
        if (payload.accion === 'expediente') {
          return fetchSalaResource('expedientes').then(function (read) {
            var stored = read.expedientes && read.expedientes[PLAN_LLAVE];
            if (!stored || stored.cuando !== payload.expediente.cuando ||
                JSON.stringify(vistoLimpio(stored.visto)) !== JSON.stringify(payload.expediente.visto)) {
              throw new Error('plan_no_confirmado');
            }
          });
        }
      }).then(function () {
        if (!current()) return;
        apply();
        hold(key, false);
        state.pending = null;
        writeSessionCache(authState.token);
        safeReRender();
        showToast(message, false);
      }).catch(function () {
        if (!current()) return;
        state.pending = null;
        if (payload.accion === 'decidir' && action !== 'decidir' && active &&
            active.id === key && active.kind === 'approve' && blocked(key) === action) {
          return reconcileItem(active);
        }
        var link = payload.accion === 'produccion';
        if (link && state.inlinePublishName === payload.pieza) state.inlinePublishName = null;
        safeReRender();
        showToast(link ? 'Enlace por conciliar. Falta el recibo de PUBLICADAS.' : 'Falta confirmar en Sala. No se repitió el envío.', false);
      });
    }
    if (immediate) checkPlanAndSend();
    else {
      job.timer = setTimeout(checkPlanAndSend, 1500);
      showToast('Aún puedes cancelar el envío', true);
    }
  }

  function requiereToma(item) {
    return !item.isEje && (item.tipo === 'laminas' || item.tipo === 'lamina');
  }

  function decide(id, mark, note) {
    var p = state.porAprobar.find(function (x) { return x.id === id; });
    if (!p || id !== state.activeId) return;
    if (mark === 'si' && requiereToma(p)) {
      if (state.pending) return showToast('Espera el acuse de Sala', !state.pending.sent);
      if (!state.mounted || !authState.token || !authState.profileReady || !authState.canOpenMarketing ||
          !/^(admin|editor|editor2)$/i.test(authState.role) || typeof authState.onOpenClassic !== 'function') {
        return showToast('Abre la Sala completa para elegir las tomas. No se guardó ningún voto.', false);
      }
      return authState.onOpenClassic('sala');
    }
    if (state.slideIdx < 0 || state.slideIdx >= p.laminas.length) return showToast('Vuelve a elegir la lámina', false);
    var payload = buildDecisionPayload({
      token: authState.token, fecha: state.fechaSala, role: authState.role, pieceId: p.id,
      laminaCount: p.laminas.length, isEje: p.isEje, selectedIdx: state.slideIdx,
      mark: mark, note: note || ''
    });
    commit(id, payload, function () {
      sala.confirmaciones.unshift({pieza:p.titulo,marca:mark==='si'?'Aprobada':mark==='no'?'No va':'Cambio solicitado',hora:horario(new Date().toISOString())+' HMO · acuse recibido'});
      sala.recibidos.add(id);
      state.porAprobar = state.porAprobar.filter(function (x) { return x.id !== id; });
      if (state.inlineCambioId === id) state.inlineCambioId = null;
      if (state.activeId === id) { state.activeId = null; selectDefaultItem(); }
    }, mark === 'pendiente' ? 'Nota recibida en Sala' : 'Decisión guardada en Sala');
  }
  function approvePiece(id) { decide(id, 'si'); }
  function discardPiece(id) { decide(id, 'no'); }
  function sendChangeNote(id, note) { decide(id, 'pendiente', String(note || '').trim() || 'Ajustar detalle'); }

  function markQueuePiece(nombre, mark) {
    var item = state.colaListas.find(function (x) { return x.nombre === nombre; });
    if (!item || item.id !== state.activeId) return;
    var nextMark = mark === item.libroMarca ? '' : mark;
    var payload = buildPlanPayload({
      token:authState.token, role:authState.role, plan:state.salidaPlan,
      pieza:item.nombre, sello:item.sello, mark:nextMark
    });
    commit(item.id, payload, function () {
      state.salidaPlan = payload.expediente;
      if (nextMark === 'no') {
        state.colaListas = state.colaListas.filter(function (x) { return x.nombre !== nombre; });
        if (state.activeId === item.id) { state.activeId = null; selectDefaultItem(); }
        syncResumenCountLS(state.colaListas.length);
      } else item.libroMarca = nextMark;
    }, 'Marca comprobada en Sala');
  }

  function publishQueuePiece(nombre, finalCopy, postUrl) {
    var item = state.colaListas.find(function (x) { return x.nombre === nombre; });
    if (!item || item.id !== state.activeId) return;
    if (!postUrl) return showToast('Falta el enlace de la publicación', false);
    try {
      var parsedUrl = new URL(postUrl);
      if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname || parsedUrl.username || parsedUrl.password) throw new Error('url');
    } catch (_e) { return showToast('Revisa la liga de la publicación', false); }
    var payload = buildPublishPayload({
      token: authState.token, fecha: todayIso(), pieza: item.nombre, finalCopy: finalCopy,
      originalCopy: item.copy_texto, postUrl: postUrl, role: authState.role
    });
    commit(item.id, payload, function () {
      state.colaListas = state.colaListas.filter(function (x) { return x.nombre !== nombre; });
      if (state.inlinePublishName === nombre) state.inlinePublishName = null;
      if (state.activeId === item.id) { state.activeId = null; selectDefaultItem(); }
      if (state.expStatus === 'ok') syncResumenCountLS(state.colaListas.length);
    }, 'En PUBLICADAS · destinos por verificar', true);
  }

  function copyClip(text, btn, okLabel) {
    function done(ok) {
      if (btn) {
        var prev = btn.innerHTML;
        btn.innerHTML = ok ? ('<i class="ti ti-check"></i> ' + esc(okLabel || 'Copiado')) : 'Copiar manual';
        setTimeout(function () { btn.innerHTML = prev; }, 1600);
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
  function renderKpiStrip() {
    var loadingExp = state.loadingExp;
    var hasQueue = state.colaListas.length > 0 || state.expStatus === 'ok';
    var listasVal = staleSource('expedientes') && !state.colaListas.length ? '—' : hasQueue
      ? String(state.colaListas.length)
      : (state.resumenCount != null ? String(state.resumenCount) : '—');
    var ritmo = state.salidaPlan.por_semana || 3;
    var semanas = hasQueue && state.colaListas.length > 0 ? Math.ceil(state.colaListas.length / ritmo) : 0;
    var listasSub = staleSource('expedientes') || state.expStatus === 'error' && hasQueue ? 'Último corte sin verificar' : state.expStatus === 'error' && !hasQueue
      ? 'Sala sin respuesta'
      : (loadingExp && !hasQueue
        ? 'Consultando Sala…'
        : (semanas ? ('~' + semanas + (semanas === 1 ? ' semana' : ' semanas') + ' · ' + ritmo + '/sem') : 'Cola al día'));

    var sinRevisarListas = state.colaListas.filter(function (x) { return !x.libroMarca; }).length;
    var porDecidirVal = (state.porAprobar.length + (hasQueue ? sinRevisarListas : 0));
    var porDecidirTxt = !staleSource('dia') && !staleSource('expedientes') && !state.loadingDia && !state.usingBackup && state.expStatus === 'ok' ? String(porDecidirVal) : '—';
    var borTxt = state.usingBackup || staleSource('dia') ? 'Borradores sin confirmar' : state.porAprobar.length === 1 ? '1 borrador' : (state.porAprobar.length + ' borradores');
    var porDecidirSub = borTxt + ' · ' + (hasQueue ? (sinRevisarListas + ' de salida') : 'consultando salida');

    var m = state.marketingSummary;
    var leadsTxt = m && m.leads != null ? String(m.leads) : '—';
    var leadsSub = (m && m.period ? m.period : 'CRM + Meta') + (staleSource('marketing') ? ' · sin actualizar' : '');
    var autoPppKpi = formatAutoPppKpi(m);
    if (staleSource(autoPppKpi.autoActive ? 'auto_ppp' : 'marketing')) autoPppKpi.sub += ' · sin actualizar';

    return '<div class="ep-kpi-strip" aria-label="Resumen del embudo">' +
      '<div class="ep-kpi">' +
        '<span>Listas para lanzar</span>' +
        '<strong class="ep-tnum">' + esc(listasVal) + '</strong>' +
        '<small>' + esc(listasSub) + '</small>' +
      '</div>' +
      '<div class="ep-kpi">' +
        '<span>Por decidir</span>' +
        '<strong class="ep-tnum">' + esc(porDecidirTxt) + '</strong>' +
        '<small>' + esc(porDecidirSub) + '</small>' +
      '</div>' +
      '<div class="ep-kpi">' +
        '<span>Leads del periodo</span>' +
        '<strong class="ep-tnum">' + esc(leadsTxt) + '</strong>' +
        '<small>' + esc(leadsSub) + '</small>' +
      '</div>' +
      '<div class="ep-kpi">' +
        '<span>Citas y cierres PPP</span>' +
        '<strong class="ep-tnum">' + esc(autoPppKpi.value) + '</strong>' +
        '<small>' + esc(autoPppKpi.sub) + '</small>' +
      '</div>' +
    '</div>';
  }

  function renderSlideViewer(item) {
    var slides = item.laminas || [];
    if (state.slideIdx >= slides.length) state.slideIdx = 0;
    var sl = slides[state.slideIdx] || slides[0];
    var multi = slides.length > 1;

    if (item.kind === 'approve' && item.isEje && item.videoUrl) {
      return '<div class="ep-stage ep-stage-video">' +
        '<div class="ep-video-box">' +
          '<i class="ti ti-video"></i>' +
          '<h4>Video listo para revisar</h4>' +
          (item.porque ? '<p>' + esc(item.porque) + '</p>' : '<p>Revisa imagen, labios, voz y ritmo antes de aprobar.</p>') +
          '<a class="ep-btn ep-btn-ink" href="' + esc(item.videoUrl) + '" target="_blank" rel="noopener"><i class="ti ti-player-play"></i> Ver video en Drive ↗</a>' +
        '</div>' +
      '</div>';
    }

    return '<div class="ep-stage">' +
      '<div class="ep-stage-media" data-ep-zoom="' + esc(sl.visual) + '" title="Clic para ampliar">' +
        '<img src="' + esc(sl.visual) + '" alt="' + esc(sl.titular || item.titulo) + '" data-ep-fallback="1">' +
      '</div>' +
      (multi
        ? '<button class="ep-slide-btn prev" type="button" data-ep-delta="-1" ' + (state.slideIdx === 0 ? 'disabled' : '') + ' aria-label="Lámina anterior"><i class="ti ti-chevron-left"></i></button>' +
          '<button class="ep-slide-btn next" type="button" data-ep-delta="1" ' + (state.slideIdx === slides.length - 1 ? 'disabled' : '') + ' aria-label="Lámina siguiente"><i class="ti ti-chevron-right"></i></button>'
        : '') +
      '<button class="ep-zoom-trigger" type="button" data-ep-zoom="' + esc(sl.visual) + '" aria-label="Ampliar imagen"><i class="ti ti-arrows-maximize"></i></button>' +
      '<span class="ep-slide-badge ep-tnum">Lám. ' + (state.slideIdx + 1) + ' / ' + slides.length + '</span>' +
    '</div>' +
    (multi
      ? '<div class="ep-dots-bar" role="tablist" aria-label="Láminas de la pieza">' + slides.map(function (_, i) {
          return '<button type="button" class="ep-dot ' + (i === state.slideIdx ? 'active' : '') + '" data-ep-slide="' + i + '" aria-label="Ir a lámina ' + (i + 1) + '"></button>';
        }).join('') + '</div>'
      : '');
  }

  function renderFocusCard(item) {
    var list = getVisibleList();
    var pos = list.findIndex(function (x) { return x.id === item.id; });
    var hasPrevItem = pos > 0;
    var hasNextItem = pos >= 0 && pos < list.length - 1;
    var sl = (item.laminas && item.laminas[state.slideIdx]) || (item.laminas && item.laminas[0]) || {};

    if (item.kind === 'approve') {
      var cambioOpen = state.inlineCambioId === item.id;
      return '<article class="ep-focus-card" data-piece-id="' + esc(item.id) + '">' +
        '<div class="ep-focus-head">' +
          '<div class="ep-focus-badges">' +
            '<span class="ep-badge gold">Por aprobar · Borrador</span>' +
            '<span class="ep-meta-txt">' + esc(item.formato) + '</span>' +
          '</div>' +
          '<div class="ep-piece-pager">' +
            '<button class="ep-icon-btn" type="button" data-ep-step-piece="-1" ' + (hasPrevItem ? '' : 'disabled') + ' aria-label="Pieza anterior"><i class="ti ti-chevron-left"></i></button>' +
            '<span class="ep-tnum">' + (pos >= 0 ? (pos + 1) + ' / ' + list.length : '') + '</span>' +
            '<button class="ep-icon-btn" type="button" data-ep-step-piece="1" ' + (hasNextItem ? '' : 'disabled') + ' aria-label="Siguiente pieza"><i class="ti ti-chevron-right"></i></button>' +
          '</div>' +
        '</div>' +
        renderSlideViewer(item) +
        '<div class="ep-focus-body">' +
          '<p class="ep-item-eyebrow">' + esc(item.angulo) + '</p>' +
          '<h3 class="ep-item-title">' + esc(item.titulo) + '</h3>' +
          (requiereToma(item) ? '<p class="ep-item-sub">Elige una toma por lámina en la Sala completa. Abrirla no guarda ningún voto.</p>' : '') +
          (sl.subtexto ? '<p class="ep-item-sub">' + esc(sl.subtexto) + '</p>' : '') +
          (item.notas && item.notas.length
            ? '<div class="ep-advice-box"><i class="ti ti-bulb"></i><div><strong>Nota del Consejo</strong><ul>' +
                item.notas.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
              '</ul></div></div>'
            : '') +
          '<div class="ep-actions-row">' +
            '<button class="ep-btn ep-btn-success" type="button" data-ep-approve="' + esc(item.id) + '">' +
              (requiereToma(item) ? '<i class="ti ti-photo"></i> Elegir en Sala' : '<i class="ti ti-check"></i> Aprobar') + '</button>' +
            '<button class="ep-btn ep-btn-outline" type="button" data-ep-toggle-cambio="' + esc(item.id) + '"><i class="ti ti-pencil"></i> Pedir cambio</button>' +
            '<button class="ep-btn ep-btn-danger-ghost" type="button" data-ep-discard="' + esc(item.id) + '"><i class="ti ti-x"></i> No va</button>' +
          '</div>' +
          (cambioOpen
            ? '<div class="ep-inline-box">' +
                '<label for="epCambioNote">¿Qué ajuste necesita esta pieza?</label>' +
                '<textarea id="epCambioNote" class="ep-textarea" rows="2" placeholder="Ej. Cambia la lámina 2 por un ejemplo numérico…"></textarea>' +
                '<div class="ep-inline-actions">' +
                  '<button class="ep-btn ep-btn-ink ep-btn-sm" type="button" data-ep-send-cambio="' + esc(item.id) + '">Enviar cambio a Sala</button>' +
                  '<button class="ep-btn ep-btn-ghost ep-btn-sm" type="button" id="epCancelCambio">Cancelar</button>' +
                '</div>' +
              '</div>'
            : '') +
        '</div>' +
      '</article>';
    }

    // Item de El Montón (Lista para lanzar)
    var qPos = state.colaListas.findIndex(function (x) { return x.nombre === item.nombre; });
    var copyVal = Object.prototype.hasOwnProperty.call(state.draftCopies, item.nombre)
      ? state.draftCopies[item.nombre]
      : item.copy_texto;
    var pubOpen = state.inlinePublishName === item.nombre;

    return '<article class="ep-focus-card" data-queue-name="' + esc(item.nombre) + '">' +
      '<div class="ep-focus-head">' +
        '<div class="ep-focus-badges">' +
          '<span class="ep-badge ok">Lista para lanzar · #' + (qPos + 1) + ' de ' + state.colaListas.length + '</span>' +
          (item.libroMarca === 'va' ? '<span class="ep-badge gold"><i class="ti ti-check"></i> Va</span>' : '') +
          '<span class="ep-meta-txt">' + esc(item.formato) + '</span>' +
        '</div>' +
        '<div class="ep-piece-pager">' +
          '<button class="ep-icon-btn" type="button" data-ep-step-piece="-1" ' + (hasPrevItem ? '' : 'disabled') + ' aria-label="Pieza anterior"><i class="ti ti-chevron-left"></i></button>' +
          '<span class="ep-tnum">' + (pos >= 0 ? (pos + 1) + ' / ' + list.length : '') + '</span>' +
          '<button class="ep-icon-btn" type="button" data-ep-step-piece="1" ' + (hasNextItem ? '' : 'disabled') + ' aria-label="Siguiente pieza"><i class="ti ti-chevron-right"></i></button>' +
        '</div>' +
      '</div>' +
      renderSlideViewer(item) +
      '<div class="ep-focus-body">' +
        '<p class="ep-item-eyebrow">Lista en Sala de Edición' + (item.nota_formato ? (' · ' + esc(item.nota_formato)) : '') + '</p>' +
        '<h3 class="ep-item-title">' + esc(item.titulo) + '</h3>' +
        (sl.dice ? '<p class="ep-item-sub"><strong>Texto en lámina:</strong> ' + esc(sl.dice) + '</p>' : '') +
        (item.copy_revision && item.copy_revision.length
          ? '<div class="ep-advice-box"><i class="ti ti-bulb"></i><div><strong>Revisión del texto</strong><ul>' +
              item.copy_revision.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') +
            '</ul></div></div>'
          : '') +
        '<div class="ep-copy-field">' +
          '<label for="epCopyText">Texto de la publicación (puedes ajustarlo antes de copiar)</label>' +
          '<textarea id="epCopyText" class="ep-textarea" rows="4" data-ep-copy-owner="' + esc(item.nombre) + '">' + esc(copyVal) + '</textarea>' +
          '<div class="ep-copy-bar">' +
            '<button class="ep-btn ep-btn-outline ep-btn-sm" type="button" id="epCopyIg"><i class="ti ti-brand-instagram"></i> Copiar IG</button>' +
            '<button class="ep-btn ep-btn-outline ep-btn-sm" type="button" id="epCopyFb"><i class="ti ti-brand-facebook"></i> Copiar FB</button>' +
            '<button class="ep-btn ep-btn-outline ep-btn-sm" type="button" id="epCopyUtm"><i class="ti ti-link"></i> Liga primer comentario</button>' +
            (item.drive_url ? '<a class="ep-btn ep-btn-outline ep-btn-sm" href="' + esc(item.drive_url) + '" target="_blank" rel="noopener"><i class="ti ti-brand-google-drive"></i> Drive ↗</a>' : '') +
            (item.doc_url ? '<a class="ep-btn ep-btn-ghost ep-btn-sm" href="' + esc(item.doc_url) + '" target="_blank" rel="noopener">Doc copy ↗</a>' : '') +
          '</div>' +
        '</div>' +
        '<div class="ep-actions-row">' +
          '<button class="ep-btn ep-btn-success" type="button" data-ep-toggle-publish="' + esc(item.nombre) + '"><i class="ti ti-send"></i> Ya la publiqué</button>' +
          '<button class="ep-btn ep-btn-outline ' + (item.libroMarca === 'va' ? 'active-va' : '') + '" type="button" data-ep-book="' + esc(item.nombre) + ':va"><i class="ti ti-check"></i> ' + (item.libroMarca === 'va' ? 'Confirmada (Va)' : 'Va') + '</button>' +
          '<button class="ep-btn ep-btn-danger-ghost" type="button" data-ep-book="' + esc(item.nombre) + ':no"><i class="ti ti-x"></i> No va</button>' +
        '</div>' +
        (pubOpen
          ? '<div class="ep-inline-box">' +
              '<label for="epPostUrl">Liga del post ya publicado</label>' +
              '<input id="epPostUrl" class="ep-input" type="url" placeholder="https://www.instagram.com/p/...">'+
              '<div class="ep-inline-actions">' +
                '<button class="ep-btn ep-btn-success ep-btn-sm" type="button" data-ep-confirm-publish="' + esc(item.nombre) + '"><i class="ti ti-check"></i> Registrar enlace</button>' +
                '<button class="ep-btn ep-btn-ghost ep-btn-sm" type="button" id="epCancelPublish">Cancelar</button>' +
              '</div>' +
            '</div>'
          : '') +
      '</div>' +
    '</article>';
  }

  function renderGridCol() {
    var list = getVisibleList();
    if (!list.length) return '';
    return '<div class="ep-grid-cards">' +
      list.map(function (item, idx) {
        var isApprove = item.kind === 'approve';
        var cov = (item.laminas && item.laminas[0] && item.laminas[0].visual) || item.visual || '';
        return '<article class="ep-grid-tile ' + (item.id === state.activeId ? 'selected' : '') + '">' +
          '<button class="ep-grid-thumb" type="button" data-ep-focus="' + esc(item.id) + '">' +
            '<img src="' + esc(cov) + '" alt="' + esc(item.titulo) + '" loading="lazy" data-ep-fallback="1">' +
            '<span class="ep-grid-pill ' + (isApprove ? 'gold' : 'ok') + '">' + (isApprove ? 'Por aprobar' : ('#' + (idx + 1))) + '</span>' +
          '</button>' +
          '<div class="ep-grid-foot">' +
            '<small>' + esc(item.formato) + '</small>' +
            '<strong>' + esc(item.titulo) + '</strong>' +
            '<div class="ep-grid-btns">' +
              (isApprove
                ? '<button class="ep-btn ep-btn-success ep-btn-sm" type="button" data-ep-focus="' + esc(item.id) + '">Ver y decidir</button>'
                : '<button class="ep-btn ep-btn-success ep-btn-sm" type="button" data-ep-focus="' + esc(item.id) + '">Publicar</button>') +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('') +
    '</div>';
  }

  function renderSideCol() {
    var hasBoth = state.porAprobar.length > 0 && state.colaListas.length > 0;
    var list = getVisibleList();
    var limitMobile = state.showAllQueueMobile ? list.length : 8;
    var winners = readTopWinners(state.embudoJson);

    var queueHtml = '';
    if (state.expStatus === 'error' && !state.colaListas.length && !state.porAprobar.length) {
      queueHtml = '<p class="ep-side-empty">No se pudo leer tu montón de la Sala.</p>';
    } else if (!list.length && (state.loadingExp || state.loadingDia)) {
      queueHtml = '<p class="ep-side-empty"><i class="ti ti-loader-2 spin"></i> Leyendo piezas de la Sala…</p>';
    } else if (!list.length) {
      queueHtml = '<p class="ep-side-empty">' + (state.usingBackup ? 'Falta actualizar la Mesa.' : 'No hay piezas pendientes en tu cola ahora.') + '</p>';
    } else {
      queueHtml = '<div class="ep-queue-list">' +
        list.map(function (item, idx) {
          var isSelected = item.id === state.activeId;
          var cov = (item.laminas && item.laminas[0] && item.laminas[0].visual) || item.visual || '';
          var badge = item.kind === 'approve'
            ? '<span class="ep-row-tag gold">Por aprobar</span>'
            : (item.libroMarca === 'va' ? '<span class="ep-row-tag ok">✓ Va</span>' : '');
          var hiddenMob = idx >= limitMobile ? ' ep-mob-extra' : '';
          return '<button class="ep-queue-row' + (isSelected ? ' active' : '') + hiddenMob + '" type="button" data-ep-focus="' + esc(item.id) + '">' +
            '<span class="ep-queue-thumb"><img src="' + esc(cov) + '" alt=""' + (idx >= 8 ? ' loading="lazy"' : '') + ' data-ep-fallback="1"></span>' +
            '<span class="ep-queue-meta">' +
              '<strong>' + (item.kind === 'queue' ? ('#' + (idx + 1) + ' · ') : '') + esc(item.titulo) + '</strong>' +
              '<small>' + esc(item.formato) + '</small>' +
            '</span>' +
            badge +
          '</button>';
        }).join('') +
      '</div>' +
      (list.length > 8
        ? '<button class="ep-btn ep-btn-ghost ep-btn-sm ep-mob-more" type="button" id="epToggleMobQueue">' +
            (state.showAllQueueMobile ? 'Mostrar menos' : ('Ver las ' + list.length + ' piezas')) +
          '</button>'
        : '');
    }

    var winnersHtml = winners.length
      ? '<div class="ep-winners-list">' +
          winners.map(function (w) {
            var meta = [w.formato, w.alcance != null ? (w.alcance + ' alcance') : '', w.er != null ? (w.er + '% ER') : ''].filter(Boolean).join(' · ');
            var tagOpen = w.permalink ? '<a class="ep-winner-row" href="' + esc(w.permalink) + '" target="_blank" rel="noopener">' : '<div class="ep-winner-row">';
            var tagClose = w.permalink ? '<i class="ti ti-arrow-up-right ep-winner-ext"></i></a>' : '</div>';
            return tagOpen +
              (w.cover
                ? '<span class="ep-winner-thumb"><img src="' + esc(w.cover) + '" alt="" loading="lazy"></span>'
                : '<span class="ep-winner-ico"><i class="ti ti-trophy"></i></span>') +
              '<span class="ep-winner-meta"><strong>' + esc(w.titulo) + '</strong><small>' + esc(meta) + '</small></span>' +
            tagClose;
          }).join('') +
        '</div>'
      : '<p class="ep-side-empty">Consultando publicaciones destacadas…</p>';

    return '<aside class="ep-side-col" aria-label="Cola y desempeño">' +
      '<section class="ep-side-card">' +
        '<header class="ep-side-head">' +
          '<div><h3>En tu mesa</h3><small>' + (state.enCambioCount ? (state.enCambioCount + ' en ajuste aparte') : 'Orden de salida') + '</small></div>' +
          (hasBoth
            ? '<div class="ep-filter-pills">' +
                '<button type="button" class="' + (state.activeKind !== 'queue' ? 'on' : '') + '" data-ep-filter="approve">Por aprobar (' + state.porAprobar.length + ')</button>' +
                '<button type="button" class="' + (state.activeKind === 'queue' ? 'on' : '') + '" data-ep-filter="queue">Listas (' + state.colaListas.length + ')</button>' +
              '</div>'
            : '<span class="ep-tnum ep-side-count">' + esc(String(list.length)) + '</span>') +
        '</header>' +
        queueHtml +
      '</section>' +

      '<section class="ep-side-card">' +
        '<header class="ep-side-head">' +
          '<div><h3>Lo que mejor respondió</h3><small>Histórico real Yo Desarrollo</small></div>' +
          '<button class="section-link ep-btn-link" type="button" id="epOpenMetricsBtn">Métricas <i class="ti ti-arrow-up-right"></i></button>' +
        '</header>' +
        winnersHtml +
      '</section>' +
    '</aside>';
  }

  function render() {
    if (!hostEl) return;

    if (!authState.profileReady) {
      hostEl.innerHTML =
        '<div class="ep-shell"><div class="ep-gate-card">' +
          '<i class="ti ti-loader-2 spin"></i>' +
          '<h3>Validando tu acceso…</h3>' +
          '<p>Confirmando tu sesión con Portero antes de consultar el Embudo comercial.</p>' +
        '</div></div>';
      return;
    }

    if (!authState.canOpenMarketing || !authState.token) {
      hostEl.innerHTML =
        '<div class="ep-shell"><div class="ep-gate-card">' +
          '<i class="ti ti-shield-lock"></i>' +
          '<h3>Sin permiso</h3>' +
          '<p>Embudo comercial no está incluido en los permisos de esta cuenta.</p>' +
        '</div></div>';
      return;
    }

    var isLoading = state.loadingDia || state.loadingExp;
    var activeItem = getActiveItem();
    var hasItems = getAllItems().length > 0;

    var statusPill = '';
    if (isLoading) {
      statusPill = '<span class="ep-status-pill loading"><i class="ti ti-loader-2 spin"></i> Actualizando Sala…</span>';
    } else if (state.expStatus === 'error') {
      statusPill = '<button class="ep-status-pill warn" type="button" id="epRetryBtn"><i class="ti ti-cloud-off"></i> Sala sin respuesta · Reintentar</button>';
    } else if (state.usingBackup || staleSource('dia') || staleSource('expedientes')) {
      statusPill = '<button class="ep-status-pill warn" type="button" id="epRetryBtn"><i class="ti ti-history"></i> Respaldo · Reintentar Sala</button>';
    } else {
      statusPill = '<span class="ep-status-pill ok"><i class="ti ti-circle-check"></i> Mesa conectada</span>';
    }

    var mainColHtml = '';
    if (sala.tab!==0) mainColHtml='';
    else if (!hasItems && state.expStatus === 'error') {
      mainColHtml =
        '<div class="ep-empty-card">' +
          '<i class="ti ti-cloud-off"></i>' +
          '<h3>La Sala no contestó a tiempo</h3>' +
          '<p>Cuando Apps Script tarda en despertar no inventamos un cero ni borramos tu cola. Reintenta aquí o abre la Sala completa abajo.</p>' +
          '<div class="ep-inline-actions">' +
            '<button class="ep-btn ep-btn-ink" type="button" id="epEmptyRetryBtn"><i class="ti ti-refresh"></i> Reintentar ahora</button>' +
            '<button class="ep-btn ep-btn-outline" type="button" id="epEmptySalaBtn">Abrir Sala completa ↗</button>' +
          '</div>' +
        '</div>';
    } else if (!hasItems && isLoading) {
      mainColHtml =
        '<div class="ep-empty-card">' +
          '<i class="ti ti-loader-2 spin"></i>' +
          '<h3>Cargando tus publicaciones…</h3>' +
          '<p>Consultando Sala de Edición, catálogo de imágenes y métricas reales.</p>' +
        '</div>';
    } else if (!activeItem && (state.usingBackup || staleSource('dia') || staleSource('expedientes'))) {
      mainColHtml = '<p class="ep-side-empty">Falta comprobar los pendientes en Sala.</p>';
    } else if (!activeItem) {
      mainColHtml =
        '<div class="ep-empty-card">' +
          '<i class="ti ti-check"></i>' +
          '<h3>Todo al día</h3>' +
          '<p>No hay borradores pendientes ni piezas por lanzar en este momento.</p>' +
        '</div>';
    } else if (state.viewMode === 'grid') {
      mainColHtml = renderGridCol();
    } else {
      mainColHtml = renderFocusCard(activeItem);
    }

    var fuera=sala.tab!==0;
    var seccion=fuera?[null,calendarioVista,informeSala,comoVa,libroVista][sala.tab]():'';
    var notas=sourceWarnings(state.sources,state.embudoJson,Date.now());
    hostEl.innerHTML =
      '<div class="ep-shell">' + tabsSala() +
        '<div class="ep-head">' +
          '<div>' +
            '<p class="eyebrow">Sala de Edición</p>' +
            '<h2>'+esc(SALA_VISTAS[sala.tab])+'</h2>' +
          '</div>' +
          '<div class="ep-head-controls">' +
            statusPill +
            '<div class="ep-mode-switch" role="group" aria-label="Vista de piezas"'+(fuera?' hidden':'')+'>' +
              '<button type="button" class="' + (state.viewMode === 'focus' ? 'on' : '') + '" id="epViewFocus">1 a la vez</button>' +
              '<button type="button" class="' + (state.viewMode === 'grid' ? 'on' : '') + '" id="epViewGrid">Cuadrícula</button>' +
            '</div>' +
            '<button class="icon-button" type="button" id="epRefreshBtn" title="Actualizar Sala y métricas" aria-label="Actualizar datos"' + (isLoading ? ' disabled' : '') + '><i class="ti ti-refresh' + (isLoading ? ' spin' : '') + '"></i></button>' +
          '</div>' +
        '</div>' +

        (notas ? '<p class="ep-sala-nota">'+esc(notas)+'</p>':'') +
        (fuera?seccion:
        (state.pending && state.pending.checking ?
          '<div role="status">Comprobando la decisión en Sala. No se repetirá el envío.</div>' : '') +
        (activeItem && (blocked(activeItem.id) || awaitingLink(activeItem)) && !state.pending ?
          '<div role="alert">' + (awaitingLink(activeItem) ? 'Enlace por conciliar. Falta el recibo de PUBLICADAS. ' : 'Sala aún no confirma la acción. Comprueba el registro sin volver a enviarla. ') +
          '<button class="ep-btn" id="epReconciled" type="button">Comprobar de nuevo en Sala</button></div>' : '') +

        '<div class="ep-workspace">' +
          '<div class="ep-main-col">' + mainColHtml + '</div>' +
          renderSideCol() +
        '</div>') +

        '<div class="ep-toast" id="epToast" hidden role="status" aria-live="polite">' +
          '<span id="epToastMsg">Listo</span>' +
          '<button class="ep-toast-undo" id="epToastUndo" type="button" hidden>Deshacer</button>' +
        '</div>' +

        '<div class="ep-zoom" id="epZoomOverlay" hidden role="dialog" aria-modal="true" aria-label="Lámina ampliada">' +
          '<div class="ep-zoom-box">' +
            '<button class="ep-zoom-close" id="epZoomClose" type="button" aria-label="Cerrar imagen"><i class="ti ti-x"></i></button>' +
            '<img id="epZoomImg" src="" alt="Lámina ampliada">' +
          '</div>' +
        '</div>' +
      '</div>';

    wireEvents();
  }

  function stepActivePiece(delta) {
    var list = getVisibleList();
    if (!list.length) return;
    var pos = list.findIndex(function (x) { return x.id === state.activeId; });
    var next = pos + delta;
    if (next < 0 || next >= list.length) return;
    state.activeId = list[next].id;
    state.slideIdx = 0;
    state.inlineCambioId = null;
    state.inlinePublishName = null;
    render();
  }

  function wireEvents() {
    if (!hostEl) return;
    if(q('epBusca')){
      q('epBusca').oninput=function(e){sala.buscar=e.target.value;sala.limite=20;q('epFilas').innerHTML=resultadosCola();};
      q('epFiltro').onchange=function(e){sala.filtro=e.target.value;sala.limite=20;q('epFilas').innerHTML=resultadosCola();};
    }
    hostEl.querySelectorAll('img[data-ep-fallback]').forEach(function (img) {
      img.addEventListener('error', function () {
        img.src = svgLamina({ l1: img.alt || 'Yo Desarrollo', l2: 'Vista previa no disponible' });
      }, { once: true });
    });

    if (q('epReconciled')) q('epReconciled').onclick = function () {
      var item = getActiveItem();
      reconcileItem(item);
    };
    if (q('epRefreshBtn')) q('epRefreshBtn').onclick = refrescarSala;
    if (q('epRetryBtn')) q('epRetryBtn').onclick = refrescarSala;
    if (q('epEmptyRetryBtn')) q('epEmptyRetryBtn').onclick = refrescarSala;
    if (q('epEmptySalaBtn')) q('epEmptySalaBtn').onclick = function () {
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic('sala');
    };
    if (q('epOpenMetricsBtn')) q('epOpenMetricsBtn').onclick = function () {
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic('metricas');
    };
    if (q('epViewFocus')) q('epViewFocus').onclick = function () { state.viewMode = 'focus'; render(); };
    if (q('epViewGrid')) q('epViewGrid').onclick = function () { state.viewMode = 'grid'; render(); };
    if (q('epToastUndo')) q('epToastUndo').onclick = undoLast;
    if(state.mounted && !/^(admin|editor|editor2)$/i.test(authState.role))hostEl.querySelectorAll('[data-ep-approve],[data-ep-toggle-cambio],[data-ep-discard],[data-ep-book],[data-ep-toggle-publish]').forEach(function(el){el.disabled=true;el.title='Solo lectura';});
    if (state.pending) showToast(state.pending.sent ? 'Guardando en Sala…' : 'Aún puedes cancelar el envío', !state.pending.sent);
    if (q('epToggleMobQueue')) q('epToggleMobQueue').onclick = function () {
      state.showAllQueueMobile = !state.showAllQueueMobile;
      render();
    };
    if (q('epZoomClose')) q('epZoomClose').onclick = function () { q('epZoomOverlay').hidden = true; };
    if (q('epZoomOverlay')) q('epZoomOverlay').onclick = function (e) {
      if (e.target === q('epZoomOverlay')) q('epZoomOverlay').hidden = true;
    };

    var copyTa = q('epCopyText');
    if (copyTa) {
      copyTa.addEventListener('input', function () {
        var owner = copyTa.getAttribute('data-ep-copy-owner');
        if (owner) state.draftCopies[owner] = copyTa.value;
      });
      copyTa.addEventListener('blur', function () {
        if (state.deferredRender && !hasPendingEdit()) {
          state.deferredRender = false;
          render();
        }
      });
    }

    if (q('epCopyIg')) q('epCopyIg').onclick = function (ev) {
      var item = getActiveItem();
      if (!item || item.kind !== 'queue') return;
      var txt = q('epCopyText') ? q('epCopyText').value.trim() : item.copy_texto;
      var tail = item.copy_ig.indexOf(item.copy_texto) === 0 ? item.copy_ig.slice(item.copy_texto.length) : '';
      copyClip(txt + tail, ev.currentTarget, 'Copiado IG');
    };
    if (q('epCopyFb')) q('epCopyFb').onclick = function (ev) {
      var item = getActiveItem();
      if (!item || item.kind !== 'queue') return;
      var txt = q('epCopyText') ? q('epCopyText').value.trim() : item.copy_texto;
      var tail = item.copy_fb.indexOf(item.copy_texto) === 0 ? item.copy_fb.slice(item.copy_texto.length) : '';
      copyClip(txt + tail, ev.currentTarget, 'Copiado FB');
    };
    if (q('epCopyUtm')) q('epCopyUtm').onclick = function (ev) {
      var item = getActiveItem();
      if (!item || item.kind !== 'queue') return;
      copyClip(item.copy_comentario, ev.currentTarget, 'Liga copiada');
    };

    if (q('epCancelCambio')) q('epCancelCambio').onclick = function () { state.inlineCambioId = null; render(); };
    if (q('epCancelPublish')) q('epCancelPublish').onclick = function () { state.inlinePublishName = null; render(); };
  }

  // Delegación global de clics dentro de #seccionEmbudo
  document.addEventListener('click', function (e) {
    if (!state.mounted || !hostEl || !hostEl.contains(e.target)) return;
    if(eventosSala(e))return;
    var t;

    if ((t = e.target.closest('[data-ep-filter]'))) {
      var k = t.getAttribute('data-ep-filter');
      state.inlineCambioId = state.inlinePublishName = null;
      state.activeKind = k === 'queue' ? 'queue' : 'approve';
      var list = getVisibleList();
      if (list[0]) {
        state.activeId = list[0].id;
        state.slideIdx = 0;
      }
      render();
      return;
    }

    if ((t = e.target.closest('[data-ep-focus]'))) {
      state.activeId = t.getAttribute('data-ep-focus');
      var focused = getActiveItem();
      if (focused) state.activeKind = focused.kind;
      state.slideIdx = 0;
      state.viewMode = 'focus';
      state.inlineCambioId = null;
      state.inlinePublishName = null;
      render();
      var focusCard = hostEl.querySelector('.ep-focus-card');
      if (focusCard && typeof focusCard.scrollIntoView === 'function' && window.innerWidth < 960) {
        focusCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    if ((t = e.target.closest('[data-ep-step-piece]'))) {
      stepActivePiece(Number(t.getAttribute('data-ep-step-piece')) || 0);
      return;
    }

    if ((t = e.target.closest('[data-ep-delta]'))) {
      var item = getActiveItem();
      if (!item || !item.laminas) return;
      state.slideIdx = Math.max(0, Math.min(item.laminas.length - 1, state.slideIdx + Number(t.getAttribute('data-ep-delta'))));
      render();
      return;
    }

    if ((t = e.target.closest('[data-ep-slide]'))) {
      state.slideIdx = Number(t.getAttribute('data-ep-slide')) || 0;
      render();
      return;
    }

    if ((t = e.target.closest('[data-ep-zoom]'))) {
      if (q('epZoomImg') && q('epZoomOverlay')) {
        q('epZoomImg').src = t.getAttribute('data-ep-zoom');
        q('epZoomOverlay').hidden = false;
      }
      return;
    }

    if ((t = e.target.closest('[data-ep-approve]'))) {
      approvePiece(t.getAttribute('data-ep-approve'));
      return;
    }

    if ((t = e.target.closest('[data-ep-discard]'))) {
      discardPiece(t.getAttribute('data-ep-discard'));
      return;
    }

    if ((t = e.target.closest('[data-ep-toggle-cambio]'))) {
      var cid = t.getAttribute('data-ep-toggle-cambio');
      state.inlineCambioId = state.inlineCambioId === cid ? null : cid;
      render();
      if (state.inlineCambioId && q('epCambioNote')) q('epCambioNote').focus();
      return;
    }

    if ((t = e.target.closest('[data-ep-send-cambio]'))) {
      var noteVal = q('epCambioNote') ? q('epCambioNote').value : '';
      sendChangeNote(t.getAttribute('data-ep-send-cambio'), noteVal);
      return;
    }

    if ((t = e.target.closest('[data-ep-toggle-publish]'))) {
      var pname = t.getAttribute('data-ep-toggle-publish');
      state.inlinePublishName = state.inlinePublishName === pname ? null : pname;
      render();
      if (state.inlinePublishName && q('epPostUrl')) q('epPostUrl').focus();
      return;
    }

    if ((t = e.target.closest('[data-ep-confirm-publish]'))) {
      var pubName = t.getAttribute('data-ep-confirm-publish');
      var postUrl = String((q('epPostUrl') && q('epPostUrl').value) || '').trim();
      if (postUrl && !HTTP_URL_RE.test(postUrl)) {
        showToast('La liga debe empezar con https://', false);
        return;
      }
      var finalCopy = q('epCopyText') ? q('epCopyText').value : (state.draftCopies[pubName] || '');
      publishQueuePiece(pubName, finalCopy, postUrl);
      return;
    }

    if ((t = e.target.closest('[data-ep-book]'))) {
      var spec = t.getAttribute('data-ep-book') || '';
      var sep = spec.lastIndexOf(':');
      if (sep > 0) {
        markQueuePiece(spec.slice(0, sep), spec.slice(sep + 1));
      }
      return;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && q('epZoomOverlay') && !q('epZoomOverlay').hidden) {
      q('epZoomOverlay').hidden = true;
    }
  });

  // ── API Pública para YOD OS (os/app.js) ────────────────────────────────
  function applyAuth(nextAuth) {
    if (!nextAuth || typeof nextAuth !== 'object') return;
    var prevReady = authState.profileReady && authState.canOpenMarketing;
    var prevToken = authState.token;
    if (prevToken && (prevToken !== nextAuth.token || authState.role !== String(nextAuth.role || 'vista'))) {
      purge();
      prevReady = false;
    }
    authState.token = String(nextAuth.token || '');
    authState.altToken = String(nextAuth.altToken || '');
    authState.role = String(nextAuth.role || 'vista');
    authState.profileReady = !!nextAuth.profileReady;
    authState.canOpenMarketing = !!nextAuth.canOpenMarketing;
    authState.salaGas = String(nextAuth.salaGas || authState.salaGas || '');
    if (typeof nextAuth.onOpenClassic === 'function') authState.onOpenClassic = nextAuth.onOpenClassic;
    if (typeof nextAuth.onListasUpdated === 'function') authState.onListasUpdated = nextAuth.onListasUpdated;
    if (nextAuth.marketingSummary) state.marketingSummary = nextAuth.marketingSummary;

    if (!authState.profileReady || !authState.canOpenMarketing || !authState.token) {
      if (prevReady) purge();
      safeReRender();
      return;
    }

    iniciarLuces();
    if (prevToken !== authState.token || !prevReady) {
      if (state.mounted) loadLiveData(false);
    } else {
      safeReRender();
    }
  }

  var vigilancia=null;
  function verificarVigencia(){
    if(!state.mounted||document.hidden||!authState.canOpenMarketing||!authState.profileReady||!authState.token||
        state.loadingDia||state.loadingExp||state.pending||hasPendingEdit()||root.navigator.onLine===false)return;
    if(document.activeElement && hostEl.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))return;
    if(hostEl.querySelector('details[open]')||q('epZoomOverlay')&&!q('epZoomOverlay').hidden)return;
    if(sala.tab===3)refrescarSala();else loadLiveData(true);
  }
  function detenerLuces(){
    if(vigilancia!==null)clearInterval(vigilancia);vigilancia=null;
    if(root.removeEventListener)root.removeEventListener('online',verificarVigencia);
    if(root.YodEmbudoEstado)root.YodEmbudoEstado.detener();
  }
  function iniciarLuces(){
    if(!state.mounted||!authState.profileReady||!authState.canOpenMarketing||!authState.token)return;
    if(vigilancia===null && typeof setInterval==='function' && root.addEventListener){
      vigilancia=setInterval(verificarVigencia,5*60000);
      root.addEventListener('online',verificarVigencia);
    }
    mostrarLuces();
  }
  function mount(el, initialAuth) {
    hostEl = el || hostEl;
    var nuevaEntrada=!state.mounted;
    state.mounted = true;
    applyAuth(initialAuth || authState);
    if (authState.profileReady && authState.canOpenMarketing && authState.token && !state.loadingDia && !state.loadingExp && nuevaEntrada && !state.pending && !hasPendingEdit()) {
      loadLiveData(false);
    } else {
      safeReRender();
    }
  }

  function unmount() {
    state.mounted = false;
    detenerLuces();
  }

  function updateAuth(nextAuth) {
    applyAuth(nextAuth);
  }

  function setMarketing(summary) {
    state.marketingSummary = summary && typeof summary === 'object' ? summary : null;
    safeReRender();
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
