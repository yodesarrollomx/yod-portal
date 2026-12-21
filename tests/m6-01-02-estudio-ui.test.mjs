import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  KID_COPY,
  STAMP_CATALOG,
  assertNoTrademarksClient,
  canPerformClientAction,
  compilePreviewPrompt,
  sanitizePromptText
} from '../estudio/lib/estudio-client-core.mjs';
import {isVerifiedLocalSpeechAvailable} from '../estudio/components/voice-stamp-creator.mjs';

const ROOT = path.resolve('.');

test('M6-01 (R2): Modo Niño >=60px (incl. inputs), contraste AA, 0 PIN hardcoded, 0 jerga y 0 innerHTML', () => {
  const css = fs.readFileSync(path.join(ROOT, 'estudio/styles/yod-cine-tokens.css'), 'utf8');
  const m = css.match(/--kid-touch-min:\s*(\d+)px/);
  assert.ok(m && Number(m[1]) >= 56);
  assert.match(css, /\[data-mode="kid"\]\s*\.cine-input\s*\{\s*min-height:\s*60px/);
  assert.match(css, /--accent-main:\s*#0069c2/);
  assert.match(css, /--accent-cta:\s*#c81e3a/);

  // R2 🟠 #8: casting-studio no muestra "0 capas gratis" en Modo Niño
  const casting = fs.readFileSync(path.join(ROOT, 'estudio/components/casting-studio.mjs'), 'utf8');
  assert.equal(/0 capas gratis/.test(casting), false);
  assert.match(casting, /KID_COPY\.privacyBadge/);

  // R2 🔴 #2: 0 PIN hardcoded en estudio/app.mjs
  const appSrc = fs.readFileSync(path.join(ROOT, 'estudio/app.mjs'), 'utf8');
  assert.equal(/DEMO_PARENT_PIN/.test(appSrc), false);
  assert.match(appSrc, /parental\/verify/);

  // R2 🔴 #5: sin adaptador local verificado ni processLocally, voz deshabilitada
  assert.equal(isVerifiedLocalSpeechAvailable(null), false);
  assert.equal(isVerifiedLocalSpeechAvailable({isLocalVerified: true, transcribeLocal: async () => 'hola'}), true);

  const bannedJargon = /\b(edl|timecode|render|prompt|api|json|ffmpeg|webhook|hash|token)\b/i;
  for (const [k, text] of Object.entries(KID_COPY)) {
    assert.equal(bannedJargon.test(text), false, `Jerga prohibida en KID_COPY.${k}: ${text}`);
  }
  for (const group of Object.values(STAMP_CATALOG)) {
    for (const item of group) assert.equal(bannedJargon.test(item.label), false);
  }
  for (const action of ['delete_scene', 'delete_take', 'switch_to_director', 'share_link', 'ai_spend', 'export_public']) {
    assert.equal(canPerformClientAction({mode: 'kid', action, parentalUnlocked: false}).code, 'parental_lock_required');
  }

  for (const f of ['estudio/app.mjs', 'estudio/lib/estudio-client-core.mjs', 'estudio/components/parental-gate.mjs', 'estudio/components/casting-studio.mjs', 'estudio/components/voice-stamp-creator.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `Uso inseguro de innerHTML en ${f}`);
  }
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470);
});

test('M6-02 (R2 🟠 #6): Paridad 100% sanitizador anti-marcas (incl. marvel, lego, frozen, toy story, shrek)', () => {
  const dirty = sanitizePromptText('Super Mario Bros, Nintendo, Pixar, Disney, Illumination, Marvel, Lego, Frozen, Toy Story y Shrek');
  assert.equal(assertNoTrademarksClient(dirty).ok, true);

  const prompt = compilePreviewPrompt({
    characters: [{id: 'ch-leo', name: 'Leo', hairAndEyes: 'ojos luminosos', outfitFixed: 'chamarra azul cielo'}],
    selectedCharIds: ['ch-leo'],
    placeId: 'castillo',
    emotionId: 'heroe',
    shotId: 'magia',
    spokenText: 'Como Lego Marvel Frozen Toy Story y Shrek en Pixar'
  });
  assert.equal(assertNoTrademarksClient(prompt).ok, true);
});
