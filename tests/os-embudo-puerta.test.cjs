'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadEmbudoGate() {
  const src = fs.readFileSync(require.resolve('../os/app.js'), 'utf8');
  const start = src.indexOf("    var mask=document.getElementById('embudoMask')");
  const end = src.indexOf('    // la sección del embudo:', start);
  assert.ok(start > 0 && end > start, 'bloque embudoMask encontrado en os/app.js');
  const snippet = src.slice(start, end);

  const classes = new Set();
  const mask = {
    hidden: true,
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c),
      toggle: (c, f) => (f ? classes.add(c) : classes.delete(c))
    }
  };
  const load = {
    innerHTML: '',
    hidden: false,
    classList: { add: () => {}, remove: () => {} }
  };
  const frameSrcHistory = [];
  let _src = 'about:blank';
  const frame = {
    get src() { return _src; },
    set src(v) { _src = v; frameSrcHistory.push(v); },
    addEventListener: () => {},
    contentWindow: { postMessage: () => {} }
  };
  const makeBtn = (vista, t, s) => ({
    dataset: { vista, t, src: s },
    hidden: false,
    classList: { toggle: () => {} }
  });
  const btns = {
    sala: makeBtn('sala', 'Sala de Edición', 'https://yodesarrollomx.github.io/sala-edicion/?embed=1'),
    metricas: makeBtn('metricas', 'Métricas del embudo', 'https://yodesarrollomx.github.io/aurum-board/?embed=1'),
    ppp: makeBtn('ppp', 'Plan de Potencial', 'https://yodesarrollomx.github.io/plan-potencial/?embed=1')
  };
  const tabs = {
    querySelector: sel => {
      const m = sel.match(/data-vista="([^"]+)"/);
      return m ? btns[m[1]] || null : null;
    },
    querySelectorAll: () => Object.values(btns)
  };
  const els = {
    embudoMask: mask,
    embudoTabs: tabs,
    embudoFrame: frame,
    embudoLoad: load,
    embudoMaskT: { textContent: '' },
    embudoAbrir: { href: '' },
    embudoPie: { textContent: '' },
    embudoX: { focus: () => {} },
    embudoPilaMount: null
  };
  const state = {
    profileReady: false,
    boards: [],
    role: 'admin',
    marketingSummary: null
  };
  const loc = { hash: '#/embudo/sala' };
  const sandbox = {
    window: {
      YodAccessPolicy: {
        canOpen: (boards, id) => boards.includes(id)
      },
      pintarSeccionEmbudo: () => {},
      addEventListener: () => {}
    },
    URL,
    encodeURIComponent,
    document: {
      getElementById: id => els[id] || null,
      body: { style: { overflow: '' } },
      activeElement: null
    },
    location: loc,
    history: {
      pushState: (_s, _t, h) => { loc.hash = h; },
      replaceState: (_s, _t, h) => { loc.hash = h; }
    },
    localStorage: { getItem: () => '' },
    setTimeout: () => 1,
    clearTimeout: () => {},
    Date,
    state,
    SALA_GAS: 'https://script.google.com/macros/s/test/exec',
    tokenActual: () => 'tok_test_123',
    trapFocus: () => () => {},
    pintarSeccionEmbudo: () => {},
    pintarSalaListas: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext('(function(){\n' + snippet + '\n})();', sandbox);
  return { sandbox, state, mask, load, frame, frameSrcHistory, loc };
}

test('revisarPuertaEmbudo: Sala abierta en frío se destraba al resolver profileReady sin recargar después', () => {
  const { sandbox, state, mask, load, frameSrcHistory } = loadEmbudoGate();
  // 1) Abre Sala mientras profileReady es false -> queda en «Validando tu acceso…»
  sandbox.window.abrirEmbudo('sala', true);
  assert.equal(mask.classList.contains('open'), true);
  assert.match(load.innerHTML, /Validando tu acceso/);
  assert.equal(frameSrcHistory.at(-1), 'about:blank');

  // 2) Llega la identidad y se dispara revisarPuertaEmbudo -> debe cargar el iframe de Sala
  state.profileReady = true;
  sandbox.window.revisarPuertaEmbudo();
  assert.match(frameSrcHistory.at(-1), /^https:\/\/yodesarrollomx\.github\.io\/sala-edicion\//);
  assert.match(load.innerHTML, /Abriendo…/);

  // 3) Un segundo revisarPuertaEmbudo NO debe recargar el iframe ya cargado
  const countAfterOpen = frameSrcHistory.length;
  sandbox.window.revisarPuertaEmbudo();
  assert.equal(frameSrcHistory.length, countAfterOpen);
});

test('revisarPuertaEmbudo: Métricas abierta en frío sin permiso cambia a aviso de permiso al resolver', () => {
  const { sandbox, state, load, frameSrcHistory } = loadEmbudoGate();
  sandbox.window.abrirEmbudo('metricas', true);
  assert.match(load.innerHTML, /Validando tu acceso/);

  // Resuelve identidad SIN permiso SYS-MARKETING
  state.profileReady = true;
  state.boards = [];
  sandbox.window.revisarPuertaEmbudo();
  assert.match(load.innerHTML, /no está incluida en los permisos/);
  assert.equal(frameSrcHistory.at(-1), 'about:blank');

  // Al concederse permiso en misma sesión, sí carga Métricas
  state.boards = ['SYS-MARKETING'];
  sandbox.window.revisarPuertaEmbudo();
  assert.match(frameSrcHistory.at(-1), /^https:\/\/yodesarrollomx\.github\.io\/aurum-board\//);
});
