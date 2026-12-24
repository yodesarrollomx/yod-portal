// M6-01 (R2 🔴 #2) · YOD Cine — Candado Parental asíncrono verificado en servidor (0 PIN hardcoded en cliente)
import {KID_COPY, el} from '../lib/estudio-client-core.mjs';

export function createParentalGateModal({onVerifyAsync, onCancel}) {
  let entered = '';
  let busy = false;
  const dots = el('div', {class: 'cine-pin-dots', 'aria-live': 'polite', text: '○ ○ ○ ○'});
  const errBox = el('div', {class: 'cine-muted', style: 'text-align:center;min-height:22px;color:#b91c1c;font-weight:700;'});

  function renderDots() {
    dots.textContent = [0, 1, 2, 3].map(i => (i < entered.length ? '●' : '○')).join(' ');
  }

  function setBusy(state) {
    busy = state;
    keypad.querySelectorAll('button').forEach(b => { b.disabled = state; });
  }

  function onKeyDown(e) {
    if (backdrop.hidden || busy) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      onCancel?.();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      entered = entered.slice(0, -1);
      renderDots();
      return;
    }
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      void pushDigit(e.key);
    }
  }

  function close() {
    entered = '';
    setBusy(false);
    errBox.textContent = '';
    renderDots();
    backdrop.hidden = true;
    globalThis.document?.removeEventListener?.('keydown', onKeyDown);
  }

  async function pushDigit(d) {
    if (busy || entered.length >= 4) return;
    entered += d;
    errBox.textContent = '';
    renderDots();
    if (entered.length === 4) {
      setBusy(true);
      errBox.textContent = KID_COPY.parentalChecking;
      try {
        const result = await Promise.resolve(onVerifyAsync?.(entered));
        if (result?.ok) {
          close();
        } else {
          errBox.textContent = result?.reason === 'locked'
            ? KID_COPY.parentalLocked
            : (result?.reason === 'unavailable' ? KID_COPY.parentalUnavailable : KID_COPY.parentalWrong);
          entered = '';
          renderDots();
          setBusy(false);
        }
      } catch {
        errBox.textContent = KID_COPY.parentalUnavailable;
        entered = '';
        renderDots();
        setBusy(false);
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
        if (k === '←') { if (!busy) { entered = entered.slice(0, -1); renderDots(); } }
        else if (k === '✕') { close(); onCancel?.(); }
        else void pushDigit(k);
      }
    })
  ));

  const backdrop = el('div', {
    class: 'cine-modal-backdrop',
    hidden: true,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': KID_COPY.parentalTitle,
    onClick: e => { if (e.target === backdrop && !busy) { close(); onCancel?.(); } }
  }, [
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
    open() {
      entered = '';
      setBusy(false);
      errBox.textContent = '';
      renderDots();
      backdrop.hidden = false;
      globalThis.document?.addEventListener?.('keydown', onKeyDown);
    },
    close
  };
}
