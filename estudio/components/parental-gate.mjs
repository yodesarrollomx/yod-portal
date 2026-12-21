// M6-01 · YOD Cine — Candado Parental táctil (PIN de 4 dígitos)
import {KID_COPY, el} from '../lib/estudio-client-core.mjs';

export function createParentalGateModal({onVerify, onCancel}) {
  let entered = '';
  const dots = el('div', {class: 'cine-pin-dots', 'aria-live': 'polite', text: '○ ○ ○ ○'});
  const errBox = el('div', {class: 'cine-muted', style: 'text-align:center;min-height:22px;color:#ff5c5c;font-weight:700;'});

  function renderDots() {
    dots.textContent = [0, 1, 2, 3].map(i => (i < entered.length ? '●' : '○')).join(' ');
  }

  function close() {
    entered = '';
    errBox.textContent = '';
    renderDots();
    backdrop.hidden = true;
  }

  function pushDigit(d) {
    if (entered.length >= 4) return;
    entered += d;
    errBox.textContent = '';
    renderDots();
    if (entered.length === 4) {
      const ok = Boolean(onVerify?.(entered));
      if (ok) {
        close();
      } else {
        errBox.textContent = KID_COPY.parentalWrong;
        entered = '';
        renderDots();
      }
    }
  }

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0', '✕'];
  const keypad = el('div', {class: 'cine-keypad'}, keys.map(k =>
    el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--ghost',
      'aria-label': k === '←' ? 'Borrar' : k === '✕' ? 'Cerrar' : k,
      text: k,
      onClick: () => {
        if (k === '←') { entered = entered.slice(0, -1); renderDots(); }
        else if (k === '✕') { close(); onCancel?.(); }
        else pushDigit(k);
      }
    })
  ));

  const backdrop = el('div', {class: 'cine-modal-backdrop', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': KID_COPY.parentalTitle}, [
    el('div', {class: 'cine-modal cine-pop'}, [
      el('h2', {style: 'margin:0 0 6px;text-align:center;font-family:var(--font-display);', text: `🔒 ${KID_COPY.parentalTitle}`}),
      el('div', {class: 'cine-muted', style: 'text-align:center;', text: KID_COPY.parentalHint}),
      dots,
      errBox,
      keypad
    ])
  ]);

  return {
    element: backdrop,
    open() { entered = ''; errBox.textContent = ''; renderDots(); backdrop.hidden = false; },
    close
  };
}
