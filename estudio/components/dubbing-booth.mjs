// M6-05 (R4) · YOD Cine — Cabina de Doblaje Familiar (3-2-1 real con MediaRecorder, persistencia HTTP y reproducción <audio>)
import {SFX} from '../lib/sound-kit.mjs';

export const SFX_PAD_CATALOG = SFX;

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
  onStateChange = null,
  onCaptured = null
} = {}) {
  let phase = 'idle'; // 'idle' | 'counting' | 'recording'
  let sceneId = null;
  let statusText = '';
  let countdownTimer = null;
  let activeCapture = null;
  let sessionToken = 0;

  function notify() {
    onStateChange?.({phase, sceneId, statusText});
  }

  function clearTimer() {
    if (countdownTimer !== null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function resetIdle(message = '') {
    clearTimer();
    phase = 'idle';
    sceneId = null;
    activeCapture = null;
    statusText = message;
    notify();
  }

  async function beginRecording(targetSceneId, myToken) {
    const md = mediaDevices || globalThis.navigator?.mediaDevices;
    const MR = MediaRecorderImpl || globalThis.MediaRecorder;
    const started = await startRealDubbingCapture({
      mediaDevices: md,
      MediaRecorderImpl: MR,
      isCancelled: () => myToken !== sessionToken,
      onStopped: async ({blob, mimeType, chunkCount}) => {
        activeCapture = null;
        if (chunkCount <= 0) {
          resetIdle('No se capturó audio; intenta de nuevo.');
          return;
        }
        resetIdle('Voz guardada.');
        const audioDataUrl = await blobToDataUrl(blob);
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
    if (myToken !== sessionToken) {
      if (started.ok) started.stop?.();
      return {ok: false, code: 'cancelled_before_start'};
    }
    if (!started.ok) {
      resetIdle('No se pudo abrir el micrófono. Permítelo en el candado de la barra de direcciones y vuelve a grabar.');
      return {ok: false, code: started.code};
    }
    activeCapture = started;
    phase = 'recording';
    statusText = 'Grabando. Toca Detener al terminar.';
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
        statusText = 'Este equipo no tiene micrófono disponible.';
        notify();
        return {ok: false, code: 'microphone_unavailable'};
      }
      const myToken = ++sessionToken;
      sceneId = targetSceneId;
      if (countdownStepMs <= 0) {
        phase = 'counting';
        statusText = 'Preparando micrófono…';
        notify();
        return beginRecording(targetSceneId, myToken);
      }
      phase = 'counting';
      let count = 3;
      statusText = String(count);
      notify();
      countdownTimer = setInterval(async () => {
        if (myToken !== sessionToken) {
          clearTimer();
          return;
        }
        count -= 1;
        if (count > 0) {
          statusText = String(count);
          notify();
          return;
        }
        clearTimer();
        await beginRecording(targetSceneId, myToken);
      }, countdownStepMs);
      return {ok: true, counting: true};
    },
    stop() {
      sessionToken += 1;
      clearTimer();
      if (activeCapture) {
        const cap = activeCapture;
        activeCapture = null;
        cap.stop?.();
        return true;
      }
      if (phase !== 'idle') {
        resetIdle('');
        return true;
      }
      return false;
    },
    cancelAndRelease() {
      sessionToken += 1;
      clearTimer();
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

