import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  createScreenShareController,
  SCREEN_SHARE_MAX_BYTES,
  SCREEN_SHARE_MAX_FPS
} from '../despacho3d/screen-share.mjs';
import {createLiveVoice} from '../despacho3d/live-voice.mjs';
import {createModelSelector} from '../despacho3d/model-selector.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tick = () => new Promise(resolve => setImmediate(resolve));

function makeSyntheticJpegDataUrl(byteSize = 2048) {
  const b64 = Buffer.alloc(byteSize, 0x43).toString('base64');
  return 'data:image/jpeg;base64,' + b64;
}

// ============================================================================
// 1. screen-share.mjs: getDisplayMedia constraints, <= 1 fps, <= 350 KB, K=1 RAM,
//    0 localStorage/downloads, 0 click/keyboard tools, auto-cut triggers
// ============================================================================
test('1. screen-share.mjs: restricciones getDisplayMedia, cadencia <=1 fps, <=350 KB, K=1 RAM y cero herramientas clic/teclado', async () => {
  const constraintsLog = [];
  const frames = [];
  const stops = [];
  const states = [];
  const intervals = new Map();
  let nextTimerId = 1;
  let clock = 1_760_300_000_000;

  let videoTrack;
  let strayAudioTrack;
  let lastCanvas;
  let pagehideListeners = [];
  const fakeWin = {
    addEventListener(type, fn) { if (type === 'pagehide') pagehideListeners.push(fn); },
    removeEventListener(type, fn) { if (type === 'pagehide') pagehideListeners = pagehideListeners.filter(x => x !== fn); }
  };

  let currentFrameBytes = 4096;
  const ctrl = createScreenShareController({
    mediaDevices: {
      async getDisplayMedia(constraints) {
        constraintsLog.push(constraints);
        videoTrack = {
          kind: 'video',
          readyState: 'live',
          stops: 0,
          onended: null,
          getSettings: () => ({width: 1920, height: 1080}),
          stop() { this.stops++; this.readyState = 'ended'; }
        };
        strayAudioTrack = {
          kind: 'audio',
          readyState: 'live',
          stops: 0,
          stop() { this.stops++; this.readyState = 'ended'; }
        };
        return {
          getVideoTracks: () => [videoTrack],
          getAudioTracks: () => [strayAudioTrack],
          getTracks: () => [videoTrack, strayAudioTrack]
        };
      }
    },
    win: fakeWin,
    fps: 5, // Attempt > 1 fps -> MUST clamp strictly to <= 1 fps!
    maxWidth: 1024,
    jpegQuality: 0.65,
    now: () => clock,
    schedule: (fn, ms) => { const id = nextTimerId++; intervals.set(id, {fn, ms}); return id; },
    cancel: id => intervals.delete(id),
    createVideo: () => ({muted: false, playsInline: false, srcObject: null, videoWidth: 1920, videoHeight: 1080, play: async () => {}, pause() {}}),
    createCanvas: () => {
      lastCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({drawImage() {}}),
        toDataURL(mime, quality) {
          assert.equal(mime, 'image/jpeg');
          const size = quality < 0.5 && currentFrameBytes > SCREEN_SHARE_MAX_BYTES ? currentFrameBytes : currentFrameBytes;
          return makeSyntheticJpegDataUrl(size);
        }
      };
      return lastCanvas;
    },
    onFrame: async f => { frames.push(f); },
    onStop: async (reason, meta) => { stops.push({reason, meta}); },
    onState: s => { states.push(s); }
  });

  // Zero click/keyboard methods exposed
  assert.equal(typeof ctrl.click, 'undefined');
  assert.equal(typeof ctrl.type, 'undefined');
  assert.equal(typeof ctrl.pressKey, 'undefined');
  assert.equal(ctrl.getState().read_only, true);
  assert.equal(ctrl.getState().fps, SCREEN_SHARE_MAX_FPS, 'fps clamped to max 1.0');
  assert.ok(ctrl.getState().interval_ms >= 1000, 'interval >= 1000ms enforces <= 1 fps');

  // Start screen share -> verify exact getDisplayMedia single-tab read-only constraints
  assert.equal(await ctrl.start({sessionId: 'sess-1', caseId: 'caso-A'}), true);
  await tick();
  assert.deepEqual(constraintsLog[0], {
    video: {displaySurface: 'browser', frameRate: {ideal: 1, max: 2}},
    audio: false,
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'exclude',
    preferCurrentTab: false
  });
  assert.equal(strayAudioTrack.stops, 1, 'Stray audio track stopped immediately');
  assert.equal(frames.length, 1, 'Initial frame captured');
  assert.equal(frames[0].mime_type, 'image/jpeg');
  assert.equal(frames[0].width, 1024, 'Scaled down proportionally to maxWidth=1024');
  assert.equal(frames[0].height, 576);
  assert.equal(ctrl.getState().retained_frames, 1, 'K=1 metadata in RAM');

  // Timer interval tick before 1000ms -> rate guard skips frame (<= 1 fps)
  clock += 400;
  const scheduled = [...intervals.values()][0];
  assert.ok(scheduled.ms >= 1000);
  scheduled.fn();
  await tick();
  assert.equal(frames.length, 1, 'Skipped frame under 1000ms interval');

  // Oversized frame (> 350 KB) -> dropped without emitting
  clock += 1100;
  currentFrameBytes = SCREEN_SHARE_MAX_BYTES + 2048;
  scheduled.fn();
  await tick();
  assert.equal(frames.length, 1, 'Oversized frame (>350 KB) rejected');
  assert.equal(ctrl.getState().frames_dropped_oversize, 1);

  // Valid frame after >= 1000ms -> accepted, overwrites K=1 slot
  clock += 1100;
  currentFrameBytes = 8192;
  scheduled.fn();
  await tick();
  assert.equal(frames.length, 2);
  assert.equal(ctrl.getState().retained_frames, 1, 'Still strictly K=1');
  assert.equal(ctrl.getState().last_frame_bytes, 8192);

  // Auto-cut on track.onended -> clears canvas & RAM immediately
  videoTrack.onended();
  await tick();
  assert.equal(ctrl.getState().active, false);
  assert.equal(ctrl.getState().retained_frames, 0, 'RAM purged on track.onended');
  assert.equal(lastCanvas.width, 0, 'Canvas zeroed on stop');
  assert.equal(lastCanvas.height, 0);
  assert.equal(stops.at(-1).reason, 'track_ended');
  assert.equal(intervals.size, 0);

  // Restart & verify auto-cut on case_switch, call_ended, and pagehide
  currentFrameBytes = 2048;
  await ctrl.start({sessionId: 'sess-2', caseId: 'caso-A'});
  await ctrl.stop('case_switch');
  assert.equal(ctrl.getState().active, false);
  assert.equal(stops.at(-1).reason, 'case_switch');

  await ctrl.start({sessionId: 'sess-3', caseId: 'caso-B'});
  await ctrl.stop('call_ended');
  assert.equal(stops.at(-1).reason, 'call_ended');

  await ctrl.start({sessionId: 'sess-4', caseId: 'caso-B'});
  assert.equal(pagehideListeners.length, 1);
  pagehideListeners[0]();
  await tick();
  assert.equal(ctrl.getState().active, false);
  assert.equal(stops.at(-1).reason, 'pagehide');

  // Verify executable code has ZERO localStorage, sessionStorage, download links or click/type automation
  const srcNoComments = readFileSync(join(ROOT, 'despacho3d', 'screen-share.mjs'), 'utf8')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(srcNoComments, /localStorage|sessionStorage|createObjectURL|\.download\s*=/);
});

// ============================================================================
// 2. live-voice.mjs: model selection forwarding, WebRTC + WebSocket transports,
//    optional WebRTC video track, /voice/screen-frame & /voice/screen-stop, auto-cut
// ============================================================================
test('2. live-voice.mjs: envía selección M18-01 en /voice/session, soporta WebRTC + WebSocket (Gemini Live), video track opcional y auto-corte pantalla', async () => {
  const calls = [];
  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
  let peer;
  class FakePeer {
    constructor() {
      peer = this;
      this.connectionState = 'connected';
      this.iceGatheringState = 'complete';
      this.addedTracks = [];
      this.removedSenders = [];
      this.channel = {readyState: 'open', sent: [], send(raw) { this.sent.push(JSON.parse(raw)); }, close() {}};
    }
    createDataChannel() { return this.channel; }
    addTrack(track, stream) {
      const sender = {track, stream};
      this.addedTracks.push(sender);
      return sender;
    }
    removeTrack(sender) { this.removedSenders.push(sender); }
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\noffer-m18'}; }
    async setLocalDescription(v) { this.localDescription = v; }
    async setRemoteDescription(v) { this.remoteDescription = v; }
    close() { this.closed = true; }
  }

  let selectedVoice = {
    voice_live: 'openai:gpt-live-1.2',
    delegated: 'google:gemini-3.8-flash',
    speech_eagerness: 'high',
    screen_frames_supported: true,
    experimental: false,
    language_note: ''
  };
  let nextSessionResponse = () => ({
    ok: true,
    mode: 'basic',
    session: {id: 'live-m18-webrtc'},
    transport: {type: 'webrtc', sdp: 'v=0\r\nanswer-m18'},
    model: {canonical_id: 'openai:gpt-live-1.2', provider: 'openai', model: 'gpt-live-1.2', delegation_mode: 'client', delegated_model: 'google:gemini-3.8-flash'},
    screen_share_supported: true
  });

  const screenTrack = {kind: 'video', readyState: 'live', stops: 0, onended: null, getSettings: () => ({width: 1024, height: 640}), stop() { this.stops++; this.readyState = 'ended'; }};
  const screenStream = {getVideoTracks: () => [screenTrack], getAudioTracks: () => [], getTracks: () => [screenTrack]};
  let screenTimer = null;
  class MinimalAudioCtx {
    constructor(opts = {}) { this.sampleRate = opts.sampleRate || 16000; this.state = 'running'; this.destination = {}; }
    createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
    createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
    async resume() { this.state = 'running'; }
    async close() { this.closed = true; }
  }

  const voice = createLiveVoice({
    audio: {srcObject: null, pause() {}, play: async () => {}},
    Peer: FakePeer,
    AudioCtx: MinimalAudioCtx,
    media: {
      getUserMedia: async () => audioStream,
      getDisplayMedia: async () => { screenTrack.readyState = 'live'; return screenStream; }
    },
    getVoiceModelSelection: () => selectedVoice,
    screenShareOptions: {
      schedule: fn => { screenTimer = fn; return 1; },
      cancel: () => { screenTimer = null; },
      createVideo: () => ({muted: true, playsInline: true, srcObject: null, videoWidth: 1024, videoHeight: 640, play: async () => {}, pause() {}}),
      createCanvas: () => ({width: 0, height: 0, getContext: () => ({drawImage() {}}), toDataURL: () => makeSyntheticJpegDataUrl(1024)})
    },
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'B'.repeat(30) + '.' + 'b'.repeat(64),
      endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000
    }),
    fetchImpl: async (url, options) => {
      if (url.includes('/voice/gemini-stream')) {
        calls.push({url, method: options?.method || 'GET', body: null});
        return {ok: true, status: 200, body: new ReadableStream({start() {}})};
      }
      const parsedBody = options?.body ? JSON.parse(options.body) : null;
      calls.push({url, body: parsedBody});
      if (url.endsWith('/voice/session')) return {ok: true, json: async () => nextSessionResponse()};
      if (url.endsWith('/voice/screen-frame')) return {ok: true, json: async () => ({ok: true, retained_frames: 1, forwarded: true})};
      if (url.endsWith('/voice/screen-stop')) return {ok: true, json: async () => ({ok: true, active: false, retained_frames: 0})};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  // 2a) OpenAI WebRTC gpt-live-1.2 with cross-provider delegation & speech_eagerness='high'
  assert.equal(await voice.start('caso-m18'), true);
  const sessCall = calls.find(c => c.url.endsWith('/voice/session'));
  assert.equal(sessCall.body.voice_model_id, 'openai:gpt-live-1.2');
  assert.equal(sessCall.body.delegation_model_id, 'google:gemini-3.8-flash');
  assert.equal(sessCall.body.speech_eagerness, 'high');
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  assert.equal(voice.snapshot().phase, 'listening');
  assert.equal(voice.snapshot().transport_type, 'webrtc');

  // Start screen share -> sends JPEG frames via /voice/screen-frame without orphaned mid-call peer.addTrack() (no broken SDP renegotiation)
  assert.equal(await voice.startScreenShare(), true);
  await tick();
  assert.equal(voice.snapshot().screen_share_active, true);
  assert.equal(peer.addedTracks.some(s => s.track === screenTrack), false, 'Screen share travels via /voice/screen-frame without unnegotiated WebRTC addTrack');
  const frameCall = calls.find(c => c.url.endsWith('/voice/screen-frame'));
  assert.ok(frameCall, 'POST /voice/screen-frame sent');
  assert.equal(frameCall.body.session_id, 'live-m18-webrtc');
  assert.equal(frameCall.body.mime_type, 'image/jpeg');

  // Stop voice call -> auto-stops screen share & posts /voice/screen-stop (no zombie WebRTC video sender to remove)
  const stopping = voice.stop();
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping;
  assert.equal(voice.snapshot().screen_share_active, false);
  assert.equal(peer.removedSenders.length, 0, 'No orphaned WebRTC video sender was attached');
  const screenStopCall = calls.find(c => c.url.endsWith('/voice/screen-stop'));
  assert.ok(screenStopCall, 'POST /voice/screen-stop called on call_ended');
  assert.equal(screenStopCall.body.reason, 'call_ended');

  // 2b) Gemini Live WebSocket (gemini-live-duplex-1 experimental)
  calls.length = 0;
  selectedVoice = {
    voice_live: 'google:gemini-live-duplex-1',
    delegated: 'openai:gpt-6.1-terra',
    speech_eagerness: 'medium',
    screen_frames_supported: true,
    experimental: true,
    language_note: 'Experimental · optimizado principalmente en inglés'
  };
  nextSessionResponse = () => ({
    ok: true,
    mode: 'basic',
    session: {id: 'gemini-live:duplex-1'},
    transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
    model: {canonical_id: 'google:gemini-live-duplex-1', provider: 'google', model: 'gemini-live-duplex-1', experimental: true, language_note: 'Optimizado principalmente en inglés'},
    screen_share_supported: true
  });

  assert.equal(await voice.start('caso-m18'), true);
  await tick();
  const wsSessCall = calls.find(c => c.url.endsWith('/voice/session'));
  assert.equal(wsSessCall.body.voice_model_id, 'google:gemini-live-duplex-1');
  assert.equal(wsSessCall.body.sdp, undefined, 'Gemini WebSocket skips WebRTC SDP offer');
  assert.equal(voice.snapshot().phase, 'listening');
  assert.equal(voice.snapshot().transport_type, 'websocket');
  assert.equal(voice.snapshot().experimental, true);
  assert.match(voice.snapshot().language_note, /Experimental.*ingl[eé]s/i);
  await voice.stop();
  assert.equal(voice.snapshot().phase, 'idle');
  assert.equal(voice.snapshot().finalized, true);
});

// ============================================================================
// 3. UI wiring in live-voice-core.mjs, live-voice.css, model-selector.mjs
//    + 0/22 PR #398 files touched + despacho3d/agents.js intact (470 B)
// ============================================================================
test('3. Cableado UI (píldora roja DETENER, botón compartir, nota experimental, auto-corte), 0 archivos PR #398 y agents.js 470 B', () => {
  // Check model-selector voice selection metadata for experimental duplex model
  const sel = createModelSelector({doc: null, host: null});
  const defVoice = sel.getVoiceSelection();
  assert.equal(defVoice.voice_live, 'openai:gpt-live-1.2');
  assert.equal(defVoice.delegated, 'openai:gpt-6.1-terra');
  assert.equal(defVoice.speech_eagerness, 'medium');
  assert.equal(defVoice.screen_frames_supported, true);

  // Inspect live-voice-core.mjs UI contract
  const coreSrc = readFileSync(join(ROOT, 'despacho3d', 'live-voice-core.mjs'), 'utf8');
  assert.match(coreSrc, /id="voice-screen-share"[^>]*>Compartir pestaña \(Ver contigo\)</, 'Botón Compartir pestaña presente');
  assert.match(coreSrc, /screenPill\.setAttribute\('role','status'\)/, 'Píldora roja tiene role="status"');
  assert.match(coreSrc, /screenPill\.setAttribute\('aria-live','assertive'\)/, 'Píldora roja tiene aria-live="assertive"');
  assert.match(coreSrc, /AUTÓN VIENDO ESTA PESTAÑA · DETENER/, 'Etiqueta exacta en píldora roja');
  assert.match(coreSrc, /getVoiceModelSelection:\s*\(\)\s*=>\s*modelSelector\.getVoiceSelection\(\)/, 'Lee getVoiceModelSelection() al abrir sesión');
  assert.match(coreSrc, /voice\??\.stopScreenShare(?:\?\.)?\('case_switch'\)/, 'Auto-corte garantizado al cambiar caso');
  assert.match(coreSrc, /voice\??\.stopScreenShare(?:\?\.)?\('panel_closed'\)/, 'Auto-corte garantizado al cerrar panel');
  assert.match(coreSrc, /voice\??\.stopScreenShare(?:\?\.)?\('call_ended'\)/, 'Auto-corte garantizado al terminar llamada');
  assert.match(coreSrc, /voice-experimental-note/, 'Aviso discreto de modelo experimental');

  const cssSrc = readFileSync(join(ROOT, 'despacho3d', 'live-voice.css'), 'utf8');
  assert.match(cssSrc, /\.voice-screen-pill\{position:fixed;/, 'Píldora roja fija en CSS');
  assert.match(cssSrc, /\.voice-screen-stop-btn\{[^}]*background:#c62828/, 'Color rojo de alta visibilidad');

  // Invariant: despacho3d/agents.js intact at exact 470 bytes
  assert.equal(statSync(join(ROOT, 'despacho3d', 'agents.js')).size, 470, 'despacho3d/agents.js debe permanecer intacto en 470 B');

  // Invariant: ZERO PR #398 (Sala de Edición) functional files touched in working tree / m18/v2-portal branch
  const pr398Files = new Set([
    'docs/Guia_Sala_YOD_OS.md',
    'mercado/hermosillo-2020-2030/index.html',
    'obra-app/index.html',
    'obra.html',
    'os/adapters/marketing.js',
    'os/app.js',
    'os/despacho-section.js',
    'os/embudo-estado.js',
    'os/embudo-pila.css',
    'os/embudo-pila.js',
    'os/index.html',
    'os/shell.js',
    'os/ui-chrome.js',
    'os/versiones.json',
    'os/yod-cargador.js',
    'tablero.html',
    'tests/embudo-estado.test.cjs',
    'tests/embudo-sala.test.cjs',
    'track-alysa.html',
    'track-codesarrollos.html',
    'track-maria.html'
  ]);
  const changed = execFileSync('git', ['diff', '--name-only', 'origin/main'], {cwd: ROOT, encoding: 'utf8'})
    .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const overlap = changed.filter(f => pr398Files.has(f));
  assert.deepEqual(overlap, [], `Ningún archivo de Sala de Edición (PR #398) debe tocarse: ${overlap.join(', ')}`);
});

// ============================================================================
// 4. R09-02 + Medio 2 Portal: audio bidireccional Gemini Live WS (captura PCM16 16 kHz,
//    reproducción SSE PCM24 kHz, barge-in /voice/gemini-interrupt) y conteo estricto forwarded===true
// ============================================================================
test('4. R09-02 + Medio 2 Portal: audio bidireccional Gemini Live WS y conteo screen_share_frames_sent solo con forwarded===true', async () => {
  const calls = [];
  const transcripts = [];
  const createdContexts = [];
  let scriptProcessor = null;
  let sseController = null;

  class FakeAudioContext {
    constructor(opts = {}) {
      this.sampleRate = opts.sampleRate || 24000;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {kind: 'destination'};
      this.playbackNodes = [];
      this.closed = false;
      createdContexts.push(this);
    }
    createMediaStreamSource(stream) {
      return {stream, connect() {}, disconnect() {}};
    }
    createScriptProcessor() {
      scriptProcessor = {onaudioprocess: null, connect() {}, disconnect() { this.disconnected = true; }};
      return scriptProcessor;
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        copyToChannel(src) { data.set(src); },
        getChannelData() { return data; }
      };
    }
    createBufferSource() {
      const node = {
        buffer: null,
        startedAt: null,
        stopped: false,
        onended: null,
        connect() {},
        disconnect() {},
        start(when = 0) { this.startedAt = when; },
        stop() { this.stopped = true; }
      };
      this.playbackNodes.push(node);
      return node;
    }
    async resume() { this.state = 'running'; }
    async close() { this.closed = true; }
  }

  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
  const screenTrack = {kind: 'video', readyState: 'live', stops: 0, onended: null, getSettings: () => ({width: 1024, height: 640}), stop() { this.stops++; this.readyState = 'ended'; }};
  const screenStream = {getVideoTracks: () => [screenTrack], getAudioTracks: () => [], getTracks: () => [screenTrack]};
  let frameForwardFlag = false;

  const voice = createLiveVoice({
    audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
    AudioCtx: FakeAudioContext,
    media: {
      getUserMedia: async () => audioStream,
      getDisplayMedia: async () => { screenTrack.readyState = 'live'; return screenStream; }
    },
    getVoiceModelSelection: () => ({
      voice_live: 'google:gemini-live-1',
      screen_frames_supported: true,
      experimental: false,
      language_note: ''
    }),
    onTranscript: frag => transcripts.push(frag),
    screenShareOptions: {
      schedule: () => 1,
      cancel: () => {},
      createVideo: () => ({muted: true, playsInline: true, srcObject: null, videoWidth: 1024, videoHeight: 640, play: async () => {}, pause() {}}),
      createCanvas: () => ({width: 0, height: 0, getContext: () => ({drawImage() {}}), toDataURL: () => makeSyntheticJpegDataUrl(1024)})
    },
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'C'.repeat(30) + '.' + 'c'.repeat(64),
      endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000
    }),
    fetchImpl: async (url, options) => {
      if (url.includes('/voice/gemini-stream')) {
        calls.push({url, method: options?.method || 'GET'});
        const body = new ReadableStream({
          start(controller) { sseController = controller; }
        });
        return {ok: true, status: 200, body};
      }
      const parsedBody = options?.body ? JSON.parse(options.body) : null;
      calls.push({url, method: options?.method || 'POST', body: parsedBody});
      if (url.endsWith('/voice/session')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            mode: 'basic',
            session: {id: 'gemini-live:bidi-1'},
            transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
            model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
            screen_share_supported: true
          })
        };
      }
      if (url.endsWith('/voice/gemini-audio')) return {ok: true, json: async () => ({ok: true, forwarded: true, bytes: 256})};
      if (url.endsWith('/voice/gemini-interrupt')) return {ok: true, json: async () => ({ok: true, interrupted: true})};
      if (url.endsWith('/voice/screen-frame')) return {ok: true, json: async () => ({ok: true, retained_frames: frameForwardFlag ? 1 : 0, forwarded: frameForwardFlag})};
      if (url.endsWith('/voice/screen-stop')) return {ok: true, json: async () => ({ok: true, active: false, retained_frames: 0})};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 1, blocks: 1, saved: 1, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('caso-bidi'), true);
  await tick();
  await tick();

  // Verify GET /voice/gemini-stream SSE opened
  assert.ok(calls.some(c => c.url.includes('/voice/gemini-stream?session_id=gemini-live%3Abidi-1')), 'SSE stream opened');
  assert.ok(scriptProcessor && typeof scriptProcessor.onaudioprocess === 'function', 'Mic PCM capture attached');

  // 1) Simulate microphone Float32 frame -> POST /voice/gemini-audio receives PCM16 16 kHz base64
  const micSamples = new Float32Array(160);
  micSamples.fill(0.25);
  scriptProcessor.onaudioprocess({inputBuffer: {getChannelData: () => micSamples}});
  await tick();
  await tick();
  const audioPost = calls.find(c => c.url.endsWith('/voice/gemini-audio'));
  assert.ok(audioPost, 'POST /voice/gemini-audio sent from mic capture');
  assert.equal(audioPost.body.session_id, 'gemini-live:bidi-1');
  assert.equal(audioPost.body.mime_type, 'audio/pcm;rate=16000');
  assert.equal(Buffer.from(audioPost.body.data, 'base64').byteLength, 320);

  // 2) Simulate SSE audio + transcript from Gemini -> scheduled on AudioContext playback queue
  const enc = new TextEncoder();
  const outPcm = Buffer.alloc(480, 0x10).toString('base64');
  sseController.enqueue(enc.encode(
    `event: transcript\ndata: ${JSON.stringify({type: 'transcript', role: 'assistant', text: 'Respuesta de voz Gemini'})}\n\n` +
    `event: audio\ndata: ${JSON.stringify({type: 'audio', mimeType: 'audio/pcm;rate=24000', data: outPcm})}\n\n`
  ));
  await tick();
  await tick();
  assert.ok(transcripts.some(t => t.role === 'assistant' && t.delta === 'Respuesta de voz Gemini'), 'SSE transcript emitted');
  const playbackCtx = createdContexts.find(c => c.playbackNodes.length > 0);
  assert.ok(playbackCtx && playbackCtx.playbackNodes.length === 1, 'Gemini PCM24k audio queued for playback');
  assert.equal(playbackCtx.playbackNodes[0].stopped, false);

  // 3) Barge-in interrupt() immediately stops queued audio playback nodes AND calls POST /voice/gemini-interrupt
  assert.equal(voice.interrupt(), true);
  await tick();
  await tick();
  assert.equal(playbackCtx.playbackNodes[0].stopped, true, 'interrupt() cuts playback queue immediately');
  assert.ok(calls.some(c => c.url.endsWith('/voice/gemini-interrupt') && c.body.session_id === 'gemini-live:bidi-1'), 'POST /voice/gemini-interrupt called');

  // 4) Medio 2: screen_share_frames_sent MUST NOT increment when server returns forwarded: false
  frameForwardFlag = false;
  assert.equal(await voice.startScreenShare(), true);
  await tick();
  await tick();
  assert.equal(voice.snapshot().screen_share_frames_sent, 0, 'Unforwarded frame must NOT increment screen_share_frames_sent');

  // 5) stop() closes capture & playback AudioContexts cleanly
  try { sseController.close(); } catch {}
  await voice.stop();
  assert.equal(voice.snapshot().phase, 'idle');
  assert.ok(createdContexts.every(c => c.closed === true), 'All AudioContexts closed on stop()');
});

// ============================================================================
// 5. R09-R3-01: Cola FIFO acotada sin pérdida (10 bloques consecutivos de 160 muestras
//    con latencia variable -> 100% muestras en orden exacto) y rechazo SSE 503 / corte
//    inesperado (jamás entra ni permanece en 'listening' y libera micrófono)
// ============================================================================
test('5. R09-R3-01: audio continuo Gemini Live conserva 10/10 bloques (0% pérdida) con latencia variable y degrada si SSE devuelve 503 o cae', async () => {
  // 5a) 10 consecutive blocks of 160 samples under variable POST latency -> 100% preserved in exact order
  {
    let scriptProcessor = null;
    const sentBuffers = [];
    const latencies = [25, 8, 18, 5, 12];
    let postIdx = 0;
    const pendingPostPromises = [];

    class QueueAudioCtx {
      constructor(opts = {}) { this.sampleRate = opts.sampleRate || 16000; this.state = 'running'; this.destination = {}; this.closed = false; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() {
        scriptProcessor = {onaudioprocess: null, connect() {}, disconnect() {}};
        return scriptProcessor;
      }
      async resume() { this.state = 'running'; }
      async close() { this.closed = true; }
    }

    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
    let sseCtrl = null;

    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: QueueAudioCtx,
      media: {getUserMedia: async () => audioStream},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({
        ok: true, case_id, token: 'D'.repeat(30) + '.' + 'd'.repeat(64),
        endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000
      }),
      fetchImpl: async (url, options) => {
        if (url.includes('/voice/gemini-stream')) {
          return {ok: true, status: 200, body: new ReadableStream({start(c) { sseCtrl = c; }})};
        }
        const parsed = options?.body ? JSON.parse(options.body) : null;
        if (url.endsWith('/voice/session')) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              mode: 'basic',
              session: {id: 'gemini-live:fifo-1'},
              transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
              model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
              screen_share_supported: true
            })
          };
        }
        if (url.endsWith('/voice/gemini-audio')) {
          const delay = latencies[postIdx % latencies.length];
          postIdx++;
          const p = new Promise(resolve => setTimeout(resolve, delay)).then(() => {
            const raw = Buffer.from(parsed.data, 'base64');
            sentBuffers.push(raw);
            return {ok: true, json: async () => ({ok: true, forwarded: true, bytes: raw.byteLength})};
          });
          pendingPostPromises.push(p);
          return p;
        }
        if (url.endsWith('/voice/close')) {
          return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
        }
        return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
      }
    });

    assert.equal(await voice.start('caso-fifo'), true);
    assert.equal(voice.snapshot().phase, 'listening');
    assert.ok(scriptProcessor && typeof scriptProcessor.onaudioprocess === 'function');

    // Emit 10 consecutive blocks of 160 samples with distinct recognizable Int16 values per block & sample
    // Emit blocks 0..5 back-to-back while POST #1 is in flight, pause 30ms, then emit blocks 6..9 back-to-back
    const expectedInt16 = new Int16Array(10 * 160);
    const emitBlock = blockIdx => {
      const f32 = new Float32Array(160);
      for (let i = 0; i < 160; i++) {
        // Unique monotonically recognizable sample value in [-0.9, 0.9]
        const intVal = (blockIdx + 1) * 1000 + i; // 1000..10159 (< 32767)
        const sample = intVal / 0x7fff;
        f32[i] = sample;
        expectedInt16[blockIdx * 160 + i] = Math.round(sample * 0x7fff);
      }
      scriptProcessor.onaudioprocess({inputBuffer: {getChannelData: () => f32}});
    };

    for (let b = 0; b < 6; b++) emitBlock(b);
    await new Promise(r => setTimeout(r, 35));
    for (let b = 6; b < 10; b++) emitBlock(b);

    // Wait for all queued batches to finish draining
    const deadline = Date.now() + 2000;
    while (sentBuffers.reduce((acc, buf) => acc + buf.byteLength, 0) < 10 * 160 * 2 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 10));
    }
    await Promise.all(pendingPostPromises);

    const combined = Buffer.concat(sentBuffers);
    assert.equal(combined.byteLength, 10 * 160 * 2, '100% de los 10 bloques × 160 muestras (3200 bytes) deben enviarse (0% pérdida)');
    const receivedInt16 = new Int16Array(combined.buffer, combined.byteOffset, combined.byteLength / 2);
    assert.deepEqual(Array.from(receivedInt16), Array.from(expectedInt16), 'Todas las 1600 muestras deben llegar en orden cronológico exacto');

    // Unexpected mid-call SSE closure MUST leave 'listening', stop microphone and transition to 'error'
    sseCtrl.close();
    const dropDeadline = Date.now() + 1000;
    while (voice.snapshot().phase !== 'error' && Date.now() < dropDeadline) {
      await new Promise(r => setTimeout(r, 10));
    }
    assert.notEqual(voice.snapshot().phase, 'listening', 'Corte inesperado de SSE no puede quedar en listening');
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(audioTrack.stops, 1, 'Micrófono liberado tras corte inesperado de SSE');
  }

  // 5b) GET /voice/gemini-stream responding 503 -> NEVER enters 'listening', closes session & releases microphone
  {
    const phases = [];
    const closeCalls = [];
    const createdCtxs = [];
    class FailSseAudioCtx {
      constructor(opts = {}) { this.sampleRate = opts.sampleRate || 16000; this.state = 'running'; this.destination = {}; this.closed = false; createdCtxs.push(this); }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      async resume() { this.state = 'running'; }
      async close() { this.closed = true; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};

    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: FailSseAudioCtx,
      media: {getUserMedia: async () => audioStream},
      onChange: s => phases.push(s.phase),
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({
        ok: true, case_id, token: 'E'.repeat(30) + '.' + 'e'.repeat(64),
        endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000
      }),
      fetchImpl: async (url, options) => {
        if (url.includes('/voice/gemini-stream')) {
          return {ok: false, status: 503, body: null};
        }
        if (url.endsWith('/voice/session')) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              mode: 'basic',
              session: {id: 'gemini-live:sse-503'},
              transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
              model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
              screen_share_supported: true
            })
          };
        }
        if (url.endsWith('/voice/close')) {
          closeCalls.push(JSON.parse(options.body));
          return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
        }
        return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
      }
    });

    const ok = await voice.start('caso-sse-503');
    assert.equal(ok, false, 'start() debe devolver false cuando /voice/gemini-stream responde 503');
    assert.equal(phases.includes('listening'), false, 'La sesión JAMÁS debe entrar en phase listening si SSE devuelve 503');
    assert.equal(voice.snapshot().phase, 'error', 'La sesión debe quedar degradada explícitamente en error');
    assert.equal(audioTrack.stops, 1, 'El micrófono debe detenerse y liberarse al fallar el retorno SSE');
    assert.equal(closeCalls.length, 1, 'La sesión remota debe cerrarse explícitamente al fallar el retorno SSE');
    assert.ok(createdCtxs.every(c => c.closed === true), 'AudioContext de captura debe cerrarse al fallar SSE');
  }
});

// ============================================================================
// 6. R09-R4-01: Regresiones adversariales de suspensión de AudioContext,
//    congestión 36×128@300ms sin pérdida, desbordamiento explícito y fallo HTTP 503 en POST
// ============================================================================
test('6. R09-R4-01: captura suspendida jamás entra en listening; congestión 36x128@300ms conserva 100% y overflow o 503 persistente degradan a error', async () => {
  const makeBaseFetch = ({onAudioPost, onClose} = {}) => async (url, options) => {
    if (url.includes('/voice/gemini-stream')) {
      return {ok: true, status: 200, body: new ReadableStream({start() {}})};
    }
    const parsed = options?.body ? JSON.parse(options.body) : null;
    if (url.endsWith('/voice/session')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          mode: 'basic',
          session: {id: 'gemini-live:r4-01'},
          transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
          model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
          screen_share_supported: true
        })
      };
    }
    if (url.endsWith('/voice/gemini-audio')) {
      return onAudioPost ? onAudioPost(parsed) : {ok: true, status: 200, json: async () => ({ok: true, forwarded: true, bytes: Buffer.from(parsed.data, 'base64').byteLength})};
    }
    if (url.endsWith('/voice/close')) {
      onClose?.(parsed);
      return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
    }
    return {ok: true, status: 200, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
  };

  // 6a) Suspended AudioContext whose resume() never resolves -> bounded timeout, start()=false, NEVER listening
  {
    const phases = [];
    const closeCalls = [];
    const createdCtxs = [];
    class HangingSuspendedCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; this.resumeCalls = 0; this.closed = false; createdCtxs.push(this); }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { this.resumeCalls++; return new Promise(() => {}); }
      async close() { this.closed = true; this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: HangingSuspendedCtx,
      captureReadyTimeout: 60,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      onChange: s => phases.push(s.phase),
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'F'.repeat(30) + '.' + '1'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({onClose: c => closeCalls.push(c)})
    });
    const ok = await voice.start('caso-susp-hang');
    assert.equal(ok, false);
    assert.equal(phases.includes('listening'), false, 'AudioContext suspendido que no resuelve jamás entra en listening');
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(createdCtxs[0].resumeCalls, 1);
    assert.equal(createdCtxs[0].closed, true);
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }

  // 6b) Suspended AudioContext whose resume() resolves but leaves state='suspended' -> start()=false, NEVER listening
  {
    const phases = [];
    const closeCalls = [];
    class StillSuspendedCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; this.closed = false; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      async resume() { /* intentionally stays suspended */ }
      async close() { this.closed = true; this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: StillSuspendedCtx,
      captureReadyTimeout: 60,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      onChange: s => phases.push(s.phase),
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'G'.repeat(30) + '.' + '2'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({onClose: c => closeCalls.push(c)})
    });
    assert.equal(await voice.start('caso-susp-stuck'), false);
    assert.equal(phases.includes('listening'), false);
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }

  // 6c) Suspended AudioContext whose resume() succeeds asynchronously -> awaits resume(), enters listening only once running
  {
    let ctxInst = null;
    class ResumingCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; this.closed = false; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return new Promise(resolve => setTimeout(() => { this.state = 'running'; resolve(); }, 15)); }
      async close() { this.closed = true; this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: ResumingCtx,
      captureReadyTimeout: 500,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'H'.repeat(30) + '.' + '3'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch()
    });
    assert.equal(await voice.start('caso-susp-ok'), true);
    assert.equal(ctxInst.state, 'running');
    assert.equal(voice.snapshot().phase, 'listening');
    await voice.stop();
  }

  // 6d) Burst congestion: 36 consecutive blocks of 128 samples under 300ms POST latency -> 36/36 (0% loss, exact order)
  {
    let proc = null;
    const sentBuffers = [];
    const postPromises = [];
    class BurstCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: BurstCtx,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'I'.repeat(30) + '.' + '4'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({
        onAudioPost: parsed => {
          const p = new Promise(resolve => setTimeout(resolve, 300)).then(() => {
            const raw = Buffer.from(parsed.data, 'base64');
            sentBuffers.push(raw);
            return {ok: true, status: 200, json: async () => ({ok: true, forwarded: true, bytes: raw.byteLength})};
          });
          postPromises.push(p);
          return p;
        }
      })
    });
    assert.equal(await voice.start('caso-burst-36'), true);
    const totalBlocks = 36, blockLen = 128;
    const expectedInt16 = new Int16Array(totalBlocks * blockLen);
    for (let b = 0; b < totalBlocks; b++) {
      const f32 = new Float32Array(blockLen);
      for (let i = 0; i < blockLen; i++) {
        const val = (b + 1) * 500 + i;
        const sample = val / 0x7fff;
        f32[i] = sample;
        expectedInt16[b * blockLen + i] = Math.round(sample * 0x7fff);
      }
      proc.onaudioprocess({inputBuffer: {getChannelData: () => f32}});
    }
    const deadline = Date.now() + 2500;
    while (sentBuffers.reduce((s, b) => s + b.byteLength, 0) < totalBlocks * blockLen * 2 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 15));
    }
    await Promise.all(postPromises);
    const combined = Buffer.concat(sentBuffers);
    assert.equal(combined.byteLength, totalBlocks * blockLen * 2, '36/36 bloques de 128 muestras deben llegar íntegros (0% pérdida)');
    assert.deepEqual(Array.from(new Int16Array(combined.buffer, combined.byteOffset, combined.byteLength / 2)), Array.from(expectedInt16));
    assert.equal(voice.snapshot().phase, 'listening');
    await voice.stop();
  }

  // 6e) Unrecoverable queue byte overflow -> NEVER silent drop in listening; degrades explicitly to error & closes cleanly
  {
    let proc = null;
    const closeCalls = [];
    let releaseFirstPost;
    class OverflowCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: OverflowCtx,
      audioQueueMaxBytes: 1024,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'J'.repeat(30) + '.' + '5'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({
        onAudioPost: () => new Promise(resolve => { releaseFirstPost = () => resolve({ok: true, status: 200, json: async () => ({ok: true, forwarded: true})}); }),
        onClose: c => closeCalls.push(c)
      })
    });
    assert.equal(await voice.start('caso-overflow'), true);
    // Block 0 (512 B) goes in-flight; Blocks 1 & 2 (1024 B) fill budget; Block 3 (512 B) exceeds 1024 B -> explicit error
    for (let b = 0; b < 4; b++) {
      proc.onaudioprocess({inputBuffer: {getChannelData: () => new Float32Array(256).fill(0.2)}});
    }
    const deadline = Date.now() + 1000;
    while (voice.snapshot().phase !== 'error' && Date.now() < deadline) await new Promise(r => setTimeout(r, 10));
    releaseFirstPost?.();
    assert.equal(voice.snapshot().phase, 'error', 'Desbordamiento irrecuperable debe degradar explícitamente a error');
    assert.equal(voice.snapshot().incomplete, true);
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }

  // 6f) Transient HTTP 503 on first POST -> retried once in FIFO order -> 10/10 blocks delivered (0% loss)
  {
    let proc = null;
    let postAttempts = 0;
    const sentBuffers = [];
    class RetryOkCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: RetryOkCtx,
      audioPostMaxRetries: 1,
      audioPostRetryDelayMs: 15,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'K'.repeat(30) + '.' + '6'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({
        onAudioPost: async parsed => {
          postAttempts++;
          if (postAttempts === 1) {
            return {ok: false, status: 503, json: async () => ({ok: false, error: 'provider_busy'})};
          }
          const raw = Buffer.from(parsed.data, 'base64');
          sentBuffers.push(raw);
          return {ok: true, status: 200, json: async () => ({ok: true, forwarded: true, bytes: raw.byteLength})};
        }
      })
    });
    assert.equal(await voice.start('caso-503-retry-ok'), true);
    const expectedInt16 = new Int16Array(10 * 160);
    for (let b = 0; b < 10; b++) {
      const f32 = new Float32Array(160);
      for (let i = 0; i < 160; i++) {
        const val = (b + 1) * 1000 + i;
        f32[i] = val / 0x7fff;
        expectedInt16[b * 160 + i] = Math.round((val / 0x7fff) * 0x7fff);
      }
      proc.onaudioprocess({inputBuffer: {getChannelData: () => f32}});
    }
    const deadline = Date.now() + 1500;
    while (sentBuffers.reduce((s, b) => s + b.byteLength, 0) < 10 * 160 * 2 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 10));
    }
    const combined = Buffer.concat(sentBuffers);
    assert.equal(combined.byteLength, 10 * 160 * 2, 'Un HTTP 503 transitorio reintenta el lote exacto y entrega 10/10 bloques');
    assert.deepEqual(Array.from(new Int16Array(combined.buffer, combined.byteOffset, combined.byteLength / 2)), Array.from(expectedInt16));
    assert.ok(postAttempts >= 2);
    await voice.stop();
  }

  // 6g) Persistent HTTP 503 on POST /voice/gemini-audio -> exhausts retry, degrades explicitly to error, releases mic & closes remotely
  {
    let proc = null;
    let postAttempts = 0;
    const closeCalls = [];
    class Persistent503Ctx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: Persistent503Ctx,
      audioPostMaxRetries: 1,
      audioPostRetryDelayMs: 10,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'L'.repeat(30) + '.' + '7'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeBaseFetch({
        onAudioPost: async () => {
          postAttempts++;
          return {ok: false, status: 503, json: async () => ({ok: false, error: 'provider_busy'})};
        },
        onClose: c => closeCalls.push(c)
      })
    });
    assert.equal(await voice.start('caso-503-persist'), true);
    proc.onaudioprocess({inputBuffer: {getChannelData: () => new Float32Array(160).fill(0.3)}});
    const deadline = Date.now() + 1000;
    while (voice.snapshot().phase !== 'error' && Date.now() < deadline) await new Promise(r => setTimeout(r, 10));
    assert.equal(postAttempts, 2, 'Debe intentar 1 vez y 1 reintento antes de degradar');
    assert.equal(voice.snapshot().phase, 'error', 'HTTP 503 persistente no puede quedar en listening con pérdida silenciosa');
    assert.equal(voice.snapshot().incomplete, true);
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }
});

// ============================================================================
// 7. R09-R4-01-A/B/C/D: Reintento binario exacto sin mutar lote, revalidación
//    pre-listening ante re-suspensión y suspensión sobrevenida en llamada,
//    plazo conjunto de arranque con cancelación mutua y compactación <= 163,840 B PCM
// ============================================================================
test('7. R09-R4-01-A/B/C/D: reintento exacto 1:1, re-suspensión pre/mid-call, arranque acotado conjunto y lotes <= 163,840 B sin 413', async () => {
  const makeFetch = ({onAudioPost, onClose, onStream} = {}) => async (url, options) => {
    if (url.includes('/voice/gemini-stream')) {
      if (onStream) return onStream(url, options);
      return {ok: true, status: 200, body: new ReadableStream({start() {}})};
    }
    const parsed = options?.body ? JSON.parse(options.body) : null;
    if (url.endsWith('/voice/session')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          mode: 'basic',
          session: {id: 'gemini-live:r4-abcd'},
          transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
          model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
          screen_share_supported: true
        })
      };
    }
    if (url.endsWith('/voice/gemini-audio')) {
      return onAudioPost ? onAudioPost(parsed) : {ok: true, status: 200, json: async () => ({ok: true, forwarded: true})};
    }
    if (url.endsWith('/voice/close')) {
      onClose?.(parsed);
      return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
    }
    return {ok: true, status: 200, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
  };

  // 7a) R09-R4-01-A: Transient 503 on POST #1 MUST retry the EXACT binary batch (320 B -> 320 B identical),
  //     keeping blocks 2..10 separate in subsequent POST (2,880 B) with 0% loss and exact FIFO order.
  {
    let proc = null;
    const attempts = [];
    class ExactRetryCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: ExactRetryCtx,
      audioPostMaxRetries: 1,
      audioPostRetryDelayMs: 25,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'A'.repeat(30) + '.' + 'a'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeFetch({
        onAudioPost: async parsed => {
          const isFirst = attempts.length === 0;
          const raw = Buffer.from(parsed.data, 'base64');
          const status = isFirst ? 503 : 200;
          attempts.push({status, data: parsed.data, raw});
          return {ok: status === 200, status, json: async () => ({ok: status === 200, forwarded: status === 200})};
        }
      })
    });
    assert.equal(await voice.start('caso-r4a'), true);
    const expectedInt16 = new Int16Array(10 * 160);
    for (let b = 0; b < 10; b++) {
      const f32 = new Float32Array(160);
      for (let i = 0; i < 160; i++) {
        const val = (b + 1) * 1000 + i;
        f32[i] = val / 0x7fff;
        expectedInt16[b * 160 + i] = Math.round((val / 0x7fff) * 0x7fff);
      }
      proc.onaudioprocess({inputBuffer: {getChannelData: () => f32}});
    }
    const deadline = Date.now() + 1500;
    while (attempts.filter(a => a.status === 200).reduce((s, a) => s + a.raw.byteLength, 0) < 3200 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 10));
    }
    assert.ok(attempts.length >= 3, 'Debe existir intento 1 (503), reintento exacto (200) y drenado posterior (200)');
    assert.equal(attempts[0].status, 503);
    assert.equal(attempts[1].status, 200);
    assert.equal(attempts[0].raw.byteLength, 320);
    assert.equal(attempts[1].raw.byteLength, 320, 'El reintento debe conservar el tamaño exacto del lote original');
    assert.equal(Buffer.compare(attempts[0].raw, attempts[1].raw), 0, 'El reintento debe ser binariamente idéntico al lote fallido');
    assert.equal(attempts[1].data, attempts[0].data);
    const delivered = Buffer.concat(attempts.filter(a => a.status === 200).map(a => a.raw));
    assert.equal(delivered.byteLength, 3200);
    assert.deepEqual(Array.from(new Int16Array(delivered.buffer, delivered.byteOffset, delivered.byteLength / 2)), Array.from(expectedInt16));
    await voice.stop();
  }

  // 7b) R09-R4-01-B (startup race): AudioContext resumes to 'running' then re-suspends BEFORE SSE returns -> NEVER enters listening!
  {
    let ctxInst = null;
    const phases = [];
    const closeCalls = [];
    const audioPosts = [];
    class ReSuspendPreSseCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return new Promise(r => setTimeout(() => { this.state = 'running'; r(); }, 10)); }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: ReSuspendPreSseCtx,
      captureReadyTimeout: 500,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      onChange: s => phases.push(s.phase),
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'B'.repeat(30) + '.' + 'b'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeFetch({
        onStream: async () => {
          await new Promise(r => setTimeout(r, 40));
          ctxInst.state = 'suspended';
          return {ok: true, status: 200, body: new ReadableStream({start() {}})};
        },
        onAudioPost: async p => { audioPosts.push(p); return {ok: true, status: 200, json: async () => ({ok: true, forwarded: true})}; },
        onClose: c => closeCalls.push(c)
      })
    });
    assert.equal(await voice.start('caso-r4b-pre'), false);
    assert.equal(phases.includes('listening'), false, 'Re-suspensión previa al retorno SSE jamás debe anunciar listening');
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(ctxInst.state, 'closed');
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
    assert.equal(audioPosts.length, 0);
  }

  // 7c) R09-R4-01-B (mid-call suspension): If AudioContext suspends mid-call and recovery fails -> degrades explicitly to error (0 silent drop in listening)
  {
    let ctxInst = null;
    let proc = null;
    const closeCalls = [];
    class MidCallSuspendFailCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; this.resumeCalls = 0; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.resumeCalls++; /* stays suspended */ }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: MidCallSuspendFailCtx,
      captureReadyTimeout: 80,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'C'.repeat(30) + '.' + 'c'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeFetch({onClose: c => closeCalls.push(c)})
    });
    assert.equal(await voice.start('caso-r4b-mid'), true);
    assert.equal(voice.snapshot().phase, 'listening');
    ctxInst.state = 'suspended';
    proc.onaudioprocess({inputBuffer: {getChannelData: () => new Float32Array(160).fill(0.2)}});
    const deadline = Date.now() + 1000;
    while (voice.snapshot().phase !== 'error' && Date.now() < deadline) await new Promise(r => setTimeout(r, 10));
    assert.equal(ctxInst.resumeCalls, 1, 'Debe intentar una recuperación acotada antes de fallar');
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(voice.snapshot().incomplete, true);
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }

  // 7d) R09-R4-01-C: Joint bounded startup when BOTH resume() and SSE fetch hang forever (even if fetch ignores AbortSignal)
  {
    let ctxInst = null;
    const closeCalls = [];
    class BothPendingCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return new Promise(() => {}); }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: BothPendingCtx,
      captureReadyTimeout: 80,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'D'.repeat(30) + '.' + 'd'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeFetch({
        onStream: () => new Promise(() => {}), // deliberately ignores signal
        onClose: c => closeCalls.push(c)
      })
    });
    const t0 = Date.now();
    const ok = await Promise.race([
      voice.start('caso-r4c'),
      new Promise(r => setTimeout(() => r('hung'), 600))
    ]);
    assert.equal(ok, false, 'start() debe resolver false dentro del plazo conjunto aun con SSE y resume() colgados');
    assert.ok(Date.now() - t0 < 500);
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(ctxInst.state, 'closed');
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
  }

  // 7e) R09-R4-01-D: Prolonged congestion (800 blocks × 128 samples = 204,800 B PCM) compacts into <= 163,840 B PCM batches
  //     (<= 218,456 B base64 < 262,144 B Cloud limit), zero HTTP 413, 100% samples preserved in exact chronological order!
  {
    let proc = null;
    const posts = [];
    const sentBuffers = [];
    let releaseFirstPost;
    class ProlongedCongestionCtx {
      constructor() { this.sampleRate = 16000; this.state = 'running'; this.destination = {}; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { proc = {onaudioprocess: null, connect() {}, disconnect() {}}; return proc; }
      async resume() { this.state = 'running'; }
      async close() { this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: ProlongedCongestionCtx,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: 'E'.repeat(30) + '.' + 'e'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: makeFetch({
        onAudioPost: async parsed => {
          const raw = Buffer.from(parsed.data, 'base64');
          const b64Len = parsed.data.length;
          const status = b64Len > 262144 ? 413 : 200;
          posts.push({pcmBytes: raw.byteLength, b64Len, status});
          if (posts.length === 1) {
            await new Promise(r => { releaseFirstPost = r; });
          }
          if (status === 200) sentBuffers.push(raw);
          return {ok: status === 200, status, json: async () => ({ok: status === 200, forwarded: status === 200, ...(status === 413 ? {error: 'audio_chunk_too_large'} : {})})};
        }
      })
    });
    assert.equal(await voice.start('caso-r4d'), true);
    const totalBlocks = 800, blockLen = 128;
    const expectedInt16 = new Int16Array(totalBlocks * blockLen);
    for (let b = 0; b < totalBlocks; b++) {
      const f32 = new Float32Array(blockLen);
      for (let i = 0; i < blockLen; i++) {
        const val = ((b * 37 + i) % 30000) + 1;
        f32[i] = val / 0x7fff;
        expectedInt16[b * blockLen + i] = Math.round((val / 0x7fff) * 0x7fff);
      }
      proc.onaudioprocess({inputBuffer: {getChannelData: () => f32}});
    }
    releaseFirstPost();
    const deadline = Date.now() + 2000;
    while (sentBuffers.reduce((s, b) => s + b.byteLength, 0) < totalBlocks * blockLen * 2 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 10));
    }
    assert.ok(posts.length >= 3, 'Debe dividir los 204,800 B en múltiples lotes <= 163,840 B');
    assert.ok(posts.every(p => p.pcmBytes <= 163840), 'Ningún lote PCM debe superar 163,840 B');
    assert.ok(posts.every(p => p.b64Len <= 262144 && p.status === 200), 'Ningún envío base64 debe exceder 262,144 B ni recibir HTTP 413');
    const combined = Buffer.concat(sentBuffers);
    assert.equal(combined.byteLength, totalBlocks * blockLen * 2);
    assert.deepEqual(Array.from(new Int16Array(combined.buffer, combined.byteOffset, combined.byteLength / 2)), Array.from(expectedInt16));
    assert.equal(voice.snapshot().phase, 'listening');
    assert.equal(voice.snapshot().incomplete, false);
    await voice.stop();
  }
});

// ============================================================================
// 8. R09-R5-01: Arranque fallido con cierre remoto demorado (800 ms, 3,000 ms y
//    pendiente ignorando AbortSignal) libera micrófono y AudioContext dentro del plazo,
//    envía exactamente 1 cierre remoto y una respuesta tardía no altera sesiones posteriores
// ============================================================================
test('8. R09-R5-01: arranque fallido con /voice/close lento (800ms, 3000ms o colgado) libera captura en plazo y no altera sesión posterior', async () => {
  for (const closeMode of ['delay_800', 'delay_3000', 'hang_ignore_abort']) {
    let ctxInst = null;
    const closeCalls = [];
    const phases = [];
    let releaseSlowClose = null;

    class SlowClosePendingCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; this.closes = 0; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return new Promise(() => {}); }
      async close() { this.closes++; this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: SlowClosePendingCtx,
      captureReadyTimeout: 80,
      closeTimeout: 20000,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      onChange: s => phases.push(s.phase),
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: '9'.repeat(30) + '.' + '9'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: async (url, options) => {
        if (url.includes('/voice/gemini-stream')) return new Promise(() => {});
        if (url.endsWith('/voice/session')) {
          return {
            ok: true, status: 200,
            json: async () => ({
              ok: true, mode: 'basic', session: {id: 'gemini-live:r5-slow-' + closeMode},
              transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
              model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
              screen_share_supported: true
            })
          };
        }
        if (url.endsWith('/voice/close')) {
          closeCalls.push(JSON.parse(options.body));
          if (closeMode === 'hang_ignore_abort') return new Promise(() => {});
          const ms = closeMode === 'delay_800' ? 800 : 3000;
          await new Promise(resolve => {
            const t = setTimeout(resolve, ms);
            t.unref?.();
            releaseSlowClose = () => { clearTimeout(t); resolve(); };
          });
          return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
        }
        return {ok: true, status: 200, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
      }
    });

    const t0 = Date.now();
    const res = await Promise.race([
      voice.start('caso-r5-' + closeMode),
      new Promise(r => setTimeout(() => r('timeout'), 400))
    ]);
    const elapsed = Date.now() - t0;
    assert.equal(res, false, `${closeMode}: start() debe resolver false dentro del plazo (${elapsed}ms)`);
    assert.ok(elapsed < 350, `${closeMode}: start() no debe esperar al cierre remoto (${elapsed}ms)`);
    assert.equal(phases.includes('listening'), false);
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(ctxInst.state, 'closed');
    assert.equal(ctxInst.closes, 1);
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);
    releaseSlowClose?.();
  }

  // Late /voice/close from failed attempt #1 MUST NOT affect subsequent session #2 or duplicate cleanup!
  {
    let attempt = 0;
    let resolveLateClose = null;
    const closeIds = [];
    const tracks = [];
    const ctxs = [];
    class TwoAttemptCtx {
      constructor() {
        this.attempt = attempt;
        this.sampleRate = 16000;
        this.state = attempt === 1 ? 'suspended' : 'running';
        this.destination = {};
        this.closes = 0;
        ctxs.push(this);
      }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return this.attempt === 1 ? new Promise(() => {}) : Promise.resolve(); }
      async close() { this.closes++; this.state = 'closed'; }
    }
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: TwoAttemptCtx,
      captureReadyTimeout: 60,
      media: {
        getUserMedia: async () => {
          attempt++;
          const tr = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
          tracks.push(tr);
          return {getTracks: () => [tr], getAudioTracks: () => [tr]};
        }
      },
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: '8'.repeat(30) + '.' + '8'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: async (url, options) => {
        if (url.includes('/voice/gemini-stream')) {
          if (attempt === 1) return new Promise(() => {});
          return {ok: true, status: 200, body: new ReadableStream({start() {}})};
        }
        if (url.endsWith('/voice/session')) {
          return {
            ok: true, status: 200,
            json: async () => ({
              ok: true, mode: 'basic', session: {id: 'gemini-live:r5-seq-' + attempt},
              transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
              model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
              screen_share_supported: true
            })
          };
        }
        if (url.endsWith('/voice/close')) {
          const body = JSON.parse(options.body);
          closeIds.push(body.session_id);
          if (body.session_id === 'gemini-live:r5-seq-1') {
            await new Promise(r => { resolveLateClose = r; });
          }
          return {ok: true, status: 200, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
        }
        return {ok: true, status: 200, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
      }
    });

    assert.equal(await voice.start('caso-seq'), false);
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(tracks[0].stops, 1);
    assert.equal(ctxs[0].closes, 1);
    assert.deepEqual(closeIds, ['gemini-live:r5-seq-1']);

    // Start healthy session #2 BEFORE session #1's slow /voice/close resolves
    assert.equal(await voice.start('caso-seq'), true);
    assert.equal(voice.snapshot().phase, 'listening');
    assert.equal(ctxs[1].state, 'running');

    // Now deliver session #1's late /voice/close confirmation
    resolveLateClose();
    await new Promise(r => setTimeout(r, 30));

    // Session #2 MUST remain untouched in 'listening' with 0 duplicate stops/closes!
    assert.equal(voice.snapshot().phase, 'listening');
    assert.equal(voice.snapshot().finalized, false);
    assert.equal(ctxs[0].closes, 1);
    assert.equal(tracks[0].stops, 1);
    assert.equal(tracks[1].stops, 0);
    assert.deepEqual(closeIds, ['gemini-live:r5-seq-1']);

    await voice.stop();
    assert.equal(tracks[1].stops, 1);
    assert.deepEqual(closeIds, ['gemini-live:r5-seq-1', 'gemini-live:r5-seq-2']);
  }

  // R09-R6-01: Lost /voice/close delivery & pending-block receipt recovery on failed startup
  // MUST update finalized:true, saved/pending counters AND preserve the capture-failure notice & phase:'error'!
  for (const recoveryMode of ['lost_close_response', 'pending_block_then_saved']) {
    let ctxInst = null;
    const statusCalls = [];
    const closeCalls = [];
    class ReceiptRecoveryCtx {
      constructor() { this.sampleRate = 16000; this.state = 'suspended'; this.destination = {}; this.closes = 0; ctxInst = this; }
      createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
      createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
      resume() { return new Promise(() => {}); }
      async close() { this.closes++; this.state = 'closed'; }
    }
    const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
    const voice = createLiveVoice({
      audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
      AudioCtx: ReceiptRecoveryCtx,
      captureReadyTimeout: 60,
      media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
      getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
      schedule: () => 1,
      cancel: () => {},
      mint: async ({case_id}) => ({ok: true, case_id, token: '7'.repeat(30) + '.' + '7'.repeat(64), endpoint: 'https://synthetic-engine.onrender.com', expires_at: Date.now() + 600_000}),
      fetchImpl: async (url, options) => {
        if (url.includes('/voice/gemini-stream')) return new Promise(() => {});
        if (url.endsWith('/voice/session')) {
          return {
            ok: true, status: 200,
            json: async () => ({
              ok: true, mode: 'basic', session: {id: 'gemini-live:r6-' + recoveryMode},
              transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true},
              model: {canonical_id: 'google:gemini-live-1', provider: 'google', model: 'gemini-live-1'},
              screen_share_supported: true
            })
          };
        }
        if (url.endsWith('/voice/close')) {
          closeCalls.push(JSON.parse(options.body));
          if (recoveryMode === 'lost_close_response') throw Error('respuesta perdida');
          return {
            ok: true, status: 200,
            json: async () => ({ok: true, active: false, finalized: true, fragments: 1, blocks: 1, saved: 0, pending: 1, incomplete: false})
          };
        }
        if (url.endsWith('/voice/status')) {
          statusCalls.push(JSON.parse(options.body));
          return {
            ok: true, status: 200,
            json: async () => ({ok: true, active: false, finalized: true, fragments: 1, blocks: 1, saved: 1, pending: 0, incomplete: false})
          };
        }
        return {ok: true, status: 200, json: async () => ({ok: true})};
      }
    });

    assert.equal(await voice.start('caso-r6-' + recoveryMode), false);
    const initialNotice = voice.snapshot().notice;
    assert.match(initialNotice, /captura de audio/i);
    assert.equal(voice.snapshot().phase, 'error');
    assert.equal(ctxInst.state, 'closed');
    assert.equal(audioTrack.stops, 1);
    assert.equal(closeCalls.length, 1);

    // Wait a tick for detached /voice/close settlement to register startupFailure closeReceipt, then reconcile via refresh()
    await new Promise(r => setTimeout(r, 30));
    await voice.refresh();

    const after = voice.snapshot();
    assert.equal(statusCalls.length, 1, `${recoveryMode}: refresh() debe consultar /voice/status una vez`);
    assert.equal(after.phase, 'error', `${recoveryMode}: fase debe seguir en error`);
    assert.equal(after.finalized, true, `${recoveryMode}: recibo recuperado debe actualizar finalized=true`);
    assert.equal(after.blocks, 1);
    assert.equal(after.saved, 1);
    assert.equal(after.pending, 0);
    assert.equal(after.status_pending, false);
    assert.equal(after.notice, initialNotice, `${recoveryMode}: debe conservar la explicación original del fallo de captura`);
    assert.equal(audioTrack.stops, 1);
    assert.equal(ctxInst.closes, 1);
    assert.equal(closeCalls.length, 1);

    // Subsequent refresh() after receipt cleared must not re-query Cloud
    await voice.refresh();
    assert.equal(statusCalls.length, 1);
  }
});
