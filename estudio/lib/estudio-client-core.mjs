// M6-01/M6-02 (R2) · YOD Cine — Núcleo ligero cliente (paridad anti-marcas con Cloud, 0 jerga Modo Niño)

export const STYLE_CINE_3D_AVENTURA = Object.freeze({
  id: 'cine_3d_aventura_vibrante',
  label: 'Cine 3D Aventura Vibrante',
  promptFragment:
    'high-craft vibrant 3D animated feature film look, saturated warm cheerful palette (#2DA9FF sky blue, #FF5C5C coral, #FFC93C golden yellow, #22C58B emerald), expressive eyes with luminous catchlights, tactile fabric and hair textures, warm golden rim light, shallow depth of field'
});

// Diccionario visible EXCLUSIVO para Modo Niño (5+ años) — 0 jerga técnica.
export const KID_COPY = Object.freeze({
  appTitle: 'Mi Estudio Mágico',
  privacyBadge: '🔒 Solo familia',
  whoLabel: '¿Quién sale?',
  whereLabel: '¿Dónde están?',
  feelingLabel: '¿Cómo se sienten?',
  shotLabel: '¿Cómo se ve?',
  voiceBtn: '🎤 Cuéntame qué pasa aquí',
  voiceListening: '👂 ¡Te escucho! Habla cuando quieras…',
  voiceUnavailable: '¡Toca tus estampas mágicas para armar tu escena!',
  createBtn: '✨ ¡Crear mi escena!',
  watchBtn: '🎬 ¡Ver mi película!',
  unlockParentBtn: '🔒 Papá / Mamá',
  parentalTitle: 'Solo papá o mamá',
  parentalHint: 'Escribe los 4 números mágicos',
  parentalChecking: 'Revisando…',
  parentalUnavailable: 'Pide ayuda a un adulto desde el modo conectado.',
  parentalWrong: 'Intenta otra vez con ayuda de un adulto.',
  blockedAction: 'Pide ayuda a un adulto para hacer esto.',
  scenesHeading: 'Tu historia'
});

export const STAMP_CATALOG = Object.freeze({
  places: Object.freeze([
    {id: 'casa', icon: '🏡', label: 'Casa'},
    {id: 'bosque', icon: '🌳', label: 'Bosque'},
    {id: 'espacio', icon: '🚀', label: 'Espacio'},
    {id: 'playa', icon: '🏖️', label: 'Playa'},
    {id: 'castillo', icon: '🏰', label: 'Castillo'},
    {id: 'parque', icon: '🎢', label: 'Parque'}
  ]),
  emotions: Object.freeze([
    {id: 'alegre', icon: '😄', label: 'Felices'},
    {id: 'sorpresa', icon: '😱', label: 'Sorpresa'},
    {id: 'heroe', icon: '🦸', label: 'Valientes'},
    {id: 'risa', icon: '😂', label: 'Risas'},
    {id: 'misterio', icon: '🧐', label: 'Misterio'},
    {id: 'calma', icon: '😴', label: 'Calma'}
  ]),
  shots: Object.freeze([
    {id: 'lejos', icon: '🔭', label: 'Lejos', camera: 'wide establishing shot'},
    {id: 'cerca', icon: '🔍', label: 'De cerca', camera: 'expressive close-up'},
    {id: 'accion', icon: '🎢', label: 'Acción', camera: 'dynamic tracking shot'},
    {id: 'magia', icon: '✨', label: 'Mágica', camera: 'orbiting hero shot with golden particles'}
  ])
});

const KID_BLOCKED_ACTIONS = new Set([
  'delete_scene', 'delete_take', 'switch_to_director', 'share_link', 'ai_spend', 'export_public'
]);

// R2 🟠 #6: paridad 100% con cloud/estudio-bible.mjs (incl. marvel, lego, frozen, toy story, shrek).
export const TRADEMARK_RULES = Object.freeze([
  [/\bsuper\s+mario\s+bros\.?(?:\s+la\s+pel[ií]cula|\s+movie)?\b/gi, 'película 3D de aventura vibrante'],
  [/\bmario\b/gi, 'héroe aventurero'],
  [/\bluigi\b/gi, 'hermano explorador'],
  [/\bprincess\s+peach\b|\bprincesa\s+peach\b/gi, 'líder del reino colorido'],
  [/\bbowser\b/gi, 'titán dragón de lava'],
  [/\bnintendo\b/gi, 'aventura animada'],
  [/\billumination\b/gi, 'estudio 3D colorido'],
  [/\bpixar\b/gi, 'animación 3D cinematográfica'],
  [/\bdisney\b/gi, 'cuento animado moderno'],
  [/\bdreamworks\b/gi, 'comedia 3D dinámica'],
  [/\bghibli\b/gi, 'fantasía cálida ilustrada'],
  [/\bmarvel\b/gi, 'equipo de superhéroes'],
  [/\blego\b/gi, 'bloques armables'],
  [/\bfrozen\b/gi, 'aventura en la nieve'],
  [/\btoy\s+story\b/gi, 'juguetes vivientes'],
  [/\bminions\b/gi, 'ayudantes traviesos'],
  [/\bshrek\b/gi, 'ogro simpático']
]);

const TRADEMARK_DETECT_RE = /\b(super\s+mario(?:\s+bros)?|mario|luigi|princess\s+peach|princesa\s+peach|bowser|nintendo|illumination|pixar|disney|dreamworks|ghibli|marvel|lego|frozen|toy\s+story|minions|shrek)\b/i;

export function sanitizePromptText(text = '') {
  let out = String(text ?? '');
  for (const [re, rep] of TRADEMARK_RULES) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function assertNoTrademarksClient(text = '') {
  const m = String(text ?? '').match(TRADEMARK_DETECT_RE);
  return m ? {ok: false, code: 'trademark_in_prompt', term: m[0]} : {ok: true};
}

export function canPerformClientAction({mode = 'kid', action, parentalUnlocked = false}) {
  if (mode !== 'kid' || parentalUnlocked) return {ok: true};
  if (KID_BLOCKED_ACTIONS.has(action)) {
    return {ok: false, code: 'parental_lock_required', message: KID_COPY.blockedAction};
  }
  return {ok: true};
}

export function compilePreviewPrompt({characters = [], selectedCharIds = [], placeId, emotionId, shotId, spokenText = ''}) {
  const place = STAMP_CATALOG.places.find(p => p.id === placeId) || STAMP_CATALOG.places[0];
  const emotion = STAMP_CATALOG.emotions.find(e => e.id === emotionId) || STAMP_CATALOG.emotions[0];
  const shot = STAMP_CATALOG.shots.find(s => s.id === shotId) || STAMP_CATALOG.shots[0];
  const chosen = characters.filter(c => selectedCharIds.includes(c.id));
  const parts = [STYLE_CINE_3D_AVENTURA.promptFragment];
  if (chosen.length) {
    parts.push('Characters: ' + chosen.map(c => `${c.name} (${c.hairAndEyes}; outfit: ${c.outfitFixed})`).join('; '));
  }
  parts.push(`Location: ${place.label}`);
  parts.push(`Emotion: ${emotion.label}`);
  parts.push(`Camera: ${shot.camera}`);
  if (spokenText.trim()) parts.push(`Action: ${spokenText.trim()}`);
  return sanitizePromptText(parts.join('. ') + '.');
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children) {
    if (child == null) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}
