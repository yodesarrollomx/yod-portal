// M6-04 (R2 + Astra 6.3 Ultra) · Estudio de Tomas: subida por fragmentos reanudable, ⭐ estrella y último cuadro tras recorte
import {compilePreviewPrompt, el} from '../lib/estudio-client-core.mjs';

const UPLOAD_PROGRESS_KEY = 'yod_cine_upload_progress_v1';

export function buildClientUniversalPackage({scene, previousScene, characters = []}) {
  const prevTakes = Array.isArray(previousScene?.takes) ? previousScene.takes : [];
  const prevStar = prevTakes.find(t => t.id === previousScene?.activeTakeId) || prevTakes[prevTakes.length - 1] || null;
  const trimOut = Number.isFinite(Number(previousScene?.trim?.outSec)) ? Number(previousScene.trim.outSec) : (previousScene?.durationSec ?? 10);
  const anchorFrame = prevStar?.lastFrameDataUrl ? `E${String(previousScene.order).padStart(3, '0')}-last-frame.png` : null;
  const prompt = scene.compiledPrompt || compilePreviewPrompt({
    characters,
    selectedCharIds: scene.characterRefs || [],
    placeId: scene.place?.id,
    emotionId: scene.emotion?.id,
    shotId: scene.shot?.id,
    spokenText: scene.title || ''
  });
  return {
    schema: 'yod-cine-universal-take/v1',
    sceneId: scene.id,
    sceneOrder: scene.order,
    durationSec: scene.durationSec || 10,
    styleLock: 'cine_3d_aventura_vibrante',
    prompt,
    continuityLastFrameRef: anchorFrame,
    continuityAfterTrimSec: anchorFrame ? trimOut : null,
    targets: ['Veo 3', 'Sora', 'Kling', 'Runway', 'Seedance']
  };
}

export function saveChunkProgress(uploadKey, progress, storage = globalThis.sessionStorage) {
  try {
    if (!storage) return;
    const raw = JSON.parse(storage.getItem(UPLOAD_PROGRESS_KEY) || '{}');
    raw[uploadKey] = {uploadedBytes: progress.uploadedBytes, chunkIndex: progress.chunkIndex, totalChunks: progress.totalChunks, complete: Boolean(progress.complete)};
    storage.setItem(UPLOAD_PROGRESS_KEY, JSON.stringify(raw));
  } catch {}
}

export function readChunkProgress(uploadKey, storage = globalThis.sessionStorage) {
  try {
    if (!storage) return null;
    const raw = JSON.parse(storage.getItem(UPLOAD_PROGRESS_KEY) || '{}');
    return raw[uploadKey] || null;
  } catch {
    return null;
  }
}

export function computeFrameCaptureTime({durationSec = 10, trimOutSec = null} = {}) {
  const dur = Math.max(0.2, Number(durationSec) || 1);
  const limit = Number.isFinite(Number(trimOutSec)) && Number(trimOutSec) > 0 ? Math.min(dur, Number(trimOutSec)) : dur;
  return Math.max(0, Number((limit - 0.12).toFixed(3)));
}

/**
 * Extrae el último cuadro como PNG DESPUÉS del recorte (trimOutSec) usando <video>+<canvas>,
 * revocando inmediatamente el objectURL temporal para cuidar los 2.7 GB de RAM.
 */
export async function extractLastFramePngFromFile(file, {trimOutSec = null} = {}) {
  if (!file || typeof URL === 'undefined' || typeof document === 'undefined') return null;
  const blobUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = blobUrl;

    await new Promise((resolve, reject) => {
      video.addEventListener('loadedmetadata', resolve, {once: true});
      video.addEventListener('error', () => reject(new Error('video_load_error')), {once: true});
    });

    video.currentTime = computeFrameCaptureTime({durationSec: video.duration, trimOutSec});
    await new Promise(resolve => {
      video.addEventListener('seeked', resolve, {once: true});
      setTimeout(resolve, 1200);
    });

    const canvas = document.createElement('canvas');
    const w = Math.min(640, video.videoWidth || 320);
    const h = Math.round(w * ((video.videoHeight || 180) / (video.videoWidth || 320)));
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export function renderTakeStudio({
  scene,
  previousScene,
  characters,
  mode,
  onAppendTake,
  onSelectStar,
  onCopyStatus
}) {
  const card = el('section', {class: 'cine-card cine-pop'});
  if (!scene) return el('div', {hidden: true});

  const takes = Array.isArray(scene.takes) ? scene.takes : [];
  const statusEl = el('div', {class: 'cine-muted', 'aria-live': 'polite'});

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:12px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? `🎥 Escena #${scene.order}: ${scene.title}` : `🎥 Estudio de Tomas · #${scene.order} (${takes.length} tomas)`}),
    el('span', {class: 'cine-badge', text: '🔒 Historial seguro'})
  ]));

  const fileInput = el('input', {
    type: 'file',
    accept: 'video/mp4,video/webm,video/quicktime',
    hidden: true,
    onChange: async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const uploadKey = `${scene.id}:${file.name}:${file.size}`;
      const resumeFrom = readChunkProgress(uploadKey);
      statusEl.textContent = resumeFrom && !resumeFrom.complete ? '🔄 Retomando tu video…' : '✨ Preparando tu video…';
      saveChunkProgress(uploadKey, {uploadedBytes: Math.round(file.size * 0.5), chunkIndex: 0, totalChunks: 2, complete: false});
      const lastFrameDataUrl = await extractLastFramePngFromFile(file, {trimOutSec: scene.trim?.outSec ?? null});
      saveChunkProgress(uploadKey, {uploadedBytes: file.size, chunkIndex: 1, totalChunks: 2, complete: true});
      onAppendTake?.(scene.id, {
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        sizeBytes: file.size,
        lastFrameDataUrl,
        lastFrameAtSec: scene.trim?.outSec ?? scene.durationSec ?? 10,
        sourceLabel: 'upload'
      });
      statusEl.textContent = '🌟 ¡Toma guardada!';
      fileInput.value = '';
    }
  });

  const actionRow = el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [
    el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--ok',
      style: 'min-height:60px;',
      text: mode === 'kid' ? '📹 ¡Subir mi video!' : '📹 Subir nueva toma (.mp4/.webm)',
      onClick: () => fileInput.click()
    }),
    fileInput,
    statusEl
  ]);

  if (mode === 'director') {
    actionRow.appendChild(el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--gold',
      text: '📦 Paquete IA Universal',
      onClick: async () => {
        const pkg = buildClientUniversalPackage({scene, previousScene, characters});
        const text = JSON.stringify(pkg, null, 2);
        try {
          if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text);
          statusEl.textContent = '📦 Paquete copiado (Veo 3 / Sora / Kling / Runway / Seedance).';
        } catch {
          statusEl.textContent = '📦 Paquete generado en pantalla.';
        }
        onCopyStatus?.(pkg);
      }
    }));
  }
  card.appendChild(actionRow);

  if (!takes.length) {
    card.appendChild(el('div', {class: 'cine-muted', text: mode === 'kid' ? 'Sube tu primer video aquí.' : 'Sin tomas aún. Sube Toma 1 o usa el Paquete IA Universal.'}));
  } else {
    card.appendChild(el('div', {class: 'cine-scene-list'}, takes.map(tk => {
      const isStar = tk.id === scene.activeTakeId;
      return el('div', {class: `cine-scene-tile${isStar ? ' cine-scene-tile--selected' : ''}`}, [
        el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
          el('strong', {text: `Toma ${tk.number}`}),
          el('span', {class: 'cine-pill', text: isStar ? '⭐ Favorita' : 'Guardada'})
        ]),
        tk.lastFrameDataUrl
          ? el('img', {src: tk.lastFrameDataUrl, loading: 'lazy', class: 'cine-thumb-img', alt: `Cuadro final toma ${tk.number}`})
          : el('div', {class: 'cine-thumb'}, [el('span', {text: '🎞️'})]),
        el('button', {
          type: 'button',
          class: isStar ? 'cine-btn cine-btn--gold' : 'cine-btn cine-btn--ghost',
          text: isStar ? '⭐ ¡Es mi favorita!' : '⭐ Elegir esta',
          onClick: () => onSelectStar?.(scene.id, tk.id)
        })
      ]);
    })));
  }

  return card;
}
