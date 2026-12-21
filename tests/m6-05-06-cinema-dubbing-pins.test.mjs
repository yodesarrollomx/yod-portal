import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {MAX_ACTIVE_DECODERS, createDoubleBufferState} from '../estudio/components/sequence-player.mjs';
import {SFX_PAD_CATALOG, startRealDubbingCapture} from '../estudio/components/dubbing-booth.mjs';
import {REACTION_STICKERS, formatTimecodeMs} from '../estudio/components/timecode-pins.mjs';

const ROOT = path.resolve('.');

test('M6-05: reproductor double-buffer con 50 clips mantiene <=2 decodificadores activos y libera previos', () => {
  const scenes = Array.from({length: 50}, (_, i) => ({id: `sc-${i + 1}`, order: i + 1, durationSec: 10}));
  const buf = createDoubleBufferState(scenes);
  assert.equal(buf.getTotal(), 50);
  assert.equal(buf.getActiveSlots().length, 2);

  for (let i = 0; i < 49; i++) {
    buf.stepNext();
    assert.ok(buf.getActiveSlots().length <= MAX_ACTIVE_DECODERS);
  }
  assert.equal(buf.getMaxObservedDecoders(), 2);
  assert.equal(buf.getReleasedIds().length, 49);
  assert.equal(buf.getCurrent().id, 'sc-50');
  assert.ok(SFX_PAD_CATALOG.length >= 5);
});

test('M6-05 (Ola 3): doblaje usa getUserMedia + MediaRecorder y libera pistas al detener', async () => {
  let trackStopped = 0;
  let recorderStopped = false;
  let savedResult = null;
  class FakeRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      recorderStopped = true;
      this.ondataavailable?.({data: {size: 512}});
      this.onstop?.();
    }
  }
  const fakeMediaDevices = {
    async getUserMedia() {
      return {getTracks: () => [{stop() { trackStopped += 1; }}]};
    }
  };
  const cap = await startRealDubbingCapture({
    mediaDevices: fakeMediaDevices,
    MediaRecorderImpl: FakeRecorder,
    onStopped: res => { savedResult = res; }
  });
  assert.equal(cap.ok, true);
  cap.stop();
  assert.equal(recorderStopped, true);
  assert.equal(trackStopped, 1);
  assert.equal(savedResult?.chunkCount, 1);
  assert.equal((await startRealDubbingCapture({mediaDevices: null, MediaRecorderImpl: null})).code, 'microphone_unavailable');
});

test('M6-06: timecode mm:ss.ms exacto, stickers táctiles y 0 innerHTML en módulos Ola 3', () => {
  assert.equal(formatTimecodeMs(0), '00:00.000');
  assert.equal(formatTimecodeMs(65_432), '01:05.432');
  assert.deepEqual([...REACTION_STICKERS], ['⭐', '🔥', '😂', '❤️', '😮']);

  for (const f of [
    'estudio/components/sequence-player.mjs',
    'estudio/components/dubbing-booth.mjs',
    'estudio/components/premiere-theater.mjs',
    'estudio/components/timecode-pins.mjs'
  ]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `Uso inseguro de innerHTML en ${f}`);
  }
});
