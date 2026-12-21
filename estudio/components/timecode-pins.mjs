// M6-06 (R4) · YOD Cine — Stickers de reacción en timecodeMs real (Modo Niño) y Chinches por mm:ss.ms (Modo Director)

export const REACTION_STICKERS = Object.freeze(['⭐', '🔥', '😂', '❤️', '😮']);

export function formatTimecodeMs(ms = 0) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const millis = safe % 1000;
  const totalSec = Math.floor(safe / 1000);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createReactionStickerPin({sticker, timecodeMs = 0} = {}) {
  return {
    id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'sticker',
    sticker,
    timecodeMs: Math.max(0, Math.round(Number(timecodeMs) || 0)),
    status: 'abierta'
  };
}

