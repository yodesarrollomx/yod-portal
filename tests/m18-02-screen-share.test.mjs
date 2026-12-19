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

  const voice = createLiveVoice({
    audio: {srcObject: null, pause() {}, play: async () => {}},
    Peer: FakePeer,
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

  // Start screen share -> attaches video track to WebRTC peer + posts /voice/screen-frame
  assert.equal(await voice.startScreenShare(), true);
  await tick();
  assert.equal(voice.snapshot().screen_share_active, true);
  assert.equal(peer.addedTracks.some(s => s.track === screenTrack), true, 'WebRTC video track attached');
  const frameCall = calls.find(c => c.url.endsWith('/voice/screen-frame'));
  assert.ok(frameCall, 'POST /voice/screen-frame sent');
  assert.equal(frameCall.body.session_id, 'live-m18-webrtc');
  assert.equal(frameCall.body.mime_type, 'image/jpeg');

  // Stop voice call -> auto-stops screen share, detaches video track & posts /voice/screen-stop
  const stopping = voice.stop();
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping;
  assert.equal(voice.snapshot().screen_share_active, false);
  assert.equal(peer.removedSenders.length, 1, 'WebRTC video track detached on stop');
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
