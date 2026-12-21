// M6-04 (R5) · Sincronización FIFO serializada Portal ↔ Cloud (/estudio/*) para evitar 404 y 409

export function createEstudioApiSync({getConfig, fetchImpl = globalThis.fetch, onConflict = null} = {}) {
  let queue = Promise.resolve();
  let serverRevision = null;

  function resolveExpectedRevision(state) {
    return Number.isInteger(serverRevision) && serverRevision >= 1 ? serverRevision : (Number(state?.revision) || 1);
  }

  function recordServerRevision(state, nextRev) {
    if (Number.isInteger(nextRev) && nextRev >= 1) {
      serverRevision = nextRev;
      if (state) state.revision = nextRev;
    }
  }

  async function reconcileConflict(state) {
    const c = cfg();
    if (!c.apiBase || !c.projectId || !c.authToken || typeof fetchImpl !== 'function') return false;
    const latest = await requestJson('GET', `/estudio/project?id=${encodeURIComponent(c.projectId)}`);
    if (!latest.ok || !latest.data?.project) return false;
    const proj = latest.data.project;
    if (Array.isArray(proj.scenes)) state.scenes = proj.scenes;
    if (proj.audio) state.audio = proj.audio;
    recordServerRevision(state, proj.revision);
    state.conflictMessage = 'Actualizamos el tablero con el último cambio guardado.';
    onConflict?.(state);
    return true;
  }

  function cfg() {
    const raw = typeof getConfig === 'function' ? getConfig() : {};
    return {
      apiBase: String(raw?.apiBase || '').replace(/\/+$/, ''),
      projectId: String(raw?.projectId || ''),
      authToken: String(raw?.authToken || '')
    };
  }

  function isConfigured() {
    const c = cfg();
    return Boolean(c.apiBase && c.projectId && c.authToken && typeof fetchImpl === 'function');
  }

  function runInQueue(task) {
    const run = queue.then(() => task());
    queue = run.catch(() => {});
    return run;
  }

  async function requestJson(method, path, body = null) {
    const c = cfg();
    if (!c.apiBase || !c.projectId || !c.authToken || typeof fetchImpl !== 'function') {
      return {ok: false, skipped: true, status: 0, code: 'offline'};
    }
    const headers = {Authorization: `Bearer ${c.authToken}`};
    const init = {method, headers};
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const resp = await fetchImpl(`${c.apiBase}${path}`, init);
    let data = {};
    try { data = await resp.json(); } catch {}
    return {ok: Boolean(resp?.ok && data?.ok !== false), status: resp?.status || 0, data};
  }

  return {
    isConfigured,
    runInQueue,
    whenIdle: () => queue,
    getExpectedRevision: state => resolveExpectedRevision(state),
    setServerRevision: rev => { if (Number.isInteger(rev) && rev >= 1) serverRevision = rev; },

    loadProjectFromServer(state) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('GET', `/estudio/project?id=${encodeURIComponent(c.projectId)}`);
        if (!res.ok || !res.data?.project) return res;
        const proj = res.data.project;
        if (Array.isArray(proj.scenes)) state.scenes = proj.scenes;
        if (Array.isArray(proj.bible?.characters) && proj.bible.characters.length) {
          state.characters = proj.bible.characters;
        }
        recordServerRevision(state, proj.revision);
        if (proj.audio) state.audio = proj.audio;
        return {ok: true, project: proj};
      });
    },

    syncCreateScene({state, localSceneId, payload = {}}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('POST', '/estudio/scene-from-stamps', {
          projectId: c.projectId,
          expectedRevision: resolveExpectedRevision(state),
          clientSceneId: localSceneId,
          spokenText: payload.spokenText || '',
          stamps: {
            characterIds: Array.isArray(payload.selectedCharIds) ? payload.selectedCharIds : [],
            placeId: payload.place?.id || null,
            emotionId: payload.emotion?.id || null,
            shotId: payload.shot?.id || null
          }
        });
        if (!res.ok) {
          if (res.status === 409) await reconcileConflict(state);
          return res;
        }
        recordServerRevision(state, res.data?.revision);
        const remoteScene = res.data?.scene;
        if (remoteScene?.id) {
          state.scenes = state.scenes.map(s => (s.id === localSceneId ? {...s, id: remoteScene.id, order: remoteScene.order ?? s.order} : s));
          if (state.selectedSceneId === localSceneId) state.selectedSceneId = remoteScene.id;
          if (state.playbackSceneId === localSceneId) state.playbackSceneId = remoteScene.id;
        }
        return {ok: true, scene: remoteScene, revision: state.revision};
      });
    },

    syncAppendTake({state, sceneId, localTakeId, takeData = {}}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('POST', '/estudio/takes/append', {
          projectId: c.projectId,
          sceneId,
          expectedRevision: resolveExpectedRevision(state),
          take: {
            mimeType: takeData.mimeType || 'video/mp4',
            sizeBytes: takeData.sizeBytes ?? undefined,
            durationSec: takeData.durationSec ?? undefined,
            driveFileId: takeData.driveFileId || undefined,
            storedFileName: takeData.storedFileName || undefined,
            mediaUrl: takeData.mediaUrl || undefined,
            lastFrameRef: takeData.lastFrameRef || undefined,
            lastFrameAtSec: takeData.lastFrameAtSec ?? undefined,
            sourceLabel: takeData.sourceLabel || 'upload'
          }
        });
        if (!res.ok) {
          if (res.status === 409) await reconcileConflict(state);
          return res;
        }
        recordServerRevision(state, res.data?.revision);
        const remoteTake = res.data?.take;
        if (remoteTake?.id) {
          state.scenes = state.scenes.map(s => {
            if (s.id !== sceneId) return s;
            const nextTakes = (s.takes || []).map(t => (
              t.id === localTakeId
                ? {...t, id: remoteTake.id, number: remoteTake.number ?? t.number, mediaUrl: remoteTake.mediaUrl || t.mediaUrl, storedFileName: remoteTake.storedFileName || t.storedFileName}
                : t
            ));
            return {
              ...s,
              takes: nextTakes,
              activeTakeId: s.activeTakeId === localTakeId ? remoteTake.id : s.activeTakeId
            };
          });
        }
        return {ok: true, take: remoteTake, revision: state.revision};
      });
    },

    syncSelectStarTake({state, sceneId, takeId}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('POST', '/estudio/takes/star', {
          projectId: c.projectId,
          sceneId,
          takeId,
          expectedRevision: resolveExpectedRevision(state)
        });
        if (res.ok) recordServerRevision(state, res.data?.revision);
        else if (res.status === 409) await reconcileConflict(state);
        return res;
      });
    },

    syncPatchScene({state, sceneId, patch = {}}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('POST', '/estudio/scene/patch', {
          projectId: c.projectId,
          sceneId,
          expectedRevision: resolveExpectedRevision(state),
          patch
        });
        if (!res.ok) {
          if (res.status === 409) await reconcileConflict(state);
          return res;
        }
        recordServerRevision(state, res.data?.revision);
        if (Number.isInteger(res.data?.scene?.trimRevision)) {
          state.scenes = state.scenes.map(s => (s.id === sceneId ? {...s, trimRevision: res.data.scene.trimRevision} : s));
        }
        return {ok: true, scene: res.data?.scene, revision: state.revision};
      });
    },

    syncReorderScenes({state}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const res = await requestJson('POST', '/estudio/scenes/reorder', {
          projectId: c.projectId,
          orderedSceneIds: state.scenes.map(s => s.id),
          expectedRevision: resolveExpectedRevision(state)
        });
        if (res.ok) recordServerRevision(state, res.data?.revision);
        else if (res.status === 409) await reconcileConflict(state);
        return res;
      });
    },

    syncDeleteScene({state, sceneId, parentalToken = ''}) {
      return runInQueue(async () => {
        const c = cfg();
        if (!isConfigured()) return {ok: false, skipped: true};
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${c.authToken}`
        };
        if (parentalToken) headers['X-YOD-Parental-Token'] = parentalToken;
        const resp = await fetchImpl(`${c.apiBase}/estudio/scene/delete`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            projectId: c.projectId,
            sceneId,
            expectedRevision: resolveExpectedRevision(state),
            uiMode: state.mode === 'director' ? 'director' : 'kid'
          })
        });
        let data = {};
        try { data = await resp.json(); } catch {}
        const ok = Boolean(resp?.ok && data?.ok !== false);
        if (ok) recordServerRevision(state, data?.revision);
        else if (resp?.status === 409) await reconcileConflict(state);
        return {ok, status: resp?.status || 0, data};
      });
    }
  };
}
