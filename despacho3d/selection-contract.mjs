// Lightweight selection validation contract shared across resident startup & conversation panels.
import { validateAutonStatus } from './auton-status.mjs?v=m1705';
import { registeredBoard } from './project-station.mjs?v=m1705';
import { validateDriveSelection } from './drive-selection.mjs?v=m1705';
import { validateAvatarProfile } from './avatar-profile.mjs?v=m1705';

const text = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export function validateSelection(v) {
  if (!v || v.ok !== true || !text(v.case_id) || !text(v.name, 120) || typeof v.can_enqueue !== 'boolean' || typeof v.agent_ready !== 'boolean') {
    throw Error('invalid_selection');
  }
  const selection = { ...validateDriveSelection(v), case_id: v.case_id, can_enqueue: v.can_enqueue, agent_ready: v.agent_ready };
  const goals = v.goals?.schema === 1 && typeof v.goals.ready === 'boolean' && typeof v.goals.worker_ready === 'boolean'
    ? { schema: 1, ready: v.goals.ready, worker_ready: v.goals.worker_ready }
    : null;
  const ppp = v.ppp?.case_id === v.case_id && registeredBoard(v.ppp.url, v.case_id, v.ppp.board_case_id || v.case_id)
    ? { case_id: v.case_id, url: v.ppp.url, board_case_id: v.ppp.board_case_id || v.case_id, ...(text(v.ppp.scenario_id) ? { scenario_id: v.ppp.scenario_id } : {}) }
    : null;
  const avatar = validateAvatarProfile(v.avatar, selection);
  if (v.record_only === true) {
    if (v.can_enqueue || v.agent_ready || !avatar || goals?.ready || goals?.worker_ready) throw Error('invalid_selection');
    const status = validateAutonStatus(v.auton_status, v.case_id);
    if (['working', 'presenting'].includes(status.activity)) throw Error('invalid_selection');
    avatar.record_only = true;
    avatar.auton_status = { ok: true, ...status };
  } else if (v.auton_status !== undefined && avatar) {
    const status = validateAutonStatus(v.auton_status, v.case_id);
    if (['working', 'presenting'].includes(status.activity)) throw Error('invalid_selection');
    avatar.auton_status = { ok: true, ...status };
  }
  return { ...selection, avatar, goals, ppp, ...(v.record_only === true ? { record_only: true } : {}) };
}

export function safeDocumentUrl(value) {
  try { return validateDriveSelection({ name: 'Documento', url: value }).url; } catch { return null; }
}
