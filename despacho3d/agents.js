/* Cubefarm-derived interface, MIT © 2026 Leon van Zyl. License: third-party/cubefarm/LICENSE.txt
 * M17-05: Monolithic 640 KB React+xterm bundle retired.
 * Lightweight ESM shell + deferred panels live in office-shell.mjs & panels/agents-modal.mjs. */
import { mountOfficeShell } from './office-shell.mjs?v=m1705';

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.YodOfficeShell) {
  mountOfficeShell();
}

export { mountOfficeShell };
