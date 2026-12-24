// M6-05 (R4 + Ataques #5/#15/#25) · YOD Cine — Cabina de Doblaje Familiar (3-2-1 real, AudioContext reutilizable, cancelación segura y tope 60s)
import {el, sanitizeMediaUrl} from '../lib/estudio-client-core.mjs';

export const SFX_PAD_CATALOG = Object.freeze([
  {id: 'aplausos', icon: '👏', label: 'Aplausos', freq: 523.25},
  {id: 'magia', icon: '✨', label: 'Magia', freq: 880},
  {id: 'boing', icon: '🤪', label: 'Boing', freq: 261.63},
  {id: 'risa', icon: '😂', label: 'Risa', freq: 659.25},
  {id: 'estrella', icon: '🌟', label: 'Estrella', freq: 1046.5}
]);

let sharedAudioCtx = null;

export function playSfxTone(freq = 523.25) {
  try {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume?.()?.catch?.(() => {});
    }
    const ctx = sharedAudioCtx;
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
    osc.onended = () => {
      osc.disconnect?.();
      gain.disconnect?.();
    };
    return true;
  } catch {
    return false;
  }
}

export function blobToDataUrl(blob) {
  if (!blob) return Promise.resolve(null);
  if (typeof FileReader === 'function') {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  }
  if (typeof blob.arrayBuffer === 'function' && typeof Buffer !== 'undefined') {
    return blob.arrayBuffer().then(ab => {
      const mime = String(blob.type || 'audio/webm').split(';')[0];
      return `data:${mime};base64,${Buffer.from(ab).toString('base64')}`;
    });
  }
  return Promise.resolve(null);
}

export async function uploadDubbingAudio({
  projectId,
  sceneId,
  expectedRevision = 1,
  audioDataUrl,
  mimeType = 'audio/webm',
  label = 'Voz familiar',
  apiBase = '',
  authToken = '',
  fetchImpl = globalThis.fetch
} = {}) {
  if (!apiBase || !projectId || !authToken || !audioDataUrl || typeof fetchImpl !== 'function') {
    return {ok: false, persisted: false, status: 'local_only'};
  }
  const resp = await fetchImpl(`${apiBase}/estudio/audio/dubbing`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`},
    body: JSON.stringify({
      projectId,
      sceneId,
      expectedRevision,
      audioDataUrl,
      mimeType,
      label
    })
  });
  if (!resp?.ok) return {ok: false, persisted: false, httpStatus: resp?.status || 0};
  const data = await resp.json();
  return {ok: Boolean(data?.ok), persisted: Boolean(data?.ok), track: data?.track || null, revision: data?.revision || null};
}

/**
 * Inicia grabación real de voz usando getUserMedia + MediaRecorder y garantiza
 * liberar todas las pistas del micrófono al detenerse o fallar.
 */
export async function startRealDubbingCapture({
  mediaDevices = globalThis.navigator?.mediaDevices,
  MediaRecorderImpl = globalThis.MediaRecorder,
  isCancelled = null,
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
  // R6 (M6-05): si se canceló o cambió de escena mientras se resolvía el permiso, apagar mic al instante.
  if (typeof isCancelled === 'function' && isCancelled()) {
    stopTracks();
    return {ok: false, code: 'cancelled_before_start'};
  }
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

/**
 * R5 (M6-05): Controlador de sesión de doblaje fuera de render().
 * Evita dejar micrófonos huérfanos si el usuario agrega una estampa o cambia de escena.
 */
export function createDubbingSessionController({
  mediaDevices = null,
  MediaRecorderImpl = null,
  countdownStepMs = 650,
  maxDurationMs = 60_000,
  onStateChange = null,
  onCaptured = null
} = {}) {
  let phase = 'idle'; // 'idle' | 'counting' | 'recording'
  let sceneId = null;
  let statusText = '';
  let countdownTimer = null;
  let maxDurationTimer = null;
  let activeCapture = null;
  let activeSession = null;
  let sessionToken = 0;

  function notify() {
    onStateChange?.({phase, sceneId, statusText});
  }

  function clearTimers() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    if (maxDurationTimer !== null) {
      clearTimeout(maxDurationTimer);
      maxDurationTimer = null;
    }
  }

  function resetIdle(message = '') {
    clearTimers();
    phase = 'idle';
    sceneId = null;
    activeCapture = null;
    activeSession = null;
    statusText = message;
    notify();
  }

  async function beginRecording(targetSceneId, sessionObj) {
    const md = mediaDevices || globalThis.navigator?.mediaDevices;
    const MR = MediaRecorderImpl || globalThis.MediaRecorder;
    const started = await startRealDubbingCapture({
      mediaDevices: md,
      MediaRecorderImpl: MR,
      isCancelled: () => sessionObj.cancelled || sessionObj.id !== sessionToken,
      onStopped: async ({blob, mimeType, chunkCount}) => {
        if (sessionObj.cancelled) return;
        clearTimers();
        if (sessionObj.id === sessionToken) {
          activeCapture = null;
          activeSession = null;
        }
        if (chunkCount <= 0) {
          if (sessionObj.id === sessionToken) resetIdle('No se capturó audio; intenta de nuevo.');
          return;
        }
        if (sessionObj.id === sessionToken) resetIdle('🎉 ¡Voz familiar guardada!');
        const audioDataUrl = await blobToDataUrl(blob);
        if (sessionObj.cancelled) return;
        const audioUrl = typeof URL?.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
        const payload = {
          label: 'Voz familiar',
          mimeType,
          sizeBytes: blob?.size ?? null,
          audioUrl,
          audioDataUrl,
          createdAt: new Date().toISOString()
        };
        onCaptured?.(targetSceneId, payload);
      }
    });
    if (sessionObj.cancelled || sessionObj.id !== sessionToken) {
      if (started.ok) started.stop?.();
      return {ok: false, code: 'cancelled_before_start'};
    }
    if (!started.ok) {
      resetIdle('No pudimos abrir el micrófono. Revisa el permiso o usa los botones de sonidos.');
      return {ok: false, code: started.code};
    }
    activeCapture = started;
    phase = 'recording';
    statusText = '🔴 Grabando tu voz… presiona Detener al terminar.';
    if (Number.isFinite(maxDurationMs) && maxDurationMs > 0) {
      maxDurationTimer = setTimeout(() => {
        if (activeSession === sessionObj && activeCapture) {
          const cap = activeCapture;
          activeCapture = null;
          cap.stop?.();
        }
      }, maxDurationMs);
    }
    notify();
    return {ok: true};
  }

  return {
    getSnapshot: () => ({phase, sceneId, statusText, isActive: phase !== 'idle'}),
    start(targetSceneId) {
      if (phase !== 'idle') return {ok: false, code: 'already_active'};
      const md = mediaDevices || globalThis.navigator?.mediaDevices;
      const MR = MediaRecorderImpl || globalThis.MediaRecorder;
      if (!md?.getUserMedia || typeof MR !== 'function') {
        statusText = 'Aquí puedes usar los botones de sonidos divertidos (micrófono no disponible).';
        notify();
        return {ok: false, code: 'microphone_unavailable'};
      }
      const sessionObj = {id: ++sessionToken, cancelled: false};
      activeSession = sessionObj;
      sceneId = targetSceneId;
      if (countdownStepMs <= 0) {
        phase = 'counting';
        statusText = 'Preparando micrófono…';
        notify();
        return beginRecording(targetSceneId, sessionObj);
      }
      phase = 'counting';
      let count = 3;
      statusText = `Cuenta regresiva: ${count}…`;
      notify();
      countdownTimer = setInterval(async () => {
        if (sessionObj.cancelled || sessionObj.id !== sessionToken) {
          clearTimers();
          return;
        }
        count -= 1;
        if (count > 0) {
          statusText = `Cuenta regresiva: ${count}…`;
          notify();
          return;
        }
        clearTimers();
        await beginRecording(targetSceneId, sessionObj);
      }, countdownStepMs);
      return {ok: true, counting: true};
    },
    stop() {
      clearTimers();
      if (activeCapture) {
        const cap = activeCapture;
        activeCapture = null;
        cap.stop?.();
        return true;
      }
      if (activeSession) activeSession.cancelled = true;
      sessionToken += 1;
      if (phase !== 'idle') {
        resetIdle('');
        return true;
      }
      return false;
    },
    cancelAndRelease() {
      if (activeSession) {
        activeSession.cancelled = true;
        activeSession = null;
      }
      sessionToken += 1;
      clearTimers();
      if (activeCapture) {
        const cap = activeCapture;
        activeCapture = null;
        cap.stop?.();
      }
      phase = 'idle';
      sceneId = null;
      statusText = '';
    }
  };
}

export function renderDubbingBooth({scene, mode, apiBase = '', sessionController = null, onSfxEvent, onDubbingSaved}) {
  const card = el('section', {class: 'cine-card'});
  const snap = sessionController?.getSnapshot?.() || {phase: 'idle', statusText: ''};
  const statusEl = el('div', {class: 'cine-muted', 'aria-live': 'polite', text: snap.statusText || ''});
  const tracks = Array.isArray(scene?.dubbingTracks) ? scene.dubbingTracks : [];
  let localCounting = false;
  let localCapture = null;

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? '🎙️ ¡Haz la voz y sonidos!' : '🎙️ Cabina de Doblaje 3-2-1 y Caja SFX (music ducking)'}),
    el('span', {class: 'cine-badge', text: '🔒 Solo familia'})
  ]));

  const stopBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ghost',
    hidden: snap.phase !== 'recording',
    text: '⏹️ Detener',
    onClick: () => {
      if (sessionController) {
        sessionController.stop();
        return;
      }
      localCapture?.stop?.();
      localCapture = null;
      stopBtn.hidden = true;
      recBtn.disabled = false;
    }
  });

  const recBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--cta',
    disabled: snap.phase !== 'idle',
    text: '🎙️ Grabar voz (3 · 2 · 1)',
    onClick: () => {
      if (sessionController) {
        if (scene) sessionController.start(scene.id);
        return;
      }
      if (localCounting || localCapture) return;
      if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof globalThis.MediaRecorder !== 'function') {
        statusEl.textContent = 'Aquí puedes usar los botones de sonidos divertidos (micrófono no disponible).';
        return;
      }
      localCounting = true;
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
        localCounting = false;
        const started = await startRealDubbingCapture({
          onStopped: async ({blob, mimeType, chunkCount}) => {
            if (chunkCount <= 0) {
              statusEl.textContent = 'No se capturó audio; intenta de nuevo.';
              return;
            }
            const audioDataUrl = await blobToDataUrl(blob);
            const audioUrl = typeof URL?.createObjectURL === 'function' ? URL.createObjectURL(blob) : null;
            statusEl.textContent = '🎉 ¡Voz familiar guardada!';
            if (scene) {
              onDubbingSaved?.(scene.id, {
                label: 'Voz familiar',
                mimeType,
                sizeBytes: blob?.size ?? null,
                audioUrl,
                audioDataUrl,
                createdAt: new Date().toISOString()
              });
            }
          }
        });
        if (!started.ok) {
          recBtn.disabled = false;
          statusEl.textContent = 'No pudimos abrir el micrófono. Revisa el permiso o usa los botones de sonidos.';
          return;
        }
        localCapture = started;
        stopBtn.hidden = false;
        statusEl.textContent = '🔴 Grabando tu voz… presiona Detener al terminar.';
      }, 650);
    }
  });

  card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [recBtn, stopBtn, statusEl]));

  if (tracks.length) {
    card.appendChild(el('div', {class: 'cine-row', style: 'margin-bottom:12px;flex-direction:column;align-items:stretch;'}, tracks.map(tr => {
      const rawSrc = tr.audioUrl || tr.audioDataUrl || tr.mediaUrl || '';
      const src = sanitizeMediaUrl(rawSrc, {allowDataAudio: true, apiBase});
      return el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
        el('span', {class: 'cine-pill', text: `🎙️ ${tr.label || 'Voz familiar'}`}),
        src ? el('audio', {controls: true, src, preload: 'metadata'}) : el('span', {class: 'cine-muted', text: 'Audio guardado'})
      ]);
    })));
  }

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
