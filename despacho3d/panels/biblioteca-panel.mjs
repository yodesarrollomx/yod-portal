// M17-05 · Panel diferido de Biblioteca (O05: 0 bytes de biblioteca.mjs al arranque; comparte transport único O06).
import { createLibraryClient } from '../biblioteca.mjs?v=m1705';

export function mountBibliotecaPanel({ win = window, doc = document, state = null } = {}) {
  const openBtn = doc.querySelector('[data-resident-library]');
  const transport = state?.getSharedTransport?.() || state?.getTransport?.();
  if (!transport) return { open() {}, dispose() {} };
  const client = createLibraryClient({ mint: p => transport.mintFastSession({ ...p, channel: 'human_ui' }) });

  const dialog = doc.createElement('dialog');
  dialog.className = 'library-dialog';
  dialog.setAttribute('aria-labelledby', 'library-title');

  const h = (tag, text, cls) => {
    const e = doc.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const top = h('div', null, 'library-top');
  const titleWrap = h('div');
  titleWrap.append(h('p', 'Conocimiento del expediente', 'library-eyebrow'));
  const title = h('h1', 'Biblioteca');
  title.id = 'library-title';
  titleWrap.append(title);
  const closeBtn = h('button', '×', 'library-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Cerrar biblioteca');
  top.append(titleWrap, closeBtn);

  const status = h('p', 'Preparando las fuentes…', 'library-status');
  status.setAttribute('role', 'status');
  const form = h('form', null, 'library-search');
  const input = h('input');
  input.id = 'library-query';
  input.maxLength = 2000;
  input.placeholder = 'Escribe un tema o una frase';
  input.autocomplete = 'off';
  const submitBtn = h('button', 'Buscar');
  submitBtn.type = 'submit';
  form.append(input, submitBtn);

  const body = h('div', null, 'library-body');
  const sourcesBox = h('div', null, 'library-sources');
  const refreshBtn = h('button', 'Actualizar fuentes', 'library-refresh');
  refreshBtn.type = 'button';
  const emptyMsg = h('p', 'Escribe una consulta para localizar la información.', 'library-empty');
  const passagesBox = h('div', null, 'library-passages');
  const sec1 = h('section'); sec1.append(h('h2', 'Fuentes del expediente'), sourcesBox, refreshBtn);
  const sec2 = h('section', null, 'library-results'); sec2.append(h('h2', 'Fragmentos encontrados'), emptyMsg, passagesBox);
  body.append(sec1, sec2);

  dialog.append(top, status, form, body);
  doc.body.append(dialog);

  let busy = false, generation = 0, poll = null, disposed = false;
  const currentSelection = () => win.YodResidentAgents?.getSelection?.() || state?.getSelection?.() || null;

  function clear() { sourcesBox.replaceChildren(); passagesBox.replaceChildren(); input.value = ''; }
  function cancel() { generation++; client.reset(); busy = false; clearTimeout(poll); poll = null; }

  async function load(searching) {
    const sel = currentSelection();
    if (busy || !sel || !dialog.open || disposed) return;
    const own = ++generation;
    clearTimeout(poll); poll = null; busy = true;
    status.textContent = searching ? 'Buscando y comprobando las fuentes…' : 'Actualizando las fuentes del expediente…';
    try {
      const value = searching ? await client.search(sel.case_id, input.value) : await client.load(sel.case_id);
      if (own !== generation || !dialog.open || disposed) return;
      const st = value.estado;
      status.textContent = st.documents ? `${st.indexed} de ${st.documents} fuentes preparadas.` : 'Todavía no hay fuentes registradas en este expediente.';
      sourcesBox.replaceChildren(...(st.sources || []).map(s => {
        const card = h('article', null, 'library-source');
        const a = h('a', s.nombre); a.href = s.enlace; a.target = '_blank'; a.rel = 'noopener noreferrer';
        card.append(a, h('p', s.papel || ''));
        return card;
      }));
      if (searching) {
        emptyMsg.textContent = value.pasajes?.length ? '' : 'No encontramos fragmentos para esa consulta.';
        passagesBox.replaceChildren(...(value.pasajes || []).map(p => {
          const card = h('article', null, 'library-passage');
          card.append(h('p', p.texto));
          return card;
        }));
      }
    } catch {
      if (own === generation && dialog.open) status.textContent = 'No pudimos actualizar la biblioteca. Vuelve a intentar.';
    } finally {
      if (own === generation) busy = false;
    }
  }

  function close() { cancel(); if (dialog.open) dialog.close(); clear(); openBtn?.focus?.(); }
  closeBtn.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => { e.preventDefault(); void load(true); });
  refreshBtn.addEventListener('click', () => { void load(false); });

  return {
    open() {
      if (disposed || !currentSelection() || dialog.open) return;
      dialog.showModal();
      void load(false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      client.dispose();
      if (dialog.open) { try { dialog.close(); } catch {} }
      dialog.remove();
    }
  };
}

export function mount(host, ctx = {}) {
  return mountBibliotecaPanel(ctx);
}
