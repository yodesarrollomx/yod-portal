// YOD Cine · Sala de estreno: la película completa, a pantalla completa, sin nada encima.
import {el} from '../lib/estudio-client-core.mjs';
import {audibleDubs, formatClock} from '../lib/film-cut.mjs';
import {btn} from './ui.mjs';

export function resolveSceneDubbingSrc(scene) {
  const latest = audibleDubs(scene).at(-1);
  return latest?.audioUrl || latest?.audioDataUrl || latest?.mediaUrl || '';
}

export function createTheater({engine, stageHost, shell, getLeaderCut, getCut}) {
  const slot = el('div', {class: 'theater-screen'}); const time = el('span', {class: 'theater-time'});
  const playBtn = btn('Pausar', () => toggle(), {ic: 'pause'}); const again = btn('Ver otra vez', () => start(), {kind: 'primary', ic: 'play', hidden: true});
  const bar = el('div', {class: 'theater-bar'}, [playBtn, again, time, btn('Salir', () => close(), {ic: 'close', 'data-act': 'exit'})]);
  const root = el('div', {class: 'theater', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sala de estreno'}, [slot, bar]);
  let idle = 0; let open = false; let last = null; let oldSize = null;
  const label = p => { playBtn.lastChild.textContent = p ? 'Pausar' : 'Seguir'; };
  function awake() { root.classList.remove('is-idle'); clearTimeout(idle); idle = setTimeout(() => { if (engine.playing) root.classList.add('is-idle'); }, 2200); }
  function toggle() { if (engine.playing) { engine.pause(); label(false); awake(); } else { void engine.play({onEnd: ended}); label(true); awake(); } }
  function ended() { again.hidden = false; playBtn.hidden = true; root.classList.remove('is-idle'); again.focus(); }
  async function start() { again.hidden = true; playBtn.hidden = false; label(true); await engine.setCut(getLeaderCut(), {keepScene: false}); if (open) { await engine.play({from: 0, onEnd: ended}); awake(); } }
  function onKey(e) {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
    else if (e.key === 'Tab') { const f = [...bar.querySelectorAll('button:not([hidden])')]; const i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
    awake();
  }
  function onFs() { if (open && root.dataset.fs && !document.fullscreenElement) close(); }
  function close() {
    if (!open) return; open = false; clearTimeout(idle); engine.pause(); root.hidden = true; shell.inert = false; stageHost.prepend(engine.canvas); if (oldSize) engine.setSize(...oldSize); engine.setPins(true);
    document.removeEventListener('keydown', onKey, true); document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); delete root.dataset.fs; void engine.setCut(getCut(), {keepScene: false}); engine.seek(0); last?.focus?.();
  }
  root.addEventListener('pointermove', awake); slot.addEventListener('click', () => { if (playBtn.hidden) return; toggle(); });
  return {
    element: root, close, get isOpen() { return open; },
    tick(t, cut) { if (open) time.textContent = `${formatClock(t)} de ${formatClock(cut.duration)}`; },
    paused() { if (open) { label(false); awake(); } },
    show() {
      if (open || !getCut().segments.length) return; open = true; last = document.activeElement; engine.pause(); oldSize = [engine.canvas.width, engine.canvas.height]; engine.setSize(1280, 720); engine.setPins(false);
      slot.prepend(engine.canvas); root.hidden = false; shell.inert = true; document.addEventListener('keydown', onKey, true); document.addEventListener('fullscreenchange', onFs);
      root.requestFullscreen?.().then(() => { if (open) root.dataset.fs = '1'; else document.exitFullscreen?.().catch(() => {}); }).catch(() => {});
      void start(); playBtn.focus();
    }
  };
}
