'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHmac} = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const PPP_ORIGIN = 'https://yodesarrollomx.github.io';
const CLOUD_ENDPOINT = 'https://yod-synth-cloud.onrender.com';
const tick = () => new Promise(r => setImmediate(r));
const wait = (ms = 20) => new Promise(r => setTimeout(r, ms));

function makeFastToken(caseId, channel = 'human_ui') {
  const now = Date.now();
  const payload = {
    v: 1,
    case_id: caseId,
    sub: 'direccion@aurum.test',
    iat: now,
    exp: now + 300_000,
    jti: 'jti-' + Math.random().toString(16).slice(2),
    channel,
    human_approve: channel === 'human_ui'
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', 'c'.repeat(64)).update('yod-fast-v1.' + body).digest('hex');
  return `${body}.${sig}`;
}

function makeEventTarget() {
  const map = new Map();
  return {
    listeners: map,
    addEventListener(type, fn, opts) {
      if (!map.has(type)) map.set(type, []);
      map.get(type).push({fn, opts});
    },
    removeEventListener(type, fn) {
      const arr = map.get(type);
      if (!arr) return;
      map.set(type, arr.filter(entry => entry.fn !== fn));
    },
    dispatch(type, event = {}) {
      for (const entry of [...(map.get(type) || [])]) entry.fn(event);
    },
    count(type) {
      return (map.get(type) || []).length;
    }
  };
}

function makeFakeElement(tag) {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    value: '',
    type: '',
    name: '',
    src: '',
    href: '',
    title: '',
    alt: '',
    allow: '',
    referrerPolicy: '',
    hidden: false,
    disabled: false,
    open: false,
    required: false,
    tabIndex: 0,
    dataset: {},
    style: {setProperty() {}},
    children: [],
    parentElement: null,
    classList: {toggle() {}, add() {}, remove() {}},
    get childElementCount() { return this.children.length; },
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        if (typeof n === 'string') this.textContent += n;
        else { n.parentElement = this; this.children.push(n); }
      }
    },
    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (!n) continue;
        if (typeof n === 'string') this.textContent = n + this.textContent;
        else { n.parentElement = this; this.children.unshift(n); }
      }
    },
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      this.append(...nodes);
    },
    remove() {
      this._removed = true;
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter(c => c !== this);
        this.parentElement = null;
      }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); if (k === 'src') this.src = ''; },
    addEventListener(ev, fn) {
      const list = listeners.get(ev) || [];
      list.push(fn);
      listeners.set(ev, list);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (list) listeners.set(ev, list.filter(f => f !== fn));
    },
    contains(node) {
      if (node === this) return true;
      return this.children.some(c => typeof c.contains === 'function' && c.contains(node));
    },
    closest() { return null; },
    findAll(pred) {
      const out = [];
      const walk = node => {
        if (pred(node)) out.push(node);
        for (const c of node.children || []) walk(c);
      };
      walk(this);
      return out;
    },
    querySelectorAll(sel) {
      if (sel.startsWith('[data-tab="')) {
        const val = sel.slice('[data-tab="'.length, -2);
        return this.findAll(n => n.dataset?.tab === val);
      }
      return [];
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  if (el.tagName === 'IFRAME') {
    el.postedMessages = [];
    el.contentWindow = {
      postMessage(msg, targetOrigin) {
        el.postedMessages.push({msg: structuredClone(msg), targetOrigin});
      }
    };
  }
  return el;
}

function makeFakeDoc() {
  return {
    hidden: false,
    activeElement: null,
    createElement(tag) { return makeFakeElement(tag); }
  };
}

function makeFakeWin({fetchImpl, storage = new Map(), throwStorage = false} = {}) {
  const listeners = new Map();
  const win = {
    location: {href: 'https://yod-portal.pages.dev/despacho3d/', origin: 'https://yod-portal.pages.dev'},
    crypto: globalThis.crypto,
    fetch: fetchImpl,
    open() {},
    addEventListener(ev, fn) {
      const list = listeners.get(ev) || [];
      list.push(fn);
      listeners.set(ev, list);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (list) listeners.set(ev, list.filter(f => f !== fn));
    },
    dispatchEvent(event) {
      for (const fn of [...(listeners.get(event.type) || [])]) fn(event);
    },
    emitMessage(event) {
      for (const fn of [...(listeners.get('message') || [])]) fn(event);
    }
  };
  if (throwStorage) {
    Object.defineProperty(win, 'localStorage', {
      get() { throw new Error('SecurityError'); }
    });
  } else {
    win.localStorage = {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k)
    };
  }
  return win;
}

// ============================================================================
// #7: WebRTC screen-share does NOT add unnegotiated peer.addTrack()
// ============================================================================
test('Ola E #7: startScreenShare en WebRTC usa /voice/screen-frame sin peer.addTrack() huérfano', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const calls = [];
  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
  const screenTrack = {kind: 'video', readyState: 'live', stops: 0, onended: null, getSettings: () => ({width: 1024, height: 640}), stop() { this.stops++; this.readyState = 'ended'; }};
  const screenStream = {getVideoTracks: () => [screenTrack], getAudioTracks: () => [], getTracks: () => [screenTrack]};
  let peer;
  class FakePeer {
    constructor() {
      peer = this;
      this.connectionState = 'connected';
      this.iceGatheringState = 'complete';
      this.addedTracks = [];
      this.removedSenders = [];
      this.channel = {readyState: 'open', send() {}, close() {}};
    }
    createDataChannel() { return this.channel; }
    addTrack(track, stream) { const s = {track, stream}; this.addedTracks.push(s); return s; }
    removeTrack(sender) { this.removedSenders.push(sender); }
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\noffer'}; }
    async setLocalDescription(v) { this.localDescription = v; }
    async setRemoteDescription(v) { this.remoteDescription = v; }
    close() { this.closed = true; }
  }

  const voice = createLiveVoice({
    audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
    Peer: FakePeer,
    media: {
      getUserMedia: async () => audioStream,
      getDisplayMedia: async () => screenStream
    },
    screenShareOptions: {
      schedule: () => 1,
      cancel: () => {},
      createVideo: () => ({muted: true, playsInline: true, srcObject: null, videoWidth: 1024, videoHeight: 640, play: async () => {}, pause() {}}),
      createCanvas: () => ({width: 0, height: 0, getContext: () => ({drawImage() {}}), toDataURL: () => 'data:image/jpeg;base64,' + Buffer.alloc(512, 0x41).toString('base64')})
    },
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'A'.repeat(30) + '.' + 'a'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async (url, options) => {
      calls.push({url, body: options?.body ? JSON.parse(options.body) : null});
      if (url.endsWith('/voice/session')) {
        return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'live-no-addtrack'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}, screen_share_supported: true})};
      }
      if (url.endsWith('/voice/screen-frame')) return {ok: true, json: async () => ({ok: true, forwarded: true, retained_frames: 1})};
      if (url.endsWith('/voice/screen-stop')) return {ok: true, json: async () => ({ok: true, active: false, retained_frames: 0})};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('case-ola-e-7'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  const audioTrackCountBefore = peer.addedTracks.length;
  assert.equal(audioTrackCountBefore, 1, 'Solo la pista de audio inicial usa addTrack');

  assert.equal(await voice.startScreenShare(), true);
  await tick();
  assert.equal(peer.addedTracks.length, audioTrackCountBefore, 'startScreenShare jamás debe invocar peer.addTrack() sin renegociación SDP');
  assert.equal(peer.addedTracks.some(s => s.track === screenTrack), false);
  assert.ok(calls.some(c => c.url.endsWith('/voice/screen-frame') && c.body.mime_type === 'image/jpeg'));

  const stopping = voice.stop();
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping;
  assert.equal(peer.removedSenders.length, 0);
  assert.ok(calls.some(c => c.url.endsWith('/voice/screen-stop')));

  // Audit #3 (BAJO #7): dead code screenVideoSender / detachScreenTrack completely removed
  const liveVoiceSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice.mjs'), 'utf8');
  assert.doesNotMatch(liveVoiceSrc, /\bscreenVideoSender\b|\bdetachScreenTrack\b/, 'Código muerto WebRTC screenVideoSender/detachScreenTrack debe eliminarse');
});

// ============================================================================
// #12: Auto-recuperación de audio bloqueado (pointerdown, keydown, visibilitychange,
//      Gemini AudioContexts, limpieza en stop/dispose y botón UI Reactivar audio)
// ============================================================================
test('Ola E #12: WebRTC playback_blocked se auto-recupera en pointerdown, keydown y visibilitychange sin duplicar listeners y limpia en stop/dispose', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const win = makeEventTarget();
  const doc = makeEventTarget();
  doc.visibilityState = 'visible';

  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
  let peer;
  class FakePeer {
    constructor() {
      peer = this;
      this.connectionState = 'connected';
      this.iceGatheringState = 'complete';
      this.channel = {readyState: 'open', send() {}, close() {}};
    }
    createDataChannel() { return this.channel; }
    addTrack() {}
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\noffer'}; }
    async setLocalDescription(v) { this.localDescription = v; }
    async setRemoteDescription(v) { this.remoteDescription = v; }
    close() {}
  }

  let allowPlay = false;
  let playCalls = 0;
  const audio = {
    srcObject: null,
    muted: false,
    pause() {},
    async play() {
      playCalls++;
      if (!allowPlay) throw Object.assign(new Error('NotAllowedError'), {name: 'NotAllowedError'});
    }
  };

  const voice = createLiveVoice({
    audio,
    Peer: FakePeer,
    win,
    doc,
    media: {getUserMedia: async () => audioStream},
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'B'.repeat(30) + '.' + 'b'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async url => {
      if (url.endsWith('/voice/session')) return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'live-audio-rec'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}})};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('case-ola-e-12'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();
  assert.equal(doc.count('visibilitychange'), 1, 'visibilitychange activo durante llamada');

  // Remote track arrives while autoplay is blocked -> arms single passive pointerdown + keydown listener
  peer.ontrack({streams: [{id: 'remote-1'}]});
  await tick();
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);
  assert.equal(win.count('keydown'), 1);
  assert.deepEqual(win.listeners.get('pointerdown')[0].opts, {passive: true});
  assert.deepEqual(win.listeners.get('keydown')[0].opts, {passive: true});

  // Calling playAudio() again while still blocked must NOT accumulate duplicate listeners
  assert.equal(await voice.playAudio(), false);
  assert.equal(win.count('pointerdown'), 1);
  assert.equal(win.count('keydown'), 1);

  // visibilitychange returning to 'visible' while browser still blocks autoplay -> keeps blocked + 1 gesture listener
  doc.visibilityState = 'hidden';
  doc.dispatch('visibilitychange');
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  await tick();
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);
  assert.equal(win.count('keydown'), 1);

  // User touches screen (pointerdown) when browser allows playback -> auto-recovers & cleans up gesture listeners!
  allowPlay = true;
  win.dispatch('pointerdown');
  await tick();
  assert.equal(voice.snapshot().playback_blocked, false);
  assert.equal(win.count('pointerdown'), 0, 'pointerdown limpiado tras recuperar');
  assert.equal(win.count('keydown'), 0, 'keydown limpiado tras recuperar');

  // Block again and verify visibilitychange recovery when browser permits it on foreground
  allowPlay = false;
  assert.equal(await voice.playAudio(), false);
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);
  allowPlay = true;
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  await tick();
  assert.equal(voice.snapshot().playback_blocked, false);
  assert.equal(win.count('pointerdown'), 0);

  // Block again and verify keydown recovery
  allowPlay = false;
  assert.equal(await voice.playAudio(), false);
  assert.equal(voice.snapshot().playback_blocked, true);
  allowPlay = true;
  win.dispatch('keydown');
  await tick();
  assert.equal(voice.snapshot().playback_blocked, false);
  assert.equal(win.count('keydown'), 0);

  // Block again, then stop() -> MUST remove all listeners (pointerdown, keydown, visibilitychange)
  allowPlay = false;
  assert.equal(await voice.playAudio(), false);
  assert.equal(win.count('pointerdown'), 1);
  const stopping = voice.stop();
  assert.equal(win.count('pointerdown'), 0, 'stop() limpia pointerdown inmediatamente');
  assert.equal(win.count('keydown'), 0, 'stop() limpia keydown inmediatamente');
  assert.equal(doc.count('visibilitychange'), 0, 'stop() limpia visibilitychange inmediatamente');
  await tick();
  peer.channel.onmessage({data: JSON.stringify({type: 'session.closed'})});
  await stopping;

  // Verify dispose() is idempotent and leaves 0 listeners
  voice.dispose();
  assert.equal(win.count('pointerdown'), 0);
  assert.equal(win.count('keydown'), 0);
  assert.equal(doc.count('visibilitychange'), 0);
  assert.ok(playCalls >= 5);
});

test('Ola E #12 (Gemini WS + UI): AudioContext suspendido se recupera en pointerdown/visibilitychange y live-voice-core muestra Reactivar audio', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const win = makeEventTarget();
  const doc = makeEventTarget();
  doc.visibilityState = 'visible';

  const contexts = [];
  let allowPlaybackResume = false;
  let sseCtrl = null;

  class FakeAudioCtx {
    constructor(opts = {}) {
      this.sampleRate = opts.sampleRate || 24000;
      this.state = this.sampleRate === 16000 ? 'running' : 'suspended';
      this.currentTime = 0;
      this.destination = {};
      this.resumeCalls = 0;
      contexts.push(this);
    }
    createMediaStreamSource() { return {connect() {}, disconnect() {}}; }
    createScriptProcessor() { return {onaudioprocess: null, connect() {}, disconnect() {}}; }
    createBuffer(_ch, len, rate) { return {length: len, duration: len / rate, copyToChannel() {}}; }
    createBufferSource() { return {buffer: null, onended: null, connect() {}, disconnect() {}, start() {}, stop() {}}; }
    async resume() {
      this.resumeCalls++;
      if (this.sampleRate === 24000 && !allowPlaybackResume) {
        throw Object.assign(new Error('NotAllowedError'), {name: 'NotAllowedError'});
      }
      this.state = 'running';
    }
    async close() { this.state = 'closed'; }
  }

  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const voice = createLiveVoice({
    audio: {srcObject: null, muted: false, pause() {}, play: async () => {}},
    AudioCtx: FakeAudioCtx,
    win,
    doc,
    media: {getUserMedia: async () => ({getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]})},
    getVoiceModelSelection: () => ({voice_live: 'google:gemini-live-1', screen_frames_supported: true}),
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'C'.repeat(30) + '.' + 'c'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async url => {
      if (url.includes('/voice/gemini-stream')) {
        return {ok: true, status: 200, body: new ReadableStream({start(c) { sseCtrl = c; }})};
      }
      if (url.endsWith('/voice/session')) {
        return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'gemini-live:rec-1'}, transport: {type: 'websocket', protocol: 'gemini-live-v1beta', relay: true}, model: {canonical_id: 'google:gemini-live-1'}})};
      }
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('case-gemini-rec'), true);
  await tick();
  const captureCtx = contexts.find(c => c.sampleRate === 16000);
  assert.ok(captureCtx);

  // Incoming audio chunk with suspended playback ctx that rejects resume -> playback_blocked=true + gesture listener armed
  const outPcm = Buffer.alloc(480, 0x10).toString('base64');
  sseCtrl.enqueue(new TextEncoder().encode(`event: audio\ndata: ${JSON.stringify({type: 'audio', mimeType: 'audio/pcm;rate=24000', data: outPcm})}\n\n`));
  await tick();
  await tick();
  const playbackCtx = contexts.find(c => c.sampleRate === 24000);
  assert.ok(playbackCtx);
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);

  // Simulate captureCtx also suspended when user taps pointerdown -> resumes BOTH capture & playback!
  captureCtx.state = 'suspended';
  allowPlaybackResume = true;
  win.dispatch('pointerdown');
  await tick();
  await tick();
  assert.equal(captureCtx.state, 'running', 'pointerdown reanuda geminiCaptureCtx suspendido');
  assert.equal(playbackCtx.state, 'running', 'pointerdown reanuda geminiPlaybackCtx suspendido');
  assert.equal(voice.snapshot().playback_blocked, false);
  assert.equal(win.count('pointerdown'), 0);

  // Verify dispose() cleans up visibilitychange & closes contexts
  try { sseCtrl.close(); } catch {}
  voice.dispose();
  assert.equal(doc.count('visibilitychange'), 0);
  assert.equal(win.count('pointerdown'), 0);

  // UI contract in live-voice-core.mjs & live-voice.css:
  // Audit #1 (ALTO #12): #compact-play spans full grid row (grid-column:1/-1; min-height:40px; padding:8px 12px)
  // and sits AFTER #compact-stop so #compact-stop (×) never gets pushed to a second row on 390px viewports.
  const coreSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice-core.mjs'), 'utf8');
  assert.match(coreSrc, /<button id="voice-play" type="button" hidden>Reactivar audio<\/button>/);
  assert.match(coreSrc, /<button id="compact-stop"[^>]*>×<\/button><button id="compact-play" type="button" hidden aria-label="Reactivar audio">Reactivar audio<\/button>/);
  assert.match(coreSrc, /node\('voice-play'\)\.hidden=!view\.audioBlocked;/);
  assert.match(coreSrc, /node\('compact-play'\)\.hidden=!view\.audioBlocked;/);
  assert.match(coreSrc, /node\('voice-play'\)\.addEventListener\('click',\(\)=>\{void voice\.playAudio\(\);\}\);/);
  assert.match(coreSrc, /node\('compact-play'\)\.addEventListener\('click',\(\)=>\{void voice\.playAudio\(\);\}\);/);

  const cssSrc = fs.readFileSync(path.join(ROOT, 'despacho3d/live-voice.css'), 'utf8');
  const compactPlayRule = cssSrc.match(/#compact-play\{[^}]+\}/)?.[0] || '';
  assert.match(compactPlayRule, /grid-column:\s*1\s*\/\s*-1/);
  assert.match(compactPlayRule, /min-height:\s*40px/);
  assert.match(compactPlayRule, /padding:\s*8px 12px/);
});

test('Ola E #12 (Audit #2 MEDIO): onGesture ignora Escape y controles de voz, y attemptAudioAutoRecovery respeta output_paused', async () => {
  const {createLiveVoice} = await import('../despacho3d/live-voice.mjs');
  const win = makeEventTarget();
  const doc = makeEventTarget();
  doc.visibilityState = 'visible';

  const audioTrack = {kind: 'audio', enabled: true, stops: 0, stop() { this.stops++; }};
  const audioStream = {getTracks: () => [audioTrack], getAudioTracks: () => [audioTrack]};
  let peer;
  class FakePeer {
    constructor() {
      peer = this;
      this.connectionState = 'connected';
      this.iceGatheringState = 'complete';
      this.channel = {readyState: 'open', send() {}, close() {}};
    }
    createDataChannel() { return this.channel; }
    addTrack() {}
    async createOffer() { return {type: 'offer', sdp: 'v=0\r\noffer'}; }
    async setLocalDescription(v) { this.localDescription = v; }
    async setRemoteDescription(v) { this.remoteDescription = v; }
    close() {}
  }

  let allowPlay = false;
  let playCalls = 0;
  const audio = {
    srcObject: null,
    muted: false,
    pause() {},
    async play() {
      playCalls++;
      if (!allowPlay) throw Object.assign(new Error('NotAllowedError'), {name: 'NotAllowedError'});
    }
  };

  const voice = createLiveVoice({
    audio,
    Peer: FakePeer,
    win,
    doc,
    media: {getUserMedia: async () => audioStream},
    schedule: () => 99,
    cancel: () => {},
    mint: async ({case_id}) => ({
      ok: true, case_id, token: 'D'.repeat(30) + '.' + 'd'.repeat(64),
      endpoint: CLOUD_ENDPOINT, expires_at: Date.now() + 600_000
    }),
    fetchImpl: async url => {
      if (url.endsWith('/voice/session')) return {ok: true, json: async () => ({ok: true, mode: 'basic', session: {id: 'live-audit-2'}, transport: {type: 'webrtc', sdp: 'v=0\r\nanswer'}})};
      if (url.endsWith('/voice/close')) return {ok: true, json: async () => ({ok: true, active: false, finalized: true, fragments: 0, blocks: 0, saved: 0, pending: 0, incomplete: false})};
      return {ok: true, json: async () => ({ok: true, active: true, started: true, context_ready: true, expires_at: Date.now() + 600_000, fragments: 0, blocks: 0, saved: 0, pending: 0})};
    }
  });

  assert.equal(await voice.start('case-audit-2'), true);
  peer.channel.onmessage({data: JSON.stringify({type: 'session.started'})});
  await tick();

  peer.ontrack({streams: [{id: 'remote-audit-2'}]});
  await tick();
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);

  allowPlay = true;
  const beforeIgnored = playCalls;

  // 1) Escape keydown must be ignored (no phantom playAudio, listener remains armed)
  win.dispatch('keydown', {type: 'keydown', key: 'Escape'});
  await tick();
  assert.equal(playCalls, beforeIgnored, 'Escape jamás dispara playAudio()');
  assert.equal(win.count('keydown'), 1);

  // 2) pointerdown on any voice control button must be ignored (prevents phantom audio & double playAudio)
  for (const sel of ['#voice-stop', '#compact-stop', '.voice-close', '#voice-interrupt', '#compact-interrupt', '#voice-mute', '#voice-play', '#compact-play']) {
    const target = {closest: s => (s.includes(sel) ? {matched: sel} : null)};
    win.dispatch('pointerdown', {type: 'pointerdown', target});
  }
  await tick();
  assert.equal(playCalls, beforeIgnored, 'pointerdown en controles de voz no debe disparar playAudio() antes del click');
  assert.equal(win.count('pointerdown'), 1);

  // 3) When output_paused === true (after interrupt()), neither pointerdown nor visibilitychange may call playAudio()
  assert.equal(voice.interrupt(), true);
  assert.equal(voice.snapshot().output_paused, true);
  const neutralTarget = {closest: () => null};
  win.dispatch('pointerdown', {type: 'pointerdown', target: neutralTarget});
  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  await tick();
  assert.equal(playCalls, beforeIgnored, 'Con output_paused=true jamás se reproduce audio fantasma');

  // 4) Unpausing via resumeAudio() resumes normally; blocking again & tapping neutral element recovers cleanly
  allowPlay = false;
  assert.equal(voice.resumeAudio(), true);
  await tick();
  assert.equal(voice.snapshot().output_paused, false);
  assert.equal(voice.snapshot().playback_blocked, true);
  assert.equal(win.count('pointerdown'), 1);

  allowPlay = true;
  const beforeRealTap = playCalls;
  win.dispatch('pointerdown', {type: 'pointerdown', target: neutralTarget});
  await tick();
  assert.equal(playCalls, beforeRealTap + 1, 'Toque fuera de controles sí dispara recuperación automática');
  assert.equal(voice.snapshot().playback_blocked, false);
  assert.equal(win.count('pointerdown'), 0);

  voice.dispose();
});

// ============================================================================
// #27: Deduplicación en Consejo y entregas (tasks.read y /board/state)
// ============================================================================
test('Ola E #27: setTab(meeting) no duplica tasks.read ni consulta /board/state o yod:ppp:read dentro de 4000 ms; clear() reinicia la ventana', async t => {
  const {createWorkspace} = await import('../despacho3d/agent-workspace-core.mjs');
  const doc = makeFakeDoc();
  const container = doc.createElement('div');

  let boardStateCalls = 0;
  let readGoalsCalls = 0;

  const caseDemo = {
    case_id: 'caso-dedup-27',
    name: 'Caso Dedup 27',
    can_enqueue: true,
    goals: {ready: true, schema: 1},
    ppp: {
      case_id: 'caso-dedup-27',
      board_case_id: 'board-dedup-27',
      scenario_id: 'esc-1',
      url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=board-dedup-27'
    }
  };
  let selection = caseDemo;

  const win = makeFakeWin({
    fetchImpl: async url => {
      const pathname = new URL(url).pathname;
      if (pathname === '/board/state') {
        boardStateCalls++;
        return Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: []});
      }
      return Response.json({ok: true, sessions: [], items: [], drafts: []});
    }
  });

  const transport = {
    async read({case_id}) {
      return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: 'Caso Dedup 27'}, documents: []}};
    },
    async readGoals() {
      readGoalsCalls++;
      return {ok: true, schema: 1, source_revision: 'sr-1', goals: []};
    },
    async mintFastSession({case_id}) {
      return {ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: Date.now() + 300_000, channel: 'human_ui'};
    },
    onMessage(fn) {
      win.addEventListener('message', fn);
      return () => win.removeEventListener('message', fn);
    },
    dispose() {}
  };

  const ws = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container,
    getSelection: () => selection,
    transport,
    ownsTransport: false,
    win,
    doc
  });
  t.after(() => ws.dispose());

  // 1) Open on 'ppp': performs initial /board/state and yod:ppp:hello (and 1 background tasks.read)
  ws.open(caseDemo, 'ppp');
  await wait(40);
  const frame = container.findAll(n => n.tagName === 'IFRAME')[0];
  assert.ok(frame);
  assert.equal(boardStateCalls, 1, 'Apertura inicial consulta /board/state una vez');
  assert.equal(readGoalsCalls, 1, 'Apertura inicial consulta tasks.read una vez');
  const boardMsgsAfterOpen = frame.postedMessages.filter(m => m.msg.type === 'yod:ppp:hello' || m.msg.type === 'yod:ppp:read').length;

  // 2) Switch immediately (< 4000ms) to 'meeting':
  //    - openLatestMeeting calls tasks.read() ONCE (must NOT trigger a 2nd background tasks.read in refresh())
  //    - /board/state and yod:ppp:read MUST be skipped (< 4000ms since last board refresh!)
  ws.setTab('meeting');
  await wait(50);
  assert.equal(readGoalsCalls, 2, 'setTab(meeting) dispara exactamente 1 tasks.read (sin duplicar background)');
  assert.equal(boardStateCalls, 1, 'setTab(meeting) dentro de 4000 ms omite /board/state redundante');
  const boardMsgsAfterMeeting = frame.postedMessages.filter(m => m.msg.type === 'yod:ppp:hello' || m.msg.type === 'yod:ppp:read').length;
  assert.equal(boardMsgsAfterMeeting, boardMsgsAfterOpen, 'setTab(meeting) dentro de 4000 ms omite yod:ppp:read/hello redundante');

  // 3) Also verify when opening directly on 'meeting' (lastTaskRead === 0!):
  //    openLatestMeeting updates lastTaskRead = Date.now() synchronously BEFORE refresh() runs,
  //    so refresh() MUST NOT fire a second simultaneous tasks.read({background:true})!
  const wsDirect = createWorkspace({
    mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
    container: makeFakeDoc().createElement('div'),
    getSelection: () => selection,
    transport,
    ownsTransport: false,
    win,
    doc: makeFakeDoc()
  });
  t.after(() => wsDirect.dispose());
  const callsBeforeDirect = readGoalsCalls;
  wsDirect.open(caseDemo, 'meeting');
  await wait(50);
  assert.equal(readGoalsCalls, callsBeforeDirect + 1, 'open(case, meeting) dispara exactamente 1 tasks.read (sin duplicar en refresh)');

  // 4) Switch to another non-ppp tab ('sources') within 4000ms -> still skips /board/state
  const boardCallsBeforeSources = boardStateCalls;
  ws.setTab('sources');
  await wait(30);
  assert.equal(boardStateCalls, boardCallsBeforeSources, 'Otra pestaña no-ppp dentro de 4000 ms tampoco repite /board/state');

  // 5) Switch back to 'ppp' -> ALWAYS refreshes /board/state
  ws.setTab('ppp');
  await wait(30);
  assert.equal(boardStateCalls, boardCallsBeforeSources + 1, 'Volver a pestaña ppp sí actualiza /board/state');

  // 6) Reset (clear) clears lastBoardRefreshAt -> reopening a new case fetches /board/state immediately
  ws.reset();
  const caseOther = {...caseDemo, case_id: 'caso-dedup-other', ppp: {...caseDemo.ppp, case_id: 'caso-dedup-other', board_case_id: 'board-other', url: 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=board-other'}};
  selection = caseOther;
  const boardCallsBeforeOther = boardStateCalls;
  ws.open(caseOther, 'sources');
  await wait(40);
  assert.equal(boardStateCalls, boardCallsBeforeOther + 1, 'Tras clear(), lastBoardRefreshAt=0 permite la primera consulta del nuevo caso');
});

// ============================================================================
// #29 lado Portal: puente de sesión embebida fail-closed
// ============================================================================
test('Ola E #29 Portal: yod:ppp:session-request valida origen/source/nonce fail-closed y entrega token de pyod_clave_v1 sin exponerlo en URL', async () => {
  const {createWorkspace} = await import('../despacho3d/agent-workspace-core.mjs');
  const VALID_TOKEN = 'sy-portero-session-token-valid-1234567890';
  const storage = new Map([['pyod_clave_v1', VALID_TOKEN]]);

  function setupWorkspace({bridge = true, throwStorage = false, customStorage = storage} = {}) {
    const doc = makeFakeDoc();
    const container = doc.createElement('div');
    const caseObj = {
      case_id: 'caso-emb-29',
      name: 'Caso Sesión Embebida',
      can_enqueue: true,
      goals: {ready: false},
      ppp: {
        case_id: 'caso-emb-29',
        board_case_id: 'board-emb-29',
        scenario_id: 'esc-1',
        url: bridge
          ? 'https://yodesarrollomx.github.io/potenciales-yod/mixto.html?open=board-emb-29'
          : 'https://docs.google.com/spreadsheets/d/SYNTHETIC_ONLY/edit'
      }
    };
    let selection = caseObj;
    const win = makeFakeWin({
      storage: customStorage,
      throwStorage,
      fetchImpl: async () => Response.json({ok: true, server_at: new Date().toISOString(), tablero: null, proposals: []})
    });
    const transport = {
      async read({case_id}) {
        return {ok: true, case_id, source_revision: 'sr-1', state: {case_id, revision: 'sr-1', active_job_id: '', updated_at: '2026-12-20T12:00:00.000Z'}, context: {identity: {case_id, name: caseObj.name}, documents: []}};
      },
      async mintFastSession({case_id}) {
        return {ok: true, case_id, endpoint: CLOUD_ENDPOINT, token: makeFastToken(case_id), expires_at: Date.now() + 300_000, channel: 'human_ui'};
      },
      onMessage(fn) { win.addEventListener('message', fn); return () => win.removeEventListener('message', fn); },
      dispose() {}
    };
    const ws = createWorkspace({
      mountAvatarCard: () => ({open() {}, clear() {}, dispose() {}}),
      container,
      getSelection: () => selection,
      transport,
      ownsTransport: false,
      win,
      doc
    });
    ws.open(caseObj, 'ppp');
    return {ws, win, container, setSelection: s => { selection = s; }};
  }

  // 1) Valid request -> replies with exact token to exact boardLink.origin
  {
    const {ws, win, container, setSelection} = setupWorkspace();
    await wait(30);
    const frame = container.findAll(n => n.tagName === 'IFRAME')[0];
    assert.ok(frame);
    assert.equal(frame.src.includes(VALID_TOKEN), false, 'El token jamás aparece en la URL del iframe');

    const nonce = 'nonce-valid-12345678';
    win.emitMessage({
      origin: PPP_ORIGIN,
      source: frame.contentWindow,
      data: {type: 'yod:ppp:session-request', version: 1, nonce}
    });
    const grants = frame.postedMessages.filter(m => m.msg.type === 'yod:ppp:session-grant');
    assert.equal(grants.length, 1);
    assert.equal(grants[0].targetOrigin, PPP_ORIGIN);
    assert.deepEqual(grants[0].msg, {type: 'yod:ppp:session-grant', version: 1, nonce, token: VALID_TOKEN});

    // 2) Foreign origin -> rejected (0 replies)
    const before = frame.postedMessages.length;
    win.emitMessage({
      origin: 'https://evil.example',
      source: frame.contentWindow,
      data: {type: 'yod:ppp:session-request', version: 1, nonce: 'nonce-evil-origin'}
    });
    assert.equal(frame.postedMessages.length, before);

    // 3) Spoofed e.source -> rejected (0 replies)
    win.emitMessage({
      origin: PPP_ORIGIN,
      source: {postMessage() {}},
      data: {type: 'yod:ppp:session-request', version: 1, nonce: 'nonce-evil-source'}
    });
    assert.equal(frame.postedMessages.length, before);

    // 4) Invalid nonces & wrong version -> rejected (0 replies)
    for (const bad of [
      {type: 'yod:ppp:session-request', version: 1, nonce: 'short'},
      {type: 'yod:ppp:session-request', version: 1, nonce: 'a'.repeat(129)},
      {type: 'yod:ppp:session-request', version: 1, nonce: 'has space here!'},
      {type: 'yod:ppp:session-request', version: 1, nonce: 12345678},
      {type: 'yod:ppp:session-request', version: 2, nonce: 'nonce-wrong-ver-1234'}
    ]) {
      win.emitMessage({origin: PPP_ORIGIN, source: frame.contentWindow, data: bad});
    }
    assert.equal(frame.postedMessages.length, before);

    // 5) Revoked selection -> fail-closed (0 replies)
    setSelection(null);
    win.emitMessage({
      origin: PPP_ORIGIN,
      source: frame.contentWindow,
      data: {type: 'yod:ppp:session-request', version: 1, nonce: 'nonce-after-revoke'}
    });
    assert.equal(frame.postedMessages.length, before);

    ws.dispose();
  }

  // 6) Absent / malformed / throwing localStorage -> replies token: null cleanly
  for (const cfg of [
    {customStorage: new Map()},
    {customStorage: new Map([['pyod_clave_v1', 'too-short']])},
    {customStorage: new Map([['pyod_clave_v1', 'token with space 1234567890']])},
    {customStorage: new Map([['pyod_clave_v1', 'x'.repeat(513)]])},
    {throwStorage: true}
  ]) {
    const {ws, win, container} = setupWorkspace(cfg);
    await wait(25);
    const frame = container.findAll(n => n.tagName === 'IFRAME')[0];
    win.emitMessage({
      origin: PPP_ORIGIN,
      source: frame.contentWindow,
      data: {type: 'yod:ppp:session-request', version: 1, nonce: 'nonce-null-case-1234'}
    });
    const grants = frame.postedMessages.filter(m => m.msg.type === 'yod:ppp:session-grant');
    assert.equal(grants.length, 1);
    assert.equal(grants[0].targetOrigin, PPP_ORIGIN);
    assert.deepEqual(grants[0].msg, {type: 'yod:ppp:session-grant', version: 1, nonce: 'nonce-null-case-1234', token: null});
    ws.dispose();
  }

  // 7) Unbridged iframe (Google Sheet) -> fail-closed (0 replies)
  {
    const {ws, win, container} = setupWorkspace({bridge: false});
    await wait(25);
    const frame = container.findAll(n => n.tagName === 'IFRAME')[0];
    win.emitMessage({
      origin: 'https://docs.google.com',
      source: frame.contentWindow,
      data: {type: 'yod:ppp:session-request', version: 1, nonce: 'nonce-unbridged-1234'}
    });
    assert.equal(frame.postedMessages.length, 0);
    ws.dispose();
  }
});

// ============================================================================
// Guardrails Portal: agents.js === 470 B & 0 archivos PR #398
// ============================================================================
test('Ola E guardrails Portal: despacho3d/agents.js = 470 B y 0 archivos de Sala de Edición (PR #398) tocados', () => {
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470);
  const pr398 = new Set([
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
  let baseRef = null;
  for (const candidate of ['origin/main', 'main']) {
    try {
      execFileSync('git', ['rev-parse', '--verify', '--quiet', candidate], {cwd: ROOT, stdio: 'ignore'});
      baseRef = candidate;
      break;
    } catch {}
  }
  if (baseRef) {
    const changed = execFileSync('git', ['diff', '--name-only', baseRef], {cwd: ROOT, encoding: 'utf8'})
      .split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    assert.deepEqual(changed.filter(f => pr398.has(f)), []);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'despacho3d/agent-workspace-core.mjs'), 'utf8'), /getUserMedia|sessionStorage|localStorage|innerHTML/);
});
