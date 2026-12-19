// M17-05 · Panel diferido de Diagnóstico / Terminal (O05: 0 bytes descargados al arranque).
// Aísla la consola interactiva local bajo demanda al pulsar «Diagnóstico».
// Licencia de interfaz Cubefarm: third-party/cubefarm/LICENSE.txt (MIT © 2026 Leon van Zyl).
import { TerminalLink } from '../terminal-link.mjs?v=m1705';

export function mount(host, { conversation = null, authorized = false, doc = host?.ownerDocument || document } = {}) {
  const el = (tag, text, cls) => {
    const n = doc.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let state = { status: 'disconnected', runtime: null, error: '' };
  const bufferLines = [];
  const MAX_LINES = 2500;
  let disposed = false;

  const link = new TerminalLink({
    getProfile: () => conversation?.getProfile?.() || null,
    notify: next => { state = next; paint(); }
  });

  const section = el('section', null, 'terminal-puesto');
  const controls = el('div', null, 'terminal-controls');
  const notice = el('p', '', 'terminal-notice');
  notice.setAttribute('role', 'status');
  const errBox = el('p', '', 'conversation-notice');
  errBox.setAttribute('role', 'alert');
  errBox.hidden = true;
  const reviewBox = el('p', 'Hay un turno sin confirmar. Revisa su guardado antes de reactivar el motor del Despacho.', 'conversation-notice');
  reviewBox.hidden = true;

  const screen = el('pre', '', 'terminal-screen');
  screen.tabIndex = 0;
  screen.setAttribute('role', 'log');
  screen.setAttribute('aria-label', 'Terminal interactiva del puesto');
  screen.style.cssText = 'margin:0;color:#f1f0e9;background:#101b20;overflow:auto;white-space:pre-wrap;font:13px/1.45 ui-monospace,monospace';

  const inputForm = el('form', null, 'terminal-input-form');
  inputForm.style.cssText = 'display:flex;gap:8px;align-items:center';
  const cmdInput = el('input');
  cmdInput.type = 'text';
  cmdInput.placeholder = 'Enviar entrada a la terminal conectada…';
  cmdInput.setAttribute('aria-label', 'Entrada de terminal');
  cmdInput.style.cssText = 'flex:1;min-width:0;padding:8px 10px;border:1px solid #3c545b;border-radius:6px;background:#101b20;color:#f1f0e9;font:13px ui-monospace,monospace';
  const sendCmd = el('button', 'Enviar', 'btn');
  sendCmd.type = 'submit';
  inputForm.append(cmdInput, sendCmd);

  const foot = el('p', 'Una sesión a la vez. La sesión manual trabaja en la carpeta del agente; su pantalla y sus cambios no se guardan automáticamente en Sheets. Conserva abierta la ventana de conexión local. Cerrar este panel no detiene el trabajo. Desde el teclado: Ctrl + Mayús + X cierra el panel.', 'muted small');

  section.append(controls, notice, errBox, reviewBox, screen, inputForm, foot);
  host.replaceChildren(section);

  const unsubscribe = link.subscribeTerminal(msg => {
    if (disposed) return;
    if (msg.t === 'clear') { bufferLines.length = 0; screen.textContent = ''; return; }
    if (msg.t === 'snapshot') { bufferLines.length = 0; bufferLines.push(String(msg.data || '')); }
    else if (msg.t === 'data') { bufferLines.push(String(msg.data || '')); }
    while (bufferLines.length > MAX_LINES) bufferLines.shift();
    screen.textContent = bufferLines.join('');
    screen.scrollTop = screen.scrollHeight;
  });

  inputForm.addEventListener('submit', e => {
    e.preventDefault();
    if (state.status !== 'connected' || !cmdInput.value) return;
    link.terminal({ t: 'input', data: cmdInput.value + '\n' });
    cmdInput.value = '';
  });

  function btn(label, onClick, disabled = false) {
    const b = el('button', label, 'btn');
    b.type = 'button';
    b.disabled = Boolean(disabled);
    b.addEventListener('click', onClick);
    return b;
  }

  function paint() {
    if (disposed) return;
    const connected = state.status === 'connected';
    const live = state.runtime?.live;
    const mode = state.runtime?.mode;
    controls.replaceChildren();
    if (!connected) {
      controls.append(btn('Conectar mi terminal', () => link.connect(), !authorized || state.status !== 'disconnected'));
    } else {
      controls.append(
        btn('Nueva sesión', () => link.control('start'), live || !state.runtime),
        btn('Reabrir sesión', () => link.control('resume'), live || !state.runtime),
        btn('Atender Despacho', () => link.control('room'), live || !state.runtime?.room_link || state.runtime?.needs_review),
        btn('Detener agente', () => link.control('stop'), !live),
        btn('Desconectar', () => link.disconnect(), false)
      );
    }
    notice.textContent = state.status === 'connecting'
      ? 'Abriendo la conexión local…'
      : state.status === 'approving'
        ? 'Confirma la conexión en la ventana local.'
        : connected
          ? mode === 'room'
            ? 'Motor del Despacho activo · envía los mensajes desde Conversación.'
            : mode === 'manual'
              ? 'Sesión interactiva · escribe directamente en la terminal.'
              : 'Terminal conectada · elige cómo continuar.'
          : 'Conecta la terminal desde la misma Chromebook donde está instalado Codex.';
    errBox.hidden = !state.error;
    errBox.textContent = state.error || '';
    reviewBox.hidden = !state.runtime?.needs_review;
    cmdInput.disabled = !connected;
    sendCmd.disabled = !connected;
  }

  paint();

  return {
    update(ctx = {}) {
      if (typeof ctx.authorized === 'boolean') authorized = ctx.authorized;
      paint();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      link.dispose();
      section.remove();
    }
  };
}
