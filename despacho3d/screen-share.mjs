// M18-02 · «Ver contigo» Nivel 1: captura de 1 pestaña estrictamente de solo lectura visual.
// Retención K=1 en RAM, <= 1 fps (default 0.5 fps), JPEG <= 350 KB, 0 persistencia (0 localStorage, 0 descargas),
// 0 herramientas de clic/teclado. Auto-corte en track.onended, pagehide, case_switch, call_ended o clic humano DETENER.

export const SCREEN_SHARE_MAX_BYTES = 350 * 1024; // 350 KB
export const SCREEN_SHARE_MIN_FPS = 0.2;
export const SCREEN_SHARE_MAX_FPS = 1.0;
export const SCREEN_SHARE_DEFAULT_FPS = 0.5;
export const SCREEN_SHARE_DEFAULT_MAX_WIDTH = 1024;
export const SCREEN_SHARE_DEFAULT_QUALITY = 0.65;

export const DISPLAY_MEDIA_CONSTRAINTS = Object.freeze({
  video: Object.freeze({
    displaySurface: 'browser',
    frameRate: Object.freeze({ideal: 1, max: 2})
  }),
  audio: false,
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'exclude',
  preferCurrentTab: false
});

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function estimateBase64Bytes(b64) {
  if (typeof b64 !== 'string' || !b64) return 0;
  const pad = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

export function extractJpegBase64(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const prefix = 'data:image/jpeg;base64,';
  if (!dataUrl.toLowerCase().startsWith(prefix)) return null;
  const base64 = dataUrl.slice(prefix.length).replace(/\s+/g, '');
  if (!base64) return null;
  const bytes = estimateBase64Bytes(base64);
  if (bytes <= 0) return null;
  return {base64, bytes};
}

export function createScreenShareController({
  mediaDevices = globalThis.navigator?.mediaDevices || null,
  doc = globalThis.document || null,
  win = globalThis.window || null,
  onFrame = () => {},
  onStop = () => {},
  onState = () => {},
  fps = SCREEN_SHARE_DEFAULT_FPS,
  maxWidth = SCREEN_SHARE_DEFAULT_MAX_WIDTH,
  jpegQuality = SCREEN_SHARE_DEFAULT_QUALITY,
  maxBytes = SCREEN_SHARE_MAX_BYTES,
  createVideo = null,
  createCanvas = null,
  schedule = (fn, ms) => setInterval(fn, ms),
  cancel = id => clearInterval(id),
  now = Date.now
} = {}) {
  const effectiveFps = clampNumber(fps, SCREEN_SHARE_MIN_FPS, SCREEN_SHARE_MAX_FPS, SCREEN_SHARE_DEFAULT_FPS);
  const intervalMs = Math.max(1000, Math.round(1000 / effectiveFps));
  const effectiveMaxWidth = Math.round(clampNumber(maxWidth, 320, 1920, SCREEN_SHARE_DEFAULT_MAX_WIDTH));
  const effectiveQuality = clampNumber(jpegQuality, 0.3, 0.85, SCREEN_SHARE_DEFAULT_QUALITY);
  const effectiveMaxBytes = Math.min(SCREEN_SHARE_MAX_BYTES, Math.max(1024, Math.round(Number(maxBytes) || SCREEN_SHARE_MAX_BYTES)));

  let active = false;
  let starting = false;
  let stream = null;
  let videoTrack = null;
  let videoEl = null;
  let canvasEl = null;
  let timer = null;
  let pagehideBound = false;
  let lastCaptureMs = -Infinity;
  let framesSent = 0;
  let framesDroppedOversize = 0;
  let lastFrameMeta = null; // Metadata only; raw frame bytes are NEVER retained past K=1 dispatch
  let lastStopReason = null;
  let activeSessionId = null;
  let activeCaseId = null;
  let inFlightCapture = false;
  let startSeq = 0;

  const publish = () => {
    const snap = getState();
    try { onState(snap); } catch {}
    return snap;
  };

  function getState() {
    return {
      active,
      starting,
      fps: effectiveFps,
      interval_ms: intervalMs,
      max_width: effectiveMaxWidth,
      max_bytes: effectiveMaxBytes,
      frames_sent: framesSent,
      frames_dropped_oversize: framesDroppedOversize,
      retained_frames: lastFrameMeta ? 1 : 0,
      last_frame_bytes: lastFrameMeta?.bytes || 0,
      last_stop_reason: lastStopReason,
      session_id: activeSessionId,
      case_id: activeCaseId,
      read_only: true
    };
  }

  function handlePageHide() {
    if (active || starting) void stop('pagehide');
  }

  function releaseMediaResources() {
    if (timer !== null) {
      cancel(timer);
      timer = null;
    }
    if (pagehideBound && win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('pagehide', handlePageHide);
      pagehideBound = false;
    }
    if (videoTrack) {
      try { videoTrack.onended = null; } catch {}
      try { videoTrack.stop?.(); } catch {}
      videoTrack = null;
    }
    if (stream) {
      try {
        for (const tr of stream.getTracks?.() || []) {
          try { tr.onended = null; } catch {}
          try { tr.stop?.(); } catch {}
        }
      } catch {}
      stream = null;
    }
    if (videoEl) {
      try { videoEl.pause?.(); } catch {}
      try { videoEl.srcObject = null; } catch {}
      videoEl = null;
    }
    if (canvasEl) {
      try {
        canvasEl.width = 0;
        canvasEl.height = 0;
      } catch {}
      canvasEl = null;
    }
    lastFrameMeta = null;
    inFlightCapture = false;
  }

  async function captureFrame({force = false} = {}) {
    if (!active || !videoTrack || videoTrack.readyState === 'ended' || inFlightCapture) return false;
    const t = now();
    if (!force && t - lastCaptureMs < 1000) return false;

    const srcW = Number(videoEl?.videoWidth) || Number(videoTrack.getSettings?.()?.width) || effectiveMaxWidth;
    const srcH = Number(videoEl?.videoHeight) || Number(videoTrack.getSettings?.()?.height) || Math.round(effectiveMaxWidth * 0.625);
    if (srcW <= 0 || srcH <= 0) return false;

    const scale = srcW > effectiveMaxWidth ? effectiveMaxWidth / srcW : 1;
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));

    if (!canvasEl) {
      canvasEl = typeof createCanvas === 'function'
        ? createCanvas()
        : (doc && typeof doc.createElement === 'function' ? doc.createElement('canvas') : null);
    }
    if (!canvasEl || typeof canvasEl.toDataURL !== 'function') return false;

    inFlightCapture = true;
    try {
      canvasEl.width = outW;
      canvasEl.height = outH;
      const ctx = typeof canvasEl.getContext === 'function' ? canvasEl.getContext('2d') : null;
      if (ctx && typeof ctx.drawImage === 'function' && videoEl) {
        ctx.drawImage(videoEl, 0, 0, outW, outH);
      }

      let dataUrl = canvasEl.toDataURL('image/jpeg', effectiveQuality);
      let parsed = extractJpegBase64(dataUrl);
      if (parsed && parsed.bytes > effectiveMaxBytes) {
        // Retry once at lower quality before dropping
        dataUrl = canvasEl.toDataURL('image/jpeg', 0.45);
        parsed = extractJpegBase64(dataUrl);
      }
      dataUrl = null; // Drop dataUrl reference immediately

      if (!parsed || parsed.bytes > effectiveMaxBytes) {
        framesDroppedOversize += 1;
        publish();
        return false;
      }

      // K=1 metadata update (replace previous frame metadata immediately)
      lastCaptureMs = t;
      framesSent += 1;
      lastFrameMeta = {
        bytes: parsed.bytes,
        width: outW,
        height: outH,
        captured_at: t
      };
      publish();

      // Deliver current frame to caller without retaining base64 in controller RAM after callback
      const payload = {
        mimeType: 'image/jpeg',
        mime_type: 'image/jpeg',
        base64: parsed.base64,
        bytes: parsed.bytes,
        width: outW,
        height: outH,
        captured_at: t,
        session_id: activeSessionId,
        case_id: activeCaseId
      };
      parsed = null;
      await onFrame(payload);
      return true;
    } finally {
      inFlightCapture = false;
    }
  }

  async function start({sessionId = null, caseId = null} = {}) {
    if (active || starting) return false;
    if (!mediaDevices || typeof mediaDevices.getDisplayMedia !== 'function') {
      const err = new Error('screen_share_unavailable');
      err.code = 'screen_share_unavailable';
      throw err;
    }
    starting = true;
    const ownSeq = ++startSeq;
    lastStopReason = null;
    activeSessionId = sessionId;
    activeCaseId = caseId;
    publish();

    let captured = null;
    try {
      captured = await mediaDevices.getDisplayMedia({
        video: {displaySurface: 'browser', frameRate: {ideal: 1, max: 2}},
        audio: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'exclude',
        preferCurrentTab: false
      });

      // Immediately stop any stray audio track if a browser ignored audio: false
      for (const audioTrack of captured?.getAudioTracks?.() || []) {
        try { audioTrack.stop?.(); } catch {}
      }

      const vTrack = captured?.getVideoTracks?.()?.[0] || null;
      if (!vTrack || vTrack.readyState === 'ended') {
        throw Object.assign(new Error('screen_share_no_video_track'), {code: 'screen_share_no_video_track'});
      }

      // If stop() was invoked while user was still in the browser picker, abort cleanly
      if (!starting || ownSeq !== startSeq) {
        try { vTrack.stop?.(); } catch {}
        return false;
      }

      stream = captured;
      videoTrack = vTrack;
      videoTrack.onended = () => {
        if (active || starting) void stop('track_ended');
      };

      videoEl = typeof createVideo === 'function'
        ? createVideo()
        : (doc && typeof doc.createElement === 'function' ? doc.createElement('video') : null);
      if (videoEl) {
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.srcObject = stream;
        if (typeof videoEl.play === 'function') {
          await Promise.resolve(videoEl.play()).catch(() => {});
        }
      }

      // CW-17: Re-verify stop/ended state AFTER awaiting videoEl.play() before marking active=true.
      if (!starting || ownSeq !== startSeq || !stream || !videoTrack || videoTrack.readyState === 'ended') {
        starting = false;
        active = false;
        releaseMediaResources();
        publish();
        return false;
      }

      if (win && typeof win.addEventListener === 'function') {
        win.addEventListener('pagehide', handlePageHide, {once: true});
        pagehideBound = true;
      }

      active = true;
      starting = false;
      framesSent = 0;
      framesDroppedOversize = 0;
      lastCaptureMs = -Infinity;
      publish();

      // Capture first frame right away, then continue on bounded <= 1 fps cadence
      void captureFrame({force: true});
      timer = schedule(() => {
        void captureFrame();
      }, intervalMs);
      return true;
    } catch (error) {
      starting = false;
      if (captured) {
        for (const tr of captured.getTracks?.() || []) {
          try { tr.stop?.(); } catch {}
        }
      }
      releaseMediaResources();
      active = false;
      publish();
      throw error;
    }
  }

  async function stop(reason = 'user_stopped') {
    const wasActiveOrStarting = active || starting || Boolean(stream) || Boolean(videoTrack);
    startSeq++;
    active = false;
    starting = false;
    const stopReason = String(reason || 'user_stopped');
    lastStopReason = stopReason;
    const prevSessionId = activeSessionId;
    const prevCaseId = activeCaseId;
    activeSessionId = null;
    activeCaseId = null;
    releaseMediaResources();
    publish();
    if (wasActiveOrStarting) {
      try {
        await onStop(stopReason, {sessionId: prevSessionId, caseId: prevCaseId});
      } catch {}
    }
    return true;
  }

  return {
    start,
    stop,
    captureNow: () => captureFrame({force: true}),
    getVideoTrack: () => (active && videoTrack && videoTrack.readyState !== 'ended' ? videoTrack : null),
    getStream: () => (active ? stream : null),
    getState,
    dispose: () => void stop('disposed')
  };
}
