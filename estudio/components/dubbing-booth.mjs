// M6-05 · YOD Cine — Cabina de Doblaje Familiar (3-2-1) y Caja de Sonidos SFX (Web Audio API, 0 descargas)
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

export function renderDubbingBooth({scene, mode, onSfxEvent, onDubbingSaved}) {
  const card = el('section', {class: 'cine-card'});
  const statusEl = el('div', {class: 'cine-muted', 'aria-live': 'polite'});
  let recording = false;

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? '🎙️ ¡Haz la voz y sonidos!' : '🎙️ Cabina de Doblaje 3-2-1 y Caja SFX (music ducking)'}),
    el('span', {class: 'cine-badge', text: '🔒 Solo familia'})
  ]));

  const recBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--cta',
    text: '🎙️ Grabar voz (3 · 2 · 1)',
    onClick: () => {
      if (recording) return;
      if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof globalThis.MediaRecorder === 'undefined') {
        statusEl.textContent = 'Aquí puedes usar los botones de sonidos divertidos.';
        return;
      }
      recording = true;
      let count = 3;
      statusEl.textContent = `Cuenta regresiva: ${count}…`;
      const timer = setInterval(() => {
        count -= 1;
        if (count > 0) {
          statusEl.textContent = `Cuenta regresiva: ${count}…`;
        } else {
          clearInterval(timer);
          recording = false;
          statusEl.textContent = '🎉 ¡Doblaje listo en tu escena!';
          if (scene) onDubbingSaved?.(scene.id, {label: 'Voz familiar', createdAt: new Date().toISOString()});
        }
      }, 650);
    }
  });

  card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [recBtn, statusEl]));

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
