// M6-05 (endurecido Ola 3) · YOD Cine — Cabina de Doblaje Familiar (3-2-1 real con MediaRecorder) y Caja de Sonidos SFX
import {el} from '../lib/estudio-client-core.mjs';

export const SFX_PAD_CATALOG = Object.freeze([
  {id: 'aplausos', icon: '👏', label: 'Aplausos', freq: 523.25},
  {id: 'magia', icon: '✨', label: 'Magia', freq: 880},
  {id: 'boing', icon: '🤪', label: 'Boing', freq: 261.63},
  {id: 'risa', icon: '😂', label: 'Risa', freq: 659.25},
  {id: 'estrella', icon: '🌟', label: 'Estrella', freq: 1046.5}
]);

export function playSfxTone(freq = 523.25) {
  try {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.4, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
    setTimeout(() => { ctx.close?.(); }, 350);
    return true;
  } catch {
    return false;
  }
}

/**
 * Inicia grabación real de voz usando getUserMedia + MediaRecorder y garantiza
 * liberar todas las pistas del micrófono al detenerse o fallar.
 */
export async function startRealDubbingCapture({
  mediaDevices = globalThis.navigator?.mediaDevices,
  MediaRecorderImpl = globalThis.MediaRecorder,
  onStopped = null
} = {}) {
  if (!mediaDevices?.getUserMedia || typeof MediaRecorderImpl !== 'function') {
    return {ok: false, code: 'microphone_unavailable'};
  }
  let stream;
  try {
    stream = await mediaDevices.getUserMedia({audio: true});
  } catch {
    return {ok: false, code: 'microphone_permission_denied'};
  }
  const stopTracks = () => {
    try {
      for (const track of (stream?.getTracks?.() || [])) track.stop?.();
    } catch {}
  };
  try {
    const chunks = [];
    const recorder = new MediaRecorderImpl(stream);
    recorder.ondataavailable = e => {
      if (e?.data && (e.data.size === undefined || e.data.size > 0)) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stopTracks();
      const mimeType = recorder.mimeType || 'audio/webm';
      const blob = typeof Blob === 'function' ? new Blob(chunks, {type: mimeType}) : {chunks, type: mimeType};
      onStopped?.({blob, mimeType, chunkCount: chunks.length});
    };
    recorder.start?.();
    return {
      ok: true,
      stop() {
        try {
          if (recorder.state !== 'inactive') recorder.stop?.();
          else stopTracks();
        } catch {
          stopTracks();
        }
      }
    };
  } catch {
    stopTracks();
    return {ok: false, code: 'recorder_init_failed'};
  }
}

export function renderDubbingBooth({scene, mode, onSfxEvent, onDubbingSaved}) {
  const card = el('section', {class: 'cine-card'});
  const statusEl = el('div', {class: 'cine-muted', 'aria-live': 'polite'});
  let counting = false;
  let activeCapture = null;

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? '🎙️ ¡Haz la voz y sonidos!' : '🎙️ Cabina de Doblaje 3-2-1 y Caja SFX (music ducking)'}),
    el('span', {class: 'cine-badge', text: '🔒 Solo familia'})
  ]));

  const stopBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    hidden: true,
    text: '⏹️ Detener',
    onClick: () => {
      activeCapture?.stop?.();
      activeCapture = null;
      stopBtn.hidden = true;
      recBtn.disabled = false;
    }
  });

  const recBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--cta',
    text: '🎙️ Grabar voz (3 · 2 · 1)',
    onClick: () => {
      if (counting || activeCapture) return;
      if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof globalThis.MediaRecorder !== 'function') {
        statusEl.textContent = 'Aquí puedes usar los botones de sonidos divertidos (micrófono no disponible).';
        return;
      }
      counting = true;
      recBtn.disabled = true;
      let count = 3;
      statusEl.textContent = `Cuenta regresiva: ${count}…`;
      const timer = setInterval(async () => {
        count -= 1;
        if (count > 0) {
          statusEl.textContent = `Cuenta regresiva: ${count}…`;
          return;
        }
        clearInterval(timer);
        counting = false;
        const started = await startRealDubbingCapture({
          onStopped: ({blob, mimeType, chunkCount}) => {
            statusEl.textContent = chunkCount > 0
              ? '🎉 ¡Voz familiar grabada!'
              : 'No se capturó audio; intenta de nuevo.';
            if (scene && chunkCount > 0) {
              onDubbingSaved?.(scene.id, {label: 'Voz familiar', mimeType, blob, createdAt: new Date().toISOString()});
            }
          }
        });
        if (!started.ok) {
          recBtn.disabled = false;
          statusEl.textContent = 'No pudimos abrir el micrófono. Revisa el permiso o usa los botones de sonidos.';
          return;
        }
        activeCapture = started;
        stopBtn.hidden = false;
        statusEl.textContent = '🔴 Grabando tu voz… presiona Detener al terminar.';
      }, 650);
    }
  });

  card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [recBtn, stopBtn, statusEl]));

  const padRow = el('div', {class: 'cine-grid'}, SFX_PAD_CATALOG.map(sfx =>
    el('button', {
      type: 'button',
      class: 'cine-stamp',
      onClick: () => {
        playSfxTone(sfx.freq);
        statusEl.textContent = `${sfx.icon} ¡${sfx.label}!`;
        onSfxEvent?.({sceneId: scene?.id || null, sfxId: sfx.id, label: sfx.label});
      }
    }, [
      el('span', {class: 'icon', text: sfx.icon}),
      el('span', {text: sfx.label})
    ])
  ));
  card.appendChild(padRow);
  return card;
}
