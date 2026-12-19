// M17-05 · Panel diferido de Conocer al autón / retrato (O05: 0 bytes de avatar-card al arranque).
import { mountAvatarCard } from '../avatar-card.mjs?v=m1705';

export { mountAvatarCard };

export function mount(host, { state = null, doc = host?.ownerDocument || document } = {}) {
  const wrap = doc.createElement('section');
  wrap.className = 'workspace-card workspace-avatar-panel';
  const portraitHost = doc.createElement('div');
  portraitHost.className = 'avatar-portrait';
  const title = doc.createElement('h3');
  const sel = state?.getSelection?.();
  title.textContent = sel?.avatar?.name || sel?.name || 'Conocer al autón';
  wrap.append(title, portraitHost);
  host.replaceChildren(wrap);
  let card = null;
  try {
    card = mountAvatarCard({ container: portraitHost, compact: false });
    if (sel) void card?.open?.(sel);
  } catch {}
  return {
    update() {
      const next = state?.getSelection?.();
      title.textContent = next?.avatar?.name || next?.name || 'Conocer al autón';
      if (next) void card?.open?.(next);
    },
    dispose() {
      card?.dispose?.();
      wrap.remove();
    }
  };
}
