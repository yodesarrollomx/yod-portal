// M6-04 (R3-3 y R3-6) · Estudio de Tomas: subida HTTP reanudable confirmada por Drive, ⭐ estrella y regeneración de último cuadro tras recorte
import {compilePreviewPrompt, el, sanitizeMediaUrl} from '../lib/estudio-client-core.mjs';

const UPLOAD_PROGRESS_KEY = 'yod_cine_upload_progress_v1';
const FINGERPRINT_CHUNK_BYTES = 2 * 1024 * 1024;
const MAX_CLIENT_CLIP_BYTES = 150 * 1024 * 1024;
const ALLOWED_CLIENT_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const ALLOWED_CLIENT_VIDEO_EXT_RE = /\.(mp4|webm|mov)$/i;
const FP_SUFFIX_RE = /:fp=(?:sha256-tree:[a-f0-9]{64}|fnv-tree:[a-f0-9]{32}|sha256:[a-f0-9]+)$/i;

export function validateClientClipFile(file) {
  if (!file) return {ok: false, code: 'missing_file'};
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) return {ok: false, code: 'empty_file'};
  if (size > MAX_CLIENT_CLIP_BYTES) return {ok: false, code: 'file_too_large'};
  const mime = String(file.type || '').split(';')[0].trim().toLowerCase();
  const name = String(file.name || '').trim();
  if (mime && !ALLOWED_CLIENT_VIDEO_MIMES.has(mime)) return {ok: false, code: 'unsupported_video_mime'};
  if (!mime && !ALLOWED_CLIENT_VIDEO_EXT_RE.test(name)) return {ok: false, code: 'unsupported_video_mime'};
  return {ok: true};
}

/**
 * R9 (M6-04): Vincula la huella de contenido directamente al idempotencyKey/uploadKey.
 * Garantiza que dos archivos distintos jamás compartan sesión en servidor,
 * incluso si sessionStorage fue borrado, sustituido o no está disponible.
 */
export function bindAttemptKeyToFingerprint(rawKey, contentFingerprint) {
  const base = String(rawKey || '').trim();
  const fp = typeof contentFingerprint === 'string' && contentFingerprint.trim() ? contentFingerprint.trim() : '';
  if (!fp) return base;
  const suffix = `:fp=${fp}`;
  if (base.endsWith(suffix)) return base;
  const stripped = base.replace(FP_SUFFIX_RE, '');
  return `${stripped}${suffix}`;
}

function toHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

async function extractSliceBytes(slice) {
  if (slice === null || slice === undefined) return null;
  if (slice instanceof Uint8Array) return slice;
  if (slice instanceof ArrayBuffer) return new Uint8Array(slice);
  if (ArrayBuffer.isView(slice)) return new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength);
  if (typeof slice.arrayBuffer === 'function') return new Uint8Array(await slice.arrayBuffer());
  if (typeof slice.bytes === 'function') return new Uint8Array(await slice.bytes());
  if (typeof slice === 'string') return new TextEncoder().encode(slice);
  return null;
}

/**
 * R8 (M6-04): Huella completa del contenido procesada en tajadas de 2 MiB (Chromebook-safe).
 * Evita mezclar dos MP4 distintos que compartan nombre, tamaño o encabezado inicial.
 * Devuelve null únicamente para mocks sintéticos sin bytes legibles.
 */
export async function computeFileContentFingerprint(file) {
  if (!file) return null;
  if (typeof file.contentFingerprint === 'string' && file.contentFingerprint.trim()) {
    return file.contentFingerprint.trim();
  }
  if (typeof file.sha256 === 'string' && file.sha256.trim()) {
    return `sha256:${file.sha256.trim().toLowerCase()}`;
  }

  const subtle = globalThis.crypto?.subtle || null;
  const useSubtle = Boolean(subtle && typeof subtle.digest === 'function');
  const fileSize = Number.isFinite(Number(file.size)) && Number(file.size) >= 0 ? Number(file.size) : null;
  const hasSlice = typeof file.slice === 'function';
  const chunkDigests = [];
  let h1 = 0xcbf29ce484222325n;
  let h2 = 0x84222325cbf29ce4n;
  const MASK64 = 0xffffffffffffffffn;
  const PRIME1 = 0x100000001b3n;
  const PRIME2 = 0x10000000193n;
  let totalRead = 0;

  async function consumeBytes(bytes, offset) {
    totalRead += bytes.length;
    if (useSubtle) {
      const digestInput = (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength)
        ? bytes
        : bytes.slice();
      const digestBuf = await subtle.digest('SHA-256', digestInput);
      chunkDigests.push(new Uint8Array(digestBuf));
      return;
    }
    for (let i = 0; i < bytes.length; i++) {
      const b = BigInt(bytes[i]);
      const pos = BigInt((offset + i) & 0xff);
      h1 = ((h1 ^ b) * PRIME1) & MASK64;
      h2 = ((h2 ^ (b + pos)) * PRIME2) & MASK64;
    }
  }

  if (!hasSlice) {
    const direct = await extractSliceBytes(file);
    if (!direct) return null;
    await consumeBytes(direct, 0);
  } else {
    const size = fileSize ?? 0;
    if (size === 0) {
      const empty = await extractSliceBytes(file.slice(0, 0));
      if (!empty) return null;
      await consumeBytes(empty, 0);
    } else {
      for (let offset = 0; offset < size; offset += FINGERPRINT_CHUNK_BYTES) {
        const end = Math.min(size, offset + FINGERPRINT_CHUNK_BYTES);
        const bytes = await extractSliceBytes(file.slice(offset, end));
        if (!bytes) return null;
        await consumeBytes(bytes, offset);
      }
    }
  }

  if (useSubtle) {
    const meta = new TextEncoder().encode(`:${fileSize ?? totalRead}:${chunkDigests.length}`);
    const combined = new Uint8Array(chunkDigests.length * 32 + meta.length);
    for (let i = 0; i < chunkDigests.length; i++) {
      combined.set(chunkDigests[i], i * 32);
    }
    combined.set(meta, chunkDigests.length * 32);
    const finalBuf = await subtle.digest('SHA-256', combined);
    return `sha256-tree:${toHex(new Uint8Array(finalBuf))}`;
  }
  return `fnv-tree:${h1.toString(16).padStart(16, '0')}${h2.toString(16).padStart(16, '0')}`;
}

function isTakeFrameStale(scene, take) {
  if (!take) return false;
  if (take.lastFrameStale === true) return true;
  const sceneTrimRev = Number.isInteger(scene?.trimRevision) ? scene.trimRevision : 1;
  return take.lastFrameTrimRevision !== undefined && take.lastFrameTrimRevision !== sceneTrimRev;
}

export function buildClientUniversalPackage({scene, previousScene, characters = []}) {
  const prevTakes = Array.isArray(previousScene?.takes) ? previousScene.takes : [];
  const prevStar = prevTakes.find(t => t.id === previousScene?.activeTakeId) || prevTakes[prevTakes.length - 1] || null;
  const trimOut = Number.isFinite(Number(previousScene?.trim?.outSec)) ? Number(previousScene.trim.outSec) : (previousScene?.durationSec ?? 10);
  const prevStale = Boolean(prevStar && isTakeFrameStale(previousScene, prevStar));
  const hasUsableFrame = Boolean(prevStar && !prevStale && (prevStar.lastFrameRef || prevStar.lastFrameDataUrl));
  const anchorFrame = hasUsableFrame
    ? (prevStar.lastFrameRef || `E${String(previousScene.order).padStart(3, '0')}-last-frame.png`)
    : null;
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
    continuityAfterTrimSec: prevStar ? trimOut : null,
    continuityFrameStale: prevStale,
    targets: ['Veo 3', 'Sora', 'Kling', 'Runway', 'Seedance']
  };
}

export function saveChunkProgress(uploadKey, progress, storage = globalThis.sessionStorage) {
  try {
    if (!storage) return;
    const raw = JSON.parse(storage.getItem(UPLOAD_PROGRESS_KEY) || '{}');
    raw[uploadKey] = {
      uploadId: progress.uploadId || null,
      attemptKey: progress.attemptKey || uploadKey,
      contentFingerprint: progress.contentFingerprint || null,
      uploadedBytes: Number(progress.uploadedBytes) || 0,
      chunkIndex: Number.isInteger(progress.chunkIndex) ? progress.chunkIndex : -1,
      completedChunks: Array.isArray(progress.completedChunks) ? progress.completedChunks : [],
      totalChunks: Number(progress.totalChunks) || 1,
      status: progress.status || (progress.complete ? 'uploaded_to_drive' : 'in_progress'),
      complete: Boolean(progress.complete)
    };
    storage.setItem(UPLOAD_PROGRESS_KEY, JSON.stringify(raw));
  } catch {}
}

/**
 * R9 (M6-04): Reutiliza el attemptKey pendiente tras un fallo de bloque ÚNICAMENTE
 * si la huella del contenido coincide; además vincula siempre la huella al ID.
 */
export function resolveUploadAttemptKey({
  baseKey,
  takesCount = 0,
  contentFingerprint = null,
  storage = globalThis.sessionStorage
} = {}) {
  const prev = readChunkProgress(baseKey, storage);
  const currFp = contentFingerprint || null;
  const prevFp = prev?.contentFingerprint || null;
  if (prev && !prev.complete && prev.attemptKey && prevFp === currFp) {
    return {
      attemptKey: bindAttemptKeyToFingerprint(prev.attemptKey, currFp),
      resuming: true,
      contentFingerprint: currFp
    };
  }
  const rawAttemptKey = `${baseKey}:t${takesCount + 1}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const attemptKey = bindAttemptKeyToFingerprint(rawAttemptKey, currFp);
  saveChunkProgress(baseKey, {
    attemptKey,
    contentFingerprint: currFp,
    uploadedBytes: 0,
    chunkIndex: -1,
    completedChunks: [],
    totalChunks: 1,
    status: 'in_progress',
    complete: false
  }, storage);
  return {attemptKey, resuming: false, contentFingerprint: currFp};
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
  const rawDur = Number(durationSec);
  const finiteDur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : null;
  const rawTrim = Number(trimOutSec);
  const finiteTrim = Number.isFinite(rawTrim) && rawTrim > 0 ? rawTrim : null;
  const dur = Math.max(0.2, finiteDur ?? finiteTrim ?? 1);
  const limit = finiteTrim !== null ? Math.min(dur, finiteTrim) : dur;
  return Math.max(0, Number((limit - 0.12).toFixed(3)));
}

/**
 * Extrae el último cuadro como PNG DESPUÉS del recorte (trimOutSec) usando <video>+<canvas>,
 * revocando inmediatamente el objectURL temporal para cuidar los 2.7 GB de RAM.
 */
export async function extractLastFramePngFromFile(file, {trimOutSec = null} = {}) {
  if (!file || typeof URL === 'undefined' || typeof document === 'undefined') return null;
  const blobUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = blobUrl;

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('video_metadata_timeout')), 4000);
      video.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, {once: true});
      video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('video_load_error')); }, {once: true});
    });

    if (!video.videoWidth || !video.videoHeight) return null;

    video.currentTime = computeFrameCaptureTime({durationSec: video.duration, trimOutSec});
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 1200);
      video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, {once: true});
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
    video.pause?.();
    if (typeof video.removeAttribute === 'function') video.removeAttribute('src');
    else if ('src' in video) video.src = '';
    video.load?.();
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * R3-3: Subida real por fragmentos HTTP reanudable y confirmada por Drive + servidor.
 * Nunca marca 100% / complete:true con 0 peticiones HTTP.
 */
export async function uploadClipResumable({
  file,
  projectId,
  sceneId,
  apiBase = '',
  authToken = '',
  uploadAttemptId = '',
  forceNewSession = false,
  _retriedExpired = false,
  fetchImpl = globalThis.fetch,
  storage = globalThis.sessionStorage,
  onProgress = null
} = {}) {
  const fileSize = Number(file?.size) || 0;
  const fileName = String(file?.name || 'clip.mp4');
  const mimeType = String(file?.type || 'video/mp4');
  const baseKey = `${projectId || 'local'}:${sceneId}:${fileName}:${fileSize}`;
  const currFp = (await computeFileContentFingerprint(file)) || null;
  const prevProgress = readChunkProgress(baseKey, storage);
  const prevFp = prevProgress?.contentFingerprint || null;
  const sameFingerprint = prevFp === currFp;
  const fingerprintMismatch = Boolean(prevProgress && !prevProgress.complete && !sameFingerprint);
  const staleAttemptOverride = Boolean(
    uploadAttemptId && prevProgress && !prevProgress.complete && uploadAttemptId === prevProgress.attemptKey && fingerprintMismatch
  );
  const boundKeyWithoutBytes = Boolean(uploadAttemptId && !currFp && FP_SUFFIX_RE.test(uploadAttemptId));
  const rawUploadKey = (uploadAttemptId && !staleAttemptOverride && !boundKeyWithoutBytes)
    ? uploadAttemptId
    : (prevProgress && !prevProgress.complete && prevProgress.attemptKey && sameFingerprint
      ? prevProgress.attemptKey
      : `${baseKey}:${currFp ? currFp.slice(-12) : 'new'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const uploadKey = bindAttemptKeyToFingerprint(rawUploadKey, currFp);
  const defaultChunkSize = 8 * 1024 * 1024;
  const estTotalChunks = Math.max(1, Math.ceil(fileSize / defaultChunkSize));

  if (fingerprintMismatch || (uploadAttemptId && uploadKey !== uploadAttemptId)) {
    saveChunkProgress(baseKey, {
      attemptKey: uploadKey,
      contentFingerprint: currFp,
      uploadedBytes: 0,
      chunkIndex: -1,
      completedChunks: [],
      totalChunks: estTotalChunks,
      status: 'in_progress',
      complete: false
    }, storage);
  }

  if (!apiBase || !projectId || !authToken || typeof fetchImpl !== 'function') {
    saveChunkProgress(baseKey, {
      attemptKey: uploadKey,
      contentFingerprint: currFp,
      uploadedBytes: 0,
      chunkIndex: -1,
      completedChunks: [],
      totalChunks: estTotalChunks,
      status: 'offline_pending_upload',
      complete: false
    }, storage);
    onProgress?.({percent: 0, uploadedBytes: 0, status: 'offline_pending_upload', complete: false});
    return {
      ok: false,
      status: 'offline_pending_upload',
      uploadedBytes: 0,
      httpRequests: 0,
      complete: false,
      uploadKey
    };
  }

  let httpRequests = 0;
  const authHeaders = {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`};
  let descResp;
  try {
    httpRequests += 1;
    descResp = await fetchImpl(`${apiBase}/estudio/media/upload-descriptor`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        projectId,
        sceneId,
        fileName,
        mimeType,
        sizeBytes: fileSize,
        idempotencyKey: uploadKey,
        ...(forceNewSession ? {forceNewSession: true} : {})
      })
    });
  } catch {
    return {ok: false, status: 'descriptor_network_error', uploadedBytes: 0, httpRequests, complete: false, uploadKey};
  }
  if (!descResp?.ok) {
    return {ok: false, status: 'descriptor_failed', httpStatus: descResp?.status || 0, uploadedBytes: 0, httpRequests, complete: false, uploadKey};
  }
  const descData = await descResp.json();
  const descriptor = descData?.descriptor;
  if (!descData?.ok || !descriptor?.uploadId || !descriptor?.uploadUrl) {
    return {ok: false, status: 'descriptor_missing_upload_url', uploadedBytes: 0, httpRequests, complete: false, uploadKey};
  }

  const chunkSize = Math.max(1, Number(descriptor.chunkSizeBytes) || defaultChunkSize);
  const totalChunks = Math.max(1, Number(descriptor.totalChunks) || Math.ceil(fileSize / chunkSize));
  const completedSet = new Set(Array.isArray(descriptor.completedChunks) ? descriptor.completedChunks : []);
  let uploadedBytes = Number(descriptor.uploadedBytes) || 0;
  let driveFileId = descriptor.driveFileId || null;

  for (let i = 0; i < totalChunks; i++) {
    if (completedSet.has(i)) continue;
    const start = i * chunkSize;
    const end = Math.min(fileSize, start + chunkSize);
    const slice = typeof file.slice === 'function' ? file.slice(start, end) : file;

    let putResp;
    try {
      httpRequests += 1;
      putResp = await fetchImpl(descriptor.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': mimeType,
          'Content-Range': `bytes ${start}-${Math.max(start, end - 1)}/${fileSize}`
        },
        body: slice
      });
    } catch {
      saveChunkProgress(baseKey, {
        uploadId: descriptor.uploadId,
        attemptKey: uploadKey,
        contentFingerprint: currFp,
        uploadedBytes,
        chunkIndex: i - 1,
        completedChunks: [...completedSet].sort((a, b) => a - b),
        totalChunks,
        status: 'chunk_transfer_failed',
        complete: false
      }, storage);
      return {ok: false, status: 'chunk_transfer_failed', failedChunk: i, uploadedBytes, httpRequests, complete: false, uploadKey};
    }

    const isLast = i === totalChunks - 1;
    const validDriveStatus = isLast
      ? (putResp?.status === 200 || putResp?.status === 201)
      : (putResp?.status === 308 || putResp?.status === 200 || putResp?.status === 201);
    if (!validDriveStatus) {
      if ((putResp?.status === 404 || putResp?.status === 410) && !_retriedExpired) {
        saveChunkProgress(baseKey, {
          attemptKey: uploadKey,
          contentFingerprint: currFp,
          uploadedBytes: 0,
          chunkIndex: -1,
          completedChunks: [],
          totalChunks,
          status: 'in_progress',
          complete: false
        }, storage);
        return uploadClipResumable({
          file,
          projectId,
          sceneId,
          apiBase,
          authToken,
          uploadAttemptId: uploadKey,
          forceNewSession: true,
          _retriedExpired: true,
          fetchImpl,
          storage,
          onProgress
        });
      }
      saveChunkProgress(baseKey, {
        uploadId: descriptor.uploadId,
        attemptKey: uploadKey,
        contentFingerprint: currFp,
        uploadedBytes,
        chunkIndex: i - 1,
        completedChunks: [...completedSet].sort((a, b) => a - b),
        totalChunks,
        status: 'chunk_transfer_failed',
        complete: false
      }, storage);
      return {ok: false, status: 'chunk_transfer_failed', httpStatus: putResp?.status || 0, failedChunk: i, uploadedBytes, httpRequests, complete: false, uploadKey};
    }

    if (isLast && typeof putResp.json === 'function') {
      try {
        const putJson = await putResp.json();
        if (putJson?.id) driveFileId = putJson.id;
      } catch {}
    }

    let ackResp;
    try {
      httpRequests += 1;
      ackResp = await fetchImpl(`${apiBase}/estudio/media/chunk-progress`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          uploadId: descriptor.uploadId,
          chunkIndex: i,
          uploadedBytes: end,
          driveConfirmed: true,
          driveFileId
        })
      });
    } catch {
      return {ok: false, status: 'chunk_ack_failed', failedChunk: i, uploadedBytes, httpRequests, complete: false, uploadKey};
    }
    if (!ackResp?.ok) {
      return {ok: false, status: 'chunk_ack_failed', httpStatus: ackResp?.status || 0, failedChunk: i, uploadedBytes, httpRequests, complete: false, uploadKey};
    }

    completedSet.add(i);
    uploadedBytes = Math.max(uploadedBytes, end);
    const done = completedSet.size === totalChunks && uploadedBytes >= fileSize;
    saveChunkProgress(baseKey, {
      uploadId: descriptor.uploadId,
      attemptKey: uploadKey,
      contentFingerprint: currFp,
      uploadedBytes,
      chunkIndex: i,
      completedChunks: [...completedSet].sort((a, b) => a - b),
      totalChunks,
      status: done ? 'uploaded_to_drive' : 'in_progress',
      complete: done
    }, storage);
    onProgress?.({percent: Math.round((uploadedBytes / Math.max(1, fileSize)) * 100), uploadedBytes, chunkIndex: i, totalChunks, status: done ? 'uploaded_to_drive' : 'in_progress', complete: done});
  }

  return {
    ok: true,
    status: 'uploaded_to_drive',
    uploadId: descriptor.uploadId,
    driveFileId,
    storedFileName: descriptor.storedFileName,
    uploadedBytes,
    completedChunks: [...completedSet].sort((a, b) => a - b),
    totalChunks,
    httpRequests,
    complete: true,
    uploadKey
  };
}

/**
 * R3-6: Regenera el último cuadro PNG tras un recorte y lo persiste ligado a trimRevision.
 */
export async function regenerateTakeLastFrameAfterTrim({
  scene,
  take,
  file,
  trimOutSec,
  apiBase = '',
  projectId = '',
  authToken = '',
  expectedRevision = 1,
  fetchImpl = globalThis.fetch,
  extractImpl = extractLastFramePngFromFile
} = {}) {
  if (!scene || !take) return {ok: false, code: 'missing_scene_or_take'};
  const trimRevision = Number.isInteger(scene.trimRevision) ? scene.trimRevision : 1;
  const effectiveOut = Number.isFinite(Number(trimOutSec)) ? Number(trimOutSec) : (scene.trim?.outSec ?? scene.durationSec ?? 10);
  const lastFrameDataUrl = file ? await extractImpl(file, {trimOutSec: effectiveOut}) : null;
  if (!lastFrameDataUrl) return {ok: false, code: 'frame_extract_unavailable'};

  const lastFrameRef = `E${String(scene.order).padStart(3, '0')}-t${String(take.number || 1).padStart(2, '0')}-tr${trimRevision}.png`;
  let persisted = false;
  let httpStatus = 0;
  let revision = null;
  let lastFrameBytes = null;
  let lastFrameSha256 = null;
  let lastFrameMediaUrl = null;
  if (apiBase && projectId && authToken && typeof fetchImpl === 'function') {
    const resp = await fetchImpl(`${apiBase}/estudio/takes/continuity-frame`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${authToken}`},
      body: JSON.stringify({
        projectId,
        sceneId: scene.id,
        takeId: take.id,
        expectedRevision,
        lastFrameRef,
        lastFramePngDataUrl: lastFrameDataUrl,
        lastFrameAtSec: effectiveOut,
        trimRevision
      })
    });
    httpStatus = resp?.status || 0;
    persisted = Boolean(resp?.ok);
    if (persisted && typeof resp.json === 'function') {
      try {
        const data = await resp.json();
        revision = Number.isInteger(data?.revision) ? data.revision : null;
        lastFrameBytes = data?.take?.lastFrameBytes ?? null;
        lastFrameSha256 = data?.take?.lastFrameSha256 ?? null;
        lastFrameMediaUrl = data?.take?.lastFrameMediaUrl ?? null;
      } catch {}
    }
  }
  return {
    ok: true,
    persisted,
    status: httpStatus,
    revision,
    lastFrameDataUrl,
    lastFrameRef,
    lastFrameAtSec: effectiveOut,
    lastFrameBytes,
    lastFrameSha256,
    lastFrameMediaUrl,
    trimRevision
  };
}

/**
 * R5 (M6-07): Cero jerga técnica en Modo Niño (nunca mostrar "Drive", "sincronizado", "0%", "100%").
 */
export function formatTakeSyncStatus({mode = 'kid', status = 'local', percent = 0} = {}) {
  const isKid = mode !== 'director';
  if (status === 'resuming') return isKid ? '🌈 Terminando de guardar tu video…' : '🔄 Retomando subida a Drive…';
  if (status === 'starting') return isKid ? '🌈 Guardando tu video…' : '☁️ Subiendo video a Drive…';
  if (status === 'progress') return isKid ? '🌈 Guardando tu video…' : `☁️ Subiendo… ${percent}%`;
  if (status === 'uploaded_to_drive') return isKid ? '🌟 ¡Video guardado!' : '✅ 100% subido y confirmado en Drive.';
  if (status === 'badge_uploaded') return isKid ? '🌟 Guardado' : '☁️ Drive 100%';
  if (status === 'offline_pending_upload') return isKid ? '📱 ¡Listo para ver aquí!' : '⏳ 0% sincronizado en Drive (vista previa local pendiente de subida).';
  if (status === 'badge_local') return isKid ? '📱 Guardado aquí' : '⏳ Local 0%';
  if (status === 'stale') return isKid ? '✨ Actualizar foto' : 'Cuadro desactualizado';
  return isKid ? '🔄 Intenta de nuevo' : '⚠️ Subida interrumpida; puedes reanudar.';
}

export function renderTakeStudio({
  scene,
  previousScene,
  characters,
  mode,
  apiBase = '',
  projectId = '',
  authToken = '',
  beforeUpload = null,
  onAppendTake,
  onSelectStar,
  onRegenerateFrame,
  onCopyStatus
}) {
  const card = el('section', {class: 'cine-card cine-pop'});
  if (!scene) return el('div', {hidden: true});

  const takes = Array.isArray(scene.takes) ? scene.takes : [];
  const activeTake = takes.find(t => t.id === scene.activeTakeId) || null;
  const statusEl = el('div', {class: 'cine-muted', 'aria-live': 'polite'});
  let uploading = false;

  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:12px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? `🎥 Escena #${scene.order}: ${scene.title}` : `🎥 Estudio de Tomas · #${scene.order} (${takes.length} tomas)`}),
    el('span', {class: 'cine-badge', text: '🔒 Historial seguro'})
  ]));

  let uploadBtn;
  const fileInput = el('input', {
    type: 'file',
    accept: 'video/mp4,video/webm,video/quicktime',
    hidden: true,
    onChange: async e => {
      if (uploading) return;
      const file = e.target.files?.[0];
      if (!file) return;
      const validFile = validateClientClipFile(file);
      if (!validFile.ok) {
        statusEl.textContent = mode === 'kid'
          ? 'Ese archivo no es un video válido.'
          : `Archivo inválido (${validFile.code}). Usa .mp4, .webm o .mov entre 1 B y 150 MiB.`;
        fileInput.value = '';
        return;
      }
      uploading = true;
      if (uploadBtn) uploadBtn.disabled = true;
      try {
        const baseUploadKey = `${projectId || 'local'}:${scene.id}:${file.name}:${file.size}`;
        const contentFingerprint = await computeFileContentFingerprint(file);
        const {attemptKey, resuming} = resolveUploadAttemptKey({
          baseKey: baseUploadKey,
          takesCount: takes.length,
          contentFingerprint
        });
        statusEl.textContent = formatTakeSyncStatus({
          mode,
          status: resuming ? 'resuming' : 'starting'
        });

        if (typeof beforeUpload === 'function') await beforeUpload();

        const uploadRes = await uploadClipResumable({
          file,
          projectId,
          sceneId: scene.id,
          apiBase,
          authToken,
          uploadAttemptId: attemptKey,
          onProgress: p => {
            statusEl.textContent = formatTakeSyncStatus({
              mode,
              status: p.complete ? 'uploaded_to_drive' : (p.status === 'offline_pending_upload' ? 'offline_pending_upload' : 'progress'),
              percent: p.percent
            });
          }
        });

        // R7 (M6-04): si estamos conectados y la subida quedó incompleta, NO registrar toma incompleta.
        const isOnline = Boolean(apiBase && projectId && authToken);
        if (isOnline && !uploadRes.complete) {
          statusEl.textContent = formatTakeSyncStatus({mode, status: 'error'});
          return;
        }

        const lastFrameDataUrl = await extractLastFramePngFromFile(file, {trimOutSec: scene.trim?.outSec ?? null});
        const playbackUrl = typeof URL?.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
        const trimRevision = Number.isInteger(scene.trimRevision) ? scene.trimRevision : 1;
        onAppendTake?.(scene.id, {
          fileName: file.name,
          mimeType: file.type || 'video/mp4',
          sizeBytes: file.size,
          driveFileId: uploadRes.driveFileId || null,
          storedFileName: uploadRes.storedFileName || null,
          uploadState: uploadRes.complete ? 'uploaded_to_drive' : uploadRes.status,
          uploadedBytes: uploadRes.uploadedBytes || 0,
          playbackUrl,
          lastFrameDataUrl,
          lastFrameRef: lastFrameDataUrl ? `${scene.id}-t${String(takes.length + 1).padStart(2, '0')}-tr${trimRevision}.png` : null,
          lastFrameAtSec: scene.trim?.outSec ?? scene.durationSec ?? 10,
          lastFrameTrimRevision: trimRevision,
          lastFrameStale: false,
          sourceLabel: 'upload',
          localFile: file
        });
        statusEl.textContent = formatTakeSyncStatus({
          mode,
          status: uploadRes.complete ? 'uploaded_to_drive' : (uploadRes.status === 'offline_pending_upload' ? 'offline_pending_upload' : 'error')
        });
      } finally {
        uploading = false;
        if (uploadBtn) uploadBtn.disabled = false;
        fileInput.value = '';
      }
    }
  });

  uploadBtn = el('button', {
    type: 'button',
    class: 'cine-btn cine-btn--ok',
    style: 'min-height:60px;',
    text: mode === 'kid' ? '📹 ¡Subir mi video!' : '📹 Subir nueva toma (.mp4/.webm)',
    onClick: () => { if (!uploading) fileInput.click(); }
  });

  const actionRow = el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, [
    uploadBtn,
    fileInput,
    statusEl
  ]);

  if (activeTake && isTakeFrameStale(scene, activeTake)) {
    actionRow.appendChild(el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--gold',
      text: mode === 'kid' ? '✨ Actualizar foto' : '🔄 Actualizar último cuadro tras recorte',
      onClick: () => onRegenerateFrame?.(scene.id, activeTake.id)
    }));
  }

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
          statusEl.textContent = pkg.continuityFrameStale
            ? '📦 Paquete copiado (aviso: regenera el último cuadro previo tras el recorte).'
            : '📦 Paquete copiado (Veo 3 / Sora / Kling / Runway / Seedance).';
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
      const stale = isTakeFrameStale(scene, tk);
      const syncLabel = formatTakeSyncStatus({
        mode,
        status: tk.uploadState === 'uploaded_to_drive' ? 'badge_uploaded' : 'badge_local'
      });
      const staleLabel = stale ? ` · ${formatTakeSyncStatus({mode, status: 'stale'})}` : '';
      const safeFrameSrc = !stale ? sanitizeMediaUrl(tk.lastFrameDataUrl || tk.lastFrameMediaUrl || '', {allowDataImage: true, apiBase}) : '';
      return el('div', {class: `cine-scene-tile${isStar ? ' cine-scene-tile--selected' : ''}`}, [
        el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
          el('strong', {text: `Toma ${tk.number}`}),
          el('span', {class: 'cine-pill', text: isStar ? '⭐ Favorita' : 'Guardada'})
        ]),
        el('div', {class: 'cine-muted', text: `${syncLabel}${staleLabel}`}),
        safeFrameSrc
          ? el('img', {src: safeFrameSrc, loading: 'lazy', class: 'cine-thumb-img', alt: `Cuadro final toma ${tk.number}`})
          : el('div', {class: 'cine-thumb'}, [el('span', {text: stale ? '🔄' : '🎞️'})]),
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
