// M6-04 · YOD Cine — Estudio de Tomas: subida multi-toma, ⭐ estrella, último cuadro PNG y Paquete IA Universal
import {compilePreviewPrompt, el} from '../lib/estudio-client-core.mjs';

export function buildClientUniversalPackage({scene, previousScene, characters = []}) {
  const prevTakes = Array.isArray(previousScene?.takes) ? previousScene.takes : [];
  const prevStar = prevTakes.find(t => t.id === previousScene?.activeTakeId) || prevTakes[prevTakes.length - 1] || null;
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
    targets: ['Veo 3', 'Sora', 'Kling', 'Runway', 'Seedance']
  };
}

/**
 * Extrae el último cuadro como PNG en cliente usando <video>+<canvas>,
 * revocando inmediatamente el objectURL temporal para cuidar los 2.7 GB de RAM.
 */
export async function extractLastFramePngFromFile(file) {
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

    const targetTime = Math.max(0, (Number(video.duration) || 1) - 0.12);
    video.currentTime = targetTime;
    await new Promise((resolve) => {
      video.addEventListener('seeked', resolve, {once: true});
      setTimeout(resolve, 1200);
    });

    const canvas = document.createElement('canvas');
    const w = Math.min(640, video.videoWidth || 320);
    const h = Math.round(w * ((video.videoHeight || 180) / (video.videoWidth || 320)));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(video, 0, 0, w, h);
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

  // Subida de video (.mp4/.webm)
  const fileInput = el('input', {
    type: 'file',
    accept: 'video/mp4,video/webm,video/quicktime',
    hidden: true,
    onChange: async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      statusEl.textContent = '✨ Preparando tu video…';
      const lastFrameDataUrl = await extractLastFramePngFromFile(file);
      onAppendTake?.(scene.id, {
        fileName: file.name,
        mimeType: file.type || 'video/mp4',
        sizeBytes: file.size,
        lastFrameDataUrl,
        sourceLabel: 'upload'
      });
      statusEl.textContent = '🌟 ¡Toma guardada!';
      fileInput.value = '';
    }
  });

  const uploadBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ok',
    style: 'min-height:60px;',
    text: mode === 'kid' ? '📹 ¡Subir mi video!' : '📹 Subir nueva toma (.mp4/.webm)',
    onClick: () => fileInput.click()
  });

  const actionRow = el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [uploadBtn, fileInput, statusEl]);

  if (mode === 'director') {
    const pkgBtn = el('button', {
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
    });
    actionRow.appendChild(pkgBtn);
  }
  card.appendChild(actionRow);

  // Galería multi-toma no destructiva
  if (!takes.length) {
    card.appendChild(el('div', {class: 'cine-muted', text: mode === 'kid' ? 'Sube tu primer video aquí.' : 'Sin tomas aún. Sube Toma 1 o usa el Paquete IA Universal.'}));
  } else {
    const list = el('div', {class: 'cine-scene-list'}, takes.map(tk => {
      const isStar = tk.id === scene.activeTakeId;
      const box = el('div', {class: `cine-scene-tile${isStar ? ' cine-scene-tile--selected' : ''}`}, [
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
      return box;
    }));
    card.appendChild(list);
  }

  return card;
}
