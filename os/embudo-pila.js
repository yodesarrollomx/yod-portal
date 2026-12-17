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
  var PUBLICADAS_LS = 'sala_publicadas_v1';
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

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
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
    var pubLocal = publishedMap && typeof publishedMap === 'object' ? publishedMap : {};
    var serverPubs = Object.create(null);
    if (Array.isArray(data.publicadas)) {
      data.publicadas.forEach(function (n) { if (n) serverPubs[String(n)] = true; });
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
      if (e.estado === 'publicada' || pubLocal[nombre] || serverPubs[nombre]) return;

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
        alcance: item.alcance != null ? Number(item.alcance) : null,
        er: item.er != null ? Number(item.er) : null,
        fecha: String(item.fecha || ''),
        permalink: perm,
        cover: HTTP_URL_RE.test(String(item.cover || '')) ? String(item.cover) : (coverByPermalink[perm] || '')
      });
    });

    if (out.length < 3 && catalogo.length) {
      var sortedCat = catalogo.slice().sort(function (a, b) {
        var ra = Number(a && a.kpis && a.kpis.IG && a.kpis.IG.reach) || 0;
        var rb = Number(b && b.kpis && b.kpis.IG && b.kpis.IG.reach) || 0;
        return rb - ra;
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
          alcance: ig.reach != null ? Number(ig.reach) : null,
          er: ig.er != null ? Number(ig.er) : null,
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
    if (ap && ap.activo === true) {
      var citas = Number.isFinite(ap.citas_total) ? ap.citas_total : (m.appointments || 0);
      var cierres = Number.isFinite(ap.cierres_total) ? ap.cierres_total : (m.clients || 0);
      var sub = 'Auto · ' + (ap.citas_calendar || 0) + ' Cal (' + (ap.citas_con_grabacion || 0) + ' grab.) · ' + (ap.cierres_flujo || 0) + ' Flujo / ' + (ap.cierres_facturas || 0) + ' fact.';
      return { value: citas + ' citas · ' + cierres + ' cierres', sub: sub, autoActive: true };
    }
    var val = m.appointments != null ? (m.appointments + ' citas · ' + (m.clients != null ? m.clients : 0) + ' cierres') : '—';
    return { value: val, sub: 'CRM en vivo · pendiente activar Calendar y pagos', autoActive: false };
  }

  var _internals = {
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
    historyStack: [],
    pendingFlushTimers: [],
    fetchEpoch: 0
  };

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

  function readPublicadasLS() {
    try {
      var raw = JSON.parse(localStorage.getItem(PUBLICADAS_LS) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (_e) { return {}; }
  }

  function writePublicadaLS(nombre, postUrl, sello) {
    try {
      var cur = readPublicadasLS();
      cur[nombre] = { fecha: todayIso(), liga: postUrl || '', sello: sello || '' };
      localStorage.setItem(PUBLICADAS_LS, JSON.stringify(cur));
    } catch (_e) {}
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

  function clearPendingTimers() {
    state.pendingFlushTimers.forEach(function (id) { clearTimeout(id); });
    state.pendingFlushTimers = [];
  }

  function purge() {
    state.fetchEpoch++;
    clearPendingTimers();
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
    state.historyStack = [];
    try { localStorage.removeItem(CACHE_KEY); } catch (_e) {}
    try { localStorage.removeItem(EDGE_LS_KEY); } catch (_e) {}
    if (state.mounted) render();
  }

  // ── Network Helpers ────────────────────────────────────────────────────
  function fetchJsonTimeout(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, ms || STATIC_TIMEOUT_MS) : null;
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .finally(function () { if (t) clearTimeout(t); });
  }

  function isKeyRejection(msg) {
    return /clave|credencial|no reconoc|sin_sesion|no autorizado/i.test(String(msg || ''));
  }

  function fetchSalaResource(recurso) {
    var gas = authState.salaGas;
    var keys = getCandidateKeys();
    if (!gas || !keys.length) return Promise.reject(new Error('sin_llave'));

    function tryIndex(i) {
      var k = keys[i];
      var url = gas + '?recurso=' + encodeURIComponent(recurso) + '&clave=' + encodeURIComponent(k) + '&cb=' + Date.now();
      return fetchJsonTimeout(url, SALA_TIMEOUT_MS).then(function (j) {
        if (!j || j.error) throw new Error((j && j.error) || 'respuesta_vacia');
        state.workingKey = k;
        return j;
      }).catch(function (err) {
        if (i + 1 < keys.length && isKeyRejection(err && err.message)) {
          return tryIndex(i + 1);
        }
        throw err;
      });
    }
    return tryIndex(0);
  }

  function postSalaGas(payload) {
    var gas = authState.salaGas;
    var keys = getCandidateKeys();
    var edgeBase = resolveEdgeBaseUrl(root);
    var edgeAllowed = payload && (payload.accion === 'decidir' || payload.accion === 'produccion' || payload.accion === 'expediente');

    function postDirect() {
      if (!gas || !keys.length) return Promise.resolve({ skipped: true });
      function tryIndex(i) {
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
            try { return JSON.parse(txt); } catch (_e) { return { ok: r.ok }; }
          });
        }).finally(function () {
          if (t) clearTimeout(t);
        }).then(function (res) {
          if (res && res.error && isKeyRejection(res.error) && i + 1 < keys.length) {
            return tryIndex(i + 1);
          }
          if (res && !res.error) state.workingKey = keys[i];
          return res;
        });
      }
      return tryIndex(0);
    }

    if (edgeBase && edgeAllowed && authState.token) {
      var ctlE = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var tE = ctlE ? setTimeout(function () { ctlE.abort(); }, 15000) : null;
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
          if (r.status === 401 || r.status === 403 || r.status === 400) return j;
          if (!r.ok || !j || j.ok === false) throw new Error((j && j.error) || 'edge_fail');
          return j.upstream || j;
        });
      }).finally(function () {
        if (tE) clearTimeout(tE);
      }).catch(function () {
        return postDirect();
      });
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
    if (hasPendingEdit()) {
      state.deferredRender = true;
      return;
    }
    state.deferredRender = false;
    render();
  }

  function loadLiveData(force) {
    if (!authState.profileReady || !authState.canOpenMarketing || !authState.token) return Promise.resolve();
    var myEpoch = state.fetchEpoch;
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
            state.mediaMap = parseMediaManifest(raw);
            upgradeItemsMedia();
            safeReRender();
          })
          .catch(function () {}));
      }

      if (wantExp) {
        tasks.push(fetchSalaResource('expedientes')
          .then(function (expJson) {
            if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
            state.loadingExp = false;
            state.expStatus = 'ok';
            var parsed = extractReadyQueue(expJson, readPublicadasLS(), state.mediaMap);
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
            if (!state.colaListas.length) state.expStatus = 'error';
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
            if (diaRes && diaRes.data) {
              state.usingBackup = !!diaRes.backup;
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
            state.embudoJson = emb;
            writeSessionCache(token);
            safeReRender();
          })
          .catch(function () {}));
      }

      if (wantMkt && !state.marketingSummary && root.YodMarketing && typeof root.YodMarketing.load === 'function') {
        tasks.push(root.YodMarketing.load(token).then(function (r) {
          if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
          if (r && r.summary) {
            state.marketingSummary = r.summary;
            safeReRender();
          }
        }).catch(function () {}));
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
        if (!r.ok) throw new Error('edge_http_' + r.status);
        return r.json();
      }).finally(function () {
        if (tSnap) clearTimeout(tSnap);
      }).then(function (snap) {
        if (myEpoch !== state.fetchEpoch || token !== authState.token) return;
        if (!snap || typeof snap !== 'object' || (!snap.expedientes && !snap.dia)) {
          throw new Error('edge_empty');
        }
        state.sourceMode = 'edge';
        var hasMedios = !!(snap.medios && typeof snap.medios === 'object');
        var hasExp = !!(snap.expedientes && typeof snap.expedientes === 'object');
        var hasDia = !!(snap.dia && Array.isArray(snap.dia.propuestas));
        var hasEmb = !!(snap.embudo && typeof snap.embudo === 'object');
        var hasMkt = !!(snap.marketing && typeof snap.marketing === 'object' && root.YodMarketing && typeof root.YodMarketing.summarize === 'function');

        if (hasMedios) state.mediaMap = parseMediaManifest(snap.medios);
        if (hasExp) {
          state.loadingExp = false;
          state.expStatus = 'ok';
          var parsedE = extractReadyQueue(snap.expedientes, readPublicadasLS(), state.mediaMap);
          state.colaListas = parsedE.items;
          state.salidaPlan = parsedE.plan;
          state.enCambioCount = parsedE.enCambioCount;
          syncResumenCountLS(parsedE.items.length);
        }
        if (hasDia) {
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
        return runDirectLoads();
      });
    }

    return runDirectLoads();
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

  function cloneList(arr) {
    return (arr || []).map(function (x) { return Object.assign({}, x); });
  }

  function saveUndo(pendingTimerId) {
    state.historyStack.push({
      timerId: pendingTimerId || null,
      porAprobar: cloneList(state.porAprobar),
      colaListas: cloneList(state.colaListas),
      salidaPlan: planLimpio(state.salidaPlan),
      activeId: state.activeId,
      slideIdx: state.slideIdx
    });
    if (state.historyStack.length > 14) state.historyStack.shift();
  }

  function undoLast() {
    var prev = state.historyStack.pop();
    if (!prev) return;
    if (prev.timerId) clearTimeout(prev.timerId);
    state.porAprobar = prev.porAprobar;
    state.colaListas = prev.colaListas;
    state.salidaPlan = prev.salidaPlan;
    state.activeId = prev.activeId;
    state.slideIdx = prev.slideIdx;
    state.inlineCambioId = null;
    state.inlinePublishName = null;
    if (state.expStatus === 'ok') syncResumenCountLS(state.colaListas.length);
    writeSessionCache(authState.token);
    var t = q('epToast');
    if (t) t.hidden = true;
    render();
    showToast('Deshecho', false);
  }

  // ── Acciones reales sobre SALA_GAS ─────────────────────────────────────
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
        if (res && isReadOnlyError(res.error)) {
          showToast('Tu cuenta es de solo lectura en Sala', false);
        } else if (res && res.error) {
          showToast('Aviso Sala: ' + String(res.error).slice(0, 48), false);
        } else {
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
    state.inlineCambioId = null;
    state.activeId = null;
    selectDefaultItem();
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
    state.inlineCambioId = null;
    state.activeId = null;
    selectDefaultItem();
    writeSessionCache(authState.token);
    render();
    showToast('Marcada como No va', true);
  }

  function sendChangeNote(id, note) {
    var idx = state.porAprobar.findIndex(function (x) { return x.id === id; });
    if (idx < 0) return;
    var p = state.porAprobar[idx];
    var cleanNote = String(note || '').trim() || 'Ajustar detalle';
    var tid = scheduleDecisionFlush(p, 'pendiente', cleanNote);
    saveUndo(tid);
    state.porAprobar.splice(idx, 1);
    state.inlineCambioId = null;
    state.activeId = null;
    selectDefaultItem();
    writeSessionCache(authState.token);
    render();
    showToast('Nota enviada a Sala de Edición', true);
  }

  function markQueuePiece(nombre, mark) {
    var idx = state.colaListas.findIndex(function (x) { return x.nombre === nombre; });
    if (idx < 0) return;
    var item = state.colaListas[idx];
    var prevMark = item.libroMarca;
    var nextMark = mark === prevMark ? '' : mark;

    var payload = buildPlanPayload({
      token: authState.token,
      role: authState.role,
      plan: state.salidaPlan,
      pieza: item.nombre,
      sello: item.sello,
      mark: nextMark
    });

    var epochAtCall = state.fetchEpoch;
    var tid = setTimeout(function () {
      if (epochAtCall !== state.fetchEpoch || !authState.token) return;
      postSalaGas(payload).then(function (res) {
        if (res && isReadOnlyError(res.error)) {
          showToast('Acceso de solo lectura en Sala', false);
        } else if (res && res.error) {
          showToast('Aviso plan de salida: ' + String(res.error).slice(0, 44), false);
        } else {
          writeSessionCache(authState.token);
        }
      }).catch(function () {
        showToast('Sin red al guardar en Sala', false);
      });
    }, 1500);
    state.pendingFlushTimers.push(tid);
    saveUndo(tid);

    state.salidaPlan = payload.expediente;
    if (nextMark === 'no') {
      state.colaListas.splice(idx, 1);
      state.activeId = null;
      selectDefaultItem();
      syncResumenCountLS(state.colaListas.length);
      showToast('Sacada de tu montón', true);
    } else {
      item.libroMarca = nextMark;
      showToast(nextMark === 'va' ? 'Confirmada: «Va» en tu montón' : 'Marca limpiada', true);
    }
    writeSessionCache(authState.token);
    render();
  }

  function publishQueuePiece(nombre, finalCopy, postUrl) {
    var idx = state.colaListas.findIndex(function (x) { return x.nombre === nombre; });
    if (idx < 0) return;
    var item = state.colaListas[idx];
    state.colaListas.splice(idx, 1);
    state.inlinePublishName = null;
    state.activeId = null;
    selectDefaultItem();
    writePublicadaLS(item.nombre, postUrl, item.sello);
    if (state.expStatus === 'ok') syncResumenCountLS(state.colaListas.length);
    writeSessionCache(authState.token);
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
      if (res && isReadOnlyError(res.error)) {
        showToast('Acceso de solo lectura en Sala', false);
      } else if (res && res.error) {
        showToast('Guardada local · ' + String(res.error).slice(0, 40), false);
      } else {
        showToast('Publicada y anotada en Sala', false);
      }
    }).catch(function () {
      showToast('Anotada en este dispositivo', false);
    });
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
    var listasVal = hasQueue
      ? String(state.colaListas.length)
      : (state.resumenCount != null ? String(state.resumenCount) : '—');
    var ritmo = state.salidaPlan.por_semana || 3;
    var semanas = hasQueue && state.colaListas.length > 0 ? Math.ceil(state.colaListas.length / ritmo) : 0;
    var listasSub = state.expStatus === 'error' && !hasQueue
      ? 'Sala sin respuesta'
      : (loadingExp && !hasQueue
        ? 'Consultando Sala…'
        : (semanas ? ('~' + semanas + (semanas === 1 ? ' semana' : ' semanas') + ' · ' + ritmo + '/sem') : 'Cola al día'));

    var sinRevisarListas = state.colaListas.filter(function (x) { return !x.libroMarca; }).length;
    var porDecidirVal = (state.porAprobar.length + (hasQueue ? sinRevisarListas : 0));
    var porDecidirTxt = (!state.loadingDia || state.porAprobar.length || hasQueue) ? String(porDecidirVal) : '—';
    var borTxt = state.porAprobar.length === 1 ? '1 borrador' : (state.porAprobar.length + ' borradores');
    var porDecidirSub = borTxt + ' · ' + (hasQueue ? (sinRevisarListas + ' de salida') : 'consultando salida');

    var m = state.marketingSummary;
    var leadsTxt = m && m.leads != null ? String(m.leads) : '—';
    var leadsSub = m && m.period ? m.period : 'CRM + Meta';
    var autoPppKpi = formatAutoPppKpi(m);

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
          (sl.subtexto ? '<p class="ep-item-sub">' + esc(sl.subtexto) + '</p>' : '') +
          (item.notas && item.notas.length
            ? '<div class="ep-advice-box"><i class="ti ti-bulb"></i><div><strong>Nota del Consejo</strong><ul>' +
                item.notas.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
              '</ul></div></div>'
            : '') +
          '<div class="ep-actions-row">' +
            '<button class="ep-btn ep-btn-success" type="button" data-ep-approve="' + esc(item.id) + '"><i class="ti ti-check"></i> Aprobar</button>' +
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
              '<label for="epPostUrl">Liga del post ya publicado (opcional)</label>' +
              '<input id="epPostUrl" class="ep-input" type="url" placeholder="https://www.instagram.com/p/...">'+
              '<div class="ep-inline-actions">' +
                '<button class="ep-btn ep-btn-success ep-btn-sm" type="button" data-ep-confirm-publish="' + esc(item.nombre) + '"><i class="ti ti-check"></i> Confirmar publicación</button>' +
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
              '<button class="ep-btn ep-btn-outline ep-btn-sm" type="button" data-ep-focus="' + esc(item.id) + '">Revisar</button>' +
              (isApprove
                ? '<button class="ep-btn ep-btn-success ep-btn-sm" type="button" data-ep-approve="' + esc(item.id) + '">Aprobar</button>'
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
      queueHtml = '<p class="ep-side-empty">No hay piezas pendientes en tu cola ahora.</p>';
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

    if (!authState.canOpenMarketing) {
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
    } else if (state.usingBackup) {
      statusPill = '<button class="ep-status-pill warn" type="button" id="epRetryBtn"><i class="ti ti-history"></i> Respaldo · Reintentar Sala</button>';
    } else {
      statusPill = '<span class="ep-status-pill ok"><i class="ti ti-circle-check"></i> ' + (state.sourceMode === 'edge' ? 'Edge en línea' : 'Sala en línea') + '</span>';
    }

    var mainColHtml = '';
    if (!hasItems && state.expStatus === 'error') {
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

    hostEl.innerHTML =
      '<div class="ep-shell">' +
        '<div class="ep-head">' +
          '<div>' +
            '<p class="eyebrow">Embudo comercial</p>' +
            '<h2>Publicaciones y demanda</h2>' +
          '</div>' +
          '<div class="ep-head-controls">' +
            statusPill +
            '<div class="ep-mode-switch" role="group" aria-label="Vista de piezas">' +
              '<button type="button" class="' + (state.viewMode === 'focus' ? 'on' : '') + '" id="epViewFocus">1 a la vez</button>' +
              '<button type="button" class="' + (state.viewMode === 'grid' ? 'on' : '') + '" id="epViewGrid">Cuadrícula</button>' +
            '</div>' +
            '<button class="icon-button" type="button" id="epRefreshBtn" title="Actualizar Sala y métricas" aria-label="Actualizar datos"' + (isLoading ? ' disabled' : '') + '><i class="ti ti-refresh' + (isLoading ? ' spin' : '') + '"></i></button>' +
          '</div>' +
        '</div>' +

        renderKpiStrip() +

        '<div class="ep-workspace">' +
          '<div class="ep-main-col">' + mainColHtml + '</div>' +
          renderSideCol() +
        '</div>' +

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
    hostEl.querySelectorAll('img[data-ep-fallback]').forEach(function (img) {
      img.addEventListener('error', function () {
        img.src = svgLamina({ l1: img.alt || 'Yo Desarrollo', l2: 'Vista previa no disponible' });
      }, { once: true });
    });

    if (q('epRefreshBtn')) q('epRefreshBtn').onclick = function () { loadLiveData(true); };
    if (q('epRetryBtn')) q('epRetryBtn').onclick = function () { loadLiveData(true); };
    if (q('epEmptyRetryBtn')) q('epEmptyRetryBtn').onclick = function () { loadLiveData(true); };
    if (q('epEmptySalaBtn')) q('epEmptySalaBtn').onclick = function () {
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic('sala');
    };
    if (q('epOpenMetricsBtn')) q('epOpenMetricsBtn').onclick = function () {
      if (typeof authState.onOpenClassic === 'function') authState.onOpenClassic('metricas');
    };
    if (q('epViewFocus')) q('epViewFocus').onclick = function () { state.viewMode = 'focus'; render(); };
    if (q('epViewGrid')) q('epViewGrid').onclick = function () { state.viewMode = 'grid'; render(); };
    if (q('epToastUndo')) q('epToastUndo').onclick = undoLast;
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
    if (!hostEl || !hostEl.contains(e.target)) return;
    var t;

    if ((t = e.target.closest('[data-ep-filter]'))) {
      var k = t.getAttribute('data-ep-filter');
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
      else safeReRender();
      return;
    }

    if (prevToken !== authState.token || !prevReady) {
      if (state.mounted) loadLiveData(false);
    } else {
      safeReRender();
    }
  }

  function mount(el, initialAuth) {
    hostEl = el || hostEl;
    state.mounted = true;
    applyAuth(initialAuth || authState);
    if (authState.profileReady && authState.canOpenMarketing && authState.token && !state.loadingDia && !state.loadingExp && !state.porAprobar.length && !state.colaListas.length) {
      loadLiveData(false);
    } else {
      render();
    }
  }

  function unmount() {
    state.mounted = false;
  }

  function updateAuth(nextAuth) {
    applyAuth(nextAuth);
  }

  function setMarketing(summary) {
    if (!summary || typeof summary !== 'object') return;
    state.marketingSummary = summary;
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
