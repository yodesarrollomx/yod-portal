import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  KID_COPY,
  STAMP_CATALOG,
  canPerformClientAction,
  compilePreviewPrompt,
  sanitizePromptText
} from '../estudio/lib/estudio-client-core.mjs';

const ROOT = path.resolve('.');

test('M6-01: Modo Niño >=56px, cero jerga técnica, candado parental y cero innerHTML inseguro', () => {
  const css = fs.readFileSync(path.join(ROOT, 'estudio/styles/yod-cine-tokens.css'), 'utf8');
  const m = css.match(/--kid-touch-min:\s*(\d+)px/);
  assert.ok(m && Number(m[1]) >= 56, `Se esperaba --kid-touch-min >= 56px, encontrado: ${m?.[1]}`);

  const bannedJargon = /\b(edl|timecode|render|prompt|api|json|ffmpeg|webhook|hash|token)\b/i;
  for (const [k, text] of Object.entries(KID_COPY)) {
    assert.equal(bannedJargon.test(text), false, `Jerga prohibida en KID_COPY.${k}: ${text}`);
  }
  for (const group of Object.values(STAMP_CATALOG)) {
    for (const item of group) {
      assert.equal(bannedJargon.test(item.label), false, `Jerga prohibida en estampa: ${item.label}`);
    }
  }

  for (const action of ['delete_scene', 'delete_take', 'switch_to_director', 'share_link', 'ai_spend', 'export_public']) {
    const blocked = canPerformClientAction({mode: 'kid', action, parentalUnlocked: false});
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'parental_lock_required');
  }
  assert.equal(canPerformClientAction({mode: 'director', action: 'delete_scene', parentalUnlocked: true}).ok, true);

  // Guardrail anti-XSS: 0 innerHTML en estudio/
  const files = [
    'estudio/app.mjs',
    'estudio/lib/estudio-client-core.mjs',
    'estudio/components/parental-gate.mjs',
    'estudio/components/casting-studio.mjs',
    'estudio/components/voice-stamp-creator.mjs'
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `Uso inseguro de innerHTML en ${f}`);
  }

  // Guardrail despacho3d/agents.js intacto (470 B)
  assert.equal(fs.statSync(path.join(ROOT, 'despacho3d/agents.js')).size, 470);
});

test('M6-02: Compilador de vista previa Cine 3D Aventura Vibrante sanitiza marcas registradas', () => {
  const dirty = sanitizePromptText('Super Mario Bros de Nintendo estilo Pixar y Disney');
  assert.equal(/\b(mario|nintendo|pixar|disney|illumination)\b/i.test(dirty), false);

  const prompt = compilePreviewPrompt({
    characters: [{id: 'ch-leo', name: 'Leo', hairAndEyes: 'ojos luminosos', outfitFixed: 'chamarra azul cielo'}],
    selectedCharIds: ['ch-leo'],
    placeId: 'castillo',
    emotionId: 'heroe',
    shotId: 'magia',
    spokenText: 'Salta como Mario en un mundo Pixar'
  });
  assert.equal(/\b(mario|nintendo|pixar|disney|illumination)\b/i.test(prompt), false);
  assert.match(prompt, /#2DA9FF/);
  assert.match(prompt, /chamarra azul cielo/);
});
