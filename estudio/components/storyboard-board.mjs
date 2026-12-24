// M6-03 (R2 + Astra 6.3 Ultra) · Tablero Magnético virtualizado (100+ escenas, auto-scroll, botones 60px y Deshacer)
import {el, sanitizeMediaUrl} from '../lib/estudio-client-core.mjs';

export const BOARD_PAGE_SIZE = 20;

const STATUS_META = Object.freeze({
  libre: {label: 'Libre', icon: '⚪'},
  tomada: {label: 'Tomada', icon: '🟡'},
  en_revision: {label: 'Lista para ver', icon: '🔵'},
  aprobada: {label: 'Aprobada', icon: '🟢'}
});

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

function maybeAutoScroll(clientY) {
  if (typeof window === 'undefined' || !Number.isFinite(clientY)) return;
  const margin = 80;
  if (clientY < margin) window.scrollBy(0, -18);
  else if (clientY > window.innerHeight - margin) window.scrollBy(0, 18);
}

export function renderStoryboardBoard({
  scenes,
  characters,
  activeAvatar,
  mode,
  selectedSceneId,
  filters,
  page = 0,
  canUndo = false,
  conflictMessage,
  apiBase = '',
  onSelectScene,
  onMoveScene,
  onUndoMove,
  onPageChange,
  onClaimScene,
  onFilterChange,
  onResolveConflict,
  onDeleteScene
}) {
  const section = el('section', {class: 'cine-card'});
  const progress = computeBoardProgress(scenes);

  section.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? `🎞️ Tu historia (${progress.total})` : `🎞️ Tablero Magnético (${progress.total} escenas · ${progress.durationLabel})`}),
    el('div', {class: 'cine-row'}, [
      canUndo
        ? el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', text: '↩️ Deshacer', onClick: () => onUndoMove?.()})
        : null,
      el('span', {class: 'cine-badge', text: `⭐ ${progress.withClip}/${progress.total} con clip`})
    ])
  ]));

  section.appendChild(el('div', {class: 'cine-progress-track', role: 'progressbar', 'aria-valuenow': String(progress.percentWithClip), 'aria-valuemin': '0', 'aria-valuemax': '100'}, [
    el('div', {class: 'cine-progress-fill', style: `width:${progress.percentWithClip}%;`})
  ]));

  if (conflictMessage) {
    section.appendChild(el('div', {class: 'cine-conflict-banner', role: 'alert'}, [
      el('span', {text: conflictMessage}),
      el('button', {type: 'button', class: 'cine-btn cine-btn--gold', text: 'Recargar última versión', onClick: () => onResolveConflict?.()})
    ]));
  }

  const filterRow = el('div', {class: 'cine-row', style: 'margin:12px 0;'});
  if (mode === 'director') {
    filterRow.appendChild(el('select', {class: 'cine-input', style: 'width:auto;', onChange: e => onFilterChange?.({...filters, actId: e.target.value})}, [
      el('option', {value: 'all', text: 'Todos los actos', selected: filters.actId === 'all'}),
      el('option', {value: 'act-1', text: 'Acto 1', selected: filters.actId === 'act-1'}),
      el('option', {value: 'act-2', text: 'Acto 2', selected: filters.actId === 'act-2'}),
      el('option', {value: 'act-3', text: 'Acto 3', selected: filters.actId === 'act-3'})
    ]));
    filterRow.appendChild(el('select', {class: 'cine-input', style: 'width:auto;', onChange: e => onFilterChange?.({...filters, status: e.target.value})}, [
      el('option', {value: 'all', text: 'Todos los estados', selected: filters.status === 'all'}),
      el('option', {value: 'libre', text: 'Libre', selected: filters.status === 'libre'}),
      el('option', {value: 'tomada', text: 'Tomada', selected: filters.status === 'tomada'}),
      el('option', {value: 'en_revision', text: 'Lista para ver', selected: filters.status === 'en_revision'}),
      el('option', {value: 'aprobada', text: 'Aprobada', selected: filters.status === 'aprobada'})
    ]));
  }
  filterRow.appendChild(el('select', {class: 'cine-input', style: 'width:auto;', 'aria-label': 'Filtrar por personaje', onChange: e => onFilterChange?.({...filters, characterId: e.target.value})}, [
    el('option', {value: 'all', text: 'Todos los personajes', selected: filters.characterId === 'all'}),
    ...characters.map(c => el('option', {value: c.id, text: `${c.avatarIcon} ${c.name}`, selected: filters.characterId === c.id}))
  ]));
  section.appendChild(filterRow);

  const visible = filterScenes(scenes, filters);
  if (!visible.length) {
    section.appendChild(el('div', {class: 'cine-muted', text: 'Todavía no hay escenas aquí. ¡Crea la primera arriba!'}));
    return section;
  }

  const paged = paginateScenes(visible, page, BOARD_PAGE_SIZE);
  let dragFromId = null;
  const grid = el('div', {class: 'cine-scene-list'});

  paged.items.forEach(sc => {
    const realIndex = scenes.findIndex(item => item.id === sc.id);
    const visIndex = visible.findIndex(item => item.id === sc.id);
    const prevVisTarget = visIndex > 0 ? scenes.findIndex(item => item.id === visible[visIndex - 1].id) : -1;
    const nextVisTarget = visIndex >= 0 && visIndex < visible.length - 1 ? scenes.findIndex(item => item.id === visible[visIndex + 1].id) : -1;
    const meta = STATUS_META[sc.status || 'libre'] || STATUS_META.libre;
    const owner = characters.find(c => c.id === sc.ownerAvatarId) || null;
    const takeCount = Array.isArray(sc.takes) ? sc.takes.length : 0;
    const isSelected = sc.id === selectedSceneId;

    const tile = el('article', {
      class: `cine-scene-tile cine-pop${isSelected ? ' cine-scene-tile--selected' : ''}`,
      draggable: 'true',
      'data-scene-id': sc.id,
      onDragStart: () => { dragFromId = sc.id; tile.classList.add('cine-dragging'); },
      onDragEnd: () => { tile.classList.remove('cine-dragging'); },
      onDragOver: e => { e.preventDefault(); maybeAutoScroll(e.clientY); },
      onDrop: e => {
        e.preventDefault();
        if (!dragFromId || dragFromId === sc.id) return;
        const fromIdx = scenes.findIndex(item => item.id === dragFromId);
        if (fromIdx >= 0 && realIndex >= 0) onMoveScene?.(fromIdx, realIndex);
        dragFromId = null;
      }
    });

    const thumb = el('div', {class: 'cine-thumb', onClick: () => onSelectScene?.(sc.id)});
    const safeThumb = sc.thumbnailUrl ? sanitizeMediaUrl(sc.thumbnailUrl, {allowDataImage: true, apiBase}) : '';
    if (safeThumb) {
      thumb.appendChild(el('img', {src: safeThumb, loading: 'lazy', alt: sc.title}));
    } else {
      thumb.appendChild(el('span', {style: 'font-size:2rem;', text: `${sc.place?.icon || '🎬'} ${sc.emotion?.icon || ''}`}));
    }
    tile.appendChild(thumb);

    tile.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;'}, [
      el('strong', {text: `#${sc.order} · ${sc.title}`}),
      el('span', {class: 'cine-pill', text: `${meta.icon} ${meta.label}`})
    ]));

    tile.appendChild(el('div', {class: 'cine-muted', text: `${sc.charNames?.join(' · ') || 'Sin personaje'} · 🎬 ${takeCount} ${takeCount === 1 ? 'toma' : 'tomas'}`}));

    tile.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-top:auto;'}, [
      el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', 'aria-label': 'Mover antes', disabled: prevVisTarget < 0, text: '⬅️', onClick: () => { if (prevVisTarget >= 0) onMoveScene?.(realIndex, prevVisTarget); }}),
      el('button', {type: 'button', class: 'cine-btn', text: owner ? `${owner.avatarIcon} ${owner.name}` : '🙋 ¡Yo!', onClick: () => onClaimScene?.(sc.id, activeAvatar?.id || characters[0]?.id)}),
      el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', 'aria-label': 'Mover después', disabled: nextVisTarget < 0, text: '➡️', onClick: () => { if (nextVisTarget >= 0) onMoveScene?.(realIndex, nextVisTarget); }})
    ]));

    tile.appendChild(el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--gold',
      style: 'width:100%;',
      text: mode === 'kid' ? '🎥 Abrir mi escena' : '🎥 Tomas y paquete',
      onClick: () => onSelectScene?.(sc.id)
    }));

    if (mode === 'director') {
      tile.appendChild(el('button', {
        type: 'button',
        class: 'cine-btn cine-btn--cta',
        style: 'width:100%;',
        text: 'Quitar escena',
        onClick: () => onDeleteScene?.(sc.id)
      }));
    }

    grid.appendChild(tile);
  });

  section.appendChild(grid);

  if (paged.totalPages > 1) {
    section.appendChild(el('div', {class: 'cine-row', style: 'justify-content:center;margin-top:14px;'}, [
      el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', disabled: paged.currentPage <= 0, text: '⬅️ Anteriores', onClick: () => onPageChange?.(paged.currentPage - 1)}),
      el('span', {class: 'cine-muted', text: `${paged.start + 1}–${paged.end} de ${visible.length}`}),
      el('button', {type: 'button', class: 'cine-btn cine-btn--ghost', disabled: paged.currentPage >= paged.totalPages - 1, text: 'Siguientes ➡️', onClick: () => onPageChange?.(paged.currentPage + 1)})
    ]));
  }

  return section;
}
