// M6-02 (R2 🔴 #5) · Creador por voz SOLO con reconocimiento local verificado + 4 estampas visuales
import {KID_COPY, STAMP_CATALOG, compilePreviewPrompt, el} from '../lib/estudio-client-core.mjs';

export function isVerifiedLocalSpeechAvailable(adapter = null) {
  if (adapter?.isLocalVerified === true && typeof adapter.transcribeLocal === 'function') {
    return true;
  }
  const SpeechRec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  // Conforme a MDN: sólo activar si el navegador acredita procesamiento 100% local (processLocally).
  return Boolean(SpeechRec && typeof SpeechRec.available === 'function' && SpeechRec.prototype && 'processLocally' in SpeechRec.prototype);
}

export function renderVoiceStampCreator({characters, mode, localVoiceAdapter = null, draft = null, onDraftChange = null, onCreateScene}) {
  const state = {
    selectedCharIds: Array.isArray(draft?.selectedCharIds) ? [...draft.selectedCharIds] : characters.slice(0, 1).map(c => c.id),
    placeId: draft?.placeId || 'bosque',
    emotionId: draft?.emotionId || 'alegre',
    shotId: draft?.shotId || 'magia',
    spokenText: typeof draft?.spokenText === 'string' ? draft.spokenText : ''
  };
  let isListening = false;

  const notifyDraft = () => { onDraftChange?.({...state, selectedCharIds: [...state.selectedCharIds]}); };

  const card = el('section', {class: 'cine-card'});
  const voiceStatus = el('div', {class: 'cine-muted', 'aria-live': 'polite', text: ''});
  const textInput = el('input', {
    class: 'cine-input',
    value: state.spokenText,
    placeholder: mode === 'kid' ? 'O escribe aquí tu idea…' : 'Sinopsis / acción de la escena (se sanitiza automáticamente)',
    onInput: e => { state.spokenText = e.target.value; notifyDraft(); updatePreview(); }
  });
  const previewBox = el('div', {class: 'cine-prompt-box', hidden: mode === 'kid'});

  function updatePreview() {
    if (mode !== 'director') { previewBox.hidden = true; return; }
    previewBox.hidden = false;
    previewBox.textContent = compilePreviewPrompt({characters, ...state});
  }

  async function startVoice() {
    if (isListening) return;
    if (!isVerifiedLocalSpeechAvailable(localVoiceAdapter)) {
      voiceStatus.textContent = KID_COPY.voiceUnavailable;
      return;
    }
    isListening = true;
    if (localVoiceAdapter?.isLocalVerified === true) {
      voiceStatus.textContent = KID_COPY.voiceListening;
      try {
        const transcript = String(await localVoiceAdapter.transcribeLocal() || '').trim();
        if (transcript) {
          state.spokenText = transcript;
          textInput.value = transcript;
          voiceStatus.textContent = `✨ "${transcript}"`;
          notifyDraft();
          updatePreview();
        }
      } catch {
        voiceStatus.textContent = KID_COPY.voiceUnavailable;
      } finally {
        isListening = false;
      }
      return;
    }
    const SpeechRec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    try {
      const avail = await SpeechRec.available({langs: ['es-MX'], processLocally: true});
      if (avail !== 'available') {
        voiceStatus.textContent = KID_COPY.voiceUnavailable;
        isListening = false;
        return;
      }
      const rec = new SpeechRec();
      rec.lang = 'es-MX';
      rec.processLocally = true;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      voiceStatus.textContent = KID_COPY.voiceListening;
      rec.onresult = ev => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        state.spokenText = transcript;
        textInput.value = transcript;
        voiceStatus.textContent = `✨ "${transcript}"`;
        isListening = false;
        notifyDraft();
        updatePreview();
      };
      rec.onerror = () => {
        isListening = false;
        voiceStatus.textContent = KID_COPY.voiceUnavailable;
      };
      rec.onend = () => { isListening = false; };
      rec.start();
    } catch {
      isListening = false;
      voiceStatus.textContent = KID_COPY.voiceUnavailable;
    }
  }

  function makeStampRow(labelText, items, activeId, onPick) {
    const grid = el('div', {class: 'cine-grid'});
    items.forEach(item => {
      const btn = el('button', {
        type: 'button',
        class: 'cine-stamp',
        'aria-pressed': item.id === activeId ? 'true' : 'false',
        onClick: () => {
          onPick(item.id);
          grid.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'));
          btn.setAttribute('aria-pressed', 'true');
          notifyDraft();
          updatePreview();
        }
      }, [
        el('span', {class: 'icon', text: item.icon}),
        el('span', {text: item.label})
      ]);
      grid.appendChild(btn);
    });
    return el('div', {style: 'margin-top:12px;'}, [
      el('div', {style: 'font-family:var(--font-display);font-weight:800;font-size:1.1rem;margin-bottom:8px;', text: labelText}),
      grid
    ]);
  }

  const charRow = el('div', {class: 'cine-row'}, characters.map(ch => {
    const btn = el('button', {
      type: 'button',
      class: 'cine-avatar-chip',
      'aria-pressed': state.selectedCharIds.includes(ch.id) ? 'true' : 'false',
      onClick: () => {
        if (state.selectedCharIds.includes(ch.id)) {
          state.selectedCharIds = state.selectedCharIds.filter(id => id !== ch.id);
          btn.setAttribute('aria-pressed', 'false');
        } else {
          state.selectedCharIds = [...state.selectedCharIds, ch.id];
          btn.setAttribute('aria-pressed', 'true');
        }
        notifyDraft();
        updatePreview();
      }
    }, [el('span', {text: ch.avatarIcon}), el('span', {text: ch.name})]);
    return btn;
  }));

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
    el('button', {type: 'button', class: 'cine-btn cine-btn--cta', text: KID_COPY.voiceBtn, onClick: startVoice}),
    voiceStatus
  ]));
  card.appendChild(el('div', {style: 'margin-top:10px;'}, [textInput]));
  card.appendChild(el('div', {style: 'margin-top:12px;'}, [
    el('div', {style: 'font-family:var(--font-display);font-weight:800;font-size:1.1rem;margin-bottom:8px;', text: KID_COPY.whoLabel}),
    charRow
  ]));
  card.appendChild(makeStampRow(KID_COPY.whereLabel, STAMP_CATALOG.places, state.placeId, id => { state.placeId = id; }));
  card.appendChild(makeStampRow(KID_COPY.feelingLabel, STAMP_CATALOG.emotions, state.emotionId, id => { state.emotionId = id; }));
  card.appendChild(makeStampRow(KID_COPY.shotLabel, STAMP_CATALOG.shots, state.shotId, id => { state.shotId = id; }));
  if (mode === 'director') card.appendChild(el('div', {style: 'margin-top:12px;'}, [previewBox]));

  card.appendChild(el('div', {style: 'margin-top:16px;display:flex;justify-content:center;'}, [
    el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--ok',
      style: 'min-height:64px;width:100%;max-width:420px;',
      text: KID_COPY.createBtn,
      onClick: () => {
        const place = STAMP_CATALOG.places.find(p => p.id === state.placeId) || STAMP_CATALOG.places[0];
        const emotion = STAMP_CATALOG.emotions.find(e => e.id === state.emotionId) || STAMP_CATALOG.emotions[0];
        const shot = STAMP_CATALOG.shots.find(s => s.id === state.shotId) || STAMP_CATALOG.shots[0];
        onCreateScene?.({
          ...state,
          place,
          emotion,
          shot,
          compiledPrompt: compilePreviewPrompt({characters, ...state})
        });
        state.spokenText = '';
        textInput.value = '';
        notifyDraft();
        voiceStatus.textContent = '🌟 ¡Escena agregada!';
        updatePreview();
      }
    })
  ]));

  updatePreview();
  return card;
}
