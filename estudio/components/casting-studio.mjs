// M6-02 · YOD Cine — Fábrica de Personajes Animados (Casting Familiar privado)
import {KID_COPY, STYLE_CINE_3D_AVENTURA, el, sanitizePromptText} from '../lib/estudio-client-core.mjs';

const AVATAR_OPTIONS = ['🦸', '🚀', '🌟', '🦖', '🦋', '⚡', '🎨', '🐶'];

export function renderCastingStudio({characters, mode, activeAvatarId = null, onSelectAvatar, onAddCharacter}) {
  const card = el('section', {class: 'cine-card'});
  card.appendChild(el('div', {class: 'cine-row', style: 'justify-content:space-between;margin-bottom:10px;'}, [
    el('h2', {style: 'margin:0;font-family:var(--font-display);', text: mode === 'kid' ? '🎭 Tus personajes' : '🎭 Casting Familiar · Biblia @personaje'}),
    el('span', {class: 'cine-badge', text: mode === 'kid' ? KID_COPY.privacyBadge : '🔒 Privado · retención cero'})
  ]));

  const list = el('div', {class: 'cine-row', style: 'margin-bottom:12px;'}, characters.map(ch => {
    const isActive = activeAvatarId ? ch.id === activeAvatarId : false;
    return el('button', {
      type: 'button',
      class: 'cine-avatar-chip',
      'aria-pressed': isActive ? 'true' : 'false',
      'data-avatar-id': ch.id,
      onClick: () => onSelectAvatar?.(ch.id)
    }, [
      el('span', {text: ch.avatarIcon}),
      el('span', {text: mode === 'kid' ? ch.name : `${ch.name} (${ch.handle})`})
    ]);
  }));
  card.appendChild(list);

  if (mode === 'director') {
    const nameIn = el('input', {class: 'cine-input', placeholder: 'Nombre (ej. Sofía)'});
    const hairIn = el('input', {class: 'cine-input', placeholder: 'Cabello y ojos (ej. rulos castaños, ojos verdes)'});
    const outfitIn = el('input', {class: 'cine-input', placeholder: 'Vestuario fijo (ej. overol coral y tenis blancos)'});
    let chosenIcon = AVATAR_OPTIONS[0];

    const iconRow = el('div', {class: 'cine-row'}, AVATAR_OPTIONS.map((ic, idx) => {
      const btn = el('button', {
        type: 'button',
        class: 'cine-btn cine-btn--ghost',
        'aria-pressed': idx === 0 ? 'true' : 'false',
        text: ic,
        onClick: () => {
          chosenIcon = ic;
          iconRow.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', 'false'));
          btn.setAttribute('aria-pressed', 'true');
        }
      });
      return btn;
    }));

    const addBtn = el('button', {
      type: 'button',
      class: 'cine-btn cine-btn--gold',
      text: '+ Agregar ficha @personaje',
      onClick: () => {
        const name = sanitizePromptText(nameIn.value.trim());
        if (!name) return;
        const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'heroe';
        const existingIds = new Set(characters.map(c => c.id));
        let candidateId = `ch-${slug}`;
        let suffix = 2;
        while (existingIds.has(candidateId)) {
          candidateId = `ch-${slug}-${suffix}`;
          suffix += 1;
        }
        onAddCharacter?.({
          id: candidateId,
          handle: `@${slug}`,
          name,
          avatarIcon: chosenIcon,
          hairAndEyes: sanitizePromptText(hairIn.value.trim() || 'ojos luminosos expresivos'),
          outfitFixed: sanitizePromptText(outfitIn.value.trim() || 'chamarra azul cielo y tenis coral'),
          styleLock: STYLE_CINE_3D_AVENTURA.id
        });
        nameIn.value = '';
        hairIn.value = '';
        outfitIn.value = '';
      }
    });

    card.appendChild(el('div', {style: 'display:grid;gap:10px;'}, [
      el('div', {class: 'cine-muted', text: `Estilo fijo bloqueado: ${STYLE_CINE_3D_AVENTURA.label} (0 marcas registradas en prompts)`}),
      iconRow,
      nameIn,
      hairIn,
      outfitIn,
      el('div', {}, [addBtn])
    ]));
  }
  return card;
}
