// M6-03 (R2 + Astra 6.3 Ultra) · Tablero Magnético virtualizado (100+ escenas, auto-scroll, botones 60px y Deshacer)

export const BOARD_PAGE_SIZE = 20;

export function reorderSceneArray(scenes, fromIndex, toIndex) {
  if (!Array.isArray(scenes)) return [];
  if (fromIndex < 0 || fromIndex >= scenes.length || toIndex < 0 || toIndex >= scenes.length || fromIndex === toIndex) {
    return scenes.map((s, i) => ({...s, order: i + 1}));
  }
  const copy = [...scenes];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((s, i) => ({...s, order: i + 1}));
}

export function paginateScenes(scenes = [], page = 0, pageSize = BOARD_PAGE_SIZE) {
  const safeSize = Math.max(1, Number(pageSize) || BOARD_PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(scenes.length / safeSize));
  const currentPage = Math.min(totalPages - 1, Math.max(0, Number(page) || 0));
  const start = currentPage * safeSize;
  return {
    items: scenes.slice(start, start + safeSize),
    currentPage,
    totalPages,
    start,
    end: Math.min(scenes.length, start + safeSize)
  };
}

export function computeBoardProgress(scenes = []) {
  const total = scenes.length;
  const withClip = scenes.filter(s => Array.isArray(s.takes) && s.takes.length > 0).length;
  const approved = scenes.filter(s => s.status === 'aprobada').length;
  const totalSec = scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 10), 0);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  return {
    total,
    withClip,
    approved,
    totalSec,
    durationLabel: `${mins}:${String(secs).padStart(2, '0')}`,
    percentWithClip: total ? Math.round((withClip / total) * 100) : 0
  };
}

export function filterScenes(scenes = [], {actId = 'all', characterId = 'all', status = 'all'} = {}) {
  return scenes.filter(sc => {
    if (actId !== 'all' && sc.actId !== actId) return false;
    if (characterId !== 'all' && !(sc.characterRefs || []).includes(characterId)) return false;
    if (status !== 'all' && (sc.status || 'libre') !== status) return false;
    return true;
  });
}

