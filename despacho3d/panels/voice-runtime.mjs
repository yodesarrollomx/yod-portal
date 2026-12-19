// M17-05 · Runtime diferido de Voz (O05: solo se descarga al pulsar Hablar o proximidad <10 m).
// Encierra live-voice-core.mjs + live-voice.mjs + avatar-card.mjs sin duplicar sesiones.
import { mountLiveVoice } from '../live-voice-core.mjs?v=m1705';
import { mountAvatarCard } from '../avatar-card.mjs?v=m1705';

let mounted = null;

export function mountVoiceRuntime({ win = window } = {}) {
  if (mounted) return mounted;
  mountLiveVoice({ mountAvatarCard });
  mounted = win.YodVoiceWorkspace || { mounted: true };
  return mounted;
}

export function mount(host, ctx = {}) {
  return mountVoiceRuntime(ctx);
}
