// YOD Cine · Candado de adultos. Con servidor: clave verificada allá. Sin servidor: una cuenta que un niño de 5 no resuelve.
// Nunca hay una clave escrita en la página.
import {KID_COPY, el} from '../lib/estudio-client-core.mjs';
import {btn} from './ui.mjs';

export function createParentalGateModal({onVerifyAsync, hasServer, onLocalUnlock, shell}) {
  const title = el('h2', {id: 'gate-t', text: KID_COPY.parentalTitle}); const ask = el('p', {class: 'gate-ask'}); const msg = el('p', {class: 'gate-msg', role: 'alert'});
  const inp = el('input', {class: 'cine-input', inputmode: 'numeric', autocomplete: 'off', maxlength: '4', 'aria-labelledby': 'gate-t'});
  const go = btn('Entrar', () => submit(), {kind: 'primary'});
  const box = el('form', {class: 'gate', onSubmit: e => { e.preventDefault(); void submit(); }}, [title, ask, inp, msg, el('div', {class: 'row'}, [go, btn('Cancelar', () => close())])]);
  const root = el('div', {class: 'modal', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gate-t', onKeyDown: e => { if (e.key === 'Escape') close(); }}, [box]);
  let answer = 0; let misses = 0; let blockedUntil = 0; let busy = false; let last = null; let after = null;
  function newQuestion() { const a = 6 + Math.floor(Math.random() * 4); const b = 12 + Math.floor(Math.random() * 7); answer = a * b; ask.textContent = `Para entrar como adulto, ¿cuánto es ${a} × ${b}?`; inp.value = ''; }
  function close() { root.hidden = true; shell.inert = false; after = null; last?.focus?.(); }
  async function submit() {
    if (busy) return; const v = inp.value.trim(); if (!v) return;
    if (Date.now() < blockedUntil) { msg.textContent = `Espera ${Math.ceil((blockedUntil - Date.now()) / 1000)} segundos y vuelve a intentar.`; return; }
    if (hasServer()) {
      if (!/^\d{4}$/.test(v)) { msg.textContent = 'La clave son 4 números.'; return; }
      busy = true; go.disabled = true; msg.textContent = KID_COPY.parentalChecking; let r = null; try { r = await onVerifyAsync(v); } catch {} busy = false; go.disabled = false; inp.value = '';
      if (r?.ok) { const f = after; close(); f?.(); } else msg.textContent = r?.reason === 'invalid' ? KID_COPY.parentalWrong : KID_COPY.parentalUnavailable;
      return;
    }
    if (Number(v) === answer) { misses = 0; const f = after; close(); onLocalUnlock(); f?.(); return; }
    misses += 1; if (misses >= 3) { blockedUntil = Date.now() + 30000; misses = 0; msg.textContent = 'Tres intentos fallidos. Espera 30 segundos.'; } else msg.textContent = KID_COPY.parentalWrong;
    newQuestion(); inp.focus();
  }
  return {element: root, close, open(then = null) { last = document.activeElement; after = then; msg.textContent = ''; if (hasServer()) { ask.textContent = KID_COPY.parentalHint; inp.type = 'password'; inp.value = ''; } else { inp.type = 'text'; newQuestion(); } root.hidden = false; shell.inert = true; inp.focus(); }};
}
