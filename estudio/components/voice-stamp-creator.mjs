// M6-02 · YOD Cine — Creador por Voz ("Cuéntame qué pasa aquí") y 4 Estampas Visuales
import {KID_COPY, STAMP_CATALOG, compilePreviewPrompt, el} from '../lib/estudio-client-core.mjs';

export function renderVoiceStampCreator({characters, mode, onCreateScene}) {
  const state = {
    selectedCharIds: characters.slice(0, 1).map(c => c.id),
    placeId: 'bosque',
    emotionId: 'alegre',
    shotId: 'magia',
    spokenText: ''
  };

  const card = el('section', {class: 'cine-card'});
  const voiceStatus = el('div', {class: 'cine-muted', 'aria-live': 'polite', text: ''});
  const textInput = el('input', {
    class: 'cine-input',
    placeholder: mode === 'kid' ? 'O escribe aquí tu idea…' : 'Sinopsis / acción de la escena (se sanitiza automáticamente)',
    onInput: e => { state.spokenText = e.target.value; updatePreview(); }
  });
  const previewBox = el('div', {class: 'cine-prompt-box', hidden: mode === 'kid'});

  function updatePreview() {
    if (mode !== 'director') { previewBox.hidden = true; return; }
    previewBox.hidden = false;
    previewBox.textContent = compilePreviewPrompt({characters, ...state});
  }

  function startVoice() {
    const SpeechRec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    if (!SpeechRec) {
      voiceStatus.textContent = KID_COPY.voiceUnavailable;
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'es-MX';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      voiceStatus.textContent = KID_COPY.voiceListening;
      rec.onresult = ev => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        state.spokenText = transcript;
        textInput.value = transcript;
        voiceStatus.textContent = `✨ "${transcript}"`;
        updatePreview();
      };
      rec.onerror = () => { voiceStatus.textContent = KID_COPY.voiceUnavailable; };
      rec.start();
    } catch {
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
        voiceStatus.textContent = '🌟 ¡Escena agregada!';
        updatePreview();
      }
    })
  ]));

  updatePreview();
  return card;
}
