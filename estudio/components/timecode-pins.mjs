// M6-06 (R4) · YOD Cine — Stickers de reacción en timecodeMs real (Modo Niño) y Chinches por mm:ss.ms (Modo Director)
import {el} from '../lib/estudio-client-core.mjs';

export const REACTION_STICKERS = Object.freeze(['⭐', '🔥', '😂', '❤️', '😮']);

export function formatTimecodeMs(ms = 0) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const millis = safe % 1000;
  const totalSec = Math.floor(safe / 1000);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createReactionStickerPin({sticker, timecodeMs = 0} = {}) {
  return {
    id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'sticker',
    sticker,
    timecodeMs: Math.max(0, Math.round(Number(timecodeMs) || 0)),
    status: 'abierta'
  };
}

export function renderTimecodePins({
  scene,
  mode,
  currentTimecodeMs = 0,
  getCurrentTimecodeMs = null,
  getPlaybackPosition = null,
  onAddPin,
  onTogglePinStatus
}) {
  const card = el('section', {class: 'cine-card'});
  if (!scene) return el('div', {hidden: true});
  const pins = Array.isArray(scene.pins) ? scene.pins : [];

  const readPlaybackPos = () => {
    if (typeof getPlaybackPosition === 'function') {
      const pos = getPlaybackPosition();
      return {
        sceneId: pos?.sceneId || scene.id,
        timecodeMs: Math.max(0, Math.round(Number(pos?.timecodeMs) || 0))
      };
    }
    const val = typeof getCurrentTimecodeMs === 'function' ? getCurrentTimecodeMs() : currentTimecodeMs;
    return {
      sceneId: scene.id,
      timecodeMs: Math.max(0, Math.round(Number(val) || 0))
    };
  };

  card.appendChild(el('h2', {
    style: 'margin:0 0 10px;font-family:var(--font-display);',
    text: mode === 'kid' ? '⭐ ¡Pon una estampa!' : `📍 Chinches por tiempo exacto (${pins.length})`
  }));

  // Stickers táctiles gigantes para niños (capturan sceneId y timecodeMs reales de reproducción)
  card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, REACTION_STICKERS.map(sticker =>
    el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--ghost',
      text: sticker,
      'aria-label': `Reacción ${sticker}`,
      onClick: () => {
        const pos = readPlaybackPos();
        onAddPin?.(pos.sceneId, createReactionStickerPin({sticker, timecodeMs: pos.timecodeMs}));
      }
    })
  )));

  if (mode === 'director') {
    const tcInput = el('input', {
      class: 'cine-input',
      style: 'width:130px;',
      placeholder: 'ms (ej. 3500)',
      type: 'number',
      min: '0',
      value: String(readPlaybackPos().timecodeMs)
    });
    const noteInput = el('input', {class: 'cine-input', style: 'flex:1;min-width:180px;', placeholder: 'Nota técnica en ese instante…'});
    card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [
      tcInput,
      noteInput,
      el('button', {
        type: 'button',
        class: 'cine-btn cine-btn--gold',
        text: '+ Chinche',
        onClick: () => {
          const text = noteInput.value.trim();
          if (!text) return;
          const pos = readPlaybackPos();
          onAddPin?.(pos.sceneId, {
            id: `pin-${Date.now()}`,
            kind: 'director_pin',
            note: text,
            timecodeMs: Math.max(0, Number(tcInput.value) || pos.timecodeMs),
            status: 'abierta'
          });
          noteInput.value = '';
        }
      })
    ]));
  }

  if (pins.length) {
    card.appendChild(el('div', {class: 'cine-row'}, pins.map(pin =>
      el('button', {
        type: 'button',
        class: 'cine-pill',
        text: pin.kind === 'sticker'
          ? (mode === 'kid' ? pin.sticker : `${pin.sticker} ${formatTimecodeMs(pin.timecodeMs)}`)
          : `${pin.status === 'resuelta' ? '✅' : '📍'} ${formatTimecodeMs(pin.timecodeMs)} · ${pin.note || ''}`,
        onClick: () => { if (mode === 'director') onTogglePinStatus?.(scene.id, pin.id); }
      })
    )));
  }

  return card;
}
