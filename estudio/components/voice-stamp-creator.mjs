// M6-02 (R2 🔴 #5) · Creador por voz SOLO con reconocimiento local verificado + 4 estampas visuales

export function isVerifiedLocalSpeechAvailable(adapter = null) {
  if (adapter?.isLocalVerified === true && typeof adapter.transcribeLocal === 'function') {
    return true;
  }
  const SpeechRec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  // Conforme a MDN: sólo activar si el navegador acredita procesamiento 100% local (processLocally).
  return Boolean(SpeechRec && typeof SpeechRec.available === 'function' && SpeechRec.prototype && 'processLocally' in SpeechRec.prototype);
}

/** Dictado sólo si el navegador lo procesa en el propio equipo; si no, devuelve null y el botón no se muestra. */
export async function dictateLocally() {
  const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!isVerifiedLocalSpeechAvailable()) return null;
  try {
    if (await Rec.available({langs: ['es-MX'], processLocally: true}) !== 'available') return null;
    return await new Promise(resolve => {
      const rec = new Rec(); rec.lang = 'es-MX'; rec.processLocally = true;
      rec.onresult = e => resolve(e.results?.[0]?.[0]?.transcript || ''); rec.onerror = () => resolve(null); rec.onend = () => resolve('');
      rec.start();
    });
  } catch { return null; }
}
